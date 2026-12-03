-- The PEO door's request (docs/SIGNUP_FLOWS_SPEC.md, W-6; supabase/tests/peo_requests.sql).
-- A person at a PEO asks, on the public /peos page, to say how they want to be sent submissions. It is not an account, not a listing and not an agreement: it is a
-- note for a platform admin. It belongs to no firm, so it never reaches any firm's Leads (request_contact, which makes a firm's lead, is not used).

-- ---------- 1. The requests ----------
-- Closed to every API role. The one writer is request_peo_listing (the peo-request edge function, as the service role, after Turnstile has checked the visitor);
-- the one reader is peo_requests_list (a platform admin). The source codes are the four an intake keeps (is_source_code); a code that is not well formed is dropped
-- by the writer, never refused, so a mistyped tracking tag cannot cost a PEO their request.
CREATE TABLE public.peo_requests (
  id bigserial PRIMARY KEY,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  email text NOT NULL CHECK (char_length(email) <= 254 AND email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  peo_name text NOT NULL CHECK (char_length(peo_name) BETWEEN 1 AND 120),
  role text CHECK (role IS NULL OR char_length(role) <= 120),
  message text CHECK (message IS NULL OR char_length(message) <= 1000),
  referral_code text CHECK (referral_code IS NULL OR public.is_source_code(referral_code)),
  utm_source text CHECK (utm_source IS NULL OR public.is_source_code(utm_source)),
  utm_medium text CHECK (utm_medium IS NULL OR public.is_source_code(utm_medium)),
  utm_campaign text CHECK (utm_campaign IS NULL OR public.is_source_code(utm_campaign)),
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.peo_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.peo_requests FROM PUBLIC, anon, authenticated;
REVOKE ALL ON SEQUENCE public.peo_requests_id_seq FROM PUBLIC, anon, authenticated;
CREATE INDEX peo_requests_created_idx ON public.peo_requests (created_at DESC, id DESC);
CREATE INDEX peo_requests_email_idx ON public.peo_requests (lower(email), created_at DESC);

-- ---------- 2. Asking ----------
-- Answers 'taken' (kept, or the same email asked within a day: no second row) or 'busy' (the hour's share is used: try later). A refused field is 22023 with the words
-- the visitor reads. A PEO has many people, so there is no limit per email domain; the limit is on the whole door (60 an hour) and on one address (one a day).
CREATE FUNCTION public.request_peo_listing(
  p_name text, p_email text, p_peo_name text, p_role text DEFAULT NULL, p_message text DEFAULT NULL,
  p_referral_code text DEFAULT NULL, p_utm_source text DEFAULT NULL, p_utm_medium text DEFAULT NULL, p_utm_campaign text DEFAULT NULL)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  name_in text := NULLIF(btrim(p_name), '');
  email_in text := NULLIF(lower(btrim(p_email)), '');
  peo_in text := NULLIF(btrim(p_peo_name), '');
  role_in text := NULLIF(btrim(p_role), '');
  message_in text := NULLIF(btrim(p_message), '');
BEGIN
  IF name_in IS NULL THEN
    RAISE EXCEPTION 'Enter your name.' USING ERRCODE = '22023';
  END IF;
  IF char_length(name_in) > 120 THEN
    RAISE EXCEPTION 'A name is at most 120 characters.' USING ERRCODE = '22023';
  END IF;
  IF email_in IS NULL OR char_length(email_in) > 254 OR email_in !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' THEN
    RAISE EXCEPTION 'Enter a work email address so we can reach you.' USING ERRCODE = '22023';
  END IF;
  IF peo_in IS NULL THEN
    RAISE EXCEPTION 'Enter the name of your PEO.' USING ERRCODE = '22023';
  END IF;
  IF char_length(peo_in) > 120 THEN
    RAISE EXCEPTION 'A PEO''s name is at most 120 characters.' USING ERRCODE = '22023';
  END IF;
  IF char_length(role_in) > 120 THEN
    RAISE EXCEPTION 'A role is at most 120 characters.' USING ERRCODE = '22023';
  END IF;
  IF char_length(message_in) > 1000 THEN
    RAISE EXCEPTION 'A message is at most 1,000 characters.' USING ERRCODE = '22023';
  END IF;
  -- The same address asking again within a day is the same ask: told it is taken, and no second row is made.
  IF EXISTS (SELECT 1 FROM public.peo_requests r WHERE lower(r.email) = email_in AND r.created_at > now() - interval '1 day') THEN
    RETURN 'taken';
  END IF;
  -- At most 60 an hour for the whole door, counted one after another, so a script is bounded.
  PERFORM pg_advisory_xact_lock(hashtext('request_peo_listing'));
  IF (SELECT count(*) FROM public.peo_requests r WHERE r.created_at > now() - interval '1 hour') >= 60 THEN
    RETURN 'busy';
  END IF;
  INSERT INTO public.peo_requests (name, email, peo_name, role, message, referral_code, utm_source, utm_medium, utm_campaign)
  VALUES (
    name_in, email_in, peo_in, role_in, message_in,
    CASE WHEN public.is_source_code(p_referral_code) THEN p_referral_code END,
    CASE WHEN public.is_source_code(p_utm_source) THEN p_utm_source END,
    CASE WHEN public.is_source_code(p_utm_medium) THEN p_utm_medium END,
    CASE WHEN public.is_source_code(p_utm_campaign) THEN p_utm_campaign END);
  RETURN 'taken';
END;
$$;

REVOKE ALL ON FUNCTION public.request_peo_listing(text, text, text, text, text, text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.request_peo_listing(text, text, text, text, text, text, text, text, text) TO service_role;

-- ---------- 3. Reading ----------
-- A platform admin reads the newest requests, at most 200 at a time. Nobody else reads one: not a firm's member, not a support session.
CREATE FUNCTION public.peo_requests_list(p_limit integer DEFAULT 100)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT public.has_role('admin') THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501';
  END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
      'id', r.id, 'name', r.name, 'email', r.email, 'peo_name', r.peo_name, 'role', r.role, 'message', r.message,
      'referral_code', r.referral_code, 'utm_source', r.utm_source, 'utm_medium', r.utm_medium, 'utm_campaign', r.utm_campaign,
      'created_at', r.created_at) ORDER BY r.created_at DESC, r.id DESC)
    FROM (SELECT * FROM public.peo_requests ORDER BY created_at DESC, id DESC LIMIT LEAST(GREATEST(COALESCE(p_limit, 100), 1), 200)) r), '[]'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.peo_requests_list(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.peo_requests_list(integer) TO authenticated;
