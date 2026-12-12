-- An account's industry as a NAICS code (ADR 0032): the industry is picked from the 2022 NAICS industries, in the account's details as in the intake, and
-- its six-digit code is kept beside the words, so an intake started from the account and the eligibility check (excluded NAICS codes, ADR 0031) read a
-- code, never free text. The words stay: an industry typed in the account's own words has no code.
--
-- * accounts.naics_code: six digits or null. Which six digits name an industry changes with each NAICS edition, so the database holds the shape only, as
--   the intake's naics_code does (20261112092000); the browser holds a code to the 2022 edition (naics2022.ts).
-- * crm_account_fields() returns it.
-- * update_account() takes it last, as p_naics_code: null (a caller that doesn't send it) keeps the code the account has, '' clears it, six digits set it.
--   A new parameter is a new signature, so the old one is dropped; positional calls with the old fifteen arguments still resolve to it.
-- * start_broker_intake() writes the account's code into the intake it starts (as it writes the industry); teach_account_from_intake() fills an empty
--   code from the certified intake (as it fills an empty industry).
--
-- Deploy this migration before the front end that sends p_naics_code (src/lib/accountPageApi.ts).

SET lock_timeout = '5s';

ALTER TABLE public.accounts ADD COLUMN naics_code text CONSTRAINT accounts_naics_code_check CHECK (naics_code ~ '^[0-9]{6}$');

-- As 20261119140000 wrote it, with the code.
CREATE OR REPLACE FUNCTION public.crm_account_fields(a public.accounts)
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT jsonb_build_object(
    'id', a.id, 'version', a.version, 'name', a.name, 'trade_name', a.trade_name, 'website', a.website, 'web_domain', a.web_domain, 'phone', a.phone,
    'street', a.street, 'city', a.city, 'state', a.state, 'postal_code', a.postal_code, 'industry', a.industry, 'naics_code', a.naics_code, 'employees', a.employees,
    'states_of_operation', to_jsonb(a.states_of_operation), 'current_provider', a.current_provider, 'source', a.source,
    'archived_at', a.archived_at, 'created_at', a.created_at, 'updated_at', a.updated_at)
$$;

DROP FUNCTION public.update_account(uuid, text, text, text, text, text, text, text, text, text, integer, text[], text, uuid, integer);

-- As 20261119140000 wrote it, taking the code.
CREATE FUNCTION public.update_account(
  p_account_id uuid, p_name text, p_trade_name text, p_website text, p_phone text, p_street text, p_city text, p_state text, p_postal_code text,
  p_industry text, p_employees integer, p_states_of_operation text[], p_current_provider text, p_firm_id uuid DEFAULT NULL, p_version integer DEFAULT NULL,
  p_naics_code text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  firm uuid;
  name_in text := NULLIF(btrim(p_name), '');
  trade_in text := NULLIF(btrim(p_trade_name), '');
  website_in text := NULLIF(btrim(p_website), '');
  phone_in text := NULLIF(btrim(p_phone), '');
  street_in text := NULLIF(btrim(p_street), '');
  city_in text := NULLIF(btrim(p_city), '');
  state_in text := upper(NULLIF(btrim(p_state), ''));
  postal_in text := NULLIF(btrim(p_postal_code), '');
  industry_in text := NULLIF(btrim(p_industry), '');
  provider_in text := NULLIF(btrim(p_current_provider), '');
  naics_in text := NULLIF(btrim(p_naics_code), '');
  states_in text[];
  problem text;
  cur public.accounts;
  changed public.accounts;
BEGIN
  firm := public.firm_to_act_for(p_firm_id);
  PERFORM public.assert_firm_writable(firm);
  -- The states of operation are state codes in capitals, each once, in the order sent.
  SELECT COALESCE(array_agg(s ORDER BY first_at), '{}') INTO states_in
  FROM (SELECT upper(btrim(x)) AS s, min(n) AS first_at FROM unnest(COALESCE(p_states_of_operation, '{}')) WITH ORDINALITY AS u (x, n) GROUP BY upper(btrim(x))) d;
  problem := public.account_input_error(name_in, trade_in, website_in, phone_in, street_in, city_in, state_in, postal_in, industry_in, p_employees, states_in, provider_in);
  IF problem IS NOT NULL THEN
    RAISE EXCEPTION '%', problem USING ERRCODE = '22023';
  END IF;
  -- The industry's NAICS code (ADR 0032): six digits, or none. A call that doesn't send it keeps the code the account has.
  IF naics_in IS NOT NULL AND naics_in !~ '^[0-9]{6}$' THEN
    RAISE EXCEPTION 'An industry code is a six-digit NAICS code, such as 238160' USING ERRCODE = '22023';
  END IF;
  IF p_version IS NULL OR p_version < 1 THEN
    RAISE EXCEPTION 'This save did not say which version of the account it started from, so it was refused. Reload the page and try again.'
      USING ERRCODE = '22023';
  END IF;
  -- The row is held from here, so that a save waiting behind another save of the same account, from the same version, reads what that save left: its
  -- version, its values and its author. Without it the second would read the row as it was before the first and answer a conflict naming the version it
  -- sent, with the old values and nothing in `changed`. (A change of the owner can't slip in either way: the update below asks the version.)
  SELECT * INTO cur FROM public.accounts x WHERE x.id = p_account_id AND x.firm_id = firm FOR NO KEY UPDATE;
  IF cur.id IS NULL OR NOT public.can_see_firm_record(cur.firm_id, cur.owner_id) THEN
    RAISE EXCEPTION 'That account isn''t available' USING ERRCODE = 'PT404';
  END IF;
  IF NOT public.can_change_firm_record(cur.firm_id, cur.owner_id) THEN
    RAISE EXCEPTION '%', CASE WHEN cur.owner_id IS NULL
      THEN 'An account with no owner can only be changed by an owner of the firm.'
      ELSE 'Only the account''s owner, a lead of the owner''s team or an owner of the firm can change it.' END
      USING ERRCODE = '42501';
  END IF;
  -- The one statement that orders two saves: it touches the row only if it is still at the version the person started from.
  UPDATE public.accounts SET
    name = name_in, trade_name = trade_in, website = website_in, phone = phone_in, street = street_in, city = city_in, state = state_in,
    postal_code = postal_in, industry = industry_in,
    naics_code = CASE WHEN p_naics_code IS NULL THEN cur.naics_code ELSE naics_in END, employees = p_employees, states_of_operation = states_in, current_provider = provider_in
  WHERE id = cur.id AND version = p_version
  RETURNING * INTO changed;
  IF changed.id IS NOT NULL THEN
    RETURN jsonb_build_object('conflict', false, 'record', public.crm_account_fields(changed));
  END IF;
  -- A version the account has never had is not "someone else changed it": nobody did.
  IF p_version > cur.version THEN
    RAISE EXCEPTION 'This save names a version of the account that does not exist, so it was refused. Reload the page and try again.'
      USING ERRCODE = '22023';
  END IF;
  RETURN jsonb_build_object(
    'conflict', true,
    'currentVersion', cur.version,
    'current', jsonb_build_object(
      'name', cur.name, 'trade_name', cur.trade_name, 'website', cur.website, 'phone', cur.phone, 'street', cur.street, 'city', cur.city,
      'state', cur.state, 'postal_code', cur.postal_code, 'industry', cur.industry, 'naics_code', cur.naics_code, 'employees', cur.employees,
      'states_of_operation', to_jsonb(cur.states_of_operation), 'current_provider', cur.current_provider),
    'changed', public.record_version_changes(cur.firm_id, 'accounts', cur.id::text, p_version, cur.version));
END;
$$;

REVOKE ALL ON FUNCTION public.update_account(uuid, text, text, text, text, text, text, text, text, text, integer, text[], text, uuid, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_account(uuid, text, text, text, text, text, text, text, text, text, integer, text[], text, uuid, integer, text) TO authenticated;

-- As 20261126090000 wrote it, writing the account's code into the intake.
CREATE OR REPLACE FUNCTION public.start_broker_intake(p_opportunity_id uuid, p_firm_id uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  firm uuid;
  o public.opportunities;
  a public.accounts;
  made uuid;
  facts jsonb := '{}'::jsonb;
  prov jsonb := '{}'::jsonb;
  k text;
BEGIN
  firm := public.firm_to_act_for(p_firm_id);
  PERFORM public.assert_firm_writable(firm);
  SELECT * INTO a FROM public.accounts x WHERE x.id = (SELECT p.account_id FROM public.opportunities p WHERE p.id = p_opportunity_id AND p.firm_id = firm) FOR SHARE;
  SELECT * INTO o FROM public.opportunities x WHERE x.id = p_opportunity_id AND x.firm_id = firm FOR UPDATE;
  IF o.id IS NULL OR NOT public.can_see_firm_record(a.firm_id, a.owner_id) THEN
    RAISE EXCEPTION 'That opportunity isn''t available' USING ERRCODE = 'PT404';
  END IF;
  IF a.archived_at IS NOT NULL THEN
    RAISE EXCEPTION 'This account is archived. Nothing can be added to it.' USING ERRCODE = '55000';
  END IF;
  IF o.intake_id IS NOT NULL THEN
    RAISE EXCEPTION 'This opportunity already has an intake' USING ERRCODE = 'PT409';
  END IF;
  -- Only what the account holds: a blank field, an empty list and an account with no current provider write nothing (D-1870).
  facts := jsonb_strip_nulls(jsonb_build_object(
    'company_name', a.name, 'industry', NULLIF(btrim(a.industry), ''), 'naics_code', a.naics_code, 'employee_count', a.employees,
    'states', CASE WHEN COALESCE(cardinality(a.states_of_operation), 0) > 0 THEN to_jsonb(a.states_of_operation) END,
    'hq_state', NULLIF(btrim(a.state), ''), 'street_address', NULLIF(btrim(a.street), ''), 'website', NULLIF(btrim(a.website), ''),
    'current_peo', NULLIF(btrim(a.current_provider), ''), 'in_peo', CASE WHEN NULLIF(btrim(a.current_provider), '') IS NOT NULL THEN true END));
  FOR k IN SELECT key FROM jsonb_object_keys(facts) AS key LOOP
    prov := prov || jsonb_build_object(k, jsonb_build_object('status', 'inferred', 'source', jsonb_build_object('kind', 'broker_entry', 'member_id', auth.uid()),
                                                              'updated_at', to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')));
  END LOOP;
  -- The intake is of the opportunity's line (ADR 0029): the opportunity can hold no other (opportunities_intake_line_fkey).
  INSERT INTO public.chamber_sessions (user_id, firm_id, started_by, chamber_data, field_provenance, line) VALUES (NULL, firm, auth.uid(), facts, prov, o.line)
  RETURNING id INTO made;
  UPDATE public.opportunities SET intake_id = made WHERE id = o.id;
  RETURN jsonb_build_object('intake_id', made);
END;
$$;

-- As 20261123190000 wrote it, filling an empty code from the certified intake.
CREATE OR REPLACE FUNCTION public.teach_account_from_intake(p_intake_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  d jsonb;
  v_account uuid;
  v_firm uuid;
  v_user uuid;
  v_signer text;
  prof record;
  v_email text;
  v_names text[];
BEGIN
  SELECT o.account_id, o.firm_id, s.user_id INTO v_account, v_firm, v_user
  FROM public.opportunities o JOIN public.chamber_sessions s ON s.id = o.intake_id WHERE o.intake_id = p_intake_id;
  IF v_account IS NULL THEN
    RETURN;
  END IF;
  -- An archived account takes nothing new (D-222), so the intake teaches it nothing.
  IF EXISTS (SELECT 1 FROM public.accounts a WHERE a.id = v_account AND a.archived_at IS NOT NULL) THEN
    RETURN;
  END IF;
  SELECT c.chamber_data, c.signer_name INTO d, v_signer FROM public.chamber_certifications c WHERE c.session_id = p_intake_id ORDER BY c.version DESC, c.id DESC LIMIT 1;
  -- Only a field that is empty and that the certification answers is written, and the row is written only if something in it changes: an account the
  -- certification has nothing to add to keeps its updated_at and its version (so certifying again changes nothing, and nobody mid-edit meets a conflict).
  WITH filled AS (
    SELECT x.id,
      COALESCE(x.industry, public.crm_answer_text(d, 'industry', 200)) AS industry,
      COALESCE(x.naics_code, CASE WHEN (d ->> 'naics_code') ~ '^[0-9]{6}$' THEN d ->> 'naics_code' END) AS naics_code,
      COALESCE(x.employees, CASE WHEN jsonb_typeof(d -> 'employee_count') = 'number' AND (d ->> 'employee_count') ~ '^[0-9]{1,9}$' THEN (d ->> 'employee_count')::integer END) AS employees,
      CASE WHEN cardinality(x.states_of_operation) = 0 THEN public.crm_certified_states(d) ELSE x.states_of_operation END AS states_of_operation,
      COALESCE(x.current_provider, CASE WHEN COALESCE((d ->> 'in_peo') <> 'false', true) THEN public.crm_answer_text(d, 'current_peo', 200) END) AS current_provider,
      COALESCE(x.street, public.crm_answer_text(d, 'street_address', 200)) AS street,
      COALESCE(x.state, CASE WHEN public.is_us_state_code(public.crm_answer_text(d, 'hq_state', 2)) THEN public.crm_answer_text(d, 'hq_state', 2) END) AS state,
      COALESCE(x.website, public.crm_answer_text(d, 'website', 300)) AS website
    FROM public.accounts x WHERE x.id = v_account)
  UPDATE public.accounts t SET industry = f.industry, naics_code = f.naics_code, employees = f.employees, states_of_operation = f.states_of_operation, current_provider = f.current_provider,
    street = f.street, state = f.state, website = f.website
  FROM filled f
  WHERE t.id = f.id
    AND (t.industry, t.naics_code, t.employees, t.states_of_operation, t.current_provider, t.street, t.state, t.website)
        IS DISTINCT FROM (f.industry, f.naics_code, f.employees, f.states_of_operation, f.current_provider, f.street, f.state, f.website);

  SELECT u.email::text AS email, p.contact_name, p.phone INTO prof
  FROM (SELECT 1) one LEFT JOIN auth.users u ON u.id = v_user LEFT JOIN public.profiles p ON p.user_id = v_user;
  v_email := CASE WHEN length(prof.email) <= 254 AND prof.email ~ '^[^@[:space:]]+@[^@[:space:]]+$' THEN prof.email END;
  v_names := public.crm_split_person_name(COALESCE(NULLIF(btrim(prof.contact_name), ''), v_signer));
  IF v_names IS NOT NULL AND (v_email IS NOT NULL OR NULLIF(btrim(prof.phone), '') IS NOT NULL)
     AND (v_email IS NULL OR NOT EXISTS (SELECT 1 FROM public.contacts c WHERE c.account_id = v_account AND lower(c.email) = lower(v_email))) THEN
    INSERT INTO public.contacts (firm_id, account_id, owner_id, first_name, last_name, email, phone, is_main, prospect_user_id)
    VALUES (v_firm, v_account, NULL, v_names[1], v_names[2], v_email, left(NULLIF(btrim(prof.phone), ''), 40), NOT EXISTS (SELECT 1 FROM public.contacts m WHERE m.account_id = v_account AND m.is_main), v_user)
    ON CONFLICT (account_id, prospect_user_id) DO NOTHING;
  END IF;
END;
$$;
