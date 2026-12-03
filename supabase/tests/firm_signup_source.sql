-- Run against a scratch Postgres as the superuser `postgres`, never one you care about:
--   PGHOST=localhost PGUSER=postgres PGPASSWORD=postgres supabase/tests/run.sh firm_signup_source
-- Where a firm's sign-up came from (docs/SIGNUP_FLOWS_SPEC.md, W-7; 20261210100000_firm_signup_source.sql).
-- record_firm_source: the signer of a firm, once, within an hour of signing up, with tidied codes. admin_signup_sources: a platform admin's counts, for firms and PEO requests alone.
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

DO $$
BEGIN
  PERFORM pg_temp.new_user('platform_admin');
  PERFORM pg_temp.new_user('signer_a');
  PERFORM pg_temp.new_user('signer_b');
  PERFORM pg_temp.new_user('signer_old');
  PERFORM pg_temp.new_user('signer_none');
  PERFORM pg_temp.new_user('bystander');
  INSERT INTO public.user_roles (user_id, role) VALUES (pg_temp.id('platform_admin'), 'admin');
END $$;

-- Each signer signs a firm up, as a person does at /firms/new.
DO $$
DECLARE fid uuid;
BEGIN
  PERFORM pg_temp.as_user('signer_a');
  fid := public.sign_up_firm('Alpha Benefits', 'alpha-benefits');
  PERFORM pg_temp.as_owner();
  INSERT INTO fx VALUES ('firm_a', fid);
  PERFORM pg_temp.as_user('signer_b');
  fid := public.sign_up_firm('Bravo Brokers', 'bravo-brokers');
  PERFORM pg_temp.as_owner();
  INSERT INTO fx VALUES ('firm_b', fid);
  PERFORM pg_temp.as_user('signer_old');
  fid := public.sign_up_firm('Old Firm', 'old-firm');
  PERFORM pg_temp.as_owner();
  INSERT INTO fx VALUES ('firm_old', fid);
  UPDATE public.firms SET created_at = now() - interval '2 hours' WHERE id = fid;
  PERFORM pg_temp.as_user('signer_none');
  fid := public.sign_up_firm('Plain Firm', 'plain-firm');
  PERFORM pg_temp.as_owner();
  INSERT INTO fx VALUES ('firm_none', fid);
END $$;

-- ---------- 1. The codes are not the firm's members' to read ----------
-- Break caught: the new columns granted to the browser's role, so a member reads which partner sent them, or anyone reads another firm's.
DO $$
BEGIN
  PERFORM pg_temp.as_user('signer_a');
  PERFORM pg_temp.is(pg_temp.attempt('SELECT referral_code FROM public.firms'), '42501', 'a signed-in person cannot read the codes');
  PERFORM pg_temp.is(pg_temp.attempt('SELECT source_recorded_at FROM public.firms'), '42501', 'nor when they were kept');
  PERFORM pg_temp.is(pg_temp.attempt($q$UPDATE public.firms SET referral_code = 'x' WHERE true$q$), '42501', 'nor write them');
  PERFORM pg_temp.as_owner();
END $$;

-- ---------- 2. Only the signer records, and only through the function ----------
-- Break caught: the function open to a signed-out visitor, a guest, or a person who did not sign this firm up.
DO $$
DECLARE q text := format($q$SELECT public.record_firm_source(%L, 'partner-one')$q$, pg_temp.id('firm_a'));
BEGIN
  PERFORM pg_temp.is(has_function_privilege('anon', 'public.record_firm_source(uuid, text, text, text, text)', 'EXECUTE'), false, 'the signed-out role holds no right to call it');
  PERFORM pg_temp.as_anon();
  PERFORM pg_temp.is(pg_temp.attempt(q), '42501', 'a signed-out visitor cannot');
  PERFORM pg_temp.as_user('bystander');
  PERFORM pg_temp.is(pg_temp.attempt(q), '42501', 'a person who did not sign this firm up cannot');
  PERFORM pg_temp.as_user('signer_b');
  PERFORM pg_temp.is(pg_temp.attempt(q), '42501', 'nor another firm''s signer');
  PERFORM pg_temp.as_owner();
  PERFORM pg_temp.is((SELECT referral_code FROM public.firms WHERE id = pg_temp.id('firm_a')), NULL, 'nothing was kept by a refused call');
END $$;

