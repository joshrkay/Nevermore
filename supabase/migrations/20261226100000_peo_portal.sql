-- The PEO portal (joshrkay/Nevermore#87; docs/BROKER_CRM_BUILD.md D-2640 on; GLOSSARY.md "PEO underwriter"; supabase/tests/peo_portal.sql). An advisor invites an underwriter
-- at one PEO by email. The underwriter signs in with an emailed code and reads, and only reads, what that firm has sent that PEO, while the quote request is open.
--
-- It is off until counsel's wording is on file (docs/LEGAL_REVIEW.md): peo_portal_on() is the one switch. While it is off nobody can be invited and an underwriter reads nothing.

SET lock_timeout = '5s';

-- ---------- 1. The switch, and the terms in force ----------
-- When counsel's wording is recorded, a migration replaces the first body with SELECT p_firm_id IS NOT NULL, and the second with the approved version.
CREATE FUNCTION public.peo_portal_on(p_firm_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT false
$$;
REVOKE ALL ON FUNCTION public.peo_portal_on(uuid) FROM PUBLIC, anon, authenticated, service_role;

-- The browser holds the same version beside the words (src/data/legalWording.ts); src/data/schemaSync.test.ts keeps the two equal.
CREATE FUNCTION public.peo_portal_terms_version()
RETURNS text
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
AS $$
  SELECT
    -- sync:begin peo_portal_terms_version
    '2026-12-draft-1'::text
    -- sync:end peo_portal_terms_version
$$;

-- ---------- 2. Who may sign in for a PEO ----------
-- One row for each invitation, never deleted while the firm exists: who invited whom, when they agreed to the terms, who removed them and when. That is the log of invites and
-- removals. A row is one firm's: an underwriter two firms invited has two, and each firm sees and removes only its own.
CREATE TABLE public.peo_underwriters (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  firm_id uuid NOT NULL REFERENCES public.firms (id),
  peo_id bigint NOT NULL REFERENCES public.peos (id),
  email text NOT NULL CHECK (email = lower(btrim(email)) AND char_length(email) BETWEEN 3 AND 254),
  name text CHECK (name = btrim(name) AND char_length(name) BETWEEN 1 AND 200),
  invited_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  invited_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '14 days',
  user_id uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  joined_at timestamptz,
  terms_version text,
  terms_text text CHECK (char_length(terms_text) BETWEEN 1 AND 20000),
  removed_at timestamptz,
  removed_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  CONSTRAINT peo_underwriters_joined_whole CHECK ((joined_at IS NULL) = (terms_version IS NULL) AND (joined_at IS NULL) = (terms_text IS NULL))
);
-- One account at one PEO: a firm has an address on its list once, for one PEO.
CREATE UNIQUE INDEX peo_underwriters_once ON public.peo_underwriters (firm_id, email) WHERE removed_at IS NULL;
CREATE INDEX peo_underwriters_user_idx ON public.peo_underwriters (user_id) WHERE removed_at IS NULL;
CREATE INDEX peo_underwriters_email_idx ON public.peo_underwriters (email) WHERE removed_at IS NULL;
CREATE INDEX peo_underwriters_peo_idx ON public.peo_underwriters (peo_id);
COMMENT ON TABLE public.peo_underwriters IS 'A person at one PEO a firm lets read what it sent that PEO (glossary: PEO underwriter).';
ALTER TABLE public.peo_underwriters ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.peo_underwriters FROM PUBLIC, anon, authenticated, service_role;

-- ---------- 3. The firm's side ----------
-- Any member invites, as any member adds a contact there. An invitation nobody has taken up is replaced by the next one to the same address.
CREATE FUNCTION public.invite_peo_underwriter(p_firm_id uuid, p_peo_id bigint, p_email text, p_name text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  -- sync:begin peo_underwriter_cap
  max_underwriters constant integer := 10;
  -- sync:end peo_underwriter_cap
  firm uuid := public.firm_to_act_for(p_firm_id);
  market public.peos;
  clean_email text := lower(btrim(COALESCE(p_email, '')));
  clean_name text := NULLIF(btrim(COALESCE(p_name, '')), '');
  problem text;
  now_there public.peo_underwriters;
  made public.peo_underwriters;
BEGIN
  -- Locks the firm's row, so two invitations at once count each other.
  PERFORM public.assert_firm_writable(firm);
  IF NOT public.peo_portal_on(firm) THEN
    RAISE EXCEPTION 'The PEO portal isn''t available yet.' USING ERRCODE = '55000';
  END IF;
  SELECT * INTO market FROM public.peos p WHERE p.id = p_peo_id AND p.listed;
  IF market.id IS NULL THEN
    RAISE EXCEPTION 'That PEO or carrier isn''t on the list' USING ERRCODE = '22023';
  END IF;
  IF clean_email = '' THEN
    RAISE EXCEPTION 'Enter the underwriter''s email address.' USING ERRCODE = '22023';
  END IF;
  problem := public.peo_contact_error(COALESCE(clean_name, clean_email), NULL, clean_email, NULL);
  IF problem IS NOT NULL THEN
    RAISE EXCEPTION '%', problem USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM public.firm_memberships m JOIN auth.users u ON u.id = m.user_id
             WHERE m.firm_id = firm AND public.membership_is_current(m.valid_from, m.valid_until) AND lower(u.email) = clean_email) THEN
    RAISE EXCEPTION '% is a member of your firm, so they can''t be a PEO''s underwriter.', clean_email USING ERRCODE = '22023';
  END IF;
  SELECT * INTO now_there FROM public.peo_underwriters x WHERE x.firm_id = firm AND x.email = clean_email AND x.removed_at IS NULL;
  IF now_there.id IS NOT NULL AND now_there.peo_id <> market.id THEN
    RAISE EXCEPTION '% is already on your firm''s list for %. Remove them there first.', clean_email, (SELECT p.name FROM public.peos p WHERE p.id = now_there.peo_id) USING ERRCODE = '22023';
  END IF;
  IF now_there.joined_at IS NOT NULL THEN
    RAISE EXCEPTION '% can already sign in for %.', clean_email, market.name USING ERRCODE = '22023';
  END IF;
  UPDATE public.peo_underwriters SET removed_at = now(), removed_by = auth.uid() WHERE id = now_there.id;
  IF (SELECT count(*) FROM public.peo_underwriters x WHERE x.firm_id = firm AND x.peo_id = market.id AND x.removed_at IS NULL) >= max_underwriters THEN
    RAISE EXCEPTION 'Your firm can have at most % people at % in the portal. Remove one to invite another.', max_underwriters, market.name USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.peo_underwriters (firm_id, peo_id, email, name, invited_by) VALUES (firm, market.id, clean_email, clean_name, auth.uid()) RETURNING * INTO made;
  RETURN jsonb_build_object('id', made.id, 'email', made.email, 'name', made.name, 'peo_name', market.name, 'expires_at', made.expires_at,
                            'firm_name', (SELECT f.name FROM public.firms f WHERE f.id = firm));
END;
$$;
REVOKE ALL ON FUNCTION public.invite_peo_underwriter(uuid, bigint, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.invite_peo_underwriter(uuid, bigint, text, text) TO authenticated;

-- Works while the portal is off too: taking access away is never held up. One answer (PT404) for one that isn't there and for another firm's.
CREATE FUNCTION public.remove_peo_underwriter(p_firm_id uuid, p_id bigint)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  firm uuid := public.firm_to_act_for(p_firm_id);
BEGIN
  PERFORM public.assert_firm_writable(firm);
  UPDATE public.peo_underwriters SET removed_at = now(), removed_by = auth.uid() WHERE id = p_id AND firm_id = firm AND removed_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'That person isn''t on the list any more.' USING ERRCODE = 'PT404';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.remove_peo_underwriter(uuid, bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.remove_peo_underwriter(uuid, bigint) TO authenticated;

-- The firm's list for one PEO, those removed too: the newest first.
CREATE FUNCTION public.peo_underwriters_list(p_firm_id uuid, p_peo_id bigint)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  firm uuid := public.firm_to_act_for(p_firm_id);
BEGIN
  RETURN jsonb_build_object('on', public.peo_portal_on(firm), 'people', COALESCE((
    SELECT jsonb_agg(jsonb_build_object('id', x.id, 'email', x.email, 'name', x.name, 'invited_at', x.invited_at, 'invited_by', public.crm_person_name(x.invited_by),
                                        'expires_at', x.expires_at, 'joined_at', x.joined_at, 'removed_at', x.removed_at, 'removed_by', public.crm_person_name(x.removed_by)) ORDER BY x.id DESC)
    FROM public.peo_underwriters x WHERE x.firm_id = firm AND x.peo_id = p_peo_id), '[]'::jsonb));
END;
$$;
REVOKE ALL ON FUNCTION public.peo_underwriters_list(uuid, bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.peo_underwriters_list(uuid, bigint) TO authenticated;

-- ---------- 4. What one account may read ----------
-- The one rule of the portal, asked by every read below and again for each file. For the account: the files last sent on each quote request it may open now. All of it holds at once:
--   the firm invited this account for that PEO, and has not removed it; the portal is on, and the firm is neither suspended nor closed;
--   the employer authorizes that PEO, and has not ended the firm's access (peo_authorized);
--   the quote request is open, and the search is not lost, archived or won with another PEO;
--   the files are those made for the version last sent, and nobody has revoked them.
-- The link in the email stops after its 30 days; the portal goes on, because here the reader is known and the quote request is still open. The link's token hash is never read here.
CREATE FUNCTION public.peo_portal_open_links(p_user_id uuid)
RETURNS TABLE (quote_request_id bigint, session_id uuid, firm_id uuid, version integer, folder uuid, files jsonb, open_items jsonb)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT l.quote_request_id, l.session_id, l.firm_id, l.version, l.folder, l.files, l.open_items
  FROM public.peo_underwriters u
  JOIN public.peos p ON p.id = u.peo_id
  JOIN public.quote_requests q ON lower(q.peo_name) = lower(p.name) AND q.status IN ('sent', 'acknowledged', 'question_open', 'quoted')
  JOIN public.chamber_sessions s ON s.id = q.session_id AND s.firm_id = u.firm_id
  JOIN public.submission_workflow w ON w.session_id = s.id AND w.status NOT IN ('lost', 'archived') AND (w.status <> 'won' OR w.won_quote_request_id = q.id)
  JOIN public.bundle_links l ON l.quote_request_id = q.id AND l.firm_id = u.firm_id AND l.version = q.sent_version AND l.revoked_at IS NULL
  WHERE u.user_id = p_user_id AND u.joined_at IS NOT NULL AND u.removed_at IS NULL
    AND public.peo_portal_on(u.firm_id) AND NOT public.firm_is_suspended(u.firm_id) AND NOT public.firm_is_closed(u.firm_id)
    AND public.peo_authorized(s.id, q.peo_name)
$$;
REVOKE ALL ON FUNCTION public.peo_portal_open_links(uuid) FROM PUBLIC, anon, authenticated, service_role;

-- The address of the account calling, as the sign-in service confirmed it; null for a guest or an address never confirmed.
CREATE FUNCTION public.peo_portal_email()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT lower(btrim(u.email)) FROM auth.users u
  WHERE u.id = auth.uid() AND u.email_confirmed_at IS NOT NULL AND NOT COALESCE(u.is_anonymous, false)
$$;
REVOKE ALL ON FUNCTION public.peo_portal_email() FROM PUBLIC, anon, authenticated, service_role;

-- ---------- 5. The underwriter's side ----------
-- The first page: the firms whose terms wait for a yes, and the submissions open now. An account nobody invited gets two empty lists.
CREATE FUNCTION public.peo_portal_home()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT jsonb_build_object(
    'terms_version', public.peo_portal_terms_version(),
    'invitations', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('firm_name', f.name, 'peo_name', p.name) ORDER BY lower(f.name))
      FROM public.peo_underwriters u JOIN public.firms f ON f.id = u.firm_id JOIN public.peos p ON p.id = u.peo_id
      WHERE u.email = public.peo_portal_email() AND u.joined_at IS NULL AND u.removed_at IS NULL AND u.expires_at > now() AND public.peo_portal_on(u.firm_id)
        AND NOT public.firm_is_suspended(u.firm_id) AND NOT public.firm_is_closed(u.firm_id)), '[]'::jsonb),
    'submissions', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('quote_request_id', l.quote_request_id, 'company_name', c.chamber_data ->> 'company_name', 'file_id', c.file_id, 'version', l.version,
                                          'peo_name', q.peo_name, 'firm_name', f.name, 'sent_on', q.sent_on) ORDER BY q.sent_on DESC, l.quote_request_id DESC)
      FROM public.peo_portal_open_links(auth.uid()) l
      JOIN public.quote_requests q ON q.id = l.quote_request_id
      JOIN public.firms f ON f.id = l.firm_id
      CROSS JOIN LATERAL (SELECT x.chamber_data, x.file_id FROM public.chamber_certifications x WHERE x.session_id = l.session_id AND x.version = l.version
                          ORDER BY x.recorded_at DESC LIMIT 1) c), '[]'::jsonb))
