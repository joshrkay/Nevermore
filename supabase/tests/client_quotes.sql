-- Run against a scratch Postgres as the superuser `postgres`, never one you care about:
--   PGHOST=localhost PGUSER=postgres PGPASSWORD=postgres supabase/tests/run.sh client_quotes
-- What an employer sees of their quotes, what a broker shares, and the quote the employer says they want (joshrkay/Nevermore#85; N-3.3 to N-3.5;
-- docs/BROKER_CRM_BUILD.md D-2620 on; 20261226090000_client_quotes.sql). Every migration is loaded, in filename order (D-105).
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
\i supabase/migrations/20261210100000_firm_signup_source.sql
\i supabase/migrations/20261210110000_peo_request_alert.sql
\i supabase/migrations/20261210120000_comparison_basis.sql
\i supabase/migrations/20261211090000_convert_matches_without_a_state.sql
\i supabase/migrations/20261212090000_peo_appetite_rules.sql
\i supabase/migrations/20261212100000_account_industry_code.sql
\i supabase/migrations/20261223090000_broker_documents.sql
\i supabase/migrations/20261223100000_quote_funnel_and_question_fields.sql
\i supabase/migrations/20261224090000_client_comparison.sql
\i supabase/migrations/20261224100000_firm_market_contracts.sql
\i supabase/migrations/20261224110000_closing_plan_logos_and_contracts.sql
\i supabase/migrations/20261224120000_brought_quotes.sql
\i supabase/migrations/20261225090000_packet_firm.sql
\i supabase/migrations/20261225100000_bundle_link_answers.sql
\i supabase/migrations/20261226090000_client_quotes.sql
\i supabase/migrations/20261226100000_peo_portal.sql
\i supabase/migrations/20261226110000_closing_plan_brought_quotes.sql
\i supabase/migrations/20261227090000_quote_fee_includes.sql
\i supabase/migrations/20261227100000_client_payroll_taxes.sql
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

-- Signs in as a person, at a firm's address when one is named (D-40).
CREATE FUNCTION pg_temp.as_user(n text, addr text DEFAULT NULL) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  RESET ROLE;
  PERFORM set_config('request.jwt.claims',
    jsonb_build_object('sub', pg_temp.id(n), 'role', 'authenticated', 'is_anonymous', false, 'email', n || '@example.test')::text, false);
  PERFORM set_config('request.headers', CASE WHEN addr IS NULL THEN '' ELSE jsonb_build_object('x-firm-address', addr)::text END, false);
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

-- The SQLSTATE and message a statement raised, or 'ok' when it did not. Nothing is rolled back.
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

-- The employer's say over a PEO (M-1.1, slice 6.6a's peo_authorizations), recorded as the superuser: an appended row, authorized or withdrawn.
CREATE FUNCTION pg_temp.authorize(intake text, peo text, yes boolean) RETURNS void LANGUAGE plpgsql AS $$
DECLARE pid bigint;
BEGIN
  SELECT p.id INTO pid FROM public.peos p WHERE lower(p.name) = lower(peo);
  IF pid IS NULL THEN INSERT INTO public.peos (name) VALUES (peo) RETURNING id INTO pid; END IF;
  INSERT INTO public.peo_authorizations (session_id, peo_id, peo_name, authorized, wording_version, wording_text, signed_by)
  SELECT s.id, pid, peo, yes, 'draft-1', 'I authorize this PEO to receive my packet.', s.user_id FROM public.chamber_sessions s WHERE s.id = pg_temp.id(intake);
END $$;

-- A connected mailbox, placed as the superuser (the mailbox function stores it; the token is opaque here).
CREATE FUNCTION pg_temp.mailbox(p_user text, p_address text) RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.broker_mailboxes (user_id, provider, address, scope, token_ciphertext, token_iv)
  VALUES (pg_temp.id(p_user), 'google', p_address, 'https://www.googleapis.com/auth/gmail.send', 'sealed', 'iv')
$$;

