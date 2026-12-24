-- Run against a scratch Postgres as the superuser `postgres`, never one you care about:
--   PGHOST=localhost PGUSER=postgres PGPASSWORD=postgres supabase/tests/run.sh peo_portal
-- The PEO portal (joshrkay/Nevermore#87; docs/BROKER_CRM_BUILD.md D-2640 on; 20261226100000_peo_portal.sql): who may be let in, exactly what they read, and every way it ends.
-- Every migration is loaded, in filename order (D-105).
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
\i supabase/migrations/20261225090000_packet_firm.sql
\i supabase/migrations/20261225100000_bundle_link_answers.sql
\i supabase/migrations/20261226090000_client_quotes.sql
\i supabase/migrations/20261226100000_peo_portal.sql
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

-- As a person, a statement's refusal.
CREATE FUNCTION pg_temp.tries(n text, addr text, stmt text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE r text;
BEGIN
  PERFORM pg_temp.as_user(n, addr);
  r := pg_temp.refusal(stmt);
  PERFORM pg_temp.as_owner();
  RETURN r;
END $$;

CREATE FUNCTION pg_temp.invite(peo text, who text, n text DEFAULT 'acme_agent', firm text DEFAULT 'acme', addr text DEFAULT 'acme-brokers') RETURNS text LANGUAGE sql AS $$
  SELECT pg_temp.tries(n, addr, format('SELECT public.invite_peo_underwriter(%L, %s, %L, NULL)', pg_temp.id(firm), (SELECT p.id FROM public.peos p WHERE p.name = peo), who || '@example.test')) $$;
CREATE FUNCTION pg_temp.row_of(who text, firm text DEFAULT 'acme') RETURNS public.peo_underwriters LANGUAGE sql AS $$
  SELECT x.* FROM public.peo_underwriters x WHERE x.email = who || '@example.test' AND x.firm_id = pg_temp.id(firm) AND x.removed_at IS NULL $$;
CREATE FUNCTION pg_temp.remove(who text) RETURNS text LANGUAGE sql AS $$
  SELECT pg_temp.tries('acme_agent', 'acme-brokers', format('SELECT public.remove_peo_underwriter(%L, %s)', pg_temp.id('acme'), (pg_temp.row_of(who)).id)) $$;
CREATE FUNCTION pg_temp.join_as(who text) RETURNS text LANGUAGE sql AS $$
  SELECT pg_temp.tries(who, NULL, format('SELECT public.peo_portal_join(%L, %L)', public.peo_portal_terms_version(), 'I agree.')) $$;
CREATE FUNCTION pg_temp.home(who text) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE r jsonb;
BEGIN
  PERFORM pg_temp.as_user(who);
  r := public.peo_portal_home();
  PERFORM pg_temp.as_owner();
  RETURN r;
END $$;
-- What they can open, by company and PEO; and, asked of each quote request in the table by its id, that opening and downloading agree with the list.
CREATE FUNCTION pg_temp.reads(who text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE listed text; q record; opens boolean; hands boolean; opened text := '';
BEGIN
  SELECT COALESCE(string_agg((x ->> 'company_name') || '/' || (x ->> 'peo_name'), ', ' ORDER BY x ->> 'company_name', x ->> 'peo_name'), 'nothing') INTO listed
  FROM jsonb_array_elements(pg_temp.home(who) -> 'submissions') x;
  FOR q IN SELECT r.id, r.peo_name, s.chamber_data ->> 'company_name' AS company FROM public.quote_requests r JOIN public.chamber_sessions s ON s.id = r.session_id ORDER BY 3, 2 LOOP
    opens := pg_temp.tries(who, NULL, format('SELECT public.peo_portal_open(%s)', q.id)) = 'ok';
    PERFORM pg_temp.as_service();
    hands := public.peo_portal_file(pg_temp.id(who), q.id, 1) IS NOT NULL;
    PERFORM pg_temp.as_owner();
    PERFORM pg_temp.is(hands, opens, format('%s: a file of %s/%s is handed out only when it opens', who, q.company, q.peo_name));
    IF opens THEN opened := opened || ', ' || q.company || '/' || q.peo_name; END IF;
  END LOOP;
  PERFORM pg_temp.is(COALESCE(NULLIF(substr(opened, 3), ''), 'nothing'), listed, who || ' opens exactly what is listed');
  RETURN listed;
END $$;

-- ---------- set up: another intake of Acme's sent to Insperity, and three people at PEOs ----------
DO $$
BEGIN
  PERFORM pg_temp.new_user('dana'); PERFORM pg_temp.new_user('tom'); PERFORM pg_temp.new_user('stranger');
  PERFORM pg_temp.intake('north', 'acme', 'Northwind');
  PERFORM pg_temp.certify('north', 1, 'EAA-2026-0043');
  PERFORM pg_temp.authorize('north', 'Insperity', true);
  PERFORM pg_temp.sent('north', 'Insperity');
END $$;

-- ---------- 1. Off, as shipped ----------
-- Catches: a portal live before counsel's wording is on file; one switched off that goes on answering.
DO $$
BEGIN
  PERFORM pg_temp.is(left(pg_temp.invite('Insperity', 'dana'), 5), '55000', 'inviting while off');
  INSERT INTO public.peo_underwriters (firm_id, peo_id, email, user_id, joined_at, terms_version, terms_text)
  SELECT pg_temp.id('acme'), p.id, 'dana@example.test', pg_temp.id('dana'), now(), 'v', 'x' FROM public.peos p WHERE p.name = 'Insperity';
  PERFORM pg_temp.is(pg_temp.reads('dana'), 'nothing', 'someone already let in, while off');
  PERFORM pg_temp.is(pg_temp.remove('dana'), 'ok', 'removing works while off');
END $$;

-- What counsel's yes changes.
CREATE OR REPLACE FUNCTION public.peo_portal_on(p_firm_id uuid) RETURNS boolean LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$ SELECT p_firm_id IS NOT NULL $$;

-- ---------- 2. Letting someone in ----------
-- Catches: a stranger or another firm inviting; an account at two PEOs; reading before the terms are agreed; an invitation taken up by the wrong address or after its day.
DO $$
DECLARE first bigint;
BEGIN
  PERFORM pg_temp.is(left(pg_temp.invite('Insperity', 'dana', 'stranger'), 5), '42501', 'someone in no firm');
  PERFORM pg_temp.is(left(pg_temp.invite('Insperity', 'dana', 'zenith_agent'), 5), '42501', 'another firm''s member, for Acme');
  PERFORM pg_temp.is(left(pg_temp.invite('Insperity', 'acme_agent'), 5), '22023', 'a member of the firm is not a PEO''s underwriter');
  PERFORM pg_temp.is(pg_temp.invite('Insperity', 'dana'), 'ok', 'Acme invites Dana for Insperity');
  first := (pg_temp.row_of('dana')).id;
  PERFORM pg_temp.is(pg_temp.invite('Insperity', 'dana'), 'ok', 'and again, before Dana came');
  PERFORM pg_temp.is((SELECT x.removed_by FROM public.peo_underwriters x WHERE x.id = first), pg_temp.id('acme_agent'), 'the first invitation is ended, and kept');
  PERFORM pg_temp.is(left(pg_temp.invite('TriNet', 'dana'), 5), '22023', 'one account, one PEO');
  PERFORM pg_temp.is(pg_temp.reads('dana'), 'nothing', 'nothing before the terms');
  PERFORM pg_temp.is(pg_temp.home('dana') -> 'invitations', '[{"peo_name": "Insperity", "firm_name": "Acme Brokers"}]'::jsonb, 'the invitation waits');
  PERFORM pg_temp.is(pg_temp.home('tom') -> 'invitations', '[]'::jsonb, 'for nobody else');
  PERFORM pg_temp.is(left(pg_temp.join_as('tom'), 5), 'PT404', 'nobody else takes it up');
  PERFORM pg_temp.is(left(pg_temp.tries('dana', NULL, 'SELECT public.peo_portal_join(''old'', ''I agree.'')'), 5), 'EA005', 'terms out of date');
  UPDATE public.peo_underwriters SET expires_at = now() - interval '1 minute' WHERE id = (pg_temp.row_of('dana')).id;
  PERFORM pg_temp.is(left(pg_temp.join_as('dana'), 5), 'PT404', 'after its day');
  PERFORM pg_temp.is(pg_temp.invite('Insperity', 'dana'), 'ok', 'invited anew');
  UPDATE auth.users SET email_confirmed_at = NULL WHERE id = pg_temp.id('dana');
  PERFORM pg_temp.is(left(pg_temp.join_as('dana'), 5), '42501', 'an address never confirmed');
  UPDATE auth.users SET email_confirmed_at = now() WHERE id = pg_temp.id('dana');
  PERFORM pg_temp.is(pg_temp.join_as('dana'), 'ok', 'Dana agrees');
  PERFORM pg_temp.is((SELECT x.terms_version || ':' || x.terms_text FROM public.peo_underwriters x WHERE x.id = (pg_temp.row_of('dana')).id), public.peo_portal_terms_version() || ':I agree.', 'the words are on record');
  PERFORM pg_temp.is(left(pg_temp.invite('Insperity', 'dana'), 5), '22023', 'already in');
  PERFORM pg_temp.is(pg_temp.invite('TriNet', 'tom'), 'ok', 'Tom, for TriNet');
  PERFORM pg_temp.is(pg_temp.join_as('tom'), 'ok', 'Tom agrees');
END $$;

-- ---------- 3. What each reads: their own PEO's, of the firms that let them in ----------
-- Catches: one PEO reading what went to another; another firm's submissions to the same PEO; anything of the intake beyond the files sent.
DO $$
DECLARE r jsonb; q bigint := pg_temp.qr('Insperity'); before bigint;
BEGIN
  PERFORM pg_temp.is(pg_temp.reads('dana'), 'Northwind/Insperity, Reyes Bakery/Insperity', 'Insperity''s');
  PERFORM pg_temp.is(pg_temp.reads('tom'), 'Reyes Bakery/TriNet', 'TriNet''s');
  PERFORM pg_temp.is(pg_temp.reads('stranger'), 'nothing', 'nobody invited');
  PERFORM pg_temp.is(pg_temp.reads('p_reyes'), 'nothing', 'nor the employer');
  PERFORM pg_temp.is(pg_temp.reads('acme_agent'), 'nothing', 'nor the broker, who has the console');
  UPDATE public.peo_underwriters SET firm_id = pg_temp.id('zenith') WHERE id = (pg_temp.row_of('dana')).id;
  PERFORM pg_temp.is(pg_temp.reads('dana'), 'nothing', 'the same PEO''s underwriter, let in by another firm alone');
  UPDATE public.peo_underwriters SET firm_id = pg_temp.id('acme') WHERE id = (pg_temp.row_of('dana', 'zenith')).id;

  -- Each opening and each download is on the history, with who; a refused one is not.
  before := (SELECT max(e.id) FROM public.quote_request_events e);
  PERFORM pg_temp.as_user('dana');
  r := public.peo_portal_open(q);
  PERFORM pg_temp.as_service();
  PERFORM public.peo_portal_file(pg_temp.id('dana'), q, 1);
  PERFORM pg_temp.is(public.peo_portal_file(pg_temp.id('dana'), q, 2), NULL::jsonb, 'a file there is not');
  PERFORM pg_temp.is(public.peo_portal_file(pg_temp.id('tom'), q, 1), NULL::jsonb, 'another PEO''s underwriter');
  PERFORM pg_temp.as_owner();
  PERFORM pg_temp.is((SELECT string_agg(k, ',' ORDER BY k) FROM jsonb_object_keys(r) k), 'company_name,file_id,files,firm_name,open_items,peo_name,quote_request_id,version', 'the whole of what is shown');
  PERFORM pg_temp.is((SELECT string_agg(e.field || ':' || e.new_value || ':' || e.changed_by_email, ', ' ORDER BY e.id) FROM public.quote_request_events e WHERE e.id > before),
    'portal_open:Version 1:dana@example.test, portal_download:The packet (packet.pdf):dana@example.test', 'the history');
  PERFORM pg_temp.is(left(pg_temp.tries('dana', NULL, format('SELECT public.peo_portal_file(%L, %s, 1)', pg_temp.id('dana'), q)), 5), '42501', 'the storage path is the server function''s alone');
  PERFORM pg_temp.is(left(pg_temp.tries('dana', NULL, 'SELECT * FROM public.peo_underwriters'), 5), '42501', 'the table is closed');
  PERFORM pg_temp.as_user('dana');
  PERFORM pg_temp.is((SELECT count(*) FROM public.quote_requests) + (SELECT count(*) FROM public.quote_request_events) + (SELECT count(*) FROM public.chamber_sessions)
    + (SELECT count(*) FROM public.chamber_certifications) + (SELECT count(*) FROM public.documents) + (SELECT count(*) FROM storage.objects), 0::bigint, 'nothing by any other way');
  PERFORM pg_temp.as_owner();
END $$;

-- ---------- 4. Every way it ends, and what brings it back ----------
-- Catches: access that outlives the quote request, the employer's yes, the search, the invitation, or the firm.
CREATE FUNCTION pg_temp.ends(label text, change text, undo text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE change;
  PERFORM pg_temp.is(pg_temp.reads('dana'), 'Northwind/Insperity', label);
  EXECUTE undo;
  PERFORM pg_temp.is(pg_temp.reads('dana'), 'Northwind/Insperity, Reyes Bakery/Insperity', label || ', put back');
END $$;
DO $$
DECLARE q bigint := pg_temp.qr('Insperity'); t bigint := pg_temp.qr('TriNet'); sid uuid := pg_temp.id('reyes'); st text;
  pid bigint := (SELECT p.id FROM public.peos p WHERE p.name = 'Insperity');
BEGIN
  FOREACH st IN ARRAY ARRAY['closed', 'declined'] LOOP
    PERFORM pg_temp.ends('the quote request ' || st, format('UPDATE public.quote_requests SET status = %L WHERE id = %s', st, q), format('UPDATE public.quote_requests SET status = ''sent'' WHERE id = %s', q));
  END LOOP;
  FOREACH st IN ARRAY ARRAY['acknowledged', 'question_open', 'quoted'] LOOP
    UPDATE public.quote_requests SET status = st WHERE id = q;
    PERFORM pg_temp.is(pg_temp.reads('dana'), 'Northwind/Insperity, Reyes Bakery/Insperity', 'still open at ' || st);
  END LOOP;
  PERFORM pg_temp.ends('the employer withdrew the PEO', 'SELECT pg_temp.authorize(''reyes'', ''Insperity'', false)', 'SELECT pg_temp.authorize(''reyes'', ''Insperity'', true)');
  FOREACH st IN ARRAY ARRAY['lost', 'archived'] LOOP
    PERFORM pg_temp.ends('the search is ' || st, format('UPDATE public.submission_workflow SET status = %L WHERE session_id = %L', st, sid),
      format('UPDATE public.submission_workflow SET status = ''ready_for_market'' WHERE session_id = %L', sid));
  END LOOP;
  PERFORM pg_temp.ends('won with another PEO', format('UPDATE public.submission_workflow SET status = ''won'', won_quote_request_id = %s WHERE session_id = %L', t, sid),
    format('UPDATE public.submission_workflow SET won_quote_request_id = %s WHERE session_id = %L', q, sid));
  UPDATE public.submission_workflow SET status = 'ready_for_market', won_quote_request_id = NULL WHERE session_id = sid;
  PERFORM pg_temp.ends('the broker revoked the files', format('UPDATE public.bundle_links SET revoked_at = now(), revoked_reason = ''revoked_by_advisor'' WHERE quote_request_id = %s', q),
    format('UPDATE public.bundle_links SET revoked_at = NULL, revoked_reason = NULL WHERE quote_request_id = %s', q));
  -- A newer version the broker certified but has not sent changes nothing; the link in the email running out neither.
  PERFORM pg_temp.certify('reyes', 2, 'EAA-2026-0042');
  UPDATE public.bundle_links SET expires_at = now() - interval '1 day' WHERE quote_request_id = q;
  PERFORM pg_temp.is((SELECT x ->> 'version' FROM jsonb_array_elements(pg_temp.home('dana') -> 'submissions') x WHERE x ->> 'company_name' = 'Reyes Bakery'), '1', 'the version last sent');
  -- The firm.
  INSERT INTO public.intake_access_ends (firm_id, firm_name, session_id, ended_by) VALUES (pg_temp.id('acme'), 'Acme Brokers', sid, pg_temp.id('p_reyes'));
  PERFORM pg_temp.is(pg_temp.reads('dana'), 'Northwind/Insperity', 'the employer ended the firm''s access');
  -- The person.
  PERFORM pg_temp.is(left(pg_temp.tries('zenith_agent', 'zenith-benefits', format('SELECT public.remove_peo_underwriter(%L, %s)', pg_temp.id('zenith'), (pg_temp.row_of('dana')).id)), 5), 'PT404', 'another firm removes nobody');
  PERFORM pg_temp.is(pg_temp.remove('dana'), 'ok', 'Acme removes Dana');
  PERFORM pg_temp.is(pg_temp.reads('dana'), 'nothing', 'and at once Dana reads nothing');
  PERFORM pg_temp.is(pg_temp.reads('tom'), 'nothing', 'Tom''s only one was that employer''s');
  PERFORM pg_temp.as_user('acme_agent', 'acme-brokers');
  PERFORM pg_temp.is((SELECT count(*) || ':' || count(x ->> 'removed_at') FROM jsonb_array_elements(public.peo_underwriters_list(pg_temp.id('acme'), pid) -> 'people') x),
    '4:4', 'every invitation is still on the firm''s list');
  PERFORM pg_temp.as_owner();
END $$;

-- ---------- 5. A suspended firm ----------
DO $$
BEGIN
  PERFORM pg_temp.is(pg_temp.invite('Insperity', 'dana') || pg_temp.join_as('dana'), 'okok', 'Dana is back');
  PERFORM pg_temp.is(pg_temp.reads('dana'), 'Northwind/Insperity', 'reading');
  INSERT INTO public.firm_suspensions (firm_id, suspended_by, reason) VALUES (pg_temp.id('acme'), pg_temp.id('stranger'), 'test');
  PERFORM pg_temp.is(pg_temp.reads('dana'), 'nothing', 'while the firm is suspended');
END $$;
DO $$ BEGIN RAISE NOTICE 'peo_portal: all checks passed'; END $$;
