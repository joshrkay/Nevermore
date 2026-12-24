-- Run against a scratch Postgres as the superuser `postgres`, never one you care about:
--   PGHOST=localhost PGUSER=postgres PGPASSWORD=postgres supabase/tests/run.sh brought_quotes
-- Quotes a broker already has, compared on an opportunity (docs/adr/0037; docs/BROKER_CRM_BUILD.md D-2580 on; 20261224120000_brought_quotes.sql). Two firms, each made
-- through sign-up and an admin's approval. Every migration is loaded, in filename order (D-105), this story's last.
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

-- What a person got from one statement at an address: its one value as text, or "SQLSTATE: message" when it was refused. Nothing a refusal did is kept.
CREATE FUNCTION pg_temp.got(who text, addr text, stmt text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v text;
BEGIN
  PERFORM pg_temp.as_user(who, addr);
  BEGIN
    EXECUTE stmt INTO v;
  EXCEPTION WHEN OTHERS THEN
    v := SQLSTATE || ': ' || SQLERRM;
  END;
  PERFORM pg_temp.as_owner();
  RETURN v;
END $$;

-- ---------- set up: two firms made by their founders and approved; Bo is an agent at Acme ----------
DO $$
DECLARE fid uuid;
BEGIN
  PERFORM pg_temp.new_user('platform_admin');
  INSERT INTO public.user_roles (user_id, role) VALUES (pg_temp.id('platform_admin'), 'admin');
  PERFORM pg_temp.new_user('ada'); PERFORM pg_temp.new_user('zed');
  PERFORM pg_temp.as_user('ada');
  fid := public.sign_up_firm('Acme Brokers', 'acme-brokers');
  PERFORM pg_temp.as_owner();
  INSERT INTO fx VALUES ('acme', fid);
  PERFORM pg_temp.as_user('zed');
  fid := public.sign_up_firm('Zenith Benefits', 'zenith-benefits');
  PERFORM pg_temp.as_owner();
  INSERT INTO fx VALUES ('zenith', fid);
  PERFORM pg_temp.as_user('platform_admin');
  PERFORM public.admin_decide_firm(pg_temp.id('acme'), true, NULL);
  PERFORM public.admin_decide_firm(pg_temp.id('zenith'), true, NULL);
  PERFORM pg_temp.as_owner();
  PERFORM pg_temp.new_user('bo');
  INSERT INTO public.firm_memberships (firm_id, user_id, role) VALUES (pg_temp.id('acme'), pg_temp.id('bo'), 'agent');
END $$;

-- Acme's account is Ada's, with a PEO search and a workers' comp search; Bo, an agent, does not see it. Neither search has an intake.
DO $$
BEGIN
  INSERT INTO fx VALUES ('acct', gen_random_uuid()), ('search', gen_random_uuid()), ('comp', gen_random_uuid());
  INSERT INTO public.accounts (id, firm_id, owner_id, name, source) VALUES (pg_temp.id('acct'), pg_temp.id('acme'), pg_temp.id('ada'), 'Fernwood Dental', 'added_by_hand');
  INSERT INTO public.opportunities (id, firm_id, account_id, owner_id, name, line) VALUES
    (pg_temp.id('search'), pg_temp.id('acme'), pg_temp.id('acct'), pg_temp.id('ada'), 'PEO search', 'peo'),
    (pg_temp.id('comp'), pg_temp.id('acme'), pg_temp.id('acct'), pg_temp.id('ada'), 'Comp search', 'workers_comp');
END $$;

-- Saves with the given named arguments after the firm, the opportunity, the PEO and the kind.
CREATE FUNCTION pg_temp.save(who text, addr text, opp text, peo text, more text DEFAULT '', firm text DEFAULT 'acme', kind text DEFAULT 'estimate') RETURNS text LANGUAGE sql AS $$
  SELECT pg_temp.got(who, addr, format('SELECT ''saved'' || left(public.save_brought_quote(%L, %L, %L, %L%s)::text, 0)', pg_temp.id(firm), pg_temp.id(opp), peo, kind, CASE WHEN more = '' THEN '' ELSE ', ' || more END))
$$;
CREATE FUNCTION pg_temp.reads(who text, addr text, opp text, firm text DEFAULT 'acme') RETURNS text LANGUAGE sql AS $$
  SELECT pg_temp.got(who, addr, format('SELECT public.brought_quotes_list(%L, %L)::text', pg_temp.id(firm), pg_temp.id(opp)))
$$;

-- ---------- 1. Kept on an opportunity that has no intake, whole, and read back as given ----------
-- Catches: a quote that needs an intake or a send; an area left out stored as 0 or []; a second column for one PEO saved again.
DO $$
DECLARE r jsonb;
BEGIN
  PERFORM pg_temp.is(pg_temp.save('ada', 'acme-brokers', 'search', '  TriNet  HR ', $q$p_admin_fee => 95, p_admin_fee_basis => 'per_employee_per_month', p_expires_on => '2027-02-01',
    p_medical => '[{"plan": "Gold", "tier": "family", "monthly": 1500}]', p_file_names => ARRAY['trinet.pdf', ' ']$q$), 'saved', 'a quote with no intake behind it');
  PERFORM pg_temp.is(pg_temp.save('ada', 'acme-brokers', 'search', 'Insperity', $q$p_admin_fee => 0, p_admin_fee_basis => 'percent_of_payroll'$q$), 'saved', 'a waived fee is a figure');
  r := pg_temp.reads('ada', 'acme-brokers', 'search')::jsonb;
  PERFORM pg_temp.is(r ->> 'can_change', 'true', 'whoever sees it may change it');
  PERFORM pg_temp.is((SELECT string_agg(q ->> 'peo_name', ',') FROM jsonb_array_elements(r -> 'quotes') q), 'Insperity,TriNet HR', 'by name, tidied');
  PERFORM pg_temp.is(r #> '{quotes,0,admin_fee}', '0'::jsonb, '0 stays 0');
  PERFORM pg_temp.is(r #> '{quotes,0,medical}', 'null'::jsonb, 'an area left out stays null');
  PERFORM pg_temp.is(r #> '{quotes,1,medical,0,monthly}', '1500'::jsonb, 'an area given is kept');
  PERFORM pg_temp.is(r #> '{quotes,1,file_names}', '["trinet.pdf"]'::jsonb, 'the names of its files');
  PERFORM pg_temp.is(pg_temp.save('ada', 'acme-brokers', 'search', 'trinet hr', $q$p_admin_fee => 90, p_admin_fee_basis => 'per_employee_per_month'$q$, 'acme', 'firm_offer'), 'saved', 'saved again in another case');
  PERFORM pg_temp.is((SELECT count(*) || ':' || max(admin_fee) || ':' || max(kind) || ':' || count(medical) FROM public.brought_quotes WHERE lower(peo_name) = 'trinet hr'), '1:90:firm_offer:0', 'replaces the whole quote');
  PERFORM pg_temp.is((SELECT count(*) FROM public.quote_requests), 0::bigint, 'and nothing says it was sent for');
  RAISE NOTICE 'brought_quotes: 1 passed';
END $$;

-- ---------- 2. Who may ----------
-- Catches: an agent who does not see the account, or another firm, reading or changing them; a removal reaching another opportunity's.
DO $$
DECLARE qid bigint := (SELECT id FROM public.brought_quotes WHERE peo_name = 'Insperity');
BEGIN
  PERFORM pg_temp.is(pg_temp.reads('bo', 'acme-brokers', 'search'), 'PT404: That opportunity isn''t available', 'an agent who does not see the account reads nothing');
  PERFORM pg_temp.is(pg_temp.save('bo', 'acme-brokers', 'search', 'X'), 'PT404: That opportunity isn''t available', 'and saves nothing');
  PERFORM pg_temp.is(pg_temp.reads('zed', 'zenith-benefits', 'search'), 'PT404: That opportunity isn''t available', 'another firm reads nothing');
  PERFORM pg_temp.is(left(pg_temp.save('zed', NULL, 'search', 'X'), 6), '42501:', 'another firm''s owner saves nothing there');
  PERFORM pg_temp.is(pg_temp.save('zed', 'zenith-benefits', 'search', 'X', '', 'zenith'), 'PT404: That opportunity isn''t available', 'nor by naming its own firm');
  PERFORM pg_temp.is(left(pg_temp.got('ada', 'acme-brokers', 'SELECT count(*)::text FROM public.brought_quotes'), 6), '42501:', 'the table is closed to the API');
  PERFORM pg_temp.is(pg_temp.got('ada', 'acme-brokers', format('SELECT ''gone'' || public.remove_brought_quote(%L, %L, %s)::text', pg_temp.id('acme'), pg_temp.id('comp'), qid)), 'gone', 'asked of another opportunity');
  PERFORM pg_temp.is((SELECT count(*) FROM public.brought_quotes WHERE id = qid), 1::bigint, 'it takes nothing');
  PERFORM pg_temp.is(pg_temp.got('ada', 'acme-brokers', format('SELECT ''gone'' || public.remove_brought_quote(%L, %L, %s)::text', pg_temp.id('acme'), pg_temp.id('search'), qid)), 'gone', 'asked of its own');
  PERFORM pg_temp.is((SELECT count(*) FROM public.brought_quotes WHERE id = qid), 0::bigint, 'it is removed');
  RAISE NOTICE 'brought_quotes: 2 passed';
END $$;

-- ---------- 3. What a quote holds follows its line, and a bad figure is refused in words ----------
DO $$
BEGIN
  PERFORM pg_temp.is(pg_temp.save('ada', 'acme-brokers', 'comp', 'Pinnacol', 'p_annual_premium => 12000, p_experience_mod => 0.92'), 'saved', 'a carrier''s quote');
  PERFORM pg_temp.is(left(pg_temp.save('ada', 'acme-brokers', 'comp', 'Pinnacol', $q$p_admin_fee => 1, p_admin_fee_basis => 'percent_of_payroll'$q$), 52), '22023: A workers'' comp quote has no administrative f', 'no PEO fee on it');
  PERFORM pg_temp.is(left(pg_temp.save('ada', 'acme-brokers', 'search', 'TriNet', 'p_annual_premium => 1'), 45), '22023: A PEO''s quote has no annual premium, e', 'no premium on a PEO''s');
  PERFORM pg_temp.is(left(pg_temp.save('ada', 'acme-brokers', 'search', 'TriNet', 'p_admin_fee => 1'), 45), '22023: An administrative fee comes with its b', 'a fee with no basis');
  PERFORM pg_temp.is(left(pg_temp.save('ada', 'acme-brokers', 'search', 'TriNet', $q$p_admin_fee => 101, p_admin_fee_basis => 'percent_of_payroll'$q$), 6), '22023:', 'over 100 percent');
  PERFORM pg_temp.is(left(pg_temp.save('ada', 'acme-brokers', 'search', 'TriNet', $q$p_medical => '[]'$q$), 6), '22023:', 'an empty list');
  PERFORM pg_temp.is(left(pg_temp.save('ada', 'acme-brokers', 'search', 'TriNet', '', 'acme', 'guess'), 6), '22023:', 'neither an estimate nor a firm offer');
  PERFORM pg_temp.is(pg_temp.save('ada', 'acme-brokers', 'search', '   '), '22023: Name who the quote is from, in up to 80 characters', 'no name');
  DELETE FROM public.brought_quotes WHERE opportunity_id = pg_temp.id('search');
  FOR i IN 1..20 LOOP PERFORM pg_temp.is(pg_temp.save('ada', 'acme-brokers', 'search', 'PEO ' || i), 'saved', 'up to twenty'); END LOOP;
  PERFORM pg_temp.is(left(pg_temp.save('ada', 'acme-brokers', 'search', 'PEO 21'), 6), '22023:', 'not a twenty-first');
  PERFORM pg_temp.is(pg_temp.save('ada', 'acme-brokers', 'search', 'PEO 20'), 'saved', 'one of the twenty can still be replaced');
  RAISE NOTICE 'brought_quotes: 3 passed';
END $$;

-- ---------- 3b. What the fee includes, and what the medical rates are (ADR 0038) ----------
-- Catches: either fact dropped on the way in or out, left behind when a quote is replaced, said of a figure the quote doesn't give, or a cost nobody knows stored.
CREATE FUNCTION pg_temp.refused(stmt text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE stmt;
  RETURN 'ok';
EXCEPTION WHEN OTHERS THEN
  RETURN SQLSTATE;
END $$;
DO $$
DECLARE
  fee text := $q$p_admin_fee => 24.04, p_admin_fee_basis => 'percent_of_payroll'$q$;
  med text := $q$p_medical => '[{"plan": "Gold", "tier": "family", "monthly": 530.7}]'$q$;
  v text;
  r jsonb;
BEGIN
  PERFORM pg_temp.is(pg_temp.save('ada', 'acme-brokers', 'search', 'PEO 1', concat_ws(', ', fee, med, $q$p_fee_includes => ARRAY['payroll_taxes', 'medical'], p_medical_rates_are => 'employee_share'$q$)), 'saved', 'a bundled fee');
  SELECT q INTO r FROM jsonb_array_elements(pg_temp.reads('ada', 'acme-brokers', 'search')::jsonb -> 'quotes') q WHERE q ->> 'peo_name' = 'PEO 1';
  PERFORM pg_temp.is(r -> 'fee_includes', '["payroll_taxes", "medical"]'::jsonb, 'what it includes is read back');
  PERFORM pg_temp.is(r ->> 'medical_rates_are', 'employee_share', 'and what its medical rates are');
  FOREACH v IN ARRAY ARRAY['ARRAY[]::text[]', $q$ARRAY['payroll_taxes', NULL]$q$, $q$ARRAY['medical', 'medical']$q$, $q$ARRAY['lunch']$q$] LOOP
    PERFORM pg_temp.is(left(pg_temp.save('ada', 'acme-brokers', 'search', 'PEO 1', fee || ', p_fee_includes => ' || v), 33), '22023: What a fee includes goes w', 'refused: ' || v);
  END LOOP;
  PERFORM pg_temp.is(left(pg_temp.save('ada', 'acme-brokers', 'search', 'PEO 1', $q$p_fee_includes => ARRAY['medical']$q$), 6), '22023:', 'nothing is included in no fee');
  PERFORM pg_temp.is(left(pg_temp.save('ada', 'acme-brokers', 'search', 'PEO 1', $q$p_medical_rates_are => 'full_premium'$q$), 28), '22023: Medical rates are the', 'nothing is said of no rates');
  PERFORM pg_temp.is(left(pg_temp.save('ada', 'acme-brokers', 'search', 'PEO 1', med || $q$, p_medical_rates_are => 'half'$q$), 6), '22023:', 'nor a third kind of rate');
  -- The table refuses what the function does, for any other writer (D-29).
  PERFORM pg_temp.is(pg_temp.refused($q$UPDATE public.brought_quotes SET fee_includes = ARRAY['lunch'] WHERE peo_name = 'PEO 1'$q$), '23514', 'the table holds the list');
  PERFORM pg_temp.is(pg_temp.refused($q$UPDATE public.brought_quotes SET medical = NULL WHERE peo_name = 'PEO 1'$q$), '23514', 'and that rates come with what they are');
  PERFORM pg_temp.is(pg_temp.save('ada', 'acme-brokers', 'search', 'PEO 1', concat_ws(', ', fee, med)), 'saved', 'saved again without them');
  PERFORM pg_temp.is((SELECT count(fee_includes) + count(medical_rates_are) FROM public.brought_quotes WHERE peo_name = 'PEO 1'), 0::bigint, 'and neither is left behind');
  RAISE NOTICE 'brought_quotes: 3b passed';
END $$;

-- ---------- 4. Closed to changes when the account is archived, the opportunity is closed, or it is Nevermore looking ----------
DO $$
BEGIN
  UPDATE public.accounts SET archived_at = now() WHERE id = pg_temp.id('acct');
  PERFORM pg_temp.is(left(pg_temp.save('ada', 'acme-brokers', 'search', 'PEO 1'), 40), '55000: This account is archived. Nothing', 'an archived account');
  PERFORM pg_temp.is(pg_temp.reads('ada', 'acme-brokers', 'search')::jsonb ->> 'can_change', 'false', 'and the read says so');
  UPDATE public.accounts SET archived_at = NULL WHERE id = pg_temp.id('acct');
  PERFORM pg_temp.is(left(pg_temp.got('ada', 'acme-brokers', format('SELECT public.opportunity_mark_lost(%L, %L, NULL, %L, %s)::text', pg_temp.id('search'), 'price', pg_temp.id('acme'),
    (SELECT version FROM public.opportunities WHERE id = pg_temp.id('search')))), 1), '{', 'the search is lost');
  PERFORM pg_temp.is(pg_temp.save('ada', 'acme-brokers', 'search', 'PEO 1'), '55000: This opportunity is closed, so its quotes can''t be changed.', 'a closed opportunity');
  PERFORM pg_temp.is(pg_temp.reads('ada', 'acme-brokers', 'search')::jsonb ->> 'can_change', 'false', 'and the read says so');
  PERFORM pg_temp.is(jsonb_array_length(pg_temp.reads('ada', 'acme-brokers', 'search')::jsonb -> 'quotes'), 20, 'its quotes can still be read');
  RAISE NOTICE 'brought_quotes: 4 passed';
END $$;

\echo brought_quotes: all passed
