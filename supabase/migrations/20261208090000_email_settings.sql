-- Email settings (story CRM-X2.1, docs/BROKER_CRM_BUILD.md "Email settings"): a person's signature, added under everything they send from the product, and
-- how many of a firm's members have connected a mailbox, with a reminder an owner sends the rest. Added to, nothing replaced (ADR 0007).
SET lock_timeout = '5s';

-- ---------- 1. The signature ----------
-- The person's own, one for every firm they belong to, as their mailbox is (broker_mailboxes is one row a person). Plain text, as every send through a
-- mailbox is (send-mail builds text/plain). On member_settings, which is closed to the API: read and changed through the two functions below.
ALTER TABLE public.member_settings
  ADD COLUMN email_signature text CONSTRAINT member_settings_email_signature_check
    CHECK (email_signature IS NULL OR (btrim(email_signature) <> '' AND char_length(email_signature) <= 1000));

CREATE FUNCTION public.my_email_signature()
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT public.is_signed_in_person() THEN
    RAISE EXCEPTION 'Sign in to see your settings' USING ERRCODE = '42501';
  END IF;
  RETURN (SELECT s.email_signature FROM public.member_settings s WHERE s.user_id = auth.uid());
END;
$$;

REVOKE ALL ON FUNCTION public.my_email_signature() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_email_signature() TO authenticated;