$$;
REVOKE ALL ON FUNCTION public.peo_portal_home() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.peo_portal_home() TO authenticated;

-- Their yes to the terms, for every invitation waiting for their confirmed address. It ties each to this account, whatever its address becomes later.
CREATE FUNCTION public.peo_portal_join(p_version text, p_text text)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  mine text := public.peo_portal_email();
  n integer;
BEGIN
  IF mine IS NULL THEN
    RAISE EXCEPTION 'Sign in with the address you were invited at.' USING ERRCODE = '42501';
  END IF;
  IF p_version IS DISTINCT FROM public.peo_portal_terms_version() THEN
    RAISE EXCEPTION 'These terms are out of date. Reload the page to read the current version.' USING ERRCODE = 'EA005', DETAIL = public.peo_portal_terms_version();
  END IF;
  IF NULLIF(btrim(p_text), '') IS NULL OR char_length(btrim(p_text)) > 20000 THEN
    RAISE EXCEPTION 'The terms shown are required (1 to 20000 characters).' USING ERRCODE = '22023';
  END IF;
  UPDATE public.peo_underwriters u
  SET user_id = auth.uid(), joined_at = now(), terms_version = p_version, terms_text = btrim(p_text)
  WHERE u.email = mine AND u.joined_at IS NULL AND u.removed_at IS NULL AND u.expires_at > now() AND public.peo_portal_on(u.firm_id)
    AND NOT public.firm_is_suspended(u.firm_id) AND NOT public.firm_is_closed(u.firm_id);
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n = 0 THEN
    RAISE EXCEPTION 'This invitation has expired or was withdrawn. Ask the advisor who sent it for a new one.' USING ERRCODE = 'PT404';
  END IF;
  RETURN n;
