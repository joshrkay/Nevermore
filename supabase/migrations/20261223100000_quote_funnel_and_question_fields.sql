-- What the pilot learns after certification (joshrkay/Nevermore#88, parts 1 and 5; decisions D-2524 to D-2527).
--
-- * public.intake_milestones gains three steps, each recorded the first time it happens, with no content:
--     sent_to_peo   the packet first went to a PEO (a quote request was recorded)
--     first_quote   a PEO first quoted
--     won           the submission was first won
--   and `clock_from`: when the intake was first certified, for these three alone. Their medians are timed from it, so
--   "days to a quote" isn't blurred by how long the prospect took to finish. It is held on the row because an
--   intake's rows lose their link to each other when it is deleted, and still count.
-- * A quote request holds the day a send or a quote happened, not the time. A step recorded on that day is timed
--   now; one recorded late is timed at the end of the day given (UTC), so days late in recording are not days a PEO took.
-- * What the database already holds is backfilled, flagged, and left out of the medians, as the first steps were.
-- * public.quote_request_notes gains `fields`: the answers an underwriter's question is about, optional, validated as
--   advisor_request_information() validates the answers a request names. Only that kind of note holds any. A
--   correction to them is logged like any other (quote_request_events, field 'note_fields').
-- * advisor_question_fields() counts, for the questions noted in a period, how many there were, how many were tagged
--   and which answers they were about. Members only, their own firm's, counts only.
--
-- Unchanged: advisor_intake_sources(), which counts the steps up to The Manuscript for each source.
--
-- Deploy before the front end. The older front end keeps working against it: the note functions' new argument has a
-- default, and a correction that doesn't send it keeps the tags a question has.

SET lock_timeout = '5s';

-- ---------- 1. The steps past certification ----------

ALTER TABLE public.intake_milestones DROP CONSTRAINT intake_milestones_milestone_check;
ALTER TABLE public.intake_milestones ADD CONSTRAINT intake_milestones_milestone_check CHECK (milestone IN (
  -- sync:begin intake_milestones_all
  'started', 'answered', 'document_uploaded', 'census_provided', 'ready_to_certify', 'email_verified', 'certified', 'manuscript_downloaded',
  'sent_to_peo', 'first_quote', 'won'
  -- sync:end intake_milestones_all
));
-- When the clock of a step past certification starts; null for the others, whose clock is the intake's start.
ALTER TABLE public.intake_milestones ADD COLUMN clock_from timestamptz;

-- As in 20261106100000_intake_sources.sql, plus clock_from.
CREATE OR REPLACE FUNCTION public.note_intake_milestone(p_session_id uuid, p_milestone text, p_at timestamptz DEFAULT now())
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  n integer;
BEGIN
  INSERT INTO public.intake_milestones (session_id, started_at, milestone, reached_at, referral_code, utm_source, utm_medium, utm_campaign, clock_from)
  SELECT s.id, s.created_at, p_milestone, GREATEST(COALESCE(p_at, now()), s.created_at),
         s.referral_code, s.utm_source, s.utm_medium, s.utm_campaign,
         CASE WHEN p_milestone IN ('sent_to_peo', 'first_quote', 'won')
              THEN (SELECT min(c.recorded_at) FROM public.chamber_certifications c WHERE c.session_id = s.id) END
  FROM public.chamber_sessions s
  WHERE s.id = p_session_id
  ON CONFLICT (session_id, milestone) WHERE session_id IS NOT NULL DO NOTHING;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n > 0;
END;
$$;

-- The time a day's event is recorded at: now, or the end of that day when it is already past.
CREATE FUNCTION public.milestone_time_of_day(p_day date)
RETURNS timestamptz
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT LEAST(now(), COALESCE((p_day + 1)::timestamp AT TIME ZONE 'UTC', now()));
$$;
REVOKE ALL ON FUNCTION public.milestone_time_of_day(date) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.track_quote_request_milestones()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  BEGIN
    IF NEW.sent_on IS NOT NULL THEN
      PERFORM public.note_intake_milestone(NEW.session_id, 'sent_to_peo', public.milestone_time_of_day(NEW.sent_on));
    END IF;
    IF NEW.status = 'quoted' THEN
      PERFORM public.note_intake_milestone(NEW.session_id, 'first_quote', public.milestone_time_of_day(NEW.quote_received_on));
    END IF;
  EXCEPTION WHEN OTHERS THEN
    -- The funnel is a measurement; it never stops an advisor recording a send or a quote.
    RAISE WARNING 'intake milestones: quote request not recorded for % (%)', NEW.session_id, SQLERRM;
  END;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.track_quote_request_milestones() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER track_quote_request_milestones
  AFTER INSERT OR UPDATE OF status, sent_on ON public.quote_requests
  FOR EACH ROW EXECUTE FUNCTION public.track_quote_request_milestones();

CREATE FUNCTION public.track_won_milestone()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  BEGIN
    PERFORM public.note_intake_milestone(NEW.session_id, 'won');
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'intake milestones: win not recorded for % (%)', NEW.session_id, SQLERRM;
  END;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.track_won_milestone() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER track_won_milestone
  AFTER INSERT OR UPDATE OF status ON public.submission_workflow
  FOR EACH ROW WHEN (NEW.status = 'won') EXECUTE FUNCTION public.track_won_milestone();

-- What the database already holds. A quote request's first quote is in its log, since one that was quoted may have
-- been declined or closed since; a win may have been archived since, so it is read from the status history.
INSERT INTO public.intake_milestones (session_id, started_at, milestone, reached_at, referral_code, utm_source, utm_medium, utm_campaign, clock_from, backfilled)
SELECT s.id, s.created_at, x.milestone, GREATEST(min(x.at), s.created_at), s.referral_code, s.utm_source, s.utm_medium, s.utm_campaign,
       (SELECT min(c.recorded_at) FROM public.chamber_certifications c WHERE c.session_id = s.id), true
FROM (
  SELECT q.session_id, 'sent_to_peo' AS milestone, public.milestone_time_of_day(q.sent_on) AS at
  FROM public.quote_requests q WHERE q.sent_on IS NOT NULL
  UNION ALL
  SELECT q.session_id, 'first_quote', public.milestone_time_of_day(q.quote_received_on)
  FROM public.quote_requests q WHERE q.status = 'quoted'
  UNION ALL
  SELECT e.session_id, 'first_quote', e.changed_at
  FROM public.quote_request_events e WHERE e.field = 'status' AND e.new_value = 'quoted'
  UNION ALL
  SELECT h.session_id, 'won', h.changed_at
  FROM public.submission_status_history h WHERE h.to_status = 'won'
) x
JOIN public.chamber_sessions s ON s.id = x.session_id
GROUP BY s.id, x.milestone
ON CONFLICT (session_id, milestone) WHERE session_id IS NOT NULL DO NOTHING;

-- As in 20261116180000_function_firm_scope.sql, plus the three steps, whose medians run from certification.
CREATE OR REPLACE FUNCTION public.advisor_intake_funnel(p_from timestamp with time zone, p_to timestamp with time zone)
 RETURNS TABLE(step integer, milestone text, intakes bigint, median_minutes numeric)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
BEGIN
  PERFORM public.require_advisor();
  IF p_from IS NULL OR p_to IS NULL OR p_from >= p_to THEN
    RAISE EXCEPTION 'The period must start before it ends' USING ERRCODE = '22023';
  END IF;
  IF p_to - p_from > interval '366 days' THEN
    RAISE EXCEPTION 'The funnel covers at most a year at once' USING ERRCODE = '22023';
  END IF;
  RETURN QUERY
    SELECT s.ord::integer, s.name,
           count(m.id),
           round((percentile_cont(0.5) WITHIN GROUP (ORDER BY
                    CASE WHEN s.name IN ('sent_to_peo', 'first_quote', 'won')
                         THEN GREATEST(extract(epoch FROM m.reached_at - m.clock_from), 0)
                         ELSE extract(epoch FROM m.reached_at - m.started_at) END / 60)
                  FILTER (WHERE NOT m.backfilled))::numeric, 1)
    FROM unnest(ARRAY[
      'started', 'answered', 'document_uploaded', 'census_provided', 'ready_to_certify', 'email_verified', 'certified', 'manuscript_downloaded',
      'sent_to_peo', 'first_quote', 'won'
    ]) WITH ORDINALITY AS s(name, ord)
    LEFT JOIN public.intake_milestones m
      ON m.milestone = s.name AND m.started_at >= p_from AND m.started_at < p_to
     AND public.is_firm_member(m.firm_id)
    GROUP BY s.ord, s.name
    ORDER BY s.ord;
END;
$function$;

-- ---------- 2. The answers an underwriter's question is about ----------

ALTER TABLE public.quote_request_notes
  ADD COLUMN fields text[] NOT NULL DEFAULT '{}',
  ADD CONSTRAINT quote_request_notes_fields_check CHECK (
    cardinality(fields) <= 40 AND (kind = 'underwriter_question' OR cardinality(fields) = 0)
  );

-- The answers a question names, each once in the order given, or the reason they can't be saved: the same rule as
-- advisor_request_information()'s, so a tagged question can always become a request.
CREATE FUNCTION public.check_question_fields(p_kind text, p_fields text[])
RETURNS text[]
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
DECLARE
  given text[] := COALESCE(p_fields, '{}'::text[]);
  unknown_fields text;
  clean text[];
BEGIN
  IF cardinality(given) > 0 AND p_kind IS DISTINCT FROM 'underwriter_question' THEN
    RAISE EXCEPTION 'Only an underwriter''s question names the answers it is about' USING ERRCODE = '22023';
  END IF;
  SELECT string_agg(DISTINCT COALESCE(f, 'an empty name'), ', ') INTO unknown_fields
  FROM unnest(given) AS f WHERE f IS NULL OR NOT public.is_reviewable_field(f);
  IF unknown_fields IS NOT NULL THEN
    RAISE EXCEPTION 'Not a field the prospect can be asked about: %', unknown_fields USING ERRCODE = '22023';
  END IF;
  SELECT COALESCE(array_agg(x.field ORDER BY x.first_at), '{}'::text[]) INTO clean
  FROM (
    SELECT CASE WHEN u.f = 'employees' THEN 'census' ELSE u.f END AS field, min(u.ord) AS first_at
    FROM unnest(given) WITH ORDINALITY AS u(f, ord)
    GROUP BY 1
  ) x;
  IF cardinality(clean) > 40 THEN
    RAISE EXCEPTION 'A question can name at most 40 fields' USING ERRCODE = '22023';
  END IF;
  RETURN clean;
END;
$$;
REVOKE ALL ON FUNCTION public.check_question_fields(text, text[]) FROM PUBLIC, anon, authenticated;

-- As in 20261111090000_quote_request_notes.sql, plus the fields.
CREATE OR REPLACE FUNCTION public.log_quote_request_note_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF (NEW.id, NEW.quote_request_id, NEW.session_id, NEW.created_by, NEW.created_by_email, NEW.created_at)
     IS DISTINCT FROM (OLD.id, OLD.quote_request_id, OLD.session_id, OLD.created_by, OLD.created_by_email, OLD.created_at) THEN
    RAISE EXCEPTION 'Only a note''s kind, date, text and fields can be corrected' USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.quote_request_events (quote_request_id, session_id, note_id, field, old_value, new_value, changed_by, changed_by_email)
  SELECT NEW.quote_request_id, NEW.session_id, NEW.id, 'note_' || n.key, o.value, n.value, auth.uid(), auth.jwt() ->> 'email'
  FROM jsonb_each_text(to_jsonb(NEW) || jsonb_build_object('fields', NULLIF(array_to_string(NEW.fields, ', '), ''))) n
  JOIN jsonb_each_text(to_jsonb(OLD) || jsonb_build_object('fields', NULLIF(array_to_string(OLD.fields, ', '), ''))) o ON o.key = n.key
  WHERE n.key IN ('kind', 'noted_on', 'body', 'fields') AND n.value IS DISTINCT FROM o.value;
  RETURN NULL;
END;
$$;

-- Dropped and made again, not overloaded: with both, a call that leaves the new argument out would fit either.
DROP FUNCTION public.advisor_add_quote_request_note(bigint, text, date, text);
DROP FUNCTION public.advisor_correct_quote_request_note(bigint, text, date, text);

-- As in 20261118110000_close_a_firm.sql, plus the fields.
CREATE FUNCTION public.advisor_add_quote_request_note(p_quote_request_id bigint, p_kind text, p_noted_on date, p_body text, p_fields text[] DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  req public.quote_requests;
  clean_body text;
  clean_fields text[];
  note public.quote_request_notes;
BEGIN
  -- Closing firms are read-only (CRM-P1.7): the one check, before anything is read or changed.
  PERFORM public.assert_firm_writable((SELECT zs.firm_id FROM public.quote_requests zq JOIN public.chamber_sessions zs ON zs.id = zq.session_id WHERE zq.id = p_quote_request_id));
  PERFORM public.require_advisor();
  clean_body := public.check_quote_request_note(p_kind, p_noted_on, p_body);
  clean_fields := public.check_question_fields(p_kind, p_fields);
  IF p_noted_on > current_date + 1 THEN
    RAISE EXCEPTION 'A note records something that has happened. Its date can''t be in the future' USING ERRCODE = '22023';
  END IF;
  -- Any status, a closed one included: a PEO that phones after its quote request closed can still be recorded.
  SELECT * INTO req FROM public.quote_requests WHERE id = p_quote_request_id AND public.quote_request_in_my_firm(id);
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Quote request not found' USING ERRCODE = 'PT404';
  END IF;
  INSERT INTO public.quote_request_notes (quote_request_id, session_id, kind, noted_on, body, fields, created_by, created_by_email)
  VALUES (req.id, req.session_id, p_kind, p_noted_on, clean_body, clean_fields, auth.uid(), auth.jwt() ->> 'email')
  RETURNING * INTO note;
  RETURN to_jsonb(note);
END;
$function$;

-- p_fields left out (null) keeps the answers a question names; one corrected to another kind names none.
CREATE FUNCTION public.advisor_correct_quote_request_note(p_note_id bigint, p_kind text, p_noted_on date, p_body text, p_fields text[] DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  clean_body text;
  clean_fields text[];
  note public.quote_request_notes;
BEGIN
  -- Closing firms are read-only (CRM-P1.7): the one check, before anything is read or changed.
  PERFORM public.assert_firm_writable((SELECT zs.firm_id FROM public.quote_request_notes zn JOIN public.quote_requests zq ON zq.id = zn.quote_request_id JOIN public.chamber_sessions zs ON zs.id = zq.session_id WHERE zn.id = p_note_id));
  PERFORM public.require_advisor();
  clean_body := public.check_quote_request_note(p_kind, p_noted_on, p_body);
  clean_fields := public.check_question_fields(p_kind, p_fields);
  IF p_noted_on > current_date + 1 THEN
    RAISE EXCEPTION 'A note records something that has happened. Its date can''t be in the future' USING ERRCODE = '22023';
  END IF;
  UPDATE public.quote_request_notes n
  SET kind = p_kind, noted_on = p_noted_on, body = clean_body,
      fields = CASE WHEN p_kind <> 'underwriter_question' THEN '{}'::text[] WHEN p_fields IS NULL THEN n.fields ELSE clean_fields END
  WHERE n.id = p_note_id AND public.quote_request_in_my_firm(n.quote_request_id)
  RETURNING * INTO note;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Note not found' USING ERRCODE = 'PT404';
  END IF;
  RETURN to_jsonb(note);
END;
$function$;

REVOKE ALL ON FUNCTION public.advisor_add_quote_request_note(bigint, text, date, text, text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.advisor_add_quote_request_note(bigint, text, date, text, text[]) TO authenticated;
REVOKE ALL ON FUNCTION public.advisor_correct_quote_request_note(bigint, text, date, text, text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.advisor_correct_quote_request_note(bigint, text, date, text, text[]) TO authenticated;

-- For the underwriters' questions noted as happening in the period, on the caller's own firm's quote requests: how
-- many, how many name an answer, and the answers named, the most asked about first. A question about two answers counts
-- once for each. No question's words, and nothing that says whose it was.
CREATE FUNCTION public.advisor_question_fields(p_from timestamptz, p_to timestamptz)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  PERFORM public.require_advisor();
  IF p_from IS NULL OR p_to IS NULL OR p_from >= p_to THEN
    RAISE EXCEPTION 'The period must start before it ends' USING ERRCODE = '22023';
  END IF;
  IF p_to - p_from > interval '366 days' THEN
    RAISE EXCEPTION 'The funnel covers at most a year at once' USING ERRCODE = '22023';
  END IF;
  RETURN (
    WITH asked AS (
      SELECT n.id, n.fields
      FROM public.quote_request_notes n
      JOIN public.chamber_sessions s ON s.id = n.session_id
      WHERE n.kind = 'underwriter_question'
        -- A note's day may be one ahead of the server's (check_quote_request_note), so the last day is counted whole.
        AND n.noted_on >= (p_from AT TIME ZONE 'UTC')::date AND n.noted_on <= (p_to AT TIME ZONE 'UTC')::date + 1
        AND public.is_firm_member(s.firm_id)
    )
    SELECT jsonb_build_object(
      'questions', (SELECT count(*) FROM asked),
      'tagged', (SELECT count(*) FROM asked WHERE cardinality(fields) > 0),
      'fields', COALESCE((SELECT jsonb_agg(jsonb_build_object('field', f.field, 'questions', f.n) ORDER BY f.n DESC, f.field)
                          FROM (SELECT u.field, count(*) AS n FROM asked, unnest(asked.fields) AS u(field) GROUP BY u.field) f), '[]'::jsonb))
  );
END;
$$;
REVOKE ALL ON FUNCTION public.advisor_question_fields(timestamptz, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.advisor_question_fields(timestamptz, timestamptz) TO authenticated;
