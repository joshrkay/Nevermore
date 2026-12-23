-- A broker adds the census and documents to an intake their firm started (P-2.2, CRM-Q2.2; closes D-1879 and D-1912; docs/BROKER_CRM_BUILD.md D-2520..D-2527; supabase/tests/broker_documents.sql).
--
-- * A document from the firm has no owner account (documents.user_id is empty): from_firm says it came from the firm, uploaded_by_member which member. Were it the member's own row, removing their
--   account would delete the client's census (the account key cascades), and the employer, whose intake it is, could not read it.
-- * Its file is stored under firm/{session}/, never under a member's id. document-upload still stores it, with the service role, after its bytes and its scan are checked.
-- * A member adds, changes and removes the firm's documents only while they may enter answers there (broker_may_enter_intake: the firm started it, it is in progress, the firm is not closing, no support
--   session). They never change one the employer uploaded.
-- * The employer reads, changes and removes every document in their own intake, the firm's included.
-- * Deleting an intake removes the firm's files with it.
--
-- Deploy this migration before the document-upload and document-extract functions and the front end.

SET lock_timeout = '5s';

-- ---------- The mark ----------
ALTER TABLE public.documents ALTER COLUMN user_id DROP NOT NULL;
ALTER TABLE public.documents
  ADD COLUMN from_firm boolean NOT NULL DEFAULT false,
  ADD COLUMN uploaded_by_member uuid REFERENCES auth.users (id) ON DELETE SET NULL;
-- Exactly one of the two: a person's own document, or the firm's. So no prospect can mark theirs as the firm's, and no member's passes for the prospect's.
ALTER TABLE public.documents ADD CONSTRAINT documents_from_firm_whole CHECK (
  from_firm = (user_id IS NULL) AND (from_firm OR uploaded_by_member IS NULL) AND (NOT from_firm OR session_id IS NOT NULL));
CREATE INDEX documents_uploaded_by_member_idx ON public.documents (uploaded_by_member) WHERE uploaded_by_member IS NOT NULL;

COMMENT ON COLUMN public.documents.from_firm IS 'Added by a member of the firm to an intake the firm started, never by the employer. Set when the row is made and never changed.';

-- As in 20261021100000_session_documents.sql, plus the mark. The member's account being deleted empties uploaded_by_member (the key above), which is the one change allowed, and not to the API's roles.
CREATE OR REPLACE FUNCTION public.documents_lock_ownership()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.user_id IS DISTINCT FROM OLD.user_id
    OR NEW.session_id IS DISTINCT FROM OLD.session_id
    OR NEW.storage_path IS DISTINCT FROM OLD.storage_path
    OR NEW.from_firm IS DISTINCT FROM OLD.from_firm
    OR (NEW.uploaded_by_member IS DISTINCT FROM OLD.uploaded_by_member
        AND (NEW.uploaded_by_member IS NOT NULL OR current_user IN ('anon', 'authenticated'))) THEN
    RAISE EXCEPTION 'A document cannot be moved to another user, intake, or storage path'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

-- As in 20261106090000_hardening.sql, counting a member's own uploads for the firm's documents.
CREATE OR REPLACE FUNCTION public.documents_limit_unstored()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- The caller's API role (current_user is this function's owner): privileged writes aren't limited.
  IF COALESCE(current_setting('role', true), 'none') NOT IN ('anon', 'authenticated') THEN
    RETURN NEW;
  END IF;
  IF (SELECT count(*) FROM public.documents d
       WHERE (d.user_id = NEW.user_id OR d.uploaded_by_member = NEW.uploaded_by_member) AND d.scan_verdict = 'pending'
         AND NOT EXISTS (SELECT 1 FROM storage.objects o
                          WHERE o.bucket_id IN ('documents', 'quarantine') AND o.name = d.storage_path)) >= 25 THEN
    RAISE EXCEPTION 'Up to 25 uploads can be waiting to finish at once; try again in a few minutes'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.documents_limit_unstored() FROM PUBLIC, anon, authenticated;

-- ---------- The rows ----------
CREATE POLICY "Firm members can add documents to an intake their firm started" ON public.documents
  FOR INSERT TO authenticated
  WITH CHECK (
    from_firm AND uploaded_by_member = auth.uid()
    AND storage_path ~ ('^firm/' || session_id::text || '/[^/]+$')
    AND split_part(storage_path, '/', 3) NOT IN ('.', '..')
    AND public.broker_may_enter_intake(session_id));

