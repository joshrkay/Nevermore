-- Where a firm's sign-up came from (docs/SIGNUP_FLOWS_SPEC.md, W-7; supabase/tests/firm_signup_source.sql).
-- The same four codes an intake keeps (is_source_code: a referral partner's code and three campaign tags), kept once on a firm, and counted for a platform admin beside the PEO
-- requests'. A code identifies no person: everyone who follows the same link carries the same codes.

-- ---------- 1. The codes ----------
-- Not readable by the browser's roles: the column grant on firms (20261116170000_firm_signup.sql) names its columns, and these are not among them. They are written by
-- record_firm_source and read by admin_signup_sources, both below.
ALTER TABLE public.firms
  ADD COLUMN referral_code text CHECK (referral_code IS NULL OR public.is_source_code(referral_code)),
  ADD COLUMN utm_source text CHECK (utm_source IS NULL OR public.is_source_code(utm_source)),
  ADD COLUMN utm_medium text CHECK (utm_medium IS NULL OR public.is_source_code(utm_medium)),
  ADD COLUMN utm_campaign text CHECK (utm_campaign IS NULL OR public.is_source_code(utm_campaign)),
  ADD COLUMN source_recorded_at timestamptz;

-- ---------- 2. Recording ----------
-- Called by the browser right after sign_up_firm, as the person who signed the firm up. Not a restatement of sign_up_firm, which has been restated four times already.
-- Set once, within an hour of signing up, so a source cannot be added to or taken from a firm later. A code that is not well formed is dropped, never refused, so a mistyped
-- tag cannot cost a firm its sign-up; with no usable code nothing is recorded and the one chance is kept. Answers whether a source was recorded.
CREATE FUNCTION public.record_firm_source(
  p_firm_id uuid, p_referral_code text DEFAULT NULL, p_utm_source text DEFAULT NULL, p_utm_medium text DEFAULT NULL, p_utm_campaign text DEFAULT NULL)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  f public.firms;
  ref text := CASE WHEN public.is_source_code(p_referral_code) THEN p_referral_code END;
  src text := CASE WHEN public.is_source_code(p_utm_source) THEN p_utm_source END;
  med text := CASE WHEN public.is_source_code(p_utm_medium) THEN p_utm_medium END;
  cam text := CASE WHEN public.is_source_code(p_utm_campaign) THEN p_utm_campaign END;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sign in to record where a firm came from' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO f FROM public.firms WHERE id = p_firm_id AND signed_up_by = auth.uid();
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Only the person who signed a firm up can record where it came from' USING ERRCODE = '42501';
  END IF;
  IF f.source_recorded_at IS NOT NULL OR f.created_at < now() - interval '1 hour' THEN
    RETURN false;
  END IF;
  IF ref IS NULL AND src IS NULL AND med IS NULL AND cam IS NULL THEN
    RETURN false;
  END IF;
  UPDATE public.firms
     SET referral_code = ref, utm_source = src, utm_medium = med, utm_campaign = cam, source_recorded_at = now()
   WHERE id = p_firm_id;
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.record_firm_source(uuid, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_firm_source(uuid, text, text, text, text) TO authenticated;

-- ---------- 3. Counting ----------
-- For a platform admin: how many firms signed up and how many PEOs asked, by the codes they carried, in the last 90 days, most first, at most 200 rows. Counts only: no name, email
-- or firm. A sign-up with no code is counted with the codes empty (it came direct, or by a link with none).
CREATE FUNCTION public.admin_signup_sources()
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
      'door', c.door, 'referral_code', c.referral_code, 'utm_source', c.utm_source, 'utm_medium', c.utm_medium, 'utm_campaign', c.utm_campaign, 'count', c.n)
      ORDER BY c.n DESC, c.door, c.referral_code NULLS LAST, c.utm_source NULLS LAST, c.utm_medium NULLS LAST, c.utm_campaign NULLS LAST)
    FROM (
      SELECT * FROM (
        SELECT 'firm'::text AS door, f.referral_code, f.utm_source, f.utm_medium, f.utm_campaign, count(*) AS n
          FROM public.firms f
         WHERE f.signed_up_by IS NOT NULL AND f.created_at > now() - interval '90 days'
         GROUP BY f.referral_code, f.utm_source, f.utm_medium, f.utm_campaign
        UNION ALL
        SELECT 'peo'::text, r.referral_code, r.utm_source, r.utm_medium, r.utm_campaign, count(*)
          FROM public.peo_requests r
         WHERE r.created_at > now() - interval '90 days'
         GROUP BY r.referral_code, r.utm_source, r.utm_medium, r.utm_campaign) u
      ORDER BY n DESC LIMIT 200) c), '[]'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_signup_sources() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_signup_sources() TO authenticated;
