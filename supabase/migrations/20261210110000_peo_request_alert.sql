-- The email to the platform admins when a PEO asks to be listed (docs/SIGNUP_FLOWS_SPEC.md, W-6; supabase/tests/peo_request_alert.sql).
--
-- A request on the public /peos page (20261210090000_peo_requests.sql) is kept in peo_requests, which no firm can read. Until now nobody was told it had arrived.
-- The database only queues the email, in the same transaction as the request, on the outbox every other email uses; the dispatch-outbox function sends it to
-- every platform admin, asked at each send (outbox_admin_recipients).

-- ---------- 1. The kind, about no firm and no intake ----------
-- Every other kind is about an intake or a firm. A PEO's request is about neither: it must not hang on a firm (a firm's members would be next to a stranger's address)
-- and has no intake. Restated whole, with every kind each already had (20261208090000).
ALTER TABLE public.outbox_events DROP CONSTRAINT outbox_events_one_target;
ALTER TABLE public.outbox_events ADD CONSTRAINT outbox_events_one_target CHECK (
  CASE WHEN kind IN ('member_left', 'firm_closing', 'export_alert', 'conversation_message', 'lead_from_link', 'firm_waiting', 'firm_decision',
                     'market_request', 'market_answer', 'daily_summary', 'mailbox_reminder') THEN session_id IS NULL AND firm_id IS NOT NULL
       WHEN kind = 'peo_request' THEN session_id IS NULL AND firm_id IS NULL
  ELSE session_id IS NOT NULL AND firm_id IS NULL END);

ALTER TABLE public.outbox_events DROP CONSTRAINT IF EXISTS outbox_events_kind_check;
ALTER TABLE public.outbox_events
  ADD CONSTRAINT outbox_events_kind_check CHECK (kind IN (
    -- sync:begin outbox_kinds
    'advisor_notification', 'prospect_confirmation', 'information_request', 'draft_expiry_reminder', 'peo_mail_arrived', 'member_left', 'firm_closing', 'export_alert',
    'conversation_message', 'peo_message', 'lead_from_link', 'firm_waiting', 'firm_decision', 'market_request', 'market_answer', 'daily_summary',
    'mailbox_reminder', 'peo_request'
    -- sync:end outbox_kinds
  ));
-- outbox_kind_is_firm_alert() is left alone on purpose: a PEO's request is not a firm's alert, so a bounce may suppress it and no firm's suspension holds it.

-- ---------- 2. A request is queued for the admins ----------
-- The payload is what an admin needs to write back, and nothing else: no source codes, no timestamps. The message is cut to 500 characters.
-- A failed alert never loses the request, which is the record: the queueing is caught and warned about, and the admin list at /advisor/peo-requests still shows it.
CREATE FUNCTION public.queue_peo_request_email()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  BEGIN
    INSERT INTO public.outbox_events (kind, dedupe_key, payload)
    VALUES ('peo_request', 'peo_request:' || NEW.id,
            jsonb_build_object('request_id', NEW.id, 'name', NEW.name, 'email', NEW.email, 'peo_name', NEW.peo_name,
                               'role', NEW.role, 'message', left(NEW.message, 500)))
    ON CONFLICT (kind, dedupe_key) DO NOTHING;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'peo request %: could not queue the admin email (%)', NEW.id, SQLERRM;
  END;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.queue_peo_request_email() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER peo_requests_queue_email
  AFTER INSERT ON public.peo_requests
  FOR EACH ROW EXECUTE FUNCTION public.queue_peo_request_email();
