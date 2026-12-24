-- What a quote's fee includes, and what its medical rates are (docs/adr/0038; docs/BROKER_CRM_BUILD.md D-2660 on; supabase/tests/brought_quotes.sql, client_quotes.sql).
--
-- Some PEOs quote one percentage of payroll that already holds the payroll taxes, the workers' comp and the employer's share of medical. Kept as a fee and nothing
-- more, it was added up against quotes that list those apart as if it left them out. And a rate sheet can give what the employee pays rather than the plan's whole
-- premium. Both are facts the quote states, so both are kept with it. Left out (NULL), a quote reads as it did before.

-- ---------- 1. The two facts ----------
CREATE FUNCTION public.quote_fee_includes_valid(p_includes text[])
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  -- NULL is a quote that doesn't say. An empty list is refused, as an empty cost area is (D-721).
  SELECT p_includes IS NULL OR (
    cardinality(p_includes) > 0
    AND array_position(p_includes, NULL) IS NULL
    AND p_includes <@ ARRAY[
      -- sync:begin quote_fee_includes
      'payroll_taxes', 'unemployment', 'workers_comp', 'medical'
      -- sync:end quote_fee_includes
    ]::text[]
    AND cardinality(p_includes) = (SELECT count(DISTINCT i) FROM unnest(p_includes) i))
$$;
REVOKE ALL ON FUNCTION public.quote_fee_includes_valid(text[]) FROM PUBLIC, anon, authenticated, service_role;

ALTER TABLE public.quotes
  ADD COLUMN fee_includes text[],
  ADD COLUMN medical_rates_are text,
  ADD CONSTRAINT quotes_fee_includes_check CHECK (public.quote_fee_includes_valid(fee_includes) AND (fee_includes IS NULL OR admin_fee IS NOT NULL)),
  ADD CONSTRAINT quotes_medical_rates_are_check CHECK (medical_rates_are IS NULL OR (medical IS NOT NULL AND medical_rates_are IN (
    -- sync:begin quote_medical_rates_are
    'full_premium', 'employee_share'
    -- sync:end quote_medical_rates_are
  )));
ALTER TABLE public.brought_quotes
  ADD COLUMN fee_includes text[],
  ADD COLUMN medical_rates_are text,
  ADD CONSTRAINT brought_quotes_fee_includes_check CHECK (public.quote_fee_includes_valid(fee_includes) AND (fee_includes IS NULL OR admin_fee IS NOT NULL)),
  ADD CONSTRAINT brought_quotes_medical_rates_are_check CHECK (medical_rates_are IS NULL OR (medical IS NOT NULL AND medical_rates_are IN ('full_premium', 'employee_share')));
COMMENT ON COLUMN public.quotes.fee_includes IS 'The costs the administrative fee already holds, so they are not counted beside it. NULL: the quote doesn''t say.';
COMMENT ON COLUMN public.quotes.medical_rates_are IS 'Whether the medical rates are the plan''s full premium or only what the employee pays. NULL: the quote doesn''t say, read as the full premium.';

-- ---------- 2. Recording a quote ----------
-- record_quote restated from its newest definition (20261126090000_lines.sql) with every line kept, and two more arguments, last and with defaults, so a caller that
-- names neither records a quote as before. The old one is dropped, since two would make a call that names its arguments ambiguous; the grants are restated.
DROP FUNCTION public.record_quote(bigint, text, date, date, date, numeric, text, jsonb, jsonb, jsonb, jsonb, text, numeric, numeric, numeric);