END;
$$;
REVOKE ALL ON FUNCTION public.peo_portal_join(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.peo_portal_join(text, text) TO authenticated;

-- One submission: its files by number and its open items, as the link in the email shows them. Every opening is on the quote request's history with who opened it, so it is a write.
-- One answer (PT404) for a submission that isn't there, one they were never sent, and one whose access has ended.
CREATE FUNCTION public.peo_portal_open(p_quote_request_id bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  link record;
  cert public.chamber_certifications;
BEGIN
  SELECT * INTO link FROM public.peo_portal_open_links(auth.uid()) l WHERE l.quote_request_id = p_quote_request_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'This submission isn''t open to you. It may have been closed or withdrawn.' USING ERRCODE = 'PT404';
  END IF;
  SELECT c.* INTO cert FROM public.chamber_certifications c WHERE c.session_id = link.session_id AND c.version = link.version ORDER BY c.recorded_at DESC LIMIT 1;
  INSERT INTO public.quote_request_events (quote_request_id, session_id, field, new_value, changed_by, changed_by_email)
  VALUES (link.quote_request_id, link.session_id, 'portal_open', 'Version ' || link.version, auth.uid(), public.peo_portal_email());
  RETURN jsonb_build_object(
    'quote_request_id', link.quote_request_id, 'company_name', cert.chamber_data ->> 'company_name', 'file_id', cert.file_id, 'version', link.version,
    'peo_name', (SELECT q.peo_name FROM public.quote_requests q WHERE q.id = link.quote_request_id),
    'firm_name', (SELECT f.name FROM public.firms f WHERE f.id = link.firm_id),
    'files', (SELECT jsonb_agg(jsonb_build_object('n', f.n, 'name', f.f ->> 'name', 'what', f.f ->> 'what') ORDER BY f.n)
              FROM jsonb_array_elements(link.files) WITH ORDINALITY AS f (f, n)),
    'open_items', link.open_items);
END;
$$;
REVOKE ALL ON FUNCTION public.peo_portal_open(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.peo_portal_open(bigint) TO authenticated;

-- ---------- 6. One file ----------
-- Where file n of a link is stored, or null: a document only while its scan stands. bundle_link_file below and the portal both ask it.
CREATE FUNCTION public.bundle_link_file_at(p_quote_request_id bigint, p_session_id uuid, p_folder uuid, p_files jsonb, p_n integer)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT CASE
    WHEN f.f ? 'document_id' THEN (
      SELECT jsonb_build_object('bucket', 'documents', 'path', d.storage_path, 'name', f.f ->> 'name')
      FROM public.documents d WHERE d.id::text = f.f ->> 'document_id' AND d.session_id = p_session_id AND d.scan_verdict IN ('clean', 'skipped'))
    ELSE jsonb_build_object('bucket', 'bundle-links', 'path', p_quote_request_id || '/' || p_folder || '/' || p_n || '-' || (f.f ->> 'name'), 'name', f.f ->> 'name') END
  FROM (SELECT p_files -> (p_n - 1) AS f) f
  WHERE p_n BETWEEN 1 AND jsonb_array_length(p_files)
$$;
REVOKE ALL ON FUNCTION public.bundle_link_file_at(bigint, uuid, uuid, jsonb, integer) FROM PUBLIC, anon, authenticated, service_role;

-- bundle_link_file as 20261122110000_bundle_links.sql has it, with where a file is asked of the function above.
CREATE OR REPLACE FUNCTION public.bundle_link_file(p_token_hash text, p_n integer, p_address_hash text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  link public.bundle_links;
  f jsonb;
  loc jsonb;
BEGIN
  -- Nothing for an address over its limit, a link that is not live (a miss, as opening one is), a PEO the employer no longer authorizes, or a
  -- file the link does not have. Nothing is logged for any of them.
  IF public.bundle_link_address_refused(p_address_hash) THEN
    RETURN NULL;
  END IF;
  SELECT b.* INTO link FROM public.bundle_links b WHERE b.token_hash = p_token_hash AND b.revoked_at IS NULL AND b.expires_at > now();
  IF NOT FOUND THEN
    PERFORM public.bundle_link_miss(p_address_hash);
    RETURN NULL;
  END IF;
  IF NOT public.peo_authorized(link.session_id, (SELECT q.peo_name FROM public.quote_requests q WHERE q.id = link.quote_request_id)) THEN
    RETURN NULL;
  END IF;
  loc := public.bundle_link_file_at(link.quote_request_id, link.session_id, link.folder, link.files, p_n);
  IF loc IS NULL THEN
    RETURN NULL;
  END IF;
  f := link.files -> (p_n - 1);
  INSERT INTO public.quote_request_events (quote_request_id, session_id, field, new_value)
  VALUES (link.quote_request_id, link.session_id, 'bundle_download', (f ->> 'what') || ' (' || (f ->> 'name') || ')');
  RETURN loc;
END;
$$;

-- What the edge function peo-portal asks as the service role, once it has read who is calling from their own sign-in: the same rule again, the download on the quote request's
-- history with who made it, and where the file is, to sign for 60 seconds. Null for anything they may not have.
CREATE FUNCTION public.peo_portal_file(p_user_id uuid, p_quote_request_id bigint, p_n integer)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  link record;
  f jsonb;
  loc jsonb;
BEGIN
  SELECT * INTO link FROM public.peo_portal_open_links(p_user_id) l WHERE l.quote_request_id = p_quote_request_id;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  loc := public.bundle_link_file_at(link.quote_request_id, link.session_id, link.folder, link.files, p_n);
  IF loc IS NULL THEN
    RETURN NULL;
  END IF;
  f := link.files -> (p_n - 1);
  INSERT INTO public.quote_request_events (quote_request_id, session_id, field, new_value, changed_by, changed_by_email)
  SELECT link.quote_request_id, link.session_id, 'portal_download', (f ->> 'what') || ' (' || (f ->> 'name') || ')', p_user_id, lower(btrim(u.email)) FROM auth.users u WHERE u.id = p_user_id;
  RETURN loc;
END;
$$;
REVOKE ALL ON FUNCTION public.peo_portal_file(uuid, bigint, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.peo_portal_file(uuid, bigint, integer) TO service_role;

-- ---------- 7. Closing a firm ----------
-- firm_closing_plan restated from its newest definition (20261226090000_client_quotes.sql) with every line kept: who the firm let in goes with it.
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
    (59, 'public.client_quote_shares', 'delete', 'firm_id', 'which quotes the broker shared with an employer, with the broker''s notes for them'),
    (60, 'public.leads', 'delete', 'firm_id', 'leads, the people and businesses the firm is not quoting yet, the bin with them; after their calls, notes and tasks'),
    (61, 'public.opportunities', 'delete', 'firm_id', 'opportunities (each is one search for one account); before the contacts and accounts they stand on'),
    (62, 'public.contacts', 'delete', 'firm_id', 'contacts, the people at the firm''s accounts'),
    (63, 'public.accounts', 'delete', 'firm_id', 'accounts, the businesses the firm quotes for; the intakes on their opportunities stay with their employers (below)'),
    (64, 'public.labels', 'delete', 'firm_id', 'the firm''s own list of labels; after the accounts that carried them'),
    (64, 'public.import_rows', 'delete', 'firm_id', 'what each row of an import made, by row number and with no value from the file; before the imports they are of'),
    (65, 'public.imports', 'delete', 'firm_id', 'the firm''s imports: who ran each, when, and of which file'),
    (65, 'public.firm_message_templates', 'delete', 'firm_id', 'the firm''s own opening text for its messages to a PEO or carrier'),
    (65, 'public.firm_logos', 'delete', 'firm_id', 'the firm''s logo, printed on the comparison it makes for a client'),
    (65, 'public.firm_market_contacts', 'delete', 'firm_id', 'the firm''s own contacts at PEOs and carriers: the people it deals with there'),
    (65, 'public.peo_underwriters', 'delete', 'firm_id', 'the people at PEOs the firm let into the portal, and who invited and removed them'),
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
    (900, 'public.client_quote_choices', 'keep', NULL, 'the employer''s own word on which quote they want; an intake''s'),
    (900, 'public.quotes', 'keep', NULL, 'a quote request''s: what a PEO quoted on it, the whole offer; quote requests belong to an intake'),
    (900, 'public.submission_status_history', 'keep', NULL, 'an intake''s'),
    (900, 'public.submission_workflow', 'keep', NULL, 'an intake''s'),
    (900, 'storage.objects WHERE bucket_id = ''documents''', 'keep', NULL, 'an intake''s files'),
    (900, 'storage.objects WHERE bucket_id = ''manuscripts''', 'keep', NULL, 'an intake''s files'),
    (900, 'storage.objects WHERE bucket_id = ''contact-mail''', 'keep', NULL, 'the bytes of files received on the firm''s contact mail: unreadable once the closing deletes their rows (the bucket is read only through a stored attachment''s row), and not removable from SQL (D-667)'),
    (900, 'storage.objects WHERE bucket_id = ''peo-mail''', 'keep', NULL, 'an intake''s files')
  ) AS t (ord, src, action, firm_column, why)
$$;
