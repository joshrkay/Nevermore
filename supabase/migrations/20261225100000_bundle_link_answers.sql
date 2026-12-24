-- A PEO answers from its bundle link (R-1.1 and R-1.2 of docs/QUOTING_PLATFORM_STORIES.md; docs/BROKER_CRM_BUILD.md D-2606 on; ADR 0003; supabase/tests/bundle_links.sql).
--
-- The page a PEO opens (/b/<token>) shows one submission's files. It now also takes a question, a quote's files, or the quote's figures, and what is given is a received
-- message on that quote request's thread, as an email would be: the same alert, the same "new PEO mail" mark, the same suggestion the broker accepts or dismisses. Nothing
-- is a quote until the broker has checked the figures and recorded them. The bundle-link edge function is the only caller, and only while receiving PEO mail is on.

SET lock_timeout = '5s';

-- ---------- 1. A message that came from the page, and the figures given on it ----------
-- `via_link`: whoever holds the link typed the address on it; nothing checked that it is theirs, and the thread says so. `quote_draft`: the figures, in the shape the
-- broker's form starts from (QuoteOffer in src/lib/advisorApi.ts), shaped by the function; a draft only, checked again when the quote is recorded.
ALTER TABLE public.quote_request_messages
  ADD COLUMN via_link boolean NOT NULL DEFAULT false,
  ADD COLUMN quote_draft jsonb;
ALTER TABLE public.quote_request_messages ADD CONSTRAINT quote_request_messages_link_check CHECK (
  (NOT via_link OR direction = 'received')
  AND (quote_draft IS NULL OR (via_link AND jsonb_typeof(quote_draft) = 'object' AND octet_length(quote_draft::text) <= 60000)));

-- ---------- 2. The live link behind a token ----------
-- The rules bundle_link_open and bundle_link_file apply, for the two functions below: the guessing limit, a live link, a PEO the employer still authorizes. NULL otherwise.
CREATE FUNCTION public.bundle_link_for_answer(p_token_hash text, p_address_hash text)
RETURNS public.bundle_links
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  link public.bundle_links;
BEGIN
  IF public.bundle_link_address_refused(p_address_hash) THEN
    RETURN NULL;
  END IF;
  SELECT b.* INTO link FROM public.bundle_links b WHERE b.token_hash = p_token_hash AND b.revoked_at IS NULL AND b.expires_at > now() FOR UPDATE;
  IF NOT FOUND THEN
    PERFORM public.bundle_link_miss(p_address_hash);
    RETURN NULL;
  END IF;
  IF NOT public.peo_authorized(link.session_id, (SELECT q.peo_name FROM public.quote_requests q WHERE q.id = link.quote_request_id)) THEN
    RETURN NULL;
  END IF;
  RETURN link;
END;
$$;
REVOKE ALL ON FUNCTION public.bundle_link_for_answer(text, text) FROM PUBLIC, anon, authenticated, service_role;

-- A quote request takes this many answers from its links in a day: a person's, never a script's.
CREATE FUNCTION public.bundle_link_answers_today(p_quote_request_id bigint)
RETURNS bigint
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT count(*) FROM public.quote_request_messages m WHERE m.quote_request_id = p_quote_request_id AND m.via_link AND m.recorded_at > now() - interval '1 day'
$$;
REVOKE ALL ON FUNCTION public.bundle_link_answers_today(bigint) FROM PUBLIC, anon, authenticated, service_role;

