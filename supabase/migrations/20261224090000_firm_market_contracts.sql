-- Which PEOs and carriers a firm has a contract with (docs/QUOTING_PLATFORM_STORIES.md Q-1.3; docs/adr/0035; docs/BROKER_CRM_BUILD.md "## For brokers with their
-- own PEO contracts", D-2530 on; supabase/tests/firm_market_contracts.sql). A new table beside the firm's own contacts (20261127090000), replacing none (ADR 0007).

SET lock_timeout = '5s';

-- ---------- 1. The firm's say about each market ----------
-- One row for a market the firm has said something about; no row is "not said", which changes nothing anywhere. Closed to the API: a member reads their firm's
-- through firm_market_contracts_list, and an owner writes through set_firm_market_contract. It is what the firm says; nobody checks it, and it never stops a send.
CREATE TABLE public.firm_market_contracts (
  firm_id uuid NOT NULL REFERENCES public.firms (id),
  peo_id bigint NOT NULL REFERENCES public.peos (id),
  contracted boolean NOT NULL,
  -- The code the market gave the firm, such as a vendor or partner ID. Only with a contract.
  partner_code text CHECK (partner_code = btrim(partner_code) AND char_length(partner_code) BETWEEN 1 AND 60),
  -- The market's own tool a referral has to be registered in first, when it asks for that, in the firm's words.
  referral_tool text CHECK (referral_tool = btrim(referral_tool) AND char_length(referral_tool) BETWEEN 1 AND 200),
  set_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  set_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (firm_id, peo_id),
  CONSTRAINT firm_market_contracts_code_check CHECK (contracted OR partner_code IS NULL)
);
ALTER TABLE public.firm_market_contracts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.firm_market_contracts FROM PUBLIC, anon, authenticated;
CREATE INDEX firm_market_contracts_peo_idx ON public.firm_market_contracts (peo_id);

-- An owner says whether the firm has a contract with a market. NULL takes back what was said. A market with no contract has no code, so one given is dropped.
CREATE FUNCTION public.set_firm_market_contract(p_firm_id uuid, p_peo_id bigint, p_contracted boolean, p_partner_code text, p_referral_tool text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  firm uuid;
  code text := NULLIF(btrim(COALESCE(p_partner_code, '')), '');
  tool text := NULLIF(btrim(COALESCE(p_referral_tool, '')), '');
BEGIN
  firm := public.firm_to_act_for(p_firm_id);
  PERFORM public.assert_firm_writable(firm);
  IF public.firm_role(firm) IS DISTINCT FROM 'owner' THEN
    RAISE EXCEPTION 'Only an owner of the firm says which PEOs and carriers it has a contract with.' USING ERRCODE = '42501';
  END IF;
  IF p_contracted IS NULL THEN
    DELETE FROM public.firm_market_contracts c WHERE c.firm_id = firm AND c.peo_id = p_peo_id;
    RETURN;
  END IF;
  -- A market taken off the list is offered to nobody (ADR 0010); one answer for it and for one that isn't there.
  IF NOT EXISTS (SELECT 1 FROM public.peos p WHERE p.id = p_peo_id AND p.listed) THEN
    RAISE EXCEPTION 'That PEO or carrier isn''t on the list' USING ERRCODE = '22023';
  END IF;
  IF char_length(code) > 60 THEN
    RAISE EXCEPTION 'A partner code is up to 60 characters' USING ERRCODE = '22023';
  END IF;
  IF char_length(tool) > 200 THEN
    RAISE EXCEPTION 'Name the referral tool in up to 200 characters' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.firm_market_contracts (firm_id, peo_id, contracted, partner_code, referral_tool, set_by)
  VALUES (firm, p_peo_id, p_contracted, CASE WHEN p_contracted THEN code END, tool, auth.uid())
  ON CONFLICT (firm_id, peo_id) DO UPDATE
    SET contracted = EXCLUDED.contracted, partner_code = EXCLUDED.partner_code, referral_tool = EXCLUDED.referral_tool, set_by = EXCLUDED.set_by, set_at = now();
END;
$$;

REVOKE ALL ON FUNCTION public.set_firm_market_contract(uuid, bigint, boolean, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_firm_market_contract(uuid, bigint, boolean, text, text) TO authenticated;

-- What the firm has said, by market, for every member, and whether the caller may change it (an owner).
CREATE FUNCTION public.firm_market_contracts_list(p_firm_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  firm uuid;
BEGIN
  firm := public.firm_to_act_for(p_firm_id);
  RETURN jsonb_build_object(
    'can_change', public.firm_role(firm) IS NOT DISTINCT FROM 'owner',
    'contracts', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('peo_id', c.peo_id, 'peo_name', p.name, 'contracted', c.contracted, 'partner_code', c.partner_code, 'referral_tool', c.referral_tool)
                       ORDER BY lower(p.name))
      FROM public.firm_market_contracts c JOIN public.peos p ON p.id = c.peo_id
      WHERE c.firm_id = firm), '[]'::jsonb));
END;
$$;

REVOKE ALL ON FUNCTION public.firm_market_contracts_list(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.firm_market_contracts_list(uuid) TO authenticated;

-- ---------- 2. Closing a firm deletes them ----------
-- firm_closing_plan restated from its newest definition (20261203090000_templates_and_reply.sql) with every line kept, and one line for the new table.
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
    (60, 'public.leads', 'delete', 'firm_id', 'leads, the people and businesses the firm is not quoting yet, the bin with them; after their calls, notes and tasks'),
    (61, 'public.opportunities', 'delete', 'firm_id', 'opportunities (each is one search for one account); before the contacts and accounts they stand on'),
    (62, 'public.contacts', 'delete', 'firm_id', 'contacts, the people at the firm''s accounts'),
    (63, 'public.accounts', 'delete', 'firm_id', 'accounts, the businesses the firm quotes for; the intakes on their opportunities stay with their employers (below)'),
    (64, 'public.labels', 'delete', 'firm_id', 'the firm''s own list of labels; after the accounts that carried them'),
    (64, 'public.import_rows', 'delete', 'firm_id', 'what each row of an import made, by row number and with no value from the file; before the imports they are of'),
    (65, 'public.imports', 'delete', 'firm_id', 'the firm''s imports: who ran each, when, and of which file'),
    (65, 'public.firm_message_templates', 'delete', 'firm_id', 'the firm''s own opening text for its messages to a PEO or carrier'),
    (65, 'public.firm_market_contacts', 'delete', 'firm_id', 'the firm''s own contacts at PEOs and carriers: the people it deals with there'),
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
