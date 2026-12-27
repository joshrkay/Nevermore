-- Whether the employer's totals count the payroll taxes (docs/adr/0038; docs/BROKER_CRM_BUILD.md D-2663; supabase/tests/client_quotes.sql).
--
-- The broker's screen and the client's PDF count them when any quote on the opportunity holds them in its fee. The employer's page knew only the quotes shared with
-- them, so leaving that one out gave the same quote two totals. my_quotes restated from its newest definition (20261227090000_quote_fee_includes.sql) with every line
-- kept and `payroll_taxes` added to the comparison. Same arguments, so the grants stand.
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
