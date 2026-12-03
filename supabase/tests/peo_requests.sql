-- Run against a scratch Postgres as the superuser `postgres`, never one you care about:
--   PGHOST=localhost PGUSER=postgres PGPASSWORD=postgres supabase/tests/run.sh peo_requests
-- The PEO door's request (docs/SIGNUP_FLOWS_SPEC.md, W-6; 20261210090000_peo_requests.sql).
-- request_peo_listing: callable by the service role alone, one row a person a day, 60 an hour for the door, source codes tidied. peo_requests_list: a platform admin alone.
\set ON_ERROR_STOP 1
\i e2e/stack/bootstrap.sql
\i supabase/migrations/20260323215855_6110f697-3604-440a-bcc3-685413801386.sql
\i supabase/migrations/20260323224722_847cb3a9-3573-491f-ba0c-54a2ccea0340.sql
\i supabase/migrations/20260324031329_0de2017b-f5c3-4631-b280-4cfa150f3c76.sql
\i supabase/migrations/20261020180000_signup_company_and_session_submission.sql
\i supabase/migrations/20261020190000_ai_rate_limit.sql
\i supabase/migrations/20261020200000_block_guest_submission.sql
\i supabase/migrations/20261020210000_certification_events.sql
\i supabase/migrations/20261020220000_guest_abuse_limits.sql
\i supabase/migrations/20261021090000_chamber_field_provenance.sql
\i supabase/migrations/20261021100000_session_documents.sql
\i supabase/migrations/20261022090000_advisor_operations.sql
\i supabase/migrations/20261023090000_document_categories_and_storage_access.sql
\i supabase/migrations/20261024090000_document_processing_started.sql
\i supabase/migrations/20261024100000_advisor_queue.sql
\i supabase/migrations/20261025090000_submission_outbox.sql
\i supabase/migrations/20261026090000_outbox_reliability.sql
\i supabase/migrations/20261027090000_intake_validation_and_versioning.sql
\i supabase/migrations/20261027090001_outbox_operations.sql
\i supabase/migrations/20261027100000_outbox_schedule.sql
\i supabase/migrations/20261028090000_email_delivery_events.sql
\i supabase/migrations/20261029090000_document_ingestion.sql
\i supabase/migrations/20261029091000_census_advisor_review.sql
\i supabase/migrations/20261029092000_census_in_intake_validation.sql
\i supabase/migrations/20261103090000_intake_lifecycle.sql
\i supabase/migrations/20261103091000_intake_schema_version.sql
\i supabase/migrations/20261103100000_chosen_peo.sql
\i supabase/migrations/20261103110000_certification_readiness.sql
\i supabase/migrations/20261103110001_document_storage_path.sql
\i supabase/migrations/20261103120000_intake_schema_v2_workers_comp.sql
\i supabase/migrations/20261103120100_intake_schema_v2_version.sql
\i supabase/migrations/20261103120200_ai_extraction_events.sql
\i supabase/migrations/20261104090000_intake_consent.sql
\i supabase/migrations/20261104091000_ops_monitoring.sql
\i supabase/migrations/20261104092000_data_retention_and_deletion.sql
\i supabase/migrations/20261104093000_security_review_fixes.sql
\i supabase/migrations/20261104100000_certification_conflicts.sql
\i supabase/migrations/20261104101000_transcript_validation.sql
\i supabase/migrations/20261104102000_one_open_draft.sql
\i supabase/migrations/20261104103000_required_items.sql
\i supabase/migrations/20261104110000_pin_reviews_and_manuscripts_to_answers.sql
\i supabase/migrations/20261104111000_pipeline_follows_the_prospect.sql
\i supabase/migrations/20261104112000_certified_evidence.sql
\i supabase/migrations/20261104113000_share_reviewed_manuscript.sql
\i supabase/migrations/20261104114000_paged_advisor_queue.sql
\i supabase/migrations/20261104115000_advisor_review_followups.sql
\i supabase/migrations/20261104116000_intake_deletion_removes_document_history.sql
\i supabase/migrations/20261104117000_certification_snapshots.sql
\i supabase/migrations/20261104117100_alert_headcount_census.sql
\i supabase/migrations/20261104118000_open_items.sql
\i supabase/migrations/20261104120000_submission_records.sql
\i supabase/migrations/20261104121000_voice_failed_ops_kind.sql
\i supabase/migrations/20261104122000_pipeline_transitions.sql
\i supabase/migrations/20261104130000_document_scanning.sql
\i supabase/migrations/20261104131000_certification_file_id_check.sql
\i supabase/migrations/20261104132000_needs_advisor_action.sql
\i supabase/migrations/20261104133000_queue_hides_empty_guest_drafts.sql
\i supabase/migrations/20261105090000_information_requests.sql
\i supabase/migrations/20261105091000_draft_expiry_reminders.sql
\i supabase/migrations/20261105092000_intake_milestones.sql
\i supabase/migrations/20261106090000_hardening.sql
\i supabase/migrations/20261106100000_intake_sources.sql
\i supabase/migrations/20261107090000_intake_consent_v2.sql
\i supabase/migrations/20261109090000_packet_error_messages.sql
\i supabase/migrations/20261110090000_quote_requests.sql
\i supabase/migrations/20261111090000_quote_request_notes.sql
\i supabase/migrations/20261111100000_quote_request_addresses.sql
\i supabase/migrations/20261111110000_quote_request_messages.sql
\i supabase/migrations/20261111120000_quote_request_threads.sql
\i supabase/migrations/20261111130000_held_mail.sql
\i supabase/migrations/20261111140000_peo_mail_alert.sql
\i supabase/migrations/20261112090000_intake_schema_v3_version.sql
\i supabase/migrations/20261112091000_intake_schema_v3_company_identity.sql
\i supabase/migrations/20261112092000_intake_schema_v3_industry_code.sql
\i supabase/migrations/20261112093000_intake_schema_v3_current_peo.sql
\i supabase/migrations/20261112094000_intake_schema_v3_census_columns.sql
\i supabase/migrations/20261112095000_intake_schema_v3_census_worksite.sql
\i supabase/migrations/20261112096000_intake_schema_v3_owners_officers.sql
\i supabase/migrations/20261112097000_intake_schema_v3_loss_history.sql
\i supabase/migrations/20261112098000_intake_schema_v3_medical_plans.sql
\i supabase/migrations/20261112099000_intake_schema_v3_suta_rates.sql
\i supabase/migrations/20261112100000_intake_schema_v3_acord_130_questions.sql
\i supabase/migrations/20261113090000_broker_mailboxes.sql
\i supabase/migrations/20261113100000_allowed_organisations.sql
\i supabase/migrations/20261115090000_peo_requirement_profiles.sql
\i supabase/migrations/20261115100000_peo_profile_editor.sql
\i supabase/migrations/20261115110000_peo_industry_class_codes.sql
\i supabase/migrations/20261115120000_extra_answers.sql
\i supabase/migrations/20261115130000_information_request_extra_questions.sql
\i supabase/migrations/20261115140000_peo_census_templates.sql
\i supabase/migrations/20261116090000_firms.sql
\i supabase/migrations/20261116110000_firm_scoped_policies.sql
\i supabase/migrations/20261116140000_firm_address_lookup.sql
\i supabase/migrations/20261116150000_second_factor_for_password_sign_ins.sql
\i supabase/migrations/20261116160000_firm_address_member_before_second_factor.sql
\i supabase/migrations/20261116160001_firm_activity.sql
\i supabase/migrations/20261116170000_firm_signup.sql
\i supabase/migrations/20261116170001_firm_events_recorded.sql
\i supabase/migrations/20261116180000_function_firm_scope.sql
\i supabase/migrations/20261116190000_firm_invitations.sql
\i supabase/migrations/20261116190500_invitation_fixes.sql
\i supabase/migrations/20261116200000_firm_scope_unsubmitted_data.sql
\i supabase/migrations/20261116200500_firm_scope_fixes.sql
\i supabase/migrations/20261116210000_console_per_firm.sql
\i supabase/migrations/20261116210500_console_per_firm_fixes.sql
\i supabase/migrations/20261116210600_mailbox_kept_for_members.sql
\i supabase/migrations/20261116220000_remove_or_suspend_a_member.sql
\i supabase/migrations/20261116220500_remove_or_suspend_fixes.sql
\i supabase/migrations/20261116230000_firm_suspension.sql
\i supabase/migrations/20261116240000_held_mail_to_the_right_firm.sql
\i supabase/migrations/20261117090000_one_firm_at_a_time.sql
\i supabase/migrations/20261117090500_one_firm_at_a_time_fixes.sql
\i supabase/migrations/20261117100000_queue_query.sql
\i supabase/migrations/20261117100500_queue_query_fast_path.sql
\i supabase/migrations/20261117120000_table_settings.sql
\i supabase/migrations/20261117120500_table_settings_fixes.sql
\i supabase/migrations/20261117160000_epics_reconciled.sql
\i supabase/migrations/20261118090000_leave_a_firm.sql
\i supabase/migrations/20261118090500_leave_a_firm_fixes.sql
\i supabase/migrations/20261118100000_join_by_organisation.sql
\i supabase/migrations/20261118100500_join_by_organisation_fixes.sql
\i supabase/migrations/20261118110000_close_a_firm.sql
\i supabase/migrations/20261118110500_close_a_firm_fixes.sql
\i supabase/migrations/20261118111000_close_a_firm_races.sql
\i supabase/migrations/20261118120000_help_from_nevermore.sql
\i supabase/migrations/20261118120500_help_from_nevermore_fixes.sql
\i supabase/migrations/20261118130000_record_history.sql
\i supabase/migrations/20261118130500_record_history_fixes.sql
\i supabase/migrations/20261118140000_menu_counts.sql
\i supabase/migrations/20261118140500_menu_counts_fixes.sql
\i supabase/migrations/20261118150000_queue_sort_collation.sql
\i supabase/migrations/20261118160000_record_version.sql
\i supabase/migrations/20261118160500_record_version_fixes.sql
\i supabase/migrations/20261118170000_export.sql
\i supabase/migrations/20261118170500_export_fixes.sql
\i supabase/migrations/20261118171000_export_fixes_again.sql
\i supabase/migrations/20261118180000_epic3_export_supersedes.sql
\i supabase/migrations/20261118180500_epic3_export_pause.sql
\i supabase/migrations/20261119090000_export.sql
\i supabase/migrations/20261119090500_epic3_export_carried.sql
\i supabase/migrations/20261119090600_epic3_export_pause_end.sql
\i supabase/migrations/20261119100000_crm_records.sql
\i supabase/migrations/20261119110000_chain_at_certification.sql
\i supabase/migrations/20261119120000_bring_submissions_in.sql
\i supabase/migrations/20261119130000_accounts_table_query.sql
\i supabase/migrations/20261119140000_account_page.sql
\i supabase/migrations/20261119145000_account_tab.sql
\i supabase/migrations/20261119150000_create_account.sql
\i supabase/migrations/20261119160000_account_archive_delete_owner.sql
\i supabase/migrations/20261119170000_add_contact.sql
\i supabase/migrations/20261119180000_calls_notes_tasks.sql
\i supabase/migrations/20261119210000_bulk_changes.sql
\i supabase/migrations/20261119230000_search_everywhere.sql
\i supabase/migrations/20261119240000_contact_page.sql
\i supabase/migrations/20261120090000_opportunity_stage.sql
\i supabase/migrations/20261120110000_placements_renewals.sql
\i supabase/migrations/20261120111000_accounts_status_one_read.sql
\i supabase/migrations/20261120120000_opportunity_page.sql
\i supabase/migrations/20261120121000_won_lost_commission.sql
\i supabase/migrations/20261120130000_opportunity_create.sql
\i supabase/migrations/20261121085500_leads.sql
\i supabase/migrations/20261121090000_spot_a_duplicate.sql
\i supabase/migrations/20261121095500_create_lead.sql
\i supabase/migrations/20261121100000_merge_records.sql
\i supabase/migrations/20261121110000_account_page_duplicate_mark.sql
\i supabase/migrations/20261121110500_leads_table_query.sql
\i supabase/migrations/20261121140000_leads_keep_commission_history.sql
\i supabase/migrations/20261121150000_epic4_after_merge_records.sql
\i supabase/migrations/20261121160000_start_the_renewal.sql
\i supabase/migrations/20261121170000_opportunity_outcome.sql
\i supabase/migrations/20261122090000_conversations.sql
\i supabase/migrations/20261122100000_peo_authorizations.sql
\i supabase/migrations/20261122100500_conversations_closing.sql
\i supabase/migrations/20261122110000_bundle_links.sql
\i supabase/migrations/20261122130000_conversation_replies.sql
\i supabase/migrations/20261122130500_closing_list_merged.sql
\i supabase/migrations/20261122140000_peo_send.sql
\i supabase/migrations/20261122150000_inbox.sql
\i supabase/migrations/20261122160000_conversation_files.sql
\i supabase/migrations/20261122180000_peo_update.sql
\i supabase/migrations/20261122190000_follow_up_and_withdraw.sql
\i supabase/migrations/20261122200000_peo_registrations.sql
\i supabase/migrations/20261122200500_main_merged.sql
\i supabase/migrations/20261122210000_leads_bulk_and_bin.sql
\i supabase/migrations/20261122220000_lead_page.sql
\i supabase/migrations/20261122230000_request_contact.sql
\i supabase/migrations/20261122240000_lead_alert_and_captcha.sql
\i supabase/migrations/20261122250000_convert_lead.sql
\i supabase/migrations/20261123090000_opportunity_close_withdraw.sql
\i supabase/migrations/20261123100000_quote_statuses.sql
\i supabase/migrations/20261123110000_firm_link.sql
\i supabase/migrations/20261123120000_broker_intake.sql
\i supabase/migrations/20261123120100_broker_intake_columns.sql
\i supabase/migrations/20261123130000_new_quote_account.sql
\i supabase/migrations/20261123180000_quotes_table.sql
\i supabase/migrations/20261123190000_intake_teaches_account.sql
\i supabase/migrations/20261123200000_employer_ends_access.sql
\i supabase/migrations/20261124090000_firm_signup_emails.sql
\i supabase/migrations/20261124100000_new_quote_intake.sql
\i supabase/migrations/20261124110000_employer_sees_firm.sql
\i supabase/migrations/20261124130000_quote_decline_reason.sql
\i supabase/migrations/20261124140000_quote_offer.sql
\i supabase/migrations/20261124150000_opportunity_activity_intake.sql
\i supabase/migrations/20261124160000_firm_approval_gates_sending.sql
\i supabase/migrations/20261124170000_leads_can_convert.sql
\i supabase/migrations/20261125090000_quote_document.sql
\i supabase/migrations/20261125100000_reply_suggestions.sql
\i supabase/migrations/20261125110000_quote_comparison.sql
\i supabase/migrations/20261125120000_question_requests.sql
\i supabase/migrations/20261125130000_broker_save_whole_form.sql
\i supabase/migrations/20261125140000_opportunity_intake_started_by_firm.sql
\i supabase/migrations/20261125150000_firm_started_intakes_do_not_expire.sql
\i supabase/migrations/20261126090000_lines.sql
\i supabase/migrations/20261127090000_sendable.sql
\i supabase/migrations/20261128090000_home.sql
\i supabase/migrations/20261129090000_daily_summary.sql
\i supabase/migrations/20261130090000_import.sql
\i supabase/migrations/20261201090000_roles_teams_visibility.sql
\i supabase/migrations/20261202090000_lead_duplicates.sql
\i supabase/migrations/20261203090000_templates_and_reply.sql
\i supabase/migrations/20261204090000_reports.sql
\i supabase/migrations/20261205090000_search_leads.sql
\i supabase/migrations/20261206090000_lead_labels_column.sql
\i supabase/migrations/20261207090000_merge_leads.sql
\i supabase/migrations/20261208090000_email_settings.sql
\i supabase/migrations/20261209090000_new_quote_entries.sql
\i supabase/migrations/20261210090000_peo_requests.sql
SET client_min_messages = notice;