CREATE FUNCTION public.record_quote(
  p_quote_request_id bigint, p_kind text, p_received_on date DEFAULT NULL, p_expires_on date DEFAULT NULL, p_start_on date DEFAULT NULL,
  p_admin_fee numeric DEFAULT NULL, p_admin_fee_basis text DEFAULT NULL,
  p_one_off_fees jsonb DEFAULT NULL, p_workers_comp jsonb DEFAULT NULL,
  p_unemployment jsonb DEFAULT NULL,
  p_medical jsonb DEFAULT NULL, p_note text DEFAULT NULL,
  p_annual_premium numeric DEFAULT NULL, p_experience_mod numeric DEFAULT NULL, p_minimum_premium numeric DEFAULT NULL,
  p_fee_includes text[] DEFAULT NULL, p_medical_rates_are text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  q public.quotes;
  v_line text;
BEGIN
  -- Closing firms are read-only and so is a support session (ADR 0023, 0024), and only an advisor of the quote request's own firm records a quote; all of it before anything
  -- about the quote is said, so a stranger learns nothing from a refusal. Not found and another firm's are the same answer.
  PERFORM public.assert_firm_writable((SELECT zs.firm_id FROM public.quote_requests zq JOIN public.chamber_sessions zs ON zs.id = zq.session_id WHERE zq.id = p_quote_request_id));
  PERFORM public.require_advisor();
  IF NOT EXISTS (SELECT 1 FROM public.quote_requests r WHERE r.id = p_quote_request_id AND public.quote_request_in_my_firm(r.id)) THEN
    RAISE EXCEPTION 'Quote request not found' USING ERRCODE = 'PT404';
  END IF;
  IF p_kind IS NULL OR p_kind NOT IN ('estimate', 'firm_offer') THEN
    RAISE EXCEPTION 'A quote is marked an estimate or a firm offer' USING ERRCODE = '22023';
  END IF;
  -- What a quote holds follows its line (ADR 0029): an area that is no part of the line's quote is refused, in the line's own words, before anything about
  -- the area itself is said. A basis given alone counts as the fee it is the basis of.
  v_line := (SELECT s.line FROM public.quote_requests r JOIN public.chamber_sessions s ON s.id = r.session_id WHERE r.id = p_quote_request_id);
  IF cardinality(public.quote_areas_outside_line(v_line, jsonb_build_object(
       'admin_fee', COALESCE(p_admin_fee::text, p_admin_fee_basis), 'one_off_fees', p_one_off_fees, 'workers_comp', p_workers_comp, 'unemployment', p_unemployment,
       'medical', p_medical, 'annual_premium', p_annual_premium, 'experience_mod', p_experience_mod, 'minimum_premium', p_minimum_premium))) > 0 THEN
    RAISE EXCEPTION '%', CASE v_line
      WHEN 'workers_comp' THEN 'A workers'' comp quote holds a premium, rates, an experience modification, a minimum premium and fees. Leave out the administrative fee, unemployment tax and medical: they are a PEO''s.'
      ELSE 'A PEO''s quote holds an administrative fee, one-off fees, workers'' comp rates, unemployment tax and medical. Leave out the annual premium, the experience modification and the minimum premium: they are a workers'' comp quote''s.'
    END USING ERRCODE = '22023';
  END IF;
  IF (p_admin_fee IS NULL) <> (p_admin_fee_basis IS NULL) OR p_admin_fee_basis NOT IN ('per_employee_per_month', 'percent_of_payroll') THEN
    RAISE EXCEPTION 'An administrative fee comes with its basis: per employee per month, or percent of payroll' USING ERRCODE = '22023';
  END IF;
  IF p_admin_fee < 0 OR p_admin_fee > 100000 OR (p_admin_fee_basis = 'percent_of_payroll' AND p_admin_fee > 100) THEN
    RAISE EXCEPTION 'The administrative fee is 0 to 100000 per employee per month, or 0 to 100 percent of payroll' USING ERRCODE = '22023';
  END IF;
  -- The workers' comp figures, by the intake's own limits for the same kinds of figure (a premium in dollars, an experience modification).
  IF p_annual_premium < 0 OR p_annual_premium > 100000000 OR p_minimum_premium < 0 OR p_minimum_premium > 100000000 THEN
    RAISE EXCEPTION 'The annual premium and the minimum premium are each 0 to 100000000 dollars; leave one out when the quote has none' USING ERRCODE = '22023';
  END IF;
  IF p_experience_mod < 0 OR p_experience_mod > 10 THEN
    RAISE EXCEPTION 'The experience modification is a factor from 0 to 10, such as 0.92; leave it out when the quote has none' USING ERRCODE = '22023';
  END IF;
  IF NOT public.quote_one_off_fees_valid(p_one_off_fees) THEN
    RAISE EXCEPTION 'One-off fees are a list of a name and an amount from 0 to 10000000, each name once; leave them out when the quote has none' USING ERRCODE = '22023';
  END IF;
  IF NOT public.quote_workers_comp_valid(p_workers_comp) THEN
    RAISE EXCEPTION 'Workers'' comp rates are a list of a state, a class code and a rate per 100 dollars of payroll from 0 to 1000, each state and class code once; leave them out when the quote has none' USING ERRCODE = '22023';
  END IF;
  IF NOT public.quote_unemployment_valid(p_unemployment) THEN
    RAISE EXCEPTION 'Unemployment tax is a list of a state and how it is charged, the employer''s own rate or the PEO''s rate with its percent of taxable wages from 0 to 100, each state once; leave it out when the quote has none' USING ERRCODE = '22023';
  END IF;
  IF NOT public.quote_medical_valid(p_medical) THEN
    RAISE EXCEPTION 'Medical rates are a list of a plan, a tier (employee_only, employee_spouse, employee_children or family) and a monthly rate per employee from 0 to 100000, each plan and tier once; leave them out when the quote has none' USING ERRCODE = '22023';
  END IF;
  -- What the fee includes is said of a fee, and what the medical rates are is said of medical rates: neither stands alone.
  IF NOT public.quote_fee_includes_valid(p_fee_includes) OR (p_fee_includes IS NOT NULL AND p_admin_fee IS NULL) THEN
    RAISE EXCEPTION 'What a fee includes goes with the fee: payroll taxes, unemployment tax, workers'' comp or medical, each once; leave it out when the quote doesn''t say' USING ERRCODE = '22023';
  END IF;
  IF p_medical_rates_are IS NOT NULL AND (p_medical IS NULL OR p_medical_rates_are NOT IN ('full_premium', 'employee_share')) THEN
    RAISE EXCEPTION 'Medical rates are the full premium or what the employee pays; leave it out when the quote gives no medical rates' USING ERRCODE = '22023';
  END IF;
  PERFORM public.advisor_update_quote_request(p_quote_request_id, 'quoted', p_received_on, p_expires_on, p_start_on,
    CASE WHEN p_admin_fee_basis = 'per_employee_per_month' THEN p_admin_fee END, p_note);
  INSERT INTO public.quotes (quote_request_id, session_id, kind, received_on, expires_on, proposed_start_on, admin_fee, admin_fee_basis, one_off_fees, workers_comp, unemployment, medical, note,
                             annual_premium, experience_mod, minimum_premium, fee_includes, medical_rates_are)
  SELECT r.id, r.session_id, p_kind, p_received_on, p_expires_on, p_start_on, p_admin_fee, p_admin_fee_basis, p_one_off_fees, p_workers_comp, p_unemployment, p_medical, p_note,
         p_annual_premium, p_experience_mod, p_minimum_premium, p_fee_includes, p_medical_rates_are
  FROM public.quote_requests r WHERE r.id = p_quote_request_id
  RETURNING * INTO q;
  RETURN to_jsonb(q);
END;
$$;
REVOKE ALL ON FUNCTION public.record_quote(bigint, text, date, date, date, numeric, text, jsonb, jsonb, jsonb, jsonb, text, numeric, numeric, numeric, text[], text) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.record_quote(bigint, text, date, date, date, numeric, text, jsonb, jsonb, jsonb, jsonb, text, numeric, numeric, numeric, text[], text) TO authenticated;

-- ---------- 3. Saving a quote the broker already had ----------
-- save_brought_quote restated from its only definition (20261224120000_brought_quotes.sql), the same way. brought_quotes_list gives every column of the row, so it stands.
DROP FUNCTION public.save_brought_quote(uuid, uuid, text, text, date, date, date, numeric, text, jsonb, jsonb, jsonb, jsonb, text, numeric, numeric, numeric, text[]);

CREATE FUNCTION public.save_brought_quote(
  p_firm_id uuid, p_opportunity_id uuid, p_peo_name text, p_kind text, p_received_on date DEFAULT NULL, p_expires_on date DEFAULT NULL, p_start_on date DEFAULT NULL,
  p_admin_fee numeric DEFAULT NULL, p_admin_fee_basis text DEFAULT NULL, p_one_off_fees jsonb DEFAULT NULL, p_workers_comp jsonb DEFAULT NULL,
  p_unemployment jsonb DEFAULT NULL, p_medical jsonb DEFAULT NULL, p_note text DEFAULT NULL,
  p_annual_premium numeric DEFAULT NULL, p_experience_mod numeric DEFAULT NULL, p_minimum_premium numeric DEFAULT NULL, p_file_names text[] DEFAULT NULL,
  p_fee_includes text[] DEFAULT NULL, p_medical_rates_are text DEFAULT NULL)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  firm uuid;
  o public.opportunities;
  name_in text := btrim(regexp_replace(COALESCE(p_peo_name, ''), '\s+', ' ', 'g'));
  note_in text := NULLIF(btrim(p_note), '');
  files text[] := COALESCE((SELECT array_agg(left(btrim(f), 200)) FROM unnest(p_file_names) f WHERE btrim(f) <> ''), '{}');
  made bigint;
BEGIN
  firm := public.firm_to_act_for(p_firm_id);
  PERFORM public.assert_firm_writable(firm);
  o := public.opportunity_for_brought_quotes(firm, p_opportunity_id);
  -- What record_quote asks of a quote, in the same order. The table holds each rule too (D-29); this says it in words.
  IF char_length(name_in) NOT BETWEEN 1 AND 80 THEN
    RAISE EXCEPTION 'Name who the quote is from, in up to 80 characters' USING ERRCODE = '22023';
  END IF;
  IF p_kind IS NULL OR p_kind NOT IN ('estimate', 'firm_offer') THEN
    RAISE EXCEPTION 'A quote is marked an estimate or a firm offer' USING ERRCODE = '22023';
  END IF;
  IF cardinality(public.quote_areas_outside_line(o.line, jsonb_build_object(
       'admin_fee', COALESCE(p_admin_fee::text, p_admin_fee_basis), 'one_off_fees', p_one_off_fees, 'workers_comp', p_workers_comp, 'unemployment', p_unemployment,
       'medical', p_medical, 'annual_premium', p_annual_premium, 'experience_mod', p_experience_mod, 'minimum_premium', p_minimum_premium))) > 0 THEN
    RAISE EXCEPTION '%', CASE o.line
      WHEN 'workers_comp' THEN 'A workers'' comp quote has no administrative fee, unemployment tax or medical: they are a PEO''s. Leave them out.'
      ELSE 'A PEO''s quote has no annual premium, experience modification or minimum premium: they are a workers'' comp quote''s. Leave them out.'
    END USING ERRCODE = '22023';
  END IF;
  IF (p_admin_fee IS NULL) <> (p_admin_fee_basis IS NULL) OR p_admin_fee_basis NOT IN ('per_employee_per_month', 'percent_of_payroll') THEN
    RAISE EXCEPTION 'An administrative fee comes with its basis: per employee per month, or percent of payroll' USING ERRCODE = '22023';
  END IF;
  IF p_admin_fee < 0 OR p_admin_fee > 100000 OR (p_admin_fee_basis = 'percent_of_payroll' AND p_admin_fee > 100) THEN
    RAISE EXCEPTION 'The administrative fee is 0 to 100000 per employee per month, or 0 to 100 percent of payroll' USING ERRCODE = '22023';
  END IF;
  IF p_annual_premium < 0 OR p_annual_premium > 100000000 OR p_minimum_premium < 0 OR p_minimum_premium > 100000000 THEN
    RAISE EXCEPTION 'The annual premium and the minimum premium are each 0 to 100000000 dollars; leave one out when the quote has none' USING ERRCODE = '22023';
  END IF;
  IF p_experience_mod < 0 OR p_experience_mod > 10 THEN
    RAISE EXCEPTION 'The experience modification is a factor from 0 to 10, such as 0.92; leave it out when the quote has none' USING ERRCODE = '22023';
  END IF;
  IF NOT public.quote_one_off_fees_valid(p_one_off_fees) THEN
    RAISE EXCEPTION 'Each one-off fee has a name, given once, and an amount from 0 to 10000000' USING ERRCODE = '22023';
  END IF;
  IF NOT public.quote_workers_comp_valid(p_workers_comp) THEN
    RAISE EXCEPTION 'Each workers'' comp rate has a state, a class code and a rate from 0 to 1000 per 100 dollars of payroll, each state and class code once' USING ERRCODE = '22023';
  END IF;
  IF NOT public.quote_unemployment_valid(p_unemployment) THEN
    RAISE EXCEPTION 'Each unemployment line has a state, given once, and the employer''s own rate or the PEO''s rate from 0 to 100 percent' USING ERRCODE = '22023';
  END IF;
  IF NOT public.quote_medical_valid(p_medical) THEN
    RAISE EXCEPTION 'Each medical rate has a plan, a tier and a monthly rate from 0 to 100000, each plan and tier once' USING ERRCODE = '22023';
  END IF;
  -- What the fee includes is said of a fee, and what the medical rates are is said of medical rates: neither stands alone.
  IF NOT public.quote_fee_includes_valid(p_fee_includes) OR (p_fee_includes IS NOT NULL AND p_admin_fee IS NULL) THEN
    RAISE EXCEPTION 'What a fee includes goes with the fee: payroll taxes, unemployment tax, workers'' comp or medical, each once; leave it out when the quote doesn''t say' USING ERRCODE = '22023';
  END IF;
  IF p_medical_rates_are IS NOT NULL AND (p_medical IS NULL OR p_medical_rates_are NOT IN ('full_premium', 'employee_share')) THEN
    RAISE EXCEPTION 'Medical rates are the full premium or what the employee pays; leave it out when the quote gives no medical rates' USING ERRCODE = '22023';
  END IF;
  IF char_length(note_in) > 2000 THEN
    RAISE EXCEPTION 'A note is at most 2000 characters' USING ERRCODE = '22023';
  END IF;
  IF cardinality(files) > 10 THEN
    RAISE EXCEPTION 'A quote is read from at most 10 files' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.brought_quotes b WHERE b.opportunity_id = o.id AND lower(b.peo_name) = lower(name_in))
     AND (SELECT count(*) FROM public.brought_quotes b WHERE b.opportunity_id = o.id) >= 20 THEN
    RAISE EXCEPTION 'An opportunity holds up to 20 of these quotes. Remove one first.' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.brought_quotes (firm_id, opportunity_id, peo_name, kind, received_on, expires_on, proposed_start_on, admin_fee, admin_fee_basis, one_off_fees, workers_comp,
                                     unemployment, medical, annual_premium, experience_mod, minimum_premium, note, file_names, saved_by, fee_includes, medical_rates_are)
  VALUES (o.firm_id, o.id, name_in, p_kind, p_received_on, p_expires_on, p_start_on, p_admin_fee, p_admin_fee_basis, p_one_off_fees, p_workers_comp,
          p_unemployment, p_medical, p_annual_premium, p_experience_mod, p_minimum_premium, note_in, files, auth.uid(), p_fee_includes, p_medical_rates_are)
  ON CONFLICT (opportunity_id, lower(peo_name)) DO UPDATE
    SET peo_name = EXCLUDED.peo_name, kind = EXCLUDED.kind, received_on = EXCLUDED.received_on, expires_on = EXCLUDED.expires_on, proposed_start_on = EXCLUDED.proposed_start_on,
        admin_fee = EXCLUDED.admin_fee, admin_fee_basis = EXCLUDED.admin_fee_basis, one_off_fees = EXCLUDED.one_off_fees, workers_comp = EXCLUDED.workers_comp,
        unemployment = EXCLUDED.unemployment, medical = EXCLUDED.medical, annual_premium = EXCLUDED.annual_premium, experience_mod = EXCLUDED.experience_mod,
        minimum_premium = EXCLUDED.minimum_premium, note = EXCLUDED.note, file_names = EXCLUDED.file_names, saved_by = EXCLUDED.saved_by, saved_at = now(),
        fee_includes = EXCLUDED.fee_includes, medical_rates_are = EXCLUDED.medical_rates_are
  RETURNING id INTO made;
  RETURN made;