CREATE POLICY "Firm members can update the firm's documents" ON public.documents
  FOR UPDATE TO authenticated
  USING (from_firm AND public.broker_may_enter_intake(session_id))
  WITH CHECK (from_firm AND public.broker_may_enter_intake(session_id));

CREATE POLICY "Firm members can delete the firm's documents" ON public.documents
  FOR DELETE TO authenticated
  USING (from_firm AND public.broker_may_enter_intake(session_id));

-- The employer: the firm's documents in their own intake, by the rules of their own (20261021100000, 20261104093000).
CREATE POLICY "Employers can view the firm's documents in their own sessions" ON public.documents
  FOR SELECT TO authenticated
  USING (from_firm AND EXISTS (SELECT 1 FROM public.chamber_sessions s WHERE s.id = session_id AND s.user_id = auth.uid()));

CREATE POLICY "Employers can update the firm's documents in their own sessions" ON public.documents
  FOR UPDATE TO authenticated
  USING (from_firm AND EXISTS (
    SELECT 1 FROM public.chamber_sessions s WHERE s.id = session_id AND s.user_id = auth.uid() AND s.status IN ('in_progress', 'submitted')))
  WITH CHECK (from_firm AND EXISTS (
    SELECT 1 FROM public.chamber_sessions s WHERE s.id = session_id AND s.user_id = auth.uid() AND s.status IN ('in_progress', 'submitted')));

CREATE POLICY "Employers can delete the firm's documents in their own sessions" ON public.documents
  FOR DELETE TO authenticated
  USING (from_firm AND EXISTS (SELECT 1 FROM public.chamber_sessions s WHERE s.id = session_id AND s.user_id = auth.uid()));

-- ---------- The files ----------
-- Members read them by the existing rule ("Firm members can read uploaded documents": the folder's second part is the intake). Nobody stores one but the service role.
-- Whether the caller, as a member, may remove this stored file: one of the firm's, in an intake they may enter answers into. A name of any other shape is no.
CREATE FUNCTION public.member_may_remove_document_file(p_name text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT CASE WHEN p_name ~ '^firm/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[^/]+$'
    THEN public.broker_may_enter_intake(split_part(p_name, '/', 2)::uuid) ELSE false END
$$;

REVOKE ALL ON FUNCTION public.member_may_remove_document_file(text) FROM PUBLIC, anon;
-- Row security evaluates it as the member.
GRANT EXECUTE ON FUNCTION public.member_may_remove_document_file(text) TO authenticated;

CREATE POLICY "Firm members can remove the firm's document files" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'documents' AND public.member_may_remove_document_file(name));

CREATE POLICY "Employers can view the firm's document files in their own sessions" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'documents'
    AND (storage.foldername(name))[1] = 'firm'
    AND EXISTS (SELECT 1 FROM public.chamber_sessions s WHERE s.id::text = (storage.foldername(objects.name))[2] AND s.user_id = auth.uid())
    AND NOT public.is_withheld_document_file(name));

CREATE POLICY "Employers can delete the firm's document files" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'documents'
    AND (storage.foldername(name))[1] = 'firm'
    AND EXISTS (SELECT 1 FROM public.chamber_sessions s WHERE s.id::text = (storage.foldername(objects.name))[2] AND s.user_id = auth.uid())
    AND NOT public.is_certified_evidence(name));

-- ---------- Deleting an intake ----------
-- intake_stored_files (20261122110000_bundle_links.sql), every line kept, plus the firm's files. They are listed whether or not the intake has an employer: one nobody accepted has none.
CREATE OR REPLACE FUNCTION public.intake_stored_files(p_session_id uuid, p_user_id uuid)
RETURNS TABLE (bucket text, name text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT o.bucket_id::text, o.name::text
  FROM storage.objects o
  WHERE (o.bucket_id IN ('documents', 'quarantine') AND p_user_id IS NOT NULL
         AND o.name LIKE p_user_id::text || '/' || p_session_id::text || '/%')
     OR (o.bucket_id IN ('documents', 'quarantine') AND o.name LIKE 'firm/' || p_session_id::text || '/%')
     OR (o.bucket_id IN ('manuscripts', 'peo-mail') AND o.name LIKE p_session_id::text || '/%')
     OR (o.bucket_id = 'bundle-links'
         AND split_part(o.name, '/', 1) IN (SELECT q.id::text FROM public.quote_requests q WHERE q.session_id = p_session_id))
  ORDER BY 1, 2;
$$;
REVOKE ALL ON FUNCTION public.intake_stored_files(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.intake_stored_files(uuid, uuid) TO service_role;