-- Trimmed, with Windows line ends made plain; empty is no signature. Refused past the limits rather than cut, so what is saved is what was typed.
CREATE FUNCTION public.set_my_email_signature(p_signature text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  -- sync:begin email_signature_limits
  max_chars constant integer := 1000;
  max_lines constant integer := 10;
  -- sync:end email_signature_limits
  sig text := NULLIF(btrim(replace(COALESCE(p_signature, ''), E'\r\n', E'\n'), E' \t\r\n'), '');
BEGIN
  IF NOT public.is_signed_in_person() THEN
    RAISE EXCEPTION 'Sign in to change your settings' USING ERRCODE = '42501';
  END IF;
  IF char_length(sig) > max_chars THEN
    RAISE EXCEPTION 'A signature can be at most % characters', to_char(max_chars, 'FM9,999') USING ERRCODE = '22023';
  END IF;
  IF array_length(string_to_array(sig, E'\n'), 1) > max_lines THEN
    RAISE EXCEPTION 'A signature can be at most % lines', max_lines USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.member_settings (user_id, email_signature) VALUES (auth.uid(), sig)
  ON CONFLICT (user_id) DO UPDATE SET email_signature = EXCLUDED.email_signature, updated_at = now();
  RETURN sig;
END;
$$;

REVOKE ALL ON FUNCTION public.set_my_email_signature(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_my_email_signature(text) TO authenticated;

-- ---------- 2. Under everything a person sends from the product ----------
-- Every message the product sends for a member is recorded before send-mail sends it, and send-mail sends what is recorded, so the signature goes on when the
-- message is recorded: what the thread shows is what went. The member's own words come first in each body (send_conversation_message, send_to_peo and
-- record_peo_thread_message insert them), and what the product adds later is appended under them (an update's changes, the fixed block with the bundle
-- link), so the signature sits under what they wrote and above what the product wrote. A message received, or one recorded as sent by hand from the
-- person's own mail, is not the product's to sign.
CREATE FUNCTION public.add_sender_signature()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  sig text;
  body text;
BEGIN
  SELECT s.email_signature INTO sig FROM public.member_settings s WHERE s.user_id = NEW.sender_id;
  IF sig IS NOT NULL THEN
    body := rtrim(COALESCE(NEW.body_text, ''), E' \t\r\n');
    NEW.body_text := CASE WHEN body = '' THEN sig ELSE body || E'\n\n' || sig END;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.add_sender_signature() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER conversation_messages_add_signature
  BEFORE INSERT ON public.conversation_messages
  FOR EACH ROW WHEN (NEW.direction = 'outbound' AND NEW.sender_id IS NOT NULL)
  EXECUTE FUNCTION public.add_sender_signature();

CREATE TRIGGER quote_request_messages_add_signature
  BEFORE INSERT ON public.quote_request_messages
  FOR EACH ROW WHEN (NEW.direction = 'sent' AND NEW.sender_id IS NOT NULL)
  EXECUTE FUNCTION public.add_sender_signature();

-- ---------- 3. Who in a firm has connected a mailbox ----------
-- The firm's current members (as the Members page lists them, without the suspended), how many have a mailbox connected, and who has not, each with when
-- they were last reminded. For an owner, and for a support session, which reads what an owner reads (CRM-P2.4).
-- Not a definer function of its own: only the two definer functions below call it, and they read auth.users as their owner.
CREATE FUNCTION public.member_display_name(p_user_id uuid)
RETURNS text
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  -- The rule the fixed block uses for the sender's name (attach_peo_link): their full name, else their name, else their email.
  SELECT COALESCE(NULLIF(btrim(u.raw_user_meta_data ->> 'full_name'), ''), NULLIF(btrim(u.raw_user_meta_data ->> 'name'), ''), u.email::text)
  FROM auth.users u WHERE u.id = p_user_id
$$;

REVOKE ALL ON FUNCTION public.member_display_name(uuid) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.mailbox_reminder_key(p_user_id uuid, p_firm_id uuid, p_day date)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$ SELECT 'mailbox_reminder:' || p_user_id || ':' || p_firm_id || ':' || p_day $$;

REVOKE ALL ON FUNCTION public.mailbox_reminder_key(uuid, uuid, date) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.firm_mailbox_status(p_firm_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF COALESCE(public.firm_role(p_firm_id), '') NOT IN ('owner', 'support') THEN
    RAISE EXCEPTION 'Only an owner of the firm can see who has connected a mailbox' USING ERRCODE = '42501';
  END IF;
  RETURN (
    WITH members AS (
      SELECT DISTINCT m.user_id
      FROM public.firm_memberships m
      WHERE m.firm_id = p_firm_id AND m.role IN ('owner', 'lead', 'agent') AND public.membership_is_current(m.valid_from, m.valid_until)
    ), marked AS (
      SELECT mb.user_id, EXISTS (SELECT 1 FROM public.broker_mailboxes x WHERE x.user_id = mb.user_id) AS connected
      FROM members mb
    )
    SELECT jsonb_build_object(
      'members', (SELECT count(*) FROM marked),
      'connected', (SELECT count(*) FROM marked WHERE connected),
      'not_connected', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
                 'user_id', k.user_id,
                 'name', public.member_display_name(k.user_id),
                 'is_you', k.user_id = auth.uid(),
                 'reminded_at', (SELECT max(o.created_at) FROM public.outbox_events o
                                 WHERE o.kind = 'mailbox_reminder' AND o.firm_id = p_firm_id
                                   AND o.dedupe_key LIKE 'mailbox_reminder:' || k.user_id || ':' || p_firm_id || ':%'))
               ORDER BY lower(public.member_display_name(k.user_id)), k.user_id)
        FROM marked k WHERE NOT k.connected), '[]'::jsonb))
  );
END;
$$;