END;
$$;
REVOKE ALL ON FUNCTION public.save_brought_quote(uuid, uuid, text, text, date, date, date, numeric, text, jsonb, jsonb, jsonb, jsonb, text, numeric, numeric, numeric, text[], text[], text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_brought_quote(uuid, uuid, text, text, date, date, date, numeric, text, jsonb, jsonb, jsonb, jsonb, text, numeric, numeric, numeric, text[], text[], text) TO authenticated;

-- ---------- 4. Reading them ----------
-- opportunity_quote_comparison restated from its newest definition (20261210120000_comparison_basis.sql) with every line kept: each quote carries the two facts. Same
-- arguments, so the grants stand.
CREATE OR REPLACE FUNCTION public.opportunity_quote_comparison(p_firm_id uuid, p_opportunity_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  o public.opportunities;
  a public.accounts;
BEGIN
  IF p_firm_id IS NOT NULL AND p_opportunity_id IS NOT NULL THEN
    SELECT * INTO o FROM public.opportunities x WHERE x.id = p_opportunity_id AND x.firm_id = p_firm_id;
    SELECT * INTO a FROM public.accounts x WHERE x.id = o.account_id AND x.firm_id = o.firm_id;
  END IF;
  IF o.id IS NULL OR a.id IS NULL OR NOT public.can_see_firm_record(a.firm_id, a.owner_id) THEN
    RAISE EXCEPTION 'That opportunity isn''t available' USING ERRCODE = 'PT404';
  END IF;
  RETURN jsonb_build_object(
    -- What is compared (ADR 0029): the screen draws the rows of this line's quotes, quote_line_areas(o.line), and no others.
    'line', o.line,
    -- What the annual total is worked out from (N-3.1): the intake's certification in force, summed. null before it is certified or after a change withdrew it.
    'basis', (SELECT public.quote_comparison_basis(c.chamber_data, c.recorded_at) FROM public.chamber_certifications c
              WHERE c.session_id = o.intake_id AND c.superseded_at IS NULL ORDER BY c.recorded_at DESC, c.id DESC LIMIT 1),
    -- Whether a note may be added: the account is not archived (D-432), as the opportunity's page has it.
    'can_add', a.archived_at IS NULL,
    'columns', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('quote_request_id', q.id, 'peo_name', q.peo_name, 'status', q.status,
                                          'quote', CASE WHEN cq.id IS NULL THEN NULL ELSE jsonb_build_object(
                                            'id', cq.id, 'kind', cq.kind, 'received_on', cq.received_on, 'expires_on', cq.expires_on, 'proposed_start_on', cq.proposed_start_on,
                                            'admin_fee', cq.admin_fee, 'admin_fee_basis', cq.admin_fee_basis,
                                            -- A cost area left out is NULL and stays JSON null here, never [] or 0 (D-721); the screen reads "Not quoted" from it.
                                            'one_off_fees', cq.one_off_fees, 'workers_comp', cq.workers_comp, 'unemployment', cq.unemployment, 'medical', cq.medical,
                                            'annual_premium', cq.annual_premium, 'experience_mod', cq.experience_mod, 'minimum_premium', cq.minimum_premium,
                                            'fee_includes', cq.fee_includes, 'medical_rates_are', cq.medical_rates_are,
                                            'note', cq.note) END)
                       ORDER BY lower(q.peo_name), q.id)
      FROM public.quote_requests q
      -- The current quote is the newest row of the quote request (D-720).
      LEFT JOIN LATERAL (SELECT x.* FROM public.quotes x WHERE x.quote_request_id = q.id ORDER BY x.id DESC LIMIT 1) cq ON true
      WHERE q.session_id = o.intake_id), '[]'::jsonb),
    -- The notes on it, newest first.
    'notes', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('id', n.id, 'quote_request_id', n.quote_request_id, 'area', n.area, 'visibility', n.visibility, 'body', n.body,
                                          'author', public.crm_person_name(n.author_id), 'created_at', n.created_at) ORDER BY n.id DESC)
      FROM public.quote_comparison_notes n WHERE n.opportunity_id = o.id), '[]'::jsonb));
