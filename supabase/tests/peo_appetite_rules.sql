-- Run against a scratch Postgres as the superuser `postgres`, never one you care about: it loads the e2e
-- Supabase bootstrap (roles, auth and storage) into the fresh database run.sh creates, then every migration:
--   PGHOST=localhost PGUSER=postgres PGPASSWORD=postgres supabase/tests/run.sh peo_appetite_rules
-- Two more eligibility rules on a requirement profile (ADR 0031, 20261212090000_peo_appetite_rules.sql): the highest workers' comp experience mod a PEO
-- takes, and the NAICS codes it won't take. Each is null until sourced, kept in the shape the browser's editor refuses outside of, sourced before
-- publishing, carried by a re-check, and read through the catalog.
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
SET client_min_messages = notice;

-- ---------- helpers ----------
CREATE FUNCTION pg_temp.as_user(uid uuid, guest boolean DEFAULT false) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claims',
    jsonb_build_object('sub', uid, 'is_anonymous', guest, 'role', 'authenticated', 'email', uid || '@example.test')::text, false);
END $$;

CREATE FUNCTION pg_temp.new_user(role text DEFAULT NULL) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE uid uuid := gen_random_uuid();
BEGIN
  INSERT INTO auth.users (id, aud, role, email, is_anonymous, created_at, updated_at)
  VALUES (uid, 'authenticated', 'authenticated', uid || '@example.test', false, now(), now());
  IF role IS NOT NULL THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (uid, role::public.app_role);
  END IF;
  RETURN uid;
END $$;

-- Runs stmt as `who` (signed out when null) and returns its single value as jsonb.
CREATE FUNCTION pg_temp.run(who uuid, stmt text) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE result jsonb;
BEGIN
  IF who IS NULL THEN
    PERFORM set_config('request.jwt.claims', '', false);
    SET LOCAL ROLE anon;
  ELSE
    PERFORM pg_temp.as_user(who);
    SET LOCAL ROLE authenticated;
  END IF;
  EXECUTE stmt INTO result;
  RESET ROLE;
  RETURN result;
END $$;

-- Fails the run unless stmt, run as `who` (the table owner when null), raises exactly `state`.
CREATE FUNCTION pg_temp.must_raise(who uuid, stmt text, state text, label text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE raised text := NULL;
BEGIN
  IF who IS NOT NULL THEN
    PERFORM pg_temp.as_user(who);
    SET LOCAL ROLE authenticated;
  END IF;
  BEGIN
    EXECUTE stmt;
  EXCEPTION WHEN OTHERS THEN
    raised := SQLSTATE;
  END;
  RESET ROLE;
  IF raised IS NULL THEN RAISE EXCEPTION 'FAIL: % was allowed', label; END IF;
  IF raised <> state THEN RAISE EXCEPTION 'FAIL: % raised % instead of %', label, raised, state; END IF;
END $$;

CREATE FUNCTION pg_temp.peo(name text) RETURNS bigint LANGUAGE sql AS $$
  SELECT id FROM public.peos WHERE peos.name = peo.name;
$$;

-- Sources: a named person at the PEO with their role, or a document by title with a link when there is one; each
-- with the date it was checked.
CREATE FUNCTION pg_temp.guide(checked text DEFAULT '2026-10-20') RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object('kind', 'document', 'name', 'Broker guide 2026', 'link', 'https://trinet.example/guide.pdf', 'checked_on', checked);
$$;

-- What an editor opened on a PEO was based on: its draft's revision (null with no draft) and the version in use (null
-- with none). Read as the table's owner, as the page would have read it when it was opened.
CREATE FUNCTION pg_temp.draft_revision(peo bigint) RETURNS uuid LANGUAGE sql AS $$
  SELECT revision FROM public.peo_profile_versions WHERE peo_id = peo AND status = 'draft';
$$;
CREATE FUNCTION pg_temp.in_use(peo bigint) RETURNS integer LANGUAGE sql AS $$
  SELECT max(version) FROM public.peo_profile_versions WHERE peo_id = peo AND status = 'published';
$$;

-- Saves and publishes as an editor opened just now would: based on the draft and version in use as they stand.
CREATE FUNCTION pg_temp.save_sql(peo bigint, profile jsonb, revision uuid, in_use integer) RETURNS text LANGUAGE sql AS $$
  SELECT format('SELECT public.admin_save_peo_profile(%s, %L, %L, %L)', peo, profile, revision, in_use);
$$;
CREATE FUNCTION pg_temp.save(who uuid, peo bigint, profile jsonb) RETURNS jsonb LANGUAGE sql AS $$
  SELECT pg_temp.run(who, pg_temp.save_sql(peo, profile, pg_temp.draft_revision(peo), pg_temp.in_use(peo)));
$$;

CREATE FUNCTION pg_temp.publish(who uuid, peo bigint) RETURNS jsonb LANGUAGE sql AS $$
  SELECT pg_temp.run(who, format('SELECT public.admin_publish_peo_profile(%s, %L)', peo, pg_temp.draft_revision(peo)));
$$;


CREATE FUNCTION pg_temp.recheck(who uuid, peo bigint, sources jsonb) RETURNS jsonb LANGUAGE sql AS $$
  SELECT pg_temp.run(who, format('SELECT public.admin_recheck_peo_profile(%s, %L)', peo, sources));
$$;


