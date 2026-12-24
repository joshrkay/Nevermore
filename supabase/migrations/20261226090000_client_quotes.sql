-- The employer sees where their quotes stand, the comparison their broker shares, and says which quote they want (joshrkay/Nevermore#85; N-3.3, N-3.4 and N-3.5 of
-- docs/QUOTING_PLATFORM_STORIES.md; docs/BROKER_CRM_BUILD.md D-2620 on; supabase/tests/client_quotes.sql).
--
-- Everything here is off until counsel's wording is on file (docs/LEGAL_REVIEW.md): client_quotes_on() is the one switch. While it is off the employer's read answers
-- nothing, a broker can share nothing, no choice is taken and no email is queued.

SET lock_timeout = '5s';

-- ---------- 1. The switch, and the wording in force ----------
-- When counsel's wording is recorded, a migration replaces the first body with SELECT p_firm_id IS NOT NULL, and the second with the approved version.
CREATE FUNCTION public.client_quotes_on(p_firm_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT false
$$;
REVOKE ALL ON FUNCTION public.client_quotes_on(uuid) FROM PUBLIC, anon, authenticated, service_role;

-- The browser holds the same version beside the words (src/data/legalWording.ts); src/data/schemaSync.test.ts keeps the two equal.
CREATE FUNCTION public.quote_choice_version()
RETURNS text
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
AS $$
  SELECT
    -- sync:begin quote_choice_version
    '2026-12-draft-1'::text
    -- sync:end quote_choice_version
$$;

-- ---------- 2. What a broker shares ----------
-- One row each time: the quotes and the client notes as they were when the broker looked at them. A quote's row never changes once recorded (a new quote is a new row),
-- so a newer quote, or a note written since, reaches the employer only when the broker shares again. The newest row not withdrawn is what the employer sees.
CREATE TABLE public.client_quote_shares (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  firm_id uuid NOT NULL REFERENCES public.firms (id),
  session_id uuid NOT NULL REFERENCES public.chamber_sessions (id) ON DELETE CASCADE,
  quote_ids bigint[] NOT NULL CHECK (cardinality(quote_ids) BETWEEN 1 AND 50),
  notes jsonb NOT NULL DEFAULT '[]'::jsonb,
  shared_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  shared_at timestamptz NOT NULL DEFAULT now(),
  withdrawn_at timestamptz
);
CREATE INDEX client_quote_shares_session_idx ON public.client_quote_shares (session_id, id DESC);
CREATE INDEX client_quote_shares_firm_idx ON public.client_quote_shares (firm_id);
ALTER TABLE public.client_quote_shares ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.client_quote_shares FROM PUBLIC, anon, authenticated, service_role;

-- ---------- 3. What the employer says ----------
-- Appended, never changed: the quote they want, in the words they agreed to; or no quote, which takes the last choice back.
CREATE TABLE public.client_quote_choices (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  session_id uuid NOT NULL REFERENCES public.chamber_sessions (id) ON DELETE CASCADE,
  quote_request_id bigint REFERENCES public.quote_requests (id) ON DELETE CASCADE,
  quote_id bigint,
  peo_name text,
  wording_version text NOT NULL,
  wording_text text NOT NULL CHECK (char_length(wording_text) BETWEEN 1 AND 20000),
  chosen_by uuid NOT NULL,
  chosen_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT client_quote_choices_whole CHECK ((quote_id IS NULL) = (quote_request_id IS NULL) AND (quote_id IS NULL) = (peo_name IS NULL))
);
CREATE INDEX client_quote_choices_session_idx ON public.client_quote_choices (session_id, id DESC);
CREATE INDEX client_quote_choices_request_idx ON public.client_quote_choices (quote_request_id);
CREATE TRIGGER client_quote_choices_append_only
  BEFORE UPDATE OR DELETE ON public.client_quote_choices
  FOR EACH ROW EXECUTE FUNCTION public.reject_audit_change();
ALTER TABLE public.client_quote_choices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.client_quote_choices FROM PUBLIC, anon, authenticated, service_role;

-- ---------- 4. The share in force ----------
-- Only while the intake is still with the firm that shared it: an employer who ended the firm's access, or moved, sees nothing of it.
CREATE FUNCTION public.client_quote_share_now(p_session_id uuid)
RETURNS public.client_quote_shares
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT latest.* FROM (
    SELECT x.* FROM public.client_quote_shares x WHERE x.session_id = p_session_id ORDER BY x.id DESC LIMIT 1) latest
  JOIN public.chamber_sessions s ON s.id = latest.session_id AND s.firm_id = latest.firm_id
  WHERE latest.withdrawn_at IS NULL
$$;
REVOKE ALL ON FUNCTION public.client_quote_share_now(uuid) FROM PUBLIC, anon, authenticated, service_role;

-- ---------- 5. The employer's read ----------
-- Their own certified intake only; NULL when there is nothing for them to see. For each PEO they authorized: not sent, waiting, can't offer a plan, quoted or withdrawn.
-- Never a question, a reason, an internal note, a quote's own note, or that a quote exists which the broker hasn't shared beyond the one word "quoted".
CREATE FUNCTION public.my_quotes(p_session_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  s public.chamber_sessions;
  w public.submission_workflow;
  share public.client_quote_shares;
  said public.client_quote_choices;
BEGIN
  SELECT * INTO s FROM public.chamber_sessions x WHERE x.id = p_session_id AND x.user_id = auth.uid();
  IF s.id IS NULL OR NOT public.client_quotes_on(s.firm_id) THEN
    RETURN NULL;
  END IF;
  SELECT * INTO w FROM public.submission_workflow x WHERE x.session_id = s.id;
  share := public.client_quote_share_now(s.id);
  SELECT * INTO said FROM public.client_quote_choices c WHERE c.session_id = s.id ORDER BY c.id DESC LIMIT 1;
  RETURN jsonb_build_object(
    'line', s.line,
    'wording_version', public.quote_choice_version(),
    'outcome', CASE WHEN w.status = 'won' THEN 'won' WHEN w.status IN ('lost', 'archived') THEN 'closed' ELSE 'open' END,
    'won_with', CASE WHEN w.status = 'won' THEN (SELECT q.peo_name FROM public.quote_requests q WHERE q.id = w.won_quote_request_id) END,
    'peos', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('name', a.peo_name, 'state', CASE
          WHEN NOT a.authorized THEN 'withdrawn'
          WHEN q.id IS NULL THEN 'not_sent'
          WHEN q.status = 'quoted' THEN 'quoted'
          WHEN q.status = 'declined' THEN 'declined'
          WHEN q.status = 'closed' THEN 'closed'
          ELSE 'waiting' END) ORDER BY lower(a.peo_name))
      FROM (SELECT DISTINCT ON (x.peo_id) x.* FROM public.peo_authorizations x WHERE x.session_id = s.id ORDER BY x.peo_id, x.id DESC) a
      LEFT JOIN public.quote_requests q ON q.session_id = s.id AND lower(q.peo_name) = lower(a.peo_name)), '[]'::jsonb),
    'choice', CASE WHEN said.quote_id IS NULL THEN NULL ELSE jsonb_build_object('quote_id', said.quote_id, 'peo_name', said.peo_name, 'chosen_at', said.chosen_at) END,
    'comparison', CASE WHEN share.id IS NULL THEN NULL ELSE jsonb_build_object(
      'shared_at', share.shared_at,
      -- Summed from the employer's own certified answers, as the broker's screen has it.
      'basis', (SELECT public.quote_comparison_basis(c.chamber_data, c.recorded_at) FROM public.chamber_certifications c
                WHERE c.session_id = s.id AND c.superseded_at IS NULL ORDER BY c.recorded_at DESC, c.id DESC LIMIT 1),
      -- A PEO withdrawn since the broker shared is left out: the employer said it may not have them.
      'columns', COALESCE((
        SELECT jsonb_agg(jsonb_build_object('quote_request_id', q.id, 'peo_name', q.peo_name, 'status', q.status, 'quote', jsonb_build_object(
                           'id', cq.id, 'kind', cq.kind, 'received_on', cq.received_on, 'expires_on', cq.expires_on, 'proposed_start_on', cq.proposed_start_on,
                           'admin_fee', cq.admin_fee, 'admin_fee_basis', cq.admin_fee_basis, 'one_off_fees', cq.one_off_fees, 'workers_comp', cq.workers_comp,
                           'unemployment', cq.unemployment, 'medical', cq.medical, 'annual_premium', cq.annual_premium, 'experience_mod', cq.experience_mod,
                           'minimum_premium', cq.minimum_premium, 'note', NULL)) ORDER BY lower(q.peo_name), q.id)
        FROM public.quotes cq JOIN public.quote_requests q ON q.id = cq.quote_request_id AND q.session_id = s.id
        WHERE cq.id = ANY (share.quote_ids) AND public.peo_authorized(s.id, q.peo_name)), '[]'::jsonb),
      'notes', share.notes) END);