CREATE FUNCTION pg_temp.fmove(intake text, to_status text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE from_status text;
BEGIN
  SELECT w.status INTO from_status FROM public.submission_workflow w WHERE w.session_id = pg_temp.id(intake);
  UPDATE public.submission_workflow SET status = to_status WHERE session_id = pg_temp.id(intake);
  INSERT INTO public.submission_status_history (session_id, from_status, to_status) VALUES (pg_temp.id(intake), from_status, to_status);
END $$;

-- An intake of a firm at Ready for market, on an opportunity of an account of its firm (CRM-Q1.1).
CREATE FUNCTION pg_temp.intake(n text, firm text, company text) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE uid uuid := pg_temp.new_user('p_' || n); sid uuid;
BEGIN
  INSERT INTO public.chamber_sessions (user_id, chamber_data) VALUES (uid, jsonb_build_object('company_name', company)) RETURNING id INTO sid;
  UPDATE public.chamber_sessions SET firm_id = pg_temp.id(firm) WHERE id = sid;
  WITH a AS (INSERT INTO public.accounts (source, firm_id, name) VALUES ('added_by_hand', pg_temp.id(firm), company) RETURNING id, firm_id)
  INSERT INTO public.opportunities (firm_id, account_id, name, intake_id) SELECT a.firm_id, a.id, company || ' – PEO search', sid FROM a;
  INSERT INTO fx VALUES (n, sid);
  PERFORM pg_temp.fmove(n, 'submitted');
  PERFORM pg_temp.fmove(n, 'under_review');
  PERFORM pg_temp.fmove(n, 'ready_for_market');
  RETURN sid;
END $$;

-- A certification of an intake, as the superuser with its triggers off: version v, the File ID; any earlier one superseded.
CREATE FUNCTION pg_temp.certify(n text, v integer, p_file_id text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('session_replication_role', 'replica', true);
  UPDATE public.chamber_certifications SET superseded_at = now(), superseded_reason = 'recertified' WHERE session_id = pg_temp.id(n) AND superseded_at IS NULL;
  INSERT INTO public.chamber_certifications (session_id, user_id, signer_name, signer_title, consent_version, consent_text, signed_at, data_sha256, file_id, version, chamber_data)
  SELECT s.id, s.user_id, 'Lucia Reyes', 'Owner', 'v1', 'I certify.', now(), 'h' || v, p_file_id, v, s.chamber_data
  FROM public.chamber_sessions s WHERE s.id = pg_temp.id(n);
  PERFORM set_config('session_replication_role', 'origin', true);
END $$;

-- The prospect changed an answer after certifying: the certification no longer covers the answers (record_certification's 'data_changed').
CREATE FUNCTION pg_temp.answer_changed(n text) RETURNS void LANGUAGE sql AS $$
  UPDATE public.chamber_certifications SET superseded_at = now(), superseded_reason = 'data_changed' WHERE session_id = pg_temp.id(n) AND superseded_at IS NULL
$$;

-- A whole send as Acme's agent: send_to_peo, the bundle link issued for the version sent, joined to the message. Answers {message_id, quote_request_id,
-- link_id}.
CREATE FUNCTION pg_temp.sent(intake text, peo text) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE r jsonb; l jsonb;
BEGIN
  PERFORM pg_temp.as_user('acme_agent', 'acme-brokers');
  r := public.send_to_peo(pg_temp.id(intake), peo, ARRAY['dana@' || lower(peo) || '.example'], 'Reyes Bakery: EAA-2026-0042', 'Dana, here is Reyes Bakery.');
  l := public.issue_bundle_link((r ->> 'quote_request_id')::bigint,
         (SELECT sent_version FROM public.quote_requests WHERE id = (r ->> 'quote_request_id')::bigint), gen_random_uuid(),
         '[{"name": "packet.pdf", "what": "The packet"}]'::jsonb, '[]'::jsonb);
  PERFORM public.attach_peo_link((r ->> 'message_id')::bigint, (l ->> 'id')::bigint, l ->> 'token');
  PERFORM pg_temp.as_owner();
  RETURN r || jsonb_build_object('link_id', l -> 'id');
END $$;

-- ---------- set up: two firms; Acme's agent with a mailbox; Reyes Bakery certified and sent to Insperity, TriNet and Justworks ----------
DO $$
DECLARE acme uuid; zenith uuid;
BEGIN
  INSERT INTO public.firms (name, address, approved_at) VALUES ('Acme Brokers', 'acme-brokers', now()) RETURNING id INTO acme;
  INSERT INTO public.firms (name, address, approved_at) VALUES ('Zenith Benefits', 'zenith-benefits', now()) RETURNING id INTO zenith;
  INSERT INTO fx VALUES ('acme', acme), ('zenith', zenith);
  PERFORM pg_temp.new_user('acme_agent'); PERFORM pg_temp.new_user('zenith_agent');
  INSERT INTO public.firm_memberships (firm_id, user_id, role) VALUES
    (acme, pg_temp.id('acme_agent'), 'agent'), (zenith, pg_temp.id('zenith_agent'), 'agent');
  PERFORM pg_temp.mailbox('acme_agent', 'sam@acme.example');
  PERFORM pg_temp.intake('reyes', 'acme', 'Reyes Bakery');
  PERFORM pg_temp.certify('reyes', 1, 'EAA-2026-0042');
  PERFORM pg_temp.authorize('reyes', 'Insperity', true);
  PERFORM pg_temp.authorize('reyes', 'TriNet', true);
  PERFORM pg_temp.authorize('reyes', 'Justworks', true);
  PERFORM pg_temp.sent('reyes', 'Insperity');
  PERFORM pg_temp.sent('reyes', 'TriNet');
  PERFORM pg_temp.sent('reyes', 'Justworks');
END $$;

CREATE FUNCTION pg_temp.qr(peo text) RETURNS bigint LANGUAGE sql AS $$
  SELECT id FROM public.quote_requests WHERE session_id = pg_temp.id('reyes') AND peo_name = peo $$;

CREATE FUNCTION pg_temp.opp(intake text) RETURNS uuid LANGUAGE sql AS $$ SELECT o.id FROM public.opportunities o WHERE o.intake_id = pg_temp.id(intake) $$;
UPDATE public.accounts SET owner_id = pg_temp.id('acme_agent') WHERE firm_id = pg_temp.id('acme');
CREATE FUNCTION pg_temp.quote(peo text, fee numeric, expires date) RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE made bigint;
BEGIN
  PERFORM pg_temp.as_user('acme_agent', 'acme-brokers');
  made := (public.record_quote(p_quote_request_id => pg_temp.qr(peo), p_kind => 'firm_offer', p_received_on => current_date, p_expires_on => expires,
    p_admin_fee => fee, p_admin_fee_basis => 'per_employee_per_month', p_note => 'Secret note',
    p_medical => '[{"plan": "Gold", "tier": "family", "monthly": 530}]', p_fee_includes => ARRAY['payroll_taxes', 'medical'], p_medical_rates_are => 'employee_share') ->> 'id')::bigint;
  PERFORM pg_temp.as_owner();
  RETURN made;
END $$;
-- As a person, a statement's refusal; as the employer, their read.
CREATE FUNCTION pg_temp.tries(n text, addr text, stmt text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE r text;
BEGIN
  PERFORM pg_temp.as_user(n, addr);
  r := pg_temp.refusal(stmt);
  PERFORM pg_temp.as_owner();
  RETURN r;
END $$;
CREATE FUNCTION pg_temp.seen(n text DEFAULT 'p_reyes') RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE r jsonb;
BEGIN
  PERFORM pg_temp.as_user(n);
  r := public.my_quotes(pg_temp.id('reyes'));
  PERFORM pg_temp.as_owner();
  RETURN r;
END $$;
CREATE FUNCTION pg_temp.share(ids bigint[]) RETURNS text LANGUAGE sql AS $$
  SELECT pg_temp.tries('acme_agent', 'acme-brokers', format('SELECT public.share_quotes_with_client(%L, %L, %L)', pg_temp.id('acme'), pg_temp.opp('reyes'), ids)) $$;
CREATE FUNCTION pg_temp.choose(q bigint, n text DEFAULT 'p_reyes') RETURNS text LANGUAGE sql AS $$
  SELECT pg_temp.tries(n, NULL, format('SELECT public.choose_quote(%L, %L, %L, %L)', pg_temp.id('reyes'), q, public.quote_choice_version(), 'I want this quote.')) $$;
CREATE FUNCTION pg_temp.emails(k text) RETURNS bigint LANGUAGE sql AS $$ SELECT count(*) FROM public.outbox_events WHERE kind = k $$;
CREATE TEMP TABLE q (peo text PRIMARY KEY, id bigint);

-- ---------- 1. Off, as shipped: nothing is seen, shared, chosen or sent ----------
-- Catches: the client's side going live before counsel's wording is on file.
DO $$
DECLARE tri bigint := pg_temp.quote('TriNet', 40, current_date + 30);
BEGIN
  INSERT INTO q VALUES ('TriNet', tri);
  PERFORM pg_temp.is(pg_temp.seen(), NULL::jsonb, 'the employer''s read while off');
  PERFORM pg_temp.is(left(pg_temp.share(ARRAY[tri]), 5), '55000', 'sharing while off');
  PERFORM pg_temp.is(left(pg_temp.choose(tri), 5), '55000', 'choosing while off');
  PERFORM pg_temp.is(pg_temp.emails('client_packet_sent') + pg_temp.emails('client_quotes_ready'), 0::bigint, 'no email is queued by the three sends above');
END $$;

-- What counsel's yes changes.
CREATE OR REPLACE FUNCTION public.client_quotes_on(p_firm_id uuid) RETURNS boolean LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$ SELECT p_firm_id IS NOT NULL $$;

-- ---------- 2. Where each PEO stands, and nothing more ----------
-- Catches: the employer reading a figure, a note or a question their broker hasn't shared.
DO $$
DECLARE r jsonb;
BEGIN
  PERFORM pg_temp.authorize('reyes', 'Rippling', true);
  UPDATE public.quote_requests SET status = 'question_open' WHERE id = pg_temp.qr('Insperity');
  UPDATE public.quote_requests SET status = 'declined' WHERE id = pg_temp.qr('Justworks');
  r := pg_temp.seen();
  PERFORM pg_temp.is(r -> 'peos', '[{"name": "Insperity", "state": "waiting"}, {"name": "Justworks", "state": "declined"}, {"name": "Rippling", "state": "not_sent"}, {"name": "TriNet", "state": "quoted"}]'::jsonb, 'each PEO, alphabetical');
  PERFORM pg_temp.is(r -> 'comparison', 'null'::jsonb, 'no figures before the broker shares');
  PERFORM pg_temp.is(r ->> 'outcome', 'open', 'the search is open');
  PERFORM pg_temp.is(pg_temp.seen('acme_agent'), NULL::jsonb, 'the broker is not the employer');
  PERFORM pg_temp.is(pg_temp.seen('zenith_agent'), NULL::jsonb, 'nor is another firm');
END $$;

-- ---------- 3. The broker shares: those quotes and the client notes, as they were ----------
-- Catches: an internal note, a quote's own note or a quote not picked reaching the employer; a later quote showing before the broker has shared it.
DO $$
DECLARE r jsonb; just bigint; tri bigint := (SELECT id FROM q WHERE peo = 'TriNet'); newer bigint;
BEGIN
  just := pg_temp.quote('Justworks', 55, current_date + 3);
  INSERT INTO q VALUES ('Justworks', just);
  UPDATE public.quote_requests SET status = 'quoted' WHERE id = pg_temp.qr('Justworks');
  PERFORM pg_temp.as_user('acme_agent', 'acme-brokers');
  PERFORM public.add_comparison_note(pg_temp.id('acme'), pg_temp.opp('reyes'), pg_temp.qr('TriNet'), NULL, 'client', 'Includes safety visits');
  PERFORM public.add_comparison_note(pg_temp.id('acme'), pg_temp.opp('reyes'), pg_temp.qr('TriNet'), NULL, 'internal', 'Pays us more');
  PERFORM public.add_comparison_note(pg_temp.id('acme'), pg_temp.opp('reyes'), pg_temp.qr('Justworks'), NULL, 'client', 'About Justworks');
  PERFORM pg_temp.as_owner();
  PERFORM pg_temp.is(pg_temp.share(ARRAY[tri]), 'ok', 'shared');
  r := pg_temp.seen();
  PERFORM pg_temp.is(jsonb_array_length(r -> 'comparison' -> 'columns'), 1, 'only the quote picked');
  PERFORM pg_temp.is((r #>> '{comparison,columns,0,quote,admin_fee}')::numeric, 40::numeric, 'with its figures');
  -- Catches: the employer's or the broker's total counting costs the other's leaves out, because one read drops what the fee includes (ADR 0038).
  PERFORM pg_temp.is(r #> '{comparison,columns,0,quote,fee_includes}', '["payroll_taxes", "medical"]'::jsonb, 'what its fee includes');
  PERFORM pg_temp.is(r #>> '{comparison,columns,0,quote,medical_rates_are}', 'employee_share', 'and what its medical rates are');
  PERFORM pg_temp.as_user('acme_agent', 'acme-brokers');
  PERFORM pg_temp.is((SELECT (c #> '{quote,fee_includes}')::text || (c #>> '{quote,medical_rates_are}') FROM jsonb_array_elements(public.opportunity_quote_comparison(pg_temp.id('acme'), pg_temp.opp('reyes')) -> 'columns') c
    WHERE c ->> 'peo_name' = 'TriNet'), '["payroll_taxes", "medical"]employee_share', 'the broker reads the same');
  PERFORM pg_temp.is(left(pg_temp.refusal(format('SELECT public.record_quote(p_quote_request_id => %s, p_kind => %L, p_fee_includes => %L)', pg_temp.qr('TriNet'), 'estimate', '{medical}')), 6), '22023:', 'nothing is included in no fee');
  PERFORM pg_temp.is(left(pg_temp.refusal(format('SELECT public.record_quote(p_quote_request_id => %s, p_kind => %L, p_medical_rates_are => %L)', pg_temp.qr('TriNet'), 'estimate', 'full_premium')), 6), '22023:', 'nothing is said of no rates');
  PERFORM pg_temp.as_owner();
  PERFORM pg_temp.is((SELECT jsonb_agg(n ->> 'body') FROM jsonb_array_elements(r -> 'comparison' -> 'notes') n), '["Includes safety visits"]'::jsonb, 'its client note alone');
  PERFORM pg_temp.is(r::text LIKE '%Secret note%' OR r::text LIKE '%Pays us more%' OR r::text LIKE '%About Justworks%', false, 'nothing internal');
  PERFORM pg_temp.is(r #> '{comparison,basis}' <> 'null'::jsonb, true, 'and what the totals are worked out from');
  -- A revision is the broker's until shared.
  newer := pg_temp.quote('TriNet', 35, current_date + 30);
  PERFORM pg_temp.is((pg_temp.seen() #>> '{comparison,columns,0,quote,admin_fee}')::numeric, 40::numeric, 'a revision waits for the broker');
  PERFORM pg_temp.is(left(pg_temp.choose(tri), 5), '22023', 'and the quote it replaced can''t be chosen');
  PERFORM pg_temp.is(left(pg_temp.share(ARRAY[tri]), 5), '22023', 'nor shared again');
  UPDATE q SET id = newer WHERE peo = 'TriNet';
  PERFORM pg_temp.is(pg_temp.share(ARRAY[newer, just]), 'ok', 'shared again, both');
  PERFORM pg_temp.is(jsonb_array_length(pg_temp.seen() #> '{comparison,columns}'), 2, 'both are seen');
  -- Catches: the employer's totals leaving out the payroll taxes their broker's count, because the quote whose fee holds them wasn't shared (D-2663).
  PERFORM pg_temp.as_user('acme_agent', 'acme-brokers');
  PERFORM public.record_quote(p_quote_request_id => pg_temp.qr('TriNet'), p_kind => 'estimate', p_admin_fee => 35, p_admin_fee_basis => 'per_employee_per_month');
  PERFORM pg_temp.as_owner();
  PERFORM pg_temp.is(pg_temp.seen() #> '{comparison,payroll_taxes}', 'true'::jsonb, 'Justworks'' fee still holds them');
  PERFORM pg_temp.as_user('acme_agent', 'acme-brokers');
  PERFORM public.record_quote(p_quote_request_id => pg_temp.qr('Justworks'), p_kind => 'estimate', p_admin_fee => 55, p_admin_fee_basis => 'per_employee_per_month');
  PERFORM pg_temp.as_owner();
  PERFORM pg_temp.is(pg_temp.seen() #> '{comparison,payroll_taxes}', 'false'::jsonb, 'no quote as it stands holds them');
  PERFORM pg_temp.as_user('acme_agent', 'acme-brokers');
  PERFORM public.save_brought_quote(p_firm_id => pg_temp.id('acme'), p_opportunity_id => pg_temp.opp('reyes'), p_peo_name => 'Brought PEO', p_kind => 'estimate',
    p_admin_fee => 20, p_admin_fee_basis => 'percent_of_payroll', p_fee_includes => ARRAY['payroll_taxes']);
  PERFORM pg_temp.as_owner();
  PERFORM pg_temp.is(pg_temp.seen() #> '{comparison,payroll_taxes}', 'true'::jsonb, 'one the broker already had counts, though it can''t be shared');
  PERFORM pg_temp.is(pg_temp.seen()::text LIKE '%Brought PEO%', false, 'and is never named');
  DELETE FROM public.brought_quotes WHERE peo_name = 'Brought PEO';
  DELETE FROM public.quotes WHERE id > GREATEST(newer, just);
  PERFORM pg_temp.is((SELECT count(*) FROM public.client_quote_shares WHERE withdrawn_at IS NULL), 1::bigint, 'one share is in force');
END $$;

-- ---------- 4. Who may share, and what ----------
DO $$
DECLARE tri bigint := (SELECT id FROM q WHERE peo = 'TriNet');
BEGIN
  PERFORM pg_temp.is(left(pg_temp.tries('zenith_agent', 'zenith-benefits', format('SELECT public.share_quotes_with_client(%L, %L, %L)', pg_temp.id('zenith'), pg_temp.opp('reyes'), ARRAY[tri])), 5), 'PT404', 'another firm shares nothing');
  PERFORM pg_temp.is(left(pg_temp.tries('zenith_agent', 'zenith-benefits', format('SELECT public.client_quotes_state(%L, %L)', pg_temp.id('zenith'), pg_temp.opp('reyes'))), 5), 'PT404', 'and reads nothing');
  PERFORM pg_temp.is(pg_temp.share(ARRAY[tri, 999999]) LIKE '22023%', true, 'a quote that is not on this opportunity');
  PERFORM pg_temp.is(left(pg_temp.tries('p_reyes', NULL, 'SELECT * FROM public.client_quote_shares'), 5), '42501', 'the table is closed');
  PERFORM pg_temp.is(left(pg_temp.tries('p_reyes', NULL, 'SELECT * FROM public.client_quote_choices'), 5), '42501', 'and so is the other');
END $$;

-- ---------- 5. The employer chooses, changes their mind, and the broker is told ----------
-- Catches: a choice made by the broker, on a quote not shared, on an expired one, or that says nothing to the broker.
DO $$
DECLARE tri bigint := (SELECT id FROM q WHERE peo = 'TriNet'); just bigint := (SELECT id FROM q WHERE peo = 'Justworks'); s jsonb;
BEGIN
  PERFORM pg_temp.is(left(pg_temp.choose(tri, 'acme_agent'), 5), '42501', 'the broker can''t choose for them');
  PERFORM pg_temp.is(left(pg_temp.tries('p_reyes', NULL, format('SELECT public.choose_quote(%L, %L, %L, %L)', pg_temp.id('reyes'), tri, 'old', 'x')), 5), 'EA005', 'under old wording');
  PERFORM pg_temp.is(pg_temp.choose(tri), 'ok', 'chosen');
  PERFORM pg_temp.is(pg_temp.choose(tri), 'ok', 'said twice');
  PERFORM pg_temp.is((SELECT count(*) FROM public.client_quote_choices), 1::bigint, 'is recorded once');
  PERFORM pg_temp.is((SELECT needs_action AND needs_action_note LIKE 'The employer wants TriNet''s quote.%' FROM public.submission_workflow WHERE session_id = pg_temp.id('reyes')), true, 'the broker is told');
  PERFORM pg_temp.is((SELECT status FROM public.submission_workflow WHERE session_id = pg_temp.id('reyes')) <> 'won', true, 'and nothing is won by it');
  PERFORM pg_temp.as_user('acme_agent', 'acme-brokers');
  s := public.client_quotes_state(pg_temp.id('acme'), pg_temp.opp('reyes'));
  PERFORM pg_temp.as_owner();
  PERFORM pg_temp.is(s #>> '{choice,peo_name}', 'TriNet', 'the broker''s screen names it');
  PERFORM pg_temp.is(pg_temp.choose(NULL), 'ok', 'taken back');
  PERFORM pg_temp.is(pg_temp.seen() -> 'choice', 'null'::jsonb, 'no choice stands');
  PERFORM pg_temp.is(pg_temp.refusal('UPDATE public.client_quote_choices SET peo_name = peo_name') = 'ok', false, 'the record is never changed');
  PERFORM set_config('session_replication_role', 'replica', true);
  UPDATE public.quotes SET expires_on = current_date - 1 WHERE id = just;
  PERFORM set_config('session_replication_role', 'origin', true);
  PERFORM pg_temp.is(pg_temp.choose(just) LIKE '22023%expired%', true, 'an expired quote');
  PERFORM set_config('session_replication_role', 'replica', true);
  UPDATE public.quotes SET expires_on = current_date + 3 WHERE id = just;
  PERFORM set_config('session_replication_role', 'origin', true);
END $$;

-- ---------- 6. The two emails ----------
-- Catches: an email per quote or per PEO, or one that carries a price.
DO $$
BEGIN
  PERFORM pg_temp.is(pg_temp.emails('client_quotes_ready'), 1::bigint, 'two shares in a day are one email');
  PERFORM pg_temp.as_service();
  PERFORM public.queue_client_quote_expiries(); PERFORM public.queue_client_quote_expiries();
  PERFORM pg_temp.as_owner();
  PERFORM pg_temp.is((SELECT count(*) FROM public.outbox_events WHERE kind = 'client_quotes_ready' AND payload ->> 'expires_on' = (current_date + 3)::text), 1::bigint, 'one warning before the first quote expires');
  PERFORM pg_temp.is((SELECT bool_and(payload ->> 'recipient_email' = 'p_reyes@example.test' AND payload::text NOT LIKE '%TriNet%') FROM public.outbox_events WHERE kind = 'client_quotes_ready'), true, 'to the employer, naming no PEO');
END $$;

-- Catches: the employer told their packet went when the send's link or the mailbox failed, told again for each PEO, or never told of a send recorded by hand.
DO $$
DECLARE c record; ripp bigint; tri bigint := (SELECT max(id) FROM public.quote_request_messages WHERE quote_request_id = pg_temp.qr('TriNet') AND direction = 'sent');
BEGIN
  ripp := (pg_temp.sent('reyes', 'Rippling') ->> 'message_id')::bigint;
  PERFORM pg_temp.is(pg_temp.emails('client_packet_sent'), 0::bigint, 'nothing while the message waits');
  PERFORM pg_temp.as_service();
  FOR c IN SELECT * FROM public.claim_peo_mail(50, 5) LOOP
    IF (c.message ->> 'id')::bigint = ripp THEN PERFORM public.fail_peo_mail(c.event_id, c.attempt, 'refused', 'No such address', NULL); END IF;
  END LOOP;
  PERFORM pg_temp.as_owner();
  PERFORM pg_temp.is((SELECT status FROM public.quote_request_messages WHERE id = ripp), 'failed', 'the mailbox refused it');
  PERFORM pg_temp.is(pg_temp.emails('client_packet_sent'), 0::bigint, 'nor when it failed');
  PERFORM pg_temp.as_service();
  FOR c IN SELECT e.id, e.attempts, (e.payload ->> 'message_id')::bigint AS message_id FROM public.outbox_events e WHERE e.kind = 'peo_message' AND e.status = 'claimed' LOOP
    PERFORM pg_temp.is(public.complete_peo_mail(c.id, c.attempts, 'gmail-' || c.message_id), true, 'sent');
  END LOOP;
  PERFORM pg_temp.as_owner();
  PERFORM pg_temp.is((SELECT status FROM public.quote_request_messages WHERE id = tri), 'sent', 'the others went');
  PERFORM pg_temp.is(pg_temp.emails('client_packet_sent'), 1::bigint, 'told once, when the first one had gone');
  DELETE FROM public.outbox_events WHERE kind = 'client_packet_sent';
  PERFORM pg_temp.is(pg_temp.tries('acme_agent', 'acme-brokers', format('SELECT public.advisor_record_quote_send(%L, %L)', pg_temp.id('reyes'), 'Rippling')), 'ok', 'sent by hand instead');
  PERFORM pg_temp.is(pg_temp.emails('client_packet_sent'), 1::bigint, 'and the employer is told of that');
END $$;

-- ---------- 7. Withdrawing a PEO, stopping, winning, ending the firm's access ----------
DO $$
DECLARE tri bigint := (SELECT id FROM q WHERE peo = 'TriNet'); r jsonb;
BEGIN
  PERFORM pg_temp.authorize('reyes', 'Justworks', false);
  r := pg_temp.seen();
  PERFORM pg_temp.is(jsonb_array_length(r #> '{comparison,columns}'), 1, 'a withdrawn PEO leaves the comparison');
  PERFORM pg_temp.is((SELECT p ->> 'state' FROM jsonb_array_elements(r -> 'peos') p WHERE p ->> 'name' = 'Justworks'), 'withdrawn', 'and reads withdrawn');
  PERFORM pg_temp.is(pg_temp.share('{}'), 'ok', 'the broker stops sharing');
  PERFORM pg_temp.is(pg_temp.seen() -> 'comparison', 'null'::jsonb, 'and the figures go');
  PERFORM pg_temp.is(left(pg_temp.choose(tri), 5), '22023', 'nothing to choose');
  PERFORM pg_temp.is(pg_temp.share(ARRAY[tri]), 'ok', 'shared once more');
  UPDATE public.submission_workflow SET status = 'won', won_quote_request_id = pg_temp.qr('TriNet') WHERE session_id = pg_temp.id('reyes');
  r := pg_temp.seen();
  PERFORM pg_temp.is(r ->> 'outcome' || ':' || (r ->> 'won_with'), 'won:TriNet', 'won, and with whom');
  PERFORM pg_temp.is(left(pg_temp.choose(tri), 5), '22023', 'a finished search takes no choice');
  PERFORM set_config('session_replication_role', 'replica', true);
  UPDATE public.chamber_sessions SET firm_id = pg_temp.id('zenith') WHERE id = pg_temp.id('reyes');
  PERFORM set_config('session_replication_role', 'origin', true);
  PERFORM pg_temp.is(pg_temp.seen() -> 'comparison', 'null'::jsonb, 'what another firm shared is not this one''s');
END $$;