-- A save the shape check refuses, with 22023.
CREATE FUNCTION pg_temp.refused(who uuid, peo bigint, profile jsonb, label text) RETURNS void LANGUAGE sql AS $$
  SELECT pg_temp.must_raise(who, pg_temp.save_sql(peo, profile, pg_temp.draft_revision(peo), pg_temp.in_use(peo)), '22023', label);
$$;

DO $$
DECLARE
  admin uuid := pg_temp.new_user('admin');
  advisor uuid := pg_temp.new_user('advisor');
  prospect uuid := pg_temp.new_user();
  trinet bigint := pg_temp.peo('TriNet');
  rules jsonb := jsonb_build_object('max_experience_mod', 1.2, 'excluded_naics', jsonb_build_array('2381', '11', '484121'),
    'sources', jsonb_build_object('max_experience_mod', pg_temp.guide(), 'excluded_naics', pg_temp.guide('2026-10-21')));
  saved jsonb;
  profile jsonb;
BEGIN
  -- 1. An admin saves both rules with their sources; the draft holds them as typed.
  saved := pg_temp.save(admin, trinet, rules);
  IF (saved ->> 'max_experience_mod')::numeric <> 1.20 OR saved -> 'excluded_naics' <> '["2381", "11", "484121"]'::jsonb THEN
    RAISE EXCEPTION 'FAIL 1: saved % and %', saved -> 'max_experience_mod', saved -> 'excluded_naics';
  END IF;

  -- 2. A save that leaves them out (the older editor) holds neither: "can't tell yet", never a rule nobody set.
  saved := pg_temp.save(admin, trinet, '{}'::jsonb);
  IF saved -> 'max_experience_mod' <> 'null'::jsonb OR saved -> 'excluded_naics' <> 'null'::jsonb THEN
    RAISE EXCEPTION 'FAIL 2: an empty save kept % and %', saved -> 'max_experience_mod', saved -> 'excluded_naics';
  END IF;

  -- 3. The shapes the editor refuses, the database refuses too.
  PERFORM pg_temp.refused(admin, trinet, '{"max_experience_mod": 0}', 'a mod of 0');
  PERFORM pg_temp.refused(admin, trinet, '{"max_experience_mod": 10.5}', 'a mod above 10');
  PERFORM pg_temp.refused(admin, trinet, '{"max_experience_mod": 1.205}', 'a mod to three decimal places');
  PERFORM pg_temp.refused(admin, trinet, '{"max_experience_mod": "1.2"}', 'a mod as text');
  PERFORM pg_temp.refused(admin, trinet, '{"excluded_naics": ["2"]}', 'a one-digit NAICS code');
  PERFORM pg_temp.refused(admin, trinet, '{"excluded_naics": ["2381601"]}', 'a seven-digit NAICS code');
  PERFORM pg_temp.refused(admin, trinet, '{"excluded_naics": ["23A1"]}', 'a NAICS code with a letter');
  PERFORM pg_temp.refused(admin, trinet, '{"excluded_naics": ["2381", "2381"]}', 'a NAICS code twice');
  PERFORM pg_temp.refused(admin, trinet, jsonb_build_object('excluded_naics', (SELECT jsonb_agg((100000 + i)::text) FROM generate_series(1, 101) i)), '101 NAICS codes');

  -- 4. A source for a rule that isn't set is refused; so is publishing a set rule with no source.
  PERFORM pg_temp.refused(admin, trinet, jsonb_build_object('sources', jsonb_build_object('max_experience_mod', pg_temp.guide())), 'a source for an unset mod');
  saved := pg_temp.save(admin, trinet, '{"max_experience_mod": 1.2}');
  PERFORM pg_temp.must_raise(admin, format('SELECT public.admin_publish_peo_profile(%s, %L)', trinet, pg_temp.draft_revision(trinet)), '22023', 'publishing an unsourced mod');

  -- 5. Only an admin saves a profile.
  PERFORM pg_temp.must_raise(advisor, pg_temp.save_sql(trinet, rules, pg_temp.draft_revision(trinet), pg_temp.in_use(trinet)), '42501', 'an advisor saving');

  -- 6. Published, both rules read through the catalog, for a prospect as for anyone, with their sources' dates.
  saved := pg_temp.save(admin, trinet, rules);
  PERFORM pg_temp.publish(admin, trinet);
  profile := pg_temp.run(prospect, $q$SELECT p -> 'profile' FROM jsonb_array_elements(public.peo_catalog()) p WHERE p ->> 'name' = 'TriNet'$q$);
  IF (profile ->> 'max_experience_mod')::numeric <> 1.20 OR profile -> 'excluded_naics' <> '["2381", "11", "484121"]'::jsonb
     OR profile #>> '{sources,excluded_naics,checked_on}' <> '2026-10-21' THEN
    RAISE EXCEPTION 'FAIL 6: the catalog read %', profile;
  END IF;

  -- 7. A re-check makes the next version with both rules as they were, and the new date.
  saved := pg_temp.recheck(admin, trinet, jsonb_build_object('max_experience_mod', pg_temp.guide('2026-11-30')));
  IF (saved ->> 'max_experience_mod')::numeric <> 1.20 OR saved -> 'excluded_naics' <> '["2381", "11", "484121"]'::jsonb
     OR saved #>> '{sources,max_experience_mod,checked_on}' <> '2026-11-30' THEN
    RAISE EXCEPTION 'FAIL 7: the re-check made %', saved;
  END IF;

  RAISE NOTICE 'peo_appetite_rules: all passed';
END $$;