END;
$$;
REVOKE ALL ON FUNCTION public.my_quotes(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_quotes(uuid) TO authenticated;

-- ---------- 6. The broker's opportunity, checked once for the three functions below ----------
CREATE FUNCTION public.client_quotes_opportunity(p_firm_id uuid, p_opportunity_id uuid)
RETURNS public.opportunities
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
  RETURN o;
END;
$$;
REVOKE ALL ON FUNCTION public.client_quotes_opportunity(uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;

-- What the employer sees now and what they said, for the broker's screen.
CREATE FUNCTION public.client_quotes_state(p_firm_id uuid, p_opportunity_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  firm uuid := public.firm_to_act_for(p_firm_id);
  o public.opportunities := public.client_quotes_opportunity(firm, p_opportunity_id);
  share public.client_quote_shares := public.client_quote_share_now(o.intake_id);
  said public.client_quote_choices;
BEGIN
  SELECT * INTO said FROM public.client_quote_choices c WHERE c.session_id = o.intake_id ORDER BY c.id DESC LIMIT 1;
  RETURN jsonb_build_object(
    'on', public.client_quotes_on(firm),
    -- An intake a broker started has nobody to share with until its employer accepts.
    'has_client', EXISTS (SELECT 1 FROM public.chamber_sessions s WHERE s.id = o.intake_id AND s.user_id IS NOT NULL),
    'shared_at', share.shared_at,
    'shared_quote_ids', COALESCE(to_jsonb(share.quote_ids), '[]'::jsonb),
    'choice', CASE WHEN said.quote_id IS NULL THEN NULL ELSE jsonb_build_object('quote_request_id', said.quote_request_id, 'peo_name', said.peo_name, 'chosen_at', said.chosen_at) END);
END;
$$;
REVOKE ALL ON FUNCTION public.client_quotes_state(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.client_quotes_state(uuid, uuid) TO authenticated;

-- Shares the quotes named, with the client notes about them or about the whole comparison. An empty list stops sharing.
CREATE FUNCTION public.share_quotes_with_client(p_firm_id uuid, p_opportunity_id uuid, p_quote_ids bigint[])
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  firm uuid := public.firm_to_act_for(p_firm_id);
  o public.opportunities;
  client uuid;
  ids bigint[];
BEGIN
  PERFORM public.assert_firm_writable(firm);
  o := public.client_quotes_opportunity(firm, p_opportunity_id);
  IF (SELECT a.archived_at FROM public.accounts a WHERE a.id = o.account_id) IS NOT NULL THEN
    RAISE EXCEPTION 'This account is archived. Nothing on its opportunities can be changed.' USING ERRCODE = '55000';
  END IF;
  -- One share at a time for an intake.
  SELECT s.user_id INTO client FROM public.chamber_sessions s WHERE s.id = o.intake_id AND s.firm_id = firm FOR UPDATE;
  SELECT array_agg(DISTINCT x ORDER BY x) INTO ids FROM unnest(p_quote_ids) x WHERE x IS NOT NULL;
  IF ids IS NULL THEN
    UPDATE public.client_quote_shares SET withdrawn_at = now() WHERE session_id = o.intake_id AND firm_id = firm AND withdrawn_at IS NULL;
    RETURN;
  END IF;
  IF NOT public.client_quotes_on(firm) THEN
    RAISE EXCEPTION 'Sharing quotes with a client isn''t available yet.' USING ERRCODE = '55000';
  END IF;
  IF client IS NULL THEN
    RAISE EXCEPTION 'The client hasn''t taken up this intake yet, so there is nobody to share with. Invite them first.' USING ERRCODE = '22023';
  END IF;
  -- Each is the quote its PEO stands on now: one replaced since the broker's screen was read is refused, so what is shared is what they checked.
  IF (SELECT count(*) FROM public.quote_requests q
      CROSS JOIN LATERAL (SELECT x.id FROM public.quotes x WHERE x.quote_request_id = q.id ORDER BY x.id DESC LIMIT 1) cur
      WHERE q.session_id = o.intake_id AND q.status = 'quoted' AND cur.id = ANY (ids)) <> cardinality(ids) THEN
    RAISE EXCEPTION 'One of those quotes has changed or no longer stands. Look at the comparison again, then share.' USING ERRCODE = '22023';
  END IF;
  UPDATE public.client_quote_shares SET withdrawn_at = now() WHERE session_id = o.intake_id AND withdrawn_at IS NULL;
  INSERT INTO public.client_quote_shares (firm_id, session_id, quote_ids, notes, shared_by)
  VALUES (firm, o.intake_id, ids, COALESCE((
    SELECT jsonb_agg(jsonb_build_object('quote_request_id', n.quote_request_id, 'area', n.area, 'body', n.body) ORDER BY n.id)
    FROM public.quote_comparison_notes n
    WHERE n.opportunity_id = o.id AND n.visibility = 'client'
      AND (n.quote_request_id IS NULL OR EXISTS (SELECT 1 FROM public.quotes x WHERE x.quote_request_id = n.quote_request_id AND x.id = ANY (ids)))), '[]'::jsonb), auth.uid());
  PERFORM public.queue_client_quote_email('client_quotes_ready', o.intake_id, o.intake_id::text || ':shared:' || current_date, NULL);
END;
$$;
REVOKE ALL ON FUNCTION public.share_quotes_with_client(uuid, uuid, bigint[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.share_quotes_with_client(uuid, uuid, bigint[]) TO authenticated;

-- ---------- 7. The employer chooses ----------
-- Their word, not the win: the broker still marks the submission won. The words recorded also say whether the broker may send that PEO the final packet (N-3.5).
CREATE FUNCTION public.choose_quote(p_session_id uuid, p_quote_id bigint, p_version text, p_text text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  s public.chamber_sessions;
  w public.submission_workflow;
  share public.client_quote_shares;
  q public.quote_requests;
  cq public.quotes;
  last public.client_quote_choices;
  note text;
BEGIN
  SELECT * INTO s FROM public.chamber_sessions x WHERE x.id = p_session_id AND x.user_id = auth.uid() FOR UPDATE;
  IF s.id IS NULL THEN
    RAISE EXCEPTION 'Only the employer can choose a quote.' USING ERRCODE = '42501';
  END IF;
  IF NOT public.client_quotes_on(s.firm_id) THEN
    RAISE EXCEPTION 'Choosing a quote isn''t available yet.' USING ERRCODE = '55000';
  END IF;
  IF p_version IS DISTINCT FROM public.quote_choice_version() THEN
    RAISE EXCEPTION 'This wording is out of date. Reload the page to read the current version.' USING ERRCODE = 'EA005', DETAIL = public.quote_choice_version();
  END IF;
  IF NULLIF(btrim(p_text), '') IS NULL OR char_length(btrim(p_text)) > 20000 THEN
    RAISE EXCEPTION 'The wording shown is required (1 to 20000 characters).' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO w FROM public.submission_workflow x WHERE x.session_id = s.id FOR UPDATE;
  IF w.status IN ('won', 'lost', 'archived') THEN
    RAISE EXCEPTION 'This search is finished. Talk to your advisor to change it.' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO last FROM public.client_quote_choices c WHERE c.session_id = s.id ORDER BY c.id DESC LIMIT 1;
  -- Saying the same again appends nothing.
  IF last.quote_id IS NOT DISTINCT FROM p_quote_id THEN
    RETURN;
  END IF;
  IF p_quote_id IS NULL THEN
    note := format('The employer no longer wants %s''s quote. Talk to them before going on.', last.peo_name);
  ELSE
    share := public.client_quote_share_now(s.id);
    SELECT * INTO cq FROM public.quotes x WHERE x.id = p_quote_id AND x.id = ANY (share.quote_ids);
    SELECT * INTO q FROM public.quote_requests x WHERE x.id = cq.quote_request_id AND x.session_id = s.id;
    IF q.id IS NULL OR q.status <> 'quoted' OR NOT public.peo_authorized(s.id, q.peo_name)
       OR EXISTS (SELECT 1 FROM public.quotes newer WHERE newer.quote_request_id = q.id AND newer.id > cq.id) THEN
      RAISE EXCEPTION 'That quote has changed or no longer stands. Reload the page, or ask your advisor.' USING ERRCODE = '22023';
    END IF;
    IF cq.expires_on < current_date THEN
      RAISE EXCEPTION 'That quote has expired. Ask your advisor for a new one.' USING ERRCODE = '22023';
    END IF;
    note := format('The employer wants %s''s quote. Confirm it with them, then mark the opportunity won.', q.peo_name);
  END IF;
  INSERT INTO public.client_quote_choices (session_id, quote_request_id, quote_id, peo_name, wording_version, wording_text, chosen_by)
  VALUES (s.id, q.id, p_quote_id, q.peo_name, p_version, btrim(p_text), auth.uid());
  -- The broker is told as they are when an employer withdraws a PEO (set_peo_authorization).
  IF w.session_id IS NOT NULL THEN
    UPDATE public.submission_workflow
    SET needs_action = true, needs_action_note = note, needs_action_at = now(), needs_action_by = auth.uid(), needs_action_by_email = auth.jwt() ->> 'email'
    WHERE session_id = s.id;
    INSERT INTO public.submission_status_history (session_id, from_status, to_status, note, changed_by, changed_by_email)
    VALUES (s.id, w.status, w.status, 'Marked as needing advisor action: ' || note, auth.uid(), auth.jwt() ->> 'email');
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.choose_quote(uuid, bigint, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.choose_quote(uuid, bigint, text, text) TO authenticated;

-- ---------- 8. Two emails to the employer's own address ----------
-- `client_packet_sent` once, when the packet has first gone to a PEO; `client_quotes_ready` when the broker shares (once a day at most) and when a shared quote is about to
-- expire with nothing chosen. Neither carries a price, a PEO's answer or an answer of the intake: they lead back to it.
CREATE OR REPLACE FUNCTION public.outbox_kind_reaches_prospect(p_kind text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT p_kind IN (
    -- sync:begin prospect_outbox_kinds
    'prospect_confirmation', 'information_request', 'draft_expiry_reminder', 'client_packet_sent', 'client_quotes_ready'
    -- sync:end prospect_outbox_kinds
  );
$$;
REVOKE ALL ON FUNCTION public.outbox_kind_reaches_prospect(text) FROM PUBLIC, anon, authenticated;

ALTER TABLE public.outbox_events DROP CONSTRAINT IF EXISTS outbox_events_kind_check;
ALTER TABLE public.outbox_events
  ADD CONSTRAINT outbox_events_kind_check CHECK (kind IN (
    -- sync:begin outbox_kinds
    'advisor_notification', 'prospect_confirmation', 'information_request', 'draft_expiry_reminder', 'peo_mail_arrived', 'member_left', 'firm_closing', 'export_alert',
    'conversation_message', 'peo_message', 'lead_from_link', 'firm_waiting', 'firm_decision', 'market_request', 'market_answer', 'daily_summary',
    'mailbox_reminder', 'peo_request', 'client_packet_sent', 'client_quotes_ready'
    -- sync:end outbox_kinds
  ));

-- `p_expires_on` is the day the first shared quote expires, for the expiry warning; null otherwise. A failure is warned about and never undoes the send or the share.
CREATE FUNCTION public.queue_client_quote_email(p_kind text, p_session_id uuid, p_dedupe text, p_expires_on date)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  INSERT INTO public.outbox_events (kind, session_id, dedupe_key, payload)
  SELECT p_kind, s.id, p_dedupe, jsonb_build_object(
           'company_name', left(NULLIF(btrim(s.chamber_data ->> 'company_name'), ''), 200),
           'recipient_name', left(NULLIF(btrim(p.contact_name), ''), 200),
           'recipient_email', lower(btrim(u.email)),
           'line', s.line, 'expires_on', p_expires_on)
  FROM public.chamber_sessions s
  JOIN auth.users u ON u.id = s.user_id AND NOT COALESCE(u.is_anonymous, false) AND NULLIF(btrim(u.email), '') IS NOT NULL
  LEFT JOIN public.profiles p ON p.user_id = s.user_id
  WHERE s.id = p_session_id AND public.client_quotes_on(s.firm_id)
  ON CONFLICT (kind, dedupe_key) DO NOTHING;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'intake %: could not queue % (%)', p_session_id, p_kind, SQLERRM;
END;
$$;
REVOKE ALL ON FUNCTION public.queue_client_quote_email(text, uuid, text, date) FROM PUBLIC, anon, authenticated, service_role;

-- When a message carrying the packet's link has gone, never when it is written: a send whose link can't be made, or that the mailbox refuses, leaves its quote request
-- behind with nothing sent. The first packet only: an update, or another PEO's, is not news.
CREATE FUNCTION public.queue_client_packet_sent()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.quote_request_messages m
                 WHERE m.session_id = NEW.session_id AND m.id <> NEW.id AND m.status = 'sent' AND m.bundle_link_id IS NOT NULL) THEN
    PERFORM public.queue_client_quote_email('client_packet_sent', NEW.session_id, NEW.session_id::text, NULL);
  END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.queue_client_packet_sent() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER quote_request_messages_tell_client AFTER UPDATE OF status ON public.quote_request_messages
  FOR EACH ROW WHEN (NEW.status = 'sent' AND OLD.status IS DISTINCT FROM 'sent' AND NEW.bundle_link_id IS NOT NULL) EXECUTE FUNCTION public.queue_client_packet_sent();

-- A send recorded by hand has no message to wait for. advisor_record_quote_send restated from its newest definition (20261123100000_quote_statuses.sql) with every line kept
-- and that one call added.
CREATE OR REPLACE FUNCTION public.advisor_record_quote_send(p_session_id uuid, p_peo text, p_sent_on date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  req public.quote_requests;
  stage text;
  peo text := btrim(COALESCE(p_peo, ''));
BEGIN
  -- Closing firms are read-only (CRM-P1.7): the one check, before anything is read or changed.
  PERFORM public.assert_firm_writable((SELECT zs.firm_id FROM public.chamber_sessions zs WHERE zs.id = p_session_id));
  PERFORM public.require_advisor();
  PERFORM public.require_intake_in_my_firm(p_session_id, 'PT404');
  IF peo = '' THEN
    RAISE EXCEPTION 'Name the PEO the packet went to' USING ERRCODE = '22023';
  END IF;
  -- sync:begin quote_peo_length
  IF char_length(peo) > 80 THEN
  -- sync:end quote_peo_length
    RAISE EXCEPTION 'A PEO name is limited to 80 characters' USING ERRCODE = '22023';
  END IF;
  -- M-1.1: no send to a PEO without the employer's live authorization; the database refuses it, not only the screen.
  PERFORM public.assert_peo_authorized(p_session_id, peo);
  SELECT w.status INTO stage FROM public.submission_workflow w WHERE w.session_id = p_session_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Submission not found' USING ERRCODE = 'PT404';
  END IF;
  IF stage NOT IN (
    -- sync:begin quote_sendable_stages
    'ready_for_market', 'sent_to_carrier', 'quoted'
    -- sync:end quote_sendable_stages
  ) THEN
    RAISE EXCEPTION 'Move this submission to Ready for market first. It is %', replace(stage, '_', ' ') USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.quote_requests (session_id, peo_name, status, sent_version, sent_on)
  VALUES (
    p_session_id, peo, 'sent',
    (SELECT max(c.version) FROM public.chamber_certifications c WHERE c.session_id = p_session_id),
    COALESCE(p_sent_on, current_date)
  )
  ON CONFLICT (session_id, lower(peo_name)) DO UPDATE
    SET sent_version = EXCLUDED.sent_version, sent_on = EXCLUDED.sent_on,
        status = CASE WHEN quote_requests.status IN ('closed', 'question_open') THEN 'sent' ELSE quote_requests.status END
  RETURNING * INTO req;
  -- The address replies about this quote request are sent to; kept if it already has one.
  PERFORM public.issue_quote_request_address(req.id);
  -- ADR 0026: a send recorded while the submission is Ready for market moves it to Sent to PEOs, in this transaction, and at no other stage.
  IF stage = 'ready_for_market' THEN
    PERFORM public.submission_move_for_cause(p_session_id, 'ready_for_market', 'sent_to_carrier', 'quote_send', req.id);
  END IF;
  -- The packet already went: the employer is told, once for the intake.
  PERFORM public.queue_client_quote_email('client_packet_sent', p_session_id, p_session_id::text, NULL);
  RETURN to_jsonb(req);
END;
$function$;

-- A shared quote within five days of its last day, while nothing is chosen and the search is open. Once for each day of expiry.
CREATE FUNCTION public.queue_client_quote_expiries()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  due record;
  n integer := 0;
BEGIN
  FOR due IN
    SELECT sh.session_id, min(cq.expires_on) AS expires_on
    FROM public.client_quote_shares sh
    JOIN public.chamber_sessions s ON s.id = sh.session_id AND s.firm_id = sh.firm_id
    JOIN public.submission_workflow w ON w.session_id = sh.session_id AND w.status NOT IN ('won', 'lost', 'archived')
    JOIN public.quotes cq ON cq.id = ANY (sh.quote_ids) AND cq.expires_on BETWEEN current_date AND current_date + 5
    JOIN public.quote_requests q ON q.id = cq.quote_request_id AND q.status = 'quoted'
    WHERE sh.withdrawn_at IS NULL AND public.client_quotes_on(sh.firm_id)
      AND (SELECT c.quote_id FROM public.client_quote_choices c WHERE c.session_id = sh.session_id ORDER BY c.id DESC LIMIT 1) IS NULL
    GROUP BY sh.session_id
  LOOP
    PERFORM public.queue_client_quote_email('client_quotes_ready', due.session_id, due.session_id::text || ':expiring:' || due.expires_on, due.expires_on);
    n := n + 1;
  END LOOP;
  RETURN n;
END;
$$;
REVOKE ALL ON FUNCTION public.queue_client_quote_expiries() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.queue_client_quote_expiries() TO service_role;

DO $$
BEGIN
  IF to_regprocedure('cron.schedule(text,text,text)') IS NULL THEN
    RAISE NOTICE 'the client''s quote emails: pg_cron is not here; run public.queue_client_quote_expiries() once a day another way';
    RETURN;
  END IF;
  PERFORM cron.schedule('queue-client-quote-expiries', '10 14 * * *', 'select public.queue_client_quote_expiries();');
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'the client''s quote emails: could not schedule them (%); run public.queue_client_quote_expiries() once a day another way', SQLERRM;
END $$;

-- ---------- 9. Closing a firm ----------
-- firm_closing_plan restated from its newest definition (20261224110000_closing_plan_logos_and_contracts.sql) with every line kept: what the firm shared goes with it, and
-- what the employer chose stays with their intake.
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