CREATE TEMP TABLE fx (name text PRIMARY KEY, id uuid NOT NULL);
GRANT SELECT ON fx TO anon, authenticated, service_role;
CREATE FUNCTION pg_temp.id(n text) RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT id FROM fx WHERE name = n $$;

CREATE FUNCTION pg_temp.new_user(n text) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE uid uuid := gen_random_uuid();
BEGIN
  INSERT INTO auth.users (id, aud, role, email, email_confirmed_at, is_anonymous, created_at, updated_at)
  VALUES (uid, 'authenticated', 'authenticated', n || '@example.test', now(), false, now(), now());
  INSERT INTO fx VALUES (n, uid);
  RETURN uid;
END $$;

CREATE FUNCTION pg_temp.as_user(n text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  RESET ROLE;
  PERFORM set_config('request.jwt.claims',
    jsonb_build_object('sub', pg_temp.id(n), 'role', 'authenticated', 'is_anonymous', false, 'email', n || '@example.test')::text, false);
  PERFORM set_config('request.headers', '', false);
  SET LOCAL ROLE authenticated;
END $$;

CREATE FUNCTION pg_temp.as_service() RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '{"role":"service_role"}', false);
  PERFORM set_config('request.headers', '', false);
  SET LOCAL ROLE service_role;