END;
$$;

-- my_quotes restated from its only definition (20261226090000_client_quotes.sql) in the same way: the employer's total must count what the broker's does.
CREATE OR REPLACE FUNCTION public.my_quotes(p_session_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  s public.chamber_sessions;
  w public.submission_workflow;
  share public.client_quote_shares;
  said public.client_quote_choices;
BEGIN
  SELECT * INTO s FROM public.chamber_sessions x WHERE x.id = p_session_id AND x.user_id = auth.uid();
  IF s.id IS NULL OR NOT public.client_quotes_on(s.firm_id) THEN
    RETURN NULL;
  END IF;
  SELECT * INTO w FROM public.submission_workflow x WHERE x.session_id = s.id;
  share := public.client_quote_share_now(s.id);
  SELECT * INTO said FROM public.client_quote_choices c WHERE c.session_id = s.id ORDER BY c.id DESC LIMIT 1;
  RETURN jsonb_build_object(
    'line', s.line,
    'wording_version', public.quote_choice_version(),
    'outcome', CASE WHEN w.status = 'won' THEN 'won' WHEN w.status IN ('lost', 'archived') THEN 'closed' ELSE 'open' END,
    'won_with', CASE WHEN w.status = 'won' THEN (SELECT q.peo_name FROM public.quote_requests q WHERE q.id = w.won_quote_request_id) END,
    'peos', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('name', a.peo_name, 'state', CASE
          WHEN NOT a.authorized THEN 'withdrawn'
          WHEN q.id IS NULL THEN 'not_sent'
          WHEN q.status = 'quoted' THEN 'quoted'
          WHEN q.status = 'declined' THEN 'declined'
          WHEN q.status = 'closed' THEN 'closed'
          ELSE 'waiting' END) ORDER BY lower(a.peo_name))
      FROM (SELECT DISTINCT ON (x.peo_id) x.* FROM public.peo_authorizations x WHERE x.session_id = s.id ORDER BY x.peo_id, x.id DESC) a
      LEFT JOIN public.quote_requests q ON q.session_id = s.id AND lower(q.peo_name) = lower(a.peo_name)), '[]'::jsonb),
    'choice', CASE WHEN said.quote_id IS NULL THEN NULL ELSE jsonb_build_object('quote_id', said.quote_id, 'peo_name', said.peo_name, 'chosen_at', said.chosen_at) END,
    'comparison', CASE WHEN share.id IS NULL THEN NULL ELSE jsonb_build_object(
      'shared_at', share.shared_at,
      -- Summed from the employer's own certified answers, as the broker's screen has it.
      'basis', (SELECT public.quote_comparison_basis(c.chamber_data, c.recorded_at) FROM public.chamber_certifications c
                WHERE c.session_id = s.id AND c.superseded_at IS NULL ORDER BY c.recorded_at DESC, c.id DESC LIMIT 1),
      -- Whether the broker's comparison counts the payroll taxes: one of its quotes, shared or not, holds them in its fee (showsPayrollTaxes, src/lib/annualTotal.ts). Only
      -- yes or no is said, never whose, so the employer's totals are the ones their broker sees.
      'payroll_taxes', EXISTS (SELECT 1 FROM public.quote_requests q
                               CROSS JOIN LATERAL (SELECT x.fee_includes FROM public.quotes x WHERE x.quote_request_id = q.id ORDER BY x.id DESC LIMIT 1) cq
                               WHERE q.session_id = s.id AND 'payroll_taxes' = ANY (cq.fee_includes))
                    OR EXISTS (SELECT 1 FROM public.opportunities o JOIN public.brought_quotes b ON b.opportunity_id = o.id
                               WHERE o.intake_id = s.id AND 'payroll_taxes' = ANY (b.fee_includes)),
      -- A PEO withdrawn since the broker shared is left out: the employer said it may not have them.
      'columns', COALESCE((
        SELECT jsonb_agg(jsonb_build_object('quote_request_id', q.id, 'peo_name', q.peo_name, 'status', q.status, 'quote', jsonb_build_object(
                           'id', cq.id, 'kind', cq.kind, 'received_on', cq.received_on, 'expires_on', cq.expires_on, 'proposed_start_on', cq.proposed_start_on,
                           'admin_fee', cq.admin_fee, 'admin_fee_basis', cq.admin_fee_basis, 'one_off_fees', cq.one_off_fees, 'workers_comp', cq.workers_comp,
                           'unemployment', cq.unemployment, 'medical', cq.medical, 'annual_premium', cq.annual_premium, 'experience_mod', cq.experience_mod,
                           'minimum_premium', cq.minimum_premium, 'fee_includes', cq.fee_includes, 'medical_rates_are', cq.medical_rates_are, 'note', NULL)) ORDER BY lower(q.peo_name), q.id)
        FROM public.quotes cq JOIN public.quote_requests q ON q.id = cq.quote_request_id AND q.session_id = s.id
        WHERE cq.id = ANY (share.quote_ids) AND public.peo_authorized(s.id, q.peo_name)), '[]'::jsonb),
      'notes', share.notes) END);
END;
$$;
