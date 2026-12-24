-- Quotes a broker already has, compared on an opportunity (docs/adr/0037; docs/BROKER_CRM_BUILD.md D-2580 on; supabase/tests/brought_quotes.sql).
--
-- A quote (public.quotes) hangs from a quote request, which exists only once a certified, authorized intake was sent to that PEO. A broker who already holds quotes
-- from elsewhere has none of that, and a quote request made up for them would say Nevermore sent what it never sent. So these are kept apart, on the opportunity:
-- one row for each PEO (each carrier, on a workers' comp search), holding what a quote of the opportunity's line holds and nothing about a send.

-- ---------- 1. The quotes ----------
CREATE TABLE public.brought_quotes (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  firm_id uuid NOT NULL REFERENCES public.firms (id),
  opportunity_id uuid NOT NULL REFERENCES public.opportunities (id) ON DELETE CASCADE,
  -- As the broker says it: a PEO need not be on Nevermore's list.
  peo_name text NOT NULL CHECK (char_length(btrim(peo_name)) BETWEEN 1 AND 80),
  kind text NOT NULL CHECK (kind IN ('estimate', 'firm_offer')),
  received_on date,
  expires_on date,
  proposed_start_on date,
  admin_fee numeric CHECK (admin_fee >= 0 AND admin_fee <= 100000),
  admin_fee_basis text CHECK (admin_fee_basis IN ('per_employee_per_month', 'percent_of_payroll')),
  -- A cost area the quote leaves out is NULL, never an empty list or 0 (D-721).
  one_off_fees jsonb CHECK (public.quote_one_off_fees_valid(one_off_fees)),
  workers_comp jsonb CHECK (public.quote_workers_comp_valid(workers_comp)),
  unemployment jsonb CHECK (public.quote_unemployment_valid(unemployment)),
  medical jsonb CHECK (public.quote_medical_valid(medical)),
  annual_premium numeric CHECK (annual_premium >= 0 AND annual_premium <= 100000000),
  experience_mod numeric CHECK (experience_mod >= 0 AND experience_mod <= 10),
  minimum_premium numeric CHECK (minimum_premium >= 0 AND minimum_premium <= 100000000),
  note text CHECK (char_length(note) <= 2000),
  -- The names of the files its figures were read from. The files themselves are never kept.
  file_names text[] NOT NULL DEFAULT '{}' CHECK (cardinality(file_names) <= 10),
  saved_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  saved_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((admin_fee IS NULL) = (admin_fee_basis IS NULL)),
  CHECK (admin_fee_basis IS DISTINCT FROM 'percent_of_payroll' OR admin_fee <= 100)
);
COMMENT ON TABLE public.brought_quotes IS 'Quotes a firm already had, put on an opportunity to compare (glossary: Brought quote). Never sent for through Nevermore.';
ALTER TABLE public.brought_quotes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.brought_quotes FROM PUBLIC, anon, authenticated;
REVOKE ALL ON SEQUENCE public.brought_quotes_id_seq FROM PUBLIC, anon, authenticated;
-- One for each PEO of an opportunity, whatever the letter case: saving again replaces it.
CREATE UNIQUE INDEX brought_quotes_one_per_peo ON public.brought_quotes (opportunity_id, lower(peo_name));
CREATE INDEX brought_quotes_firm_idx ON public.brought_quotes (firm_id);

-- ---------- 2. Reading them ----------
-- Whoever sees the opportunity's account (D-422), with the one refusal (PT404) opportunity_quote_comparison gives. can_change is what the writers below ask.
CREATE FUNCTION public.brought_quotes_list(p_firm_id uuid, p_opportunity_id uuid)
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
  SELECT * INTO o FROM public.opportunities x WHERE x.id = p_opportunity_id AND x.firm_id = p_firm_id;
  SELECT * INTO a FROM public.accounts x WHERE x.id = o.account_id AND x.firm_id = o.firm_id;
  IF o.id IS NULL OR a.id IS NULL OR NOT public.can_see_firm_record(a.firm_id, a.owner_id) THEN
    RAISE EXCEPTION 'That opportunity isn''t available' USING ERRCODE = 'PT404';
  END IF;
  RETURN jsonb_build_object(
    'can_change', a.archived_at IS NULL AND public.opportunity_stage(o.id) NOT IN ('won', 'lost'),
    'quotes', COALESCE((
      SELECT jsonb_agg(to_jsonb(b) - 'firm_id' - 'opportunity_id' - 'saved_by' || jsonb_build_object('saved_by', public.crm_person_name(b.saved_by)) ORDER BY lower(b.peo_name), b.id)
      FROM public.brought_quotes b WHERE b.opportunity_id = o.id), '[]'::jsonb));
END;
$$;
REVOKE ALL ON FUNCTION public.brought_quotes_list(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.brought_quotes_list(uuid, uuid) TO authenticated;

-- ---------- 3. Writing them ----------
-- The opportunity a caller may change these quotes on, or the refusal. A helper, not a door: closed to every API role, it runs as the writers below that call it. The opportunity's row is held, so two saves
-- on it take turns and the cap below holds. Each writer asks assert_firm_writable itself first.
CREATE FUNCTION public.opportunity_for_brought_quotes(p_firm_id uuid, p_opportunity_id uuid)
RETURNS public.opportunities
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  o public.opportunities;
  a public.accounts;
BEGIN
  -- The account before the opportunity, as every writer of both takes them (start_broker_intake).
  SELECT * INTO a FROM public.accounts x WHERE x.id = (SELECT p.account_id FROM public.opportunities p WHERE p.id = p_opportunity_id AND p.firm_id = p_firm_id) FOR SHARE;
  SELECT * INTO o FROM public.opportunities x WHERE x.id = p_opportunity_id AND x.firm_id = p_firm_id FOR NO KEY UPDATE;
  IF o.id IS NULL OR a.id IS NULL OR NOT public.can_see_firm_record(a.firm_id, a.owner_id) THEN
    RAISE EXCEPTION 'That opportunity isn''t available' USING ERRCODE = 'PT404';
  END IF;
  IF a.archived_at IS NOT NULL THEN
    RAISE EXCEPTION 'This account is archived. Nothing on its opportunities can be changed.' USING ERRCODE = '55000';
  END IF;
  IF public.opportunity_stage(o.id) IN ('won', 'lost') THEN
    RAISE EXCEPTION 'This opportunity is closed, so its quotes can''t be changed.' USING ERRCODE = '55000';
  END IF;
  RETURN o;
END;
$$;
REVOKE ALL ON FUNCTION public.opportunity_for_brought_quotes(uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.save_brought_quote(
  p_firm_id uuid, p_opportunity_id uuid, p_peo_name text, p_kind text, p_received_on date DEFAULT NULL, p_expires_on date DEFAULT NULL, p_start_on date DEFAULT NULL,
  p_admin_fee numeric DEFAULT NULL, p_admin_fee_basis text DEFAULT NULL, p_one_off_fees jsonb DEFAULT NULL, p_workers_comp jsonb DEFAULT NULL,
  p_unemployment jsonb DEFAULT NULL, p_medical jsonb DEFAULT NULL, p_note text DEFAULT NULL,
  p_annual_premium numeric DEFAULT NULL, p_experience_mod numeric DEFAULT NULL, p_minimum_premium numeric DEFAULT NULL, p_file_names text[] DEFAULT NULL)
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
                                     unemployment, medical, annual_premium, experience_mod, minimum_premium, note, file_names, saved_by)
  VALUES (o.firm_id, o.id, name_in, p_kind, p_received_on, p_expires_on, p_start_on, p_admin_fee, p_admin_fee_basis, p_one_off_fees, p_workers_comp,
          p_unemployment, p_medical, p_annual_premium, p_experience_mod, p_minimum_premium, note_in, files, auth.uid())
  ON CONFLICT (opportunity_id, lower(peo_name)) DO UPDATE
    SET peo_name = EXCLUDED.peo_name, kind = EXCLUDED.kind, received_on = EXCLUDED.received_on, expires_on = EXCLUDED.expires_on, proposed_start_on = EXCLUDED.proposed_start_on,
        admin_fee = EXCLUDED.admin_fee, admin_fee_basis = EXCLUDED.admin_fee_basis, one_off_fees = EXCLUDED.one_off_fees, workers_comp = EXCLUDED.workers_comp,
        unemployment = EXCLUDED.unemployment, medical = EXCLUDED.medical, annual_premium = EXCLUDED.annual_premium, experience_mod = EXCLUDED.experience_mod,
        minimum_premium = EXCLUDED.minimum_premium, note = EXCLUDED.note, file_names = EXCLUDED.file_names, saved_by = EXCLUDED.saved_by, saved_at = now()
  RETURNING id INTO made;
  RETURN made;
END;
$$;
REVOKE ALL ON FUNCTION public.save_brought_quote(uuid, uuid, text, text, date, date, date, numeric, text, jsonb, jsonb, jsonb, jsonb, text, numeric, numeric, numeric, text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_brought_quote(uuid, uuid, text, text, date, date, date, numeric, text, jsonb, jsonb, jsonb, jsonb, text, numeric, numeric, numeric, text[]) TO authenticated;

-- Takes one off the opportunity. One already gone is no error: the caller wanted it gone.
CREATE FUNCTION public.remove_brought_quote(p_firm_id uuid, p_opportunity_id uuid, p_id bigint)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  firm uuid;
  o public.opportunities;
BEGIN
  firm := public.firm_to_act_for(p_firm_id);
  PERFORM public.assert_firm_writable(firm);
  o := public.opportunity_for_brought_quotes(firm, p_opportunity_id);
  DELETE FROM public.brought_quotes b WHERE b.id = p_id AND b.opportunity_id = o.id;
END;
$$;
REVOKE ALL ON FUNCTION public.remove_brought_quote(uuid, uuid, bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.remove_brought_quote(uuid, uuid, bigint) TO authenticated;

-- ---------- 4. Closing a firm deletes them ----------
-- firm_closing_plan restated from its newest definition (20261224100000_firm_market_contracts.sql) with every line kept, one line for the new table, and
-- the firm_logos line of 20261224090000_client_comparison.sql, which that definition replaced without it.
CREATE OR REPLACE FUNCTION public.firm_closing_plan()
RETURNS TABLE (ord integer, src text, action text, firm_column text, why text)
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT * FROM (VALUES
    -- Deleted: the firm's own working data.
    (10, 'public.firm_invitations', 'delete', 'firm_id', 'pending and past invitations to join'),
    (11, 'public.intake_invitations', 'delete', 'firm_id', 'the invitations of broker-started intakes to their employers (the link, never its token); the intakes stay with their employers'),
    (20, 'public.firm_organisations', 'delete', 'firm_id', 'the listed Google domains and Microsoft tenants'),
    (30, 'public.join_requests', 'delete', 'firm_id', 'requests to join'),
    (40, 'public.table_preferences', 'delete', 'firm_id', 'each person''s column choices'),
    (50, 'public.saved_views', 'delete', 'firm_id', 'saved views'),
    (55, 'public.record_history', 'delete', 'firm_id', 'the history of each record: who created it and every change to its fields; it goes with the record'),
    (56, 'public.recent_records', 'delete', 'firm_id', 'each person''s last opened records, for the search box'),
    (56, 'public.bulk_change_records', 'delete', 'firm_id', 'what each bulk change did to each record, kept for ten minutes'' undo'),
    (57, 'public.bulk_changes', 'delete', 'firm_id', 'bulk changes, kept for ten minutes'' undo'),
    (60, 'public.referral_partners', 'delete', 'firm_id', 'referral partners'),
    (54, 'public.commission_payments', 'delete', 'firm_id', 'commission payments (what the firm received for its placements); before the placements and accounts they stand on'),
    (56, 'public.renewals', 'delete', 'firm_id', 'renewals (the dates an account''s cover comes up); before the placements they come from and the opportunities working them'),
    (57, 'public.placements', 'delete', 'firm_id', 'placements (what the firm placed for its accounts); before the opportunities and accounts they stand on'),
    (57, 'public.merged_records', 'delete', 'firm_id', 'where each merged-away account or contact went, so its old address led to the kept one'),
    (58, 'public.activities', 'delete', 'firm_id', 'calls, notes and tasks on the firm''s accounts, contacts and leads; before the opportunities, contacts and accounts they stand on'),
    (58, 'public.conversation_file_downloads', 'delete', 'firm_id', 'each download of a file link on the firm''s contact mail; before the links they are of'),
    (58, 'public.conversation_message_files', 'delete', 'firm_id', 'the file links on the firm''s contact mail (the files stay with their intakes); before the messages they are on'),
    (58, 'public.conversation_message_attachments', 'delete', 'firm_id', 'the files received on the firm''s contact and lead mail, each one''s name, size and scan; before the messages they are on'),
    (58, 'public.conversation_messages', 'delete', 'firm_id', 'the mail with the firm''s contacts and leads; before the conversations they are on'),
    (58, 'public.conversations', 'delete', 'firm_id', 'the conversations with the firm''s contacts and leads, their reply addresses with them; before the contacts and leads they are with'),
    (59, 'public.account_labels', 'delete', 'firm_id', 'the labels on the firm''s accounts; before the accounts they stand on'),
    (59, 'public.lead_labels', 'delete', 'firm_id', 'the labels on the firm''s leads; before the leads they stand on'),
    (59, 'public.quote_comparison_notes', 'delete', 'firm_id', 'the broker''s notes on the comparison of an opportunity''s quotes, internal and for the client: the firm''s own working notes; before the opportunities they are on'),
    (59, 'public.brought_quotes', 'delete', 'firm_id', 'quotes the firm already had and put on an opportunity to compare: the firm''s own working copy of their figures; before the opportunities they are on'),
    (60, 'public.leads', 'delete', 'firm_id', 'leads, the people and businesses the firm is not quoting yet, the bin with them; after their calls, notes and tasks'),
    (61, 'public.opportunities', 'delete', 'firm_id', 'opportunities (each is one search for one account); before the contacts and accounts they stand on'),
    (62, 'public.contacts', 'delete', 'firm_id', 'contacts, the people at the firm''s accounts'),
    (63, 'public.accounts', 'delete', 'firm_id', 'accounts, the businesses the firm quotes for; the intakes on their opportunities stay with their employers (below)'),
    (64, 'public.labels', 'delete', 'firm_id', 'the firm''s own list of labels; after the accounts that carried them'),
    (64, 'public.import_rows', 'delete', 'firm_id', 'what each row of an import made, by row number and with no value from the file; before the imports they are of'),
    (65, 'public.imports', 'delete', 'firm_id', 'the firm''s imports: who ran each, when, and of which file'),
    (65, 'public.firm_message_templates', 'delete', 'firm_id', 'the firm''s own opening text for its messages to a PEO or carrier'),
    (65, 'public.firm_market_contacts', 'delete', 'firm_id', 'the firm''s own contacts at PEOs and carriers: the people it deals with there'),
    (65, 'public.firm_logos', 'delete', 'firm_id', 'the firm''s logo, printed on the comparison it makes for a client'),
    (65, 'public.firm_market_contracts', 'delete', 'firm_id', 'which PEOs and carriers the firm said it has a contract with, and the codes they gave it'),
    (65, 'public.market_requests', 'delete', 'firm_id', 'the firm''s requests for a PEO or carrier that wasn''t listed, each with its answer'),
    (65, 'public.firm_licences', 'delete', 'firm_id', 'the states and lines the firm said it was licensed in'),
    (65, 'public.firm_licence_records', 'delete', 'firm_id', 'the firm''s National Producer Number and when its licences were last checked'),
    (70, 'public.firm_teams', 'delete', 'firm_id', 'teams (the memberships that named one are cleared first)'),
    -- Kept, and why.
    (900, 'public.bundle_links', 'keep', NULL, 'a quote request''s links to its bundle: they go with the intake, under the intake retention rules'),
    (900, 'storage.objects WHERE bucket_id = ''bundle-links''', 'keep', NULL, 'an intake''s files: a bundle link''s made files, deleted with the intake'),
    (900, 'public.firms', 'keep', NULL, 'the row stays: its address stays taken for twelve months and its record must still exist'),
    (900, 'public.firm_memberships', 'keep', NULL, 'every membership is ended, not deleted: a membership is the dated record of who belonged (it is never changed)'),
    (900, 'public.firm_member_suspensions', 'keep', NULL, 'each open one is ended; the rows are the dated record of who was suspended'),
    (900, 'public.firm_activity', 'keep', NULL, 'the firm''s own record is pruned after ninety days by its own job (D-45)'),
    (900, 'public.firm_suspensions', 'keep', NULL, 'the platform''s record of suspensions'),
    (900, 'public.firm_closures', 'keep', NULL, 'the platform''s record of this: when it was asked, by whom, when it closed, and what was deleted, without content'),
    (900, 'public.support_sessions', 'keep', NULL, 'the platform''s record of each time Nevermore looked at the firm: who, why, when it started and ended (a session ends when the firm closes)'),
    (900, 'public.advisor_field_reviews', 'keep', NULL, 'an intake''s: it stays for its employer under the intake retention rules'),
    (900, 'public.advisor_notes', 'keep', NULL, 'an intake''s'),
    (900, 'public.advisor_review_events', 'keep', NULL, 'an intake''s'),
    (900, 'public.ai_extraction_events', 'keep', NULL, 'an intake''s'),
    (900, 'public.chamber_certifications', 'keep', NULL, 'an intake''s'),
    (900, 'public.chamber_sessions', 'keep', NULL, 'the intakes: they belong to the employer who made them and are not the firm''s to delete'),
    (900, 'public.document_events', 'keep', NULL, 'an intake''s'),
    (900, 'public.documents', 'keep', NULL, 'an intake''s'),
    (900, 'public.information_requests', 'keep', NULL, 'an intake''s'),
    (900, 'public.intake_consents', 'keep', NULL, 'the employer''s own agreement'),
    (900, 'public.intake_access_ends', 'keep', NULL, 'each time an employer ended the firm''s access to an intake: appended only, naming the firm, the intake and the employer and holding no answers'),
    (900, 'public.intake_deletions', 'keep', NULL, 'the record that an intake was deleted, kept after it'),
    (900, 'public.intake_lifecycle_events', 'keep', NULL, 'an intake''s'),
    (900, 'public.manuscript_versions', 'keep', NULL, 'an intake''s'),
    (900, 'public.peo_authorizations', 'keep', NULL, 'the employer''s own say over which PEOs may receive their packet; an intake''s'),
    (900, 'public.peo_registrations', 'keep', NULL, 'the firm''s proof of each send to a PEO (firm, PEO, the employer''s FEIN or name and state, version, time): appended only, so nobody deletes it, the closing included; it stays as the record that the send happened, and still warns another firm sending the same employer to that PEO (D-1635)'),
    (900, 'public.profiles', 'keep', NULL, 'the employer''s own profile'),
    (900, 'public.quote_request_addresses', 'keep', NULL, 'a quote request''s: quote requests belong to an intake'),
    (900, 'public.quote_request_events', 'keep', NULL, 'a quote request''s'),
    (900, 'public.quote_request_message_attachments', 'keep', NULL, 'a quote request''s'),
    (900, 'public.quote_request_messages', 'keep', NULL, 'a quote request''s mail thread with a PEO'),
    (900, 'public.quote_request_messages WHERE quote_request_id IS NULL', 'keep', NULL, 'held mail from a PEO: held for the platform once the firm has no members, and discarded by the holding list''s own schedule'),
    (900, 'public.quote_request_notes', 'keep', NULL, 'a quote request''s'),
    (900, 'public.quote_request_thread_reads', 'keep', NULL, 'a quote request''s'),
    (900, 'public.quote_requests', 'keep', NULL, 'an intake''s'),
    (900, 'public.quotes', 'keep', NULL, 'a quote request''s: what a PEO quoted on it, the whole offer; quote requests belong to an intake'),
    (900, 'public.submission_status_history', 'keep', NULL, 'an intake''s'),
    (900, 'public.submission_workflow', 'keep', NULL, 'an intake''s'),
    (900, 'storage.objects WHERE bucket_id = ''documents''', 'keep', NULL, 'an intake''s files'),
    (900, 'storage.objects WHERE bucket_id = ''manuscripts''', 'keep', NULL, 'an intake''s files'),
    (900, 'storage.objects WHERE bucket_id = ''contact-mail''', 'keep', NULL, 'the bytes of files received on the firm''s contact mail: unreadable once the closing deletes their rows (the bucket is read only through a stored attachment''s row), and not removable from SQL (D-667)'),
    (900, 'storage.objects WHERE bucket_id = ''peo-mail''', 'keep', NULL, 'an intake''s files')
  ) AS t (ord, src, action, firm_column, why)
$$;
