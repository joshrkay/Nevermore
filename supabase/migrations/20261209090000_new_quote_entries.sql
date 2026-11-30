-- Ways into New quote (issue #242; CRM-Q2.1, CRM-L2.2, D-441, D-1766; docs/BROKER_CRM_BUILD.md "Ways into New quote"): "Start from last year's certified answers".
-- A new opportunity's intake can start with the answers certified for an earlier opportunity on the same account, every one of them to be certified again.
-- Added to, nothing replaced (ADR 0007).
SET lock_timeout = '5s';

-- ---------- 1. What can be started from ----------
-- The newest certification still in force (superseded_at IS NULL, as account_intake_says reads it) of another opportunity's intake on the account, of the
-- line asked for (an intake is of its opportunity's line, ADR 0029). The caller's view of the account decides, as the account's page does. Internal: the two
-- functions below are the ways in.
CREATE FUNCTION public.certified_answers_to_start_from(p_account_id uuid, p_line text, p_except_opportunity uuid)
RETURNS TABLE (chamber_data jsonb, file_id text, version integer, recorded_at timestamptz, opportunity_name text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT c.chamber_data, c.file_id, c.version, c.recorded_at, o.name
  FROM public.opportunities o
  JOIN public.accounts a ON a.id = o.account_id
  JOIN public.chamber_certifications c ON c.session_id = o.intake_id
  WHERE o.account_id = p_account_id AND o.firm_id = a.firm_id AND o.line = p_line
    AND o.id IS DISTINCT FROM p_except_opportunity
    AND c.superseded_at IS NULL
    AND public.can_see_firm_record(a.firm_id, a.owner_id)
  ORDER BY c.recorded_at DESC, c.id DESC
  LIMIT 1
$$;

REVOKE ALL ON FUNCTION public.certified_answers_to_start_from(uuid, text, uuid) FROM PUBLIC, anon, authenticated;

-- For the New opportunity form: for each line, the certification an intake would start from, so the choice is offered only where there is one (D-441).
-- Names the File ID, the version, when it was certified and for which opportunity; never an answer.
CREATE FUNCTION public.account_certified_answers(p_account_id uuid, p_firm_id uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  firm uuid := public.firm_to_act_for(p_firm_id);
  a public.accounts;
BEGIN
  SELECT * INTO a FROM public.accounts x WHERE x.id = p_account_id AND x.firm_id = firm;
  IF a.id IS NULL OR NOT public.can_see_firm_record(a.firm_id, a.owner_id) THEN
    RAISE EXCEPTION 'That account isn''t available' USING ERRCODE = 'PT404';
  END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(jsonb_build_object('line', l.line, 'file_id', s.file_id, 'version', s.version, 'certified_at', s.recorded_at, 'opportunity_name', s.opportunity_name)
                     ORDER BY l.line)
    FROM (VALUES ('peo'), ('workers_comp')) AS l (line)
    CROSS JOIN LATERAL public.certified_answers_to_start_from(a.id, l.line, NULL) s), '[]'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.account_certified_answers(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.account_certified_answers(uuid, uuid) TO authenticated;

-- ---------- 2. Starting an intake from them ----------
-- start_broker_intake does every check and writes what the account holds (D-1870); then last year's answers go in under it, so where the account holds a
-- value now, the account's wins (it is the record the firm keeps current; a certification teaches it only its empty fields, CRM-Q1.2). Never the FEIN, a
-- legal entity's FEIN, the census or the owners and officers: those never leave an intake (docs/adr/0006, CRM-Q1.2). Each answer copied is the agent's entry
-- (inferred, "Your broker entered this"), saying which certification it came from, so the employer confirms every one of them again when they certify
-- (D-441). With nothing to start from, nothing is started.
CREATE FUNCTION public.start_broker_intake_from_certified(p_opportunity_id uuid, p_firm_id uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  firm uuid;
  o public.opportunities;
  src record;
  seed jsonb := '{}'::jsonb;
  prov jsonb := '{}'::jsonb;
  note text;
  made uuid;
  k text;
  v jsonb;
BEGIN
  firm := public.firm_to_act_for(p_firm_id);
  PERFORM public.assert_firm_writable(firm);
  -- Every check (another firm's or an unseen opportunity, an archived account, an opportunity that already has an intake, a lost one) and the account's facts
  -- are start_broker_intake's, in its words, before anything is said about what the account has certified.
  made := (public.start_broker_intake(p_opportunity_id, firm) ->> 'intake_id')::uuid;
  SELECT * INTO o FROM public.opportunities x WHERE x.id = p_opportunity_id;
  SELECT * INTO src FROM public.certified_answers_to_start_from(o.account_id, o.line, o.id);
  IF src.chamber_data IS NULL THEN
    -- Raised after the start, so the intake it made goes with it: with nothing to start from, nothing is started.
    RAISE EXCEPTION 'No earlier opportunity on this account has certified answers to start from' USING ERRCODE = 'P0002';
  END IF;

  note := left('From the answers certified for ' || COALESCE(src.file_id, 'an earlier intake') || ', version ' || src.version, 200);
  FOR k, v IN SELECT e.key, e.value FROM jsonb_each(src.chamber_data - ARRAY['fein', 'entities', 'census', 'owners_officers']) e LOOP
    -- An answer not given (a null, an empty text or an empty list) is not an answer to copy.
    CONTINUE WHEN v IS NULL OR v IN ('null'::jsonb, '""'::jsonb, '[]'::jsonb, '{}'::jsonb);
    seed := seed || jsonb_build_object(k, v);
    prov := prov || jsonb_build_object(k, jsonb_build_object(
      'status', 'inferred',
      'source', jsonb_build_object('kind', 'broker_entry', 'member_id', auth.uid(), 'quote', note),
      'updated_at', to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')));
  END LOOP;
  UPDATE public.chamber_sessions s
  SET chamber_data = seed || s.chamber_data, field_provenance = prov || s.field_provenance
  WHERE s.id = made;
  RETURN jsonb_build_object('intake_id', made, 'from_file_id', src.file_id, 'from_version', src.version, 'answers', (SELECT count(*) FROM jsonb_object_keys(seed)));
END;
$$;

REVOKE ALL ON FUNCTION public.start_broker_intake_from_certified(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.start_broker_intake_from_certified(uuid, uuid) TO authenticated;