-- Whether the link takes an answer now: asked before a file is scanned, so a dead link costs no scan.
-- An answer already recorded can always be sent again: a file of the day's last answer that couldn't be stored is still to come.
CREATE FUNCTION public.bundle_link_can_answer(p_token_hash text, p_address_hash text, p_answer_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  link public.bundle_links := public.bundle_link_for_answer(p_token_hash, p_address_hash);
BEGIN
  RETURN CASE WHEN link.id IS NULL THEN 'gone'
    WHEN EXISTS (SELECT 1 FROM public.quote_request_messages m WHERE m.provider_message_id = 'link:' || p_answer_id AND m.quote_request_id = link.quote_request_id) THEN 'open'
    WHEN public.bundle_link_answers_today(link.quote_request_id) >= 20 THEN 'too_many' ELSE 'open' END;
END;
$$;
REVOKE ALL ON FUNCTION public.bundle_link_can_answer(text, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bundle_link_can_answer(text, text, uuid) TO service_role;

-- ---------- 3. Recording the answer ----------
-- `p_answer_id` is the page's own id for the answer, so sending it again (a file that couldn't be stored the first time) records nothing twice.
CREATE FUNCTION public.bundle_link_answer(p_token_hash text, p_address_hash text, p_answer_id uuid, p_from_address text, p_from_name text, p_body text, p_quote_draft jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  link public.bundle_links := public.bundle_link_for_answer(p_token_hash, p_address_hash);
  from_addr text := lower(btrim(COALESCE(p_from_address, '')));
  msg public.quote_request_messages;
BEGIN
  IF link.id IS NULL THEN
    RETURN jsonb_build_object('state', 'gone');
  END IF;
  IF p_answer_id IS NULL OR from_addr !~ '^[^@\s<>"]+@[^@\s<>"]+\.[^@\s<>"]+$' THEN
    RAISE EXCEPTION 'An answer needs its id and an email address' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO msg FROM public.quote_request_messages m WHERE m.provider_message_id = 'link:' || p_answer_id;
  IF FOUND THEN
    IF msg.quote_request_id IS DISTINCT FROM link.quote_request_id THEN
      RETURN jsonb_build_object('state', 'gone');
    END IF;
    RETURN jsonb_build_object('state', 'recorded', 'duplicate', true, 'message_id', msg.id, 'session_id', msg.session_id);
  END IF;
  IF public.bundle_link_answers_today(link.quote_request_id) >= 20 THEN
    RETURN jsonb_build_object('state', 'too_many');
  END IF;
  INSERT INTO public.quote_request_messages (provider_message_id, quote_request_id, session_id, direction, via_link, new_sender, from_address, from_name, subject, body_text, quote_draft, sent_at)
  VALUES ('link:' || p_answer_id, link.quote_request_id, link.session_id, 'received', true,
    -- As for an email (record_inbound_mail): an address not seen on the thread before.
    NOT EXISTS (SELECT 1 FROM public.quote_request_messages m WHERE m.quote_request_id = link.quote_request_id
                AND (m.from_address = from_addr OR from_addr = ANY (m.to_addresses) OR from_addr = ANY (m.cc_addresses))),
    from_addr, NULLIF(left(btrim(COALESCE(p_from_name, '')), 200), ''), 'Answer from the bundle link', left(COALESCE(p_body, ''), 100000), p_quote_draft, now())
  RETURNING * INTO msg;
  RETURN jsonb_build_object('state', 'recorded', 'duplicate', false, 'message_id', msg.id, 'session_id', msg.session_id);
END;
$$;
REVOKE ALL ON FUNCTION public.bundle_link_answer(text, text, uuid, text, text, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bundle_link_answer(text, text, uuid, text, text, text, jsonb) TO service_role;

-- ---------- 4. Each open is on the thread ----------
-- bundle_link_open as 20261122110000_bundle_links.sql has it, with the open recorded (field bundle_open, no person: whoever holds the link is not one we know) and the
-- opportunity's line, which decides whether the page offers the PEO quote's figures. An open within ten minutes of the last is the same visit, reloaded.
CREATE OR REPLACE FUNCTION public.bundle_link_open(p_token_hash text, p_address_hash text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  link public.bundle_links;
  peo text;
  cert public.chamber_certifications;
BEGIN
  IF public.bundle_link_address_refused(p_address_hash) THEN
    RETURN jsonb_build_object('state', 'refused');
  END IF;
  -- Live: not revoked and not past its day. Anything else (expired, revoked, unknown) is one answer, naming nobody, and a miss.
  SELECT b.* INTO link FROM public.bundle_links b WHERE b.token_hash = p_token_hash AND b.revoked_at IS NULL AND b.expires_at > now();
  IF NOT FOUND THEN
    PERFORM public.bundle_link_miss(p_address_hash);
    RETURN jsonb_build_object('state', 'gone');
  END IF;
  SELECT q.peo_name INTO peo FROM public.quote_requests q WHERE q.id = link.quote_request_id;
  -- And only while the employer still authorizes that PEO (M-1.1): withdrawing revokes the link too, but this holds even before it does.
  IF NOT public.peo_authorized(link.session_id, peo) THEN
    RETURN jsonb_build_object('state', 'gone');
  END IF;
  SELECT c.* INTO cert FROM public.chamber_certifications c WHERE c.session_id = link.session_id AND c.version = link.version ORDER BY c.recorded_at DESC LIMIT 1;
  IF NOT EXISTS (SELECT 1 FROM public.quote_request_events e WHERE e.quote_request_id = link.quote_request_id AND e.field = 'bundle_open' AND e.changed_at > now() - interval '10 minutes') THEN
    INSERT INTO public.quote_request_events (quote_request_id, session_id, field, new_value)
    VALUES (link.quote_request_id, link.session_id, 'bundle_open', 'Version ' || link.version);
  END IF;
  RETURN jsonb_build_object(
    'state', 'open',
    'line', (SELECT s.line FROM public.chamber_sessions s WHERE s.id = link.session_id),
    'company_name', cert.chamber_data ->> 'company_name',
    'file_id', cert.file_id,
    'version', link.version,
    'peo', peo,
    'expires_at', link.expires_at,
    'files', (SELECT jsonb_agg(jsonb_build_object('n', f.n, 'name', f.f ->> 'name', 'what', f.f ->> 'what') ORDER BY f.n)
              FROM jsonb_array_elements(link.files) WITH ORDINALITY AS f (f, n)),
    'open_items', link.open_items);
END;
$$;