END $$;

CREATE FUNCTION pg_temp.as_anon() RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '{"role":"anon"}', false);
  PERFORM set_config('request.headers', '', false);
  SET LOCAL ROLE anon;
END $$;

CREATE FUNCTION pg_temp.as_owner() RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', false);
  PERFORM set_config('request.headers', '', false);
END $$;

CREATE FUNCTION pg_temp.is(got anyelement, want anyelement, label text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF got IS DISTINCT FROM want THEN RAISE EXCEPTION 'FAIL: % gave %, expected %', label, got, want; END IF;
END $$;

-- Runs stmt and always rolls it back: 'rows:<n>' for the rows it touched, or the SQLSTATE it raised.
CREATE FUNCTION pg_temp.attempt(stmt text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE n bigint; s text; m text;
BEGIN
  BEGIN
    EXECUTE stmt;
    GET DIAGNOSTICS n = ROW_COUNT;
    RAISE EXCEPTION USING ERRCODE = 'ZZ999', MESSAGE = n::text;
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS s = RETURNED_SQLSTATE, m = MESSAGE_TEXT;
    IF s = 'ZZ999' THEN RETURN 'rows:' || m; END IF;
    RETURN s;
  END;
END $$;

-- The SQLSTATE and message a statement raised, or 'ok' when it did not.
CREATE FUNCTION pg_temp.refusal(stmt text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE s text; m text;
BEGIN
  BEGIN
    EXECUTE stmt;
    RETURN 'ok';
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS s = RETURNED_SQLSTATE, m = MESSAGE_TEXT;
    RETURN s || ': ' || m;
  END;
END $$;

-- The answer of a request, as the service role: asks and returns the text.
CREATE FUNCTION pg_temp.ask(name text, email text, peo text, role text DEFAULT NULL, message text DEFAULT NULL,
  ref text DEFAULT NULL, usrc text DEFAULT NULL, umed text DEFAULT NULL, ucam text DEFAULT NULL) RETURNS text LANGUAGE plpgsql AS $$
DECLARE a text;
BEGIN
  PERFORM pg_temp.as_service();
  a := public.request_peo_listing(name, email, peo, role, message, ref, usrc, umed, ucam);
  PERFORM pg_temp.as_owner();
  RETURN a;
END $$;

DO $$
BEGIN
  PERFORM pg_temp.new_user('platform_admin');
  PERFORM pg_temp.new_user('a_member');
  INSERT INTO public.user_roles (user_id, role) VALUES (pg_temp.id('platform_admin'), 'admin');
END $$;

-- ---------- 1. The table is closed to the browser's roles ----------
-- Break caught: a grant or policy that lets a browser read, add, change or delete a request.
DO $$
BEGIN
  PERFORM pg_temp.as_anon();
  PERFORM pg_temp.is(pg_temp.attempt('SELECT * FROM public.peo_requests'), '42501', 'a visitor does not read it');
  PERFORM pg_temp.is(pg_temp.attempt($q$INSERT INTO public.peo_requests (name, email, peo_name) VALUES ('x', 'x@example.test', 'y')$q$), '42501', 'a visitor does not write it');
  PERFORM pg_temp.as_user('platform_admin');
  PERFORM pg_temp.is(pg_temp.attempt('SELECT * FROM public.peo_requests'), '42501', 'a platform admin reads through the function, not the table');
  PERFORM pg_temp.is(pg_temp.attempt('DELETE FROM public.peo_requests'), '42501', 'nor deletes from it');
  PERFORM pg_temp.as_user('a_member');
  PERFORM pg_temp.is(pg_temp.attempt('SELECT * FROM public.peo_requests'), '42501', 'a signed-in person without the role does not read it');
  PERFORM pg_temp.as_owner();
END $$;

-- ---------- 2. Only the service role asks ----------
-- Break caught: the function open to a browser, which would skip Turnstile's check.
DO $$
DECLARE q text := $q$SELECT public.request_peo_listing('Dana', 'dana@peo.example', 'Example PEO')$q$;
BEGIN
  PERFORM pg_temp.as_anon();
  PERFORM pg_temp.is(pg_temp.attempt(q), '42501', 'a signed-out visitor cannot call it');
  PERFORM pg_temp.as_user('a_member');
  PERFORM pg_temp.is(pg_temp.attempt(q), '42501', 'nor a signed-in person');
  PERFORM pg_temp.as_user('platform_admin');
  PERFORM pg_temp.is(pg_temp.attempt(q), '42501', 'nor a platform admin');
  PERFORM pg_temp.as_service();
  PERFORM pg_temp.is(pg_temp.attempt(q), 'rows:1', 'the service role can');
  PERFORM pg_temp.as_owner();
END $$;

-- ---------- 3. A request is kept, and no firm hears of it ----------
-- Break caught: a request that becomes a firm's lead (it belongs to the platform) or is kept in another shape.
DO $$
DECLARE leads_before bigint; a text; r public.peo_requests;
BEGIN
  SELECT count(*) INTO leads_before FROM public.leads;
  a := pg_temp.ask('  Dana Reyes ', ' Dana@Peo.Example ', ' Example PEO ', ' Channel manager ', ' We take groups of 10 to 75. ');
  PERFORM pg_temp.is(a, 'taken', 'a request is taken');
  SELECT * INTO r FROM public.peo_requests;
  PERFORM pg_temp.is(r.name, 'Dana Reyes', 'the name is trimmed');
  PERFORM pg_temp.is(r.email, 'dana@peo.example', 'the email is trimmed and lower-cased');
  PERFORM pg_temp.is(r.peo_name, 'Example PEO', 'the PEO is trimmed');
  PERFORM pg_temp.is(r.role, 'Channel manager', 'the role is kept');
  PERFORM pg_temp.is(r.message, 'We take groups of 10 to 75.', 'the message is kept');
  PERFORM pg_temp.is((SELECT count(*) FROM public.leads), leads_before, 'no firm gets a lead');
  PERFORM pg_temp.is((SELECT count(*) FROM public.outbox_events WHERE kind = 'lead_from_link'), 0::bigint, 'no firm is told');
END $$;

-- ---------- 4. The same person asking again is the same ask ----------
-- Break caught: a second row for a repeat, in any letter case.
DO $$
BEGIN
  PERFORM pg_temp.is(pg_temp.ask('Dana Again', 'DANA@peo.example', 'Another PEO'), 'taken', 'a repeat is told it is taken');
  PERFORM pg_temp.is((SELECT count(*) FROM public.peo_requests), 1::bigint, 'no second row is made');
  PERFORM pg_temp.is(pg_temp.ask('Lee Ortiz', 'lee@peo.example', 'Example PEO'), 'taken', 'a colleague at the same PEO is a separate request');
  PERFORM pg_temp.is((SELECT count(*) FROM public.peo_requests), 2::bigint, 'and is kept');
END $$;

-- ---------- 5. Refusals in words ----------
-- Break caught: a blank or oversized field kept, or a refusal the visitor cannot read.
DO $$
DECLARE before bigint := (SELECT count(*) FROM public.peo_requests);
BEGIN
  PERFORM pg_temp.as_service();
  PERFORM pg_temp.is(pg_temp.refusal($q$SELECT public.request_peo_listing('  ', 'a@b.example', 'P')$q$), '22023: Enter your name.', 'a name is needed');
  PERFORM pg_temp.is(pg_temp.refusal($q$SELECT public.request_peo_listing('A', 'not an email', 'P')$q$), '22023: Enter a work email address so we can reach you.', 'an email must look like one');
  PERFORM pg_temp.is(pg_temp.refusal($q$SELECT public.request_peo_listing('A', NULL, 'P')$q$), '22023: Enter a work email address so we can reach you.', 'an email is needed');
  PERFORM pg_temp.is(pg_temp.refusal($q$SELECT public.request_peo_listing('A', 'a@b.example', ' ')$q$), '22023: Enter the name of your PEO.', 'a PEO is needed');
  PERFORM pg_temp.is(pg_temp.refusal(format($q$SELECT public.request_peo_listing('A', 'a@b.example', 'P', NULL, %L)$q$, repeat('x', 1001))), '22023: A message is at most 1,000 characters.', 'a long message is refused');
  PERFORM pg_temp.is(pg_temp.refusal(format($q$SELECT public.request_peo_listing(%L, 'a@b.example', 'P')$q$, repeat('x', 121))), '22023: A name is at most 120 characters.', 'a long name is refused');
  PERFORM pg_temp.is(pg_temp.refusal(format($q$SELECT public.request_peo_listing('A', 'a@b.example', %L)$q$, repeat('x', 121))), '22023: A PEO''s name is at most 120 characters.', 'a long PEO name is refused');
  PERFORM pg_temp.is(pg_temp.refusal(format($q$SELECT public.request_peo_listing('A', 'a@b.example', 'P', %L)$q$, repeat('x', 121))), '22023: A role is at most 120 characters.', 'a long role is refused');
  PERFORM pg_temp.as_owner();
  PERFORM pg_temp.is((SELECT count(*) FROM public.peo_requests), before, 'nothing refused was kept');
END $$;

-- ---------- 6. Source codes are tidied, never refused ----------
-- Break caught: a mistyped tracking tag that costs a PEO their request, or an unchecked code stored.
DO $$
DECLARE r public.peo_requests;
BEGIN
  PERFORM pg_temp.is(pg_temp.ask('Kim', 'kim@peo.example', 'Example PEO', NULL, NULL, 'partner-1', 'newsletter', 'email', 'dec.launch'), 'taken', 'a tagged request is taken');
  SELECT * INTO r FROM public.peo_requests WHERE email = 'kim@peo.example';
  PERFORM pg_temp.is(r.referral_code, 'partner-1', 'a good referral code is kept');
  PERFORM pg_temp.is(r.utm_source, 'newsletter', 'and the source');
  PERFORM pg_temp.is(r.utm_medium, 'email', 'and the medium');
  PERFORM pg_temp.is(r.utm_campaign, 'dec.launch', 'and the campaign');
  PERFORM pg_temp.is(pg_temp.ask('Sam', 'sam@peo.example', 'Example PEO', NULL, NULL, 'Bad Code!', '<script>', repeat('a', 65), ''), 'taken', 'a badly tagged request is still taken');
  SELECT * INTO r FROM public.peo_requests WHERE email = 'sam@peo.example';
  PERFORM pg_temp.is(r.referral_code, NULL::text, 'a bad referral code is dropped');
  PERFORM pg_temp.is(r.utm_source, NULL::text, 'a bad source is dropped');
  PERFORM pg_temp.is(r.utm_medium, NULL::text, 'a too long medium is dropped');
  PERFORM pg_temp.is(r.utm_campaign, NULL::text, 'an empty campaign is dropped');
END $$;

-- ---------- 7. Only a platform admin reads ----------
-- Break caught: a member of a firm, or a visitor, reading what PEOs wrote.
DO $$
DECLARE q text := 'SELECT public.peo_requests_list()'; l jsonb;
BEGIN
  PERFORM pg_temp.as_anon();
  PERFORM pg_temp.is(pg_temp.attempt(q), '42501', 'a visitor cannot read the list');
  PERFORM pg_temp.as_service();
  PERFORM pg_temp.is(pg_temp.attempt(q), '42501', 'the service role cannot read the list as an admin');
  PERFORM pg_temp.as_user('a_member');
  PERFORM pg_temp.is(pg_temp.refusal(q), '42501: Admin access required', 'a signed-in person without the role cannot');
  PERFORM pg_temp.as_user('platform_admin');
  l := public.peo_requests_list();
  PERFORM pg_temp.is(jsonb_array_length(l), 4, 'an admin reads every request');
  PERFORM pg_temp.is(l -> 0 ->> 'email', 'sam@peo.example', 'newest first');
  PERFORM pg_temp.is(l -> 3 ->> 'email', 'dana@peo.example', 'oldest last');
  PERFORM pg_temp.is(l -> 3 ->> 'role', 'Channel manager', 'with its fields');
  PERFORM pg_temp.is(jsonb_array_length(public.peo_requests_list(2)), 2, 'a limit is kept');
  PERFORM pg_temp.is(jsonb_array_length(public.peo_requests_list(0)), 1, 'a limit below one is one');
  PERFORM pg_temp.is(jsonb_array_length(public.peo_requests_list(NULL)), 4, 'no limit is the default');
  PERFORM pg_temp.as_owner();
END $$;

-- ---------- 8. The door's hour ----------
-- Break caught: no ceiling, so a script could fill the table; or a ceiling that counts old rows.
DO $$
DECLARE n int;
BEGIN
  INSERT INTO public.peo_requests (name, email, peo_name)
  SELECT 'Bulk ' || g, 'bulk' || g || '@peo.example', 'Example PEO' FROM generate_series(1, 56) g;
  PERFORM pg_temp.is((SELECT count(*) FROM public.peo_requests), 60::bigint, 'sixty in the hour');
  PERFORM pg_temp.is(pg_temp.ask('Over', 'over@peo.example', 'Example PEO'), 'busy', 'the sixty-first is told to try later');
  PERFORM pg_temp.is((SELECT count(*) FROM public.peo_requests), 60::bigint, 'and is not kept');
  PERFORM pg_temp.is(pg_temp.ask('Dana', 'dana@peo.example', 'Example PEO'), 'taken', 'a repeat is still taken, not busy');
  UPDATE public.peo_requests SET created_at = now() - interval '2 hours' WHERE email LIKE 'bulk%';
  PERFORM pg_temp.is(pg_temp.ask('Over', 'over@peo.example', 'Example PEO'), 'taken', 'after the hour the door takes it');
END $$;

SELECT 'peo_requests: all passed';
