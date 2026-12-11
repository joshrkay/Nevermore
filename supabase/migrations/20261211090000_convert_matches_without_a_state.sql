-- Convert offers the account a lead's business already has, even when one side names no state (D-2470).
--
-- The Convert dialog's matches came from duplicates_of_account (D-193, D-601), whose name arm needs a state on both sides. Since New account asks for the name alone
-- and a one-click convert copies a lead that rarely has one (D-2440, D-2443), most accounts and leads hold no state, so a second lead at a business the firm already has
-- found no match, was converted in one click, and made a second account of the same name, with nothing said.
--
-- The dialog only offers: the person picks "Use <account>" or "Create account". So here, and only here, the name arm also counts a match where the account or the lead
-- has no state, as long as the two do not name different states. The name is still compared exactly (account_name_key), never by likeness. duplicates_of_account and
-- find_duplicate_account are unchanged: the certification chain places a submission on an account with no person asked, so it keeps the stricter rule.
--
-- Restated from 20261122250000_convert_lead.sql with every line kept and the one arm added.

CREATE OR REPLACE FUNCTION public.lead_convert_context(p_firm_id uuid, p_lead_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  firm uuid;
  l public.leads;
BEGIN
  firm := public.firm_to_act_for(p_firm_id);
  SELECT * INTO l FROM public.leads x WHERE x.id = p_lead_id AND x.firm_id = firm;
  IF NOT COALESCE(public.lead_visible(l), false) THEN
    RAISE EXCEPTION 'That lead isn''t available' USING ERRCODE = 'PT404';
  END IF;
  RETURN jsonb_build_object('matches', COALESCE((
    SELECT jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'city', m.city, 'state', m.state, 'reasons', to_jsonb(m.reasons)) ORDER BY m.created_at, m.id)
    FROM (
      SELECT a.id, a.name, a.city, a.state, a.created_at, array_agg(DISTINCT r.reason ORDER BY r.reason) AS reasons
      FROM (
        SELECT d.account_id, unnest(d.reasons) AS reason
        FROM public.duplicates_of_account(firm, NULL, COALESCE(NULLIF(btrim(l.business), ''), l.name), l.state, NULLIF(btrim(l.email), '')) d
        UNION ALL
        -- D-2470: the same name where one side names no state.
        SELECT a2.id, 'name'
        FROM public.accounts a2
        WHERE a2.firm_id = firm
          AND public.account_name_key(COALESCE(NULLIF(btrim(l.business), ''), l.name)) IS NOT NULL
          AND public.account_name_key(a2.name) = public.account_name_key(COALESCE(NULLIF(btrim(l.business), ''), l.name))
          AND (a2.state IS NULL OR l.state IS NULL)
      ) r
      JOIN public.accounts a ON a.id = r.account_id
      WHERE a.archived_at IS NULL AND public.can_see_firm_record(a.firm_id, a.owner_id)
      GROUP BY a.id, a.name, a.city, a.state, a.created_at
      ORDER BY a.created_at, a.id LIMIT 10) m), '[]'::jsonb));
END;
$$;
REVOKE ALL ON FUNCTION public.lead_convert_context(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lead_convert_context(uuid, uuid) TO authenticated;