-- ---------- 3. Kept once, tidied, never later ----------
-- Break caught: a code that can be replaced after the fact (a partner takes credit for a firm), an untidy code kept, or a source added to a firm long after it signed up.
DO $$
DECLARE r public.firms;
BEGIN
  PERFORM pg_temp.as_user('signer_a');
  PERFORM pg_temp.is(public.record_firm_source(pg_temp.id('firm_a'), 'partner-one', 'newsletter', 'email', 'dec-launch'), true, 'the signer records the codes');
  PERFORM pg_temp.as_owner();
  SELECT * INTO r FROM public.firms WHERE id = pg_temp.id('firm_a');
  PERFORM pg_temp.is(r.referral_code, 'partner-one', 'the referral code is kept');
  PERFORM pg_temp.is(r.utm_source, 'newsletter', 'and the source');
  PERFORM pg_temp.is(r.utm_medium, 'email', 'and the medium');
  PERFORM pg_temp.is(r.utm_campaign, 'dec-launch', 'and the campaign');
  PERFORM pg_temp.is(r.source_recorded_at IS NOT NULL, true, 'and when');

  PERFORM pg_temp.as_user('signer_a');
  PERFORM pg_temp.is(public.record_firm_source(pg_temp.id('firm_a'), 'partner-two'), false, 'a second call keeps nothing: a source is set once');
  PERFORM pg_temp.as_owner();
  PERFORM pg_temp.is((SELECT referral_code FROM public.firms WHERE id = pg_temp.id('firm_a')), 'partner-one', 'and the first stands');

  -- A code that is not well formed is dropped, not refused, so a mistyped tag cannot cost a firm its sign-up; the well formed ones stay.
  PERFORM pg_temp.as_user('signer_b');
  PERFORM pg_temp.is(public.record_firm_source(pg_temp.id('firm_b'), 'Not A Code!', 'newsletter', repeat('x', 65), NULL), true, 'a call with some good codes records them');
  PERFORM pg_temp.as_owner();
  SELECT * INTO r FROM public.firms WHERE id = pg_temp.id('firm_b');
  PERFORM pg_temp.is(r.referral_code, NULL, 'a badly formed referral code is dropped');
  PERFORM pg_temp.is(r.utm_source, 'newsletter', 'a good one beside it stays');
  PERFORM pg_temp.is(r.utm_medium, NULL, 'an overlong one is dropped');

  -- Nothing usable: nothing is recorded, and the one chance is not used up.
  PERFORM pg_temp.as_user('signer_none');
  PERFORM pg_temp.is(public.record_firm_source(pg_temp.id('firm_none'), NULL, 'BAD CODE', NULL, NULL), false, 'with no usable code nothing is recorded');
  PERFORM pg_temp.as_owner();
  PERFORM pg_temp.is((SELECT source_recorded_at FROM public.firms WHERE id = pg_temp.id('firm_none')), NULL, 'and it is not marked as recorded');

  -- A firm that signed up long ago cannot be given a source now.
  PERFORM pg_temp.as_user('signer_old');
  PERFORM pg_temp.is(public.record_firm_source(pg_temp.id('firm_old'), 'late-partner'), false, 'a firm older than an hour takes no source');
  PERFORM pg_temp.as_owner();
  PERFORM pg_temp.is((SELECT referral_code FROM public.firms WHERE id = pg_temp.id('firm_old')), NULL, 'and none is kept');
END $$;

-- ---------- 4. A platform admin reads counts, nobody else ----------
-- Break caught: the counts open to a firm's member or to the browser's roles, or counts that name a person.
DO $$
DECLARE got jsonb;
BEGIN
  PERFORM pg_temp.as_service();
  PERFORM public.request_peo_listing('Dana', 'dana@peo.example', 'Example PEO', NULL, NULL, 'partner-one', 'newsletter', NULL, NULL);
  PERFORM pg_temp.as_owner();

  PERFORM pg_temp.as_anon();
  PERFORM pg_temp.is(pg_temp.attempt('SELECT public.admin_signup_sources()'), '42501', 'a visitor cannot read the counts');
  PERFORM pg_temp.as_user('signer_a');
  PERFORM pg_temp.is(pg_temp.attempt('SELECT public.admin_signup_sources()'), '42501', 'nor a firm''s owner');

  PERFORM pg_temp.as_user('platform_admin');
  got := public.admin_signup_sources();
  PERFORM pg_temp.as_owner();
  PERFORM pg_temp.is(jsonb_typeof(got), 'array', 'a platform admin reads a list');
  PERFORM pg_temp.is((SELECT sum((e->>'count')::int) FROM jsonb_array_elements(got) e WHERE e->>'door' = 'firm'), 4::bigint, 'it counts every firm that signed up, with a source or not');
  PERFORM pg_temp.is((SELECT (e->>'count')::int FROM jsonb_array_elements(got) e WHERE e->>'door' = 'firm' AND e->>'referral_code' = 'partner-one'), 1, 'one firm came by partner-one');
  PERFORM pg_temp.is((SELECT sum((e->>'count')::int) FROM jsonb_array_elements(got) e WHERE e->>'door' = 'firm' AND e->>'referral_code' IS NULL), 3::bigint, 'the rest have no referral code');
  PERFORM pg_temp.is((SELECT (e->>'count')::int FROM jsonb_array_elements(got) e WHERE e->>'door' = 'peo' AND e->>'referral_code' = 'partner-one'), 1, 'a PEO request by the same partner counts on its own door');
  PERFORM pg_temp.is(got::text ~* 'example\.test|peo\.example|Alpha|Bravo|Dana', false, 'no name, email or firm is in the counts');
END $$;

SELECT 'firm_signup_source: all passed' AS result;
