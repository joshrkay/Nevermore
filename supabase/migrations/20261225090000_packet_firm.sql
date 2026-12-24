-- The firm's name and logo on the packet's cover (P-3.1 of docs/QUOTING_PLATFORM_STORIES.md; docs/BROKER_CRM_BUILD.md D-2604 on; supabase/tests/client_comparison.sql).
--
-- The packet is made in the browser, by the employer or by a member of the firm, so both need the name and the logo of the firm the intake is with. The logo is the
-- one the owner sets for the client's comparison (20261224090000_client_comparison.sql).

SET lock_timeout = '5s';

-- NULL for an intake that is Nevermore's own firm's: its packet says "Nevermore · Lenore", as it did.
CREATE FUNCTION public.packet_firm(p_session_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  firm uuid;
BEGIN
  SELECT s.firm_id INTO firm FROM public.chamber_sessions s
  WHERE s.id = p_session_id AND (s.user_id = auth.uid() OR public.is_firm_member(s.firm_id));
  IF firm IS NULL THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  IF firm = public.default_firm_id() THEN
    RETURN NULL;
  END IF;
  RETURN (SELECT jsonb_build_object('name', f.name, 'logo', (SELECT l.logo FROM public.firm_logos l WHERE l.firm_id = f.id))
          FROM public.firms f WHERE f.id = firm);
END;
$$;
REVOKE ALL ON FUNCTION public.packet_firm(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.packet_firm(uuid) TO authenticated;