REVOKE ALL ON FUNCTION public.firm_mailbox_status(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.firm_mailbox_status(uuid) TO authenticated;

-- ---------- 4. An owner reminds the members who haven't connected ----------
-- One email to each current member with no mailbox, but not the owner who asks (they connect theirs on the same page), and not one with no email. At most one
-- a member a firm a day (UTC): a second press the same day reminds nobody twice. A support session only looks, and a closing firm changes nothing
-- (assert_firm_writable). Queued as kind mailbox_reminder, sent from the product's own address by dispatch-outbox, with a link to the member's mailbox page at
-- the firm's address.
CREATE FUNCTION public.remind_to_connect_mailbox(p_firm_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  firm record;
  m record;
  asked_by text;
  today date := (now() AT TIME ZONE 'UTC')::date;
  reminded integer := 0;
  already integer := 0;
  made integer;
BEGIN
  IF public.firm_role(p_firm_id) IS DISTINCT FROM 'owner' THEN
    RAISE EXCEPTION 'Only an owner of the firm can remind its members' USING ERRCODE = '42501';
  END IF;
  PERFORM public.assert_firm_writable(p_firm_id);
  SELECT f.name, f.address INTO firm FROM public.firms f WHERE f.id = p_firm_id;
  asked_by := public.member_display_name(auth.uid());
  FOR m IN
    SELECT DISTINCT mb.user_id, lower(btrim(u.email)) AS email
    FROM public.firm_memberships mb
    JOIN auth.users u ON u.id = mb.user_id
    WHERE mb.firm_id = p_firm_id AND mb.role IN ('owner', 'lead', 'agent') AND public.membership_is_current(mb.valid_from, mb.valid_until)
      AND mb.user_id <> auth.uid()
      AND COALESCE(btrim(u.email), '') <> ''
      AND NOT EXISTS (SELECT 1 FROM public.broker_mailboxes x WHERE x.user_id = mb.user_id)
  LOOP
    INSERT INTO public.outbox_events (kind, firm_id, dedupe_key, payload)
    VALUES ('mailbox_reminder', p_firm_id, public.mailbox_reminder_key(m.user_id, p_firm_id, today),
            jsonb_build_object('recipient_email', m.email, 'firm_name', firm.name, 'address', firm.address, 'asked_by', asked_by))
    ON CONFLICT (kind, dedupe_key) DO NOTHING;
    GET DIAGNOSTICS made = ROW_COUNT;
    IF made = 1 THEN reminded := reminded + 1; ELSE already := already + 1; END IF;
  END LOOP;
  RETURN jsonb_build_object('reminded', reminded, 'already_reminded', already);
END;
$$;

REVOKE ALL ON FUNCTION public.remind_to_connect_mailbox(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.remind_to_connect_mailbox(uuid) TO authenticated;

-- ---------- 5. The reminder's kind ----------
-- About a firm and no intake. Restated whole, with every kind each already had (20261129090000).
ALTER TABLE public.outbox_events DROP CONSTRAINT outbox_events_one_target;
ALTER TABLE public.outbox_events ADD CONSTRAINT outbox_events_one_target CHECK (
  CASE WHEN kind IN ('member_left', 'firm_closing', 'export_alert', 'conversation_message', 'lead_from_link', 'firm_waiting', 'firm_decision',
                     'market_request', 'market_answer', 'daily_summary', 'mailbox_reminder') THEN session_id IS NULL AND firm_id IS NOT NULL
  ELSE session_id IS NOT NULL AND firm_id IS NULL END);

ALTER TABLE public.outbox_events DROP CONSTRAINT IF EXISTS outbox_events_kind_check;
ALTER TABLE public.outbox_events
  ADD CONSTRAINT outbox_events_kind_check CHECK (kind IN (
    -- sync:begin outbox_kinds
    'advisor_notification', 'prospect_confirmation', 'information_request', 'draft_expiry_reminder', 'peo_mail_arrived', 'member_left', 'firm_closing', 'export_alert',
    'conversation_message', 'peo_message', 'lead_from_link', 'firm_waiting', 'firm_decision', 'market_request', 'market_answer', 'daily_summary',
    'mailbox_reminder'
    -- sync:end outbox_kinds
  ));

-- A firm's alert, as the daily summary is: it waits while the firm is suspended and ends, unsent, once the firm has closed. Restated from 20261129090000.
CREATE OR REPLACE FUNCTION public.outbox_kind_is_firm_alert(p_kind text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$ SELECT p_kind IN ('advisor_notification', 'peo_mail_arrived', 'member_left', 'firm_closing', 'export_alert', 'lead_from_link',
                        'market_request', 'market_answer', 'daily_summary', 'mailbox_reminder') $$;
