-- The annual total and the current costs on the broker's comparison (N-3.1's second and third criteria, K-4.1; D-778 built; docs/BROKER_CRM_BUILD.md "The annual total";
-- supabase/tests/comparison_basis.sql).
--
-- The total is worked out in the browser (src/lib/annualTotal.ts) so each figure comes with its arithmetic. What it is worked out from is the intake's certification in force,
-- summed here: the census's payroll by state and class code, its W-2 headcount and coverage tiers, and the current costs the intake gives. The comparison carries the sums and
-- no name, date of birth or single person's pay, and carries null until the intake is certified (and again after a change to the answers withdraws the certification).

-- ---------- 1. The sums of a certification ----------
-- A helper, not a door: closed to every API role, called only by the comparison. A 1099 contractor is neither in the payroll nor on a plan. A person with no salary or no coverage
-- tier is counted (without_salary, tiers.unknown) rather than left out, so the screen can say the sum is short instead of showing a total that is.
CREATE FUNCTION public.quote_comparison_basis(p_data jsonb, p_certified_at timestamptz)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  WITH raw AS (
    SELECT CASE WHEN jsonb_typeof(p_data -> 'census') = 'array' THEN p_data -> 'census'
                WHEN jsonb_typeof(p_data -> 'employees') = 'array' THEN p_data -> 'employees'
                ELSE '[]'::jsonb END AS census
  ), person AS (
    SELECT COALESCE(NULLIF(r ->> 'classification', ''), 'w2') AS classification,
           CASE WHEN jsonb_typeof(r -> 'annual_salary') = 'number' THEN (r ->> 'annual_salary')::numeric END AS salary,
           COALESCE(NULLIF(btrim(r ->> 'work_state'), ''), '') AS state,
           COALESCE(NULLIF(btrim(r ->> 'class_code'), ''), '') AS class_code,
           CASE WHEN r ->> 'coverage_tier' IN ('EE', 'EE+SP', 'EE+CH', 'FAM', 'WAIVE') THEN r ->> 'coverage_tier' ELSE 'unknown' END AS tier
    FROM raw, jsonb_array_elements(raw.census) r
    WHERE jsonb_typeof(r) = 'object'
  ), w2 AS (SELECT * FROM person WHERE classification = 'w2'),
  plans AS (
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
             'name', COALESCE(NULLIF(btrim(left(m ->> 'name', 200)), ''), 'The current plan'),
             'carrier', NULLIF(btrim(left(m ->> 'carrier', 200)), ''),
             'rate_ee', CASE WHEN jsonb_typeof(m -> 'rate_ee') = 'number' THEN m -> 'rate_ee' END,
             'rate_ee_sp', CASE WHEN jsonb_typeof(m -> 'rate_ee_sp') = 'number' THEN m -> 'rate_ee_sp' END,
             'rate_ee_ch', CASE WHEN jsonb_typeof(m -> 'rate_ee_ch') = 'number' THEN m -> 'rate_ee_ch' END,
             'rate_fam', CASE WHEN jsonb_typeof(m -> 'rate_fam') = 'number' THEN m -> 'rate_fam' END) ORDER BY ord), '[]'::jsonb) AS list
    FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_data -> 'medical_plans') = 'array' THEN p_data -> 'medical_plans' ELSE '[]'::jsonb END) WITH ORDINALITY AS t(m, ord)
    WHERE jsonb_typeof(m) = 'object'
  )
  SELECT jsonb_build_object(
    'certified_at', p_certified_at,
    'employees', (SELECT count(*) FROM w2),
    'contractors', (SELECT count(*) FROM person WHERE classification <> 'w2'),
    'payroll', COALESCE((SELECT sum(salary) FROM w2), 0),
    'without_salary', (SELECT count(*) FROM w2 WHERE salary IS NULL),
    'by_class', COALESCE((SELECT jsonb_agg(jsonb_build_object('state', g.state, 'class_code', g.class_code, 'employees', g.n, 'payroll', g.pay) ORDER BY g.state, g.class_code)
                          FROM (SELECT state, class_code, count(*) AS n, COALESCE(sum(salary), 0) AS pay FROM w2 GROUP BY state, class_code) g), '[]'::jsonb),
    'tiers', jsonb_build_object(
      'EE', (SELECT count(*) FROM w2 WHERE tier = 'EE'), 'EE+SP', (SELECT count(*) FROM w2 WHERE tier = 'EE+SP'), 'EE+CH', (SELECT count(*) FROM w2 WHERE tier = 'EE+CH'),
      'FAM', (SELECT count(*) FROM w2 WHERE tier = 'FAM'), 'WAIVE', (SELECT count(*) FROM w2 WHERE tier = 'WAIVE'), 'unknown', (SELECT count(*) FROM w2 WHERE tier = 'unknown')),
    -- The rates the plan has now, never the renewal rates.
    'current', jsonb_build_object(
      'carrier', NULLIF(btrim(left(p_data ->> 'current_carrier', 200)), ''),
      'medical_plans', (SELECT list FROM plans),
      'wc_carrier', NULLIF(btrim(left(p_data ->> 'wc_carrier', 200)), ''),
      'wc_annual_premium', CASE WHEN jsonb_typeof(p_data -> 'wc_annual_premium') = 'number' THEN p_data -> 'wc_annual_premium' END))
$$;

REVOKE ALL ON FUNCTION public.quote_comparison_basis(jsonb, timestamptz) FROM PUBLIC, anon, authenticated;

-- ---------- 2. The comparison carries it ----------
-- Restated from its newest definition (20261126090000_lines.sql) with every line kept and one added: basis. Same arguments, so the grants stand.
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
