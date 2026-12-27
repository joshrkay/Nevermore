-- Run against a scratch Postgres as the superuser `postgres`, never one you care about: it loads the e2e
-- Supabase bootstrap (roles, auth and storage) into the fresh database run.sh creates, then EVERY migration:
--   PGHOST=localhost PGUSER=postgres PGPASSWORD=postgres supabase/tests/run.sh data_isolation
--
-- Authorization and data isolation (US-6.3; docs/SECURITY_REVIEW.md). Every caller the product has reads and
-- writes every kind of data it stores, with row security, grants and triggers exactly as the migrations leave
-- them:
--   signed_out        no token (the `anon` role)
--   guest_a, guest_b  anonymous-auth guests, each with their own intakes and files
--   prospect_a/_b     email-verified prospects, each with a certified intake and a draft
--   advisor, admin    hold a role and a membership of the first firm (Edgar Allan Advisory: an agent and an owner); own no intake
--   agent_2, lead_1   members of the first firm with no advisor role: an agent and a team lead
--   agent_b, owner_b  the second firm's agent (who also holds the advisor role) and owner
--   platform_admin    holds the admin role and a membership of no firm (D-16)
--   former_agent      holds the advisor role; their membership of the first firm has ended
--   suspended_agent   holds the advisor role; an owner of the first firm suspended them (CRM-P1.5): the same as a former member for every rule
--   advisor_pw        the advisor signed in with a password and no second factor; advisor_pw_mfa, with one (D-19)
--   advisor_as_guest  the advisor's account presenting a guest token (must count as a guest)
--   peo_underwriter   signed in with an emailed code; the first firm let them into the PEO portal for one PEO (#87). Holds no role, firm or intake
--   service           the service role (what the scheduled jobs and edge functions use)
--
-- 1. The matrix: how many rows of each table and bucket each caller can see, exactly.
-- 2. Guests and prospects against someone else's intake: by its id, with their own token or none, nothing
--    reads, changes, deletes or attaches to it. The owner can (positive controls, rolled back).
-- 3. Closed intakes: the owner can't see an archived or revoked one or its files, and can read but not
--    change an expired one.
-- 4. Prospects against advisor records and functions; advisors against admin-only, service-only and
--    prospect-owned data.
-- 4c. One firm against the other, table by table, on the matrix's rows: what a member of one can read, change or delete of the other's.
-- 4e. Functions, one firm against the other: every function that runs as its owner and reads or changes a firm's data is called by
--    the other firm's members, a platform admin, a former member and a non-member, by id and by listing, and gets none of it (D-16, D-18).
-- 4i. What has no submission behind it (CRM-P2.1c): a firm's referral partners (a code is a firm's own), held mail (addressed to a firm; a
--    platform admin sees only File ID and PEO), the advisor alert's recipients (the intake's firm's current members), and a broker's mailbox
--    (works only for a current member of a firm).
-- 4d. A deletion record keeps its firm after its intake is gone.
-- 5. The gate and the catalogue checks, so the matrix can't fall behind the schema:
--    5a every public table and storage bucket is in the registry with what it holds (a firm's data, platform-wide data, a
--       person's own data, or nothing the API reaches); a table or bucket missing from it fails (D-28);
--    5b every firm table and bucket is probed: a row is made for each of two firms and every caller (the other firm's members,
--       a non-member, a former member, a platform admin) reads, counts, changes, deletes none of it, inserts none into it, and a
--       member can neither move their firm's row to the other firm nor take the other firm's for their own. Only a refusal
--       (no row matched, or insufficient privilege) counts as safe; no policy text is read;
--    5c the gate's own negative cases: the two shapes a text check was fooled by, a second open policy, an open insert, an open
--       update, a delete a foreign key stops, a rule that shows nothing to the firm, a table with no way to make a row, a maker
--       that finds no row, one whose probe cannot run, a platform table with a firm column, a closed table with a policy, an
--       unregistered table and bucket;
--    5d every function that runs as its owner or that the API roles can execute is registered, by name, as firm-scoped (and then
--       probed in 4e), platform-wide by design, a person's own, public, service-only, a trigger, or deferred to a named story;
--       a new one that isn't registered fails (by the catalogue, never by reading a function's text);
--    5e every stored secret (a mailbox token, an invitation's hash) is listed column by column; a column named like a secret that isn't
--       listed fails; every caller is refused when it reads, filters on or writes one, and no view, publication or function the API
--       roles can run returns it (a linked CRM's token table fails the build until it is listed and closed, CRM-P2.2);
--    then: every public table has row security and a row in the matrix; every function the API roles can execute is in the
--    allowlist below with a reason; every bucket is private; the API roles hold no TRUNCATE, REFERENCES or TRIGGER; every
--    SECURITY DEFINER function pins its search_path.

-- When you add a migration, add it to the list below and bump the count after it. When you add a table,
-- bucket or API-callable function, the catalogue checks fail until you add it to the matrix or allowlist.
\set ON_ERROR_STOP 1
\set migration_files `ls supabase/migrations/*.sql | wc -l | tr -d ' '`
\set migrations_loaded `grep -c '^.i supabase/migrations/' supabase/tests/data_isolation.sql`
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

-- The list above is every migration: a new one that isn't loaded here would go untested, so the number of
-- files in supabase/migrations must equal the number of lines above that load one.
SELECT set_config('test.migration_files', :'migration_files', false) \gset
SELECT set_config('test.migrations_loaded', :'migrations_loaded', false) \gset
DO $$
BEGIN
  IF current_setting('test.migration_files') <> current_setting('test.migrations_loaded') THEN
    RAISE EXCEPTION 'FAIL: supabase/migrations holds % files but data_isolation.sql loads %; add the new ones to its list',
      current_setting('test.migration_files'), current_setting('test.migrations_loaded');
  END IF;
END $$;

-- ---------- helpers ----------

CREATE TEMP TABLE fx (name text PRIMARY KEY, id uuid NOT NULL);
GRANT SELECT ON fx TO anon, authenticated, service_role;

CREATE FUNCTION pg_temp.id(n text) RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT id FROM fx WHERE name = n $$;

-- Superuser only: an account as GoTrue would create it (handle_new_user gives it a profile).
CREATE FUNCTION pg_temp.new_user(email text, guest boolean) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE uid uuid := gen_random_uuid();
BEGIN
  INSERT INTO auth.users (id, aud, role, email, is_anonymous, created_at, updated_at)
  VALUES (uid, 'authenticated', 'authenticated', email, guest, now(), now());
  RETURN uid;
END $$;

-- Act as one of the callers above until the next become() or the end of the transaction.
CREATE FUNCTION pg_temp.become(who text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  uid uuid;
  guest boolean;
BEGIN
  RESET ROLE;
  IF who = 'signed_out' THEN
    PERFORM set_config('request.jwt.claims', '', false);
    SET LOCAL ROLE anon;
    RETURN;
  END IF;
  IF who = 'service' THEN
    PERFORM set_config('request.jwt.claims', '{"role":"service_role"}', false);
    SET LOCAL ROLE service_role;
    RETURN;
  END IF;
  uid := pg_temp.id(CASE WHEN who IN ('advisor_as_guest', 'advisor_pw', 'advisor_pw_mfa') THEN 'advisor' ELSE who END);
  IF uid IS NULL THEN RAISE EXCEPTION 'unknown caller %', who; END IF;
  guest := who IN ('guest_a', 'guest_b', 'advisor_as_guest');
  PERFORM set_config('request.jwt.claims',
    (jsonb_build_object('sub', uid, 'role', 'authenticated', 'is_anonymous', guest,
      'email', CASE WHEN guest THEN NULL ELSE who || '@example.test' END)
     -- A sign-in that used a password, with and without the second factor completed (D-19, CRM-P1.3b).
     || CASE WHEN who IN ('advisor_pw', 'advisor_pw_mfa')
          THEN jsonb_build_object('amr', jsonb_build_array(jsonb_build_object('method', 'password', 'timestamp', 1)),
                                  'aal', CASE WHEN who = 'advisor_pw' THEN 'aal1' ELSE 'aal2' END)
          ELSE '{}'::jsonb END)::text, false);
  SET LOCAL ROLE authenticated;
END $$;

-- Rows the caller can see. A table the caller may not read at all counts as none.
CREATE FUNCTION pg_temp.visible(src text) RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE n bigint;
BEGIN
  EXECUTE format('SELECT count(*) FROM %s', src) INTO n;
  RETURN n;
EXCEPTION WHEN insufficient_privilege THEN RETURN 0;
END $$;

-- Runs stmt and always rolls it back. 'rows:<n>' for the rows it touched (1 for a SELECT of one value), or
-- the SQLSTATE it raised.
CREATE FUNCTION pg_temp.attempt(stmt text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  n bigint;
  s text;
  m text;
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

-- stmt changes nothing: it is refused, or matches no row the caller may touch.
CREATE FUNCTION pg_temp.changes_nothing(stmt text, label text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE r text := pg_temp.attempt(stmt);
BEGIN
  IF r LIKE 'rows:%' AND r <> 'rows:0' THEN RAISE EXCEPTION 'FAIL: % (% touched)', label, r; END IF;
END $$;

-- stmt is refused (any error), not merely matched to no row.
CREATE FUNCTION pg_temp.refused(stmt text, label text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE r text := pg_temp.attempt(stmt);
BEGIN
  IF r LIKE 'rows:%' THEN RAISE EXCEPTION 'FAIL: % was not refused (%)', label, r; END IF;
END $$;

CREATE FUNCTION pg_temp.expect(stmt text, expected text, label text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE r text := pg_temp.attempt(stmt);
BEGIN
  IF r IS DISTINCT FROM expected THEN RAISE EXCEPTION 'FAIL: % gave %, expected %', label, r, expected; END IF;
END $$;

-- A file as document-upload stores it: with the service role (prospects can't store files themselves since
-- 20261104130000_document_scanning.sql), then back to whoever was acting.
CREATE FUNCTION pg_temp.store_file(bucket text, path text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  claims text := current_setting('request.jwt.claims', true);
  acting text := current_user;
BEGIN
  RESET ROLE;
  INSERT INTO storage.objects (bucket_id, name) VALUES (bucket, path);
  IF acting <> session_user THEN
    EXECUTE format('SET LOCAL ROLE %I', acting);
    PERFORM set_config('request.jwt.claims', claims, false);
  END IF;
END $$;

-- The callers that must never reach someone else's intake: signed out, guests, prospects, an advisor's account behind a
-- guest token, a platform admin (a member of no firm), a former member, and every member of the other firm. The first
-- firm's own members read its intakes, so they are outsiders only to the second firm's.
CREATE FUNCTION pg_temp.outsiders(owner text, firm text) RETURNS SETOF text LANGUAGE sql AS $$
  SELECT c
  FROM unnest(ARRAY['signed_out', 'guest_a', 'guest_b', 'prospect_a', 'prospect_b', 'advisor_as_guest', 'platform_admin', 'former_agent', 'suspended_agent', 'peo_underwriter']
              || CASE WHEN firm = 'a' THEN ARRAY['agent_b', 'owner_b'] ELSE ARRAY['advisor', 'admin', 'agent_2', 'lead_1'] END) c
  WHERE c <> owner
$$;

-- ---------- data for everyone to protect ----------
DO $$
DECLARE
  ga uuid := pg_temp.new_user(NULL, true);
  gb uuid := pg_temp.new_user(NULL, true);
  pa uuid := pg_temp.new_user('prospect_a@example.test', false);
  pb uuid := pg_temp.new_user('prospect_b@example.test', false);
  adv uuid := pg_temp.new_user('advisor@example.test', false);
  adm uuid := pg_temp.new_user('admin@example.test', false);
  -- Firms (20261116090000, 20261116110000). Firm A is Edgar Allan Advisory (everyone sees everything): the advisor is
  -- an agent, agent_2 another agent and lead_1 a lead, the admin an owner. Firm B is a second firm: agent_b an agent
  -- and owner_b its owner; prospect B's intakes are its. platform_admin holds the admin role and no membership;
  -- former_agent holds the advisor role and a membership that ended.
  firm_a constant uuid := '00000000-0000-4000-8000-00000000eaa1';
  firm_b constant uuid := '00000000-0000-4000-8000-0000000000b2';
  ag2 uuid := pg_temp.new_user('agent_2@example.test', false);
  ld1 uuid := pg_temp.new_user('lead_1@example.test', false);
  agb uuid := pg_temp.new_user('agent_b@example.test', false);
  owb uuid := pg_temp.new_user('owner_b@example.test', false);
  pad uuid := pg_temp.new_user('platform_admin@example.test', false);
  fag uuid := pg_temp.new_user('former_agent@example.test', false);
  sag uuid := pg_temp.new_user('suspended_agent@example.test', false);
  puw uuid := pg_temp.new_user('peo_underwriter@example.test', false);
  team_a uuid := gen_random_uuid();
  team_b uuid := gen_random_uuid();
  ready constant text := '{"company_name":"%s","states":["CA"],"pay_frequency":"Bi-weekly","employee_count":3}';
  ga_open uuid; ga_expired uuid; ga_archived uuid; ga_revoked uuid;
  gb_open uuid; pa_cert uuid; pa_open uuid; pb_cert uuid; pb_open uuid;
  who text;
  latest bigint;
  r text;
BEGIN
  INSERT INTO fx VALUES ('guest_a', ga), ('guest_b', gb), ('prospect_a', pa), ('prospect_b', pb), ('advisor', adv), ('admin', adm),
    ('agent_2', ag2), ('lead_1', ld1), ('agent_b', agb), ('owner_b', owb), ('platform_admin', pad), ('former_agent', fag), ('suspended_agent', sag), ('peo_underwriter', puw),
    ('firm_a', firm_a), ('firm_b', firm_b);
  INSERT INTO public.user_roles (user_id, role) VALUES (adv, 'advisor'), (adm, 'admin'), (agb, 'advisor'), (pad, 'admin'), (fag, 'advisor'), (sag, 'advisor');
  INSERT INTO public.firms (id, name, address, visibility, approved_at) VALUES (firm_b, 'Second Brokers', 'second-brokers', 'by_level', now());
  INSERT INTO public.firm_teams (id, firm_id, name) VALUES (team_a, firm_a, 'Sales'), (team_b, firm_b, 'Brokers');
  INSERT INTO public.firm_memberships (firm_id, user_id, role, team_id) VALUES
    (firm_a, adm, 'owner', NULL), (firm_a, adv, 'agent', NULL), (firm_a, ag2, 'agent', team_a), (firm_a, ld1, 'lead', team_a),
    (firm_b, owb, 'owner', NULL), (firm_b, agb, 'agent', team_b);
  INSERT INTO public.firm_memberships (firm_id, user_id, role, valid_from, valid_until)
  VALUES (firm_a, fag, 'agent', now() - interval '30 days', now() - interval '1 day');
  -- suspended_agent was an agent of the first firm until the admin, an owner of it, suspended them (CRM-P1.5): through the function an
  -- owner calls, so the suspension is the real thing and not a stand-in.
  INSERT INTO public.firm_memberships (firm_id, user_id, role) VALUES (firm_a, sag, 'agent');
  PERFORM pg_temp.become('admin');
  PERFORM public.suspend_member(firm_a, sag);
  RESET ROLE;
  -- A pending invitation to each firm (20261116190000): reached only through the invite functions, by nobody directly.
  INSERT INTO public.firm_invitations (firm_id, email, role, token_hash, invited_by, expires_at) VALUES
    (firm_a, 'invitee_a@example.test', 'agent', encode(extensions.digest('invitation-a', 'sha256'), 'hex'), adm, now() + interval '7 days'),
    (firm_b, 'invitee_b@example.test', 'agent', encode(extensions.digest('invitation-b', 'sha256'), 'hex'), owb, now() + interval '7 days');

  -- A listed organisation and an open request to join for each firm (20261118100000): reached only through the functions, by nobody directly.
  INSERT INTO public.firm_organisations (firm_id, provider, org_id, label, added_by) VALUES
    (firm_a, 'google', 'fixture-a.example', 'Fixture A', adm), (firm_b, 'google', 'fixture-b.example', 'Fixture B', owb);
  INSERT INTO public.join_requests (firm_id, user_id, provider, org_id, org_label) VALUES
    (firm_a, pa, 'google', 'fixture-a.example', 'Fixture A'), (firm_b, pb, 'google', 'fixture-b.example', 'Fixture B');

  -- A suspension of each firm that has been lifted (20261116230000): the history is kept, and neither firm is suspended now.
  INSERT INTO public.firm_suspensions (firm_id, reason, suspended_at, suspended_by, lifted_at, lifted_by) VALUES
    (firm_a, 'fixture', now() - interval '2 days', adm, now() - interval '1 day', adm),
    (firm_b, 'fixture', now() - interval '2 days', adm, now() - interval '1 day', adm);

  -- A request to close each firm that was withdrawn (20261118110000): the history is kept, and neither firm is closing.
  INSERT INTO public.firm_closures (firm_id, asked_at, asked_by, closes_at, withdrawn_at, withdrawn_by) VALUES
    (firm_a, now() - interval '3 days', adm, now() + interval '27 days', now() - interval '2 days', adm),
    (firm_b, now() - interval '3 days', adm, now() + interval '27 days', now() - interval '2 days', adm);

  -- A support session of each firm that has ended (20261118120000): the platform's record is kept, and neither firm has one open.
  INSERT INTO public.support_sessions (firm_id, admin_id, admin_email, reason, started_at, ends_at, ended_at, ended_how) VALUES
    (firm_a, adm, 'fixture@example.test', 'fixture', now() - interval '3 hours', now() - interval '2 hours', now() - interval '2 hours', 'ran_out'),
    (firm_b, adm, 'fixture@example.test', 'fixture', now() - interval '3 hours', now() - interval '2 hours', now() - interval '2 hours', 'ran_out');

  -- Everyone who starts an intake agrees first, from the browser.
  FOREACH who IN ARRAY ARRAY['guest_a', 'guest_b', 'prospect_a', 'prospect_b'] LOOP
    PERFORM pg_temp.become(who);
    PERFORM public.record_intake_consent(public.intake_consent_version(), 'I agree to how my information is used.');
  END LOOP;

  -- Guest A: an open draft with a conversation and a file, and three that will close, each with a file.
  -- A person has one open draft at a time (20261104102000_one_open_draft.sql), so each intake below is
  -- started from the browser once the one before it is closed or certified.

  -- Guest A: three drafts that close the three ways a draft closes (two with a file), then an open draft
  -- with a conversation and a file.
  PERFORM pg_temp.become('guest_a');
  INSERT INTO public.chamber_sessions (user_id, chamber_data) VALUES (ga, '{"company_name":"Guest A Expired"}') RETURNING id INTO ga_expired;
  INSERT INTO public.documents (user_id, session_id, file_name, file_size, storage_path, category)
  VALUES (ga, ga_expired, 'payroll.pdf', '1 KB', ga || '/' || ga_expired || '/payroll.pdf', 'payroll_report');
  PERFORM pg_temp.store_file('documents', ga || '/' || ga_expired || '/payroll.pdf');
  RESET ROLE;
  UPDATE public.chamber_sessions SET last_activity_at = now() - interval '40 days' WHERE id = ga_expired;
  PERFORM pg_temp.become('service');
  IF public.expire_idle_intakes() <> 1 THEN RAISE EXCEPTION 'setup: expected exactly one draft to expire'; END IF;

  PERFORM pg_temp.become('guest_a');
  INSERT INTO public.chamber_sessions (user_id, chamber_data) VALUES (ga, '{"company_name":"Guest A Archived"}') RETURNING id INTO ga_archived;
  INSERT INTO public.documents (user_id, session_id, file_name, file_size, storage_path, category)
  VALUES (ga, ga_archived, 'loss-runs.pdf', '1 KB', ga || '/' || ga_archived || '/loss-runs.pdf', 'workers_comp_loss_runs');
  PERFORM pg_temp.store_file('documents', ga || '/' || ga_archived || '/loss-runs.pdf');
  IF public.archive_chamber_session(ga_archived) <> 'archived' THEN RAISE EXCEPTION 'setup: archive failed'; END IF;

  INSERT INTO public.chamber_sessions (user_id, chamber_data) VALUES (ga, '{"company_name":"Guest A Revoked"}') RETURNING id INTO ga_revoked;
  PERFORM pg_temp.become('admin');
  IF public.revoke_chamber_session(ga_revoked, 'Shared by mistake') <> 'revoked' THEN RAISE EXCEPTION 'setup: revoke failed'; END IF;

  PERFORM pg_temp.become('guest_a');
  INSERT INTO public.chamber_sessions (user_id, chamber_data, transcript, field_provenance)
  VALUES (ga, '{"company_name":"Guest A Co"}',
          '[{"id":"m1","sender":"user","text":"We have 12 staff in Fresno"}]',
          '{"company_name":{"status":"confirmed","source":"transcript"}}')
  RETURNING id INTO ga_open;
  INSERT INTO public.documents (user_id, session_id, file_name, file_size, storage_path, category)
  VALUES (ga, ga_open, 'census.csv', '1 KB', ga || '/' || ga_open || '/census.csv', 'employee_census');
  PERFORM pg_temp.store_file('documents', ga || '/' || ga_open || '/census.csv');

  -- Guest B: one open draft with a file.
  PERFORM pg_temp.become('guest_b');
  INSERT INTO public.chamber_sessions (user_id, chamber_data, transcript)
  VALUES (gb, '{"company_name":"Guest B Co"}', '[{"id":"m1","sender":"user","text":"Our census is attached"}]')
  RETURNING id INTO gb_open;
  INSERT INTO public.documents (user_id, session_id, file_name, file_size, storage_path)
  VALUES (gb, gb_open, 'roster.xlsx', '1 KB', gb || '/' || gb_open || '/roster.xlsx');
  PERFORM pg_temp.store_file('documents', gb || '/' || gb_open || '/roster.xlsx');

  -- Prospects A and B each certify one intake from the browser, then keep a draft; A's certified one has a file.
  PERFORM pg_temp.become('prospect_a');
  INSERT INTO public.chamber_sessions (user_id, chamber_data) VALUES (pa, format(ready, 'Prospect A Co')::jsonb) RETURNING id INTO pa_cert;
  INSERT INTO public.documents (user_id, session_id, file_name, file_size, storage_path)
  VALUES (pa, pa_cert, 'benefits.pdf', '1 KB', pa || '/' || pa_cert || '/benefits.pdf');
  PERFORM pg_temp.store_file('documents', pa || '/' || pa_cert || '/benefits.pdf');
  UPDATE public.chamber_sessions
  SET status = 'submitted',
      submission = jsonb_build_object('signer_name', 'Pat A', 'signer_title', 'CEO', 'signed_at', '2026-11-01T12:00:00Z',
        'file_id', 'EAA-2026-AAAAAAAA', 'consent_version', 'v1', 'consent_text', 'I certify.', 'chamber_data', chamber_data)
  WHERE id = pa_cert;
  INSERT INTO public.chamber_sessions (user_id, chamber_data) VALUES (pa, '{"company_name":"Prospect A Draft"}') RETURNING id INTO pa_open;

  PERFORM pg_temp.become('prospect_b');
  INSERT INTO public.chamber_sessions (user_id, chamber_data) VALUES (pb, format(ready, 'Prospect B Co')::jsonb) RETURNING id INTO pb_cert;
  INSERT INTO public.documents (user_id, session_id, file_name, file_size, storage_path)
  VALUES (pb, pb_cert, 'payroll.csv', '1 KB', pb || '/' || pb_cert || '/payroll.csv');
  PERFORM pg_temp.store_file('documents', pb || '/' || pb_cert || '/payroll.csv');
  UPDATE public.chamber_sessions
  SET status = 'submitted',
      submission = jsonb_build_object('signer_name', 'Bo B', 'signer_title', 'COO', 'signed_at', '2026-11-01T12:00:00Z',
        'file_id', 'EAA-2026-BBBBBBBB', 'consent_version', 'v1', 'consent_text', 'I certify.', 'chamber_data', chamber_data)
  WHERE id = pb_cert;
  -- Prospect B starts over once, so a closed intake of the second firm leaves its lifecycle event, then keeps a new draft.
  INSERT INTO public.chamber_sessions (user_id, chamber_data) VALUES (pb, '{"company_name":"Prospect B First Draft"}') RETURNING id INTO pb_open;
  IF public.archive_chamber_session(pb_open) <> 'archived' THEN RAISE EXCEPTION 'setup: archive failed'; END IF;
  INSERT INTO public.chamber_sessions (user_id, chamber_data) VALUES (pb, '{"company_name":"Prospect B Draft"}') RETURNING id INTO pb_open;
  -- Prospect B's intakes belong to the second firm. The API can't choose a firm (an intake always starts in Edgar Allan
  -- Advisory's, keep_intake_firm); here the superuser places them, as the address a prospect arrives at will.
  RESET ROLE;
  -- The two certifications above made their chains (CRM-Q1.1b), in the default firm. An intake that holds an opportunity cannot be moved to another firm
  -- (20261119100000), and the CRM fixture below makes its own records, with known owners and counts: so these go first.
  -- CRM-Q1.3 refuses a submission with no opportunity, the deletion of its opportunity and a quote request on it; the fixture leaves the two certified intakes
  -- with none on purpose until the CRM fixture below gives them theirs, so the rule's three triggers are off until the end of this block.
  ALTER TABLE public.opportunities DISABLE TRIGGER opportunities_keep_intake_delete;
  ALTER TABLE public.chamber_sessions DISABLE TRIGGER chamber_sessions_has_opportunity;
  ALTER TABLE public.quote_requests DISABLE TRIGGER quote_requests_has_opportunity;
  DELETE FROM public.opportunities;
  DELETE FROM public.contacts;
  DELETE FROM public.accounts;
  UPDATE public.chamber_sessions SET firm_id = firm_b WHERE user_id = pb;

  -- A file planted in guest B's folder under guest A's intake: neither of them may read it.
  RESET ROLE;
  PERFORM pg_temp.store_file('documents', gb || '/' || ga_open || '/planted.csv');

  -- The advisor works on prospect A's submission, so every advisor-side table has a row to protect.
  PERFORM pg_temp.become('advisor');
  PERFORM public.set_submission_status(pa_cert, 'under_review', 'Picked up');
  INSERT INTO public.advisor_notes (session_id, body) VALUES (pa_cert, 'Loss runs look thin');
  PERFORM public.review_submission_field(pa_cert, 'company_name', 'verified');
  -- A quote request on prospect A's submission, once it is ready for market (20261110090000), so it and its
  -- history have rows to protect.
  PERFORM public.set_submission_status(pa_cert, 'ready_for_market', 'Reviewed');
  -- Prospect A authorizes TriNet (M-1.1, 20261122100000), so the send is allowed and the authorizations have a row to protect.
  PERFORM pg_temp.become('prospect_a');
  PERFORM public.set_peo_authorization(pa_cert, 'TriNet', true, public.peo_authorization_version(), 'I authorize TriNet to receive my packet.');
  PERFORM pg_temp.become('advisor');
  PERFORM public.advisor_record_quote_send(pa_cert, 'TriNet', NULL);
  -- A note on it (20261111090000), so the notes have a row to protect.
  PERFORM public.advisor_add_quote_request_note(
    (SELECT id FROM public.quote_requests WHERE session_id = pa_cert), 'underwriter_question', current_date, 'How many are part time?', ARRAY['census']);
  -- A quote held on it (7.2, N-2.1), so the quotes have a row to protect. Placed as the table's owner rather than through record_quote, which moves the quote request to Quoted
  -- and the counts below (open quotes on the menu, the submission's history) with it; record_quote has its own test (supabase/tests/quote_offer.sql).
  RESET ROLE;
  INSERT INTO public.quotes (quote_request_id, session_id, kind, admin_fee, admin_fee_basis)
  SELECT id, session_id, 'firm_offer', 40, 'per_employee_per_month' FROM public.quote_requests WHERE session_id = pa_cert;
  INSERT INTO public.client_quote_shares (firm_id, session_id, quote_ids) SELECT s.firm_id, s.id, ARRAY[(SELECT max(q.id) FROM public.quotes q WHERE q.session_id = s.id)] FROM public.chamber_sessions s WHERE s.id = pa_cert;
  INSERT INTO public.client_quote_choices (session_id, wording_version, wording_text, chosen_by) SELECT s.id, 'v', 'fixture', s.user_id FROM public.chamber_sessions s WHERE s.id = pa_cert;
  PERFORM pg_temp.become('advisor');
  -- A referral partner (20261106100000), so its table has a row to protect.
  PERFORM public.advisor_add_referral_partner('acme-cfo', 'Acme CFO Partners', 'accounting');

  SELECT max(id) INTO latest FROM public.advisor_review_events WHERE session_id = pa_cert;
  INSERT INTO storage.objects (bucket_id, name) VALUES ('manuscripts', pa_cert || '/v1-matrix.pdf');
  PERFORM public.record_manuscript_version(pa_cert, 1, pa_cert || '/v1-matrix.pdf', repeat('c', 64), latest, 0, false,
    (SELECT s.submission ->> 'data_sha256' FROM public.chamber_sessions s WHERE s.id = pa_cert),
    (SELECT (s.submission ->> 'certified_at')::timestamptz FROM public.chamber_sessions s WHERE s.id = pa_cert));

  -- The second firm's agent works prospect B's submission the same way, so every advisor-side table has a row of the
  -- second firm's to protect too: a request for information (20261105090000), status, a note, a field review, a quote
  -- request with a note, and a stored Manuscript.
  PERFORM pg_temp.become('agent_b');
  PERFORM public.advisor_request_information(pb_cert, 'Please confirm the pay frequency', ARRAY['pay_frequency']);
  -- The second firm's own referral partner, under the same code the first firm's has (a code is a firm's own).
  PERFORM public.advisor_add_referral_partner('acme-cfo', 'Beta CFO Partners', 'accounting');
  PERFORM public.advisor_add_referral_partner('beta-cfo', 'Beta Second Partners', 'other');
  PERFORM public.set_submission_status(pb_cert, 'under_review', 'Picked up');
  INSERT INTO public.advisor_notes (session_id, body) VALUES (pb_cert, 'Payroll looks complete');
  PERFORM public.review_submission_field(pb_cert, 'company_name', 'verified');
  PERFORM public.set_submission_status(pb_cert, 'ready_for_market', 'Reviewed');
  PERFORM pg_temp.become('prospect_b');
  PERFORM public.set_peo_authorization(pb_cert, 'Justworks', true, public.peo_authorization_version(), 'I authorize Justworks to receive my packet.');
  PERFORM pg_temp.become('agent_b');
  PERFORM public.advisor_record_quote_send(pb_cert, 'Justworks', NULL);
  PERFORM public.advisor_add_quote_request_note(
    (SELECT id FROM public.quote_requests WHERE session_id = pb_cert), 'underwriter_question', current_date, 'Which class codes?', ARRAY['industry']);
  RESET ROLE;
  INSERT INTO public.quotes (quote_request_id, session_id, kind, admin_fee, admin_fee_basis)
  SELECT id, session_id, 'estimate', 3.5, 'percent_of_payroll' FROM public.quote_requests WHERE session_id = pb_cert;
  INSERT INTO public.client_quote_shares (firm_id, session_id, quote_ids) SELECT s.firm_id, s.id, ARRAY[(SELECT max(q.id) FROM public.quotes q WHERE q.session_id = s.id)] FROM public.chamber_sessions s WHERE s.id = pb_cert;
  INSERT INTO public.client_quote_choices (session_id, wording_version, wording_text, chosen_by) SELECT s.id, 'v', 'fixture', s.user_id FROM public.chamber_sessions s WHERE s.id = pb_cert;
  PERFORM pg_temp.become('agent_b');
  SELECT max(id) INTO latest FROM public.advisor_review_events WHERE session_id = pb_cert;
  INSERT INTO storage.objects (bucket_id, name) VALUES ('manuscripts', pb_cert || '/v1-matrix.pdf');
  PERFORM public.record_manuscript_version(pb_cert, 1, pb_cert || '/v1-matrix.pdf', repeat('d', 64), latest, 0, false,
    (SELECT s.submission ->> 'data_sha256' FROM public.chamber_sessions s WHERE s.id = pb_cert),
    (SELECT (s.submission ->> 'certified_at')::timestamptz FROM public.chamber_sessions s WHERE s.id = pb_cert));

  -- Monitoring: a guest's report, a signed-out visitor's, and a function's; and one alert.
  PERFORM pg_temp.become('guest_a');
  IF NOT public.report_client_event('upload_failed', 'storage_upload', 'Upload failed', '/start?session=x', ga_open) THEN RAISE EXCEPTION 'setup: report dropped'; END IF;
  PERFORM pg_temp.become('signed_out');
  IF NOT public.report_client_event('app_error', 'render_error', 'TypeError', '/', NULL) THEN RAISE EXCEPTION 'setup: report dropped'; END IF;
  PERFORM pg_temp.become('service');
  PERFORM public.record_ops_event('ai_failed', 'chamber-extract', 'timeout', NULL, pa, NULL);
  RESET ROLE;
  INSERT INTO public.ops_alerts (kind, event_count, window_minutes, threshold, top_codes) VALUES ('ai_failed', 5, 15, 5, 'timeout x5');
  -- The record chamber-extract keeps of a call (US-2.4a), on prospect A's submission.
  INSERT INTO public.ai_extraction_events (request_id, function_name, user_id, session_id, outcome, error_code, http_status)
  VALUES (gen_random_uuid(), 'chamber-extract', pa, pa_cert, 'error', 'timeout', 504),
         (gen_random_uuid(), 'chamber-extract', pb, pb_cert, 'error', 'timeout', 504),
         -- A call that failed before it knew which intake it was for: no firm's, a platform admin's.
         (gen_random_uuid(), 'chamber-extract', NULL, NULL, 'error', 'bad_request', 400);

  -- The admin asks for prospect B's draft to be deleted (it stays until purge-intakes runs).
  PERFORM pg_temp.become('admin');
  -- (Prospect B's is the second firm's: the admin is no member of it, so it is written here, as the superuser, as a request
  -- by that firm's own owner would be.)
  RESET ROLE;
  INSERT INTO public.intake_deletions (session_id, user_id, trigger, reason, requested_by, requested_by_email)
  VALUES (pb_open, pb, 'request', 'The owner asked by email; verified from the account address', owb, 'owner_b@example.test');
  PERFORM pg_temp.become('admin');
  PERFORM public.request_intake_deletion(pa_open, 'The owner asked by email; verified from the account address');
  -- The admin publishes TriNet's requirement profile, naming a contact (20261115090000); the other four PEOs keep
  -- their empty drafts.
  PERFORM public.admin_save_peo_profile((SELECT id FROM public.peos WHERE name = 'TriNet'), jsonb_build_object(
    'min_headcount', 5, 'sources', jsonb_build_object(
      'min_headcount', jsonb_build_object('kind', 'person', 'name', 'Dana Reyes', 'role', 'Broker desk', 'checked_on', '2026-11-02'),
      'contacts', jsonb_build_object('kind', 'person', 'name', 'Dana Reyes', 'role', 'Broker desk', 'checked_on', '2026-11-02')),
    'contacts', jsonb_build_array(jsonb_build_object('name', 'Dana Reyes', 'email', 'dana@trinet.example'))),
    (SELECT revision FROM public.peo_profile_versions v JOIN public.peos p ON p.id = v.peo_id WHERE p.name = 'TriNet' AND v.status = 'draft'), NULL);
  PERFORM public.admin_publish_peo_profile((SELECT id FROM public.peos WHERE name = 'TriNet'),
    (SELECT revision FROM public.peo_profile_versions v JOIN public.peos p ON p.id = v.peo_id WHERE p.name = 'TriNet' AND v.status = 'draft'));

  -- The admin uploads TriNet's template workbook (20261115140000), which its scan finds clean.
  PERFORM public.admin_register_census_template((SELECT id FROM public.peos WHERE name = 'TriNet'), 'TriNet census.xlsx', 2048, repeat('c', 64));

  -- Email delivery, and the AI rate-limit counters.
  PERFORM pg_temp.become('service');
  PERFORM public.record_census_template_scan((SELECT max(id) FROM public.peo_census_templates), 'clean', NULL);
  PERFORM public.record_email_delivery_event('evt_matrix_1', 'email.bounced', 'msg_matrix_1', ARRAY['prospect_a@example.test'], 'Permanent', 'Mailbox does not exist', now());
  IF NOT public.consume_ip_quota(repeat('a', 64), 20, 400) THEN RAISE EXCEPTION 'setup: ip quota refused'; END IF;
  IF NOT public.consume_global_ai_budget(2000) THEN RAISE EXCEPTION 'setup: global budget refused'; END IF;
  PERFORM pg_temp.become('prospect_a');
  IF NOT public.consume_ai_quota(15, 300) THEN RAISE EXCEPTION 'setup: ai quota refused'; END IF;

  RESET ROLE;
  -- Every file above passed its malware scan, as document-upload records it (20261104130000); a file whose
  -- scan hasn't is withheld, which document_scanning.sql checks. One more upload waits in quarantine.
  UPDATE public.documents SET scan_verdict = 'clean', scanned_at = now();
  INSERT INTO storage.objects (bucket_id, name) VALUES ('quarantine', ga || '/' || ga_open || '/held.pdf');
  -- PEO mail (20261111110000): a message on prospect A's quote request with a stored attachment, an attachment still
  -- pending (its file is in no bucket yet), and a held message that belongs to no intake. The receive-mail function
  -- writes these as the service role; here they are written directly, as the superuser.
  INSERT INTO public.quote_request_messages (provider_message_id, quote_request_id, session_id, direction, from_address, body_text)
  SELECT 'matrix_1', q.id, q.session_id, 'received', 'dana@trinet.example', 'Proposal attached'
  FROM public.quote_requests q WHERE q.session_id = pa_cert;
  INSERT INTO public.quote_request_messages (provider_message_id, held_reason, direction, from_address)
  VALUES ('matrix_held', 'unknown_address', 'received', 'stranger@example.test');
  INSERT INTO public.quote_request_message_attachments (message_id, provider_attachment_id, file_name, size_bytes, status, scan_verdict, storage_bucket, storage_path)
  SELECT m.id, 'att_1', 'proposal.pdf', 100, 'stored', 'clean', 'peo-mail', pa_cert || '/' || m.id || '/1-proposal.pdf'
  FROM public.quote_request_messages m WHERE m.provider_message_id = 'matrix_1';
  INSERT INTO public.quote_request_message_attachments (message_id, provider_attachment_id, file_name, size_bytes, status)
  SELECT m.id, 'att_2', 'waiting.pdf', 100, 'pending' FROM public.quote_request_messages m WHERE m.provider_message_id = 'matrix_1';
  INSERT INTO storage.objects (bucket_id, name)
  SELECT 'peo-mail', pa_cert || '/' || m.id || '/1-proposal.pdf' FROM public.quote_request_messages m WHERE m.provider_message_id = 'matrix_1';
  -- The same on prospect B's quote request, the second firm's mail.
  INSERT INTO public.quote_request_messages (provider_message_id, quote_request_id, session_id, direction, from_address, body_text)
  SELECT 'matrix_b1', q.id, q.session_id, 'received', 'sam@justworks.example', 'Our terms attached'
  FROM public.quote_requests q WHERE q.session_id = pb_cert;
  INSERT INTO public.quote_request_message_attachments (message_id, provider_attachment_id, file_name, size_bytes, status, scan_verdict, storage_bucket, storage_path)
  SELECT m.id, 'att_b1', 'terms.pdf', 100, 'stored', 'clean', 'peo-mail', pb_cert || '/' || m.id || '/1-terms.pdf'
  FROM public.quote_request_messages m WHERE m.provider_message_id = 'matrix_b1';
  INSERT INTO public.quote_request_message_attachments (message_id, provider_attachment_id, file_name, size_bytes, status)
  SELECT m.id, 'att_b2', 'waiting.pdf', 100, 'pending' FROM public.quote_request_messages m WHERE m.provider_message_id = 'matrix_b1';
  INSERT INTO storage.objects (bucket_id, name)
  SELECT 'peo-mail', pb_cert || '/' || m.id || '/1-terms.pdf' FROM public.quote_request_messages m WHERE m.provider_message_id = 'matrix_b1';
  -- Mail to an address that was revoked (the advisor issued a new one) is held for the firm the address belonged to: one for each firm.
  -- The unknown address above belongs to no firm. The receive-mail function records them as the service role.
  RESET ROLE;
  CREATE TEMP TABLE old_addresses AS
    SELECT q.session_id, a.local_part FROM public.quote_requests q JOIN public.quote_request_addresses a ON a.quote_request_id = q.id
    WHERE q.session_id IN (pa_cert, pb_cert) AND a.revoked_at IS NULL;
  GRANT SELECT ON old_addresses TO authenticated, service_role;
  PERFORM pg_temp.become('advisor');
  PERFORM public.advisor_reissue_quote_request_address((SELECT id FROM public.quote_requests WHERE session_id = pa_cert));
  PERFORM pg_temp.become('agent_b');
  PERFORM public.advisor_reissue_quote_request_address((SELECT id FROM public.quote_requests WHERE session_id = pb_cert));
  PERFORM pg_temp.become('service');
  PERFORM public.record_inbound_mail('matrix_held_a', ARRAY[(SELECT local_part FROM old_addresses WHERE session_id = pa_cert)], 'late@trinet.example', 'Late reply',
    NULL, NULL, 'Late: our quote', 'Held for the first firm', false, NULL, false, NULL);
  PERFORM public.record_inbound_mail('matrix_held_b', ARRAY[(SELECT local_part FROM old_addresses WHERE session_id = pb_cert)], 'late@justworks.example', 'Late reply',
    NULL, NULL, 'Late: our terms', 'Held for the second firm', false, NULL, false, NULL);
  RESET ROLE;
  -- An advisor opened each thread (20261111120000), so the mark has a row to protect.
  INSERT INTO public.quote_request_thread_reads (quote_request_id, last_opened_at)
  SELECT q.id, now() FROM public.quote_requests q WHERE q.session_id IN (pa_cert, pb_cert);
  -- An advisor's connected mailbox (20261113090000): the encrypted token, which no API role reads. The mailbox function writes it.
  INSERT INTO public.broker_mailboxes (user_id, provider, address, scope, token_ciphertext, token_iv)
  SELECT adv, 'google', 'advisor@example.test', 'https://www.googleapis.com/auth/gmail.send', 'ciphertext', 'iv';
  -- A request for information on prospect A's submission too (20261105090000; written here, as the superuser, so the
  -- pipeline stays where the cases below expect it), so its table has a row of each firm's to protect.
  INSERT INTO public.information_requests (session_id, message, fields) VALUES (pa_cert, 'Please send the latest loss runs', ARRAY['workers_comp_loss_runs']);
  -- An allowed organisation and the log of its being added (20261113100000), which only admins read. The admin functions write
  -- them; here they are written directly, as the superuser.
  INSERT INTO public.allowed_organisations (provider, org_id, label, added_by, added_by_email)
  VALUES ('google', 'advisory.example', 'Edgar Allan Advisory', adm, 'admin@example.test');
  INSERT INTO public.advisor_role_events (kind, provider, org_id, org_label, actor_id, actor_email)
  VALUES ('org_added', 'google', 'advisory.example', 'Edgar Allan Advisory', adm, 'admin@example.test');
  -- A file in the bucket that no stored attachment names stays the service role's alone.
  INSERT INTO storage.objects (bucket_id, name) VALUES ('peo-mail', pa_cert || '/0/unrecorded.pdf');
  INSERT INTO storage.objects (bucket_id, name) SELECT 'peo-templates', storage_path FROM public.peo_census_templates;
  PERFORM set_config('request.jwt.claims', '', false);
  INSERT INTO fx VALUES
    ('ga_open', ga_open), ('ga_expired', ga_expired), ('ga_archived', ga_archived), ('ga_revoked', ga_revoked),
    ('gb_open', gb_open), ('pa_cert', pa_cert), ('pa_open', pa_open), ('pb_cert', pb_cert), ('pb_open', pb_open);

  -- The setup did what it says.
  IF (SELECT string_agg(s.status, ',' ORDER BY s.status) FROM public.chamber_sessions s WHERE s.user_id = ga) <> 'archived,expired,in_progress,revoked' THEN
    RAISE EXCEPTION 'setup: guest A''s intakes are %', (SELECT string_agg(status, ',') FROM public.chamber_sessions WHERE user_id = ga);
  END IF;
  IF (SELECT count(*) FROM public.chamber_sessions WHERE intake_consent_id IS NULL) <> 0 THEN RAISE EXCEPTION 'setup: an intake has no consent recorded'; END IF;
  IF (SELECT count(*) FROM public.chamber_certifications) <> 2 THEN RAISE EXCEPTION 'setup: expected two certifications'; END IF;
  -- The rule is back on; the next fixture's inserts give the two certified intakes their opportunities.
  ALTER TABLE public.opportunities ENABLE TRIGGER opportunities_keep_intake_delete;
  ALTER TABLE public.chamber_sessions ENABLE TRIGGER chamber_sessions_has_opportunity;
  ALTER TABLE public.quote_requests ENABLE TRIGGER quote_requests_has_opportunity;
END $$;

-- ---- CRM-S3.1b with S3.4b: column choices and saved views (20261117120000) ----
-- Each firm has, written as the superuser: its agent's private view (the advisor's, agent_b's), its owner's private view and
-- its owner's shared view (the admin's, owner_b's), and the agent's own columns for the queue. Nobody reads any of them
-- through the API (the matrix); the function probes in 4e use them.
DO $$
DECLARE
  f text;
  fid uuid;
  agent uuid;
  owner uuid;
BEGIN
  FOREACH f IN ARRAY ARRAY['a', 'b'] LOOP
    fid := pg_temp.id(CASE f WHEN 'a' THEN 'firm_a' ELSE 'firm_b' END);
    agent := pg_temp.id(CASE f WHEN 'a' THEN 'advisor' ELSE 'agent_b' END);
    owner := pg_temp.id(CASE f WHEN 'a' THEN 'admin' ELSE 'owner_b' END);
    INSERT INTO public.saved_views (firm_id, user_id, table_name, name) VALUES (fid, agent, 'submissions', 'Agent view'), (fid, owner, 'submissions', 'Owner view');
    INSERT INTO public.saved_views (firm_id, user_id, table_name, name, shared, shared_by, shared_at) VALUES (fid, owner, 'submissions', 'Shared view', true, owner, now());
    INSERT INTO public.table_preferences (firm_id, user_id, table_name, columns) VALUES (fid, agent, 'submissions', '["company_name"]');
  END LOOP;
END $$;

-- ---- CRM-Q1.1a: accounts, contacts and opportunities (20261119100000) ----
-- Each firm has two accounts, each with a contact and an opportunity: one owned by the firm's agent (the advisor's, agent_b's) and one with no owner.
-- The first firm shows everyone everything, so all its members read all of them; the second sees by level, so its agent reads only the owned
-- account and what hangs off it and its owner reads both (the matrix below). The owned account's opportunity holds the firm's certified intake.
DO $$
DECLARE
  f text;
  fid uuid;
  agent uuid;
  acc1 uuid;
  acc2 uuid;
  main_contact uuid;
  placement uuid;
  opp1 uuid;
BEGIN
  FOREACH f IN ARRAY ARRAY['a', 'b'] LOOP
    fid := pg_temp.id(CASE f WHEN 'a' THEN 'firm_a' ELSE 'firm_b' END);
    agent := pg_temp.id(CASE f WHEN 'a' THEN 'advisor' ELSE 'agent_b' END);
    INSERT INTO public.accounts (source, firm_id, owner_id, name, website) VALUES ('added_by_hand', fid, agent, 'Fixture owned ' || f, 'https://www.fixture-' || f || '.example/') RETURNING id INTO acc1;
    INSERT INTO public.accounts (source, firm_id, name) VALUES ('added_by_hand', fid, 'Fixture unowned ' || f) RETURNING id INTO acc2;
    INSERT INTO public.contacts (firm_id, account_id, last_name, email, is_main) VALUES (fid, acc1, 'Fixture', 'c-' || f || '@example.test', true) RETURNING id INTO main_contact;
    INSERT INTO public.contacts (firm_id, account_id, last_name, phone) VALUES (fid, acc2, 'Fixture', '503-555-0100');
    INSERT INTO public.opportunities (firm_id, account_id, name, intake_id, main_contact_id)
    VALUES (fid, acc1, 'Fixture search', pg_temp.id(CASE f WHEN 'a' THEN 'pa_cert' ELSE 'pb_cert' END), main_contact) RETURNING id INTO opp1;
    INSERT INTO public.opportunities (firm_id, account_id, name) VALUES (fid, acc2, 'Fixture search');
    -- 5.3: a withdrawn invitation to the certified intake's employer (the table's one row for each firm; reached only through the functions, by nobody directly).
    INSERT INTO public.intake_invitations (firm_id, intake_id, email, token_hash, expires_at, status)
    VALUES (fid, pg_temp.id(CASE f WHEN 'a' THEN 'pa_cert' ELSE 'pb_cert' END), 'invitee-' || f || '@client.example', encode(extensions.digest('intake-invitation-' || f, 'sha256'), 'hex'), now() + interval '14 days', 'withdrawn');
    -- 5.3: the certified intake is one the firm's member started (no new row, so no count of intakes moves): the broker functions find it, and are told it is closed.
    UPDATE public.chamber_sessions SET started_by = agent WHERE id = pg_temp.id(CASE f WHEN 'a' THEN 'pa_cert' ELSE 'pb_cert' END);
    -- CRM-E1.5: a note on each account and a task on the owned one.
    INSERT INTO public.activities (firm_id, account_id, kind, body) VALUES (fid, acc1, 'note', 'Fixture note'), (fid, acc2, 'note', 'Fixture note');
    INSERT INTO public.activities (firm_id, account_id, kind, title, due_on, assignee_id) VALUES (fid, acc1, 'task', 'Fixture task', current_date, agent);
    -- CRM-A2.4a: a placement and its renewal, and a plan's renewal to delete, on the owned account; a plan's renewal on the unowned one.
    -- CRM-O1.3a: commission is recorded on a placement won from an opportunity, so this one is the owned account's search's, on its intake's quote.
    INSERT INTO public.placements (firm_id, account_id, peo_name, opportunity_id, quote_request_id)
    VALUES (fid, acc1, 'Fixture PEO', opp1, (SELECT q.id FROM public.quote_requests q WHERE q.session_id = pg_temp.id(CASE f WHEN 'a' THEN 'pa_cert' ELSE 'pb_cert' END) ORDER BY q.id LIMIT 1))
    RETURNING id INTO placement;
    INSERT INTO public.renewals (firm_id, account_id, kind, with_whom, renews_on, placement_id) VALUES (fid, acc1, 'peo_placement', 'Fixture PEO', current_date + 60, placement);
    -- CRM-O1.3a: the owned account's search belongs to the account's owner (so its owner may reopen it), and the placement has one payment of commission received.
    UPDATE public.opportunities SET owner_id = agent WHERE firm_id = fid AND account_id = acc1;
    INSERT INTO public.commission_payments (firm_id, account_id, placement_id, received_on, amount) VALUES (fid, acc1, placement, current_date, 100);
    INSERT INTO public.renewals (firm_id, account_id, kind, with_whom, renews_on) VALUES (fid, acc1, 'current_plan', 'Fixture carrier', current_date + 90), (fid, acc2, 'current_plan', 'Fixture carrier', current_date + 90);
    -- CRM-S3.7b: a label on the owned account, and a bulk change with its record.
    INSERT INTO public.labels (firm_id, name) VALUES (fid, 'Fixture label');
    INSERT INTO public.account_labels (firm_id, account_id, label_id) SELECT fid, acc1, l.id FROM public.labels l WHERE l.firm_id = fid;
    INSERT INTO public.bulk_changes (firm_id, action, undo_until) VALUES (fid, 'archive', now() + interval '10 minutes');
    INSERT INTO public.bulk_change_records (change_id, firm_id, record_type, account_id, before, after)
    SELECT c.id, fid, 'account', acc1, '{}', '{}' FROM public.bulk_changes c WHERE c.firm_id = fid;
    -- 7.7, N-3.2: a note on the owned account's search's comparison.
    INSERT INTO public.quote_comparison_notes (firm_id, opportunity_id, visibility, body) VALUES (fid, opp1, 'internal', 'Fixture comparison note');
    -- A quote the firm already had, on the same search.
    INSERT INTO public.brought_quotes (firm_id, opportunity_id, peo_name, kind) VALUES (fid, opp1, 'Fixture PEO', 'estimate');
    -- W-6: a request from a person at a PEO, which belongs to no firm.
    INSERT INTO public.peo_requests (name, email, peo_name) VALUES ('Fixture PEO contact', 'fixture@peo.example', 'Fixture PEO');
    -- Sendable: a contact of the firm's at a seeded PEO, a request for a market, and a licence on record.
    INSERT INTO public.firm_market_contacts (firm_id, peo_id, name, email) SELECT fid, p.id, 'Fixture contact', 'fixture@market.example' FROM public.peos p ORDER BY p.id LIMIT 1;
    -- The PEO portal (#87): each firm let one person in; the first firm's is the caller peo_underwriter.
    INSERT INTO public.peo_underwriters (firm_id, peo_id, email, user_id, joined_at, terms_version, terms_text)
    SELECT fid, p.id, CASE f WHEN 'a' THEN 'peo_underwriter@example.test' ELSE 'fixture-underwriter@peo.example' END, CASE f WHEN 'a' THEN pg_temp.id('peo_underwriter') END, now(), 'v', 'fixture'
    FROM public.peos p ORDER BY p.id LIMIT 1;
    INSERT INTO public.firm_market_contracts (firm_id, peo_id, contracted) SELECT fid, p.id, true FROM public.peos p ORDER BY p.id LIMIT 1;
    INSERT INTO public.market_requests (firm_id, name, line) VALUES (fid, 'Fixture Unlisted PEO', 'peo');
    INSERT INTO public.firm_licences (firm_id, state, line) VALUES (fid, 'TX', 'property_casualty');
    -- Templates (BR-3.5): the firm's own opening text for a follow-up.
    INSERT INTO public.firm_message_templates (firm_id, kind, body) VALUES (fid, 'follow_up', 'Fixture template');
    -- The client's comparison (BR-4.3): the firm's logo.
    INSERT INTO public.firm_logos (firm_id, logo) VALUES (fid, 'data:image/png;base64,iVBORw0KGgoAAAA');
    INSERT INTO public.firm_licence_records (firm_id, npn) VALUES (fid, '1234567');
    -- Import (CRM-X4.1): an import of the firm's, with one row.
    WITH i AS (INSERT INTO public.imports (firm_id, kind, file_name, total_rows) VALUES (fid, 'leads', 'fixture.csv', 1) RETURNING id, firm_id)
    INSERT INTO public.import_rows (import_id, firm_id, row_number, outcome, reason) SELECT i.id, i.firm_id, 2, 'failed', 'Fixture reason' FROM i;
    -- CRM-S1.2b: the owner's last opened record.
    INSERT INTO public.recent_records (firm_id, user_id, slot, kind, record_id) VALUES (fid, agent, 0, 'account', acc1::text);
    -- CRM-L1.3a: two leads, one owned by the firm's agent and one with none, a note on the owned one, and a label on it.
    INSERT INTO public.leads (firm_id, owner_id, name, source) VALUES (fid, agent, 'Fixture lead ' || f, 'added_by_hand');
    INSERT INTO public.leads (firm_id, name, source) VALUES (fid, 'Fixture unowned lead ' || f, 'added_by_hand');
    INSERT INTO public.activities (firm_id, lead_id, kind, body) SELECT fid, l.id, 'note', 'Fixture lead note' FROM public.leads l WHERE l.firm_id = fid AND l.owner_id = agent;
    INSERT INTO public.lead_labels (firm_id, lead_id, label_id) SELECT fid, l.id, b.id FROM public.leads l, public.labels b WHERE l.firm_id = fid AND l.owner_id = agent AND b.firm_id = fid;
    -- CRM-E1.2a: a conversation with each account's contact, each with one message.
    INSERT INTO public.conversations (firm_id, contact_id, reply_address)
    SELECT fid, c.id, 'c.fixture.' || substr(md5(c.id::text), 1, 16) FROM public.contacts c WHERE c.firm_id = fid;
    INSERT INTO public.conversation_messages (firm_id, conversation_id, direction, from_address, to_addresses, subject, body_text, message_id)
    SELECT fid, v.id, 'outbound', 'agent@example.test', ARRAY['c@example.test'], 'Fixture', 'Fixture mail', '<' || v.id || '@example.test>'
    FROM public.conversations v WHERE v.firm_id = fid;
    -- 6.6b: a bundle link on the firm's quote request (its issue is one more event on the quote request), a file of it in the bucket, and a guess
    -- that missed.
    INSERT INTO public.bundle_links (firm_id, quote_request_id, session_id, version, token_hash, folder, files, expires_at)
    SELECT fid, q.id, q.session_id, 1, encode(extensions.digest('fixture-' || f, 'sha256'), 'hex'), gen_random_uuid(), '[{"name": "packet.pdf", "what": "The packet"}]', now() + interval '30 days'
    FROM public.quote_requests q WHERE q.session_id = pg_temp.id(CASE f WHEN 'a' THEN 'pa_cert' ELSE 'pb_cert' END);
    INSERT INTO storage.objects (bucket_id, name)
    SELECT 'bundle-links', b.quote_request_id || '/' || b.folder || '/1-packet.pdf' FROM public.bundle_links b WHERE b.firm_id = fid;
    INSERT INTO public.bundle_link_misses (address_hash) VALUES (encode(extensions.digest('192.0.2.' || f, 'sha256'), 'hex'));
    -- CRM-E1.3: a file stored on each of those messages, and its bytes in the contact-mail bucket.
    INSERT INTO public.conversation_message_attachments (firm_id, message_id, provider_attachment_id, file_name, size_bytes, status, scan_verdict, storage_bucket, storage_path)
    SELECT fid, m.id, 'att-' || m.id, 'fixture.pdf', 1, 'stored', 'clean', 'contact-mail', fid || '/' || m.conversation_id || '/' || m.id || '/fixture.pdf'
    FROM public.conversation_messages m WHERE m.firm_id = fid;
    INSERT INTO storage.objects (bucket_id, name)
    SELECT 'contact-mail', a.storage_path FROM public.conversation_message_attachments a WHERE a.firm_id = fid;
    -- 6.3: a file link on each of those messages, naming a document of the firm's, and one download of it.
    INSERT INTO public.conversation_message_files (firm_id, message_id, n, document_id, file_name, token_hash, issued_at, expires_at)
    SELECT fid, m.id, 1, (SELECT d.id FROM public.documents d JOIN public.chamber_sessions s ON s.id = d.session_id WHERE s.firm_id = fid ORDER BY d.id LIMIT 1), 'fixture.xlsx',
           encode(extensions.digest('file-fixture-' || m.id, 'sha256'), 'hex'), now(), now() + interval '30 days'
    FROM public.conversation_messages m WHERE m.firm_id = fid;
    INSERT INTO public.conversation_file_downloads (firm_id, file_id) SELECT fid, f.id FROM public.conversation_message_files f WHERE f.firm_id = fid;
    -- 6.10: a registration of the firm's certified intake with a PEO, as a send writes it.
    INSERT INTO public.peos (name) SELECT 'Fixture PEO' WHERE NOT EXISTS (SELECT 1 FROM public.peos WHERE name = 'Fixture PEO');
    INSERT INTO public.peo_registrations (firm_id, peo_id, peo_name, fein, employer_name, employer_state, file_id, version)
    SELECT fid, p.id, p.name, '12345678' || CASE f WHEN 'a' THEN '1' ELSE '2' END, 'Fixture employer ' || f, 'NY', 'EAA-FIXTURE-' || upper(f), 1
    FROM public.peos p WHERE p.name = 'Fixture PEO';
    -- 5.13: the employer's ending of the firm's access to an intake (it names the intake and no answers).
    INSERT INTO public.intake_access_ends (firm_id, firm_name, session_id, ended_by) VALUES (fid, 'Fixture firm ' || f, gen_random_uuid(), gen_random_uuid());
    -- CRM-S4.3b: a merged-away account's pointer to the owned account.
    INSERT INTO public.merged_records (firm_id, kind, removed_id, kept_id, removed_name) VALUES (fid, 'account', gen_random_uuid(), acc1, 'Fixture merged account');
  END LOOP;
END $$;

-- ---------- 1. the matrix ----------
-- Rows each caller sees of each source. A missing caller key means 0; "all" means every row there is. Every
-- source must hold at least one row, or the check would prove nothing.
CREATE TEMP TABLE matrix (src text PRIMARY KEY, expect jsonb NOT NULL, firm_rows jsonb);
GRANT SELECT ON matrix TO anon, authenticated, service_role;
-- A table that holds a firm's data says how many rows each of the two firms has, in firm_rows. For it, the members of
-- Edgar Allan Advisory (advisor, admin, agent_2, lead_1: "A") see exactly the first firm's rows and the second firm's
-- members (agent_b, owner_b: "B") exactly the second's, unless expect says otherwise for one of them. Nobody else, the
-- platform admin and a former member included, sees a row of either unless expect names them.
INSERT INTO matrix VALUES
  -- Guest A sees its open and expired drafts, not the archived or revoked ones.
  ('public.chamber_sessions',                           '{"guest_a":2,"guest_b":1,"prospect_a":2,"prospect_b":2}', '{"A":7,"B":3}'),
  ('public.chamber_certifications',                     '{"prospect_a":1,"prospect_b":1}', '{"A":1,"B":1}'),
  ('public.documents',                                  '{"guest_a":2,"guest_b":1,"prospect_a":1,"prospect_b":1}', '{"A":5,"B":1}'),
  ('storage.objects WHERE bucket_id = ''documents''',   '{"guest_a":2,"guest_b":1,"prospect_a":1,"prospect_b":1}', '{"A":6,"B":1}'),
  -- A prospect reads one stored Manuscript: their final one (the latest version, built from their current
  -- certification; prospect_final_manuscript). Every other file in the bucket is the firm's members'.
  ('storage.objects WHERE bucket_id = ''manuscripts''', '{"prospect_a":1,"prospect_b":1}', '{"A":1,"B":1}'),
  -- Uploads whose malware scan hasn't passed (20261104130000): the service role's alone.
  ('storage.objects WHERE bucket_id = ''quarantine''',  '{}', NULL),
  -- PEO mail attachments: a firm's members read the ones recorded as stored on their own firm's quote requests; nobody else reads any.
  ('storage.objects WHERE bucket_id = ''peo-mail''',     '{}', '{"A":1,"B":1}'),
  ('storage.buckets',                                   '{}', NULL),
  -- Everyone sees their own profile (the advisor's account behind a guest token is still that account); a firm's
  -- members also see the profiles of its current members and of the owners of its intakes, no one else's.
  ('public.profiles',                                   '{"guest_a":1,"guest_b":1,"prospect_a":1,"prospect_b":1,"advisor_as_guest":1,"platform_admin":1,"peo_underwriter":1,"former_agent":1,"suspended_agent":1}', '{"A":7,"B":3}'),
  ('public.user_roles',                                 '{"advisor":1,"admin":1,"advisor_as_guest":1,"agent_b":1,"platform_admin":1,"former_agent":1,"suspended_agent":1}', NULL),
  ('public.intake_consents',                            '{"guest_a":1,"guest_b":1,"prospect_a":1,"prospect_b":1}', '{"A":3,"B":1}'),
  ('public.submission_workflow',                        '{}', '{"A":7,"B":3}'),
  ('public.submission_status_history',                  '{}', '{"A":11,"B":8}'),
  ('public.advisor_notes',                              '{}', '{"A":1,"B":1}'),
  ('public.advisor_field_reviews',                      '{}', '{"A":1,"B":1}'),
  ('public.advisor_review_events',                      '{}', '{"A":1,"B":1}'),
  ('public.manuscript_versions',                        '{}', '{"A":1,"B":1}'),
  -- Who added, removed, renamed or re-categorised each document, and when: the firm's members' audit trail.
  ('public.document_events',                            '{}', '{"A":5,"B":1}'),
  -- What advisors asked prospects for (20261105090000): the prospect reads their own open request only through
  -- prospect_information_request(), never the table.
  ('public.information_requests',                       '{}', '{"A":1,"B":1}'),
  -- Which PEOs each submission went to and what they answered (20261110090000), with every change: the firm's
  -- members' alone. The prospect never sees a quote request, even on their own submission.
  -- Which PEOs each employer authorized (M-1.1, 20261122100000): the employer reads their own and the firm's members theirs; one each here.
  ('public.peo_authorizations',                         '{"prospect_a":1,"prospect_b":1}', '{"A":1,"B":1}'),
  ('public.quote_requests',                             '{}', '{"A":1,"B":1}'),
  ('public.quote_request_events',                       '{}', '{"A":7,"B":7}'),
  ('public.quote_request_notes',                        '{}', '{"A":1,"B":1}'),
  -- What a PEO quoted on a quote request (7.2, N-2.1, 20261124140000): the firm's members' alone, one quote each here. The prospect never sees a quote.
  ('public.quotes',                                     '{}', '{"A":1,"B":1}'),
  ('public.quote_request_addresses',                    '{}', '{"A":2,"B":2}'),
  -- Mail on a quote request reaches the firm's members, and so does held mail addressed to their firm (CRM-P2.1c): one of each for
  -- each firm here. Held mail that matches no firm (one here) is read by nobody, platform admins included (D-16); they see only a
  -- File ID and a PEO, through admin_held_mail(). The prospect reads none.
  ('public.quote_request_messages',                     '{}', '{"A":2,"B":2}'),
  ('public.quote_request_messages WHERE quote_request_id IS NULL', '{}', '{"A":1,"B":1}'),
  ('public.quote_request_message_attachments',          '{}', '{"A":2,"B":2}'),
  ('public.quote_request_thread_reads',                 '{}', '{"A":1,"B":1}'),
  -- A broker's connected mailbox (20261113090000): the encrypted token. Nobody reads it through the API, admins included;
  -- the broker learns only whether it is connected, through my_mailbox().
  ('public.broker_mailboxes',                           '{}', NULL),
  -- Who may get the advisor role without an admin (20261113100000), and the log of grants: admins' alone.
  ('public.allowed_organisations',                      '{"admin":"all","platform_admin":"all"}', NULL),
  ('public.advisor_role_events',                        '{"admin":"all","platform_admin":"all"}', NULL),
  -- The pilot funnel's steps (20261105092000): read only through advisor_intake_funnel(), as counts.
  ('public.intake_milestones',                          '{}', NULL),
  -- Who refers employers, by the code in their link (20261106100000): each firm's own (CRM-P2.1c), read by its members and
  -- written only through advisor_add_referral_partner() and advisor_update_referral_partner(). The first firm has one, the second two.
  ('public.referral_partners',                          '{}', '{"A":1,"B":2}'),
  -- PEOs and their requirement profiles (20261115090000) are the platform's, the same for every firm: advisors read the PEOs,
  -- the published version (one here) and its contacts; drafts are the admin's. Prospects, guests included, read none of
  -- these tables (a version names people at the PEO and admins): peo_catalog() is their only way in, checked in part 4.
  -- Signed-out callers read nothing: public pages never name a PEO. They hold no firm's data, so a platform admin reads
  -- them and an advisor of either firm does.
  ('public.peos',                                       '{"advisor":"all","admin":"all","agent_b":"all","platform_admin":"all","former_agent":"all","suspended_agent":"all"}', NULL),
  ('public.peo_profile_versions',                       '{"advisor":1,"admin":"all","agent_b":1,"platform_admin":"all","former_agent":1,"suspended_agent":1}', NULL),
  ('public.peo_contacts',                               '{"advisor":"all","admin":"all","agent_b":"all","platform_admin":"all","former_agent":"all","suspended_agent":"all"}', NULL),
  -- PEO template workbooks (20261115140000): advisors read the records; anyone signed in reads a clean one's file
  -- (a PEO's blank form, filled in the reader's browser), nobody signed out.
  ('public.peo_census_templates',                       '{"advisor":"all","admin":"all","agent_b":"all","platform_admin":"all","former_agent":"all","suspended_agent":"all"}', NULL),
  ('storage.objects WHERE bucket_id = ''peo-templates''', '{"guest_a":"all","guest_b":"all","prospect_a":"all","prospect_b":"all","advisor":"all","admin":"all","advisor_as_guest":"all","agent_2":"all","lead_1":"all","agent_b":"all","owner_b":"all","platform_admin":"all","peo_underwriter":"all","former_agent":"all","suspended_agent":"all"}', NULL),
  -- Firms, their teams and dated memberships (20261116090000): a current member reads their own firm and its teams, and
  -- their own membership; nobody else, prospects, guests and platform admins included.
  ('public.firms',                                      '{"advisor":1,"admin":1,"agent_2":1,"lead_1":1,"agent_b":1,"owner_b":1}', NULL),
  ('public.firm_teams',                                 '{"advisor":1,"admin":1,"agent_2":1,"lead_1":1,"agent_b":1,"owner_b":1}', NULL),
  ('public.firm_memberships',                           '{"advisor":1,"admin":1,"agent_2":1,"lead_1":1,"agent_b":1,"owner_b":1}', NULL),
  -- The record of who did what (20261116160001): a firm's current owners read their own firm's entries, nobody else, platform
  -- admins and agents included (the two-firm probe below and firm_activity.sql prove the firms apart).
  ('public.firm_activity',                              '{"advisor":0,"admin":8,"agent_2":0,"lead_1":0,"agent_b":0,"owner_b":3,"advisor_pw_mfa":0}', NULL),
  -- Invitations to join a firm (20261116190000): nobody reads them through the API, owners included; an owner reaches
  -- the pending ones through firm_pending_invitations(), and the token's hash is never returned (supabase/tests/firm_invitations.sql).
  ('public.firm_invitations',                           '{}', NULL),
  -- The invitation of a broker-started intake to its employer (20261123120000): nobody reads it through the API, firm members included; they read where it stands through
  -- intake_invite_status(), and the link's hash is never returned (supabase/tests/broker_intake.sql).
  ('public.intake_invitations',                         '{}', NULL),
  -- The organisations a firm lists, and the requests to join it (CRM-P1.4, 20261118100000): closed to the API, owners included; an owner
  -- reads and changes them through functions that check ownership (supabase/tests/join_by_organisation.sql).
  ('public.firm_organisations',                         '{}', NULL),
  ('public.join_requests',                              '{}', NULL),
  -- The platform's record of each suspension and its reason (20261116230000): nobody reads it through the API, firm owners and
  -- platform admins included; admins reach it through admin_firm_states().
  ('public.firm_suspensions',                           '{}', NULL),
  -- The platform's record of requests to close a firm (CRM-P1.7): nobody reads it through the API; admins reach it through admin_firm_states().
  ('public.firm_closures',                              '{}', NULL),
  -- The platform's record of each time Nevermore looked at a firm (CRM-P2.4): who, why, when. Nobody reads it through the API, the firm's
  -- owners and platform admins included; admins reach it through admin_support_sessions() and an owner reads the reasons, never who, through
  -- firm_support_sessions().
  ('public.support_sessions',                           '{}', NULL),
  -- A firm's suspended members (CRM-P1.5): closed to the API; an owner reads them through firm_members() (supabase/tests/firm_members.sql).
  ('public.firm_member_suspensions',                    '{}', NULL),
  ('public.intake_lifecycle_events',                    '{}', '{"A":3,"B":1}'),
  ('public.intake_deletions',                           '{}', '{"A":1,"B":1}'),
  -- Monitoring is the platform admin's: advisors don't need failure codes, routes or account ids.
  ('public.ops_events',                                 '{"admin":"all","platform_admin":"all"}', NULL),
  ('public.ops_alerts',                                 '{"admin":"all","platform_admin":"all"}', NULL),
  -- AI call records (US-2.4a) are for a firm's members investigating its intake.
  ('public.ai_extraction_events',                       '{"admin":2,"platform_admin":1}', '{"A":1,"B":1}'),
  -- Reached only through SECURITY DEFINER functions, by nobody directly.
  ('public.outbox_events',                              '{}', NULL),
  -- The File ID sequence (20261104110000): taken by the certification trigger, read by nobody.
  ('public.submission_reference_counters',              '{}', NULL),
  ('public.email_delivery_events',                      '{}', NULL),
  ('public.email_suppressions',                         '{}', NULL),
  ('public.ai_request_log',                             '{}', NULL),
  ('public.ai_ip_log',                                  '{}', NULL),
  ('public.ai_global_usage',                            '{}', NULL);

-- ---- CRM-S3.1b with S3.4b: column choices and saved views (20261117120000) ----
-- Nobody reads either through the API, their own rows included: a current member reaches their own and the firm's shared
-- views and their own columns only through the functions (supabase/tests/table_settings.sql). The two-firm probe below proves
-- the firms apart; the function probes in 4e prove the functions do.
INSERT INTO matrix VALUES
  ('public.saved_views',                                '{}', NULL),
  ('public.table_preferences',                          '{}', NULL);

-- ---- CRM-S5.2: the history of a record (20261118130000) ----
-- Closed to the API, a member reads it through record_history_list() (supabase/tests/record_history.sql); the referral partners the
-- fixtures make are what writes its rows, through the trigger.
INSERT INTO matrix VALUES
  ('public.record_history',                             '{}', NULL);

-- ---- CRM-Q1.1a: accounts, contacts and opportunities (20261119100000) ----
-- Read by level through can_see_firm_record, a contact and an opportunity by their account's (supabase/tests/crm_records.sql); written by nobody through
-- the API. Each firm has two of each, one on an account with an owner and one on an account with none: the first firm's members see both, the second's
-- agent only the owned account's and its owner both.
INSERT INTO matrix VALUES
  ('public.accounts',                                   '{"agent_b":1}', '{"A":2,"B":2}'),
  ('public.contacts',                                   '{"agent_b":1}', '{"A":2,"B":2}'),
  ('public.opportunities',                              '{"agent_b":1}', '{"A":2,"B":2}');

-- ---- CRM-E1.5: calls, notes and tasks (20261119180000) ----
-- Read by whoever may see their account (supabase/tests/calls_notes_tasks.sql); written by nobody through the API. Each firm has a note on each account and a
-- task on the owned one, and a note on the owned lead (CRM-L1.3a): the first firm's members see all four, the second's agent the three on what they own.
INSERT INTO matrix VALUES
  ('public.activities',                                 '{"agent_b":3}', '{"A":4,"B":4}');

-- ---- CRM-A2.4a: placements and renewals (20261120110000) ----
-- Read by whoever may see their account (supabase/tests/placements_renewals.sql); written by nobody through the API. Each firm has a placement and two renewals
-- on the owned account and a renewal on the unowned one: the first firm's members see all of them, the second's agent only those of the owned account.
INSERT INTO matrix VALUES
  ('public.placements',                                 '{"agent_b":1}', '{"A":1,"B":1}'),
  ('public.renewals',                                   '{"agent_b":2}', '{"A":3,"B":3}');
-- ---- CRM-O1.3a: commission payments (20261120121000) ----
-- Seen only by the firm: read by whoever may see their account (supabase/tests/won_lost_commission.sql); written by nobody through the API. Each firm has one on the
-- owned account's placement: the first firm's members see it, the second's agent (who owns that account) and its owner too.
INSERT INTO matrix VALUES
  ('public.commission_payments',                        '{"agent_b":1}', '{"A":1,"B":1}');
-- ---- CRM-S3.7b: labels and bulk changes (20261119210000) ----
-- Closed to the API: a member reaches them through the bulk functions only (supabase/tests/bulk_changes.sql); each firm has one of each.
INSERT INTO matrix VALUES
  ('public.labels',                                     '{}', NULL),
  ('public.account_labels',                             '{}', NULL),
  ('public.bulk_changes',                               '{}', NULL),
  ('public.bulk_change_records',                        '{}', NULL);
-- The broker's notes on a comparison of quotes (7.7, N-3.2, 20261125110000): closed to the API, read through opportunity_quote_comparison by whoever may see the
-- opportunity's account and written through add_comparison_note (supabase/tests/quote_comparison.sql).
INSERT INTO matrix VALUES
  ('public.quote_comparison_notes',                     '{}', NULL);
-- Quotes a firm already had (20261224120000): closed to the API, read through brought_quotes_list by whoever may see the opportunity's account and written through
-- save_brought_quote and remove_brought_quote (supabase/tests/brought_quotes.sql).
INSERT INTO matrix VALUES
  ('public.brought_quotes',                             '{}', NULL);
-- PEO requests (W-6, 20261210090000): what a person at a PEO wrote on the public /peos page. Closed to the API; written by request_peo_listing for the service role and
-- read by a platform admin through peo_requests_list (supabase/tests/peo_requests.sql). It belongs to no firm.
INSERT INTO matrix VALUES
  ('public.peo_requests',                               '{}', NULL);
-- Sendable (BR-1.3, BR-1.4, BR-2.2, 20261127090000): a firm's contacts at markets, its requests for a market and its licences on record. All closed to the
-- API: a member reads their firm's through firm_market_contacts_list, firm_market_requests and firm_licence_record, and writes through the functions beside
-- them (supabase/tests/sendable.sql).
INSERT INTO matrix VALUES
  ('public.firm_market_contacts',                       '{}', NULL),
  ('public.market_requests',                            '{}', NULL),
  ('public.firm_licences',                              '{}', NULL),
  ('public.firm_licence_records',                       '{}', NULL);
-- Templates (BR-3.5, 20261203090000): closed to the API; read through firm_message_templates, written by an owner through set_firm_message_template.
INSERT INTO matrix VALUES
  ('public.firm_message_templates',                     '{}', NULL);
-- The employer's side of the quotes (#85, 20261226090000): closed to the API; the employer reads through my_quotes and chooses through choose_quote, a member shares through share_quotes_with_client.
INSERT INTO matrix VALUES
  ('public.client_quote_shares',                        '{"service":0}', NULL),
  ('public.client_quote_choices',                       '{"service":0}', NULL);
-- The PEO portal (#87, 20261226100000): closed to the API; a member reads through peo_underwriters_list, an underwriter through peo_portal_home and peo_portal_open.
INSERT INTO matrix VALUES
  ('public.peo_underwriters',                           '{"service":0}', NULL);
-- Contracts (Q-1.3, 20261224100000): closed to the API; read through firm_market_contracts_list, written by an owner through set_firm_market_contract.
INSERT INTO matrix VALUES
  ('public.firm_market_contracts',                      '{}', NULL);
-- The client's comparison (BR-4.3, 20261224090000): closed to the API; read through firm_client_comparison, written by an owner through set_firm_logo.
INSERT INTO matrix VALUES
  ('public.firm_logos',                                 '{}', NULL);
-- A person's own settings for the daily summary (BR-3.3, 20261129090000): closed to the API, read and changed through functions about the caller only
-- (supabase/tests/daily_summary.sql). The first firm's advisor has a row.
INSERT INTO public.member_settings (user_id, time_zone) VALUES (pg_temp.id('advisor'), 'America/Chicago');
-- Import (CRM-X4.1, 20261130090000): closed to the API; an owner or a lead reads the firm's through imports_list and import_problems (supabase/tests/import.sql).
INSERT INTO matrix VALUES
  ('public.imports',                                    '{}', NULL),
  ('public.import_rows',                                '{}', NULL);
INSERT INTO matrix VALUES
  ('public.member_settings',                            '{}', NULL);
-- ---- CRM-L1.3a: leads (20261121090000) ----
-- Read by level through can_see_firm_record (supabase/tests/leads.sql), written by nobody through the API. Each firm has two, one owned by its agent and one
-- with no owner: the first firm's members see both, the second's agent only their own and its owner both. Labels on leads are closed to the API.
INSERT INTO matrix VALUES
  ('public.leads',                                      '{"agent_b":1}', '{"A":2,"B":2}'),
  ('public.lead_labels',                                '{}', NULL);
-- ---- CRM-E1.2a: conversations with contacts and leads (20261122090000) ----
-- Read by the level rule as calls, notes and tasks are (supabase/tests/conversations.sql), written by no API role. Each firm has one with each account's
-- contact, each with a message: the first firm's members see both, the second's agent the one on the account they own and its owner both.
INSERT INTO matrix VALUES
  ('public.conversations',                              '{"agent_b":1}', '{"A":2,"B":2}'),
  ('public.conversation_messages',                      '{"agent_b":1}', '{"A":2,"B":2}');
-- ---- 6.6b: the bundle link (20261122110000) ----
-- Closed to the API, the service role included: issued and revoked through functions, opened by the edge function through two functions
-- (supabase/tests/bundle_links.sql). A link's files are stored by a firm's member under its own quote request and read by nobody through the API.
INSERT INTO matrix VALUES
  ('public.bundle_links',                               '{"service":0}', NULL),
  ('public.bundle_link_misses',                         '{"service":0}', NULL),
  ('storage.objects WHERE bucket_id = ''bundle-links''', '{}', NULL);
-- ---- CRM-E1.3: replies come back (20261122130000) ----
-- A received message's files, and their bytes in the contact-mail bucket: read by whoever reads the message (supabase/tests/conversation_replies.sql), written
-- by no API role. Each firm's two fixture messages carry one stored file each: as for the messages, the second firm's agent reads the one they may see.
INSERT INTO matrix VALUES
  ('public.conversation_message_attachments',           '{"agent_b":1}', '{"A":2,"B":2}'),
  ('storage.objects WHERE bucket_id = ''contact-mail''', '{"agent_b":1}', '{"A":2,"B":2}');
-- ---- 6.3 CRM-E1.2b: file links on contact mail (20261122160000) ----
-- Closed to the API, the service role included: written by send_conversation_message and claim_conversation_mail, opened by the edge function message-file
-- through conversation_file_open (supabase/tests/conversation_files.sql).
INSERT INTO matrix VALUES
  ('public.conversation_message_files',                 '{"service":0}', NULL),
  ('public.conversation_file_downloads',                '{"service":0}', NULL);
-- ---- 5.13 CRM-P2.5: the employer ends a firm's access (20261123200000) ----
-- Closed to the API, the service role included: written by employer_end_firm_access (supabase/tests/employer_ends_access.sql).
INSERT INTO matrix VALUES
  ('public.intake_access_ends',                         '{"service":0}', NULL);
-- ---- 6.10 Q-2.1: the registration record (20261122200000) ----
-- Closed to the API, the service role included: written by a send (register_peo_send), read through peo_registration_statement (the firm's own) and
-- peo_registered_elsewhere (no firm named) (supabase/tests/peo_registrations.sql).
INSERT INTO matrix VALUES
  ('public.peo_registrations',                          '{"service":0}', NULL);
-- ---- CRM-S1.2b: search in the database (20261119230000) ----
-- Each person's last opened records. Closed to the API, the service role included (no grant: it would bypass row security), a member reads their own through my_recent_records() (supabase/tests/search_everywhere.sql).
INSERT INTO matrix VALUES
  ('public.recent_records',                             '{"service":0}', NULL);
-- ---- CRM-S4.3b: merging (20261121100000) ----
-- Where a merged-away account or contact went. Closed to the API: resolve_merged_record reads it for someone who may see the kept record (supabase/tests/merge_records.sql); each firm has one.
INSERT INTO matrix VALUES
  ('public.merged_records',                             '{}', NULL);

CREATE FUNCTION pg_temp.matrix_callers() RETURNS text[] LANGUAGE sql AS $$
  SELECT ARRAY['signed_out', 'guest_a', 'guest_b', 'prospect_a', 'prospect_b', 'advisor', 'admin', 'advisor_as_guest',
               'agent_2', 'lead_1', 'agent_b', 'owner_b', 'platform_admin', 'former_agent', 'suspended_agent', 'peo_underwriter', 'advisor_pw', 'advisor_pw_mfa', 'service']
$$;

DO $$
DECLARE
  m record;
  who text;
  total bigint;
  want bigint;
  seen bigint;
  token text;
  expect jsonb;
  cases integer := 0;
  wrong text := '';
BEGIN
  FOR m IN SELECT * FROM matrix ORDER BY src LOOP
    RESET ROLE;
    total := pg_temp.visible(m.src);
    IF total = 0 THEN RAISE EXCEPTION 'FAIL: % holds no rows, so the matrix proves nothing for it', m.src; END IF;
    IF m.firm_rows IS NOT NULL AND (LEAST((m.firm_rows ->> 'A')::bigint, (m.firm_rows ->> 'B')::bigint) < 1) THEN
      RAISE EXCEPTION 'FAIL: % holds no rows of one of the two firms, so the matrix proves nothing for it', m.src;
    END IF;
    expect := CASE WHEN m.firm_rows IS NULL THEN '{}'::jsonb
      ELSE '{"advisor":"A","admin":"A","agent_2":"A","lead_1":"A","agent_b":"B","owner_b":"B"}'::jsonb END || m.expect;
    FOREACH who IN ARRAY pg_temp.matrix_callers() LOOP
      token := CASE
        -- The advisor with a second factor is the advisor; without one they are a signed-in person with no role and no
        -- firm: their own profile and role row, and the PEO template workbooks everyone signed in reads.
        WHEN who = 'advisor_pw_mfa' THEN expect ->> 'advisor'
        WHEN who = 'advisor_pw' THEN CASE WHEN m.src IN ('public.profiles', 'public.user_roles') THEN '1'
                                          WHEN m.src LIKE '%peo-templates%' THEN 'all' ELSE '0' END
        ELSE expect ->> who
      END;
      want := CASE
        WHEN who = 'service' THEN COALESCE((expect ->> 'service')::bigint, total)  -- the service role bypasses row security, unless the table is not granted to it (then the matrix says "service":0)
        WHEN token = 'all' THEN total
        WHEN token IN ('A', 'B') THEN (m.firm_rows ->> token)::bigint
        ELSE COALESCE(token::bigint, 0)
      END;
      PERFORM pg_temp.become(who);
      seen := pg_temp.visible(m.src);
      RESET ROLE;
      IF seen <> want THEN
        wrong := wrong || format(E'\n  %s sees %s row(s) of %s, expected %s', who, seen, m.src, want);
      END IF;
      cases := cases + 1;
    END LOOP;
  END LOOP;
  IF wrong <> '' THEN RAISE EXCEPTION 'FAIL: the matrix is wrong for:%', wrong; END IF;
  PERFORM set_config('request.jwt.claims', '', false);
  RAISE NOTICE 'data_isolation: % matrix cases passed', cases;
END $$;

-- ---------- 2. someone else's intake ----------
-- Each intake is attacked by everyone who doesn't own it, by its id: with their own token, or none.
DO $$
DECLARE
  t record;
  who text;
  me uuid;
  cases integer := 0;
BEGIN
  FOR t IN
    SELECT * FROM (VALUES
      ('guest_a', 'ga_open', 'census.csv', 'a'),
      ('guest_b', 'gb_open', 'roster.xlsx', 'a'),
      ('prospect_a', 'pa_cert', 'benefits.pdf', 'a'),
      ('prospect_b', 'pb_cert', 'payroll.csv', 'b')
    ) AS v(owner, intake, file, firm)
  LOOP
    DECLARE
      owner_id constant uuid := pg_temp.id(t.owner);
      sid constant uuid := pg_temp.id(t.intake);
      path constant text := owner_id || '/' || sid || '/' || t.file;
      doc uuid;
    BEGIN
      SELECT d.id INTO doc FROM public.documents d WHERE d.session_id = sid;

      FOR who IN SELECT pg_temp.outsiders(t.owner, t.firm) LOOP
        me := CASE WHEN who = 'signed_out' THEN NULL ELSE pg_temp.id(CASE WHEN who = 'advisor_as_guest' THEN 'advisor' ELSE who END) END;
        PERFORM pg_temp.become(who);

        -- Nothing of it reads: the row (answers, conversation, provenance), its documents and files, its
        -- certification, its owner's agreement.
        IF pg_temp.visible(format('public.chamber_sessions WHERE id = %L', sid)) <> 0
           OR pg_temp.visible(format('public.chamber_sessions WHERE id = %L AND transcript IS NOT NULL AND field_provenance IS NOT NULL', sid)) <> 0 THEN
          RAISE EXCEPTION 'FAIL: % can read %''s intake by its id', who, t.owner;
        END IF;
        IF pg_temp.visible(format('public.documents WHERE session_id = %L OR id = %L', sid, doc)) <> 0 THEN
          RAISE EXCEPTION 'FAIL: % can read %''s documents', who, t.owner;
        END IF;
        IF pg_temp.visible(format('storage.objects WHERE name LIKE %L', '%' || sid || '%')) <> 0 THEN
          RAISE EXCEPTION 'FAIL: % can read (and so sign a link to) a file stored under %''s intake', who, t.owner;
        END IF;
        IF pg_temp.visible(format('public.chamber_certifications WHERE session_id = %L', sid)) <> 0
           OR pg_temp.visible(format('public.intake_consents WHERE user_id = %L', owner_id)) <> 0
           OR pg_temp.visible(format('public.profiles WHERE user_id = %L', owner_id)) <> 0 THEN
          RAISE EXCEPTION 'FAIL: % can read %''s certification, consent or profile', who, t.owner;
        END IF;

        -- Nothing of it changes.
        PERFORM pg_temp.changes_nothing(format('UPDATE public.chamber_sessions SET chamber_data = %L WHERE id = %L', '{"company_name":"Hijacked"}', sid), who || ' changed ' || t.owner || '''s answers');
        PERFORM pg_temp.changes_nothing(format('UPDATE public.chamber_sessions SET transcript = %L, field_provenance = %L WHERE id = %L', '[]', '{}', sid), who || ' changed ' || t.owner || '''s conversation');
        PERFORM pg_temp.changes_nothing(format('UPDATE public.chamber_sessions SET user_id = %L WHERE id = %L', COALESCE(me, gen_random_uuid()), sid), who || ' took ' || t.owner || '''s intake');
        PERFORM pg_temp.changes_nothing(format('DELETE FROM public.chamber_sessions WHERE id = %L', sid), who || ' deleted ' || t.owner || '''s intake');
        PERFORM pg_temp.changes_nothing(format('UPDATE public.documents SET status = %L, category = %L WHERE id = %L', 'extracted', 'other', doc), who || ' changed ' || t.owner || '''s document');
        PERFORM pg_temp.changes_nothing(format('DELETE FROM public.documents WHERE id = %L', doc), who || ' deleted ' || t.owner || '''s document');
        PERFORM pg_temp.changes_nothing(format('UPDATE storage.objects SET name = name || %L WHERE name = %L', '.moved', path), who || ' moved ' || t.owner || '''s file');
        PERFORM pg_temp.changes_nothing(format('DELETE FROM storage.objects WHERE name = %L', path), who || ' deleted ' || t.owner || '''s file');
        PERFORM pg_temp.changes_nothing(format('UPDATE public.chamber_certifications SET signer_name = %L WHERE session_id = %L', 'Forged', sid), who || ' changed ' || t.owner || '''s certification');
        PERFORM pg_temp.changes_nothing(format('UPDATE public.profiles SET contact_name = %L WHERE user_id = %L', 'Forged', owner_id), who || ' changed ' || t.owner || '''s profile');

        -- Nothing attaches to it: no document row (in their own name or the owner's) and no stored file
        -- (in their own folder or the owner's).
        PERFORM pg_temp.refused(format('INSERT INTO public.documents (user_id, session_id, file_name, file_size, storage_path) VALUES (%L, %L, %L, %L, %L)',
          COALESCE(me, gen_random_uuid()), sid, 'x.csv', '1 KB', COALESCE(me::text, 'anon') || '/' || sid || '/x.csv'), who || ' attached a document to ' || t.owner || '''s intake');
        PERFORM pg_temp.refused(format('INSERT INTO public.documents (user_id, session_id, file_name, file_size, storage_path) VALUES (%L, %L, %L, %L, %L)',
          owner_id, sid, 'x.csv', '1 KB', owner_id || '/' || sid || '/x.csv'), who || ' attached a document in ' || t.owner || '''s name');
        PERFORM pg_temp.refused(format('INSERT INTO storage.objects (bucket_id, name) VALUES (%L, %L)', 'documents', COALESCE(me::text, 'anon') || '/' || sid || '/x.csv'), who || ' stored a file under ' || t.owner || '''s intake');
        PERFORM pg_temp.refused(format('INSERT INTO storage.objects (bucket_id, name) VALUES (%L, %L)', 'documents', owner_id || '/' || sid || '/x.csv'), who || ' stored a file in ' || t.owner || '''s folder');
        PERFORM pg_temp.refused(format('INSERT INTO public.intake_consents (user_id, consent_version, consent_text) VALUES (%L, %L, %L)', owner_id, 'forged', 'x'), who || ' recorded a consent for ' || t.owner);

        -- The functions that act on an intake by its id say nothing about it.
        IF who = 'signed_out' THEN
          PERFORM pg_temp.expect(format('SELECT public.archive_chamber_session(%L)', sid), '42501', 'a signed-out archive');
          PERFORM pg_temp.expect(format('SELECT public.prospect_submission_status(%L)', sid), '42501', 'a signed-out status read');
        ELSE
          PERFORM pg_temp.expect(format('SELECT public.archive_chamber_session(%L)', sid), 'PT404', who || ' archiving ' || t.owner || '''s intake');
          IF public.prospect_submission_status(sid) IS NOT NULL THEN RAISE EXCEPTION 'FAIL: % read %''s pipeline status', who, t.owner; END IF;
          IF public.current_intake_consent_id(owner_id) IS NOT NULL THEN RAISE EXCEPTION 'FAIL: % read %''s consent', who, t.owner; END IF;
        END IF;
        cases := cases + 1;
      END LOOP;

      -- Positive controls: the owner can do what the others couldn't (rolled back), so the refusals
      -- above are row security at work, not a broken table.
      PERFORM pg_temp.become(t.owner);
      IF pg_temp.visible(format('public.chamber_sessions WHERE id = %L AND transcript IS NOT NULL', sid)) <> 1
         OR pg_temp.visible(format('public.documents WHERE session_id = %L', sid)) <> 1
         OR pg_temp.visible(format('storage.objects WHERE name = %L', path)) <> 1 THEN
        RAISE EXCEPTION 'FAIL: % can''t read their own intake, document or file', t.owner;
      END IF;
      PERFORM pg_temp.expect(format('UPDATE public.chamber_sessions SET chosen_peo = %L WHERE id = %L', 'A PEO', sid), 'rows:1', t.owner || ' saving their own intake');
      PERFORM pg_temp.expect(format('UPDATE public.documents SET category = %L WHERE id = %L', 'other', doc), 'rows:1', t.owner || ' changing their own document');
      -- Not even the owner stores a file directly: document-upload checks its bytes and stores it (20261104130000).
      PERFORM pg_temp.expect(format('INSERT INTO storage.objects (bucket_id, name) VALUES (%L, %L)', 'documents', owner_id || '/' || sid || '/new.csv'), '42501', t.owner || ' storing a file directly');
      PERFORM pg_temp.expect(format('INSERT INTO public.documents (user_id, session_id, file_name, file_size, storage_path) VALUES (%L, %L, %L, %L, %L)',
        owner_id, sid, 'new.csv', '1 KB', owner_id || '/' || sid || '/new.csv'), 'rows:1', t.owner || ' adding a document');
      -- A certified intake keeps the file it was certified with, for the advisor (20261104112000); removing the
      -- document still succeeds for its owner. Any other file of theirs they can remove.
      PERFORM pg_temp.expect(format('DELETE FROM storage.objects WHERE name = %L', path),
        CASE WHEN t.intake IN ('pa_cert', 'pb_cert') THEN 'rows:0' ELSE 'rows:1' END, t.owner || ' removing their own file');
      RESET ROLE;
    END;
  END LOOP;

  -- The planted file in guest B's folder under guest A's intake belongs to neither.
  FOREACH who IN ARRAY ARRAY['guest_a', 'guest_b'] LOOP
    PERFORM pg_temp.become(who);
    IF pg_temp.visible(format('storage.objects WHERE name LIKE %L', '%/planted.csv')) <> 0 THEN
      RAISE EXCEPTION 'FAIL: % can read a file planted across folders', who;
    END IF;
  END LOOP;

  -- A guest reporting a failure can't tie it to someone else's intake; its own sticks.
  PERFORM pg_temp.become('guest_b');
  IF NOT public.report_client_event('upload_failed', 'probe', NULL, '/start', pg_temp.id('ga_open')) THEN RAISE EXCEPTION 'setup: report dropped'; END IF;
  IF NOT public.report_client_event('upload_failed', 'own', NULL, '/start', pg_temp.id('gb_open')) THEN RAISE EXCEPTION 'setup: report dropped'; END IF;
  RESET ROLE;
  IF (SELECT session_id FROM public.ops_events WHERE code = 'probe') IS NOT NULL
     OR (SELECT session_id FROM public.ops_events WHERE code = 'own') IS DISTINCT FROM pg_temp.id('gb_open') THEN
    RAISE EXCEPTION 'FAIL: a report kept a session id the reporter can''t see, or dropped its own';
  END IF;
  DELETE FROM public.ops_events WHERE code IN ('probe', 'own');

  PERFORM set_config('request.jwt.claims', '', false);
  RAISE NOTICE 'data_isolation: % outsider cases passed (4 intakes x their outsiders)', cases;
END $$;

-- ---------- 3. closed intakes, from their owner ----------
DO $$
DECLARE
  ga constant uuid := pg_temp.id('guest_a');
  closed text;
  sid uuid;
  doc uuid;
BEGIN
  PERFORM pg_temp.become('guest_a');

  -- Archived ("Start over") and revoked: gone, with their documents and files, and nothing changes them.
  FOREACH closed IN ARRAY ARRAY['ga_archived', 'ga_revoked'] LOOP
    sid := pg_temp.id(closed);
    IF pg_temp.visible(format('public.chamber_sessions WHERE id = %L', sid)) <> 0
       OR pg_temp.visible(format('public.documents WHERE session_id = %L', sid)) <> 0
       OR pg_temp.visible(format('storage.objects WHERE name LIKE %L', '%' || sid || '%')) <> 0 THEN
      RAISE EXCEPTION 'FAIL: the owner can still read the % intake, its documents or files', closed;
    END IF;
    PERFORM pg_temp.changes_nothing(format('UPDATE public.chamber_sessions SET chamber_data = %L WHERE id = %L', '{"company_name":"Back"}', sid), 'the owner changed the ' || closed || ' intake');
    PERFORM pg_temp.changes_nothing(format('UPDATE public.chamber_sessions SET status = %L WHERE id = %L', 'in_progress', sid), 'the owner reopened the ' || closed || ' intake');
    PERFORM pg_temp.changes_nothing(format('DELETE FROM storage.objects WHERE name LIKE %L', '%' || sid || '%'), 'the owner reached a file of the ' || closed || ' intake');
    PERFORM pg_temp.refused(format('INSERT INTO public.documents (user_id, session_id, file_name, file_size, storage_path) VALUES (%L, %L, %L, %L, %L)',
      ga, sid, 'late.csv', '1 KB', ga || '/' || sid || '/late.csv'), 'a document added to the ' || closed || ' intake');
    PERFORM pg_temp.refused(format('INSERT INTO storage.objects (bucket_id, name) VALUES (%L, %L)', 'documents', ga || '/' || sid || '/late.csv'), 'a file stored under the ' || closed || ' intake');
  END LOOP;

  -- Expired: readable, so the Chamber can say it expired, but nothing about it changes. Its documents can
  -- still be removed: that only removes the owner's own data ahead of the retention deletion (SR-5).
  sid := pg_temp.id('ga_expired');
  SELECT d.id INTO doc FROM public.documents d WHERE d.session_id = sid;
  IF pg_temp.visible(format('public.chamber_sessions WHERE id = %L AND status = %L', sid, 'expired')) <> 1
     OR pg_temp.visible(format('public.documents WHERE session_id = %L', sid)) <> 1
     OR pg_temp.visible(format('storage.objects WHERE name LIKE %L', '%' || sid || '%')) <> 1 THEN
    RAISE EXCEPTION 'FAIL: the owner can''t read their expired intake, its document or file';
  END IF;
  PERFORM pg_temp.changes_nothing(format('UPDATE public.chamber_sessions SET chamber_data = %L WHERE id = %L', '{"company_name":"Back"}', sid), 'the owner changed an expired intake');
  PERFORM pg_temp.changes_nothing(format('UPDATE public.chamber_sessions SET status = %L WHERE id = %L', 'in_progress', sid), 'the owner reopened an expired intake');
  PERFORM pg_temp.changes_nothing(format('UPDATE public.documents SET category = %L, status = %L WHERE id = %L', 'other', 'extracted', doc), 'the owner changed a document of an expired intake (SR-5)');
  PERFORM pg_temp.expect(format('INSERT INTO public.documents (user_id, session_id, file_name, file_size, storage_path) VALUES (%L, %L, %L, %L, %L)',
    ga, sid, 'late.csv', '1 KB', ga || '/' || sid || '/late.csv'), 'EA002', 'a document added to an expired intake');
  PERFORM pg_temp.expect(format('INSERT INTO storage.objects (bucket_id, name) VALUES (%L, %L)', 'documents', ga || '/' || sid || '/late.csv'), '42501', 'a file stored under an expired intake');
  PERFORM pg_temp.expect(format('DELETE FROM public.documents WHERE id = %L', doc), 'rows:1', 'the owner removing a document from an expired intake');

  -- Advisors still see every closed intake, read-only.
  PERFORM pg_temp.become('advisor');
  IF pg_temp.visible(format('public.chamber_sessions WHERE user_id = %L', ga)) <> 4 THEN RAISE EXCEPTION 'FAIL: an advisor can''t see every closed intake'; END IF;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', false);
  RAISE NOTICE 'data_isolation: closed intake cases passed';
END $$;

-- ---------- 4. functions: who may call what ----------
-- Every function anon or authenticated can execute, why, and for the ones that are only for advisors or
-- admins, a call that must be refused (42501) for everyone else. %1$s is a real certified intake's id and
-- %2$s an id that matches nothing. The catalogue check in part 5 keeps this list complete.
--   anyone        callable signed out; reads nothing about anyone but the caller
--   own           signed-in callers, acting only on their own rows
--   helper        called as the signed-in user by a trigger or an invoker function; holds no data itself
--   advisor       refuses anyone who isn't an advisor or admin
--   admin         refuses anyone who isn't an admin, advisors included
--   signed_in     any signed-in caller, guests included; reads only what row security lets the caller read
CREATE TEMP TABLE callable (fn text PRIMARY KEY, audience text NOT NULL, call text, why text NOT NULL);
GRANT SELECT ON callable TO anon, authenticated, service_role;
INSERT INTO callable VALUES
  ('has_role(_role app_role)',                 'anyone',  NULL, 'row security policies call it as the caller; answers about the caller only'),
  ('is_advisor()',                             'anyone',  NULL, 'row security policies and RequireAdvisor call it; answers about the caller only'),
  ('firm_role(p_firm_id uuid)',               'own',     NULL, 'the caller''s own current role in a firm, NULL for anyone not a member; signed-out callers can''t call it'),
  ('is_firm_member(p_firm_id uuid)',          'own',     NULL, 'whether the caller is a current member of a firm; about the caller only; signed-out callers can''t call it'),
  ('can_see_firm_record(p_firm_id uuid, p_owner_id uuid)', 'own', NULL, 'whether the caller may see a record of a firm that a person owns: a current member of the firm, by level; about the caller only; signed-out callers can''t call it'),
  ('intake_in_my_firm(p_session_id uuid)',    'own',     NULL, 'row security policies call it as the caller: whether an intake is of a firm the caller currently belongs to; false for anyone else'),
  ('intake_folder_in_my_firm(p_folder text)', 'own',     NULL, 'the storage policies call it as the caller: the same for the intake a folder names; false for anything that is not an intake''s id'),
  ('quote_request_in_my_firm(p_quote_request_id bigint)', 'own', NULL, 'row security policies call it as the caller: whether a quote request is on an intake of a firm the caller currently belongs to'),
  ('can_read_peo_mail(p_quote_request_id bigint, p_firm_id uuid)', 'own', NULL, 'the mail policies call it as the caller: a message on a quote request is its firm''s members''; held mail is the members'' of the firm its address belonged to, and nobody''s when it matches no firm'),
  ('intake_owner_in_my_firm(p_user_id uuid)', 'own',     NULL, 'the consent and profile policies call it as the caller: whether a person owns an intake of a firm the caller currently belongs to'),
  ('colleague_in_my_firm(p_user_id uuid)',    'own',     NULL, 'the profile policy calls it as the caller: whether a person is a current member of a firm the caller currently belongs to'),
  ('firm_public_name(p_address text)',       'anyone',  NULL, 'what a firm address shows before sign-in: the name of any firm that exists (approved or waiting), NULL only for an address no firm holds; nothing else'),
  ('start_broker_intake(p_opportunity_id uuid, p_firm_id uuid)', 'own', NULL, 'a current member of the firm starts the intake of one of its opportunities, in the firm and with no employer user (P-2.2, D-1703); the same refusal for another firm''s opportunity as for one that does not exist (supabase/tests/broker_intake.sql)'),
  ('invite_intake_client(p_intake_id uuid, p_email text, p_contact_name text, p_token_hash text)', 'own', NULL, 'a current member of the intake''s firm invites the client of a broker-started intake with a one-use link of 14 days, kept as a hash (D-1711); the same refusal for another firm''s intake as for one that does not exist'),
  ('remind_intake_invite(p_intake_id uuid, p_token_hash text)', 'own', NULL, 'a current member of the intake''s firm replaces the waiting link with a fresh one and revokes the old (D-1711); the same refusal for another firm''s intake as for one that does not exist'),
  ('intake_invite_status(p_intake_id uuid)', 'own', NULL, 'a current member of the intake''s firm reads where the invitation stands, never the link or its hash; the same refusal for another firm''s intake as for one that does not exist'),
  ('member_may_remove_document_file(p_name text)', 'own', NULL, 'whether the caller may remove a stored file of the firm''s: a yes or no about the caller only, false for anyone who may not enter answers into its intake'),
  ('broker_may_enter_intake(p_intake_id uuid)', 'own', NULL, 'whether the caller may enter answers into an intake as the broker: a yes or no about the caller only, false for anyone who is not a current member of its firm'),
  ('accept_intake_invite(p_token_hash text, p_firm_address text)', 'own', NULL, 'the person signed in with the invited email verified, at the firm''s own address, becomes the intake''s employer (D-1703, D-1711); acts only for the caller and the one invitation its token opens, and never for a member of the firm'),
  ('peek_intake_invite(p_token_hash text, p_firm_address text)', 'anyone', NULL, 'what the page behind an invitation link shows before sign-in (D-1711): the firm''s name, who it is for and when it ends, for the one link its hash opens at that firm''s own address, and nothing else; marks the link opened'),
  ('firm_takes_intakes(p_address text)',     'anyone',  NULL,'whether the link at a firm address takes intakes now (P-2.1, D-1741): a yes or no for a signed-out visitor, nothing else about the firm; no name, no reason'),
  ('is_member_of_firm_address(p_address text)', 'own',   NULL, 'whether the caller is a current member of the firm at an address; about the caller only; signed-out callers can''t call it'),
  ('sign_up_firm(p_name text, p_address text)', 'own',     NULL, 'a signed-in person with a verified email makes a firm of their own and becomes its owner; refuses guests and unverified accounts; acts only for the caller'),
  ('record_firm_source(p_firm_id uuid, p_referral_code text, p_utm_source text, p_utm_medium text, p_utm_campaign text)', 'own', NULL, 'the person who signed a firm up keeps the codes of the link they came by on it, once, within an hour; refuses anyone else (W-7)'),
  ('invite_member(p_firm_id uuid, p_email text, p_role text, p_team_id uuid, p_token_hash text)', 'own', NULL, 'a current owner of the firm invites an email with a role; refused for every other caller, another firm''s owner and a platform admin included (supabase/tests/firm_invitations.sql)'),
  ('leave_firm(p_firm_id uuid)', 'own', NULL, 'a current member of the firm ends their own membership now; acts only on the caller''s own membership, so it refuses everyone who is not a member of that firm (supabase/tests/leave_a_firm.sql)'),
  ('remove_member(p_firm_id uuid, p_user_id uuid)', 'own', NULL, 'a current owner of the firm ends a member''s membership now (or closes a suspended person''s); refused for every other caller, another firm''s owner, a platform admin who is no member, a former member and a suspended one included (supabase/tests/firm_members.sql)'),
  ('suspend_member(p_firm_id uuid, p_user_id uuid)', 'own', NULL, 'a current owner of the firm suspends a member: the membership ends now and the suspension is kept so it can be lifted; refused for every other caller (supabase/tests/firm_members.sql)'),
  ('lift_member_suspension(p_firm_id uuid, p_user_id uuid)', 'own', NULL, 'a current owner of the firm lifts a suspension: a membership begins now with the role and team the person had; refused for every other caller, the suspended person included (supabase/tests/firm_members.sql)'),
  ('firm_members(p_firm_id uuid)', 'own', NULL, 'a current owner reads their own firm''s current and suspended members; 42501 for every other caller (supabase/tests/firm_members.sql)'),
  ('firm_pending_invitations(p_firm_id uuid)', 'own',   NULL, 'a current owner reads their own firm''s pending invitations, never the token''s hash; refused for every other caller (supabase/tests/firm_invitations.sql)'),
  ('cancel_invitation(p_invitation_id uuid)', 'own',    NULL, 'a current owner of the invitation''s firm withdraws it; the same refusal for another firm''s invitation as for one that does not exist'),
  ('resend_invitation(p_invitation_id uuid, p_token_hash text)', 'own', NULL, 'a current owner of the invitation''s firm sends it again with a new token; the same refusal for another firm''s invitation as for one that does not exist'),
  ('accept_invitation(p_token_hash text, p_firm_address text)', 'own', NULL, 'the invited person, signed in with the invited email verified, becomes a member of the inviting firm at that firm''s own address; acts only for the caller and the one invitation its token opens'),
  ('add_firm_organisation(p_firm_id uuid, p_provider text, p_org_id text, p_label text)', 'own', NULL, 'a current owner of the firm lists a Google domain or Microsoft tenant; refused for every other caller, a free-mail domain and a personal-account tenant included (supabase/tests/join_by_organisation.sql)'),
  ('firm_organisations(p_firm_id uuid)', 'own', NULL, 'a current owner reads their own firm''s listed organisations; 42501 for every other caller'),
  ('remove_firm_organisation(p_id uuid)', 'own', NULL, 'a current owner of the listing''s firm removes it; the same refusal for another firm''s listing as for one that does not exist'),
  ('ask_to_join_firm(p_firm_address text)', 'own', NULL, 'a signed-in person at a firm''s address who is from an organisation the firm lists asks to join it; answers about the caller only: asked, or the same none for everyone else'),
  ('firm_join_requests(p_firm_id uuid)', 'own', NULL, 'a current owner reads their own firm''s open requests to join; 42501 for every other caller'),
  ('approve_join_request(p_request_id uuid, p_role text)', 'own', NULL, 'a current owner of the request''s firm approves it with a role and the person becomes a member; the same refusal for another firm''s request as for one that does not exist'),
  ('decline_join_request(p_request_id uuid)', 'own', NULL, 'a current owner of the request''s firm declines it; the same refusal for another firm''s request as for one that does not exist'),
  ('request_firm_closure(p_firm_id uuid, p_firm_name text)', 'own', NULL, 'a current owner of the firm, who types its name, asks to close it: it is read-only for 30 days; refused for every other caller, a platform admin, the owner of a refused or a suspended firm and another firm''s owner included (supabase/tests/close_a_firm.sql)'),
  ('withdraw_firm_closure(p_firm_id uuid)', 'own', NULL, 'a current owner of the firm withdraws its open request to close before the 30 days end; refused for every other caller (supabase/tests/close_a_firm.sql)'),
  ('my_firm_closure(p_firm_id uuid)', 'own', NULL, 'when the caller''s own firm closes, only for a current member of a firm with an open request; no row for anyone else (supabase/tests/close_a_firm.sql)'),
  ('admin_waiting_firms()',                  'admin',   'SELECT * FROM public.admin_waiting_firms()', 'the firms waiting for approval, for platform admins only (D-16: an admin is no firm member)'),
  ('admin_decide_firm(p_firm_id uuid, p_approve boolean, p_note text)', 'admin', 'SELECT public.admin_decide_firm(%2$L, true, NULL)', 'a platform admin approves or refuses a waiting firm, once (Q-1.2)'),
  ('admin_suspend_firm(p_firm_id uuid, p_reason text)', 'admin', 'SELECT public.admin_suspend_firm(%2$L, ''probe'')', 'a platform admin who is no member of the firm suspends it with a reason (CRM-P1.8); refused for everyone else, a firm''s own owner included'),
  ('admin_stop_firm_closure(p_firm_id uuid, p_reason text)', 'admin', 'SELECT public.admin_stop_firm_closure(%2$L, ''probe'')', 'a platform admin who is no member of the firm ends its open request to close with a reason (CRM-P1.7); refused for everyone else, a firm''s own owner included'),
  ('intake_folder_firm_read_only(p_folder text)', 'own', NULL, 'the manuscripts storage policies call it as the caller: whether the intake a folder names is of a closing firm the caller currently belongs to; false for anyone else'),
  ('admin_lift_firm_suspension(p_firm_id uuid)', 'admin', 'SELECT public.admin_lift_firm_suspension(%2$L)', 'a platform admin who is no member of the firm lifts its suspension (CRM-P1.8); refused for everyone else, a firm''s own owner included'),
  ('admin_firm_states()', 'admin', 'SELECT * FROM public.admin_firm_states()', 'every firm with its approval state and whether it is suspended, with the reason, for platform admins only (D-16)'),
  -- Help from Nevermore (CRM-P2.4, supabase/tests/help_from_nevermore.sql): a platform admin starts and ends a session of their own; the helpers answer about
  -- the caller only; the firm's owners read the reasons, never who.
  ('start_support_session(p_firm_id uuid, p_reason text)', 'admin', 'SELECT public.start_support_session(%2$L, ''probe'')', 'a platform admin who is no member of the firm starts one hour of read-only support access with a reason; refused for everyone else'),
  ('end_support_session(p_session_id uuid)', 'admin', 'SELECT public.end_support_session(%2$L)', 'a platform admin ends their own support session now; refused for everyone else'),
  ('admin_support_sessions()', 'admin', 'SELECT * FROM public.admin_support_sessions()', 'every support session with who and why, for platform admins only'),
  ('my_support_session_here()', 'own', NULL, 'the caller''s own latest support session for the firm the request names, for a platform admin; no row for anyone else'),
  ('firm_support_sessions(p_firm_id uuid)', 'own', NULL, 'the reason and times of each use of support, never who, for that firm''s owners (and a support session); 42501 for everyone else'),
  ('is_support_session(p_firm_id uuid)', 'own', NULL, 'whether the caller has an open support session for that firm; about the caller only; every refusal asks it'),
  ('support_reads_firm(p_firm_id uuid)', 'own', NULL, 'whether the caller''s support session lets them read that firm at the address the request names; about the caller only; firm_role asks it'),
  ('refuse_support_session(p_firm_id uuid)', 'own', NULL, 'raises when the caller holds a support session for that firm: the refusal an export or a send calls first'),
  ('my_suspended_firm_at_address(p_address text)', 'own', NULL, 'whether the firm at an address is suspended, true only for a current member of it, so the screen can say so; false for anyone else (supabase/tests/firm_suspension.sql)'),
  ('default_firm_id()',                      'anyone',  NULL, 'a constant: Edgar Allan Advisory''s id; the intake firm column default calls it as the writer'),
  ('membership_is_current(p_valid_from timestamp with time zone, p_valid_until timestamp with time zone)', 'anyone', NULL,
                                                                     'pure: whether a membership has begun and not ended, as of now; reads nothing'),
  ('search_lower(p_text text)', 'anyone', NULL, 'pure: a text in lower case, for the search''s trigram indexes (an index function runs as the writer of the row); reads nothing'),
  ('record_member_activity(p_kind text, p_record_type text, p_record_id text)', 'own', NULL, 'a browser reporting a file downloaded or built there, or a sign-in, as the caller, about a record of a firm they belong to and only the pairs of kind and record that can happen; refuses anyone else (supabase/tests/firm_activity.sql)'),
  ('open_submission(p_session_id uuid)', 'own', NULL, 'hands a submission to a current member of its firm (the table policy''s own rule) and writes the opening in the firm''s record as the caller; no row and no entry for anyone else (supabase/tests/firm_activity.sql)'),
  ('firm_activity_list(p_firm_id uuid, p_person uuid, p_kind text, p_limit integer, p_before_at timestamp with time zone, p_before_key uuid, p_nevermore boolean)', 'own', NULL, 'a firm''s record of who did what, for that firm''s owners only; 42501 for everyone else, platform admins included; a platform admin''s entry reads as Nevermore with no id or email, and neither the admin''s id nor anything else finds it but the Nevermore filter (supabase/tests/firm_activity.sql)'),
  ('can_read_firm_activity(p_firm_id uuid)', 'own', NULL, 'whether the caller is a current owner of that firm and past the second factor; about the caller only; the firm record''s policy and its two reading functions call it'),
  ('my_firm_at_address(p_address text)', 'own', NULL, 'the id of the firm at an address, only for a current member of it, so the screen can report a sign-in; null for anyone else (supabase/tests/firm_activity.sql)'),
  ('my_owner_firms()', 'own', NULL, 'the firms the caller currently owns, by name; about the caller only; signed-out callers can''t call it'),
  ('my_firms()', 'own', NULL, 'the firms the caller currently belongs to with their role in each, past the second factor; about the caller only; signed-out callers can''t call it (supabase/tests/console_per_firm.sql)'),
  ('firm_activity_people(p_firm_id uuid)', 'own', NULL, 'who appears in a firm''s record, for that firm''s owners only, platform admins as one Nevermore entry with no id or email; 42501 for everyone else (supabase/tests/firm_activity.sql)'),
  ('second_factor_rule_met()',                'anyone',  NULL, 'has_role calls it as the caller; answers from the caller''s own token claims only (supabase/tests/second_factor.sql)'),
  ('advisor_needs_second_factor()',            'own',     NULL, 'whether the caller''s own password sign-in is all that holds back their role; false for anyone else'),
  ('my_mailbox()',                             'own',     NULL, 'whether the caller''s own mailbox is connected, and to whom; never the token; "not connected" for anyone else'),
  ('report_client_event(p_kind text, p_code text, p_detail text, p_route text, p_session_id uuid)', 'anyone', NULL,
                                                                     'browser failure reports, signed-out visitors included; redacted, capped, keeps only a session the caller can see'),
  ('intake_consent_version()',                 'anyone',  NULL, 'a constant: the consent wording in force'),
  ('is_source_code(p_code text)',              'anyone',  NULL, 'pure: whether a referral or campaign code is well formed; the intake source check constraints call it as the writer'),
  ('quote_lines()',                            'anyone',  NULL, 'a constant: the lines an opportunity, an intake and a market can be of (ADR 0029); their check constraints call it as the writer'),
  ('intake_missing_required(d jsonb)',         'helper',  NULL, 'the certification gate''s trigger calls it as the signed-in prospect; pure: required answers missing from the jsonb it is given'),
  ('intake_answers_present(p_data jsonb)',     'helper',  NULL, 'pure: which answers the jsonb it is given holds; behind intake_missing_required and intake_required_items'),
  ('intake_required_items(p_data jsonb, p_provenance jsonb, p_verified text[])', 'helper', NULL, 'pure: each required item''s state for the jsonb it is given; behind the advisor queue (B-2.2)'),
  ('provenance_entry_status(p_entry jsonb)',   'helper',  NULL, 'pure: a stored provenance entry''s status, as the browser reads it'),
  ('provenance_source_is_valid(p_source jsonb)', 'helper', NULL, 'pure: whether a provenance source is well formed'),
  ('session_verified_fields(p_session_id uuid)', 'own',   NULL, 'the field names an advisor verified on the caller''s own intake (any intake, for advisors); empty for anyone else''s'),
  ('intake_conflicting_required(p jsonb)',     'anyone',  NULL, 'pure: required fields in conflict in the provenance it is given'),
  ('is_prospect_visible_status(s text)',       'anyone',  NULL, 'pure: whether a status name is shared with prospects'),
  ('is_reviewable_field(f text)',              'helper',  NULL, 'pure: whether a field name can be reviewed; reads chamber_data_field_kind, so closed to anon with it'),
  ('ops_clean_code(p_code text)',              'anyone',  NULL, 'pure: cleans a failure code'),
  ('ops_redact(p_text text, p_max integer)',   'anyone',  NULL, 'pure: redacts free text'),
  ('ops_event_retention()',                    'anyone',  NULL, 'a constant: how long monitoring events are kept'),
  ('archive_chamber_session(p_session_id uuid)', 'own',   NULL, 'the prospect''s Start over; PT404 for anyone else''s intake'),
  ('record_intake_consent(p_version text, p_text text)', 'own', NULL, 'records the caller''s own agreement'),
  ('prospect_submission_status(p_session_id uuid)', 'own', NULL, 'the caller''s own certified intake''s shared status; null for anyone else''s'),
  ('prospect_information_request(p_session_id uuid)', 'own', NULL, 'the advisor''s open request on the caller''s own intake; null for anyone else''s'),
  ('my_quotes(p_session_id uuid)', 'own', NULL, 'where the caller''s own intake''s quotes stand and what their broker shared; null for anyone else''s (#85)'),
  ('choose_quote(p_session_id uuid, p_quote_id bigint, p_version text, p_text text)', 'own', NULL, 'the employer says which shared quote they want on their own intake; 42501 for everyone else (supabase/tests/client_quotes.sql)'),
  ('invite_peo_underwriter(p_firm_id uuid, p_peo_id bigint, p_email text, p_name text)', 'own', NULL, 'a member lets a person at a PEO into the portal for their firm; 42501 for anyone else, 55000 while the portal is off (#87)'),
  ('remove_peo_underwriter(p_firm_id uuid, p_id bigint)', 'own', NULL, 'a member takes their firm''s underwriter out of the portal; PT404 for another firm''s'),
  ('peo_underwriters_list(p_firm_id uuid, p_peo_id bigint)', 'own', NULL, 'a member reads who their firm let in for a PEO; 42501 for anyone else'),
  ('peo_portal_home()', 'own', NULL, 'an underwriter''s own invitations and the submissions open to them; empty for everyone else (supabase/tests/peo_portal.sql)'),
  ('peo_portal_join(p_version text, p_text text)', 'own', NULL, 'a yes to the portal''s terms for the invitations to the caller''s own confirmed address; PT404 with none'),
  ('peo_portal_open(p_quote_request_id bigint)', 'own', NULL, 'an underwriter opens a submission sent to their PEO, on its history; PT404 for everyone else (supabase/tests/peo_portal.sql)'),
  ('client_quotes_state(p_firm_id uuid, p_opportunity_id uuid)', 'own', NULL, 'a member who sees the opportunity reads what its employer is shown and chose; PT404 for anyone else (#85)'),
  ('share_quotes_with_client(p_firm_id uuid, p_opportunity_id uuid, p_quote_ids bigint[])', 'own', NULL, 'a member who sees the opportunity shares its quotes with its employer; PT404 for anyone else (#85)'),
  ('set_peo_authorization(p_session_id uuid, p_peo text, p_authorized boolean, p_version text, p_text text)', 'own', NULL, 'the employer authorizes or withdraws a PEO on their own intake; 42501 for everyone else (supabase/tests/peo_authorizations.sql)'),
  ('peo_authorization_states(p_session_id uuid)', 'own', NULL, 'each PEO''s state on the caller''s own intake, or one of their firm''s; PT404 for anyone else''s (4e)'),
  ('employer_end_firm_access(p_session_id uuid)', 'own', NULL, 'the employer ends a firm''s access to their own intake; 42501 for everyone else, the intake''s firm included (supabase/tests/employer_ends_access.sql)'),
  ('my_intake_firms()', 'own', NULL, 'the firm that sees each of the caller''s own intakes, by name; nothing of anyone else''s (supabase/tests/employer_ends_access.sql)'),
  ('quote_choice_version()', 'anyone', NULL, 'a constant: the version of the wording an employer chooses a quote under (#85)'),
  ('peo_portal_terms_version()', 'anyone', NULL, 'a constant: the version of the PEO portal''s terms in force; names nobody (#87)'),
  ('peo_authorization_version()', 'anyone', NULL, 'a constant: the version of the PEO authorization wording in force'),
  ('record_manuscript_download(p_session_id uuid)', 'own', NULL, 'records a download of the caller''s own certified intake''s Manuscript; nothing for anyone else''s'),
  ('prospect_final_manuscript(p_session_id uuid)', 'own', NULL, 'the caller''s own certified intake''s final Manuscript (latest version, current certification); nothing for anyone else''s'),
  ('is_own_final_manuscript(p_name text)',     'helper',  NULL, 'the manuscripts read policy calls it as the caller; true only for the file of the caller''s own final Manuscript'),
  ('is_certified_evidence(p_name text)',       'helper',  NULL, 'the documents delete policy calls it as the caller; answers only about the caller''s own certified intakes'),
  ('is_withheld_document_file(p_name text)',   'helper',  NULL, 'the documents read policies call it as the reader; answers only whether the document stored at that exact path has a scan that hasn''t passed'),
  ('consume_ai_quota(per_minute integer, per_day integer)', 'own', NULL, 'the AI functions call it with the caller''s token; spends only the caller''s own allowance (SR-6)'),
  ('current_intake_consent_id(p_user_id uuid)', 'helper', NULL, 'the consent triggers call it as the caller; row security limits it to the caller''s own agreement (all, for advisors)'),
  ('chamber_data_census_row_error(census_row jsonb, base text, OUT path text, OUT reason text)', 'helper', NULL, 'intake validation trigger; pure'),
  ('chamber_data_error(d jsonb, OUT path text, OUT reason text)', 'helper', NULL, 'intake validation trigger; pure'),
  ('extra_answers_error(p jsonb, OUT path text, OUT reason text)', 'helper', NULL, 'extra answers validation trigger; pure'),
  ('extra_answer_value_is_valid(v jsonb, kind text)', 'helper', NULL, 'pure: whether a value answers a question of that kind'),
  ('chamber_data_field_kind(field text)',      'helper',  NULL, 'intake validation trigger; pure'),
  ('chamber_data_scalar_reason(kind text, val jsonb)', 'helper', NULL, 'intake validation trigger; pure'),
  ('chamber_data_row_field_kind(list text, key text)', 'helper', NULL, 'intake validation trigger; pure'),
  ('chamber_data_row_list_max(list text)',     'helper',  NULL, 'intake validation trigger; pure'),
  ('chamber_transcript_error(t jsonb, OUT path text, OUT reason text)', 'helper', NULL, 'transcript validation trigger; pure'),
  ('chamber_data_is_text(v jsonb, max_length integer)', 'helper', NULL, 'intake validation trigger; pure'),
  ('chamber_data_is_whole_number(v jsonb, max_value numeric)', 'helper', NULL, 'intake validation trigger; pure'),
  ('chamber_data_person_error(person jsonb, base text, OUT path text, OUT reason text)', 'helper', NULL, 'intake validation trigger; pure'),
  ('is_us_state_code(code text)',              'helper',  NULL, 'intake and profile validation; pure'),
  ('is_valid_phone(phone text)',               'helper',  NULL, 'intake and profile validation; pure'),
  ('intake_draft_retention()',                 'helper',  NULL, 'the lifecycle trigger reads the window as the caller; a constant'),
  ('closed_draft_retention()',                 'helper',  NULL, 'a constant: the closed-draft window'),
  ('submitted_record_retention()',             'helper',  NULL, 'a constant: the submitted-record window'),
  ('email_event_retention()',                  'helper',  NULL, 'a constant: the email event window'),
  ('intake_deletion_max_attempts()',           'helper',  NULL, 'a constant: purge attempts before an alert'),
  ('ai_event_retention()',                     'anyone',  NULL, 'a constant: how long AI call records are kept'),
  ('ai_event_names_ok(names text[], paths boolean)', 'helper', NULL, 'pure: the AI call records'' check constraint'),
  ('intake_accepts_files(p_session text)',     'helper',  NULL, 'the upload policies call it as the uploader; answers only whether an intake exists with no deletion open (and holds the row against one)'),
  ('ops_alert_rules()',                        'helper',  NULL, 'constants: the alert thresholds'),
  ('advisor_list_submissions(p_status text, p_search text, p_limit integer, p_offset integer, p_needs_action boolean, p_waiting boolean, p_sort text)', 'advisor',
                                                                     'SELECT count(*) FROM public.advisor_list_submissions(NULL, NULL, 25, 0, true, true, ''oldest_waiting'')', 'the queue: one page, searched, filtered, sorted'),
  ('advisor_record_quote_send(p_session_id uuid, p_peo text, p_sent_on date)', 'advisor',
                                                                     'SELECT public.advisor_record_quote_send(%1$L, ''Justworks'', NULL)', 'recording a send to a PEO'),
  ('advisor_update_quote_request(p_quote_request_id bigint, p_status text, p_received_on date, p_expires_on date, p_start_on date, p_admin_fee_pepm numeric, p_note text, p_decline_reason text, p_decline_words text)', 'advisor',
                                                                     'SELECT public.advisor_update_quote_request(0, ''declined'')', 'recording a PEO''s answer'),
  ('record_quote(p_quote_request_id bigint, p_kind text, p_received_on date, p_expires_on date, p_start_on date, p_admin_fee numeric, p_admin_fee_basis text, p_one_off_fees jsonb, p_workers_comp jsonb, p_unemployment jsonb, p_medical jsonb, p_note text, p_annual_premium numeric, p_experience_mod numeric, p_minimum_premium numeric, p_fee_includes text[], p_medical_rates_are text)', 'advisor',
                                                                     'SELECT public.record_quote(0, ''estimate'')', 'recording a quote a PEO or a carrier returned, with its whole offer, of the shape its line''s quotes have (ADR 0029)'),
  ('attach_quote_document(p_quote_id bigint, p_attachment_id bigint)', 'advisor',
                                                                     'SELECT public.attach_quote_document(0, 0)', 'naming a stored mail file as a quote''s document (N-2.2)'),
  ('start_quote_document_upload(p_quote_id bigint, p_file_name text, p_content_type text, p_size_bytes bigint)', 'advisor',
                                                                     'SELECT public.start_quote_document_upload(0, ''x.pdf'', ''application/pdf'', 1)', 'starting the upload of a quote document recorded by hand (N-2.2)'),
  ('advisor_set_quote_request_status(p_quote_request_id bigint, p_status text)', 'advisor',
                                                                     'SELECT public.advisor_set_quote_request_status(0, ''acknowledged'')', 'recording that a PEO acknowledged, or has a question open (N-1.2)'),
  ('advisor_ask_about_question(p_quote_request_id bigint, p_message text, p_fields text[], p_extra_questions jsonb)', 'advisor',
                                                                     'SELECT public.advisor_ask_about_question(0, ''probe'', ''{}'')', 'turning an underwriter''s question into an information request (N-1.3)'),
  ('advisor_decide_reply_suggestion(p_message_id bigint, p_decision text)', 'advisor',
                                                                     'SELECT public.advisor_decide_reply_suggestion(0, ''dismiss'')', 'accepting or dismissing what a PEO''s reply was suggested to mean (N-1.1)'),
  ('advisor_note_underwriter_question(p_quote_request_id bigint, p_question text)', 'advisor',
                                                                     'SELECT public.advisor_note_underwriter_question(0, ''probe'')', 'noting an underwriter''s question'),
  ('advisor_open_quote_request_thread(p_quote_request_id bigint, p_seen_through timestamp with time zone)', 'advisor',
                                                                     'SELECT public.advisor_open_quote_request_thread(0)', 'marking a PEO thread as opened'),
  ('advisor_add_quote_request_note(p_quote_request_id bigint, p_kind text, p_noted_on date, p_body text, p_fields text[])', 'advisor',
                                                                     'SELECT public.advisor_add_quote_request_note(0, ''call'', current_date, ''probe'')', 'adding a note to a quote request'),
  ('advisor_correct_quote_request_note(p_note_id bigint, p_kind text, p_noted_on date, p_body text, p_fields text[])', 'advisor',
                                                                     'SELECT public.advisor_correct_quote_request_note(0, ''call'', current_date, ''probe'')', 'correcting a quote request note'),
  ('advisor_reissue_quote_request_address(p_quote_request_id bigint)', 'advisor',
                                                                     'SELECT public.advisor_reissue_quote_request_address(0)', 'revoking and reissuing a quote request''s reply address'),
  ('send_to_peo(p_session_id uuid, p_peo text, p_to text[], p_subject text, p_note text)', 'advisor',
                                                                     'SELECT public.send_to_peo(gen_random_uuid(), ''Probe PEO'', ARRAY[''peo@peo.example''], ''S'', ''N'')', 'sending the bundle to a PEO (6.6)'),
  ('send_peo_update(p_session_id uuid, p_peo text, p_to text[], p_subject text, p_note text)', 'advisor',
                                                                     'SELECT public.send_peo_update(gen_random_uuid(), ''Probe PEO'', ARRAY[''peo@peo.example''], ''S'', ''N'')', 'sending a PEO the newer certified version (6.8)'),
  ('attach_peo_link(p_message_id bigint, p_link_id bigint, p_token text)', 'advisor',
                                                                     'SELECT public.attach_peo_link(0, 0, ''probe'')', 'joining the bundle link to a message to a PEO (6.6)'),
  ('follow_up_peo(p_quote_request_id bigint, p_to text[], p_subject text, p_note text)', 'advisor',
                                                                     'SELECT public.follow_up_peo(0, ARRAY[''peo@peo.example''], ''S'', ''N'')', 'following up with a PEO on its thread (6.9)'),
  ('withdraw_from_peo(p_quote_request_id bigint, p_to text[], p_subject text, p_note text, p_reason text)', 'advisor',
                                                                     'SELECT public.withdraw_from_peo(0, ARRAY[''peo@peo.example''], ''S'', ''N'', ''other'')', 'withdrawing a submission from a PEO (6.9)'),
  ('reply_to_peo(p_quote_request_id bigint, p_to text[], p_subject text, p_note text)', 'advisor',
                                                                     'SELECT public.reply_to_peo(0, ARRAY[''peo@peo.example''], ''S'', ''N'')', 'replying to a PEO on its thread (BR-3.4)'),
  ('close_submission_and_withdraw(p_session_id uuid, p_status text, p_note text, p_won_quote_request_id bigint, p_subject text, p_body text)', 'advisor',
                                                                     'SELECT public.close_submission_and_withdraw(gen_random_uuid(), ''lost'', NULL, NULL, ''S'', ''N'')', 'marking a submission Won, Lost or Archived with one withdrawal to every PEO still open (6.9)'),
  ('peo_send_context(p_session_id uuid, p_peo text)', 'advisor',
                                                                     'SELECT public.peo_send_context(gen_random_uuid(), ''Probe PEO'')', 'what the composer of a send to a PEO reads (6.6)'),
  ('peo_registered_elsewhere(p_session_id uuid)', 'advisor',
                                                                     'SELECT public.peo_registered_elsewhere(gen_random_uuid())', 'the PEOs another firm registered this intake''s employer with, and when, never who (Q-2.2, 6.10)'),
  ('peo_registration_statement(p_firm_id uuid)', 'own', NULL,
   'a current member of the firm the call acts for takes its statement of its own registrations, the FEIN by its last four digits (Q-2.1, 6.10); 42501 for anyone who is no member of that firm, PT423 for a support session'),
  ('issue_bundle_link(p_quote_request_id bigint, p_version integer, p_folder uuid, p_files jsonb, p_open_items jsonb)', 'advisor',
                                                                     'SELECT public.issue_bundle_link(0, 1, gen_random_uuid(), ''[{"name": "a.pdf", "what": "A"}]'')', 'issuing the bundle link a PEO opens (6.6b)'),
  ('revoke_bundle_link(p_quote_request_id bigint, p_reason text)', 'advisor',
                                                                     'SELECT public.revoke_bundle_link(0)', 'revoking a quote request''s bundle link (6.6b)'),
  ('bundle_link_folder_in_my_firm(p_name text)', 'own', NULL, 'the bundle-links storage policy calls it as the caller: whether a file''s first folder is a quote request of a firm the caller currently belongs to, outside a support session; false for anyone else'),
  ('bundle_link_folder_read_only(p_name text)', 'own', NULL, 'the bundle-links storage policy calls it as the caller: whether that quote request''s firm is closing; false for anyone else'),
  ('advisor_email_problems()',                 'advisor', 'SELECT count(*) FROM public.advisor_email_problems()', 'email problems on the queue'),
  ('advisor_list_outbox_events(p_status text, p_limit integer)', 'advisor', 'SELECT count(*) FROM public.advisor_list_outbox_events(NULL, 10)', 'the outbox page'),
  ('advisor_outbox_summary()',                 'advisor', 'SELECT count(*) FROM public.advisor_outbox_summary()', 'the outbox page'),
  ('advisor_requeue_outbox_event(event_id uuid, rebuild_payload boolean)', 'advisor', 'SELECT public.advisor_requeue_outbox_event(%2$L, false)', 'retrying a dead email'),
  ('set_submission_status(p_session_id uuid, p_status text, p_note text, p_won_quote_request_id bigint)', 'advisor', 'SELECT public.set_submission_status(%1$L, ''information_requested'', ''probe'')', 'the pipeline'),
  ('set_submission_needs_action(p_session_id uuid, p_needs_action boolean, p_note text)', 'advisor',
                                                                     'SELECT public.set_submission_needs_action(%1$L, true, ''probe'')', 'needs advisor action'),
  ('review_submission_field(p_session_id uuid, p_field text, p_review_state text, p_correction text, p_value jsonb, p_reason text, p_answer jsonb)', 'advisor',
                                                                     'SELECT public.review_submission_field(%1$L, ''company_name'', ''flagged'')', 'field review'),
  ('record_manuscript_version(p_session_id uuid, p_version integer, p_storage_path text, p_pdf_sha256 text, p_review_event_id bigint, p_corrections_applied integer, p_sensitive_revealed boolean, p_certified_data_hash text, p_certified_at timestamp with time zone)', 'advisor',
                                                                     'SELECT public.record_manuscript_version(%1$L, 2, %1$L || ''/probe.pdf'', repeat(''d'', 64), 0, 0, false, NULL, NULL)', 'storing a Manuscript version'),
  ('retention_review_due(p_limit integer)',    'advisor', 'SELECT count(*) FROM public.retention_review_due(10)', 'submitted records due for review'),
  ('advisor_request_information(p_session_id uuid, p_message text, p_fields text[], p_extra_questions jsonb)', 'advisor',
                                                                     'SELECT public.advisor_request_information(%1$L, ''probe'', ''{}'')', 'asking the prospect for information'),
  ('advisor_question_fields(p_from timestamp with time zone, p_to timestamp with time zone)', 'advisor',
                                                                     'SELECT public.advisor_question_fields(now() - interval ''1 day'', now())', 'which answers underwriters asked about, as counts'),
  ('advisor_intake_funnel(p_from timestamp with time zone, p_to timestamp with time zone)', 'advisor',
                                                                     'SELECT count(*) FROM public.advisor_intake_funnel(now() - interval ''1 day'', now())', 'the pilot funnel'),
  ('advisor_intake_sources(p_from timestamp with time zone, p_to timestamp with time zone, p_firm_id uuid)', 'advisor',
                                                                     'SELECT count(*) FROM public.advisor_intake_sources(now() - interval ''1 day'', now(), public.default_firm_id())', 'the funnel by source'),
  ('advisor_add_referral_partner(p_code text, p_name text, p_kind text, p_firm_id uuid)', 'advisor',
                                                                     'SELECT public.advisor_add_referral_partner(''probe-partner'', ''Probe'', ''other'')', 'adding a referral partner'),
  ('advisor_update_referral_partner(p_code text, p_name text, p_kind text, p_firm_id uuid, p_version integer)', 'advisor',
                                                                     'SELECT public.advisor_update_referral_partner(''acme-cfo'', ''Probe'', ''other'', NULL, 1)', 'renaming a referral partner'),
  ('revoke_chamber_session(p_session_id uuid, p_reason text)', 'admin', 'SELECT public.revoke_chamber_session(%2$L, ''probe'')', 'closing a draft for good'),
  ('request_intake_deletion(p_session_id uuid, p_reason text)', 'admin', 'SELECT public.request_intake_deletion(%2$L, ''probe'')', 'asking for a deletion'),
  ('retry_intake_deletion(p_deletion_id uuid)', 'admin',  'SELECT public.retry_intake_deletion(%2$L)', 'retrying a failed deletion'),
  ('admin_held_mail()',                      'admin',   'SELECT count(*) FROM public.admin_held_mail()', 'the holding list for a platform admin: File ID and PEO only (D-16)'),
  ('admin_assignable_quote_requests()',      'admin',   'SELECT count(*) FROM public.admin_assignable_quote_requests()', 'the quote requests held mail may be assigned to: File ID and PEO only (D-16)'),
  ('admin_ops_summary(p_hours integer)',       'admin',   'SELECT count(*) FROM public.admin_ops_summary(24)', 'monitoring counts'),
  ('admin_signup_sources()',                  'admin',   'SELECT jsonb_array_length(public.admin_signup_sources())', 'how many firms signed up and PEOs asked, by the link codes they carried, counts only (W-7)'),
  ('peo_requests_list(p_limit integer)',       'admin',   'SELECT jsonb_array_length(public.peo_requests_list(5))', 'what people at PEOs wrote on the public /peos page: a platform admin reads them, no firm member does (W-6)'),
  ('peo_catalog()',                            'signed_in', NULL, 'the PEOs and each one''s published profile; never a contact or an admin''s id, and for anyone but an advisor no person''s name'),
  ('admin_add_peo(p_name text, p_line text)',  'admin',   'SELECT public.admin_add_peo(''Probe PEO'')', 'adding a market: a PEO, or a carrier for workers'' comp (ADR 0029)'),
  ('admin_save_peo_profile(p_peo_id bigint, p_profile jsonb, p_draft_revision uuid, p_in_use_version integer)', 'admin', 'SELECT public.admin_save_peo_profile(0, ''{}'', NULL, NULL)', 'saving a PEO''s draft profile, based on the draft as the editor opened it'),
  ('admin_publish_peo_profile(p_peo_id bigint, p_draft_revision uuid)', 'admin', 'SELECT public.admin_publish_peo_profile(0, NULL)', 'publishing the draft the admin reviewed'),
  ('admin_set_peo_listed(p_peo_id bigint, p_listed boolean)', 'admin', 'SELECT public.admin_set_peo_listed(0, true)', 'listing a PEO, or not'),
  ('admin_recheck_peo_profile(p_peo_id bigint, p_sources jsonb)', 'admin', 'SELECT public.admin_recheck_peo_profile(0, ''{"answers": {}}'')', 'checked again: a new published version with new sources'),
  ('admin_discard_peo_draft(p_peo_id bigint)', 'admin', 'SELECT public.admin_discard_peo_draft(0)', 'discarding a PEO''s draft profile'),
  ('admin_register_census_template(p_peo_id bigint, p_file_name text, p_size_bytes integer, p_sha256 text)', 'admin',
                                                                     'SELECT public.admin_register_census_template(0, ''x.xlsx'', 1, NULL)', 'recording an upload of a PEO template workbook, before its scan'),
  ('is_clean_census_template_file(p_name text)', 'signed_in', NULL, 'the storage policy on peo-templates: whether a file is a clean template''s; names no one'),
  ('clean_template_workbook_path(p_peo_id bigint, p_template_id bigint)', 'signed_in', NULL, 'where a clean PEO template workbook''s file is, to read it; a PEO''s blank form, names no one');
-- N-3.1 (20261210120000_comparison_basis.sql): quote_comparison_basis is executable by no API role (supabase/tests/comparison_basis.sql), so it is not privileged and has no entry.
-- CRM-S3.3b (20261117100000_queue_query.sql): the queue's query.
INSERT INTO callable VALUES
  ('queue_list_submissions(p_filters jsonb, p_sort text, p_direction text, p_page integer, p_search text, p_time_zone text)', 'advisor',
                                                                     'SELECT public.queue_list_submissions(''[]'', ''company_name'', ''asc'', 1)', 'the queue: one page, filtered and sorted in the database (D-44)'),
  ('queue_view_counts(p_views jsonb, p_search text, p_time_zone text)', 'advisor',
                                                                     'SELECT count(*) FROM public.queue_view_counts(''[{"name":"All"}]'')', 'the count on each of the queue''s view tabs');
-- CRM-S1.1c (20261118140000_menu_counts.sql): the menu's counts, for the caller's own firm.
INSERT INTO callable VALUES
  ('menu_counts()', 'advisor', 'SELECT public.menu_counts()::text', 'the numbers on the menu (open quotes, intakes with new PEO mail): the caller''s own firm only, the same shape for no firm as for none');

-- ---- CRM-S3.1b with S3.4b: column choices and saved views (20261117120000; supabase/tests/table_settings.sql) ----
INSERT INTO callable VALUES
  ('list_saved_views(p_firm_id uuid, p_table text)', 'own', NULL, 'a current member lists their own and the firm''s shared views of a table, each saying whether they may change, share or unshare it; 42501 for anyone else'),
  ('save_view(p_firm_id uuid, p_table text, p_name text, p_filters jsonb, p_sort jsonb, p_columns jsonb)', 'own', NULL, 'a current member saves a private view of their own; 42501 for anyone else'),
  ('rename_saved_view(p_view_id uuid, p_name text)', 'own', NULL, 'the saver, a current member, renames their own view; PT404 for a view the caller may not read, the same as for one that does not exist'),
  ('change_saved_view(p_view_id uuid, p_filters jsonb, p_sort jsonb, p_columns jsonb)', 'own', NULL, 'the saver, a current member, changes their own view; PT404 for a view the caller may not read'),
  ('delete_saved_view(p_view_id uuid)', 'own', NULL, 'the saver, a current member, deletes their own view; PT404 for a view the caller may not read'),
  ('share_saved_view(p_view_id uuid)', 'own', NULL, 'a current owner shares a view they saved; PT404 for a view the caller may not read, 42501 for a member who is no owner'),
  ('unshare_saved_view(p_view_id uuid)', 'own', NULL, 'a current owner stops sharing a shared view of their firm; PT404 for a view the caller may not read, 42501 for a member who is no owner'),
  ('my_table_columns(p_firm_id uuid, p_table text, p_view_id uuid)', 'own', NULL, 'a current member reads their own columns for a table or a view they may read; 42501 for anyone else'),
  ('set_my_table_columns(p_firm_id uuid, p_table text, p_view_id uuid, p_columns jsonb)', 'own', NULL, 'a current member keeps their own columns for a table or a view they may read; 42501 for anyone else');
-- CRM-S3.8b (20261119090000_export.sql): a table taken out, with its record in the same step (supabase/tests/export.sql).
INSERT INTO callable VALUES
  ('export_rows(p_firm_id uuid, p_table text, p_filters jsonb, p_ids jsonb)', 'own', NULL,
   'a current member of the firm (an owner, for the firm''s record) takes the rows of a listed table that they may see and the same statement records the export; refuses a support session first (PT423), then every caller who is not a member of that firm at this address (42501); never an intake''s answers, a census or a FEIN');
-- CRM-A1.1b (20261119130000_accounts_table_query.sql): the accounts table's query, and the firm's members for the Owner filter (supabase/tests/accounts_query.sql).
INSERT INTO callable VALUES
  ('inbox_list(p_firm_id uuid, p_filters jsonb, p_sort text, p_direction text, p_page integer, p_search text, p_time_zone text)', 'own', NULL,
   'a current member of the firm (or a support session at its address) reads one page of the inbox: the messages on the PEO threads and on the conversations with contacts and leads they may see, by their level, in that firm only (CRM-E1.4); 42501 for every caller who is not a member of that firm at this address'),
  ('inbox_view_counts(p_firm_id uuid, p_views jsonb, p_search text, p_time_zone text)', 'own', NULL,
   'the count behind each view tab of the inbox, for the messages the caller may see in that firm only; 42501 for every caller who is not a member of that firm at this address'),
  ('leads_list(p_firm_id uuid, p_filters jsonb, p_sort text, p_direction text, p_page integer, p_search text, p_time_zone text)', 'own', NULL,
   'a current member of the firm (or a support session at its address) reads one page of the leads they may see, by their level, in that firm only, never the bin''s (CRM-L1.1a); 42501 for every caller who is not a member of that firm at this address'),
  ('leads_view_counts(p_firm_id uuid, p_views jsonb, p_search text, p_time_zone text)', 'own', NULL,
   'the count behind each view tab of the leads table, for the leads the caller may see in that firm only; 42501 for every caller who is not a member of that firm at this address'),
  ('quotes_list(p_firm_id uuid, p_filters jsonb, p_sort text, p_direction text, p_page integer, p_search text, p_time_zone text)', 'own', NULL,
   'a current member of the firm (or a support session at its address) reads one page of the quotes they may see, by their level, in that firm only (CRM-Q4.1); 42501 for every caller who is not a member of that firm at this address'),
  ('quotes_view_counts(p_firm_id uuid, p_views jsonb, p_search text, p_time_zone text)', 'own', NULL,
   'the count behind each view tab of the quotes table, for the quotes the caller may see in that firm only; 42501 for every caller who is not a member of that firm at this address'),
  ('bulk_quotes_change(p_firm_id uuid, p_action text, p_params jsonb, p_filters jsonb, p_ids jsonb)', 'own', NULL,
   'a current member of the firm the call acts for changes the owner of the opportunities of up to 1,000 quotes, or closes their quote requests with one reason, those the level rule gives them; 42501 for anyone who is no member of that firm, PT423 for a closing firm and a support session, PT413 for more than 1,000; another firm''s quote is just not available'),
  ('accounts_list(p_firm_id uuid, p_filters jsonb, p_sort text, p_direction text, p_page integer, p_search text, p_time_zone text)', 'own', NULL,
   'a current member of the firm (or a support session at its address) reads one page of the accounts they may see, by their level, in that firm only; 42501 for every caller who is not a member of that firm at this address; archived accounts only when a filter asks'),
  ('accounts_view_counts(p_firm_id uuid, p_views jsonb, p_search text, p_time_zone text)', 'own', NULL,
   'the count behind each view tab, for the accounts the caller may see in that firm only; 42501 for every caller who is not a member of that firm at this address'),
  ('firm_member_choices(p_firm_id uuid)', 'own', NULL,
   'a current member of the firm (or a support session at its address) reads the firm''s current members by id and name, for the Owner filter; 42501 for every other caller');
-- CRM-C1.1 (20261119240000_contact_page.sql; supabase/tests/contact_page.sql): a contact's page, its calls, notes and tasks, and the save of its own fields.
INSERT INTO callable VALUES
  ('contact_page(p_firm_id uuid, p_contact_id uuid)', 'own', NULL,
   'a current member of the firm (or a support session at its address) who may see the contact''s account, by level, reads the contact''s fields, its account, whether they may change or move it, and the opportunities it is the main contact of; NULL, the same as for a contact that is not there, for anyone else: another firm''s member, a platform admin, a former member, an agent whose level does not reach the account'),
  ('contact_activity(p_firm_id uuid, p_contact_id uuid, p_filter text, p_limit integer, p_offset integer)', 'own', NULL,
   'the same for a page of the contact''s calls, notes and tasks, newest first, narrowed to all, calls, notes or tasks; NULL for anyone who may not see the contact''s account'),
  ('update_contact(p_contact_id uuid, p_first_name text, p_last_name text, p_title text, p_email text, p_phone text, p_mobile text, p_owner_id uuid, p_is_main boolean, p_do_not_email boolean, p_firm_id uuid, p_version integer)', 'own', NULL,
   'a current member of the firm the call acts for saves a contact''s own fields from a version, by the level rule on the contact''s own owner (an agent their own, a lead their team''s, an owner the firm''s, a contact with no owner an owner''s), taking over as the account''s one main contact when asked; 42501 for anyone who is no member of that firm, PT423 for a closing firm and a support session, PT404 for a contact whose account the caller may not see, the same as for one that is not there');
-- CRM-A2.1a (20261119140000_account_page.sql; CRM-A2.1b's account_tab, 20261119145000_account_tab.sql; supabase/tests/account_page.sql): an account's page, its files, a submission's account and the save of an account's own fields.
INSERT INTO callable VALUES
  ('account_page(p_firm_id uuid, p_account_id uuid)', 'own', NULL,
   'a current member of the firm (or a support session at its address) who may see the account, by level, reads its details and each tab''s count and first five rows; NULL, the same as for an account that is not there, for anyone else: another firm''s member, a platform admin, a former member, an agent whose level does not reach it'),
  ('account_intake_says(p_firm_id uuid, p_account_id uuid)', 'own', NULL,
   'a current member of the firm (or a support session at its address) who may see the account, by level, reads what its latest certification (not withdrawn) says of the eight fields the account holds differently, never the FEIN, the census or anything about an employee; NULL, the same as for an account that is not there, for anyone else'),
  ('account_files(p_firm_id uuid, p_account_id uuid, p_limit integer, p_offset integer)', 'own', NULL,
   'the same for an account''s files that passed the virus check: names and places, never what was read out of one; the link to a file is Storage''s own, under its own access rule'),
  ('account_tab(p_firm_id uuid, p_account_id uuid, p_tab text, p_limit integer, p_offset integer)', 'own', NULL,
   'the same for a page of one tab of an account (contacts, opportunities, quotes, activity or files), from any place: the rows the page holds the first five of; NULL for anyone who may not see the account'),
  ('submission_account(p_firm_id uuid, p_submission_id uuid)', 'own', NULL,
   'the id and name of the account that holds a submission, for someone who may see that account; NULL for anyone else'),
  ('update_account(p_account_id uuid, p_name text, p_trade_name text, p_website text, p_phone text, p_street text, p_city text, p_state text, p_postal_code text, p_industry text, p_employees integer, p_states_of_operation text[], p_current_provider text, p_firm_id uuid, p_version integer, p_naics_code text)', 'own', NULL,
   'a current member of the firm the call acts for saves an account''s own fields from a version, by the level rule (an agent their own, a lead their team''s, an owner the firm''s); 42501 for anyone who is no member of that firm, PT423 for a closing firm and a support session, PT404 for an account the caller may not see, the same as for one that is not there'),
  ('create_account(p_name text, p_trade_name text, p_website text, p_phone text, p_street text, p_city text, p_state text, p_postal_code text, p_industry text, p_employees integer, p_states_of_operation text[], p_current_provider text, p_owner_id uuid, p_firm_id uuid, p_source text)', 'own', NULL,
   'a current member of the firm the call acts for makes an account of that firm, owned by its maker (or, by the level rule, by someone they may choose: an agent only themselves, a lead their teams, an owner anyone in the firm), source Added by hand; 42501 for anyone who is no member of that firm, PT423 for a closing firm and a support session, 22023 for a field or an owner the rules refuse'),
  ('create_lead(p_name text, p_title text, p_business text, p_email text, p_phone text, p_city text, p_state text, p_employees integer, p_current_provider text, p_note text, p_owner_id uuid, p_firm_id uuid)', 'own', NULL,
   'a current member of the firm the call acts for makes a lead of that firm, owned by its maker (or, by the level rule, by someone they may choose), New and Added by hand (CRM-L1.2a); 42501 for anyone who is no member of that firm, PT423 for a closing firm and a support session, 22023 for a field or an owner the rules refuse'),
  ('send_conversation_message(p_contact_id uuid, p_lead_id uuid, p_subject text, p_body text, p_cc text[], p_in_reply_to uuid, p_firm_id uuid, p_document_ids uuid[])', 'own', NULL,
   'a current member of the firm the call acts for, with a connected mailbox, writes to a contact or lead they may see (CRM-E1.2a): the message is recorded queued on the record''s conversation and its id queued on the outbox; 42501 for anyone who is no member of that firm, PT423 for a closing firm and a support session, PT404 for a contact or lead the caller may not see, the same as for one that is not there, PT409 for Do not email, no email, a lead in the bin or converted, PT412 with no mailbox, 22023 for a field the rules refuse'),
  ('conversation_for(p_contact_id uuid, p_lead_id uuid, p_firm_id uuid)', 'own', NULL,
   'a current member of the firm the call acts for (or a support session at its address) reads the conversation of a contact or lead they may see, newest first, and whether their own mailbox is connected; PT404 for a record the caller may not see, the same as for one that is not there, 42501 for anyone who is no member of that firm'),
  ('conversation_files_for(p_contact_id uuid, p_firm_id uuid)', 'own', NULL,
   'a current member of the firm the call acts for (or a support session at its address) lists the files a message to a contact they may see may carry: its account''s own, past the virus check (6.3, D-605); PT404 for a contact the caller may not see, the same as for one that is not there, 42501 for anyone who is no member of that firm'),
  ('add_sender_as_contact(p_message_id uuid, p_first_name text, p_last_name text, p_title text, p_phone text, p_mobile text, p_owner_id uuid, p_firm_id uuid)', 'own', NULL,
   'a current member of the firm the call acts for adds the new sender of a received message on a contact''s conversation they may see as a contact on that account, through add_contact and all its rules (CRM-E1.3); 42501 for anyone who is no member of that firm, PT423 for a closing firm and a support session, PT404 for a message the caller may not see, the same as for one that is not there, PT409 for a lead''s conversation or a sender not offered'),
  ('open_conversation(p_conversation_id uuid, p_seen_through timestamp with time zone, p_firm_id uuid)', 'own', NULL,
   'a current member of the firm the call acts for marks a conversation they may see opened for the whole firm, through what the page showed (CRM-E1.3, D-607); a support session marks nothing; PT404 for a conversation the caller may not see, the same as for one that is not there, 42501 for anyone who is no member of that firm'),
  ('account_conversation_messages(p_account_id uuid, p_opportunity_id uuid, p_firm_id uuid)', 'own', NULL,
   'a current member of the firm the call acts for (or a support session at its address) reads the messages of the conversations of an account''s contacts, for an account or an opportunity (and its account) they may see (CRM-E1.3); PT404 for a record the caller may not see, the same as for one that is not there, 42501 for anyone who is no member of that firm'),
  ('add_contact(p_account_id uuid, p_first_name text, p_last_name text, p_title text, p_email text, p_phone text, p_mobile text, p_owner_id uuid, p_is_main boolean, p_do_not_email boolean, p_firm_id uuid)', 'own', NULL,
   'a current member of the firm the call acts for, who may see the account, adds a contact to it (owned by its maker or, by the level rule, by someone they may choose), taking over as the account''s one main contact when asked; 42501 for anyone who is no member of that firm, PT423 for a closing firm and a support session, PT404 for an account the caller may not see, the same as for one that is not there, 55000 for an archived account, 22023 for a field or an owner the rules refuse'),
  ('move_contact(p_contact_id uuid, p_to_account_id uuid, p_confirm boolean, p_firm_id uuid)', 'own', NULL,
   'a current member of the firm the call acts for moves a contact, with its calls, notes and tasks, to another account of the firm when the level rule gives them the contact, the account it leaves and the account it joins; 42501 for anyone who is no member of that firm, PT423 for a closing firm and a support session, PT404 for a contact or an account the caller may not see, the same as for one that is not there'),
  ('contact_move_choices(p_firm_id uuid, p_contact_id uuid, p_search text)', 'own', NULL,
   'the accounts of the firm a contact could be moved to by those rules (seen and changeable, live, not where it is), at most 25, to a member of that firm who may see the contact; 42501 for anyone else, PT404 for a contact the caller may not see'),
  ('add_contact_context(p_firm_id uuid, p_account_id uuid)', 'own', NULL,
   'an account''s name, whether it is archived and its main contact, to a member of the firm who may see the account; 42501 for anyone else, PT404 for an account the caller may not see'),
  ('duplicate_account_check(p_firm_id uuid, p_name text, p_website text, p_state text)', 'own', NULL,
   'the firm''s accounts that may be the same business as the one being typed (D-193), to a member of that firm: those the caller may see by the level rule in full, those they may not as a mask that says only that one exists and whom to ask; 42501 for anyone who is no member of that firm'),
  ('duplicate_contact_check(p_firm_id uuid, p_email text)', 'own', NULL,
   'the firm''s contacts with the email being typed, to a member of that firm: those on an account the caller may see in full, the rest as a mask that says only that one exists and whom to ask; 42501 for anyone who is no member of that firm'),
  ('account_owner_choices(p_firm_id uuid)', 'own', NULL,
   'the firm''s current people the caller may make an account for, by the level rule (an agent themselves, a lead their teams, an owner everyone), by id and name, to a member of that firm; 42501 for anyone else'),
  ('archive_account(p_account_id uuid, p_firm_id uuid)', 'own', NULL,
   'a current member of the firm the call acts for archives an account by the level rule (an agent their own, a lead their team''s, an owner the firm''s); 42501 for anyone who is no member of that firm, PT423 for a closing firm and a support session, PT404 for an account the caller may not see, the same as for one that is not there'),
  ('restore_account(p_account_id uuid, p_firm_id uuid)', 'own', NULL,
   'a current member of the firm the call acts for restores an archived account by the level rule (an agent their own, a lead their team''s, an owner the firm''s); 42501 for anyone who is no member of that firm, PT423 for a closing firm and a support session, PT404 for an account the caller may not see, the same as for one that is not there'),
  ('delete_account(p_account_id uuid, p_firm_id uuid)', 'own', NULL,
   'a current member of the firm the call acts for deletes an account that has no opportunity, with its contacts, calls, notes, tasks, placements and renewals, by the level rule (an agent their own, a lead their team''s, an owner the firm''s); 42501 for anyone who is no member of that firm, PT423 for a closing firm and a support session, PT404 for an account the caller may not see, the same as for one that is not there; PT409 for an account that has an opportunity (archive only)'),
  ('change_account_owner(p_account_id uuid, p_owner_id uuid, p_change_open_opportunities boolean, p_firm_id uuid)', 'own', NULL,
   'a current member of the firm the call acts for gives an account to another current member, and when asked its open opportunities the caller may change, by the level rule (an agent their own, a lead their team''s, an owner the firm''s); 42501 for anyone who is no member of that firm, PT423 for a closing firm and a support session, PT404 for an account the caller may not see, the same as for one that is not there'),
  ('accounts_can_change(p_firm_id uuid, p_ids uuid[])', 'own', NULL,
   'a current member of the firm the call acts for is told which of up to 100 account ids they may see and change by the level rule, for the table''s row actions; nothing for a closing firm and a support session; 42501 for anyone who is no member of that firm'),
  ('leads_can_convert(p_firm_id uuid, p_ids uuid[])', 'own', NULL,
   'a current member of the firm the call acts for is told which of up to 100 lead ids they may convert (see and change by the level rule, New or Working, not in the bin), for the leads table''s Convert row action; nothing for a closing firm and a support session; 42501 for anyone who is no member of that firm'),
  -- CRM-S3.7b (20261119210000_bulk_changes.sql; supabase/tests/bulk_changes.sql): bulk changes to accounts, their undo and the firm's labels.
  ('bulk_accounts_preview(p_firm_id uuid, p_action text, p_params jsonb, p_filters jsonb, p_ids jsonb)', 'own', NULL,
   'a current member of the firm the call acts for is told what a bulk change would do to the accounts they name or the table''s filters select: how many change, how many already are as asked, and the accounts that are skipped, named, with the reason; it changes nothing; 42501 for anyone who is no member of that firm, PT423 for a closing firm and a support session; another firm''s account is just not available'),
  ('bulk_accounts_change(p_firm_id uuid, p_action text, p_params jsonb, p_filters jsonb, p_ids jsonb)', 'own', NULL,
   'a current member of the firm the call acts for changes the owner, a field, a label or the archiving of up to 1,000 accounts, those the level rule gives them, all or none; 42501 for anyone who is no member of that firm, PT423 for a closing firm and a support session, PT413 for more than 1,000; another firm''s account is just not available'),
  ('bulk_accounts_undo(p_change_id uuid, p_firm_id uuid)', 'own', NULL,
   'the member who made a bulk change undoes it within ten minutes, once, putting back every record nobody has changed since; PT404 for anyone else and for a change of another firm, as for one that is not there; 42501 for anyone who is no member of that firm, PT423 for a closing firm and a support session'),
  ('firm_labels(p_firm_id uuid)', 'own', NULL,
   'a current member of the firm the call acts for reads the firm''s own list of labels; 42501 for anyone who is no member of that firm'),
  -- CRM-L1.1b (20261122210000_leads_bulk_and_bin.sql; supabase/tests/leads_bulk.sql): bulk changes to leads, their undo, the bin and Restore.
  ('bulk_leads_preview(p_firm_id uuid, p_action text, p_params jsonb, p_filters jsonb, p_ids jsonb)', 'own', NULL,
   'a current member of the firm the call acts for is told what a bulk change would do to the leads they name or the table''s filters select: how many change, how many already are as asked, and the leads that are skipped (the level rule, converted, Not a fit), named, with the reason; it changes nothing; 42501 for anyone who is no member of that firm, PT423 for a closing firm and a support session; another firm''s lead is just not available'),
  ('bulk_leads_change(p_firm_id uuid, p_action text, p_params jsonb, p_filters jsonb, p_ids jsonb)', 'own', NULL,
   'a current member of the firm the call acts for changes the owner, the status, Not a fit, a field or a label of up to 1,000 leads, or deletes them to the bin, those the level rule gives them, all or none; 42501 for anyone who is no member of that firm, PT423 for a closing firm and a support session, PT413 for more than 1,000; another firm''s lead is just not available'),
  ('bulk_leads_undo(p_change_id uuid, p_firm_id uuid)', 'own', NULL,
   'the member who made a bulk change of leads undoes it within ten minutes, once, putting back every lead nobody has changed since; PT404 for anyone else and for a change of another firm; 42501 for anyone who is no member of that firm, PT423 for a closing firm and a support session'),
  ('leads_bin(p_firm_id uuid, p_page integer)', 'own', NULL,
   'an owner of the firm the call acts for (or a support session) reads a page of that firm''s leads in the bin, each with the day it is removed for good; 42501 for everyone else'),
  ('restore_leads(p_firm_id uuid, p_ids jsonb)', 'own', NULL,
   'an owner of the firm the call acts for takes leads of that firm out of the bin; 42501 for everyone else, PT423 for a closing firm and a support session; another firm''s lead is just not available');
-- CRM-E1.5 (20261119180000_calls_notes_tasks.sql; supabase/tests/calls_notes_tasks.sql): calls, notes and tasks on an account.
INSERT INTO callable VALUES
  ('log_activity(p_kind text, p_account_id uuid, p_contact_id uuid, p_opportunity_id uuid, p_at timestamp with time zone, p_outcome text, p_body text, p_title text, p_due_on date, p_for uuid, p_follow_up_title text, p_follow_up_due_on date, p_follow_up_for uuid, p_firm_id uuid)', 'own', NULL,
   'a current member of the firm the call acts for, who may see the account, logs a call, a note or a task on it (a call may add a follow-up task in the same step); 42501 for anyone who is no member of that firm, PT423 for a closing firm and a support session, PT404 for an account the caller may not see or that is not there'),
  ('update_activity(p_activity_id uuid, p_contact_id uuid, p_opportunity_id uuid, p_at timestamp with time zone, p_outcome text, p_body text, p_title text, p_due_on date, p_for uuid, p_firm_id uuid)', 'own', NULL,
   'a current member of the firm saves a call or a task of an account they may see, when they logged it, it is for them or the level rule gives them the account, or a note of their own within 24 hours (D-200); refused as log_activity is'),
  ('add_to_note(p_activity_id uuid, p_text text, p_firm_id uuid)', 'own', NULL,
   'a current member of the firm who may see the note''s account appends a dated, signed addition to it, whenever; refused as log_activity is'),
  ('set_task_done(p_activity_id uuid, p_done boolean, p_firm_id uuid)', 'own', NULL,
   'a current member of the firm who may see the task''s account marks it done or open again; refused as log_activity is'),
  ('account_activity_options(p_firm_id uuid, p_account_id uuid)', 'own', NULL,
   'the contacts and opportunities of an account and the firm''s current members, for the log form, to someone who may see the account; NULL for anyone else');
-- CRM-A2.4a (20261120110000_placements_renewals.sql; supabase/tests/placements_renewals.sql): placements and renewals.
INSERT INTO callable VALUES
  ('add_renewal(p_account_id uuid, p_kind text, p_with_whom text, p_renews_on date, p_placement_start_on date, p_firm_id uuid, p_time_zone text)', 'own', NULL,
   'a current member of the firm the call acts for, who may see the account, adds a renewal to it (a PEO placement makes its placement in the same step); refuses a support session and a closing firm first (PT423), then an account the caller may not see (PT404); 42501 for anyone who is no member of that firm at this address'),
  ('update_renewal(p_renewal_id uuid, p_with_whom text, p_renews_on date, p_firm_id uuid, p_version integer, p_time_zone text)', 'own', NULL,
   'a current member of the firm the call acts for saves a renewal''s with whom and date from a version, when the level rule gives them its account; refused as add_renewal is, and 42501 in words for one who sees the account but may not change it'),
  ('delete_renewal(p_renewal_id uuid, p_firm_id uuid, p_version integer)', 'own', NULL,
   'a current member of the firm the call acts for deletes a renewal from a version, by the level rule, except one a win made (PT409); refused as update_renewal is'),
  ('mark_renewal_not_renewed(p_renewal_id uuid, p_not_renewed_on date, p_firm_id uuid, p_version integer, p_time_zone text)', 'own', NULL,
   'a current member of the firm the call acts for marks a renewal "Didn''t renew" on a day, ending the placement it came from, by the level rule and from a version; refused as update_renewal is'),
  ('undo_renewal_not_renewed(p_renewal_id uuid, p_firm_id uuid, p_version integer, p_time_zone text)', 'own', NULL,
   'a current member of the firm the call acts for clears "Didn''t renew" and reopens the placement, by the level rule and from a version; refused as update_renewal is'),
  ('account_renewals(p_firm_id uuid, p_account_id uuid, p_time_zone text)', 'own', NULL,
   'a current member of the firm who may see the account reads its renewals, with days away and whether each is done; NULL for anyone else, as for an account that is not there');
-- CRM-O1.1a (20261120120000_opportunity_page.sql; supabase/tests/opportunity_page.sql): the opportunity's page, its activity and the save of its own fields.
INSERT INTO callable VALUES
  ('opportunity_page(p_firm_id uuid, p_opportunity_id uuid)', 'own', NULL,
   'a current member of the firm (or a support session at its address) who may see the opportunity''s account, by level, reads the opportunity with its stage, account, owner, main contact, quote requests, intake summary and contacts, and whether they may change it; PT404, one answer, for an opportunity that is not there, is another firm''s or may not be seen: another firm''s member, a platform admin, a former member, an agent whose level does not reach its account'),
  ('opportunity_activity(p_firm_id uuid, p_opportunity_id uuid, p_filter text, p_limit integer, p_offset integer)', 'own', NULL,
   'the same for a page of the opportunity''s calls, notes and tasks, its quote requests'' events and its record history with its stage changes, newest first, narrowed to all, calls, notes, tasks or changes; PT404 as the page'),
  ('update_opportunity(p_opportunity_id uuid, p_name text, p_target_start date, p_employees integer, p_main_contact_id uuid, p_expected_close date, p_value numeric, p_source text, p_next_step text, p_owner_id uuid, p_firm_id uuid, p_version integer)', 'own', NULL,
   'a current member of the firm the call acts for saves an opportunity''s own fields from a version, by the level rule on the opportunity''s own owner (an agent their own, a lead their team''s, an owner the firm''s, one with no owner an owner''s), never its stage or account; 42501 for anyone who is no member of that firm, PT423 for a closing firm and a support session, PT404 for an opportunity that is not there or whose account the caller may not see, 55000 on an archived account');
-- CRM-A2.3 (20261120130000_opportunity_create.sql; supabase/tests/opportunity_create.sql): New opportunity on an account.
INSERT INTO callable VALUES
  ('opportunity_create(p_account_id uuid, p_name text, p_target_start date, p_employees integer, p_main_contact_id uuid, p_expected_close date, p_value numeric, p_source text, p_referral_partner_code text, p_next_step text, p_owner_id uuid, p_firm_id uuid, p_renewal_id uuid, p_line text)', 'own', NULL,
   'a current member of the firm the call acts for, who may see the account, makes an opportunity on it (stage Qualifying, no intake), owned by its maker or, by the level rule, by someone they may choose who can see the account; 42501 for anyone who is no member of that firm, PT423 for a closing firm and a support session, PT404 for an account the caller may not see, the same as for one that is not there, 55000 for an archived account, 22023 for a field, a source, a referral partner, a contact or an owner the rules refuse; with a renewal to start (CRM-A2.4b, D-449): 22023 for a renewal that is not this account''s (or not there) or a source other than Renewal, 42501 for a renewal the caller may not change (the renewal change rule), and PT409 for one that is done (marked as not renewed, or renewed by a win) or that an open opportunity already works'),
  ('opportunity_create_context(p_firm_id uuid, p_account_id uuid)', 'own', NULL,
   'the account''s name, archived state and employees, its contacts, the firm''s referral partners and the people who may own a new opportunity of it, to a member of the firm who may see the account; 42501 for anyone else, PT404 for an account the caller may not see');

-- 7.7, N-3.1 and N-3.2 (20261125110000_quote_comparison.sql; supabase/tests/quote_comparison.sql): the comparison of an opportunity's quotes and the notes on it.
INSERT INTO callable VALUES
  ('opportunity_quote_comparison(p_firm_id uuid, p_opportunity_id uuid)', 'own', NULL,
   'a current member of the firm (or a support session at its address) who may see the opportunity''s account, by level, reads one column for each of its quote requests, alphabetical, with the PEO''s current quote (the newest) and the notes on the comparison; PT404, one answer, for an opportunity that is not there, is another firm''s or may not be seen'),
  ('brought_quotes_list(p_firm_id uuid, p_opportunity_id uuid)', 'own', NULL,
   'a current member of the firm (or a support session at its address) who may see the opportunity''s account, by level, reads the quotes the firm already had and put on it; PT404 for an opportunity that is not there, is another firm''s or may not be seen'),
  ('save_brought_quote(p_firm_id uuid, p_opportunity_id uuid, p_peo_name text, p_kind text, p_received_on date, p_expires_on date, p_start_on date, p_admin_fee numeric, p_admin_fee_basis text, p_one_off_fees jsonb, p_workers_comp jsonb, p_unemployment jsonb, p_medical jsonb, p_note text, p_annual_premium numeric, p_experience_mod numeric, p_minimum_premium numeric, p_file_names text[], p_fee_includes text[], p_medical_rates_are text)', 'own', NULL,
   'a current member of the firm the call acts for puts a quote the firm already had on an open opportunity they may see, replacing that PEO''s; 42501 for anyone who is no member of that firm, PT404 for another firm''s opportunity as for one that is not there'),
  ('remove_brought_quote(p_firm_id uuid, p_opportunity_id uuid, p_id bigint)', 'own', NULL,
   'a current member of the firm the call acts for takes one of those quotes off an open opportunity they may see; refused as save_brought_quote is'),
  ('add_comparison_note(p_firm_id uuid, p_opportunity_id uuid, p_quote_request_id bigint, p_area text, p_visibility text, p_body text)', 'own', NULL,
   'a current member of the firm the call acts for adds a note, marked internal or for the client, to the comparison of an opportunity they may see, about one of its PEOs and a cost area or about the comparison as a whole; 42501 for anyone who is no member of that firm, PT404 for an opportunity that is not there, is another firm''s or may not be seen, PT423 for a closing firm or a support session, 55000 for an archived account');
-- Sendable (BR-1.3, BR-1.4, BR-2.2; 20261127090000): each firm-scoped one asks the firm itself and is probed with two firms below (4e); supabase/tests/sendable.sql holds their rules.
INSERT INTO callable VALUES
  ('add_firm_market_contact(p_firm_id uuid, p_peo_id bigint, p_name text, p_role text, p_email text, p_phone text)', 'own', NULL,
   'a current member of the firm the call acts for adds a contact of that firm''s at a listed market; 42501 for anyone who is no member of it, PT423 for a closing firm or a support session'),
  ('remove_firm_market_contact(p_firm_id uuid, p_contact_id bigint)', 'own', NULL,
   'a current member of the firm the call acts for removes one of that firm''s contacts at a market; PT404 for another firm''s as for one that is not there'),
  ('firm_market_contacts_list(p_firm_id uuid)', 'own', NULL, 'a current member of the firm the call acts for reads that firm''s contacts at every market; 42501 for anyone else'),
  ('request_market(p_firm_id uuid, p_name text, p_line text, p_contact_name text, p_contact_email text, p_note text)', 'own', NULL,
   'a current member of the firm the call acts for asks for a PEO or carrier that isn''t listed; 42501 for anyone who is no member of it'),
  ('firm_market_requests(p_firm_id uuid)', 'own', NULL, 'a current member of the firm the call acts for reads that firm''s requests for a market and their answers; 42501 for anyone else'),
  ('admin_market_requests()', 'admin', 'SELECT public.admin_market_requests()', 'every firm''s requests for a market, for platform admins only: they keep the list of markets'),
  ('admin_answer_market_request(p_request_id bigint, p_listed boolean, p_answer text, p_peo_id bigint)', 'admin', 'SELECT public.admin_answer_market_request(0, false, ''probe'', NULL)',
   'a platform admin answers a firm''s request for a market, once'),
  ('set_firm_market_contract(p_firm_id uuid, p_peo_id bigint, p_contracted boolean, p_partner_code text, p_referral_tool text)', 'own', NULL, 'a current owner of the firm the call acts for says whether it has a contract with a market; 42501 for every other caller'),
  ('firm_market_contracts_list(p_firm_id uuid)', 'own', NULL, 'a current member of the firm the call acts for reads which markets that firm has a contract with; 42501 for anyone else'),
  ('set_firm_npn(p_firm_id uuid, p_npn text)', 'own', NULL, 'a current owner of the firm the call acts for sets its National Producer Number; 42501 for every other caller'),
  ('add_firm_licence(p_firm_id uuid, p_state text, p_line text, p_licence_number text, p_expires_on date)', 'own', NULL,
   'a current owner of the firm the call acts for records a licence of that firm''s; 42501 for every other caller'),
  ('remove_firm_licence(p_firm_id uuid, p_licence_id bigint)', 'own', NULL, 'a current owner of the firm the call acts for removes one of that firm''s licences; 42501 for every other caller'),
  ('firm_licence_record(p_firm_id uuid)', 'own', NULL, 'a current member of the firm the call acts for reads that firm''s producer number and licences; 42501 for anyone else'),
  ('admin_firm_licence_record(p_firm_id uuid)', 'admin', 'SELECT public.admin_firm_licence_record(%2$L)', 'a platform admin reads a firm''s producer number and licences before approving it (Q-1.1)'),
  ('admin_record_licence_check(p_firm_id uuid)', 'admin', 'SELECT public.admin_record_licence_check(%2$L)', 'a platform admin records that they checked a firm''s licences; never a firm they belong to');
-- The daily summary and the request emails (BR-3.3, BR-3.6; 20261129090000): a person's own settings; supabase/tests/daily_summary.sql holds their rules.
INSERT INTO callable VALUES
  ('my_summary_settings()', 'own', NULL, 'whether the caller gets the daily summary and the time zone their morning is in; about the caller only; a signed-out caller or a guest is refused'),
  ('set_my_summary_settings(p_daily_summary boolean, p_time_zone text)', 'own', NULL, 'the caller turns their own daily summary on or off and chooses their own time zone; about the caller only'),
  ('note_my_time_zone(p_time_zone text)', 'own', NULL, 'keeps the time zone the caller''s browser reports when they have none yet; about the caller only, and does nothing for anyone else');
-- Merging two leads (BR-5.4, CRM-S4.3, 20261207090000): each asks the firm itself; probed with two firms below (4e).
INSERT INTO callable VALUES
  ('merge_leads_preview(p_firm_id uuid, p_kept_id uuid, p_removed_id uuid)', 'own', NULL,
   'a current member of the firm who may see both leads reads them side by side with what a merge would move; PT404 for a lead that is not there or not theirs to see'),
  ('merge_leads(p_kept_id uuid, p_removed_id uuid, p_choices jsonb, p_kept_version integer, p_removed_version integer, p_firm_id uuid)', 'own', NULL,
   'a current member of the firm who may change both leads merges them; PT404 for a lead that is not there or not theirs to see, 42501 for one they may not change'),
  ('resolve_merged_lead(p_firm_id uuid, p_id uuid)', 'own', NULL,
   'a current member of the firm the call acts for is led from a merged-away lead''s address to the kept lead, if they may see it; nothing otherwise');
-- Leads in the menu's search (BR-5.4, 20261205090000): asks the firm itself; probed with two firms below (4e).
INSERT INTO callable VALUES
  ('search_leads(p_firm_id uuid, p_query text)', 'own', NULL, 'a current member of the firm the call acts for finds that firm''s leads they may see by the level rule; 42501 for anyone else');
-- Reports (BR-6.1, 20261204090000): the five reports ask the firm itself; probed with two firms below (4e).
INSERT INTO callable VALUES
  ('firm_reports(p_firm_id uuid, p_from date, p_to date, p_whose text, p_line text, p_time_zone text)', 'own', NULL,
   'a current member of the firm the call acts for reads counts, sums and lists of that firm''s records, each by the level rule, commission for an owner only; 42501 for anyone else');
-- Templates (BR-3.5, 20261203090000): each asks the firm itself; probed with two firms below (4e).
INSERT INTO callable VALUES
  ('firm_message_templates(p_firm_id uuid)', 'own', NULL, 'a current member of the firm the call acts for reads that firm''s own opening text for its messages; 42501 for anyone else'),
  ('set_firm_message_template(p_firm_id uuid, p_kind text, p_body text)', 'own', NULL, 'a current owner of the firm sets or clears its opening text for one kind of message; 42501 for every other caller');
-- The client's comparison (BR-4.2, BR-4.3, 20261224090000): each asks the firm itself; probed with two firms below (4e).
INSERT INTO callable VALUES
  ('packet_firm(p_session_id uuid)', 'own', NULL, 'the name and logo of the firm an intake is with, for its employer or a current member of that firm; 42501 for anyone else (P-3.1)'),
  ('firm_client_comparison(p_firm_id uuid)', 'own', NULL, 'a current member of the firm the call acts for reads whether that firm may make a client''s copy, and its logo; 42501 for anyone else'),
  ('set_firm_logo(p_firm_id uuid, p_logo text)', 'own', NULL, 'a current owner of the firm sets or removes its logo; 42501 for every other caller');
-- Email settings (CRM-X2.1, 20261208090000): a person's own signature, and an owner's view of the firm's mailboxes with a reminder for the rest.
INSERT INTO callable VALUES
  ('my_email_signature()', 'own', NULL, 'the caller''s own email signature; about the caller only; a signed-out caller or a guest is refused'),
  ('set_my_email_signature(p_signature text)', 'own', NULL, 'the caller sets or clears their own email signature; about the caller only'),
  ('firm_mailbox_status(p_firm_id uuid)', 'own', NULL, 'a current owner of the firm, or a support session there, reads how many of its members have connected a mailbox and who has not; 42501 for every other caller'),
  ('remind_to_connect_mailbox(p_firm_id uuid)', 'own', NULL, 'a current owner of a writable firm queues a reminder to each member with no mailbox, once a day each; 42501 for every other caller');
-- Ways into New quote (#242, 20261209090000): an account's certified answers to start from, and an intake started from them; each asks the firm itself, probed
-- with two firms below (4e).
INSERT INTO callable VALUES
  ('account_certified_answers(p_account_id uuid, p_firm_id uuid)', 'own', NULL, 'a current member of the firm who may see the account reads, for each line, the File ID and version an intake could start from, never an answer; PT404 for an account they may not see, 42501 for anyone else'),
  ('start_broker_intake_from_certified(p_opportunity_id uuid, p_firm_id uuid)', 'own', NULL, 'a current member of a writable firm starts the intake of one of its opportunities with the answers certified for another of the account''s, as start_broker_intake does; the same refusal for another firm''s opportunity as for one that does not exist');
-- The duplicate warning for a new lead (BR-5.4, 20261202090000): asks the firm itself; probed with two firms below (4e).
INSERT INTO callable VALUES
  ('duplicate_lead_check(p_firm_id uuid, p_name text, p_business text, p_email text, p_state text)', 'own', NULL,
   'a current member of the firm the call acts for is told which of that firm''s leads and accounts may be the one being typed: one they may see by name, one they may not only that it exists and whom to ask; 42501 for anyone else');
-- Roles, teams and visibility (CRM-X1.1, 20261201090000): an owner's, each asking the firm itself; probed with two firms below (4e).
INSERT INTO callable VALUES
  ('change_member(p_firm_id uuid, p_user_id uuid, p_role text, p_team_id uuid)', 'own', NULL, 'a current owner of the firm gives one of its members another role or team; 42501 for every other caller, PT423 for a closing firm or a support session'),
  ('save_team(p_firm_id uuid, p_team_id uuid, p_name text, p_parent_team_id uuid)', 'own', NULL, 'a current owner of the firm makes, renames or moves one of its teams; 42501 for every other caller'),
  ('delete_team(p_firm_id uuid, p_team_id uuid)', 'own', NULL, 'a current owner of the firm deletes one of its teams that nobody has belonged to; 42501 for every other caller'),
  ('set_firm_visibility(p_firm_id uuid, p_visibility text)', 'own', NULL, 'a current owner of the firm sets whether everyone sees every record or each person their own; 42501 for every other caller'),
  ('firm_teams_page(p_firm_id uuid)', 'own', NULL, 'a current owner of the firm (or a support session) reads its teams, its members'' roles and teams, and the setting; 42501 for anyone else');
-- Import (CRM-X4.1, 20261130090000): each asks the firm itself, and that the caller is an owner or a lead of it; probed with two firms below (4e).
INSERT INTO callable VALUES
  ('import_preview(p_firm_id uuid, p_kind text, p_rows jsonb)', 'own', NULL, 'an owner or a lead of the firm the call acts for reads what a set of rows would make, and nothing is made; 42501 for anyone else'),
  ('start_import(p_firm_id uuid, p_kind text, p_file_name text, p_total_rows integer)', 'own', NULL, 'an owner or a lead of the firm the call acts for starts an import; 42501 for anyone else, PT423 for a closing firm or a support session'),
  ('import_rows(p_firm_id uuid, p_import_id uuid, p_rows jsonb)', 'own', NULL, 'the person who started an import of their firm sends some of its rows; PT404 for another person''s or another firm''s import'),
  ('imports_list(p_firm_id uuid)', 'own', NULL, 'an owner reads every import of the firm the call acts for, a lead their own; 42501 for anyone else'),
  ('import_problems(p_firm_id uuid, p_import_id uuid)', 'own', NULL, 'the rows of an import that made nothing, for an owner of its firm or the lead who ran it; PT404 for any other import'),
  ('undo_import(p_firm_id uuid, p_import_id uuid)', 'own', NULL, 'an owner of the firm, or the lead who ran it, undoes an import once within 30 days; PT404 for any other import');
-- Home (CRM-H1, 20261128090000): one read of what needs a member, the counts and the panels; it asks the firm itself and is probed with two firms below (4e).
INSERT INTO callable VALUES
  ('home_page(p_firm_id uuid, p_whose text, p_time_zone text)', 'own', NULL,
   'a current member of the firm the call acts for (or a support session at its address) reads Home: what needs them, the counts and the panels, each by the level rule and, for their own, by what they own; 42501 for anyone who is no member of that firm');
-- CRM-O1.3b review (20261121170000_opportunity_outcome.sql; supabase/tests/opportunity_outcome.sql): the outcome of an opportunity, in one read.
INSERT INTO callable VALUES
  ('opportunity_outcome(p_firm_id uuid, p_opportunity_id uuid)', 'own', NULL,
   'a current member of the firm (or a support session at its address) who may see the opportunity''s account, by level, reads how the opportunity ended: its lost reason and note, the placement a win made with its commission, the renewal made with it, the payments received and each quote request''s close reason and proposed start; PT404, one answer, for an opportunity that is not there, is another firm''s or may not be seen, as opportunity_page answers');
-- CRM-O1.3a (20261120121000_won_lost_commission.sql; supabase/tests/won_lost_commission.sql): won, lost and reopen, and the commission received.
INSERT INTO callable VALUES
  ('opportunity_mark_won(p_opportunity_id uuid, p_quote_request_id bigint, p_start_date date, p_renewal_date date, p_broker_of_record text, p_firm_id uuid, p_version integer, p_commission_basis text, p_commission_rate numeric, p_commission_expected_yearly numeric, p_time_zone text)', 'own', NULL,
   'a current member of the firm the call acts for marks an opportunity won on the quote the employer took, when the level rule gives them it, from a version: the submission won, the other open quotes closed, the placement and its renewal made, all or none; 42501 for anyone who is no member of that firm, PT423 for a closing firm and a support session, PT404 for an opportunity the caller may not see, the same as for one that is not there'),
  ('opportunity_mark_lost(p_opportunity_id uuid, p_reason text, p_note text, p_firm_id uuid, p_version integer)', 'own', NULL,
   'a current member of the firm marks an opportunity lost for a reason from the list, when the level rule gives them it, from a version; refused as opportunity_mark_won is'),
  ('opportunity_mark_won_and_withdraw(p_opportunity_id uuid, p_quote_request_id bigint, p_start_date date, p_renewal_date date, p_broker_of_record text, p_firm_id uuid, p_version integer, p_commission_basis text, p_commission_rate numeric, p_commission_expected_yearly numeric, p_time_zone text, p_subject text, p_body text)', 'own', NULL,
   'a current member of the firm the call acts for marks an opportunity won as opportunity_mark_won does and, in the same transaction, sends the one note on each still-open PEO''s own thread from their own mailbox (5.0y); 42501 for anyone who is no member of that firm, PT423 for a closing firm and a support session, PT412 with no mailbox, 22023 outside 6.2''s limits, and nothing moves when any step is refused'),
  ('opportunity_mark_lost_and_withdraw(p_opportunity_id uuid, p_reason text, p_note text, p_firm_id uuid, p_version integer, p_subject text, p_body text)', 'own', NULL,
   'the same for marking it lost: every PEO still open is sent the note (there is no winner); refused as opportunity_mark_won_and_withdraw is'),
  ('opportunity_reopen(p_opportunity_id uuid, p_firm_id uuid, p_version integer)', 'own', NULL,
   'the record owner of an opportunity or an owner of the firm reopens it, won or lost, from a version; refused as opportunity_mark_won is, and 42501 in words for one who may see it but is neither'),
  ('record_commission_payment(p_placement_id uuid, p_received_on date, p_amount numeric, p_note text, p_firm_id uuid)', 'own', NULL,
   'a current member of the firm records commission received against a placement won from an opportunity, when the level rule gives them that opportunity (PT409 for a placement made by hand); refused as opportunity_mark_won is'),
  ('update_commission_payment(p_payment_id uuid, p_received_on date, p_amount numeric, p_note text, p_firm_id uuid, p_version integer)', 'own', NULL,
   'the same for saving a payment from a version; refused as record_commission_payment is'),
  ('delete_commission_payment(p_payment_id uuid, p_firm_id uuid, p_version integer)', 'own', NULL,
   'the same for deleting a payment from a version; refused as record_commission_payment is'),
  ('set_placement_commission(p_placement_id uuid, p_firm_id uuid, p_version integer, p_basis text, p_rate numeric, p_expected_yearly numeric)', 'own', NULL,
   'a current member of the firm adds, changes or clears the commission a placement expects, when the level rule gives them its opportunity, from a version; refused as record_commission_payment is, and conflict-shaped for a stale version');

-- CRM-S4.3b (20261121100000_merge_records.sql; supabase/tests/merge_records.sql): merging accounts and contacts, keeping two separate, and the old address of a merged-away record.
INSERT INTO callable VALUES
  ('merge_preview(p_firm_id uuid, p_kind text, p_kept_id uuid, p_removed_id uuid)', 'own', NULL,
   'a current member of the firm the call acts for, who may see both records, reads them side by side with the fields that differ, what would move and, in words, why they may not merge them; 42501 for anyone who is no member of that firm, PT404 for a record the caller may not see, the same as for one that is not there'),
  ('merge_accounts(p_kept_id uuid, p_removed_id uuid, p_choices jsonb, p_kept_version integer, p_removed_version integer, p_firm_id uuid)', 'own', NULL,
   'a current member of the firm the call acts for, who may change both accounts by the level rule, merges two accounts of that firm into the kept one; 42501 for anyone who is no member of that firm or may not change both, PT423 for a closing firm and a support session, PT404 for an account the caller may not see, the same as for one that is not there'),
  ('merge_contacts(p_kept_id uuid, p_removed_id uuid, p_choices jsonb, p_kept_version integer, p_removed_version integer, p_firm_id uuid)', 'own', NULL,
   'the same for two contacts of one account; 22023 for two contacts of two accounts; 42501 for anyone who is no member of that firm or may not change both, PT423 for a closing firm and a support session, PT404 for a contact the caller may not see, the same as for one that is not there'),
  ('account_keep_separate(p_account_id uuid, p_firm_id uuid)', 'own', NULL,
   'a current member of the firm the call acts for, who may change an account by the level rule, clears its possible-duplicate mark; 42501 for anyone who is no member of that firm or may not change it, PT423 for a closing firm and a support session, PT404 for an account the caller may not see, the same as for one that is not there'),
  ('resolve_merged_record(p_firm_id uuid, p_kind text, p_id uuid)', 'own', NULL,
   'a current member of the firm the call acts for is led from the old address of a merged-away account or contact to the record it became, when they may see that record; NULL for anyone else, the same as for an address that was never merged; 42501 for anyone who is no member of that firm');
-- CRM-L2.1 (20261122220000_lead_page.sql; supabase/tests/lead_page.sql): a lead's page, its save, Not a fit and Reopen, and its calls, notes and tasks.
INSERT INTO callable VALUES
  ('lead_page(p_firm_id uuid, p_lead_id uuid)', 'own', NULL,
   'a current member of the firm (or a support session at its address) reads the page of a lead they may see, by the level rule (one in the bin an owner''s or support''s); NULL, the same as for a lead that is not there, for anyone else'),
  ('lead_activity(p_firm_id uuid, p_lead_id uuid, p_filter text, p_limit integer, p_offset integer)', 'own', NULL,
   'the same for a page of the lead''s calls, notes and tasks; NULL for anyone else'),
  ('lead_activity_options(p_firm_id uuid, p_lead_id uuid)', 'own', NULL,
   'the firm''s current members a task on a lead they may see can be for; NULL for anyone else'),
  ('update_lead(p_lead_id uuid, p_name text, p_title text, p_business text, p_email text, p_phone text, p_city text, p_state text, p_employees integer, p_current_provider text, p_note text, p_owner_id uuid, p_firm_id uuid, p_version integer)', 'own', NULL,
   'a current member of the firm the call acts for saves a lead''s own fields from a version, by the level rule on its owner; 42501 for anyone who is no member of that firm, PT423 for a closing firm and a support session, PT404 for a lead the caller may not see, the same as for one that is not there, 55000 for one Converted, Not a fit or in the bin'),
  ('mark_lead_not_fit(p_lead_id uuid, p_reason text, p_firm_id uuid)', 'own', NULL,
   'a current member of the firm the call acts for marks a lead Not a fit with a reason, by the level rule; refused as update_lead is'),
  ('reopen_lead(p_lead_id uuid, p_firm_id uuid)', 'own', NULL,
   'a current member of the firm the call acts for reopens a Not a fit lead, by the level rule; refused as update_lead is'),
  ('log_lead_activity(p_kind text, p_lead_id uuid, p_at timestamp with time zone, p_outcome text, p_body text, p_title text, p_due_on date, p_for uuid, p_follow_up_title text, p_follow_up_due_on date, p_follow_up_for uuid, p_firm_id uuid)', 'own', NULL,
   'a current member of the firm the call acts for, who may see the lead, logs a call, a note or a task on it; 42501 for anyone who is no member of that firm, PT423 for a closing firm and a support session, PT404 for a lead the caller may not see or that is not there, 55000 for one Converted, Not a fit or in the bin');
-- CRM-L2.2 (20261122250000_convert_lead.sql; supabase/tests/convert_lead.sql): converting a lead, and the possible matches its dialog offers.
INSERT INTO callable VALUES
  ('lead_convert_context(p_firm_id uuid, p_lead_id uuid)', 'own', NULL,
   'a current member of the firm (or a support session at its address) reads the accounts that may be the same business as a lead they may see, by the duplicate match, only those they may see and none archived; PT404, the same as for a lead that is not there, for one they may not see; 42501 for anyone who is no member of that firm'),
  ('convert_lead(p_lead_id uuid, p_account_id uuid, p_make_contact boolean, p_first_name text, p_last_name text, p_contact_email text, p_contact_phone text, p_make_opportunity boolean, p_opportunity_name text, p_target_start date, p_firm_id uuid)', 'own', NULL,
   'a current member of the firm the call acts for converts a New or Working lead they may change, by the level rule, into an account (made or chosen), a contact and an opportunity, all or none; 42501 for anyone who is no member of that firm, PT423 for a closing firm and a support session, PT404 for a lead the caller may not see or an account they may not see, 55000 for a lead Converted, Not a fit or in the bin or an archived account, 22023 in words for what is wrong with a contact or the opportunity');
-- CRM-S1.2b (20261119230000_search_everywhere.sql; supabase/tests/search_everywhere.sql): search, and each person's recent records.
INSERT INTO callable VALUES
  ('search_records(p_firm_id uuid, p_query text)', 'own', NULL,
   'a current member of the firm (or a support session at its address) finds the accounts, contacts, opportunities and quotes of that firm that they may see, by level, whose own fields hold every word typed, five of each kind; never an intake''s answers; 42501 for anyone who is no member of the firm, a platform admin without a session, a former member and another firm''s member'),
  ('note_recent_record(p_kind text, p_id text, p_firm_id uuid)', 'own', NULL,
   'a current member of the firm the call acts for puts a record they may see at the top of their own recent records; false, the same as for a record that is not there, for one they may not see; 42501 for anyone who is no member of that firm, PT423 for a closing firm and a support session'),
  ('my_recent_records(p_firm_id uuid, p_limit integer)', 'own', NULL,
   'a current member of the firm (or a support session at its address, which has none) reads their own last opened records of that firm, those they may still see; 42501 for anyone who is no member of the firm');
-- CRM-S5.2 (20261118130000_record_history.sql): the history of a record.
INSERT INTO callable VALUES
  ('record_history_list(p_firm_id uuid, p_table text, p_key text, p_limit integer, p_after_at timestamp with time zone, p_after_key uuid)', 'own', NULL,
   'a current member of the record''s firm (or a support session at its address) reads the history of a record they may see; PT404 for a record of another firm, one that does not exist and a caller who is no member, all the same; no actor id or email, staff shown as Nevermore');

DO $$
DECLARE
  c record;
  who text;
  stmt text;
  r text;
  cases integer := 0;
  sid constant uuid := pg_temp.id('pa_cert');
  nobody constant uuid := gen_random_uuid();
BEGIN
  FOR c IN SELECT * FROM callable WHERE audience IN ('advisor', 'admin') ORDER BY fn LOOP
    stmt := format(c.call, sid, nobody);
    FOREACH who IN ARRAY ARRAY['signed_out', 'guest_a', 'prospect_a', 'prospect_b', 'advisor_as_guest', 'advisor', 'admin'] LOOP
      PERFORM pg_temp.become(who);
      r := pg_temp.attempt(stmt);
      RESET ROLE;
      IF (c.audience = 'advisor' AND who IN ('advisor', 'admin')) OR (c.audience = 'admin' AND who = 'admin') THEN
        IF r = '42501' THEN RAISE EXCEPTION 'FAIL: % was refused % (%)', who, c.fn, stmt; END IF;
      ELSIF r <> '42501' THEN
        RAISE EXCEPTION 'FAIL: % calling % gave %, expected 42501', who, c.fn, r;
      END IF;
      cases := cases + 1;
    END LOOP;
  END LOOP;

  -- Service-only work: refused to every API role but the service role. A sample by call; part 5 checks the
  -- privilege of every function.
  FOREACH stmt IN ARRAY ARRAY[
    'SELECT public.expire_idle_intakes(1)',
    'SELECT count(*) FROM public.claim_outbox_events(ARRAY[''advisor_notification''], 1, 5, 600)',
    'SELECT public.reconcile_outbox_events(1)',
    'SELECT public.consume_ip_quota(repeat(''b'', 64), 20, 400)',
    'SELECT public.consume_global_ai_budget(2000)',
    'SELECT public.record_ops_event(''ai_failed'', ''probe'', NULL, NULL, NULL, NULL)',
    'SELECT count(*) FROM public.claim_ops_alerts()',
    'SELECT public.run_retention()',
    'SELECT public.queue_draft_expiry_reminders(1)',
    format('SELECT public.record_document_uploaded(%L)', nobody),
    'SELECT public.record_inbound_mail(''probe'', ARRAY[''x''], ''a@b.example'', NULL, NULL, NULL, NULL, NULL, false, NULL, false, NULL)',
    'SELECT public.record_reply_suggestion(0, ''acknowledged'')',
    'SELECT public.record_inbound_attachment(0, ''probe'', ''x.pdf'', NULL, 1, NULL)',
    'SELECT public.finish_inbound_attachment(0, ''clean'', NULL, ''peo-mail'', ''x'')',
    format('SELECT public.plan_mail_move(0, NULL, %L)', nobody),
    format('SELECT public.apply_mail_move(0, NULL, %L, NULL)', nobody),
    format('SELECT public.plan_held_mail_discard(0, %L)', nobody),
    format('SELECT public.finish_held_mail_discard(0, %L)', nobody),
    'SELECT count(*) FROM public.held_mail_due(1)',
    format('SELECT public.outbox_alert_recipients(%L)', nobody),
    format('SELECT public.outbox_owner_recipients(%L)', nobody),
    'SELECT public.prune_firm_outbox_events()',
    format('SELECT public.end_membership_now(0, %L)', 'probe'),
    format('SELECT public.mailbox_store(%L, ''google'', ''advisor@example.test'', ''https://www.googleapis.com/auth/gmail.send'', ''ciphertext'', ''iv'')', pg_temp.id('advisor')),
    format('SELECT public.mailbox_secret(%L)', nobody),
    format('SELECT public.mailbox_delete(%L)', nobody),
    'SELECT public.drop_mailboxes_of_former_members()',
    'SELECT public.queue_retention_deletions(1)',
    'SELECT count(*) FROM public.claim_intake_deletions(1, 600)',
    'SELECT count(*) FROM public.claim_document_scans(1, 60)',
    'SELECT count(*) FROM public.document_scan_orphans(10)',
    format('SELECT count(*) FROM public.intake_stored_files(%L, %L)', sid, pg_temp.id('prospect_a')),
    format('SELECT public.complete_intake_deletion(%L, 0)', nobody),
    format('SELECT public.fail_intake_deletion(%L, ''probe'', 60)', nobody),
    'SELECT public.record_census_template_scan(0, ''failed'', NULL)',
    'SELECT count(*) FROM public.claim_conversation_mail(1, 5, 600)',
    format('SELECT public.complete_conversation_mail(%L, 1, ''probe'')', nobody),
    format('SELECT public.fail_conversation_mail(%L, 1, ''refused'', ''probe'', NULL)', nobody),
    format('SELECT public.record_conversation_attachment(%L, ''probe'', ''x.pdf'', NULL, 1, NULL)', nobody),
    format('SELECT public.finish_conversation_attachment(%L, ''clean'', NULL, ''contact-mail'', ''x'')', nobody),
    'SELECT count(*) FROM public.claim_peo_mail(1, 5, 600)',
    format('SELECT public.complete_peo_mail(%L, 1, ''probe'')', nobody),
    format('SELECT public.fail_peo_mail(%L, 1, ''refused'', ''probe'', NULL)', nobody)
  ] LOOP
    FOREACH who IN ARRAY ARRAY['signed_out', 'guest_a', 'prospect_a', 'advisor', 'admin'] LOOP
      PERFORM pg_temp.become(who);
      r := pg_temp.attempt(stmt);
      RESET ROLE;
      IF r <> '42501' THEN RAISE EXCEPTION 'FAIL: % running % gave %, expected 42501', who, stmt, r; END IF;
      cases := cases + 1;
    END LOOP;
    PERFORM pg_temp.become('service');
    r := pg_temp.attempt(stmt);
    RESET ROLE;
    IF r = '42501' THEN RAISE EXCEPTION 'FAIL: the service role was refused %', stmt; END IF;
    cases := cases + 1;
  END LOOP;
  PERFORM set_config('request.jwt.claims', '', false);
  RAISE NOTICE 'data_isolation: % function cases passed', cases;
END $$;

-- ---------- 4b. prospects against advisor records; advisors against everything they don't own ----------
DO $$
DECLARE
  sid constant uuid := pg_temp.id('pa_cert');
  pa constant uuid := pg_temp.id('prospect_a');
  adv constant uuid := pg_temp.id('advisor');
  doc uuid := (SELECT d.id FROM public.documents d WHERE d.session_id = pg_temp.id('pa_cert'));
  ms text := (SELECT v.storage_path FROM public.manuscript_versions v WHERE v.session_id = pg_temp.id('pa_cert'));
  t text;
  who text;
BEGIN
  -- The prospect whose submission it is sees none of the advisor's work on it, and can't add to it.
  FOREACH who IN ARRAY ARRAY['prospect_a', 'guest_a', 'signed_out'] LOOP
    PERFORM pg_temp.become(who);
    FOREACH t IN ARRAY ARRAY['advisor_notes', 'advisor_field_reviews', 'advisor_review_events', 'submission_workflow',
                             'submission_status_history', 'manuscript_versions', 'intake_lifecycle_events', 'outbox_events',
                             'intake_deletions', 'ops_events', 'ai_extraction_events', 'document_events'] LOOP
      IF pg_temp.visible(format('public.%I WHERE session_id = %L', t, sid)) <> 0 THEN
        RAISE EXCEPTION 'FAIL: % can read % about prospect A''s submission', who, t;
      END IF;
    END LOOP;
    -- Only their own final Manuscript's file, for the prospect whose submission it is.
    IF pg_temp.visible(format('storage.objects WHERE bucket_id = %L AND name IS DISTINCT FROM %L', 'manuscripts',
                              CASE WHEN who = 'prospect_a' THEN ms END)) <> 0 THEN
      RAISE EXCEPTION 'FAIL: % can read a stored Manuscript that isn''t their final one', who;
    END IF;
    PERFORM pg_temp.refused(format('INSERT INTO public.advisor_notes (session_id, author_id, body) VALUES (%L, %L, %L)', sid, COALESCE(pa, adv), 'x'), who || ' adding an advisor note');
    PERFORM pg_temp.refused(format('INSERT INTO public.user_roles (user_id, role) VALUES (%L, %L)', pa, 'advisor'), who || ' granting a role');
    PERFORM pg_temp.refused(format('INSERT INTO public.ops_events (kind, source) VALUES (%L, %L)', 'app_error', 'forged'), who || ' writing an ops event directly');
    PERFORM pg_temp.refused(format('INSERT INTO public.intake_deletions (session_id, trigger, reason) VALUES (%L, %L, %L)', sid, 'request', 'x'), who || ' queueing a deletion directly');
    PERFORM pg_temp.refused(format('INSERT INTO storage.objects (bucket_id, name) VALUES (%L, %L)', 'manuscripts', sid || '/forged.pdf'), who || ' storing a Manuscript');
  END LOOP;
  -- What the prospect is meant to see: the shared status of their own submission, and its final Manuscript.
  PERFORM pg_temp.become('prospect_a');
  IF public.prospect_submission_status(sid) IS DISTINCT FROM 'under_review' THEN RAISE EXCEPTION 'FAIL: prospect A can''t see their own shared status'; END IF;
  IF (SELECT f.storage_path FROM public.prospect_final_manuscript(sid) f) IS DISTINCT FROM ms
     OR pg_temp.visible(format('storage.objects WHERE bucket_id = %L AND name = %L', 'manuscripts', ms)) <> 1 THEN
    RAISE EXCEPTION 'FAIL: prospect A can''t fetch their own final Manuscript';
  END IF;

  -- Advisors: read the operational data they work with, nothing beyond it, and change nothing a prospect owns.
  FOREACH who IN ARRAY ARRAY['advisor', 'advisor_as_guest'] LOOP
    PERFORM pg_temp.become(who);
    IF pg_temp.visible('public.ops_events') <> 0 OR pg_temp.visible('public.ops_alerts') <> 0 THEN RAISE EXCEPTION 'FAIL: % can read monitoring events', who; END IF;
    IF pg_temp.visible(format('public.user_roles WHERE user_id <> %L', adv)) <> 0 THEN RAISE EXCEPTION 'FAIL: % can read other people''s roles', who; END IF;
    PERFORM pg_temp.changes_nothing(format('UPDATE public.chamber_sessions SET chamber_data = %L WHERE id = %L', '{"company_name":"Advisor edit"}', sid), who || ' changed a prospect''s answers');
    PERFORM pg_temp.changes_nothing(format('UPDATE public.chamber_sessions SET transcript = %L WHERE id = %L', '[]', sid), who || ' changed a prospect''s conversation');
    PERFORM pg_temp.changes_nothing(format('DELETE FROM public.chamber_sessions WHERE id = %L', sid), who || ' deleted an intake');
    PERFORM pg_temp.changes_nothing(format('UPDATE public.documents SET status = %L WHERE id = %L', 'extracted', doc), who || ' changed a prospect''s document');
    PERFORM pg_temp.changes_nothing(format('DELETE FROM public.documents WHERE id = %L', doc), who || ' deleted a prospect''s document');
    PERFORM pg_temp.changes_nothing(format('DELETE FROM storage.objects WHERE bucket_id = %L', 'documents'), who || ' deleted a prospect''s file');
    PERFORM pg_temp.changes_nothing(format('UPDATE storage.objects SET name = name || %L WHERE bucket_id = %L', '.x', 'documents'), who || ' moved a prospect''s file');
    PERFORM pg_temp.refused(format('INSERT INTO storage.objects (bucket_id, name) VALUES (%L, %L)', 'documents', pa || '/' || sid || '/advisor.csv'), who || ' storing a file in a prospect''s folder');
    PERFORM pg_temp.refused(format('INSERT INTO public.documents (user_id, session_id, file_name, file_size, storage_path) VALUES (%L, %L, %L, %L, %L)',
      adv, sid, 'a.csv', '1 KB', adv || '/' || sid || '/a.csv'), who || ' attaching a document to a prospect''s intake');
    PERFORM pg_temp.changes_nothing(format('UPDATE public.profiles SET contact_name = %L WHERE user_id = %L', 'x', pa), who || ' changed a prospect''s profile');
    PERFORM pg_temp.changes_nothing(format('UPDATE public.chamber_certifications SET signer_name = %L WHERE session_id = %L', 'x', sid), who || ' changed a certification');
    PERFORM pg_temp.changes_nothing(format('DELETE FROM public.chamber_certifications WHERE session_id = %L', sid), who || ' deleted a certification');
    PERFORM pg_temp.changes_nothing(format('UPDATE public.intake_consents SET consent_text = %L', 'x'), who || ' changed a consent record');
    -- Delete nothing, even of their own records.
    PERFORM pg_temp.changes_nothing(format('DELETE FROM public.advisor_notes WHERE session_id = %L', sid), who || ' deleted a note');
    PERFORM pg_temp.changes_nothing(format('UPDATE public.advisor_notes SET body = %L WHERE session_id = %L', 'x', sid), who || ' edited a note');
    PERFORM pg_temp.changes_nothing(format('DELETE FROM public.submission_status_history WHERE session_id = %L', sid), who || ' deleted status history');
    PERFORM pg_temp.changes_nothing(format('DELETE FROM public.advisor_review_events WHERE session_id = %L', sid), who || ' deleted review history');
    PERFORM pg_temp.changes_nothing(format('DELETE FROM public.manuscript_versions WHERE session_id = %L', sid), who || ' deleted a Manuscript version');
    PERFORM pg_temp.changes_nothing(format('DELETE FROM storage.objects WHERE bucket_id = %L AND name = %L', 'manuscripts', ms), who || ' deleted a recorded Manuscript');
    PERFORM pg_temp.changes_nothing('DELETE FROM public.intake_lifecycle_events', who || ' deleted lifecycle records');
    PERFORM pg_temp.changes_nothing('DELETE FROM public.intake_deletions', who || ' deleted deletion records');
    PERFORM pg_temp.changes_nothing(format('UPDATE public.intake_deletions SET status = %L', 'done'), who || ' marked a deletion done');
    -- Grant no roles, to anyone.
    PERFORM pg_temp.refused(format('INSERT INTO public.user_roles (user_id, role) VALUES (%L, %L)', adv, 'admin'), who || ' making themselves admin');
    PERFORM pg_temp.changes_nothing(format('UPDATE public.user_roles SET role = %L WHERE user_id = %L', 'admin', adv), who || ' promoting themselves');
    PERFORM pg_temp.changes_nothing(format('DELETE FROM public.user_roles WHERE user_id <> %L', adv), who || ' revoking someone''s role');
  END LOOP;

  -- The advisor's account behind a guest token is a guest: none of the advisor-only data.
  PERFORM pg_temp.become('advisor_as_guest');
  IF pg_temp.visible('public.chamber_sessions') <> 0 OR pg_temp.visible('public.advisor_notes') <> 0
     -- A clean PEO template workbook is anyone's who is signed in (the matrix above); no other file is a guest's.
     OR pg_temp.visible('public.intake_consents') <> 0 OR pg_temp.visible('storage.objects WHERE bucket_id <> ''peo-templates''') <> 0 THEN
    RAISE EXCEPTION 'FAIL: a guest token on an advisor''s account reads advisor data';
  END IF;

  -- The PEO catalog (20261115090000), the only way a prospect reads a PEO: as each caller, it never holds a PEO
  -- contact or an admin's id, and only advisors read the name of the person at the PEO a source names (TriNet's
  -- minimum headcount was checked with Dana Reyes) or the contacts' source. Signed out, it is refused.
  FOREACH who IN ARRAY ARRAY['signed_out', 'guest_a', 'guest_b', 'prospect_a', 'prospect_b', 'advisor_as_guest', 'advisor', 'admin'] LOOP
    PERFORM pg_temp.become(who);
    IF who = 'signed_out' THEN
      PERFORM pg_temp.refused('SELECT public.peo_catalog()', 'a signed-out caller reading the PEO catalog');
      CONTINUE;
    END IF;
    DECLARE
      catalog constant text := public.peo_catalog()::text;
      trinet constant jsonb := (SELECT p -> 'profile' FROM jsonb_array_elements(public.peo_catalog()) p WHERE p ->> 'name' = 'TriNet');
    BEGIN
      RESET ROLE;
      IF catalog LIKE '%dana@trinet.example%' OR catalog LIKE '%' || pg_temp.id('admin') || '%' OR catalog LIKE '%' || pg_temp.id('advisor') || '%' THEN
        RAISE EXCEPTION 'FAIL: % reads a PEO contact or an admin''s id in the catalog: %', who, catalog;
      END IF;
      IF trinet ->> 'min_headcount' <> '5' OR trinet -> 'sources' -> 'min_headcount' ->> 'role' <> 'Broker desk'
         OR trinet -> 'sources' -> 'min_headcount' ->> 'checked_on' <> '2026-11-02' THEN
        RAISE EXCEPTION 'FAIL: % doesn''t read TriNet''s profile in use: %', who, trinet;
      END IF;
      IF (catalog LIKE '%Dana Reyes%' OR trinet -> 'sources' ? 'contacts') <> (who IN ('advisor', 'admin')) THEN
        RAISE EXCEPTION 'FAIL: % % the name of a person at the PEO: %', who, CASE WHEN who IN ('advisor', 'admin') THEN 'doesn''t read' ELSE 'reads' END, catalog;
      END IF;
    END;
  END LOOP;

  -- Nobody but the service role makes a bucket public or adds one.
  FOREACH who IN ARRAY ARRAY['signed_out', 'guest_a', 'prospect_a', 'advisor', 'admin'] LOOP
    PERFORM pg_temp.become(who);
    PERFORM pg_temp.changes_nothing('UPDATE storage.buckets SET public = true', who || ' made a bucket public');
    PERFORM pg_temp.refused('INSERT INTO storage.buckets (id, name, public) VALUES (''open'', ''open'', true)', who || ' added a public bucket');
  END LOOP;

  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', false);
  RAISE NOTICE 'data_isolation: advisor record and advisor limit cases passed';
END $$;

-- ---------- 4c. one firm against the other's rows, table by table ----------
-- For every table and bucket that holds a firm's data, each member of one firm and each member of the other: the rows
-- each can see share none (read), the same member counting finds only their own firm's (count: the matrix), and
-- changing or deleting the other's rows touches nothing (change, delete), whatever the table's grants.
CREATE FUNCTION pg_temp.row_ids(src text) RETURNS text[] LANGUAGE plpgsql AS $$
DECLARE ids text[];
BEGIN
  EXECUTE format('SELECT COALESCE(array_agg(ctid::text), ''{}'') FROM %s', src) INTO ids;
  RETURN ids;
EXCEPTION WHEN insufficient_privilege THEN
  -- A table readable column by column (public.firms) gives no access to ctid: its rows are named by its first column.
  BEGIN
    EXECUTE format('SELECT COALESCE(array_agg(%I::text), ''{}'') FROM %s', pg_temp.src_column(src), src) INTO ids;
    RETURN ids;
  EXCEPTION WHEN insufficient_privilege THEN RETURN '{}';
  END;
END $$;

-- The table a matrix source names, and a column to write back to it.
CREATE FUNCTION pg_temp.src_table(src text) RETURNS text LANGUAGE sql AS $$ SELECT split_part(src, ' WHERE ', 1) $$;
CREATE FUNCTION pg_temp.src_column(src text) RETURNS text LANGUAGE sql AS $$
  SELECT attname::text FROM pg_attribute
  WHERE attrelid = pg_temp.src_table(src)::regclass AND attnum > 0 AND NOT attisdropped AND attidentity = '' AND attgenerated = ''
  ORDER BY attnum LIMIT 1
$$;

DO $$
DECLARE
  m record;
  a text;
  b text;
  mine text[];
  theirs text[];
  tbl text;
  col text;
  cases integer := 0;
  pairs text[][] := ARRAY[['advisor', 'agent_b'], ['agent_2', 'owner_b'], ['lead_1', 'agent_b'], ['admin', 'owner_b']];
  i integer;
  swap integer;
BEGIN
  FOR m IN SELECT * FROM matrix WHERE firm_rows IS NOT NULL ORDER BY src LOOP
    tbl := pg_temp.src_table(m.src);
    col := pg_temp.src_column(m.src);
    FOR i IN 1 .. array_length(pairs, 1) LOOP
      FOR swap IN 0 .. 1 LOOP
        a := pairs[i][1 + swap];
        b := pairs[i][2 - swap];
        PERFORM pg_temp.become(a);
        mine := pg_temp.row_ids(m.src);
        PERFORM pg_temp.become(b);
        theirs := pg_temp.row_ids(m.src);
        RESET ROLE;
        IF cardinality(mine) = 0 OR cardinality(theirs) = 0 THEN
          RAISE EXCEPTION 'FAIL: % or % reads nothing of %, so the comparison proves nothing', a, b, m.src;
        END IF;
        IF mine && theirs THEN RAISE EXCEPTION 'FAIL: % and % of different firms both read a row of %', a, b, m.src; END IF;
        PERFORM pg_temp.become(a);
        PERFORM pg_temp.changes_nothing(format('UPDATE %s SET %I = %I WHERE ctid::text = ANY (%L)', tbl, col, col, theirs), a || ' changed a row of ' || b || '''s firm in ' || m.src);
        PERFORM pg_temp.changes_nothing(format('DELETE FROM %s WHERE ctid::text = ANY (%L)', tbl, theirs), a || ' deleted a row of ' || b || '''s firm in ' || m.src);
        RESET ROLE;
        cases := cases + 1;
      END LOOP;
    END LOOP;
  END LOOP;

  -- What a member can add. A note on an intake of the other firm, or a Manuscript in its folder, is refused.
  PERFORM pg_temp.become('advisor');
  PERFORM pg_temp.refused(format('INSERT INTO public.advisor_notes (session_id, author_id, body) VALUES (%L, auth.uid(), %L)', pg_temp.id('pb_cert'), 'x'), 'a member adding a note to another firm''s intake');
  PERFORM pg_temp.expect(format('INSERT INTO public.advisor_notes (session_id, author_id, body) VALUES (%L, auth.uid(), %L)', pg_temp.id('pa_cert'), 'x'), 'rows:1', 'a member adding a note to their own firm''s intake');
  PERFORM pg_temp.expect(format('INSERT INTO storage.objects (bucket_id, name) VALUES (%L, %L)', 'manuscripts', pg_temp.id('pb_cert') || '/v9-other.pdf'), '42501', 'a member storing a Manuscript for another firm''s intake');
  PERFORM pg_temp.expect(format('INSERT INTO storage.objects (bucket_id, name) VALUES (%L, %L)', 'manuscripts', pg_temp.id('pa_cert') || '/v9-own.pdf'), 'rows:1', 'a member storing a Manuscript for their own firm''s intake');
  PERFORM pg_temp.refused(format('INSERT INTO public.advisor_notes (session_id, author_id, body) VALUES (%L, %L, %L)', pg_temp.id('pa_cert'), pg_temp.id('agent_2'), 'x'), 'a member adding a note in a colleague''s name');
  -- No Manuscript is stored for an intake whose deletion is pending (prospect A's open draft).
  PERFORM pg_temp.expect(format('INSERT INTO storage.objects (bucket_id, name) VALUES (%L, %L)', 'manuscripts', pg_temp.id('pa_open') || '/v1-pending.pdf'), '42501', 'a member storing a Manuscript for an intake being deleted');
  PERFORM pg_temp.become('agent_b');
  PERFORM pg_temp.refused(format('INSERT INTO public.advisor_notes (session_id, author_id, body) VALUES (%L, auth.uid(), %L)', pg_temp.id('pa_cert'), 'x'), 'the other firm''s member adding a note to an intake');
  PERFORM pg_temp.expect(format('INSERT INTO storage.objects (bucket_id, name) VALUES (%L, %L)', 'manuscripts', pg_temp.id('pa_cert') || '/v9-other.pdf'), '42501', 'the other firm''s member storing a Manuscript');
  -- An unrecorded Manuscript upload is removable by its own firm's members only.
  RESET ROLE;
  INSERT INTO storage.objects (bucket_id, name) VALUES ('manuscripts', pg_temp.id('pa_cert') || '/v8-unrecorded.pdf');
  PERFORM pg_temp.become('agent_b');
  PERFORM pg_temp.changes_nothing(format('DELETE FROM storage.objects WHERE name = %L', pg_temp.id('pa_cert') || '/v8-unrecorded.pdf'), 'the other firm''s member removing an unrecorded Manuscript upload');
  PERFORM pg_temp.become('advisor');
  PERFORM pg_temp.expect(format('DELETE FROM storage.objects WHERE name = %L', pg_temp.id('pa_cert') || '/v8-unrecorded.pdf'), 'rows:1', 'a member removing their firm''s unrecorded Manuscript upload');
  RESET ROLE;
  DELETE FROM storage.objects WHERE name = pg_temp.id('pa_cert') || '/v8-unrecorded.pdf';

  -- Odd files in the buckets (a folder that is no intake's id, a file with no folder) are read by no firm's member and
  -- never make a read fail.
  RESET ROLE;
  INSERT INTO storage.objects (bucket_id, name) VALUES ('documents', 'loose.csv'), ('documents', 'x/y/odd.csv'), ('manuscripts', 'notes/odd.pdf'), ('manuscripts', 'odd.pdf');
  FOREACH a IN ARRAY ARRAY['advisor', 'agent_b', 'platform_admin'] LOOP
    PERFORM pg_temp.become(a);
    IF pg_temp.visible('storage.objects WHERE name IN (''loose.csv'', ''x/y/odd.csv'', ''notes/odd.pdf'', ''odd.pdf'')') <> 0 THEN
      RAISE EXCEPTION 'FAIL: % reads a file in no intake''s folder', a;
    END IF;
  END LOOP;
  RESET ROLE;
  DELETE FROM storage.objects WHERE name IN ('loose.csv', 'x/y/odd.csv', 'notes/odd.pdf', 'odd.pdf');

  -- A file that has not passed its malware scan stays withheld from the firm's members too, until it does.
  UPDATE public.documents SET scan_verdict = 'pending' WHERE storage_path = pg_temp.id('guest_a') || '/' || pg_temp.id('ga_open') || '/census.csv';
  PERFORM pg_temp.become('advisor');
  IF pg_temp.visible(format('storage.objects WHERE name = %L', pg_temp.id('guest_a') || '/' || pg_temp.id('ga_open') || '/census.csv')) <> 0 THEN
    RAISE EXCEPTION 'FAIL: a member reads a file whose malware scan hasn''t passed';
  END IF;
  RESET ROLE;
  UPDATE public.documents SET scan_verdict = 'clean' WHERE storage_path = pg_temp.id('guest_a') || '/' || pg_temp.id('ga_open') || '/census.csv';
  PERFORM pg_temp.become('advisor');
  IF pg_temp.visible(format('storage.objects WHERE name = %L', pg_temp.id('guest_a') || '/' || pg_temp.id('ga_open') || '/census.csv')) <> 1 THEN
    RAISE EXCEPTION 'FAIL: a member can''t read a file whose malware scan has passed';
  END IF;
  RESET ROLE;

  -- A platform admin is a member of no firm (D-16): their role opens nothing of either firm's, held mail included.
  PERFORM pg_temp.become('platform_admin');
  IF pg_temp.visible('public.chamber_sessions') + pg_temp.visible('public.documents') + pg_temp.visible('public.advisor_notes')
     + pg_temp.visible('public.quote_requests') + pg_temp.visible('public.profiles WHERE user_id <> auth.uid()')
     + pg_temp.visible('storage.objects WHERE bucket_id IN (''documents'', ''manuscripts'', ''peo-mail'')') <> 0 THEN
    RAISE EXCEPTION 'FAIL: a platform admin who is a member of no firm reads a firm''s intakes, notes, quote requests, profiles or files';
  END IF;
  IF pg_temp.visible('public.quote_request_messages') + pg_temp.visible('public.quote_request_message_attachments') <> 0 THEN
    RAISE EXCEPTION 'FAIL: a platform admin who is a member of no firm reads held mail or any mail''s content';
  END IF;
  -- A former member, with the advisor role still, reads nothing either.
  PERFORM pg_temp.become('former_agent');
  IF pg_temp.visible('public.chamber_sessions') + pg_temp.visible('public.advisor_notes') + pg_temp.visible('public.firms') <> 0 THEN
    RAISE EXCEPTION 'FAIL: a former member reads their old firm''s records';
  END IF;
  -- A suspended member, with the advisor role still, reads nothing either: the membership is kept on the firm's list, and grants nothing.
  PERFORM pg_temp.become('suspended_agent');
  IF pg_temp.visible('public.chamber_sessions') + pg_temp.visible('public.advisor_notes') + pg_temp.visible('public.firms')
     + pg_temp.visible('public.quote_requests') + pg_temp.visible('public.firm_memberships WHERE user_id <> auth.uid()')
     + pg_temp.visible('storage.objects WHERE bucket_id IN (''documents'', ''manuscripts'', ''peo-mail'')') <> 0 THEN
    RAISE EXCEPTION 'FAIL: a suspended member reads their firm''s records';
  END IF;
  IF public.is_firm_member(pg_temp.id('firm_a')) OR public.firm_role(pg_temp.id('firm_a')) IS NOT NULL OR EXISTS (SELECT 1 FROM public.my_firms()) THEN
    RAISE EXCEPTION 'FAIL: a suspended member is still a member of their firm';
  END IF;
  -- A membership that ends closes the firm to its member at once, and a new one opens it again.
  RESET ROLE;
  UPDATE public.firm_memberships SET valid_until = now() WHERE user_id = pg_temp.id('agent_2') AND valid_until IS NULL;
  PERFORM pg_temp.become('agent_2');
  IF pg_temp.visible('public.chamber_sessions') <> 0 OR pg_temp.visible('public.firms') <> 0 THEN
    RAISE EXCEPTION 'FAIL: a member whose membership just ended still reads the firm''s intakes';
  END IF;
  RESET ROLE;
  INSERT INTO public.firm_memberships (firm_id, user_id, role) VALUES (pg_temp.id('firm_a'), pg_temp.id('agent_2'), 'agent');
  PERFORM pg_temp.become('agent_2');
  IF pg_temp.visible('public.chamber_sessions') <> 7 THEN RAISE EXCEPTION 'FAIL: a member whose membership begins again doesn''t read the firm''s intakes'; END IF;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', false);
  RAISE NOTICE 'data_isolation: % cross-firm table cases passed', cases;
END $$;

-- ---------- 4e. functions: one firm against the other (CRM-P2.1b) ----------
-- A function that runs as its owner, not as the caller, sees every firm's rows whatever row security says, so each advisor or
-- admin function that reads or changes a firm's data must ask the firm itself (D-18). Each is probed here with the two firms'
-- data from the matrix. A function the policies don't cover is called, as every caller, against the row of a firm the caller
-- is not a current member of:
--   by_id   a call naming one row (an intake, a quote request, a note, an outbox event, a deletion) of the firm under test. A
--           caller who is not a member of that firm (the other firm's members, a platform admin, a former member, a prospect, a
--           guest, signed out) is refused or told there is no such row, never served: `refused` lists the answers that count.
--           A member of the firm under test is not (the positive control: without it a function that refused everyone would pass).
--   list    a call that lists: every caller gets only their own firm's intakes, and a caller who is no firm's member gets none.
--   count   the same for a call that only counts, which must equal what the caller's own firm has, exactly.
-- The call is a statement that returns one text value; {sid} {draft} {qr} {note} {evt} {del} stand for the firm's row of each kind.
CREATE TEMP TABLE fprobe (
  fn text PRIMARY KEY,
  who text NOT NULL,
  shape text NOT NULL CHECK (shape IN ('by_id', 'list', 'count')),
  call text NOT NULL,
  refused text[] NOT NULL DEFAULT ARRAY['42501', 'PT404', 'P0002'],
  member_ok text,
  expected text,
  positive text[] NOT NULL DEFAULT ARRAY['advisor', 'agent_b']
);
CREATE TEMP TABLE fprobe_ids (firm text, k text, v text, PRIMARY KEY (firm, k));
GRANT SELECT ON fprobe, fprobe_ids TO anon, authenticated, service_role;

-- What a call does as one caller, rolled back: 'ok:<value>' or the SQLSTATE it raised.
CREATE FUNCTION pg_temp.call_as(who text, stmt text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  v text;
  s text;
  m text;
BEGIN
  PERFORM pg_temp.become(who);
  BEGIN
    EXECUTE stmt INTO v;
    RAISE EXCEPTION USING ERRCODE = 'ZZ999', MESSAGE = COALESCE(v, '<null>');
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS s = RETURNED_SQLSTATE, m = MESSAGE_TEXT;
    RESET ROLE;
    IF s = 'ZZ999' THEN RETURN 'ok:' || m; END IF;
    RETURN s;
  END;
END $$;

-- A probe's statement with a firm's rows named in it.
CREATE FUNCTION pg_temp.fill(stmt text, firm text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE r record;
BEGIN
  FOR r IN SELECT k, v FROM fprobe_ids WHERE fprobe_ids.firm = fill.firm LOOP
    stmt := replace(stmt, '{' || r.k || '}', quote_literal(r.v));
  END LOOP;
  RETURN stmt;
END $$;

-- The firms the intakes in a comma-separated list belong to, as text, '' when there are none.
CREATE FUNCTION pg_temp.firms_of(ids text) RETURNS text LANGUAGE sql AS $$
  SELECT COALESCE(string_agg(DISTINCT s.firm_id::text, ',' ORDER BY s.firm_id::text), '')
  FROM public.chamber_sessions s WHERE s.id = ANY (string_to_array(NULLIF(ids, ''), ',')::uuid[])
$$;

-- Which firm a caller belongs to now: 'a', 'b' or neither.
CREATE FUNCTION pg_temp.caller_firm(who text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN who IN ('advisor', 'admin', 'agent_2', 'lead_1') THEN 'a' WHEN who IN ('agent_b', 'owner_b') THEN 'b' END
$$;

-- The callers every function is tried as; the first firm's, the second's, and nobody's.
CREATE FUNCTION pg_temp.every_caller() RETURNS text[] LANGUAGE sql AS $$
  SELECT ARRAY['signed_out', 'guest_a', 'prospect_a', 'advisor_as_guest', 'advisor', 'admin', 'agent_2', 'lead_1', 'agent_b', 'owner_b',
               'platform_admin', 'former_agent', 'suspended_agent']
$$;

INSERT INTO fprobe (fn, who, shape, call) VALUES
  ('advisor_record_quote_send', 'advisor', 'by_id', $$SELECT public.advisor_record_quote_send({sid}, 'Probe PEO', NULL)::text$$),
  ('peo_authorization_states', 'advisor', 'by_id', $$SELECT count(*)::text FROM public.peo_authorization_states({sid})$$),
  ('advisor_update_quote_request', 'advisor', 'by_id', $$SELECT public.advisor_update_quote_request({qr}, 'declined')::text$$),
  ('record_quote', 'advisor', 'by_id', $$SELECT public.record_quote(p_quote_request_id => {qr}, p_kind => 'estimate')::text$$),
  ('attach_quote_document', 'advisor', 'by_id', $$SELECT public.attach_quote_document((SELECT q.id FROM public.quotes q WHERE q.quote_request_id = {qr} ORDER BY q.id LIMIT 1), 0)::text$$),
  ('start_quote_document_upload', 'advisor', 'by_id', $$SELECT public.start_quote_document_upload((SELECT q.id FROM public.quotes q WHERE q.quote_request_id = {qr} ORDER BY q.id LIMIT 1), 'probe.pdf', 'application/pdf', 1)::text$$),
  ('advisor_set_quote_request_status', 'advisor', 'by_id', $$SELECT public.advisor_set_quote_request_status({qr}, 'acknowledged')::text$$),
  ('advisor_decide_reply_suggestion', 'advisor', 'by_id', $$SELECT public.advisor_decide_reply_suggestion({rmsg}, 'dismiss')::text$$),
  ('advisor_ask_about_question', 'advisor', 'by_id', $$SELECT public.advisor_ask_about_question({qr}, 'probe', '{}')::text$$),
  ('advisor_note_underwriter_question', 'advisor', 'by_id', $$SELECT public.advisor_note_underwriter_question({qr}, 'probe')::text$$),
  ('advisor_open_quote_request_thread', 'advisor', 'by_id', $$SELECT public.advisor_open_quote_request_thread({qr})::text$$),
  ('advisor_add_quote_request_note', 'advisor', 'by_id', $$SELECT public.advisor_add_quote_request_note({qr}, 'call', current_date, 'probe')::text$$),
  ('advisor_correct_quote_request_note', 'advisor', 'by_id', $$SELECT public.advisor_correct_quote_request_note({note}, 'call', current_date, 'probe')::text$$),
  ('advisor_reissue_quote_request_address', 'advisor', 'by_id', $$SELECT public.advisor_reissue_quote_request_address({qr})::text$$),
  ('issue_bundle_link', 'advisor', 'by_id', $$SELECT public.issue_bundle_link({qr}, 1, gen_random_uuid(), '[{"name": "a.pdf", "what": "A"}]')::text$$),
  ('revoke_bundle_link', 'advisor', 'by_id', $$SELECT public.revoke_bundle_link({qr})::text$$),
  -- M-2.1: a member gets past the firm to the PEO's authorization (22023), the writer of the message to its link (22023), another member to the writer (PT409).
  ('send_to_peo', 'advisor', 'by_id', $$SELECT public.send_to_peo({sid}, 'Probe PEO', ARRAY['peo@peo.example'], 'Probe', 'Probe')::text$$),
  -- M-2.3: a member gets past the firm to the PEO's own quote request (PT409: nothing was sent to it yet).
  ('send_peo_update', 'advisor', 'by_id', $$SELECT public.send_peo_update({sid}, 'Probe PEO', ARRAY['peo@peo.example'], 'Probe', 'Probe')::text$$),
  ('attach_peo_link', 'advisor', 'by_id', $$SELECT public.attach_peo_link({peomsg}::bigint, 0, 'probe')::text$$),
  -- M-2.4: a member gets past the firm to the PEO's authorization or the mailbox (22023, PT412); the closing withdrawal to the status rules.
  ('follow_up_peo', 'advisor', 'by_id', $$SELECT public.follow_up_peo({qr}, ARRAY['peo@peo.example'], 'Probe', 'Probe')::text$$),
  ('withdraw_from_peo', 'advisor', 'by_id', $$SELECT public.withdraw_from_peo({qr}, ARRAY['peo@peo.example'], 'Probe', 'Probe', 'other')::text$$),
  ('reply_to_peo', 'advisor', 'by_id', $$SELECT public.reply_to_peo({qr}, ARRAY['peo@peo.example'], 'Probe', 'Probe')::text$$),
  ('close_submission_and_withdraw', 'advisor', 'by_id', $$SELECT public.close_submission_and_withdraw({sid}, 'under_review', NULL, NULL, 'Probe', 'Probe')::text$$),
  ('peo_send_context', 'advisor', 'by_id', $$SELECT jsonb_typeof(public.peo_send_context({sid}, 'Probe PEO'))$$),
  ('peo_registered_elsewhere', 'advisor', 'by_id', $$SELECT jsonb_typeof(public.peo_registered_elsewhere({sid}))$$),
  ('set_submission_status', 'advisor', 'by_id', $$SELECT public.set_submission_status({sid}, 'under_review', 'probe')::text$$),
  ('set_submission_needs_action', 'advisor', 'by_id', $$SELECT public.set_submission_needs_action({sid}, true, 'probe')::text$$),
  ('review_submission_field', 'advisor', 'by_id', $$SELECT public.review_submission_field({sid}, 'company_name', 'follow_up')::text$$),
  ('record_manuscript_version', 'advisor', 'by_id',
   $$SELECT public.record_manuscript_version({sid}, 2, {sid} || '/probe.pdf', repeat('d', 64), 0, 0, false, NULL, NULL)::text$$),
  ('advisor_request_information', 'advisor', 'by_id', $$SELECT public.advisor_request_information({sid}, 'probe', '{}')::text$$),
  -- Their own intake's verified fields are the prospect's to read (the owner is no outsider); another firm's advisor gets none.
  ('session_verified_fields', 'advisor', 'by_id', $$SELECT public.session_verified_fields({sid})::text$$),
  ('request_intake_deletion', 'admin', 'by_id', $$SELECT public.request_intake_deletion({draft}, 'probe reason')::text$$),
  ('revoke_chamber_session', 'admin', 'by_id', $$SELECT public.revoke_chamber_session({draft}, 'probe reason')::text$$),
  ('retry_intake_deletion', 'admin', 'by_id', $$SELECT public.retry_intake_deletion({del})::text$$),
  -- A referral partner is its firm's own: adding one to a firm, or changing one by its code, is that firm's members' alone.
  ('advisor_add_referral_partner', 'advisor', 'by_id', $$SELECT public.advisor_add_referral_partner('probe-added', 'Probe', 'other', {firm})::text$$),
  ('advisor_update_referral_partner', 'advisor', 'by_id', $$SELECT public.advisor_update_referral_partner({partner}, 'Probe', 'other', {firm}, 1)::text$$);
-- A broker starts and works an intake (5.3, P-2.2): a current member of the firm acts on the firm's own opportunity and intakes; the other firm's members, a platform admin, a former member, a prospect,
-- a guest and signed-out callers are refused, or told there is no such row (PT404), never served. Each firm's certified intake is one its member started (the fixtures), so a member gets past the firm
-- to "this intake is closed" (55000) from the two that write to an open one, and the opportunity already holds an intake, so a member of its firm is told PT409 by the start.
INSERT INTO fprobe (fn, who, shape, call, member_ok) VALUES
  ('start_broker_intake', 'advisor', 'by_id', $$SELECT public.start_broker_intake({opp})::text$$, '^PT409$'),
  ('invite_intake_client', 'advisor', 'by_id', $$SELECT public.invite_intake_client({sid}, 'probe@example.test', NULL, repeat('a', 64))::text$$, '^55000$'),
  ('remind_intake_invite', 'advisor', 'by_id', $$SELECT public.remind_intake_invite({sid}, repeat('b', 64))::text$$, '^55000$'),
  ('intake_invite_status', 'advisor', 'by_id', $$SELECT public.intake_invite_status({sid})::text$$, '^ok:');
-- Invitations (CRM-P1.2): only a current owner of the firm invites, resends, withdraws and lists. The matrix's admin and second
-- firm owner are those owners; every other caller, the other firm's owner and a platform admin included, is refused (D-16, D-18).
INSERT INTO fprobe (fn, who, shape, call) VALUES
  ('invite_member', 'admin', 'by_id', $$SELECT public.invite_member({firm}, 'probe@example.test', 'agent', NULL, repeat('a', 64))::text$$),
  ('resend_invitation', 'admin', 'by_id', $$SELECT public.resend_invitation({inv}, repeat('b', 64))::text$$),
  ('cancel_invitation', 'admin', 'by_id', $$SELECT public.cancel_invitation({inv})::text$$),
  ('firm_pending_invitations', 'admin', 'by_id', $$SELECT count(*)::text FROM public.firm_pending_invitations({firm})$$),
  -- Removing, suspending and lifting (CRM-P1.5): only a current owner of the firm. The firm's first current agent is the one acted on (an id
  -- read as the superuser: a caller can't read the membership table or the suspensions); the suspended person (the fixtures' suspended_agent,
  -- in the first firm; a made-up id in the second, which has none) is the one lifted. Every other caller, the other firm's owner, a
  -- platform admin, a former member and a suspended one included, is refused before anything is looked up (D-16, D-18).
  ('remove_member', 'admin', 'by_id', $$SELECT public.remove_member({firm}, {agent})::text$$),
  ('suspend_member', 'admin', 'by_id', $$SELECT public.suspend_member({firm}, {agent})::text$$),
  ('lift_member_suspension', 'admin', 'by_id', $$SELECT public.lift_member_suspension({firm}, {suspended})::text$$),
  ('firm_members', 'admin', 'by_id', $$SELECT count(*)::text FROM public.firm_members({firm})$$),
  -- Organisations and requests to join (CRM-P1.4): only a current owner of the firm lists, removes, reads, approves and declines. The
  -- second firm's owner and the first firm's are those owners; every other caller is refused before anything is looked up (D-16, D-18).
  ('add_firm_organisation', 'admin', 'by_id', $$SELECT public.add_firm_organisation({firm}, 'google', 'probe.example', 'Probe')::text$$),
  ('firm_organisations', 'admin', 'by_id', $$SELECT count(*)::text FROM public.firm_organisations({firm})$$),
  ('remove_firm_organisation', 'admin', 'by_id', $$SELECT public.remove_firm_organisation({org})::text$$),
  ('firm_join_requests', 'admin', 'by_id', $$SELECT count(*)::text FROM public.firm_join_requests({firm})$$),
  ('approve_join_request', 'admin', 'by_id', $$SELECT public.approve_join_request({jreq}, 'agent')::text$$),
  ('decline_join_request', 'admin', 'by_id', $$SELECT public.decline_join_request({jreq})::text$$);
-- The second firm has nobody suspended: its owner is let in and finds nothing to lift, which is not a refusal.
UPDATE fprobe SET refused = ARRAY['42501'], member_ok = '^(ok:.*|PT404)$' WHERE fn = 'lift_member_suspension';
UPDATE fprobe SET refused = ARRAY['42501'] WHERE fn IN ('remove_member', 'suspend_member', 'firm_members');
INSERT INTO fprobe (fn, who, shape, call, positive) VALUES
  ('advisor_list_submissions', 'advisor', 'list',
   $$SELECT COALESCE(string_agg(session_id::text, ','), '') FROM public.advisor_list_submissions(NULL, NULL, 500, 0, NULL, NULL, NULL)$$, ARRAY['advisor', 'agent_b']),
  ('advisor_list_outbox_events', 'advisor', 'list',
   $$SELECT COALESCE(string_agg(session_id::text, ','), '') FROM public.advisor_list_outbox_events(NULL, 500)$$, ARRAY['advisor', 'agent_b']),
  -- Only the first firm's prospect has a bounced address on record (the matrix's email delivery event).
  ('advisor_email_problems', 'advisor', 'list',
   $$SELECT COALESCE(string_agg(session_id::text, ','), '') FROM public.advisor_email_problems()$$, ARRAY['advisor']),
  ('retention_review_due', 'advisor', 'list',
   $$SELECT COALESCE(string_agg(session_id::text, ','), '') FROM public.retention_review_due(1000)$$, ARRAY['advisor', 'agent_b']);
INSERT INTO fprobe (fn, who, shape, call, expected) VALUES
  ('advisor_outbox_summary', 'advisor', 'count', $$SELECT COALESCE(sum(events), 0)::text FROM public.advisor_outbox_summary()$$,
   $$SELECT count(*)::text FROM public.outbox_events e JOIN public.chamber_sessions s ON s.id = e.session_id WHERE s.firm_id = {firm}$$),
  ('advisor_intake_funnel', 'advisor', 'count',
   $$SELECT COALESCE(sum(intakes), 0)::text FROM public.advisor_intake_funnel(now() - interval '300 days', now() + interval '1 day')$$,
   $$SELECT count(*)::text FROM public.intake_milestones m JOIN public.chamber_sessions s ON s.id = m.session_id
     WHERE s.firm_id = {firm} AND m.started_at >= now() - interval '300 days' AND m.started_at < now() + interval '1 day'$$),
  ('advisor_question_fields', 'advisor', 'count',
   $$SELECT public.advisor_question_fields(now() - interval '300 days', now()) ->> 'questions'$$,
   $$SELECT count(*)::text FROM public.quote_request_notes n JOIN public.chamber_sessions s ON s.id = n.session_id
     WHERE s.firm_id = {firm} AND n.kind = 'underwriter_question'$$);
-- The funnel by source is asked for one firm, and only a current member of that firm is served it (the positive control reads a number).
INSERT INTO fprobe (fn, who, shape, call, member_ok) VALUES
  ('advisor_intake_sources', 'advisor', 'by_id',
   $$SELECT COALESCE(sum(started + answered + document_uploaded + census_provided + ready_to_certify + email_verified + certified + manuscript_downloaded), 0)::text
     FROM public.advisor_intake_sources(now() - interval '300 days', now() + interval '1 day', {firm})$$, '^ok:[1-9][0-9]*$');
INSERT INTO fprobe (fn, who, shape, call, refused, member_ok) VALUES
  ('advisor_requeue_outbox_event', 'advisor', 'by_id', $$SELECT public.advisor_requeue_outbox_event({evt}, false)::text$$,
   ARRAY['42501', 'ok:false'], '^ok:true$');
UPDATE fprobe SET refused = ARRAY['42501', 'ok:{}'], member_ok = '^ok:\{company_name\}$' WHERE fn = 'session_verified_fields';
UPDATE fprobe SET refused = ARRAY['42501', 'ok:false'], member_ok = '^ok:true$' WHERE fn = 'retry_intake_deletion';
-- CRM-S3.3b: the queue's query. The list returns only the caller's firm's intakes; each count equals the caller's own firm's.
INSERT INTO fprobe (fn, who, shape, call, positive) VALUES
  ('queue_list_submissions', 'advisor', 'list',
   $$SELECT COALESCE(string_agg(r ->> 'session_id', ','), '') FROM jsonb_array_elements(public.queue_list_submissions('[]', NULL, 'asc', 1) -> 'rows') r$$,
   ARRAY['advisor', 'agent_b']);
INSERT INTO fprobe (fn, who, shape, call, expected) VALUES
  ('queue_view_counts', 'advisor', 'count',
   $$SELECT total::text FROM public.queue_view_counts('[{"name":"Submitted","filters":[{"field":"intake_status","op":"any_of","value":["submitted"]}]}]')$$,
   $$SELECT count(*)::text FROM public.chamber_sessions s JOIN public.submission_workflow w ON w.session_id = s.id WHERE s.firm_id = {firm} AND s.status = 'submitted'$$);

-- CRM-S1.1c: the menu's counts. Each count equals the caller's own firm's: sent quote requests, and intakes with unread PEO mail.
INSERT INTO fprobe (fn, who, shape, call, expected) VALUES
  ('menu_counts', 'advisor', 'count', $$SELECT (public.menu_counts() ->> 'quotes')$$,
   $$SELECT count(*)::text FROM public.quote_requests q JOIN public.chamber_sessions s ON s.id = q.session_id WHERE s.firm_id = {firm} AND q.status = 'sent'$$);

-- ---- CRM-S3.1b with S3.4b: column choices and saved views (20261117120000) ----
-- Every function is a current member's, on their own firm's views: {view} is the agent's private view (advisor, agent_b),
-- {oview} the owner's private one and {sview} the owner's shared one (admin, owner_b). Another firm's member, a platform
-- admin, a former member and a non-member are refused, by id (PT404, as for a view that does not exist) and by firm (42501).
INSERT INTO fprobe (fn, who, shape, call) VALUES
  ('list_saved_views', 'advisor', 'by_id', $$SELECT count(*)::text FROM public.list_saved_views({firm}, 'submissions')$$),
  ('save_view', 'advisor', 'by_id', $$SELECT public.save_view({firm}, 'submissions', 'Probe view', '[]', NULL, NULL)::text$$),
  ('rename_saved_view', 'advisor', 'by_id', $$SELECT public.rename_saved_view({view}, 'Probe renamed')::text$$),
  ('change_saved_view', 'advisor', 'by_id', $$SELECT public.change_saved_view({view}, '[{"field":"status","op":"is_empty"}]', NULL, NULL)::text$$),
  ('delete_saved_view', 'advisor', 'by_id', $$SELECT public.delete_saved_view({view})::text$$),
  ('share_saved_view', 'admin', 'by_id', $$SELECT public.share_saved_view({oview})::text$$),
  ('unshare_saved_view', 'admin', 'by_id', $$SELECT public.unshare_saved_view({sview})::text$$),
  ('my_table_columns', 'advisor', 'by_id', $$SELECT count(*)::text FROM public.my_table_columns({firm}, 'submissions', {sview})$$),
  ('set_my_table_columns', 'advisor', 'by_id', $$SELECT public.set_my_table_columns({firm}, 'submissions', {sview}, '["company_name"]')::text$$);
-- CRM-S3.8b: a selection of the firm's own partner ({partner}) taken out, which asks for no fresh sign-in (a whole table is tried in supabase/tests/export.sql).
-- Another firm's member, a platform admin, a former member and a non-member are refused; the members of the firm under test are given the row.
INSERT INTO fprobe (fn, who, shape, call) VALUES
  ('export_rows', 'advisor', 'by_id', $$SELECT (public.export_rows({firm}, 'referral_partners', '{}', jsonb_build_array({partner}))->>'count')$$);
-- CRM-A1.1b: the accounts table's query and the firm's members, asked for the firm under test: a member of the other firm, a platform admin, a former member
-- and a non-member are refused (the page asks for the firm it is at); the firm's own members, an agent who owns none included, are served.
INSERT INTO fprobe (fn, who, shape, call) VALUES
  ('accounts_list', 'advisor', 'by_id', $$SELECT jsonb_array_length(public.accounts_list({firm}) -> 'rows')::text$$),
  ('inbox_list', 'advisor', 'by_id', $$SELECT jsonb_array_length(public.inbox_list({firm}) -> 'rows')::text$$),
  ('inbox_view_counts', 'advisor', 'by_id', $$SELECT string_agg(total::text, ',') FROM public.inbox_view_counts({firm}, '[{"name":"All","filters":[]}]')$$),
  ('leads_list', 'advisor', 'by_id', $$SELECT jsonb_array_length(public.leads_list({firm}) -> 'rows')::text$$),
  ('leads_view_counts', 'advisor', 'by_id', $$SELECT string_agg(total::text, ',') FROM public.leads_view_counts({firm}, '[{"name":"All","filters":[]}]')$$),
  ('quotes_list', 'advisor', 'by_id', $$SELECT jsonb_array_length(public.quotes_list({firm}) -> 'rows')::text$$),
  ('quotes_view_counts', 'advisor', 'by_id', $$SELECT string_agg(total::text, ',') FROM public.quotes_view_counts({firm}, '[{"name":"All","filters":[]}]')$$),
  ('accounts_view_counts', 'advisor', 'by_id', $$SELECT string_agg(total::text, ',') FROM public.accounts_view_counts({firm}, '[{"name":"All","filters":[]}]')$$),
  ('firm_member_choices', 'advisor', 'by_id', $$SELECT count(*)::text FROM public.firm_member_choices({firm})$$);
-- CRM-S5.2: the history of a referral partner ({partner} is the firm's own). Another firm's member, a platform admin, a former member and a
-- non-member are refused, the same as for a record that does not exist.
INSERT INTO fprobe (fn, who, shape, call) VALUES
  ('record_history_list', 'advisor', 'by_id', $$SELECT count(*)::text FROM public.record_history_list({firm}, 'referral_partners', {partner})$$);

-- CRM-A2.1a: an account's page, its files, a submission's account and the save of an account's own fields ({acct} is the firm's account owned by its agent, {sid} its
-- certified intake, which that account's opportunity holds). The reads answer nothing, as they do for an account that is not there, to anyone who may not see the
-- account; the save refuses them. A member who owns nothing here (the member of both firms) is not the positive control: the account is its agent's (a call that
-- names {acct} is not tried as that member; the submission's call names it in a condition for that reason: the submission's account is that one).
INSERT INTO fprobe (fn, who, shape, call, refused, member_ok) VALUES
  ('account_page', 'advisor', 'by_id', $$SELECT jsonb_typeof(public.account_page({firm}, {acct}))$$, ARRAY['42501', 'PT404', 'P0002', 'ok:<null>'], '^ok:object$'),
  ('account_intake_says', 'advisor', 'by_id', $$SELECT jsonb_typeof(public.account_intake_says({firm}, {acct}))$$, ARRAY['42501', 'PT404', 'P0002', 'ok:<null>'], '^ok:object$'),
  ('account_files', 'advisor', 'by_id', $$SELECT jsonb_typeof(public.account_files({firm}, {acct}))$$, ARRAY['42501', 'PT404', 'P0002', 'ok:<null>'], '^ok:object$'),
  ('account_tab', 'advisor', 'by_id', $$SELECT jsonb_typeof(public.account_tab({firm}, {acct}, 'contacts'))$$, ARRAY['42501', 'PT404', 'P0002', 'ok:<null>'], '^ok:object$'),
  ('submission_account', 'advisor', 'by_id', $$SELECT jsonb_typeof(public.submission_account({firm}, {sid})) WHERE {acct} IS NOT NULL$$, ARRAY['42501', 'PT404', 'P0002', 'ok:<null>'], '^ok:object$'),
  ('update_account', 'advisor', 'by_id',
   $$SELECT public.update_account({acct}, 'Probe', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, '{}', NULL, {firm}, 1)::text$$, ARRAY['42501', 'PT404', 'P0002'], '"conflict": false\}$'),
  ('create_account', 'advisor', 'by_id',
   $$SELECT public.create_account('Probe', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, '{}', NULL, NULL, {firm})::text$$, ARRAY['42501', 'PT404', 'P0002'], '"source": "added_by_hand"'),
  ('create_lead', 'advisor', 'by_id',
   $$SELECT public.create_lead('Probe', p_firm_id => {firm})::text$$, ARRAY['42501', 'PT404', 'P0002'], '"source": "added_by_hand"'),
  -- A member with a mailbox records a queued message; one with none stops at it (PT412), past the firm and the record, which is what is probed here.
  ('send_conversation_message', 'advisor', 'by_id',
   $$SELECT public.send_conversation_message(p_contact_id => {acontact}, p_subject => 'Probe', p_body => 'Probe', p_firm_id => {firm})::text$$, ARRAY['42501', 'PT404', 'P0002'], '"status": "queued"|PT412'),
  ('conversation_for', 'advisor', 'by_id',
   $$SELECT jsonb_typeof(public.conversation_for(p_contact_id => {acontact}, p_firm_id => {firm}))$$, ARRAY['42501', 'PT404', 'P0002'], '^ok:object$'),
  ('conversation_files_for', 'advisor', 'by_id',
   $$SELECT jsonb_typeof(public.conversation_files_for(p_contact_id => {acontact}, p_firm_id => {firm}))$$, ARRAY['42501', 'PT404', 'P0002'], '^ok:array$'),
  -- 6.10: the firm's statement of its own registrations, by the firm the call names.
  ('peo_registration_statement', 'advisor', 'by_id',
   $$SELECT public.peo_registration_statement({firm}) ->> 'firm'$$, ARRAY['42501', 'PT404', 'P0002'], '^ok:.+'),
  -- CRM-E1.3: the conversation of that contact, a new sender's message on it, and its account's mail.
  ('open_conversation', 'advisor', 'by_id',
   $$SELECT public.open_conversation({aconv}, NULL, {firm})::text$$, ARRAY['42501', 'PT404', 'P0002'], '"last_opened_at": "'),
  ('add_sender_as_contact', 'advisor', 'by_id',
   $$SELECT public.add_sender_as_contact({anewmsg}, 'Probe', 'Sender', p_firm_id => {firm})::text$$, ARRAY['42501', 'PT404', 'P0002'], '"last_name": "Sender"'),
  ('account_conversation_messages', 'advisor', 'by_id',
   $$SELECT jsonb_array_length(public.account_conversation_messages(p_account_id => {acct}, p_firm_id => {firm}) -> 'messages')::text$$, ARRAY['42501', 'PT404', 'P0002'], '^ok:[1-9]'),
  ('archive_account', 'advisor', 'by_id', $$SELECT public.archive_account({acct}, {firm})::text$$, ARRAY['42501', 'PT404', 'P0002'], '^ok:.*"changed": true'),
  ('restore_account', 'advisor', 'by_id', $$SELECT public.restore_account({acct}, {firm})::text$$, ARRAY['42501', 'PT404', 'P0002'], '^ok:.*"changed": false'),
  ('delete_account', 'advisor', 'by_id', $$SELECT public.delete_account({acct}, {firm})::text$$, ARRAY['42501', 'PT404', 'P0002'], '"deleted": true|PT409'),
  ('change_account_owner', 'advisor', 'by_id', $$SELECT public.change_account_owner({acct}, auth.uid(), true, {firm})::text$$, ARRAY['42501', 'PT404', 'P0002'], '^ok:.*"opportunities_changed"'),
  ('accounts_can_change', 'advisor', 'by_id', $$SELECT public.accounts_can_change({firm}, ARRAY[{acct}]::uuid[])::text$$, ARRAY['42501', 'PT404', 'P0002'], '^ok:'),
  ('leads_can_convert', 'advisor', 'by_id', $$SELECT public.leads_can_convert({firm}, ARRAY[{lead}]::uuid[])::text$$, ARRAY['42501', 'PT404', 'P0002'], '^ok:'),
  ('bulk_accounts_preview', 'advisor', 'by_id',
   $$SELECT NULLIF(public.bulk_accounts_preview({firm}, 'archive', '{}', NULL, jsonb_build_array({acct}::text)) ->> 'will_change', '0')$$, ARRAY['42501', 'PT404', 'P0002', 'ok:<null>'], '^ok:1$'),
  ('bulk_accounts_change', 'advisor', 'by_id',
   $$SELECT NULLIF(public.bulk_accounts_change({firm}, 'archive', '{}', NULL, jsonb_build_array({acct}::text)) ->> 'changed', '0')$$, ARRAY['42501', 'PT404', 'P0002', 'ok:<null>'], '^ok:1$'),
  ('bulk_accounts_undo', 'advisor', 'by_id',
   $$SELECT public.bulk_accounts_undo((public.bulk_accounts_change({firm}, 'archive', '{}', NULL, jsonb_build_array({acct}::text)) ->> 'change_id')::uuid, {firm}) ->> 'restored'$$, ARRAY['42501', 'PT404', 'P0002'], '^ok:1$'),
  ('firm_labels', 'advisor', 'by_id', $$SELECT jsonb_array_length(public.firm_labels({firm}))::text WHERE {acct} IS NOT NULL$$, ARRAY['42501', 'PT404', 'P0002'], '^ok:1$');
INSERT INTO fprobe (fn, who, shape, call) VALUES
  ('account_owner_choices', 'advisor', 'by_id', $$SELECT count(*)::text FROM public.account_owner_choices({firm})$$);

-- CRM-C1.1: a contact's page, its activity and its save ({acontact} is a contact of the firm's {acct}). The probe's version may be stale (a fixture moved it), which is an answer, not a refusal: the member passes every guard.
INSERT INTO fprobe (fn, who, shape, call, refused, member_ok) VALUES
  ('contact_page', 'advisor', 'by_id', $$SELECT jsonb_typeof(public.contact_page({firm}, {acontact}))$$, ARRAY['42501', 'PT404', 'P0002', 'ok:<null>'], '^ok:object$'),
  ('contact_activity', 'advisor', 'by_id', $$SELECT jsonb_typeof(public.contact_activity({firm}, {acontact}))$$, ARRAY['42501', 'PT404', 'P0002', 'ok:<null>'], '^ok:object$'),
  ('update_contact', 'advisor', 'by_id',
   $$SELECT public.update_contact({acontact}, 'Probe', 'Probe', NULL, 'probe@example.test', NULL, NULL, NULL, false, false, {firm}, 1)::text$$, ARRAY['42501', 'PT404', 'P0002'], '"conflict": (false|true)');

-- CRM-A2.2: adding a contact and moving one ({acontact} is a contact of the firm's {acct}). The move is probed onto the account it is already on, so the member
-- gets past the firm and the sight of both rows and meets the same-account refusal (22023) and the call changes nothing; every other caller is refused as not
-- there. What a move does is add_contact.sql's.
INSERT INTO fprobe (fn, who, shape, call, refused, member_ok) VALUES
  ('add_contact', 'advisor', 'by_id',
   $$SELECT public.add_contact({acct}, 'Probe', 'Probe', NULL, 'probe@example.test', NULL, NULL, NULL, false, false, {firm})::text$$, ARRAY['42501', 'PT404', 'P0002'], '"last_name": "Probe"'),
  ('move_contact', 'advisor', 'by_id',
   $$SELECT public.move_contact({acontact}, {acct}, false, {firm})::text$$, ARRAY['42501', 'PT404', 'P0002'], '^22023$'),
  ('contact_move_choices', 'advisor', 'by_id',
   $$SELECT count(*)::text FROM public.contact_move_choices({firm}, {acontact}, '')$$, ARRAY['42501', 'PT404', 'P0002'], '^ok:'),
  ('add_contact_context', 'advisor', 'by_id',
   $$SELECT jsonb_typeof(public.add_contact_context({firm}, {acct}))$$, ARRAY['42501', 'PT404', 'P0002'], '^ok:object$'),
  ('duplicate_account_check', 'advisor', 'by_id',
   $$SELECT jsonb_typeof(public.duplicate_account_check({firm}, 'Probe', NULL, 'OR'))$$, ARRAY['42501', 'PT404', 'P0002'], '^ok:object$'),
  ('duplicate_contact_check', 'advisor', 'by_id',
   $$SELECT jsonb_typeof(public.duplicate_contact_check({firm}, 'probe@example.test'))$$, ARRAY['42501', 'PT404', 'P0002'], '^ok:object$');

-- CRM-E1.5: calls, notes and tasks ({anote} is a note on the firm's account, {atask} a task on it, both written by the superuser as fixtures). The member
-- is the owner of that account, who may change anything on it.
INSERT INTO fprobe (fn, who, shape, call, refused, member_ok) VALUES
  ('account_activity_options', 'advisor', 'by_id', $$SELECT jsonb_typeof(public.account_activity_options({firm}, {acct}))$$, ARRAY['42501', 'PT404', 'P0002', 'ok:<null>'], '^ok:object$'),
  ('log_activity', 'advisor', 'by_id',
   $$SELECT public.log_activity('note', {acct}, NULL, NULL, NULL, NULL, 'Probe', NULL, NULL, NULL, NULL, NULL, NULL, {firm})::text$$, ARRAY['42501', 'PT404', 'P0002'], '"type": "note"'),
  ('update_activity', 'advisor', 'by_id',
   $$SELECT public.update_activity({atask}, NULL, NULL, NULL, NULL, NULL, 'Probe', current_date, NULL, {firm})::text$$, ARRAY['42501', 'PT404', 'P0002'], '"title": "Probe"'),
  ('add_to_note', 'advisor', 'by_id',
   $$SELECT public.add_to_note({anote}, 'Probe', {firm})::text$$, ARRAY['42501', 'PT404', 'P0002'], '"text": "Probe"'),
  ('set_task_done', 'advisor', 'by_id',
   $$SELECT public.set_task_done({atask}, true, {firm})::text$$, ARRAY['42501', 'PT404', 'P0002'], '"type": "task"');

-- CRM-S4.3b: merging. Probed with one account twice (and one contact twice), so the member gets past the firm and the sight of the rows and meets the same-record refusal
-- (22023) and the call changes nothing; every other caller is refused as not there. What a merge does is merge_records.sql's.
INSERT INTO fprobe (fn, who, shape, call, refused, member_ok) VALUES
  ('merge_preview', 'advisor', 'by_id', $$SELECT jsonb_typeof(public.merge_preview({firm}, 'account', {acct}, {acct}))$$, ARRAY['42501', 'PT404', 'P0002'], '^ok:object$'),
  ('merge_accounts', 'advisor', 'by_id', $$SELECT public.merge_accounts({acct}, {acct}, '{}'::jsonb, 1, 1, {firm})::text$$, ARRAY['42501', 'PT404', 'P0002'], '^22023$'),
  ('merge_contacts', 'advisor', 'by_id', $$SELECT public.merge_contacts({acontact}, {acontact}, '{}'::jsonb, 1, 1, {firm})::text$$, ARRAY['42501', 'PT404', 'P0002'], '^22023$'),
  ('resolve_merged_record', 'advisor', 'by_id', $$SELECT public.resolve_merged_record({firm}, 'account', {merged})::text$$, ARRAY['42501', 'PT404', 'P0002', 'ok:<null>'], '"kind": "account"'),
  ('account_keep_separate', 'advisor', 'by_id', $$SELECT public.account_keep_separate({acct}, {firm})::text$$, ARRAY['42501', 'PT404', 'P0002'], '^22023$');

-- CRM-A2.4a: placements and renewals ({acct} is the firm's account owned by its agent, {rnw} the renewal of its placement and {rdel} its plan's renewal, which
-- delete_renewal removes). The reads answer nothing, as for an account that is not there, to anyone who may not see the account; the writes refuse them.
-- Each version asked for is the renewal's current one, read as the caller.
INSERT INTO fprobe (fn, who, shape, call, refused, member_ok) VALUES
  ('account_renewals', 'advisor', 'by_id', $$SELECT jsonb_typeof(public.account_renewals({firm}, {acct}))$$, ARRAY['42501', 'PT404', 'P0002', 'ok:<null>'], '^ok:object$'),
  ('add_renewal', 'advisor', 'by_id',
   $$SELECT public.add_renewal({acct}, 'current_plan', 'Probe', current_date, NULL, {firm})::text$$, ARRAY['42501', 'PT404', 'P0002'], '"kind": "current_plan"'),
  ('update_renewal', 'advisor', 'by_id',
   $$SELECT public.update_renewal({rnw}, 'Probe', current_date, {firm}, (SELECT version FROM public.renewals WHERE id = {rnw}))::text$$, ARRAY['42501', 'PT404', 'P0002', '22023'], '"conflict": false'),
  ('mark_renewal_not_renewed', 'advisor', 'by_id',
   $$SELECT public.mark_renewal_not_renewed({rnw}, current_date, {firm}, (SELECT version FROM public.renewals WHERE id = {rnw}))::text$$, ARRAY['42501', 'PT404', 'P0002', '22023'], '"outcome": "not_renewed"'),
  ('undo_renewal_not_renewed', 'advisor', 'by_id',
   $$SELECT public.undo_renewal_not_renewed({rnw}, {firm}, (SELECT version FROM public.renewals WHERE id = {rnw}))::text$$, ARRAY['42501', 'PT404', 'P0002', '22023'], '"conflict": false'),
  ('delete_renewal', 'advisor', 'by_id', $$SELECT public.delete_renewal({rdel}, {firm}, (SELECT version FROM public.renewals WHERE id = {rdel}))::text$$, ARRAY['42501', 'PT404', 'P0002'], '"deleted": true');
-- CRM-O1.1a and CRM-A2.3 (opportunity_create makes one on {acct}, the firm's account owned by its agent): the opportunity's page, its activity and its save ({opp} is an opportunity of the firm's owned account). The reads refuse whoever may not see the
-- account with the one answer; the save's version is the opportunity's current one, read as the caller.
INSERT INTO fprobe (fn, who, shape, call, refused, member_ok) VALUES
  ('opportunity_page', 'advisor', 'by_id', $$SELECT jsonb_typeof(public.opportunity_page({firm}, {opp}))$$, ARRAY['42501', 'PT404', 'P0002'], '^ok:object$'),
  ('opportunity_activity', 'advisor', 'by_id', $$SELECT jsonb_typeof(public.opportunity_activity({firm}, {opp}))$$, ARRAY['42501', 'PT404', 'P0002'], '^ok:object$'),
  ('update_opportunity', 'advisor', 'by_id',
   $$SELECT public.update_opportunity({opp}, 'Probe search', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, {firm}, (SELECT version FROM public.opportunities WHERE id = {opp}))::text$$, ARRAY['42501', 'PT404', 'P0002'], '"conflict": false'),
  ('opportunity_create', 'advisor', 'by_id',
   $$SELECT public.opportunity_create({acct}, 'Probe search', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, {firm}, NULL)::text$$, ARRAY['42501', 'PT404', 'P0002'], '"name": "Probe search"'),
  ('opportunity_create_context', 'advisor', 'by_id',
   $$SELECT jsonb_typeof(public.opportunity_create_context({firm}, {acct}))$$, ARRAY['42501', 'PT404', 'P0002'], '^ok:object$'),
  ('opportunity_outcome', 'advisor', 'by_id', $$SELECT jsonb_typeof(public.opportunity_outcome({firm}, {opp}))$$, ARRAY['42501', 'PT404', 'P0002'], '^ok:object$'),
  ('opportunity_quote_comparison', 'advisor', 'by_id', $$SELECT jsonb_typeof(public.opportunity_quote_comparison({firm}, {opp}))$$, ARRAY['42501', 'PT404', 'P0002'], '^ok:object$'),
  ('client_quotes_state', 'advisor', 'by_id', $$SELECT jsonb_typeof(public.client_quotes_state({firm}, {opp}))$$, ARRAY['42501', 'PT404', 'P0002'], '^ok:object$'),
  ('share_quotes_with_client', 'advisor', 'by_id', $$SELECT 'set' || public.share_quotes_with_client({firm}, {opp}, '{}')::text$$, ARRAY['42501', 'PT404', 'P0002'], '^ok:set$'),
  ('brought_quotes_list', 'advisor', 'by_id', $$SELECT jsonb_typeof(public.brought_quotes_list({firm}, {opp}) -> 'quotes')$$, ARRAY['42501', 'PT404', 'P0002'], '^ok:array$'),
  ('save_brought_quote', 'advisor', 'by_id', $$SELECT 'saved' || (public.save_brought_quote({firm}, {opp}, 'Probe PEO', 'estimate') > 0)::text$$, ARRAY['42501', 'PT404', 'P0002'], '^ok:savedtrue$'),
  ('remove_brought_quote', 'advisor', 'by_id', $$SELECT 'removed' || public.remove_brought_quote({firm}, {opp}, 0)::text$$, ARRAY['42501', 'PT404', 'P0002'], '^ok:removed$'),
  ('add_comparison_note', 'advisor', 'by_id',
   $$SELECT public.add_comparison_note({firm}, {opp}, NULL, NULL, 'internal', 'Probe note')::text$$, ARRAY['42501', 'PT404', 'P0002'], '"body": "Probe note"');

-- CRM-O1.3a: won, lost and reopen ({opp} is the opportunity of the firm's owned account, owned by the account's owner; {plc} the account's placement and {pay} the
-- payment on it). The opportunity's three functions are asked for a version it never had, which the member meets after every other question (22023), so nothing
-- is won, lost or reopened and each outsider is refused first; the payments are the real calls, rolled back.
INSERT INTO fprobe (fn, who, shape, call, refused, member_ok) VALUES
  ('opportunity_mark_won', 'advisor', 'by_id', $$SELECT public.opportunity_mark_won({opp}, 0, NULL, NULL, 'Probe', {firm}, 2147483647)::text$$, ARRAY['42501', 'PT404', 'P0002'], '^22023$'),
  ('opportunity_mark_lost', 'advisor', 'by_id', $$SELECT public.opportunity_mark_lost({opp}, 'price', NULL, {firm}, 2147483647)::text$$, ARRAY['42501', 'PT404', 'P0002'], '^22023$'),
  ('opportunity_mark_won_and_withdraw', 'advisor', 'by_id', $$SELECT public.opportunity_mark_won_and_withdraw({opp}, 0, NULL, NULL, 'Probe', {firm}, 2147483647, NULL, NULL, NULL, 'UTC', 'Probe', 'Probe')::text$$, ARRAY['42501', 'PT404', 'P0002'], '^(22023|PT412)$'),
  ('opportunity_mark_lost_and_withdraw', 'advisor', 'by_id', $$SELECT public.opportunity_mark_lost_and_withdraw({opp}, 'price', NULL, {firm}, 2147483647, 'Probe', 'Probe')::text$$, ARRAY['42501', 'PT404', 'P0002'], '^(22023|PT412)$'),
  ('opportunity_reopen', 'advisor', 'by_id', $$SELECT public.opportunity_reopen({opp}, {firm}, 2147483647)::text$$, ARRAY['42501', 'PT404', 'P0002'], '^22023$'),
  ('record_commission_payment', 'advisor', 'by_id', $$SELECT public.record_commission_payment({plc}, current_date, 5, NULL, {firm})::text$$, ARRAY['42501', 'PT404', 'P0002'], '"received_to_date"'),
  ('update_commission_payment', 'advisor', 'by_id',
   $$SELECT public.update_commission_payment({pay}, current_date, 5, NULL, {firm}, (SELECT version FROM public.commission_payments WHERE id = {pay}))::text$$, ARRAY['42501', 'PT404', 'P0002', '22023'], '"conflict": false'),
  ('delete_commission_payment', 'advisor', 'by_id',
   $$SELECT public.delete_commission_payment({pay}, {firm}, (SELECT version FROM public.commission_payments WHERE id = {pay}))::text$$, ARRAY['42501', 'PT404', 'P0002', '22023'], '"deleted": true'),
  ('set_placement_commission', 'advisor', 'by_id',
   $$SELECT public.set_placement_commission({plc}, {firm}, (SELECT version FROM public.placements WHERE id = {plc}), 'flat', 100, NULL)::text$$, ARRAY['42501', 'PT404', 'P0002', '22023'], '"conflict": false');
-- CRM-L2.1: a lead's page ({alead} is the firm's lead owned by its agent, the member). The save's version may be stale, which is an answer, not a refusal.
-- Not a fit and Reopen meet the member's lead as it is: marked (an answer) and refused as not Not a fit (55000), past every guard of firm and sight.
INSERT INTO fprobe (fn, who, shape, call, refused, member_ok) VALUES
  ('lead_page', 'advisor', 'by_id', $$SELECT jsonb_typeof(public.lead_page({firm}, {alead}))$$, ARRAY['42501', 'PT404', 'P0002', 'ok:<null>'], '^ok:object$'),
  ('lead_activity', 'advisor', 'by_id', $$SELECT jsonb_typeof(public.lead_activity({firm}, {alead}))$$, ARRAY['42501', 'PT404', 'P0002', 'ok:<null>'], '^ok:object$'),
  ('lead_activity_options', 'advisor', 'by_id', $$SELECT jsonb_typeof(public.lead_activity_options({firm}, {alead}))$$, ARRAY['42501', 'PT404', 'P0002', 'ok:<null>'], '^ok:object$'),
  ('update_lead', 'advisor', 'by_id', $$SELECT public.update_lead({alead}, 'Probe', p_firm_id => {firm}, p_version => 1)::text$$, ARRAY['42501', 'PT404', 'P0002'], '"conflict": (false|true)'),
  ('mark_lead_not_fit', 'advisor', 'by_id', $$SELECT public.mark_lead_not_fit({alead}, 'other', {firm})::text$$, ARRAY['42501', 'PT404', 'P0002'], '"not_fit_reason": "other"'),
  ('reopen_lead', 'advisor', 'by_id', $$SELECT public.reopen_lead({alead}, {firm})::text$$, ARRAY['42501', 'PT404', 'P0002'], '^55000$'),
  ('log_lead_activity', 'advisor', 'by_id', $$SELECT public.log_lead_activity('note', {alead}, p_body => 'Probe', p_firm_id => {firm})::text$$, ARRAY['42501', 'PT404', 'P0002'], '"type": "note"');

-- CRM-L2.2: converting a lead ({alead} is the firm's lead owned by its agent). The member's call makes no contact (no one to reach is not the probe's question) and no opportunity.
INSERT INTO fprobe (fn, who, shape, call, refused, member_ok) VALUES
  ('lead_convert_context', 'advisor', 'by_id', $$SELECT jsonb_typeof(public.lead_convert_context({firm}, {alead}))$$, ARRAY['42501', 'PT404', 'P0002'], '^ok:object$'),
  ('convert_lead', 'advisor', 'by_id', $$SELECT public.convert_lead({alead}, p_make_contact => false, p_make_opportunity => false, p_firm_id => {firm})::text$$, ARRAY['42501', 'PT404', 'P0002'], '"created": true');

-- CRM-S1.2b: search and recent records. A caller who is no member of the firm is refused (42501); the members of the firm get an answer. The one a member may not
-- see is told false, the same as for a record that is not there.
INSERT INTO fprobe (fn, who, shape, call, refused, member_ok) VALUES
  ('search_records', 'advisor', 'by_id', $$SELECT jsonb_typeof(public.search_records({firm}, 'probe'))$$, ARRAY['42501', 'PT404', 'P0002'], '^ok:object$'),
  ('note_recent_record', 'advisor', 'by_id', $$SELECT public.note_recent_record('account', {acct}, {firm})::text$$, ARRAY['42501', 'PT404', 'P0002', 'PT423', 'ok:false'], '^ok:true$'),
  ('my_recent_records', 'advisor', 'by_id', $$SELECT jsonb_typeof(public.my_recent_records({firm}, 5) -> 'rows')$$, ARRAY['42501', 'PT404', 'P0002'], '^ok:array$');

-- Retention review is of certifications past the retention window: both firms' certifications are aged, and restored below.
DO $$
BEGIN
  SET LOCAL session_replication_role = replica;
  UPDATE public.chamber_certifications SET recorded_at = recorded_at - interval '30 years';
END $$;

-- CRM-A2.2: the fixture contacts of an owned account are the account owner's, so the member the probes run as may move one (the picker refuses a person who may
-- not, in words); no other probe reads a contact's owner.
UPDATE public.contacts c SET owner_id = a.owner_id FROM public.accounts a WHERE a.id = c.account_id AND a.owner_id IS NOT NULL;

-- CRM-O1.1a: the fixture opportunities of an owned account are the account owner's too, so the member the probes run as may save one (update_opportunity asks
-- the level rule on the opportunity's own owner; one with no owner is a firm owner's alone); no other probe reads an opportunity's owner.
UPDATE public.opportunities o SET owner_id = a.owner_id FROM public.accounts a WHERE a.id = o.account_id AND a.owner_id IS NOT NULL;

DO $$
DECLARE
  f text;
  qr text;
BEGIN
  FOREACH f IN ARRAY ARRAY['a', 'b'] LOOP
    qr := (SELECT q.id::text FROM public.quote_requests q WHERE q.session_id = pg_temp.id(CASE f WHEN 'a' THEN 'pa_cert' ELSE 'pb_cert' END));
    INSERT INTO fprobe_ids VALUES
      (f, 'sid', pg_temp.id(CASE f WHEN 'a' THEN 'pa_cert' ELSE 'pb_cert' END)::text),
      (f, 'draft', pg_temp.id(CASE f WHEN 'a' THEN 'pa_open' ELSE 'pb_open' END)::text),
      (f, 'qr', qr),
      (f, 'firm', pg_temp.id(CASE f WHEN 'a' THEN 'firm_a' ELSE 'firm_b' END)::text),
      (f, 'partner', CASE f WHEN 'a' THEN 'acme-cfo' ELSE 'beta-cfo' END),
      (f, 'org', (SELECT o.id::text FROM public.firm_organisations o WHERE o.firm_id = pg_temp.id(CASE f WHEN 'a' THEN 'firm_a' ELSE 'firm_b' END) ORDER BY o.added_at LIMIT 1)),
      (f, 'jreq', (SELECT r.id::text FROM public.join_requests r WHERE r.firm_id = pg_temp.id(CASE f WHEN 'a' THEN 'firm_a' ELSE 'firm_b' END) ORDER BY r.asked_at LIMIT 1)),
      (f, 'inv', (SELECT i.id::text FROM public.firm_invitations i WHERE i.firm_id = pg_temp.id(CASE f WHEN 'a' THEN 'firm_a' ELSE 'firm_b' END) ORDER BY i.created_at LIMIT 1)),
      (f, 'agent', (SELECT m.user_id::text FROM public.firm_memberships m WHERE m.firm_id = pg_temp.id(CASE f WHEN 'a' THEN 'firm_a' ELSE 'firm_b' END)
                    AND m.role = 'agent' AND m.valid_until IS NULL ORDER BY m.id LIMIT 1)),
      (f, 'suspended', COALESCE((SELECT x.user_id::text FROM public.firm_member_suspensions x WHERE x.firm_id = pg_temp.id(CASE f WHEN 'a' THEN 'firm_a' ELSE 'firm_b' END)
                                 AND x.ended_at IS NULL ORDER BY x.id LIMIT 1), gen_random_uuid()::text)),
      (f, 'note', (SELECT n.id::text FROM public.quote_request_notes n WHERE n.quote_request_id = qr::bigint ORDER BY n.id LIMIT 1)),
      (f, 'acct', (SELECT a.id::text FROM public.accounts a WHERE a.firm_id = pg_temp.id(CASE f WHEN 'a' THEN 'firm_a' ELSE 'firm_b' END) AND a.owner_id IS NOT NULL ORDER BY a.created_at, a.id LIMIT 1)),
      (f, 'acontact', (SELECT c.id::text FROM public.contacts c JOIN public.accounts a ON a.id = c.account_id WHERE c.firm_id = pg_temp.id(CASE f WHEN 'a' THEN 'firm_a' ELSE 'firm_b' END) AND a.owner_id IS NOT NULL ORDER BY c.created_at, c.id LIMIT 1)),
      (f, 'aconv', (SELECT v.id::text FROM public.conversations v JOIN public.contacts c ON c.id = v.contact_id JOIN public.accounts a ON a.id = c.account_id WHERE c.firm_id = pg_temp.id(CASE f WHEN 'a' THEN 'firm_a' ELSE 'firm_b' END) AND a.owner_id IS NOT NULL ORDER BY c.created_at, c.id LIMIT 1)),
      (f, 'anote', (SELECT x.id::text FROM public.activities x JOIN public.accounts a ON a.id = x.account_id WHERE x.firm_id = pg_temp.id(CASE f WHEN 'a' THEN 'firm_a' ELSE 'firm_b' END) AND x.kind = 'note' AND a.owner_id IS NOT NULL ORDER BY x.created_at, x.id LIMIT 1)),
      (f, 'atask', (SELECT x.id::text FROM public.activities x WHERE x.firm_id = pg_temp.id(CASE f WHEN 'a' THEN 'firm_a' ELSE 'firm_b' END) AND x.kind = 'task' ORDER BY x.created_at, x.id LIMIT 1)),
      (f, 'rnw', (SELECT x.id::text FROM public.renewals x WHERE x.firm_id = pg_temp.id(CASE f WHEN 'a' THEN 'firm_a' ELSE 'firm_b' END) AND x.kind = 'peo_placement' ORDER BY x.created_at, x.id LIMIT 1)),
      (f, 'rdel', (SELECT x.id::text FROM public.renewals x JOIN public.accounts a ON a.id = x.account_id WHERE x.firm_id = pg_temp.id(CASE f WHEN 'a' THEN 'firm_a' ELSE 'firm_b' END) AND x.kind = 'current_plan' AND a.owner_id IS NOT NULL ORDER BY x.created_at, x.id LIMIT 1)),
      (f, 'opp', (SELECT o.id::text FROM public.opportunities o JOIN public.accounts a ON a.id = o.account_id WHERE o.firm_id = pg_temp.id(CASE f WHEN 'a' THEN 'firm_a' ELSE 'firm_b' END) AND a.owner_id IS NOT NULL ORDER BY o.created_at, o.id LIMIT 1)),
      (f, 'plc', (SELECT x.id::text FROM public.placements x JOIN public.accounts a ON a.id = x.account_id WHERE x.firm_id = pg_temp.id(CASE f WHEN 'a' THEN 'firm_a' ELSE 'firm_b' END) AND a.owner_id IS NOT NULL ORDER BY x.created_at, x.id LIMIT 1)),
      (f, 'pay', (SELECT x.id::text FROM public.commission_payments x WHERE x.firm_id = pg_temp.id(CASE f WHEN 'a' THEN 'firm_a' ELSE 'firm_b' END) ORDER BY x.created_at, x.id LIMIT 1)),
      (f, 'merged', (SELECT m.removed_id::text FROM public.merged_records m WHERE m.firm_id = pg_temp.id(CASE f WHEN 'a' THEN 'firm_a' ELSE 'firm_b' END) ORDER BY m.merged_at, m.removed_id LIMIT 1)),
      (f, 'alead', (SELECT l.id::text FROM public.leads l WHERE l.firm_id = pg_temp.id(CASE f WHEN 'a' THEN 'firm_a' ELSE 'firm_b' END) AND l.owner_id IS NOT NULL ORDER BY l.created_at, l.id LIMIT 1));
    -- A deletion that failed, to retry, on an archived intake of the firm (so no certification is hidden from retention review by
    -- an open deletion): written as the superuser, and taken away again below.
    INSERT INTO public.intake_deletions (session_id, trigger, reason, status)
    VALUES (CASE f WHEN 'a' THEN pg_temp.id('ga_archived')
                   ELSE (SELECT s.id FROM public.chamber_sessions s WHERE s.user_id = pg_temp.id('prospect_b') AND s.status = 'archived') END,
            'request', 'probe', 'failed')
    RETURNING id::text INTO qr;
    INSERT INTO fprobe_ids VALUES (f, 'del', qr);
    -- An email that gave up, to retry: written the same way.
    INSERT INTO public.outbox_events (kind, session_id, dedupe_key, payload, status)
    VALUES ('advisor_notification', pg_temp.id(CASE f WHEN 'a' THEN 'pa_cert' ELSE 'pb_cert' END), 'probe-dead-' || f, '{}', 'dead')
    RETURNING id::text INTO qr;
    INSERT INTO fprobe_ids VALUES (f, 'evt', qr);
    -- CRM-E1.3: a reply from someone new on that conversation, offered as a contact.
    INSERT INTO public.conversation_messages (firm_id, conversation_id, direction, status, new_sender, from_address, to_addresses, subject, body_text, message_id)
    SELECT v.firm_id, v.id, 'inbound', 'received', true, 'stranger-' || f || '@example.test', '{}', 'Re', 'Probe', '<stranger-' || f || '@example.test>'
    FROM public.conversations v WHERE v.id = (SELECT x.v::uuid FROM fprobe_ids x WHERE x.firm = f AND x.k = 'aconv')
    RETURNING id::text INTO qr;
    INSERT INTO fprobe_ids VALUES (f, 'anewmsg', qr);
    -- A message the product sends to a PEO (M-2.1), written by the firm's member and waiting for its bundle link: written the same way.
    INSERT INTO public.quote_request_messages (provider_message_id, quote_request_id, session_id, direction, from_address, to_addresses, subject, body_text,
                                               status, message_id, sender_id)
    SELECT '<probe-' || f || '@acme.example>', q.id, q.session_id, 'sent', 'probe@acme.example', ARRAY['peo@peo.example'], 'Probe', 'Probe',
           'queued', '<probe-' || f || '@acme.example>', pg_temp.id(CASE f WHEN 'a' THEN 'advisor' ELSE 'agent_b' END)
    FROM public.quote_requests q WHERE q.session_id = pg_temp.id(CASE f WHEN 'a' THEN 'pa_cert' ELSE 'pb_cert' END)
    RETURNING id::text INTO qr;
    INSERT INTO fprobe_ids VALUES (f, 'peomsg', qr);
    -- A PEO's reply with a suggestion on it (N-1.1), written the same way.
    INSERT INTO public.quote_request_messages (provider_message_id, quote_request_id, session_id, direction, from_address, subject, body_text, suggested_status)
    SELECT '<probe-reply-' || f || '@peo.example>', q.id, q.session_id, 'received', 'dana@peo.example', 'Probe', 'Probe', 'acknowledged'
    FROM public.quote_requests q WHERE q.session_id = pg_temp.id(CASE f WHEN 'a' THEN 'pa_cert' ELSE 'pb_cert' END)
    RETURNING id::text INTO qr;
    INSERT INTO fprobe_ids VALUES (f, 'rmsg', qr);
  END LOOP;
END $$;

-- ---- CRM-S3.1b with S3.4b: the views the probes above name, one set per firm (made before the matrix) ----
INSERT INTO fprobe_ids
SELECT CASE v.firm_id WHEN pg_temp.id('firm_a') THEN 'a' ELSE 'b' END,
       CASE v.name WHEN 'Agent view' THEN 'view' WHEN 'Owner view' THEN 'oview' ELSE 'sview' END, v.id::text
FROM public.saved_views v
WHERE v.name IN ('Agent view', 'Owner view', 'Shared view');

-- ---- Sendable (BR-1.3, BR-1.4, BR-2.2; 20261127090000). {fmc} is each firm's fixture contact at a market and {lic} its fixture licence. A contact and a
-- request are any member's; the producer number and the licences are an owner's to change and any member's to read. Each add names something new each time
-- (a contact's address, a request's name, a licence's state by how many the firm has), so no call is refused as a repeat.
INSERT INTO fprobe_ids
SELECT CASE c.firm_id WHEN pg_temp.id('firm_a') THEN 'a' ELSE 'b' END, 'fmc', c.id::text FROM public.firm_market_contacts c WHERE c.name = 'Fixture contact';
INSERT INTO fprobe_ids
SELECT CASE u.firm_id WHEN pg_temp.id('firm_a') THEN 'a' ELSE 'b' END, 'puw', u.id::text FROM public.peo_underwriters u;
INSERT INTO fprobe_ids
SELECT CASE l.firm_id WHEN pg_temp.id('firm_a') THEN 'a' ELSE 'b' END, 'lic', l.id::text FROM public.firm_licences l WHERE l.state = 'TX';
INSERT INTO fprobe (fn, who, shape, call, refused, member_ok) VALUES
  ('peo_underwriters_list', 'advisor', 'by_id', $$SELECT jsonb_typeof(public.peo_underwriters_list({firm}, 1))$$, ARRAY['42501', 'PT404', 'P0002'], '^ok:object$'),
  -- Off as shipped, so a member gets as far as being told so and nobody else gets that far; on, supabase/tests/peo_portal.sql has it.
  ('invite_peo_underwriter', 'advisor', 'by_id', $$SELECT public.invite_peo_underwriter({firm}, 1, 'probe@example.test', NULL)::text$$, ARRAY['42501', 'PT404', 'P0002'], '^55000'),
  ('firm_market_contacts_list', 'advisor', 'by_id', $$SELECT jsonb_typeof(public.firm_market_contacts_list({firm}))$$, ARRAY['42501', 'PT404', 'P0002'], '^ok:array$'),
  ('add_firm_market_contact', 'advisor', 'by_id',
   $$SELECT public.add_firm_market_contact({firm}, (SELECT (c ->> 'peo_id')::bigint FROM jsonb_array_elements(public.firm_market_contacts_list({firm})) c LIMIT 1), 'Probe', NULL, 'probe-' || gen_random_uuid() || '@example.test', NULL)::text$$,
   ARRAY['42501', 'PT404', 'P0002'], '"name": "Probe"'),
  ('firm_market_requests', 'advisor', 'by_id', $$SELECT jsonb_typeof(public.firm_market_requests({firm}))$$, ARRAY['42501', 'PT404', 'P0002'], '^ok:array$'),
  ('request_market', 'advisor', 'by_id', $$SELECT public.request_market({firm}, 'Probe ' || gen_random_uuid(), 'peo', NULL, NULL, NULL)::text$$, ARRAY['42501', 'PT404', 'P0002'], '"status": "open"'),
  ('firm_market_contracts_list', 'advisor', 'by_id', $$SELECT jsonb_typeof(public.firm_market_contracts_list({firm}) -> 'contracts')$$, ARRAY['42501', 'PT404', 'P0002'], '^ok:array$'),
  ('firm_licence_record', 'advisor', 'by_id', $$SELECT jsonb_typeof(public.firm_licence_record({firm}) -> 'licences')$$, ARRAY['42501', 'PT404', 'P0002'], '^ok:array$');
INSERT INTO fprobe (fn, who, shape, call, refused, member_ok, positive) VALUES
  ('set_firm_market_contract', 'admin', 'by_id',
   $$SELECT 'set' || public.set_firm_market_contract({firm}, (SELECT (c ->> 'peo_id')::bigint FROM jsonb_array_elements(public.firm_market_contracts_list({firm}) -> 'contracts') c LIMIT 1), true, 'P-1', NULL)::text$$,
   ARRAY['42501', 'PT404', 'P0002'], '^ok:set$', ARRAY['admin', 'owner_b']),
  ('set_firm_npn', 'admin', 'by_id', $$SELECT 'set' || public.set_firm_npn({firm}, '7654321')::text$$, ARRAY['42501', 'PT404', 'P0002'], '^ok:set$', ARRAY['admin', 'owner_b']),
  ('add_firm_licence', 'admin', 'by_id',
   $$SELECT public.add_firm_licence({firm}, 'Q' || chr(65 + jsonb_array_length(public.firm_licence_record({firm}) -> 'licences')), 'life_health', NULL, NULL)::text$$,
   ARRAY['42501', 'PT404', 'P0002'], '"line": "life_health"', ARRAY['admin', 'owner_b']);
-- The removals come last: each takes the fixture row the probes above read.
INSERT INTO fprobe (fn, who, shape, call, refused, member_ok) VALUES
  ('remove_peo_underwriter', 'advisor', 'by_id', $$SELECT 'removed' || public.remove_peo_underwriter({firm}, {puw})::text$$, ARRAY['42501', 'PT404', 'P0002'], '^ok:removed$'),
  ('remove_firm_market_contact', 'advisor', 'by_id', $$SELECT 'removed' || public.remove_firm_market_contact({firm}, {fmc})::text$$, ARRAY['42501', 'PT404', 'P0002'], '^ok:removed$');
INSERT INTO fprobe (fn, who, shape, call, refused, member_ok, positive) VALUES
  ('remove_firm_licence', 'admin', 'by_id', $$SELECT 'removed' || public.remove_firm_licence({firm}, {lic})::text$$, ARRAY['42501', 'PT404', 'P0002'], '^ok:removed$', ARRAY['admin', 'owner_b']);

-- ---- Merging two leads (20261207090000). Probed with one lead twice, so the member gets past the firm and the sight of the rows and meets the same-lead
-- refusal (22023) and nothing changes; every other caller is refused as not there. What a merge does is merge_leads.sql's. Declared after {lead} below.
INSERT INTO fprobe (fn, who, shape, call, refused, member_ok) VALUES
  ('search_leads', 'advisor', 'by_id', $$SELECT jsonb_typeof(public.search_leads({firm}, 'probe') -> 'rows')$$, ARRAY['42501', 'PT404', 'P0002'], '^ok:array$');

-- ---- Reports (BR-6.1, 20261204090000): any member's read of their own firm.
INSERT INTO fprobe (fn, who, shape, call, refused, member_ok) VALUES
  ('firm_reports', 'advisor', 'by_id', $$SELECT jsonb_typeof(public.firm_reports({firm}, current_date - 30, current_date, 'everyone') -> 'pipeline')$$, ARRAY['42501', 'PT404', 'P0002'], '^ok:object$');

-- ---- Templates (BR-3.5, 20261203090000): any member reads the firm's, an owner sets one (to the same text each time).
INSERT INTO fprobe (fn, who, shape, call, refused, member_ok) VALUES
  ('firm_message_templates', 'advisor', 'by_id', $$SELECT jsonb_typeof(public.firm_message_templates({firm}))$$, ARRAY['42501', 'PT404', 'P0002'], '^ok:object$');
INSERT INTO fprobe (fn, who, shape, call, refused, member_ok, positive) VALUES
  ('set_firm_message_template', 'admin', 'by_id', $$SELECT 'set' || public.set_firm_message_template({firm}, 'send', 'Probe')::text$$, ARRAY['42501', 'PT404', 'P0002'], '^ok:set$', ARRAY['admin', 'owner_b']);

-- ---- The client's comparison (BR-4.2, BR-4.3, 20261224090000): any member reads the firm's logo, an owner sets it (to the same picture each time).
INSERT INTO fprobe (fn, who, shape, call, refused, member_ok) VALUES
  ('packet_firm', 'advisor', 'by_id', $$SELECT COALESCE(jsonb_typeof(public.packet_firm({sid})), 'none')$$, ARRAY['42501', 'PT404', 'P0002'], '^ok:(object|none)$'),
  ('firm_client_comparison', 'advisor', 'by_id', $$SELECT jsonb_typeof(public.firm_client_comparison({firm}))$$, ARRAY['42501', 'PT404', 'P0002'], '^ok:object$');
INSERT INTO fprobe (fn, who, shape, call, refused, member_ok, positive) VALUES
  ('set_firm_logo', 'admin', 'by_id', $$SELECT 'set' || public.set_firm_logo({firm}, 'data:image/png;base64,iVBORw0KGgoAAAA')::text$$, ARRAY['42501', 'PT404', 'P0002'], '^ok:set$', ARRAY['admin', 'owner_b']);

-- ---- Email settings (CRM-X2.1, 20261208090000): an owner reads who in their firm has connected a mailbox, and reminds the rest (a second call the same
-- day reminds nobody twice, so the probe can be run again).
INSERT INTO fprobe (fn, who, shape, call, refused, member_ok, positive) VALUES
  ('firm_mailbox_status', 'admin', 'by_id', $$SELECT jsonb_typeof(public.firm_mailbox_status({firm}))$$, ARRAY['42501'], '^ok:object$', ARRAY['admin', 'owner_b']),
  ('remind_to_connect_mailbox', 'admin', 'by_id', $$SELECT jsonb_typeof(public.remind_to_connect_mailbox({firm}))$$, ARRAY['42501'], '^ok:object$', ARRAY['admin', 'owner_b']);

-- ---- Ways into New quote (#242, 20261209090000): any member who may see the account asks what an intake could start from; the start gets a member past the firm
-- to the opportunity already holding an intake (PT409, start_broker_intake's), as the plain start's probe does.
INSERT INTO fprobe (fn, who, shape, call, refused, member_ok) VALUES
  ('account_certified_answers', 'advisor', 'by_id', $$SELECT jsonb_typeof(public.account_certified_answers({acct}, {firm}))$$, ARRAY['42501', 'PT404', 'P0002'], '^ok:array$'),
  ('start_broker_intake_from_certified', 'advisor', 'by_id', $$SELECT public.start_broker_intake_from_certified({opp}, {firm})::text$$, ARRAY['42501', 'PT404', 'P0002'], '^PT409$');

-- ---- The duplicate warning for a new lead (BR-5.4, 20261202090000): any member's question about their own firm.
INSERT INTO fprobe (fn, who, shape, call, refused, member_ok) VALUES
  ('duplicate_lead_check', 'advisor', 'by_id', $$SELECT jsonb_typeof(public.duplicate_lead_check({firm}, 'Probe', NULL, 'probe@example.test', NULL) -> 'matches')$$, ARRAY['42501', 'PT404', 'P0002'], '^ok:array$');

-- ---- Roles, teams and visibility (CRM-X1.1, 20261201090000): an owner's. Each call is one that changes nothing it should not for the next probe: a team
-- made under a new name, the setting set to what it is, a member "changed" to the role and team they have, a team that is not there deleted.
INSERT INTO fprobe (fn, who, shape, call, refused, member_ok, positive) VALUES
  ('firm_teams_page', 'admin', 'by_id', $$SELECT jsonb_typeof(public.firm_teams_page({firm}) -> 'teams')$$, ARRAY['42501', 'PT404', 'P0002'], '^ok:array$', ARRAY['admin', 'owner_b']),
  ('save_team', 'admin', 'by_id', $$SELECT length(public.save_team({firm}, NULL, 'Probe ' || gen_random_uuid(), NULL)::text)::text$$, ARRAY['42501', 'PT404', 'P0002'], '^ok:36$', ARRAY['admin', 'owner_b']),
  ('set_firm_visibility', 'admin', 'by_id', $$SELECT 'set' || public.set_firm_visibility({firm}, (SELECT f.visibility FROM public.firms f WHERE f.id = {firm}))::text$$, ARRAY['42501', 'PT404', 'P0002'], '^ok:set$', ARRAY['admin', 'owner_b']),
  ('change_member', 'admin', 'by_id', $$SELECT 'same' || public.change_member({firm}, auth.uid(), 'owner', NULL)::text$$, ARRAY['42501', 'PT404', 'P0002', '23514'], '^ok:same$', ARRAY['admin', 'owner_b']);
INSERT INTO fprobe (fn, who, shape, call, refused, positive) VALUES
  ('delete_team', 'admin', 'by_id', $$SELECT public.delete_team({firm}, gen_random_uuid())::text$$, ARRAY['42501', 'P0002'], ARRAY[]::text[]);

-- ---- Import (CRM-X4.1, 20261130090000): an owner's (or a lead's) to run. {imp} is each firm's fixture import, which no caller started: an owner reads its
-- problems, and nobody adds rows to it or (probed last) undoes another firm's.
INSERT INTO fprobe_ids
SELECT CASE i.firm_id WHEN pg_temp.id('firm_a') THEN 'a' ELSE 'b' END, 'imp', i.id::text FROM public.imports i WHERE i.file_name = 'fixture.csv';
INSERT INTO fprobe (fn, who, shape, call, refused, member_ok, positive) VALUES
  ('import_preview', 'admin', 'by_id', $$SELECT public.import_preview({firm}, 'leads', '[{"_row": 2, "name": "Probe"}]') ->> 'create'$$, ARRAY['42501', 'PT404', 'P0002'], '^ok:1$', ARRAY['admin', 'owner_b']),
  ('start_import', 'admin', 'by_id', $$SELECT length(public.start_import({firm}, 'leads', 'probe.csv', 1)::text)::text$$, ARRAY['42501', 'PT404', 'P0002'], '^ok:36$', ARRAY['admin', 'owner_b']),
  ('import_rows', 'admin', 'by_id',
   $$SELECT public.import_rows({firm}, public.start_import({firm}, 'leads', 'probe.csv', 1), jsonb_build_array(jsonb_build_object('_row', 2, 'name', 'Probe ' || gen_random_uuid()))) ->> 'created'$$,
   ARRAY['42501', 'PT404', 'P0002'], '^ok:1$', ARRAY['admin', 'owner_b']),
  ('imports_list', 'admin', 'by_id', $$SELECT jsonb_typeof(public.imports_list({firm}))$$, ARRAY['42501', 'PT404', 'P0002'], '^ok:array$', ARRAY['admin', 'owner_b']),
  ('import_problems', 'admin', 'by_id', $$SELECT jsonb_typeof(public.import_problems({firm}, {imp}))$$, ARRAY['42501', 'PT404', 'P0002'], '^ok:array$', ARRAY['admin', 'owner_b']),
  ('undo_import', 'admin', 'by_id', $$SELECT public.undo_import({firm}, {imp}) ->> 'removed'$$, ARRAY['42501', 'PT404', 'P0002'], '^ok:0$', ARRAY['admin', 'owner_b']);

-- ---- Home (CRM-H1, 20261128090000): every member of the firm reads its Home, each by what they may see.
INSERT INTO fprobe (fn, who, shape, call, refused, member_ok) VALUES
  ('home_page', 'advisor', 'by_id', $$SELECT jsonb_typeof(public.home_page({firm}, 'everyone') -> 'needs')$$, ARRAY['42501', 'PT404', 'P0002'], '^ok:array$');

-- ---- CRM-L1.1b: the leads' bulk changes, the bin and Restore. {lead} is each firm's lead owned by its agent (the positive control of the bulk changes); the
-- bin and Restore are an owner's. A bulk change sets the lead's city to a new word each time, so each call changes it (and the undo has something to put back).
INSERT INTO fprobe_ids
SELECT CASE l.firm_id WHEN pg_temp.id('firm_a') THEN 'a' ELSE 'b' END, 'lead', l.id::text
FROM public.leads l
WHERE l.name IN ('Fixture lead a', 'Fixture lead b');
INSERT INTO fprobe (fn, who, shape, call, refused, member_ok) VALUES
  ('merge_leads_preview', 'advisor', 'by_id', $$SELECT public.merge_leads_preview({firm}, {lead}, {lead}) ->> 'problem'$$, ARRAY['42501', 'PT404', 'P0002'], '^ok:Choose two different leads\.$'),
  ('merge_leads', 'advisor', 'by_id', $$SELECT public.merge_leads({lead}, {lead}, '{}'::jsonb, 1, 1, {firm})::text$$, ARRAY['42501', 'PT404', 'P0002'], '^22023$'),
  ('resolve_merged_lead', 'advisor', 'by_id', $$SELECT public.resolve_merged_lead({firm}, {lead})::text$$, ARRAY['42501', 'PT404', 'P0002'], '^ok:<null>$');
INSERT INTO fprobe (fn, who, shape, call, refused, positive) VALUES
  ('bulk_leads_preview', 'advisor', 'by_id',
   $$SELECT NULLIF(public.bulk_leads_preview({firm}, 'field', jsonb_build_object('field', 'city', 'value', 'Probe ' || gen_random_uuid()), NULL, jsonb_build_array({lead}::text)) ->> 'will_change', '0')$$,
   ARRAY['42501', 'PT404', 'P0002', 'ok:<null>'], ARRAY['advisor', 'agent_b']),
  ('bulk_leads_change', 'advisor', 'by_id',
   $$SELECT NULLIF(public.bulk_leads_change({firm}, 'field', jsonb_build_object('field', 'city', 'value', 'Probe ' || gen_random_uuid()), NULL, jsonb_build_array({lead}::text)) ->> 'changed', '0')$$,
   ARRAY['42501', 'PT404', 'P0002', 'ok:<null>'], ARRAY['advisor', 'agent_b']),
  ('bulk_leads_undo', 'advisor', 'by_id',
   $$SELECT public.bulk_leads_undo((public.bulk_leads_change({firm}, 'field', jsonb_build_object('field', 'city', 'value', 'Probe ' || gen_random_uuid()), NULL, jsonb_build_array({lead}::text)) ->> 'change_id')::uuid, {firm}) ->> 'restored'$$,
   ARRAY['42501', 'PT404', 'P0002'], ARRAY['advisor', 'agent_b']),
  ('leads_bin', 'admin', 'by_id', $$SELECT public.leads_bin({firm}) ->> 'total'$$, ARRAY['42501', 'PT404', 'P0002'], ARRAY['admin', 'owner_b']),
  ('restore_leads', 'admin', 'by_id', $$SELECT public.restore_leads({firm}, jsonb_build_array({lead}::text)) ->> 'unavailable'$$, ARRAY['42501', 'PT404', 'P0002'], ARRAY['admin', 'owner_b']);
-- CRM-Q4.1: closing quotes in bulk, asked for a key no quote has: a member of the firm is served (it is just not available), anyone else is refused first.
INSERT INTO fprobe (fn, who, shape, call, refused, member_ok) VALUES
  ('bulk_quotes_change', 'advisor', 'by_id', $$SELECT public.bulk_quotes_change({firm}, 'close', '{"reason":"other"}', NULL, '["q0"]') ->> 'unavailable'$$,
   ARRAY['42501', 'PT404', 'P0002'], '^ok:1$');

DO $$
DECLARE
  e record;
  f text;
  who text;
  stmt text;
  r text;
  ids text;
  expected text;
  member text;
  cases integer := 0;
BEGIN
  -- The second firm's owner is a platform admin for these calls only (the matrix above has them as none), so every admin
  -- function must also succeed for an authorized member of the second firm, on that firm's own row.
  INSERT INTO public.user_roles (user_id, role) VALUES (pg_temp.id('owner_b'), 'admin');
  FOR e IN SELECT * FROM fprobe ORDER BY fn LOOP
    IF e.shape = 'by_id' THEN
      FOREACH f IN ARRAY ARRAY['a', 'b'] LOOP
        stmt := pg_temp.fill(e.call, f);
        FOR who IN SELECT pg_temp.outsiders(CASE f WHEN 'a' THEN 'prospect_a' ELSE 'prospect_b' END, f) LOOP
          r := pg_temp.call_as(who, stmt);
          IF NOT r = ANY (e.refused) THEN
            RAISE EXCEPTION 'FAIL: % calling % on the % firm''s row gave %, expected a refusal (%)', who, e.fn, f, r, e.refused;
          END IF;
          cases := cases + 1;
        END LOOP;
        member := CASE WHEN e.who = 'admin' THEN CASE f WHEN 'a' THEN 'admin' ELSE 'owner_b' END ELSE CASE f WHEN 'a' THEN 'advisor' ELSE 'agent_b' END END;
        IF member IS NOT NULL THEN
          r := pg_temp.call_as(member, stmt);
          IF r = ANY (e.refused) OR (e.member_ok IS NOT NULL AND r !~ e.member_ok) THEN
            RAISE EXCEPTION 'FAIL: % (a member) calling % on their own firm''s row gave %', member, e.fn, r;
          END IF;
          cases := cases + 1;
        END IF;
      END LOOP;
    ELSE
      FOREACH who IN ARRAY pg_temp.every_caller() LOOP
        r := pg_temp.call_as(who, e.call);
        IF r NOT LIKE 'ok:%' THEN
          IF r <> '42501' THEN RAISE EXCEPTION 'FAIL: % calling % gave %', who, e.fn, r; END IF;
          IF who = ANY (e.positive) THEN RAISE EXCEPTION 'FAIL: % was refused %', who, e.fn; END IF;
        ELSE
          f := pg_temp.caller_firm(who);
          IF e.shape = 'list' THEN
            ids := substr(r, 4);
            IF pg_temp.firms_of(ids) IS DISTINCT FROM COALESCE((SELECT id::text FROM fx WHERE name = CASE f WHEN 'a' THEN 'firm_a' WHEN 'b' THEN 'firm_b' END), '')
               AND ids <> '' THEN
              RAISE EXCEPTION 'FAIL: % listing with % got intakes of firm(s) %, their firm is %', who, e.fn, pg_temp.firms_of(ids), COALESCE(f, 'none');
            END IF;
            IF ids = '' AND who = ANY (e.positive) THEN RAISE EXCEPTION 'FAIL: % got none of their own firm''s rows from %', who, e.fn; END IF;
          ELSE
            expected := '0';
            IF f IS NOT NULL THEN
              EXECUTE replace(e.expected, '{firm}', quote_literal((SELECT id FROM fx WHERE name = CASE f WHEN 'a' THEN 'firm_a' ELSE 'firm_b' END))) INTO expected;
            END IF;
            IF substr(r, 4) <> expected THEN RAISE EXCEPTION 'FAIL: % counting with % got %, expected %', who, e.fn, substr(r, 4), expected; END IF;
            IF expected = '0' AND who = ANY (e.positive) THEN RAISE EXCEPTION 'FAIL: % has nothing to count for %: the probe proves nothing', who, e.fn; END IF;
          END IF;
        END IF;
        cases := cases + 1;
      END LOOP;
    END IF;
  END LOOP;
  RESET ROLE;
  DELETE FROM public.user_roles WHERE user_id = pg_temp.id('owner_b') AND role = 'admin';
  PERFORM set_config('request.jwt.claims', '', false);
  RAISE NOTICE 'data_isolation: % function probe cases passed', cases;
END $$;

-- CRM-A1.1b: what the accounts table's list gives each person (the matrix above: each firm has an owned account and an unowned one). The first firm shows
-- everyone everything; the second sees by level, so its agent reads only the owned account and its owner both. Asked for either firm by id, the other
-- firm's people get nothing and are not told of it.
CREATE FUNCTION pg_temp.same(got text, want text, label text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF got IS DISTINCT FROM want THEN RAISE EXCEPTION 'FAIL: % gave %, expected %', label, got, want; END IF;
END $$;
DO $$
DECLARE
  names text;
  who text;
  f text;
BEGIN
  names := $q$SELECT COALESCE(string_agg(r ->> 'name', ',' ORDER BY r ->> 'name'), '') FROM jsonb_array_elements(public.accounts_list(%L) -> 'rows') r$q$;
  FOREACH who IN ARRAY ARRAY['advisor', 'admin', 'agent_2', 'lead_1'] LOOP
    PERFORM pg_temp.same(pg_temp.call_as(who, format(names, pg_temp.id('firm_a'))), 'ok:Fixture owned a,Fixture unowned a', who || ' sees both of the first firm''s accounts');
    PERFORM pg_temp.same(pg_temp.call_as(who, format(names, pg_temp.id('firm_b'))), '42501', who || ' is refused the second firm''s');
  END LOOP;
  PERFORM pg_temp.same(pg_temp.call_as('agent_b', format(names, pg_temp.id('firm_b'))), 'ok:Fixture owned b', 'the second firm''s agent sees the account they own and not the one with no owner');
  PERFORM pg_temp.same(pg_temp.call_as('owner_b', format(names, pg_temp.id('firm_b'))), 'ok:Fixture owned b,Fixture unowned b', 'its owner sees both');
  FOREACH who IN ARRAY ARRAY['agent_b', 'owner_b'] LOOP
    PERFORM pg_temp.same(pg_temp.call_as(who, format(names, pg_temp.id('firm_a'))), '42501', who || ' is refused the first firm''s');
  END LOOP;
  FOREACH who IN ARRAY ARRAY['platform_admin', 'former_agent', 'suspended_agent', 'prospect_a', 'guest_a', 'advisor_as_guest', 'signed_out'] LOOP
    FOREACH f IN ARRAY ARRAY['firm_a', 'firm_b'] LOOP
      PERFORM pg_temp.same(pg_temp.call_as(who, format(names, pg_temp.id(f))), '42501', who || ' is refused ' || f || '''s accounts');
    END LOOP;
  END LOOP;
  PERFORM pg_temp.same(pg_temp.call_as('agent_b', format($q$SELECT public.accounts_view_counts(%L, '[{"name":"All"}]')::text$q$, pg_temp.id('firm_b'))), 'ok:(All,1)', 'the second firm''s agent''s tab counts only what they see');
  PERFORM pg_temp.same(pg_temp.call_as('owner_b', format($q$SELECT public.accounts_view_counts(%L, '[{"name":"All"}]')::text$q$, pg_temp.id('firm_b'))), 'ok:(All,2)', 'its owner''s counts both');
  PERFORM pg_temp.same(pg_temp.call_as('agent_b', format($q$SELECT count(*)::text FROM public.firm_member_choices(%L)$q$, pg_temp.id('firm_b'))), 'ok:2', 'the second firm''s members are its agent and its owner');
  RESET ROLE;
  RAISE NOTICE 'data_isolation: accounts list cases passed';
END $$;

-- ---------- 4j. functions at a firm's address (CRM-S1.1b, D-40) ----------
-- At a firm's address the browser sends that address in the header x-firm-address, and the membership helpers also require that a
-- row's firm is that address's firm. The address only narrows: a header anyone can send must grant nothing. Every firm-scoped
-- function of 4e (the referral-partner pair aside: their firm is chosen by firm_to_act_for, proven in one_firm_at_a_time.sql) is
-- called again at an address: a member of either firm at the other firm's address, the member of both firms (`dual`, made here)
-- at the other firm's address, and a platform admin at either, are refused or answered with nothing, by id and by listing; the
-- firm's own member and `dual` at the firm's own address are served (the positive control).
DO $$
DECLARE dual uuid := pg_temp.new_user('dual@example.test', false);
BEGIN
  INSERT INTO fx VALUES ('dual', dual);
  -- An agent of each firm who holds the advisor role, as the second firm's agent does.
  INSERT INTO public.user_roles (user_id, role) VALUES (dual, 'advisor');
  INSERT INTO public.firm_memberships (firm_id, user_id, role) VALUES (pg_temp.id('firm_a'), dual, 'agent'), (pg_temp.id('firm_b'), dual, 'agent');
END $$;

-- A call as a caller at a firm's address ('a' or 'b'), rolled back: 'ok:<value>' or the SQLSTATE. The header is cleared after.
CREATE FUNCTION pg_temp.call_at(who text, firm text, stmt text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  address text;
  v text;
  s text;
  m text;
BEGIN
  RESET ROLE;
  address := (SELECT f.address FROM public.firms f WHERE f.id = pg_temp.id('firm_' || firm));
  PERFORM pg_temp.become(who);
  PERFORM set_config('request.headers', jsonb_build_object('accept', 'application/json', 'x-firm-address', address)::text, false);
  BEGIN
    EXECUTE stmt INTO v;
    RAISE EXCEPTION USING ERRCODE = 'ZZ999', MESSAGE = COALESCE(v, '<null>');
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS s = RETURNED_SQLSTATE, m = MESSAGE_TEXT;
    RESET ROLE;
    PERFORM set_config('request.headers', '', false);
    IF s = 'ZZ999' THEN RETURN 'ok:' || m; END IF;
    RETURN s;
  END;
END $$;

DO $$
DECLARE
  e record;
  f text;
  o text;
  member text;
  who text;
  at text;
  pair text[];
  r text;
  ids text;
  expected text;
  answers text;
  cases integer := 0;
BEGIN
  -- As in 4e, the second firm's owner is a platform admin for these calls only, so the admin functions have a member of each firm.
  INSERT INTO public.user_roles (user_id, role) VALUES (pg_temp.id('owner_b'), 'admin');
  FOR e IN SELECT * FROM fprobe WHERE fn NOT IN ('advisor_add_referral_partner', 'advisor_update_referral_partner') ORDER BY fn LOOP
    IF e.shape = 'by_id' THEN
      FOREACH f IN ARRAY ARRAY['a', 'b'] LOOP
        o := CASE f WHEN 'a' THEN 'b' ELSE 'a' END;
        member := CASE WHEN e.who = 'admin' THEN CASE f WHEN 'a' THEN 'admin' ELSE 'owner_b' END ELSE CASE f WHEN 'a' THEN 'advisor' ELSE 'agent_b' END END;
        -- Outsiders: the firm's own member at the other firm's address; the other firm's member (and its admin) at this firm's
        -- address; the member of both firms at the other's; a platform admin at this firm's.
        FOREACH pair SLICE 1 IN ARRAY ARRAY[
          [member, o],
          [CASE WHEN e.who = 'admin' THEN CASE o WHEN 'a' THEN 'admin' ELSE 'owner_b' END ELSE CASE o WHEN 'a' THEN 'advisor' ELSE 'agent_b' END END, f],
          ['dual', o], ['platform_admin', f]] LOOP
          r := pg_temp.call_at(pair[1], pair[2], pg_temp.fill(e.call, f));
          IF NOT r = ANY (e.refused) THEN
            RAISE EXCEPTION 'FAIL: % at the % firm''s address calling % on the % firm''s row gave %, expected a refusal (%)', pair[1], pair[2], e.fn, f, r, e.refused;
          END IF;
          cases := cases + 1;
        END LOOP;
        -- The positive control: the firm's member at its own address, and (for what any member may do, not a row that is the
        -- firm's member's own, such as their private saved view) the member of both firms.
        FOREACH who IN ARRAY ARRAY[member] || CASE WHEN e.who = 'advisor' AND e.call !~ '\{(view|acct|acontact|anote|atask|aconv|anewmsg|rnw|rdel|opp|plc|pay|merged|alead|lead)\}' THEN ARRAY['dual'] ELSE '{}'::text[] END LOOP
          r := pg_temp.call_at(who, f, pg_temp.fill(e.call, f));
          IF r = ANY (e.refused) OR (e.member_ok IS NOT NULL AND r !~ e.member_ok) THEN
            RAISE EXCEPTION 'FAIL: % at their own firm''s address calling % on its row gave %', who, e.fn, r;
          END IF;
          cases := cases + 1;
        END LOOP;
      END LOOP;
    ELSE
      -- caller, address, the firm whose rows they may get there ('' for none).
      FOREACH pair SLICE 1 IN ARRAY ARRAY[['advisor', 'a', 'a'], ['advisor', 'b', ''], ['agent_b', 'b', 'b'], ['agent_b', 'a', ''],
                                          ['dual', 'a', 'a'], ['dual', 'b', 'b'], ['platform_admin', 'a', '']] LOOP
        who := pair[1];
        at := pair[2];
        f := NULLIF(pair[3], '');
        r := pg_temp.call_at(who, at, e.call);
        IF r NOT LIKE 'ok:%' THEN
          IF r <> '42501' OR f IS NOT NULL THEN RAISE EXCEPTION 'FAIL: % at the % firm''s address calling % gave %', who, at, e.fn, r; END IF;
        ELSIF e.shape = 'list' THEN
          ids := substr(r, 4);
          answers := COALESCE((SELECT id::text FROM fx WHERE name = 'firm_' || f), '');
          IF ids <> '' AND pg_temp.firms_of(ids) IS DISTINCT FROM answers THEN
            RAISE EXCEPTION 'FAIL: % at the % firm''s address listing with % got intakes of firm(s) %, expected %', who, at, e.fn, pg_temp.firms_of(ids), COALESCE(f, 'none');
          END IF;
          -- A member at their own firm's address gets that firm's rows, when the plain member did in 4e.
          IF ids = '' AND f IS NOT NULL AND (CASE f WHEN 'a' THEN 'advisor' ELSE 'agent_b' END) = ANY (e.positive) THEN
            RAISE EXCEPTION 'FAIL: % at their own firm''s address got none of its rows from %', who, e.fn;
          END IF;
        ELSE
          expected := '0';
          IF f IS NOT NULL THEN
            EXECUTE replace(e.expected, '{firm}', quote_literal(pg_temp.id('firm_' || f))) INTO expected;
          END IF;
          IF substr(r, 4) <> expected THEN
            RAISE EXCEPTION 'FAIL: % at the % firm''s address counting with % got %, expected %', who, at, e.fn, substr(r, 4), expected;
          END IF;
        END IF;
        cases := cases + 1;
      END LOOP;
    END IF;
  END LOOP;
  RESET ROLE;
  DELETE FROM public.user_roles WHERE user_id = pg_temp.id('owner_b') AND role = 'admin';
  -- Sections 4d to 4i count the firms' members as the matrix has them: the member of both firms is a member again for 5b.
  DELETE FROM public.firm_memberships WHERE user_id = pg_temp.id('dual');
  PERFORM set_config('request.jwt.claims', '', false);
  PERFORM set_config('request.headers', '', false);
  RAISE NOTICE 'data_isolation: % function cases at a firm''s address passed', cases;
END $$;

DO $$
BEGIN
  SET LOCAL session_replication_role = replica;
  UPDATE public.chamber_certifications SET recorded_at = recorded_at + interval '30 years';
END $$;
DELETE FROM public.intake_deletions WHERE id::text IN (SELECT v FROM fprobe_ids WHERE k = 'del');
DELETE FROM public.outbox_events WHERE id::text IN (SELECT v FROM fprobe_ids WHERE k = 'evt');

-- ---------- 4d. a deletion record keeps its firm after its intake is gone ----------
DO $$
DECLARE
  d uuid;
  gone uuid;
  sid constant uuid := pg_temp.id('pb_open');
  r text;
BEGIN
  -- The record takes the firm of the intake it is about, whatever the writer says; nobody moves it afterwards.
  SELECT id INTO d FROM public.intake_deletions WHERE session_id = sid;
  IF (SELECT firm_id FROM public.intake_deletions WHERE id = d) <> pg_temp.id('firm_b') THEN
    RAISE EXCEPTION 'FAIL: a deletion record of the second firm''s intake isn''t the second firm''s';
  END IF;
  -- One for an intake that isn't there (it was never the second firm's to name) is Edgar Allan Advisory's, as every record was.
  INSERT INTO public.intake_deletions (session_id, trigger, reason) VALUES (gen_random_uuid(), 'request', 'x') RETURNING id INTO gone;
  IF (SELECT firm_id FROM public.intake_deletions WHERE id = gone) <> pg_temp.id('firm_a') THEN
    RAISE EXCEPTION 'FAIL: a deletion record of an intake that is gone isn''t Edgar Allan Advisory''s';
  END IF;
  DELETE FROM public.intake_deletions WHERE id = gone;
  UPDATE public.intake_deletions SET firm_id = pg_temp.id('firm_a') WHERE id = d;
  IF (SELECT firm_id FROM public.intake_deletions WHERE id = d) <> pg_temp.id('firm_b') THEN
    RAISE EXCEPTION 'FAIL: a deletion record was moved to another firm';
  END IF;
  -- The purge removes the intake and keeps the record, which its firm's members still read and the other's don't.
  PERFORM pg_temp.become('service');
  PERFORM public.claim_intake_deletions(10, 600);
  PERFORM public.complete_intake_deletion(d, 0);
  RESET ROLE;
  IF EXISTS (SELECT 1 FROM public.chamber_sessions WHERE id = sid) THEN RAISE EXCEPTION 'FAIL: setup: the purge left the intake'; END IF;
  PERFORM pg_temp.become('owner_b');
  IF pg_temp.visible(format('public.intake_deletions WHERE id = %L AND status = %L', d, 'done')) <> 1 THEN
    RAISE EXCEPTION 'FAIL: the firm''s members can''t read a deletion record once its intake is gone';
  END IF;
  FOREACH r IN ARRAY ARRAY['advisor', 'platform_admin', 'former_agent', 'suspended_agent', 'prospect_b'] LOOP
    PERFORM pg_temp.become(r);
    IF pg_temp.visible(format('public.intake_deletions WHERE id = %L', d)) <> 0 THEN
      RAISE EXCEPTION 'FAIL: % reads another firm''s deletion record', r;
    END IF;
  END LOOP;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', false);
  RAISE NOTICE 'data_isolation: deletion record cases passed';
END $$;

-- ---------- 4f. the funnel keeps an intake's steps after the intake is deleted, in its firm ----------
DO $$
DECLARE
  sid uuid;
  before_b bigint;
  before_a bigint;
  src_b bigint;
BEGIN
  SELECT id INTO sid FROM public.chamber_sessions WHERE firm_id = pg_temp.id('firm_b') LIMIT 1;
  IF sid IS NULL THEN RAISE EXCEPTION 'FAIL: setup: the second firm has no intake'; END IF;
  PERFORM public.note_intake_milestone(sid, 'answered');
  PERFORM pg_temp.become('agent_b');
  SELECT COALESCE(sum(intakes), 0) INTO before_b FROM public.advisor_intake_funnel(now() - interval '300 days', now() + interval '1 day');
  SELECT COALESCE(sum(started + answered + document_uploaded + census_provided + ready_to_certify + email_verified + certified + manuscript_downloaded), 0)
    INTO src_b FROM public.advisor_intake_sources(now() - interval '300 days', now() + interval '1 day', pg_temp.id('firm_b'));
  PERFORM pg_temp.become('advisor');
  SELECT COALESCE(sum(intakes), 0) INTO before_a FROM public.advisor_intake_funnel(now() - interval '300 days', now() + interval '1 day');
  RESET ROLE;
  -- What deleting an intake does to its steps: the link goes, the rows stay.
  UPDATE public.intake_milestones SET session_id = NULL WHERE session_id = sid;
  PERFORM pg_temp.become('agent_b');
  IF (SELECT COALESCE(sum(intakes), 0) FROM public.advisor_intake_funnel(now() - interval '300 days', now() + interval '1 day')) <> before_b THEN
    RAISE EXCEPTION 'FAIL: the funnel lost the steps of a deleted intake of its firm';
  END IF;
  IF (SELECT COALESCE(sum(started + answered + document_uploaded + census_provided + ready_to_certify + email_verified + certified + manuscript_downloaded), 0)
        FROM public.advisor_intake_sources(now() - interval '300 days', now() + interval '1 day', pg_temp.id('firm_b'))) <> src_b THEN
    RAISE EXCEPTION 'FAIL: the source report lost the steps of a deleted intake of its firm';
  END IF;
  PERFORM pg_temp.become('advisor');
  IF (SELECT COALESCE(sum(intakes), 0) FROM public.advisor_intake_funnel(now() - interval '300 days', now() + interval '1 day')) <> before_a THEN
    RAISE EXCEPTION 'FAIL: the steps of a deleted intake of the second firm reached the first firm''s funnel';
  END IF;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', false);
  RAISE NOTICE 'data_isolation: deleted-intake funnel cases passed';
END $$;

-- ---------- 4g. a step follows its intake's firm; deleting a firm that has steps works ----------
DO $$
DECLARE
  sid uuid;
  fb uuid := pg_temp.id('firm_b');
  tmp uuid := gen_random_uuid();
  old_step bigint;
  kept_step bigint;
BEGIN
  -- Steps of intakes deleted before the firm column existed have no firm and no link: the backfill gives them to the default
  -- firm (without it, the default firm's funnel and source report silently lose them).
  -- A window wholly in the past around this step: no fixture row (all made now) can fall in it, so the counts below can
  -- only come from this step.
  INSERT INTO public.intake_milestones (session_id, started_at, milestone) VALUES (NULL, now() - interval '200 days', 'started') RETURNING id INTO old_step;
  IF (SELECT firm_id FROM public.intake_milestones WHERE id = old_step) IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL: setup: an unlinked step got a firm on insert';
  END IF;
  IF (SELECT count(*) FROM public.intake_milestones WHERE started_at < now() - interval '199 days' AND firm_id IS NOT NULL) <> 0 THEN
    RAISE EXCEPTION 'FAIL: setup: another step falls in the past window';
  END IF;
  PERFORM public.backfill_intake_milestone_firms();
  IF (SELECT firm_id FROM public.intake_milestones WHERE id = old_step) IS DISTINCT FROM public.default_firm_id() THEN
    RAISE EXCEPTION 'FAIL: the backfill did not give an old unlinked step to the default firm';
  END IF;
  PERFORM pg_temp.become('advisor');
  IF (SELECT COALESCE(sum(intakes), 0) FROM public.advisor_intake_funnel(now() - interval '201 days', now() - interval '199 days')) <> 1 THEN
    RAISE EXCEPTION 'FAIL: the default firm''s funnel does not count a backfilled old step exactly once';
  END IF;
  IF (SELECT COALESCE(sum(started), 0) FROM public.advisor_intake_sources(now() - interval '201 days', now() - interval '199 days', public.default_firm_id())) <> 1 THEN
    RAISE EXCEPTION 'FAIL: the default firm''s source report does not count a backfilled old step exactly once';
  END IF;
  PERFORM pg_temp.become('agent_b');
  IF (SELECT COALESCE(sum(intakes), 0) FROM public.advisor_intake_funnel(now() - interval '201 days', now() - interval '199 days')) <> 0 THEN
    RAISE EXCEPTION 'FAIL: the second firm''s funnel counts the default firm''s backfilled step';
  END IF;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', false);
  DELETE FROM public.intake_milestones WHERE id = old_step;
  -- An intake moved to another firm (the service role does this) takes its steps with it.
  SELECT id INTO sid FROM public.chamber_sessions WHERE firm_id = public.default_firm_id() LIMIT 1;
  PERFORM public.note_intake_milestone(sid, 'answered');
  UPDATE public.chamber_sessions SET firm_id = fb WHERE id = sid;
  IF EXISTS (SELECT 1 FROM public.intake_milestones WHERE session_id = sid AND firm_id IS DISTINCT FROM fb) THEN
    RAISE EXCEPTION 'FAIL: the steps of a moved intake stayed in the old firm';
  END IF;
  UPDATE public.chamber_sessions SET firm_id = public.default_firm_id() WHERE id = sid;
  IF EXISTS (SELECT 1 FROM public.intake_milestones WHERE session_id = sid AND firm_id IS DISTINCT FROM public.default_firm_id()) THEN
    RAISE EXCEPTION 'FAIL: the steps of an intake moved back stayed in the other firm';
  END IF;
  -- A firm that has steps can be deleted: the steps keep their rows.
  INSERT INTO public.firms (id, name, address) VALUES (tmp, 'Temp Firm', 'temp-firm-4g');
  UPDATE public.chamber_sessions SET firm_id = tmp WHERE id = sid;
  IF NOT EXISTS (SELECT 1 FROM public.intake_milestones WHERE session_id = sid AND firm_id = tmp) THEN
    RAISE EXCEPTION 'FAIL: setup: the steps did not follow the intake to the new firm';
  END IF;
  -- Deleting an intake keeps its steps without the link (the intake goes first, then the firm).
  SELECT id INTO kept_step FROM public.intake_milestones WHERE session_id = sid AND milestone = 'answered';
  UPDATE public.intake_milestones SET session_id = NULL WHERE session_id = sid;
  UPDATE public.chamber_sessions SET firm_id = public.default_firm_id() WHERE id = sid;
  DELETE FROM public.firms WHERE id = tmp;
  IF NOT EXISTS (SELECT 1 FROM public.intake_milestones WHERE id = kept_step AND session_id IS NULL AND firm_id IS NULL) THEN
    RAISE EXCEPTION 'FAIL: deleting a firm lost its steps';
  END IF;
  RAISE NOTICE 'data_isolation: step firm cases passed';
END $$;

-- ---------- 4h. a failure report keeps only an intake of the reporter's own firm ----------
DO $$
DECLARE
  other uuid;
  r text;
BEGIN
  SELECT id INTO other FROM public.chamber_sessions WHERE firm_id = pg_temp.id('firm_b') LIMIT 1;
  FOREACH r IN ARRAY ARRAY['advisor', 'platform_admin', 'former_agent', 'suspended_agent', 'guest_a'] LOOP
    PERFORM pg_temp.become(r);
    IF NOT public.report_client_event('app_error', 'xfirm_' || r, NULL, '/x', other) THEN RAISE EXCEPTION 'setup: report dropped'; END IF;
  END LOOP;
  PERFORM pg_temp.become('agent_b');
  IF NOT public.report_client_event('app_error', 'xfirm_own', NULL, '/x', other) THEN RAISE EXCEPTION 'setup: report dropped'; END IF;
  RESET ROLE;
  IF EXISTS (SELECT 1 FROM public.ops_events WHERE code IN ('xfirm_advisor', 'xfirm_platform_admin', 'xfirm_former_agent', 'xfirm_suspended_agent', 'xfirm_guest_a') AND session_id IS NOT NULL) THEN
    RAISE EXCEPTION 'FAIL: a failure report was tied to another firm''s intake';
  END IF;
  IF (SELECT session_id FROM public.ops_events WHERE code = 'xfirm_own') IS DISTINCT FROM other THEN
    RAISE EXCEPTION 'FAIL: a member''s failure report lost its own firm''s intake';
  END IF;
  DELETE FROM public.ops_events WHERE code LIKE 'xfirm_%';
  PERFORM set_config('request.jwt.claims', '', false);
  RAISE NOTICE 'data_isolation: failure report cases passed';
END $$;

-- ---------- 4i. what has no submission behind it (CRM-P2.1c) ----------
-- Referral partners, the advisor alert's recipients, held mail and mailboxes: reached through no intake, so each carries its own firm
-- and every function over it asks the caller's membership of that firm.

-- 4i-1. Referral partners: a code is a firm's own, and a call that names no firm acts for the caller's only firm.
DO $$
DECLARE
  r text;
  who text;
  fa constant uuid := pg_temp.id('firm_a');
  fb constant uuid := pg_temp.id('firm_b');
BEGIN
  -- The two firms hold the same code under their own partner, each its own: neither was told the other had it.
  IF (SELECT count(*) FROM public.referral_partners WHERE code = 'acme-cfo') <> 2
     OR (SELECT name FROM public.referral_partners WHERE code = 'acme-cfo' AND firm_id = fa) <> 'Acme CFO Partners'
     OR (SELECT name FROM public.referral_partners WHERE code = 'acme-cfo' AND firm_id = fb) <> 'Beta CFO Partners' THEN
    RAISE EXCEPTION 'FAIL: the two firms do not each hold their own partner under the same code';
  END IF;

  -- A call that names no firm adds to the caller's own: never to the other firm.
  r := pg_temp.call_as('advisor', $q$SELECT firm_id::text FROM public.advisor_add_referral_partner('own-firm-test', 'Own', 'other')$q$);
  IF r <> 'ok:' || fa THEN RAISE EXCEPTION 'FAIL: the first firm''s advisor added a partner to %', r; END IF;
  r := pg_temp.call_as('agent_b', $q$SELECT firm_id::text FROM public.advisor_add_referral_partner('own-firm-test', 'Own', 'other')$q$);
  IF r <> 'ok:' || fb THEN RAISE EXCEPTION 'FAIL: the second firm''s agent added a partner to %', r; END IF;

  -- No firm, no partner: a platform admin who belongs to none (D-16), a former member, a prospect, a guest, signed out.
  FOREACH who IN ARRAY ARRAY['platform_admin', 'former_agent', 'suspended_agent', 'prospect_a', 'guest_a', 'signed_out', 'advisor_as_guest'] LOOP
    r := pg_temp.call_as(who, $q$SELECT firm_id::text FROM public.advisor_add_referral_partner('nobody-test', 'Nobody', 'other')$q$);
    IF r <> '42501' THEN RAISE EXCEPTION 'FAIL: % adding a partner with no firm named gave %, expected a refusal', who, r; END IF;
    r := pg_temp.call_as(who, $q$SELECT public.advisor_update_referral_partner('acme-cfo', 'Nobody', 'other', NULL, 1)::text$q$);
    IF r <> '42501' THEN RAISE EXCEPTION 'FAIL: % renaming a partner with no firm named gave %, expected a refusal', who, r; END IF;
  END LOOP;

  -- A change by code reaches the caller's own firm's partner only, though the other firm holds the same code.
  r := pg_temp.call_as('agent_b', $q$SELECT public.advisor_update_referral_partner('acme-cfo', 'Renamed by B', 'other', NULL, (SELECT version FROM public.referral_partners WHERE code = 'acme-cfo'))  -> 'record' ->> 'name'$q$);
  IF r <> 'ok:Renamed by B' THEN RAISE EXCEPTION 'FAIL: the second firm''s agent could not rename their own partner (%)', r; END IF;
  RESET ROLE;
  IF (SELECT name FROM public.referral_partners WHERE code = 'acme-cfo' AND firm_id = fa) <> 'Acme CFO Partners' THEN
    RAISE EXCEPTION 'FAIL: the second firm''s rename reached the first firm''s partner';
  END IF;

  -- A person who belongs to two firms must say which: the database does not guess.
  INSERT INTO public.firm_memberships (firm_id, user_id, role) VALUES (fa, pg_temp.id('agent_b'), 'agent');
  r := pg_temp.call_as('agent_b', $q$SELECT firm_id::text FROM public.advisor_add_referral_partner('two-firms-test', 'Two', 'other')$q$);
  IF r <> '22023' THEN RAISE EXCEPTION 'FAIL: a member of two firms adding a partner without naming one gave %, expected 22023', r; END IF;
  r := pg_temp.call_as('agent_b', format($q$SELECT firm_id::text FROM public.advisor_add_referral_partner('two-firms-test', 'Two', 'other', %L)$q$, fa));
  IF r <> 'ok:' || fa THEN RAISE EXCEPTION 'FAIL: a member of two firms naming the first gave %', r; END IF;
  RESET ROLE;
  DELETE FROM public.firm_memberships WHERE firm_id = fa AND user_id = pg_temp.id('agent_b');

  -- One partner per code per firm is the database's rule, not a function's (D-29): a second insert is refused in one session.
  BEGIN
    INSERT INTO public.referral_partners (firm_id, code, name, kind) VALUES (fa, 'acme-cfo', 'Twin', 'other');
    RAISE EXCEPTION 'FAIL: a firm holds two partners under one code';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;
  -- A partner belongs to a firm.
  BEGIN
    INSERT INTO public.referral_partners (code, name, kind) VALUES ('no-firm-test', 'Orphan', 'other');
    RAISE EXCEPTION 'FAIL: a partner with no firm was accepted';
  EXCEPTION WHEN not_null_violation THEN NULL;
  END;

  -- The funnel by source names each firm's own partner behind a shared code, never the other firm's.
  SET LOCAL session_replication_role = replica;
  UPDATE public.intake_milestones SET referral_code = 'acme-cfo' WHERE milestone = 'started' AND firm_id IN (fa, fb) AND session_id IS NOT NULL;
  RESET session_replication_role;
  r := pg_temp.call_as('advisor', format($q$SELECT string_agg(DISTINCT partner_name, ',') FROM public.advisor_intake_sources(now() - interval '300 days', now() + interval '1 day', %L) WHERE referral_code = 'acme-cfo'$q$, fa));
  IF r <> 'ok:Acme CFO Partners' THEN RAISE EXCEPTION 'FAIL: the first firm''s funnel named partner(s) %', r; END IF;
  r := pg_temp.call_as('agent_b', format($q$SELECT string_agg(DISTINCT partner_name, ',') FROM public.advisor_intake_sources(now() - interval '300 days', now() + interval '1 day', %L) WHERE referral_code = 'acme-cfo'$q$, fb));
  IF r <> 'ok:Beta CFO Partners' THEN RAISE EXCEPTION 'FAIL: the second firm''s funnel named partner(s) %', r; END IF;
  -- A code that only the second firm holds names nobody on the first firm's intake: a code is matched to a partner within the intake's own firm.
  SET LOCAL session_replication_role = replica;
  UPDATE public.intake_milestones SET referral_code = 'beta-cfo' WHERE milestone = 'started' AND firm_id = fa AND session_id IS NOT NULL;
  RESET session_replication_role;
  r := pg_temp.call_as('advisor', format($q$SELECT string_agg(DISTINCT COALESCE(partner_name, 'nobody'), ',') FROM public.advisor_intake_sources(now() - interval '300 days', now() + interval '1 day', %L) WHERE referral_code = 'beta-cfo'$q$, fa));
  IF r <> 'ok:nobody' THEN RAISE EXCEPTION 'FAIL: the second firm''s code on the first firm''s intake was attributed to %', r; END IF;
  SET LOCAL session_replication_role = replica;
  UPDATE public.intake_milestones SET referral_code = 'acme-cfo' WHERE milestone = 'started' AND firm_id = fa AND session_id IS NOT NULL;
  RESET session_replication_role;
  -- A member of both firms is served the firm they name, each row saying whose it is, never a merged row.
  RESET ROLE;
  INSERT INTO public.firm_memberships (firm_id, user_id, role) VALUES (fa, pg_temp.id('agent_b'), 'agent');
  r := pg_temp.call_as('agent_b', format($q$SELECT string_agg(DISTINCT firm_id::text || '=' || COALESCE(partner_name, 'nobody'), ',') FROM public.advisor_intake_sources(now() - interval '300 days', now() + interval '1 day', %L) WHERE referral_code = 'acme-cfo'$q$, fa));
  IF r <> format('ok:%s=Acme CFO Partners', fa) THEN RAISE EXCEPTION 'FAIL: naming the first firm, a member of both was given %', r; END IF;
  r := pg_temp.call_as('agent_b', format($q$SELECT string_agg(DISTINCT firm_id::text || '=' || COALESCE(partner_name, 'nobody'), ',') FROM public.advisor_intake_sources(now() - interval '300 days', now() + interval '1 day', %L) WHERE referral_code = 'acme-cfo'$q$, fb));
  IF r <> format('ok:%s=Beta CFO Partners', fb) THEN RAISE EXCEPTION 'FAIL: naming the second firm, a member of both was given %', r; END IF;
  -- The report's 200 rows are the named firm's own: another membership's volume cannot push its rows out.
  SET LOCAL session_replication_role = replica;
  INSERT INTO public.intake_milestones (session_id, started_at, milestone, firm_id, utm_source)
  SELECT NULL, now() - interval '2 days', 'started', fb, 'bulk-' || g FROM generate_series(1, 230) g;
  INSERT INTO public.intake_milestones (session_id, started_at, milestone, firm_id, utm_source)
  SELECT NULL, now() - interval '2 days', 'started', fa, 'quiet-' || g FROM generate_series(1, 2) g;
  RESET session_replication_role;
  r := pg_temp.call_as('agent_b', format($q$SELECT count(*) FILTER (WHERE utm_source LIKE 'quiet-%%')::text || '/' || count(*) FILTER (WHERE utm_source LIKE 'bulk-%%')::text FROM public.advisor_intake_sources(now() - interval '300 days', now() + interval '1 day', %L)$q$, fa));
  IF r <> 'ok:2/0' THEN RAISE EXCEPTION 'FAIL: the first firm''s report, asked for by a member of both, was %, expected its two quiet rows and none of the second firm''s', r; END IF;
  r := pg_temp.call_as('agent_b', format($q$SELECT count(*)::text FROM public.advisor_intake_sources(now() - interval '300 days', now() + interval '1 day', %L)$q$, fb));
  IF r <> 'ok:200' THEN RAISE EXCEPTION 'FAIL: the second firm''s report holds % rows, expected the limit of 200', r; END IF;
  RESET ROLE;
  -- Someone who is not a current member of the firm named is refused, whatever their other firms.
  r := pg_temp.call_as('advisor', format($q$SELECT count(*)::text FROM public.advisor_intake_sources(now() - interval '300 days', now() + interval '1 day', %L)$q$, fb));
  IF r <> '42501' THEN RAISE EXCEPTION 'FAIL: the first firm''s advisor read the second firm''s funnel by source (%)', r; END IF;
  DELETE FROM public.firm_memberships WHERE firm_id = fa AND user_id = pg_temp.id('agent_b');
  SET LOCAL session_replication_role = replica;
  DELETE FROM public.intake_milestones WHERE utm_source LIKE 'bulk-%' OR utm_source LIKE 'quiet-%';
  RESET session_replication_role;
  SET LOCAL session_replication_role = replica;
  UPDATE public.intake_milestones SET referral_code = NULL WHERE referral_code IN ('acme-cfo', 'beta-cfo');
  RESET session_replication_role;
  PERFORM set_config('request.jwt.claims', '', false);
  RAISE NOTICE 'data_isolation: referral partner cases passed';
END $$;

-- 4i-2. Held mail: a message that matched no quote request is its address's firm's, and the actor's own role and membership decide
-- who moves, assigns or discards it. The held-mail function calls these as the service role with the person's id (the actor).
-- What a statement leaves behind, read by `after`, then rolled back.
CREATE FUNCTION pg_temp.after(stmt text, q text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v text; s text; m text;
BEGIN
  BEGIN
    EXECUTE stmt;
    EXECUTE q INTO v;
    RAISE EXCEPTION USING ERRCODE = 'ZZ999', MESSAGE = COALESCE(v, '<null>');
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS s = RETURNED_SQLSTATE, m = MESSAGE_TEXT;
    IF s = 'ZZ999' THEN RETURN m; END IF;
    RETURN s;
  END;
END $$;

DO $$
DECLARE
  fa constant uuid := pg_temp.id('firm_a');
  fb constant uuid := pg_temp.id('firm_b');
  ha constant bigint := (SELECT id FROM public.quote_request_messages WHERE provider_message_id = 'matrix_held_a');
  hb constant bigint := (SELECT id FROM public.quote_request_messages WHERE provider_message_id = 'matrix_held_b');
  hu constant bigint := (SELECT id FROM public.quote_request_messages WHERE provider_message_id = 'matrix_held');
  ma constant bigint := (SELECT id FROM public.quote_request_messages WHERE provider_message_id = 'matrix_1');
  qa constant bigint := (SELECT quote_request_id FROM public.quote_request_messages WHERE provider_message_id = 'matrix_1');
  qb constant bigint := (SELECT quote_request_id FROM public.quote_request_messages WHERE provider_message_id = 'matrix_b1');
  adv_a constant uuid := pg_temp.id('advisor');
  adv_b constant uuid := pg_temp.id('agent_b');
  plat constant uuid := pg_temp.id('platform_admin');
  gone constant uuid := pg_temp.id('former_agent');
  admin_a constant uuid := pg_temp.id('admin');
  file_a constant text := (SELECT file_id FROM public.chamber_sessions WHERE id = pg_temp.id('pa_cert'));
  r text;
  cols text;
  want integer;
BEGIN
  -- The firm of a message is never the writer's: on a quote request it is that request's firm, held it is the firm its address
  -- belonged to, and an address no firm ever had gives the message no firm.
  IF (SELECT firm_id FROM public.quote_request_messages WHERE id = ha) IS DISTINCT FROM fa
     OR (SELECT firm_id FROM public.quote_request_messages WHERE id = hb) IS DISTINCT FROM fb
     OR (SELECT firm_id FROM public.quote_request_messages WHERE id = hu) IS NOT NULL
     OR (SELECT firm_id FROM public.quote_request_messages WHERE id = ma) IS DISTINCT FROM fa THEN
    RAISE EXCEPTION 'FAIL: a message does not take its firm from its quote request or from the address it was sent to';
  END IF;
  r := pg_temp.after(format('INSERT INTO public.quote_request_messages (provider_message_id, quote_request_id, session_id, direction, from_address, firm_id)
    SELECT ''forged'', q.id, q.session_id, ''received'', ''x@example.test'', %L FROM public.quote_requests q WHERE q.id = %s', fb, qa),
    $q$SELECT firm_id::text FROM public.quote_request_messages WHERE provider_message_id = 'forged'$q$);
  IF r <> fa::text THEN RAISE EXCEPTION 'FAIL: a message on the first firm''s quote request was given firm %', r; END IF;
  r := pg_temp.after(format('INSERT INTO public.quote_request_messages (provider_message_id, held_reason, direction, from_address)
    VALUES (''revoked-unknown'', ''revoked_address'', ''received'', ''x@example.test'')'),
    $q$SELECT COALESCE(firm_id::text, 'none') FROM public.quote_request_messages WHERE provider_message_id = 'revoked-unknown'$q$);
  IF r <> 'none' THEN RAISE EXCEPTION 'FAIL: held mail with no address got firm %', r; END IF;
  -- Held mail keeps the firm it was held for: nobody moves it to another.
  r := pg_temp.after(format('UPDATE public.quote_request_messages SET firm_id = %L WHERE id = %s', fb, ha),
    format('SELECT firm_id::text FROM public.quote_request_messages WHERE id = %s', ha));
  IF r <> fa::text THEN RAISE EXCEPTION 'FAIL: held mail of the first firm was moved to firm %', r; END IF;
  -- A message on a quote request must have its firm: a message with none is refused.
  BEGIN
    SET LOCAL session_replication_role = replica;
    INSERT INTO public.quote_request_messages (provider_message_id, quote_request_id, session_id, direction, from_address)
    SELECT 'no-firm', q.id, q.session_id, 'received', 'x@example.test' FROM public.quote_requests q WHERE q.id = qa;
    RESET session_replication_role;
    RAISE EXCEPTION 'FAIL: a message on a quote request was accepted with no firm';
  EXCEPTION WHEN check_violation THEN RESET session_replication_role;
  END;

  PERFORM pg_temp.become('service');
  -- Moving a message off a thread: a current member of its firm; not the other firm's agent, not a platform admin who belongs to
  -- no firm, not a former member.
  FOR r IN SELECT x FROM unnest(ARRAY['plan_mail_move(%s, NULL, %L)', 'apply_mail_move(%s, NULL, %L, NULL)']) x LOOP
    IF pg_temp.attempt(format('SELECT public.' || r, ma, adv_a)) <> 'rows:1' THEN RAISE EXCEPTION 'FAIL: the firm''s own advisor can''t move its mail off (%)', r; END IF;
    IF pg_temp.attempt(format('SELECT public.' || r, ma, admin_a)) <> 'rows:1' THEN RAISE EXCEPTION 'FAIL: the firm''s own admin can''t move its mail off (%)', r; END IF;
    IF pg_temp.attempt(format('SELECT public.' || r, ma, adv_b)) <> '42501' THEN RAISE EXCEPTION 'FAIL: another firm''s agent moved mail off a thread (%): %', r, pg_temp.attempt(format('SELECT public.' || r, ma, adv_b)); END IF;
    IF pg_temp.attempt(format('SELECT public.' || r, ma, plat)) <> '42501' THEN RAISE EXCEPTION 'FAIL: a platform admin who is no firm''s member moved mail off a thread (%)', r; END IF;
    IF pg_temp.attempt(format('SELECT public.' || r, ma, gone)) <> '42501' THEN RAISE EXCEPTION 'FAIL: a former member moved mail off a thread (%)', r; END IF;
  END LOOP;
  -- The message that was moved off stays its firm's.
  r := pg_temp.after(format('SELECT public.apply_mail_move(%s, NULL, %L, NULL)', ma, adv_a),
    format('SELECT COALESCE(firm_id::text, ''none'') || '':'' || COALESCE(quote_request_id::text, ''held'') FROM public.quote_request_messages WHERE id = %s', ma));
  IF r <> fa || ':held' THEN RAISE EXCEPTION 'FAIL: mail moved off a thread is %, expected held for the first firm', r; END IF;

  -- Assigning is a platform admin's, and held mail of a firm goes only to that firm's own quote request; mail of no firm to any.
  FOR r IN SELECT x FROM unnest(ARRAY['plan_mail_move(%s, %s, %L)', 'apply_mail_move(%s, %s, %L, NULL)']) x LOOP
    IF pg_temp.attempt(format('SELECT public.' || r, hu, qa, plat)) <> 'rows:1' OR pg_temp.attempt(format('SELECT public.' || r, hu, qb, plat)) <> 'rows:1' THEN
      RAISE EXCEPTION 'FAIL: a platform admin can''t assign held mail that belongs to no firm (%)', r;
    END IF;
    IF pg_temp.attempt(format('SELECT public.' || r, ha, qa, plat)) <> 'rows:1' THEN RAISE EXCEPTION 'FAIL: a platform admin can''t assign a firm''s held mail to that firm''s quote request (%)', r; END IF;
    IF pg_temp.attempt(format('SELECT public.' || r, ha, qb, plat)) <> 'PT404' THEN
      RAISE EXCEPTION 'FAIL: the first firm''s held mail was assigned to the second firm''s quote request (%): %', r, pg_temp.attempt(format('SELECT public.' || r, ha, qb, plat));
    END IF;
    IF pg_temp.attempt(format('SELECT public.' || r, hb, qa, plat)) <> 'PT404' THEN RAISE EXCEPTION 'FAIL: the second firm''s held mail was assigned to the first firm''s quote request (%)', r; END IF;
    IF pg_temp.attempt(format('SELECT public.' || r, ha, qa, adv_a)) <> '42501' OR pg_temp.attempt(format('SELECT public.' || r, ha, qa, gone)) <> '42501' THEN
      RAISE EXCEPTION 'FAIL: someone who is not a platform admin assigned held mail (%)', r;
    END IF;
  END LOOP;
  -- A quote request that closed after the admin loaded the list is no longer assignable: it is answered as one that isn't there.
  RESET ROLE;
  UPDATE public.quote_requests SET status = 'closed' WHERE id = qa;
  PERFORM pg_temp.become('service');
  FOR r IN SELECT x FROM unnest(ARRAY['plan_mail_move(%s, %s, %L)', 'apply_mail_move(%s, %s, %L, NULL)']) x LOOP
    IF pg_temp.attempt(format('SELECT public.' || r, ha, qa, plat)) <> 'PT404' OR pg_temp.attempt(format('SELECT public.' || r, hu, qa, plat)) <> 'PT404' THEN
      RAISE EXCEPTION 'FAIL: held mail was assigned to a quote request that has closed (%)', r;
    END IF;
  END LOOP;
  RESET ROLE;
  UPDATE public.quote_requests SET status = 'sent' WHERE id = qa;
  PERFORM pg_temp.become('service');
  r := pg_temp.after(format('SELECT public.apply_mail_move(%s, %s, %L, NULL)', hu, qb, plat),
    format('SELECT firm_id::text FROM public.quote_request_messages WHERE id = %s', hu));
  IF r <> fb::text THEN RAISE EXCEPTION 'FAIL: mail assigned to the second firm''s quote request is firm %', r; END IF;
  -- Discarding is a platform admin's.
  FOR r IN SELECT x FROM unnest(ARRAY['plan_held_mail_discard(%s, %L)', 'finish_held_mail_discard(%s, %L)']) x LOOP
    IF pg_temp.attempt(format('SELECT public.' || r, ha, plat)) <> 'rows:1' THEN RAISE EXCEPTION 'FAIL: a platform admin can''t discard held mail (%)', r; END IF;
    IF pg_temp.attempt(format('SELECT public.' || r, ha, adv_b)) <> '42501' OR pg_temp.attempt(format('SELECT public.' || r, ha, adv_a)) <> '42501' THEN
      RAISE EXCEPTION 'FAIL: an advisor discarded held mail (%)', r;
    END IF;
  END LOOP;

  -- A held message's stored file is its firm's members' to read, and nobody else's.
  RESET ROLE;
  INSERT INTO public.quote_request_message_attachments (message_id, provider_attachment_id, file_name, size_bytes, status, scan_verdict, storage_bucket, storage_path)
  VALUES (ha, 'held-att', 'held.pdf', 1, 'stored', 'clean', 'peo-mail', 'held/' || ha || '/held.pdf');
  INSERT INTO storage.objects (bucket_id, name) VALUES ('peo-mail', 'held/' || ha || '/held.pdf');
  FOREACH r IN ARRAY ARRAY['advisor', 'admin', 'agent_2', 'lead_1', 'agent_b', 'owner_b', 'platform_admin', 'former_agent', 'suspended_agent', 'prospect_a', 'guest_a', 'signed_out'] LOOP
    PERFORM pg_temp.become(r);
    want := CASE WHEN r IN ('advisor', 'admin', 'agent_2', 'lead_1') THEN 1 ELSE 0 END;
    IF pg_temp.visible(format('storage.objects WHERE bucket_id = ''peo-mail'' AND name = %L', 'held/' || ha || '/held.pdf')) <> want
       OR pg_temp.visible(format('public.quote_request_message_attachments WHERE message_id = %s', ha)) <> want THEN
      RAISE EXCEPTION 'FAIL: % reads, or can''t read, the file of mail held for the first firm', r;
    END IF;
  END LOOP;
  RESET ROLE;
  DELETE FROM storage.objects WHERE name = 'held/' || ha || '/held.pdf';
  DELETE FROM public.quote_request_message_attachments WHERE provider_attachment_id = 'held-att';

  -- What a platform admin who is no firm's member sees of held mail: which message, why, since when, and a File ID and a PEO. Nothing
  -- of the sender, subject, text or files.
  PERFORM pg_temp.become('platform_admin');
  IF (SELECT count(*) FROM public.admin_held_mail()) <> 3 THEN RAISE EXCEPTION 'FAIL: a platform admin does not see the holding list''s 3 messages'; END IF;
  SELECT string_agg(a, ',' ORDER BY a) INTO cols FROM (SELECT unnest(p.proargnames[(p.pronargs + 1):]) a FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace AND p.proname = 'admin_held_mail') x;
  IF cols <> 'file_id,held_at,held_reason,message_id,peo_name' THEN RAISE EXCEPTION 'FAIL: the holding list for a platform admin shows %', cols; END IF;
  IF (SELECT count(*) FROM public.admin_held_mail() h
      WHERE h.message_id = ha AND h.file_id = file_a AND h.peo_name = 'TriNet') <> 1
     OR (SELECT count(*) FROM public.admin_held_mail() h WHERE h.message_id = hu AND h.file_id IS NULL AND h.peo_name IS NULL) <> 1 THEN
    RAISE EXCEPTION 'FAIL: the holding list does not name the File ID and PEO an address belonged to';
  END IF;
  SELECT string_agg(a, ',' ORDER BY a) INTO cols FROM (SELECT unnest(p.proargnames[(p.pronargs + 1):]) a FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace AND p.proname = 'admin_assignable_quote_requests') x;
  IF cols <> 'file_id,peo_name,quote_request_id' THEN RAISE EXCEPTION 'FAIL: the quote requests a platform admin may assign to show %', cols; END IF;
  IF (SELECT count(*) FROM public.admin_assignable_quote_requests()) <> 2 THEN RAISE EXCEPTION 'FAIL: a platform admin does not get both firms'' quote requests by File ID and PEO'; END IF;
  FOREACH r IN ARRAY ARRAY['advisor', 'agent_b', 'former_agent', 'suspended_agent', 'prospect_a', 'guest_a', 'signed_out'] LOOP
    IF pg_temp.call_as(r, 'SELECT count(*)::text FROM public.admin_held_mail()') <> '42501'
       OR pg_temp.call_as(r, 'SELECT count(*)::text FROM public.admin_assignable_quote_requests()') <> '42501' THEN
      RAISE EXCEPTION 'FAIL: % reads the platform admin''s holding list', r;
    END IF;
  END LOOP;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', false);
  RAISE NOTICE 'data_isolation: held mail cases passed';
END $$;

-- 4i-2b. A request that closes while held mail is being assigned to it (D-32). The assignment checks that the request is open, and a
-- check alone is not enough: a close that commits between the check and the assignment would leave the mail on a closed request. So
-- the request is read FOR UPDATE and the two serialise. Two real connections (dblink) race: the first closes the request and holds
-- its transaction open until the second, assigning to it, is seen waiting on it; once the first commits the second must find the
-- request closed and refuse as for one that isn't there. (Without the lock the second never waits: it has already passed the check.)
CREATE SCHEMA race;
CREATE EXTENSION dblink SCHEMA race;
DO $$
DECLARE
  hu constant bigint := (SELECT id FROM public.quote_request_messages WHERE provider_message_id = 'matrix_held');
  qa constant bigint := (SELECT quote_request_id FROM public.quote_request_messages WHERE provider_message_id = 'matrix_1');
  plat constant uuid := pg_temp.id('platform_admin');
  dsn text := format('dbname=%s user=%s port=%s host=%s', current_database(), session_user, current_setting('port'),
    split_part(current_setting('unix_socket_directories'), ',', 1));
  second_pid integer;
  tries integer := 0;
  s text;
  was text;
BEGIN
  IF hu IS NULL OR qa IS NULL THEN RAISE EXCEPTION 'FAIL: setup: the held message or the quote request is missing'; END IF;
  IF (SELECT quote_request_id FROM public.quote_request_messages WHERE id = hu) IS NOT NULL THEN RAISE EXCEPTION 'FAIL: setup: the message is not held'; END IF;
  SELECT status INTO was FROM public.quote_requests WHERE id = qa;
  PERFORM race.dblink_connect('race_first', dsn);
  PERFORM race.dblink_connect('race_second', dsn);
  PERFORM race.dblink_exec('race_second', 'SET lock_timeout = ''20s''');
  SELECT pid INTO second_pid FROM race.dblink('race_second', 'SELECT pg_backend_pid()') AS t(pid integer);
  PERFORM race.dblink_exec('race_first', 'BEGIN');
  PERFORM race.dblink_exec('race_first', format('UPDATE public.quote_requests SET status = ''closed'' WHERE id = %s', qa));
  PERFORM race.dblink_exec('race_second', 'BEGIN');
  PERFORM race.dblink_exec('race_second', 'SET LOCAL ROLE service_role');
  PERFORM * FROM race.dblink('race_second', $q$SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true)$q$) AS t(c text);
  PERFORM race.dblink_send_query('race_second', format('SELECT public.apply_mail_move(%s, %s, %L, NULL)::text', hu, qa, plat));
  WHILE cardinality(pg_blocking_pids(second_pid)) = 0 LOOP
    tries := tries + 1;
    IF race.dblink_is_busy('race_second') = 0 THEN
      PERFORM race.dblink_exec('race_first', 'ROLLBACK');
      RAISE EXCEPTION 'FAIL: the assignment did not wait for the close in progress, so a request closing at that moment still receives the mail';
    END IF;
    IF tries > 400 THEN RAISE EXCEPTION 'FAIL: the assignment neither waited nor finished'; END IF;
    PERFORM pg_sleep(0.05);
  END LOOP;
  PERFORM race.dblink_exec('race_first', 'COMMIT');
  BEGIN
    PERFORM * FROM race.dblink_get_result('race_second') AS t(r text);
    RAISE EXCEPTION 'FAIL: held mail was assigned to a request that closed while it waited';
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS s = RETURNED_SQLSTATE;
    IF s <> 'PT404' THEN RAISE EXCEPTION 'FAIL: the assignment to the closed request gave %, expected PT404', s; END IF;
  END;
  BEGIN
    PERFORM race.dblink_exec('race_second', 'ROLLBACK');
  EXCEPTION WHEN OTHERS THEN NULL;
  END;
  PERFORM race.dblink_disconnect('race_first');
  PERFORM race.dblink_disconnect('race_second');
  IF (SELECT quote_request_id FROM public.quote_request_messages WHERE id = hu) IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL: the held message is on the request that closed';
  END IF;
  UPDATE public.quote_requests SET status = was WHERE id = qa;
  RAISE NOTICE 'data_isolation: two-session close and assign race passed';
END $$;

-- 4i-3. The advisor alert's recipients: the people told about a new submission or new PEO mail are the current members of the firm
-- the intake belongs to (the dispatch-outbox function asks for them as the service role): never another firm's people, a platform
-- admin who belongs to no firm, or a former member, and a member who leaves stops receiving at once.
-- Who an intake's alert goes to after a change made as the superuser, rolled back.
CREATE FUNCTION pg_temp.recipients_after(stmt text, sid uuid) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v text; m text; st text;
BEGIN
  RESET ROLE;
  BEGIN
    EXECUTE stmt;
    PERFORM pg_temp.become('service');
    v := array_to_string(public.outbox_alert_recipients(sid), ',');
    RAISE EXCEPTION USING ERRCODE = 'ZZ999', MESSAGE = v;
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS st = RETURNED_SQLSTATE, m = MESSAGE_TEXT;
    RESET ROLE;
    IF st = 'ZZ999' THEN RETURN m; END IF;
    RETURN st || ' ' || m;
  END;
END $$;

DO $$
DECLARE
  sid_a constant uuid := pg_temp.id('pa_cert');
  sid_b constant uuid := pg_temp.id('pb_cert');
  a text[];
  b text[];
  r text;
BEGIN
  PERFORM pg_temp.become('service');
  a := public.outbox_alert_recipients(sid_a);
  b := public.outbox_alert_recipients(sid_b);
  IF a IS DISTINCT FROM ARRAY['admin@example.test', 'advisor@example.test', 'agent_2@example.test', 'lead_1@example.test'] THEN
    RAISE EXCEPTION 'FAIL: the first firm''s alert goes to %, expected its four current members', a;
  END IF;
  IF b IS DISTINCT FROM ARRAY['agent_b@example.test', 'owner_b@example.test'] THEN
    RAISE EXCEPTION 'FAIL: the second firm''s alert goes to %, expected its two current members', b;
  END IF;
  -- An intake nobody has gets nobody; so does one that doesn't exist.
  IF public.outbox_alert_recipients(gen_random_uuid()) <> ARRAY[]::text[] THEN RAISE EXCEPTION 'FAIL: an alert for no intake has recipients'; END IF;
  -- A member who has left stops receiving at once; one who has not yet begun does not receive either.
  r := pg_temp.recipients_after(format('UPDATE public.firm_memberships SET valid_until = now() WHERE user_id = %L AND firm_id = %L AND valid_until IS NULL', pg_temp.id('agent_2'), pg_temp.id('firm_a')), sid_a);
  IF r LIKE '%agent_2@%' OR r NOT LIKE '%advisor@%' THEN RAISE EXCEPTION 'FAIL: a member who left still gets the alert, or the others lost it: %', r; END IF;
  r := pg_temp.recipients_after(format('INSERT INTO public.firm_memberships (firm_id, user_id, role, valid_from) VALUES (%L, %L, ''agent'', now() + interval ''1 day'')', pg_temp.id('firm_a'), pg_temp.id('platform_admin')), sid_a);
  IF r LIKE '%platform_admin@%' THEN RAISE EXCEPTION 'FAIL: someone whose membership has not begun gets the alert'; END IF;
  -- Nobody but the service role asks.
  PERFORM pg_temp.become('advisor');
  r := pg_temp.attempt(format('SELECT public.outbox_alert_recipients(%L)', sid_a));
  IF r <> '42501' THEN RAISE EXCEPTION 'FAIL: an advisor reads the alert''s recipients (%)', r; END IF;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', false);
  RAISE NOTICE 'data_isolation: alert recipient cases passed';
END $$;

-- 4i-4. A broker's mailbox is the person's own, one per person (its primary key), and it works only while they are a current member
-- of a firm: a platform admin who belongs to none (D-16), a former member, and a person with only a role can neither connect one nor
-- have the sending function read one, and are told theirs is not connected.
DO $$
DECLARE
  who text;
  r text;
  call text := 'SELECT public.mailbox_store(%L, ''google'', ''x@example.test'', ''https://www.googleapis.com/auth/gmail.send'', ''ciphertext'', ''iv'')';
BEGIN
  PERFORM pg_temp.become('service');
  IF pg_temp.attempt(format(call, pg_temp.id('advisor'))) <> 'rows:1' OR pg_temp.attempt(format(call, pg_temp.id('agent_b'))) <> 'rows:1' THEN
    RAISE EXCEPTION 'FAIL: a current member of a firm can''t connect a mailbox';
  END IF;
  FOREACH who IN ARRAY ARRAY['platform_admin', 'former_agent', 'suspended_agent', 'prospect_a'] LOOP
    r := pg_temp.attempt(format(call, pg_temp.id(who)));
    IF r <> '42501' THEN RAISE EXCEPTION 'FAIL: % connected a mailbox without being a member of a firm (%)', who, r; END IF;
  END LOOP;

  -- Mailboxes that exist: one for a member of each firm, and one each for people who are no member (their membership ended, or they never had one).
  RESET ROLE;
  INSERT INTO public.broker_mailboxes (user_id, provider, address, scope, token_ciphertext, token_iv)
  SELECT pg_temp.id(w), 'google', w || '@mailbox.test', 'gmail.send', 'ciphertext-' || w, 'iv'
  FROM unnest(ARRAY['advisor', 'agent_b', 'platform_admin', 'former_agent', 'suspended_agent']) w
  ON CONFLICT (user_id) DO NOTHING;
  PERFORM pg_temp.become('service');
  FOREACH who IN ARRAY ARRAY['advisor', 'agent_b'] LOOP
    IF public.mailbox_secret(pg_temp.id(who)) IS NULL THEN RAISE EXCEPTION 'FAIL: the sending function can''t read the mailbox of %, a member', who; END IF;
  END LOOP;
  FOREACH who IN ARRAY ARRAY['platform_admin', 'former_agent', 'suspended_agent'] LOOP
    IF public.mailbox_secret(pg_temp.id(who)) IS NOT NULL THEN RAISE EXCEPTION 'FAIL: the sending function reads the mailbox of %, who belongs to no firm', who; END IF;
  END LOOP;
  -- Ending a membership closes the mailbox at once, and a person's mailbox is theirs: nobody's but their own is asked for.
  RESET ROLE;
  r := pg_temp.after(format('UPDATE public.firm_memberships SET valid_until = now() WHERE user_id = %L AND firm_id = %L AND valid_until IS NULL', pg_temp.id('agent_b'), pg_temp.id('firm_b')),
    format('SELECT COALESCE(public.mailbox_secret(%L)::text, ''none'')', pg_temp.id('agent_b')));
  IF r <> 'none' THEN RAISE EXCEPTION 'FAIL: the sending function reads a mailbox after its owner''s membership ended (%)', r; END IF;

  -- What the broker is told about their own: connected only while they are a member.
  FOREACH who IN ARRAY ARRAY['advisor', 'agent_b'] LOOP
    PERFORM pg_temp.become(who);
    IF NOT COALESCE((public.my_mailbox() ->> 'connected')::boolean, false) THEN RAISE EXCEPTION 'FAIL: % is not told their mailbox is connected', who; END IF;
  END LOOP;
  FOREACH who IN ARRAY ARRAY['platform_admin', 'former_agent', 'suspended_agent'] LOOP
    PERFORM pg_temp.become(who);
    IF (public.my_mailbox() ->> 'connected')::boolean IS DISTINCT FROM false THEN RAISE EXCEPTION 'FAIL: % who belongs to no firm is told their mailbox is connected', who; END IF;
  END LOOP;
  RESET ROLE;
  DELETE FROM public.broker_mailboxes WHERE address LIKE '%@mailbox.test';
  PERFORM set_config('request.jwt.claims', '', false);
  RAISE NOTICE 'data_isolation: mailbox cases passed';
END $$;

-- ---------- 5a. every table and bucket says what it holds, and every firm's data is probed with two firms (D-28) ----------
-- The check that a table "has a firm rule" is by behaviour, never by reading a policy's text: a policy can mention a firm
-- helper without tying it to the row being read, and a text check passes on a table that is open across firms.
-- Every public table and every storage bucket is registered here with what its rows are:
--   firm       a firm's data. It carries make_row, how to make one row that belongs to a firm: a statement that inserts the row
--              (or selects an existing one) and returns its ctid::text. {firm} is the firm's id, {intake} a new intake of that
--              firm owned by a new person {u}, {qr} a new quote request on it, {msg} a new message on that, {tag} a unique word.
--              The probe (5b) makes one row for each of the two firms and proves the other firm's members, a non-member, a
--              former member and a platform admin read, count, change and delete none of it.
--   platform   nothing of any firm's: the same for every firm, kept by platform admins; no firm_id, session_id or
--              quote_request_id column unless names_intakes says a failure report may name the intake
--   own        a person's own rows only (the matrix shows each caller reads just theirs)
--   closed     no policy at all: the API roles read and write nothing, only functions and the service role do
-- A kind of row of one table may be registered beside the table (held mail, in the messages' table: `public.t WHERE ...`).
-- A table or bucket that isn't registered fails the build, as does a firm one with no make_row, one whose probe did not run,
-- and one the probe finds open across firms.
CREATE TEMP TABLE registry (src text PRIMARY KEY, scope text NOT NULL CHECK (scope IN ('firm', 'platform', 'own', 'closed')), why text NOT NULL,
  names_intakes boolean NOT NULL DEFAULT false,
  make_row text,
  -- false when a member of the firm legitimately reads only some rows of it (a membership: their own)
  member_reads boolean NOT NULL DEFAULT true,
  -- true when only Edgar Allan Advisory can have such a row until a later story gives the table a firm
  firm_a_only boolean NOT NULL DEFAULT false,
  -- an INSERT a caller who is not a member of the firm tries into that firm's records ({intake}, {qr}, {msg}, {firm}, {u} are the
  -- firm's); it must be refused. Defaults to make_row when that is an INSERT, without its RETURNING (which row security would
  -- check against the caller's read rule and so refuse an insert whose write rule is open).
  foreign_insert text,
  -- a SET clause that moves a row to the other firm ({intake}, {qr}, {msg}, {firm}, {u} are the other firm's); a member of the
  -- row's firm must be refused. It names no column of the table on its right side, so it is a write that reads nothing.
  move_to text);
CREATE TEMP TABLE probe_ran (src text PRIMARY KEY, ran boolean NOT NULL, detail text);

INSERT INTO registry (src, scope, why, make_row) VALUES
  ('public.advisor_field_reviews', 'firm', 'by intake',
   $m$INSERT INTO public.advisor_field_reviews (session_id, field, review_state, updated_by) VALUES ({intake}, 'company_name', 'verified', {u}) RETURNING ctid::text$m$),
  ('public.advisor_notes', 'firm', 'by intake',
   $m$INSERT INTO public.advisor_notes (session_id, author_id, body) VALUES ({intake}, {u}, 'probe {tag}') RETURNING ctid::text$m$),
  ('public.advisor_review_events', 'firm', 'by intake',
   $m$INSERT INTO public.advisor_review_events (session_id, field, correction_changed, had_correction, has_correction, actor_id) VALUES ({intake}, 'company_name', false, false, false, {u}) RETURNING ctid::text$m$),
  ('public.ai_extraction_events', 'firm', 'by intake; a call with no intake is a platform admin''s',
   $m$INSERT INTO public.ai_extraction_events (request_id, function_name, session_id, outcome, http_status) VALUES (gen_random_uuid(), 'chamber-extract', {intake}, 'ok', 200) RETURNING ctid::text$m$),
  ('public.chamber_certifications', 'firm', 'by intake',
   $m$SELECT pg_temp.make_certification({intake}, {u}, '{tag}')$m$),
  ('public.chamber_sessions', 'firm', 'its own firm_id',
   $m$SELECT ctid::text FROM public.chamber_sessions WHERE id = {intake}$m$),
  ('public.document_events', 'firm', 'by intake',
   $m$INSERT INTO public.document_events (session_id, document_id, kind, file_name) VALUES ({intake}, gen_random_uuid(), 'added', 'probe.csv') RETURNING ctid::text$m$),
  ('public.documents', 'firm', 'by intake',
   $m$INSERT INTO public.documents (user_id, session_id, file_name, file_size, storage_path) VALUES ({u}, {intake}, 'probe.csv', '1 KB', {u} || '/' || {intake} || '/probe.csv') RETURNING ctid::text$m$),
  ('public.firm_teams', 'firm', 'its own firm_id',
   $m$INSERT INTO public.firm_teams (firm_id, name) VALUES ({firm}, 'Probe {tag}') RETURNING ctid::text$m$),
  ('public.information_requests', 'firm', 'by intake',
   $m$INSERT INTO public.information_requests (session_id, message) VALUES ({intake}, 'probe {tag}') RETURNING ctid::text$m$),
  ('public.intake_consents', 'firm', 'by the owner of an intake of the firm; a person reads their own',
   $m$SELECT ctid::text FROM public.intake_consents WHERE user_id = {u}$m$),
  ('public.intake_deletions', 'firm', 'its own firm_id, kept after the intake is gone',
   $m$INSERT INTO public.intake_deletions (session_id, user_id, trigger, reason, firm_id) VALUES ({intake}, {u}, 'request', 'probe', {firm}) RETURNING ctid::text$m$),
  ('public.intake_lifecycle_events', 'firm', 'by intake',
   $m$INSERT INTO public.intake_lifecycle_events (session_id, user_id, from_status, to_status) VALUES ({intake}, {u}, 'in_progress', 'archived') RETURNING ctid::text$m$),
  ('public.manuscript_versions', 'firm', 'by intake',
   $m$INSERT INTO public.manuscript_versions (session_id, version, file_id, storage_path, pdf_sha256, certified_data_hash, certified_signed_at, generated_by)
      VALUES ({intake}, 99, 'EAA-PROBE', {intake} || '/v99-probe.pdf', repeat('a', 64), 'h', now(), {u}) RETURNING ctid::text$m$),
  -- M-1.1 (20261122100000): which PEOs the employer authorized, appended and never changed, written only through set_peo_authorization.
  ('public.peo_authorizations', 'firm', 'by intake; the employer reads their own',
   $m$INSERT INTO public.peo_authorizations (session_id, peo_id, peo_name, authorized, wording_version, wording_text, signed_by) SELECT {intake}, p.id, p.name, true, 'v', 'probe {tag}', {u} FROM public.peos p ORDER BY p.id LIMIT 1 RETURNING ctid::text$m$),
  ('public.profiles', 'firm', 'by the owner of an intake of the firm, or a colleague; a person reads their own',
   $m$SELECT ctid::text FROM public.profiles WHERE user_id = {u}$m$),
  ('public.quote_request_addresses', 'firm', 'by quote request',
   $m$INSERT INTO public.quote_request_addresses (quote_request_id, session_id, local_part) VALUES ({qr}, {intake}, 'probe-{tag}') RETURNING ctid::text$m$),
  ('public.quote_request_events', 'firm', 'by quote request',
   $m$INSERT INTO public.quote_request_events (quote_request_id, session_id, field) VALUES ({qr}, {intake}, 'note') RETURNING ctid::text$m$),
  ('public.quote_request_message_attachments', 'firm', 'by message',
   $m$INSERT INTO public.quote_request_message_attachments (message_id, provider_attachment_id, file_name, size_bytes, status) VALUES ({msg}, 'probe-{tag}', 'probe.pdf', 1, 'pending') RETURNING ctid::text$m$),
  ('public.quote_request_messages', 'firm', 'by quote request',
   $m$SELECT ctid::text FROM public.quote_request_messages WHERE id = {msg}$m$),
  ('public.quote_request_notes', 'firm', 'by quote request',
   $m$INSERT INTO public.quote_request_notes (quote_request_id, session_id, kind, noted_on, body) VALUES ({qr}, {intake}, 'call', current_date, 'probe {tag}') RETURNING ctid::text$m$),
  ('public.quotes', 'firm', 'by quote request',
   $m$INSERT INTO public.quotes (quote_request_id, session_id, kind) VALUES ({qr}, {intake}, 'estimate') RETURNING ctid::text$m$),
  ('public.quote_request_thread_reads', 'firm', 'by quote request',
   $m$INSERT INTO public.quote_request_thread_reads (quote_request_id, last_opened_at) VALUES ({qr}, now()) RETURNING ctid::text$m$),
  ('public.quote_requests', 'firm', 'by intake',
   $m$SELECT ctid::text FROM public.quote_requests WHERE id = {qr}$m$),
  ('public.submission_status_history', 'firm', 'by intake',
   $m$INSERT INTO public.submission_status_history (session_id, to_status) VALUES ({intake}, 'under_review') RETURNING ctid::text$m$),
  ('public.submission_workflow', 'firm', 'by intake',
   $m$SELECT ctid::text FROM public.submission_workflow WHERE session_id = {intake}$m$),
  -- A firm's own row, and a membership of it: a member reads their own firm, their own membership and nobody else's.
  ('public.firms', 'firm', 'a member reads their own firm',
   $m$SELECT id::text FROM public.firms WHERE id = {firm}$m$),
  -- Storage: a file is a firm's by the intake its folder names.
  ('storage.objects WHERE bucket_id = ''documents''', 'firm', 'by the intake in the folder',
   $m$INSERT INTO storage.objects (bucket_id, name) VALUES ('documents', {u} || '/' || {intake} || '/probe-{tag}.csv') RETURNING ctid::text$m$),
  ('storage.objects WHERE bucket_id = ''manuscripts''', 'firm', 'by the intake in the folder',
   $m$INSERT INTO storage.objects (bucket_id, name) VALUES ('manuscripts', {intake} || '/v99-probe-{tag}.pdf') RETURNING ctid::text$m$),
  ('storage.objects WHERE bucket_id = ''peo-mail''', 'firm', 'by the quote request of the attachment recorded as stored',
   $m$SELECT pg_temp.store_peo_mail({msg}, {intake}, '{tag}')$m$);
INSERT INTO registry (src, scope, why, make_row, member_reads) VALUES
  -- A firm's invitation: its own firm_id. No member reads it directly, owners included (an owner reads the pending ones through
  -- a function), so there is no positive control; every other caller, the other firm's members included, reads, changes and
  -- deletes none of it.
  ('public.firm_invitations', 'firm', 'its own firm_id; closed to the API, owners read the pending ones through a function',
   $m$INSERT INTO public.firm_invitations (firm_id, email, role, token_hash, expires_at)
      VALUES ({firm}, 'probe-{tag}@example.test', 'agent', encode(extensions.digest('probe-{tag}', 'sha256'), 'hex'), now() + interval '7 days') RETURNING ctid::text$m$, false),
  -- The invitation of a broker-started intake to its employer (5.3): its own firm_id. Closed to the API, members included (they read where it stands through a
  -- function), so no positive control. The probe row is a withdrawn one so it never meets the one-waiting-link-per-intake index.
  ('public.intake_invitations', 'firm', 'its own firm_id; closed to the API, members read where it stands through a function',
   $m$INSERT INTO public.intake_invitations (firm_id, intake_id, email, token_hash, expires_at, status)
      VALUES ({firm}, {intake}, 'probe-{tag}@example.test', encode(extensions.digest('probe-{tag}', 'sha256'), 'hex'), now() + interval '14 days', 'withdrawn') RETURNING ctid::text$m$, false),
  -- A firm's listed organisation and a request to join it (CRM-P1.4): its own firm_id. Closed to the API, owners included (an owner reaches
  -- them through functions), so no positive control. The request's probe row is a declined one so it never meets the one-open-per-person index.
  ('public.firm_organisations', 'firm', 'its own firm_id; closed to the API, owners read and change the list through functions',
   $m$INSERT INTO public.firm_organisations (firm_id, provider, org_id, label) VALUES ({firm}, 'google', 'probe-{tag}.example', 'Probe') RETURNING ctid::text$m$, false),
  ('public.join_requests', 'firm', 'its own firm_id; closed to the API, owners read the open ones through a function',
   $m$INSERT INTO public.join_requests (firm_id, user_id, provider, org_id, org_label, status, decided_at) VALUES ({firm}, {u}, 'google', 'probe.example', 'Probe', 'declined', now()) RETURNING ctid::text$m$, false),
  -- A firm's suspension: its own firm_id. Closed to the API, owners included (an owner reads who is suspended through firm_members()), so no
  -- positive control. The probe row is an ended one so it never meets the one-open-per-person index of the fixtures' real suspension.
  ('public.firm_member_suspensions', 'firm', 'its own firm_id; closed to the API, owners read who is suspended through a function',
   $m$INSERT INTO public.firm_member_suspensions (firm_id, user_id, membership_id, role, ended_at, ended_how)
      SELECT m.firm_id, m.user_id, m.id, 'agent', now(), 'lifted' FROM public.firm_memberships m WHERE m.firm_id = {firm} ORDER BY m.id LIMIT 1 RETURNING ctid::text$m$, false),
  ('public.firm_activity', 'firm', 'its own firm_id; only its owners read it (not every member), and nobody changes or deletes an entry',
   $m$INSERT INTO public.firm_activity (firm_id, kind, record_type, record_id) VALUES ({firm}, 'invitation_sent', 'firm', {firm}::text) RETURNING ctid::text$m$, false),
  -- The platform's record of suspensions (20261116230000): its own firm_id, read by no member (the reason is Nevermore's); the probe's
  -- row is a lifted one, so making it suspends neither firm.
  ('public.firm_suspensions', 'firm', 'its own firm_id; closed to the API, platform admins reach it through functions',
   $m$INSERT INTO public.firm_suspensions (firm_id, reason, suspended_at, lifted_at) VALUES ({firm}, 'probe-{tag}', now() - interval '1 hour', now()) RETURNING ctid::text$m$, false),
  -- The platform's record of requests to close a firm (20261118110000): its own firm_id, read by no member. The probe's row is a withdrawn
  -- one, so making it neither closes nor locks either firm.
  ('public.firm_closures', 'firm', 'its own firm_id; closed to the API, platform admins reach it through admin_firm_states()',
   $m$INSERT INTO public.firm_closures (firm_id, asked_at, closes_at, withdrawn_at) VALUES ({firm}, now() - interval '2 hours', now() - interval '1 hour', now() - interval '1 hour') RETURNING ctid::text$m$, false),
  -- The platform's record of support access (20261118120000): its own firm_id, read by no member. The probe's row is an ended one, so
  -- making it opens no session for anyone.
  ('public.support_sessions', 'firm', 'its own firm_id; closed to the API, platform admins reach it through admin_support_sessions()',
   $m$INSERT INTO public.support_sessions (firm_id, admin_id, admin_email, reason, started_at, ends_at, ended_at, ended_how)
      VALUES ({firm}, gen_random_uuid(), 'probe@example.test', 'probe-{tag}', now() - interval '3 hours', now() - interval '2 hours', now() - interval '2 hours', 'ran_out') RETURNING ctid::text$m$, false),
  ('public.firm_memberships', 'firm', 'a member reads their own membership of a firm they belong to',
   $m$INSERT INTO public.firm_memberships (firm_id, user_id, role) VALUES ({firm}, {u}, 'agent') RETURNING ctid::text$m$, false);
-- ---- CRM-S3.1b with S3.4b: column choices and saved views (20261117120000) ----
-- A firm's views and its people's column choices: their own firm_id. Closed to the API (a member reaches them through the
-- functions), so no member reads a row directly and there is no positive control here; every other caller reads, counts,
-- changes and deletes none of it, inserts none, and nobody moves one to the other firm.
INSERT INTO registry (src, scope, why, make_row, member_reads, move_to) VALUES
  ('public.saved_views', 'firm', 'its own firm_id; closed to the API, a member reads their own and the shared views through a function',
   $m$INSERT INTO public.saved_views (firm_id, user_id, table_name, name) VALUES ({firm}, {u}, 'submissions', 'Probe {tag}') RETURNING ctid::text$m$, false,
   'firm_id = {firm}'),
  ('public.table_preferences', 'firm', 'its own firm_id; closed to the API, a member reads their own columns through a function',
   $m$INSERT INTO public.table_preferences (firm_id, user_id, table_name, columns) VALUES ({firm}, {u}, 'submissions', '["probe"]') RETURNING ctid::text$m$, false,
   'firm_id = {firm}');
-- ---- CRM-S5.2: the history of a record (20261118130000) ----
-- A record's history: its own firm_id. Closed to the API, so no member reads a row directly and there is no positive control here; a member
-- reads it through record_history_list(). Nobody inserts, changes or deletes a row, so the probe's row is made by the superuser and, since
-- the table's own trigger refuses its deletion, is left in place (it names a record that does not exist, so no function ever shows it).
INSERT INTO registry (src, scope, why, make_row, member_reads, move_to) VALUES
  ('public.record_history', 'firm', 'its own firm_id; closed to the API, a member reads a record''s history through a function',
   $m$INSERT INTO public.record_history (firm_id, table_name, record_key, change_id, kind) VALUES ({firm}, 'referral_partners', 'probe-{tag}', gen_random_uuid(), 'created') RETURNING ctid::text$m$, false,
   'firm_id = {firm}');
-- ---- CRM-S1.2b: each person's recent records (20261119230000) ----
-- A person's last opened records in a firm: its own firm_id. Closed to the API (a member reads their own through my_recent_records()), so there is no
-- positive control here.
INSERT INTO registry (src, scope, why, make_row, member_reads, move_to) VALUES
  ('public.recent_records', 'firm', 'its own firm_id; closed to the API, a member reads their own recent records through a function',
   $m$INSERT INTO public.recent_records (firm_id, user_id, slot, kind, record_id) SELECT {firm}, {u}, COALESCE(max(r.slot) + 1, 0), 'account', gen_random_uuid()::text FROM public.recent_records r WHERE r.firm_id = {firm} AND r.user_id = {u} RETURNING ctid::text$m$, false,
   'firm_id = {firm}');
-- ---- CRM-Q1.1a: accounts, contacts and opportunities (20261119100000) ----
-- A firm's own records: their own firm_id (a contact and an opportunity are on an account of their firm, by a foreign key on the pair). A member reads
-- them by level, so one member of the second firm (an agent who owns nothing here, and the member of both firms) legitimately reads none of the probe's
-- rows: there is no positive control in the probe (member_reads false); the matrix above has it, with exact counts for each caller, and so does
-- crm_records.sql. Nobody writes through the API, so a write is refused for privilege.
INSERT INTO registry (src, scope, why, make_row, member_reads, move_to) VALUES
  ('public.accounts', 'firm', 'its own firm_id; read by level, written by no API role',
   $m$INSERT INTO public.accounts (source, firm_id, owner_id, name) VALUES ('added_by_hand', {firm}, CASE WHEN {firm} = pg_temp.id('firm_a') THEN pg_temp.id('advisor') ELSE pg_temp.id('agent_b') END, 'Probe {tag}') RETURNING ctid::text$m$, false,
   'firm_id = {firm}'),
  ('public.contacts', 'firm', 'its own firm_id, and an account of that firm; read by whoever may see the account',
   $m$INSERT INTO public.contacts (firm_id, account_id, last_name, email) SELECT a.firm_id, a.id, 'Probe', 'probe-{tag}@example.test' FROM public.accounts a WHERE a.firm_id = {firm} AND a.owner_id IS NOT NULL ORDER BY a.created_at, a.id LIMIT 1 RETURNING ctid::text$m$, false,
   'firm_id = {firm}'),
  ('public.opportunities', 'firm', 'its own firm_id, and an account of that firm; read by whoever may see the account',
   $m$INSERT INTO public.opportunities (firm_id, account_id, name) SELECT a.firm_id, a.id, 'Probe {tag}' FROM public.accounts a WHERE a.firm_id = {firm} AND a.owner_id IS NOT NULL ORDER BY a.created_at, a.id LIMIT 1 RETURNING ctid::text$m$, false,
   'firm_id = {firm}'),
  ('public.activities', 'firm', 'its own firm_id, and an account of that firm; read by whoever may see the account, written by no API role',
   $m$INSERT INTO public.activities (firm_id, account_id, kind, body) SELECT a.firm_id, a.id, 'note', 'Probe {tag}' FROM public.accounts a WHERE a.firm_id = {firm} AND a.owner_id IS NOT NULL ORDER BY a.created_at, a.id LIMIT 1 RETURNING ctid::text$m$, false,
   'firm_id = {firm}'),
  ('public.placements', 'firm', 'its own firm_id, and an account of that firm; read by whoever may see the account, written by no API role',
   $m$INSERT INTO public.placements (firm_id, account_id, peo_name) SELECT a.firm_id, a.id, 'Probe {tag}' FROM public.accounts a WHERE a.firm_id = {firm} AND a.owner_id IS NOT NULL ORDER BY a.created_at, a.id LIMIT 1 RETURNING ctid::text$m$, false,
   'firm_id = {firm}'),
  ('public.renewals', 'firm', 'its own firm_id, and an account of that firm; read by whoever may see the account, written by no API role',
   $m$INSERT INTO public.renewals (firm_id, account_id, kind, with_whom, renews_on) SELECT a.firm_id, a.id, 'current_plan', 'Probe {tag}', current_date FROM public.accounts a WHERE a.firm_id = {firm} AND a.owner_id IS NOT NULL ORDER BY a.created_at, a.id LIMIT 1 RETURNING ctid::text$m$, false,
   'firm_id = {firm}'),
  ('public.commission_payments', 'firm', 'its own firm_id, an account of that firm and a placement of that account; read by whoever may see the account, written by no API role',
   $m$INSERT INTO public.commission_payments (firm_id, account_id, placement_id, received_on, amount) SELECT p.firm_id, p.account_id, p.id, current_date, 1 FROM public.placements p JOIN public.accounts a ON a.id = p.account_id WHERE p.firm_id = {firm} AND a.owner_id IS NOT NULL ORDER BY p.created_at, p.id LIMIT 1 RETURNING ctid::text$m$, false,
   'firm_id = {firm}'),
  ('public.labels', 'firm', 'its own firm_id; closed to the API, written only by the bulk change',
   $m$INSERT INTO public.labels (firm_id, name) VALUES ({firm}, 'Probe {tag}') RETURNING ctid::text$m$, false,
   'firm_id = {firm}'),
  ('public.account_labels', 'firm', 'its own firm_id, an account and a label of that firm; closed to the API',
   $m$WITH l AS (INSERT INTO public.labels (firm_id, name) VALUES ({firm}, 'Own {tag}') RETURNING id, firm_id) INSERT INTO public.account_labels (firm_id, account_id, label_id) SELECT l.firm_id, a.id, l.id FROM l, public.accounts a WHERE a.firm_id = {firm} ORDER BY a.created_at, a.id LIMIT 1 RETURNING ctid::text$m$, false,
   'firm_id = {firm}'),
  ('public.merged_records', 'firm', 'its own firm_id; closed to the API, read through a function by whoever may see the record it was merged into',
   $m$INSERT INTO public.merged_records (firm_id, kind, removed_id, kept_id, removed_name) VALUES ({firm}, 'account', gen_random_uuid(), gen_random_uuid(), 'Probe {tag}') RETURNING ctid::text$m$, false,
   'firm_id = {firm}'),
  ('public.bulk_changes', 'firm', 'its own firm_id; closed to the API, undone through a function by whoever made the change',
   $m$INSERT INTO public.bulk_changes (firm_id, action, undo_until) VALUES ({firm}, 'archive', now()) RETURNING ctid::text$m$, false,
   'firm_id = {firm}'),
  ('public.bulk_change_records', 'firm', 'its own firm_id, and a bulk change of that firm; closed to the API',
   $m$WITH c AS (INSERT INTO public.bulk_changes (firm_id, action, undo_until) VALUES ({firm}, 'archive', now()) RETURNING id, firm_id) INSERT INTO public.bulk_change_records (change_id, firm_id, record_type, account_id, before, after) SELECT c.id, c.firm_id, 'account', a.id, '{}', '{}' FROM c, public.accounts a WHERE a.firm_id = {firm} ORDER BY a.created_at, a.id LIMIT 1 RETURNING ctid::text$m$, false,
   'firm_id = {firm}');
-- 7.7, N-3.2 (20261125110000): the broker's notes on a comparison of quotes.
INSERT INTO registry (src, scope, why, make_row, member_reads, move_to) VALUES
  ('public.quote_comparison_notes', 'firm', 'its own firm_id and an opportunity of that firm; closed to the API, read through the comparison and written through add_comparison_note',
   $m$INSERT INTO public.quote_comparison_notes (firm_id, opportunity_id, visibility, body) SELECT o.firm_id, o.id, 'internal', 'Probe {tag}' FROM public.opportunities o WHERE o.firm_id = {firm} ORDER BY o.created_at, o.id LIMIT 1 RETURNING ctid::text$m$, false,
   'firm_id = {firm}');
-- Quotes a firm already had (20261224120000).
INSERT INTO registry (src, scope, why, make_row, member_reads, move_to) VALUES
  ('public.brought_quotes', 'firm', 'its own firm_id and an opportunity of that firm; closed to the API, read through brought_quotes_list and written through save_brought_quote',
   $m$INSERT INTO public.brought_quotes (firm_id, opportunity_id, peo_name, kind) SELECT o.firm_id, o.id, 'Probe {tag}', 'estimate' FROM public.opportunities o WHERE o.firm_id = {firm} ORDER BY o.created_at, o.id LIMIT 1 RETURNING ctid::text$m$, false,
   'firm_id = {firm}');
-- Templates (20261203090000): a firm's own opening text for its messages.
INSERT INTO registry (src, scope, why, make_row, member_reads, move_to) VALUES
  ('public.firm_message_templates', 'firm', 'its own firm_id; closed to the API, read through firm_message_templates, written by an owner through set_firm_message_template',
   $m$INSERT INTO public.firm_message_templates (firm_id, kind, body) VALUES ({firm}, 'withdrawal', 'Probe {tag}') ON CONFLICT (firm_id, kind) DO UPDATE SET body = EXCLUDED.body RETURNING ctid::text$m$, false,
   'firm_id = {firm}');
-- The client's comparison (20261224090000): a firm's logo.
INSERT INTO registry (src, scope, why, make_row, member_reads, move_to) VALUES
  ('public.firm_logos', 'firm', 'its own firm_id; closed to the API, read through firm_client_comparison, written by an owner through set_firm_logo',
   $m$INSERT INTO public.firm_logos (firm_id, logo) VALUES ({firm}, 'data:image/png;base64,iVBORw0KGgoBBBB') ON CONFLICT (firm_id) DO UPDATE SET logo = EXCLUDED.logo RETURNING ctid::text$m$, false,
   'firm_id = {firm}');
-- Sendable (20261127090000): a firm's contacts at markets, its requests for a market, and its licences on record.
INSERT INTO registry (src, scope, why, make_row, member_reads, move_to) VALUES
  ('public.firm_market_contacts', 'firm', 'its own firm_id; closed to the API, read through firm_market_contacts_list and the composer''s read, written through add_firm_market_contact',
   $m$INSERT INTO public.firm_market_contacts (firm_id, peo_id, name, email) SELECT {firm}, p.id, 'Probe {tag}', lower('probe-{tag}@example.test') FROM public.peos p ORDER BY p.id LIMIT 1 RETURNING ctid::text$m$, false,
   'firm_id = {firm}'),
  ('public.firm_market_contracts', 'firm', 'its own firm_id, one row for a market; closed to the API, read through firm_market_contracts_list, written by an owner through set_firm_market_contract',
   $m$INSERT INTO public.firm_market_contracts (firm_id, peo_id, contracted) SELECT {firm}, p.id, false FROM public.peos p ORDER BY p.id DESC LIMIT 1 ON CONFLICT (firm_id, peo_id) DO UPDATE SET contracted = false RETURNING ctid::text$m$, false,
   'firm_id = {firm}'),
  ('public.market_requests', 'firm', 'its own firm_id; closed to the API, read through firm_market_requests by the firm and admin_market_requests by a platform admin, written through request_market',
   $m$INSERT INTO public.market_requests (firm_id, name, line) VALUES ({firm}, 'Probe {tag}', 'peo') RETURNING ctid::text$m$, false,
   'firm_id = {firm}'),
  ('public.firm_licences', 'firm', 'its own firm_id; closed to the API, read through firm_licence_record, written by an owner through add_firm_licence',
   $m$INSERT INTO public.firm_licences (firm_id, state, line) VALUES ({firm}, 'ZZ', 'life_health') ON CONFLICT (firm_id, state, line) DO UPDATE SET expires_on = NULL RETURNING ctid::text$m$, false,
   'firm_id = {firm}'),
  ('public.firm_licence_records', 'firm', 'its own firm_id, one row for a firm; closed to the API, read through firm_licence_record',
   $m$INSERT INTO public.firm_licence_records (firm_id) VALUES ({firm}) ON CONFLICT (firm_id) DO UPDATE SET changed_at = now() RETURNING ctid::text$m$, false,
   'firm_id = {firm}');
-- Import (20261130090000): a firm's imports and what each row made.
INSERT INTO registry (src, scope, why, make_row, member_reads, move_to) VALUES
  ('public.imports', 'firm', 'its own firm_id; closed to the API, read through imports_list by an owner or a lead of the firm',
   $m$INSERT INTO public.imports (firm_id, kind, file_name, total_rows) VALUES ({firm}, 'leads', 'probe-{tag}.csv', 1) RETURNING ctid::text$m$, false,
   'firm_id = {firm}'),
  ('public.import_rows', 'firm', 'its own firm_id and an import of that firm; closed to the API, read through import_problems',
   $m$INSERT INTO public.import_rows (import_id, firm_id, row_number, outcome) SELECT i.id, i.firm_id, COALESCE((SELECT max(w.row_number) FROM public.import_rows w WHERE w.import_id = i.id), 0) + 1, 'failed' FROM public.imports i WHERE i.firm_id = {firm} ORDER BY i.created_at, i.id LIMIT 1 RETURNING ctid::text$m$, false,
   'firm_id = {firm}');
INSERT INTO registry (src, scope, why, make_row, member_reads, move_to) VALUES
  ('public.leads', 'firm', 'its own firm_id; read by level, written by no API role',
   $m$INSERT INTO public.leads (firm_id, owner_id, name, source) VALUES ({firm}, CASE WHEN {firm} = pg_temp.id('firm_a') THEN pg_temp.id('advisor') ELSE pg_temp.id('agent_b') END, 'Probe {tag}', 'added_by_hand') RETURNING ctid::text$m$, false,
   'firm_id = {firm}'),
  ('public.lead_labels', 'firm', 'its own firm_id, a lead and a label of that firm; closed to the API',
   $m$WITH l AS (INSERT INTO public.labels (firm_id, name) VALUES ({firm}, 'Lead {tag}') RETURNING id, firm_id) INSERT INTO public.lead_labels (firm_id, lead_id, label_id) SELECT l.firm_id, d.id, l.id FROM l, public.leads d WHERE d.firm_id = {firm} ORDER BY d.created_at, d.id LIMIT 1 RETURNING ctid::text$m$, false,
   'firm_id = {firm}');
-- ---- CRM-E1.2a: conversations with contacts and leads (20261122090000) ----
-- A conversation is with a contact (or a lead) of its own firm, by a foreign key on the pair; a message is on a conversation of its own firm. Read by level,
-- so (as for contacts) one member of the second firm legitimately reads none of the probe's rows. Written by no API role.
INSERT INTO registry (src, scope, why, make_row, member_reads, move_to, foreign_insert) VALUES
  ('public.conversations', 'firm', 'its own firm_id, and a contact or lead of that firm; read by the level rule, written by no API role',
   $m$WITH c AS (INSERT INTO public.contacts (firm_id, account_id, last_name, email) SELECT a.firm_id, a.id, 'Probe', 'conv-{tag}@example.test' FROM public.accounts a WHERE a.firm_id = {firm} AND a.owner_id IS NOT NULL ORDER BY a.created_at, a.id LIMIT 1 RETURNING id, firm_id) INSERT INTO public.conversations (firm_id, contact_id, reply_address) SELECT c.firm_id, c.id, 'c.probe.' || substr(md5(c.id::text), 1, 16) FROM c RETURNING ctid::text$m$, false,
   'firm_id = {firm}',
   $m$INSERT INTO public.conversations (firm_id, contact_id, reply_address) SELECT c.firm_id, c.id, 'c.probe.' || substr(md5(random()::text), 1, 16) FROM public.contacts c WHERE c.firm_id = {firm} LIMIT 1$m$),
  ('public.conversation_messages', 'firm', 'its own firm_id, and a conversation of that firm; read by whoever reads the conversation, written by no API role',
   $m$WITH c AS (INSERT INTO public.contacts (firm_id, account_id, last_name, email) SELECT a.firm_id, a.id, 'Probe', 'msg-{tag}@example.test' FROM public.accounts a WHERE a.firm_id = {firm} AND a.owner_id IS NOT NULL ORDER BY a.created_at, a.id LIMIT 1 RETURNING id, firm_id), v AS (INSERT INTO public.conversations (firm_id, contact_id, reply_address) SELECT c.firm_id, c.id, 'c.probe.' || substr(md5(c.id::text), 1, 16) FROM c RETURNING id, firm_id) INSERT INTO public.conversation_messages (firm_id, conversation_id, direction, from_address, to_addresses, subject, body_text, message_id) SELECT v.firm_id, v.id, 'outbound', 'probe@example.test', ARRAY['probe@example.test'], 'Probe', 'Probe', '<' || v.id || '@example.test>' FROM v RETURNING ctid::text$m$, false,
   'firm_id = {firm}',
   $m$INSERT INTO public.conversation_messages (firm_id, conversation_id, direction, from_address, to_addresses, subject, body_text, message_id) SELECT v.firm_id, v.id, 'outbound', 'probe@example.test', ARRAY['probe@example.test'], 'Probe', 'Probe', '<' || gen_random_uuid() || '@example.test>' FROM public.conversations v WHERE v.firm_id = {firm} LIMIT 1$m$);
-- ---- 6.6b: the bundle link (20261122110000) ----
-- A link: its own firm_id and a quote request of that firm. A link's file: by the quote request its first folder names. Neither is read by any
-- member through the API, so no positive control; every other caller reads, changes and deletes none, and a non-member stores none.
INSERT INTO registry (src, scope, why, make_row, member_reads, move_to) VALUES
  ('public.bundle_links', 'firm', 'its own firm_id and a quote request of that firm; closed to the API',
   $m$INSERT INTO public.bundle_links (firm_id, quote_request_id, session_id, version, token_hash, folder, files, expires_at) VALUES ({firm}, {qr}, {intake}, 1, encode(extensions.digest('probe-{tag}', 'sha256'), 'hex'), gen_random_uuid(), '[]', now() + interval '30 days') RETURNING ctid::text$m$, false,
   'firm_id = {firm}'),
  ('storage.objects WHERE bucket_id = ''bundle-links''', 'firm', 'by the quote request in the folder; stored by a member, read by nobody through the API',
   $m$INSERT INTO storage.objects (bucket_id, name) VALUES ('bundle-links', {qr} || '/00000000-0000-4000-8000-000000000000/1-probe-{tag}.pdf') RETURNING ctid::text$m$, false,
   'name = {qr} || ''/00000000-0000-4000-8000-000000000000/1-moved-{tag}.pdf''');
-- ---- 6.3 CRM-E1.2b: file links on contact mail (20261122160000) ----
-- A message's file link: its own firm_id and a message of that firm (a foreign key on the pair), naming a document. A download: its own firm_id and a link.
-- Neither is read by any member through the API (conversation_for names the files; the edge function opens a link), so no positive control.
INSERT INTO registry (src, scope, why, make_row, member_reads, move_to) VALUES
  ('public.conversation_message_files', 'firm', 'its own firm_id and a message of that firm; closed to the API',
   $m$INSERT INTO public.conversation_message_files (firm_id, message_id, n, document_id, file_name) SELECT m.firm_id, m.id, 9, (SELECT d.id FROM public.documents d JOIN public.chamber_sessions s ON s.id = d.session_id WHERE s.firm_id = {firm} ORDER BY d.id LIMIT 1), 'probe-{tag}.pdf' FROM public.conversation_messages m WHERE m.firm_id = {firm} ORDER BY m.id LIMIT 1 RETURNING ctid::text$m$, false,
   'firm_id = {firm}'),
  ('public.conversation_file_downloads', 'firm', 'its own firm_id and a file link of that firm; closed to the API',
   $m$INSERT INTO public.conversation_file_downloads (firm_id, file_id) SELECT f.firm_id, f.id FROM public.conversation_message_files f WHERE f.firm_id = {firm} ORDER BY f.id LIMIT 1 RETURNING ctid::text$m$, false,
   'firm_id = {firm}');
-- ---- 6.10 Q-2.1: the registration record (20261122200000) ----
-- A registration: its own firm_id. Read by no member through the API (the statement and the warning are functions), so no positive control; appended
-- only, so no caller changes, moves or deletes one, and a non-member writes none.
INSERT INTO registry (src, scope, why, make_row, member_reads, move_to, foreign_insert) VALUES
  ('public.peo_registrations', 'firm', 'its own firm_id; closed to the API, appended only',
   $m$WITH p AS (INSERT INTO public.peos (name) VALUES ('Probe PEO {tag}') RETURNING id, name) INSERT INTO public.peo_registrations (firm_id, peo_id, peo_name, fein, file_id, version) SELECT {firm}, p.id, p.name, '987654321', 'EAA-PROBE-{tag}', 1 FROM p RETURNING ctid::text$m$, false,
   'firm_id = {firm}',
   $m$INSERT INTO public.peo_registrations (firm_id, peo_id, peo_name, file_id, version) VALUES ({firm}, (SELECT min(p.id) FROM public.peos p), 'Probe PEO', 'EAA-PROBE-{tag}', 1)$m$);
-- ---- 5.13 CRM-P2.5: the employer ends a firm's access (20261123200000) ----
-- An ending: its own firm_id (the firm that lost the intake), no answers in it. Read by no member through the API (the firm reads the note the ending leaves on the
-- opportunity), appended only, so no caller changes, moves or deletes one, and a non-member writes none.
INSERT INTO registry (src, scope, why, make_row, member_reads, move_to, foreign_insert) VALUES
  ('public.intake_access_ends', 'firm', 'its own firm_id; closed to the API, appended only',
   $m$INSERT INTO public.intake_access_ends (firm_id, firm_name, session_id, ended_by) VALUES ({firm}, 'Probe Firm', gen_random_uuid(), {u}) RETURNING ctid::text$m$, false,
   'firm_id = {firm}',
   $m$INSERT INTO public.intake_access_ends (firm_id, firm_name, session_id, ended_by) VALUES ({firm}, 'Probe Firm', gen_random_uuid(), {u})$m$);
-- ---- CRM-E1.3: replies come back (20261122130000) ----
-- A received file is on a message of its own firm, by a foreign key on the pair; its bytes are read by whoever reads its message, so (as for the messages)
-- one member of the second firm legitimately reads none of the probe's rows. Written by no API role.
INSERT INTO registry (src, scope, why, make_row, member_reads, move_to, foreign_insert) VALUES
  ('public.conversation_message_attachments', 'firm', 'its own firm_id, and a message of that firm; read by whoever reads the message, written by no API role',
   $m$SELECT pg_temp.contact_mail_file({firm}, '{tag}', false)$m$, false,
   'firm_id = {firm}',
   $m$INSERT INTO public.conversation_message_attachments (firm_id, message_id, provider_attachment_id, file_name, size_bytes, status) SELECT m.firm_id, m.id, 'x-{tag}', 'x.pdf', 1, 'pending' FROM public.conversation_messages m WHERE m.firm_id = {firm} LIMIT 1$m$),
  ('storage.objects WHERE bucket_id = ''contact-mail''', 'firm', 'by the message of the file recorded as stored, read as its conversation is',
   $m$SELECT pg_temp.contact_mail_file({firm}, '{tag}', true)$m$, false,
   'name = {firm} || ''/moved-{tag}.pdf''',
   $m$INSERT INTO storage.objects (bucket_id, name) VALUES ('contact-mail', {firm} || '/x-{tag}.pdf')$m$);
-- The employer's side of the quotes (#85): what a firm shared is the firm's; what the employer chose is their intake's.
INSERT INTO registry (src, scope, why, make_row, member_reads, move_to, foreign_insert) VALUES
  ('public.client_quote_shares', 'firm', 'its own firm_id; closed to the API, written through share_quotes_with_client',
   $m$INSERT INTO public.client_quote_shares (firm_id, session_id, quote_ids) VALUES ({firm}, {intake}, '{1}') RETURNING ctid::text$m$, false,
   'firm_id = {firm}', NULL),
  ('public.client_quote_choices', 'firm', 'by intake; closed to the API, appended through choose_quote',
   $m$INSERT INTO public.client_quote_choices (session_id, wording_version, wording_text, chosen_by) VALUES ({intake}, 'v', 'probe {tag}', {u}) RETURNING ctid::text$m$, false,
   'session_id = {intake}', NULL),
  ('public.peo_underwriters', 'firm', 'its own firm_id; closed to the API, written through invite_peo_underwriter, remove_peo_underwriter and peo_portal_join (#87)',
   $m$INSERT INTO public.peo_underwriters (firm_id, peo_id, email) SELECT {firm}, min(p.id), lower('probe-{tag}@example.test') FROM public.peos p RETURNING ctid::text$m$, false,
   'firm_id = {firm}', NULL);
INSERT INTO registry (src, scope, why, make_row) VALUES
  ('public.quote_request_messages WHERE quote_request_id IS NULL', 'firm', 'held mail: by the firm its address belonged to',
   $m$INSERT INTO public.quote_request_messages (provider_message_id, firm_id, held_reason, direction, from_address) VALUES ('held-{tag}', {firm}, 'revoked_address', 'received', 'probe@example.test') RETURNING ctid::text$m$),
  ('public.referral_partners', 'firm', 'its own firm_id',
   $m$INSERT INTO public.referral_partners (firm_id, code, name, kind) VALUES ({firm}, 'probe-{tag}', 'Probe', 'accounting') RETURNING ctid::text$m$);
-- How a caller who is not a member writes into a firm's records (foreign_insert, when make_row is not itself an INSERT), and the
-- SET clause that moves a row to another firm (move_to). Both are tried as callers who must be refused (5b).
UPDATE registry SET move_to = 'session_id = {intake}' WHERE src IN ('public.advisor_field_reviews', 'public.advisor_notes', 'public.advisor_review_events',
  'public.ai_extraction_events', 'public.chamber_certifications', 'public.document_events', 'public.documents', 'public.information_requests',
  'public.intake_lifecycle_events', 'public.manuscript_versions', 'public.submission_status_history', 'public.submission_workflow', 'public.quote_requests',
  'public.peo_authorizations');
UPDATE registry SET move_to = 'firm_id = {firm}' WHERE src IN ('public.firm_activity', 'public.chamber_sessions', 'public.firm_teams', 'public.firm_memberships', 'public.intake_deletions', 'public.referral_partners',
  'public.quote_request_messages WHERE quote_request_id IS NULL', 'public.firm_invitations', 'public.intake_invitations', 'public.firm_suspensions', 'public.firm_member_suspensions', 'public.firm_organisations', 'public.join_requests', 'public.firm_closures', 'public.support_sessions');
UPDATE registry SET move_to = 'quote_request_id = {qr}' WHERE src IN ('public.quote_request_addresses', 'public.quote_request_events', 'public.quote_request_notes', 'public.quotes',
  'public.quote_request_thread_reads', 'public.quote_request_messages');
UPDATE registry SET move_to = 'user_id = {u}' WHERE src IN ('public.intake_consents', 'public.profiles');
UPDATE registry SET move_to = 'message_id = {msg}' WHERE src = 'public.quote_request_message_attachments';
UPDATE registry SET move_to = 'id = {firm}' WHERE src = 'public.firms';
UPDATE registry SET move_to = 'name = {u} || ''/'' || {intake} || ''/moved-{tag}.csv''' WHERE src = 'storage.objects WHERE bucket_id = ''documents''';
UPDATE registry SET move_to = 'name = {intake} || ''/v99-moved-{tag}.pdf''' WHERE src = 'storage.objects WHERE bucket_id = ''manuscripts''';
UPDATE registry SET move_to = 'name = {intake} || ''/'' || {msg} || ''/moved-{tag}.pdf''' WHERE src = 'storage.objects WHERE bucket_id = ''peo-mail''';
UPDATE registry SET foreign_insert = $m$INSERT INTO public.chamber_certifications (session_id, user_id, signer_name, signer_title, consent_version, consent_text, signed_at, data_sha256, file_id)
  VALUES ({intake}, {u}, 'Probe', 'CEO', 'v1', 'I certify.', now(), 'x{tag}', 'EAA-9998-' || upper('{tag}'))$m$ WHERE src = 'public.chamber_certifications';
UPDATE registry SET foreign_insert = $m$INSERT INTO public.chamber_sessions (user_id, firm_id, chamber_data) VALUES ({u}, {firm}, '{}')$m$ WHERE src = 'public.chamber_sessions';
UPDATE registry SET foreign_insert = $m$INSERT INTO public.intake_consents (user_id, consent_version, consent_text) VALUES ({u}, 'v1', 'I agree.')$m$ WHERE src = 'public.intake_consents';
UPDATE registry SET foreign_insert = $m$INSERT INTO public.profiles (user_id, company_name) VALUES ({u}, 'Probe')$m$ WHERE src = 'public.profiles';
UPDATE registry SET foreign_insert = $m$INSERT INTO public.quote_requests (session_id, peo_name, status) VALUES ({intake}, 'Probe PEO', 'sent')$m$ WHERE src = 'public.quote_requests';
UPDATE registry SET foreign_insert = $m$INSERT INTO public.quote_request_messages (provider_message_id, quote_request_id, session_id, direction, from_address)
  VALUES ('x-{tag}', {qr}, {intake}, 'received', 'probe@example.test')$m$ WHERE src = 'public.quote_request_messages';
UPDATE registry SET foreign_insert = $m$INSERT INTO public.submission_workflow (session_id) VALUES ({intake})$m$ WHERE src = 'public.submission_workflow';
UPDATE registry SET foreign_insert = $m$INSERT INTO public.firms (name, address) VALUES ('Probe {tag}', 'probe-{tag}')$m$ WHERE src = 'public.firms';
UPDATE registry SET foreign_insert = $m$INSERT INTO public.bulk_change_records (change_id, firm_id, record_type, account_id, before, after) SELECT c.id, c.firm_id, 'account', a.id, '{}', '{}' FROM public.bulk_changes c JOIN public.accounts a ON a.firm_id = c.firm_id WHERE c.firm_id = {firm} LIMIT 1$m$ WHERE src = 'public.bulk_change_records';
UPDATE registry SET foreign_insert = $m$INSERT INTO public.lead_labels (firm_id, lead_id, label_id) SELECT d.firm_id, d.id, l.id FROM public.leads d JOIN public.labels l ON l.firm_id = d.firm_id WHERE d.firm_id = {firm} LIMIT 1$m$ WHERE src = 'public.lead_labels';
UPDATE registry SET foreign_insert = $m$INSERT INTO public.account_labels (firm_id, account_id, label_id) SELECT a.firm_id, a.id, l.id FROM public.accounts a JOIN public.labels l ON l.firm_id = a.firm_id WHERE a.firm_id = {firm} LIMIT 1$m$ WHERE src = 'public.account_labels';
UPDATE registry SET foreign_insert = $m$INSERT INTO storage.objects (bucket_id, name) VALUES ('peo-mail', {intake} || '/' || {msg} || '/x-{tag}.pdf')$m$
  WHERE src = 'storage.objects WHERE bucket_id = ''peo-mail''';
INSERT INTO registry (src, scope, why, names_intakes) VALUES
  ('public.allowed_organisations', 'platform', 'who may claim the advisor role: a platform admin''s', false),
  ('public.advisor_role_events', 'platform', 'the log of those grants: a platform admin''s', false),
  ('public.ops_alerts', 'platform', 'monitoring: a platform admin''s', false),
  -- A failure report can name the intake it happened in, for a platform admin investigating it; it holds no answer, name or file.
  ('public.ops_events', 'platform', 'monitoring: a platform admin''s', true),
  ('public.peo_census_templates', 'platform', 'the PEO list and what each asks for: the same for every firm', false),
  ('public.peo_contacts', 'platform', 'the PEO list and what each asks for: the same for every firm', false),
  ('public.peo_profile_versions', 'platform', 'the PEO list and what each asks for: the same for every firm', false),
  ('public.peos', 'platform', 'the PEO list and what each asks for: the same for every firm', false),
  ('storage.objects WHERE bucket_id = ''peo-templates''', 'platform', 'PEO template workbooks: the same for every firm', false),
  ('public.user_roles', 'own', 'a person reads their own roles', false),
  ('public.member_settings', 'own', 'a person''s own settings: the daily summary (on or off, and their time zone) and their email signature; closed to the API, read and changed through functions about the caller only', false),
  ('public.peo_requests', 'closed', 'what people at PEOs wrote on the public /peos page: it belongs to no firm, is written by one function for the service role and read by a platform admin through another (supabase/tests/peo_requests.sql)', false),
  ('public.ai_global_usage', 'closed', 'rate limits', false), ('public.ai_ip_log', 'closed', 'rate limits', false), ('public.ai_request_log', 'closed', 'rate limits', false),
  ('public.broker_mailboxes', 'closed', 'encrypted tokens', false), ('public.email_delivery_events', 'closed', 'delivery log', false),
  ('public.email_suppressions', 'closed', 'do-not-send list', false), ('public.intake_milestones', 'closed', 'read as counts through a function', false),
  ('public.outbox_events', 'closed', 'queued email', false), ('public.bundle_link_misses', 'closed', 'the guessing limit: hashed addresses, an hour', false), ('public.submission_reference_counters', 'closed', 'File ID sequence', false),
  ('storage.objects WHERE bucket_id = ''quarantine''', 'closed', 'uploads whose malware scan has not passed: the service role''s', false);

-- ---------- 5b. the probe: two firms, one row each, from every caller ----------
-- CRM-E1.3: a stored file on a new message of a new conversation with a new contact of the firm (on its first owned account); the attachment's ctid, or the
-- stored object's.
CREATE FUNCTION pg_temp.contact_mail_file(firm uuid, tag text, want_object boolean) RETURNS text LANGUAGE plpgsql AS $$
DECLARE ct uuid; cv uuid; msg uuid; path text; r text;
BEGIN
  INSERT INTO public.contacts (firm_id, account_id, last_name, email)
  SELECT a.firm_id, a.id, 'Probe', 'file-' || tag || '@example.test' FROM public.accounts a WHERE a.firm_id = firm AND a.owner_id IS NOT NULL ORDER BY a.created_at, a.id LIMIT 1
  RETURNING id INTO ct;
  INSERT INTO public.conversations (firm_id, contact_id, reply_address) VALUES (firm, ct, 'c.probe.' || substr(md5(ct::text), 1, 16)) RETURNING id INTO cv;
  INSERT INTO public.conversation_messages (firm_id, conversation_id, direction, status, from_address, to_addresses, subject, body_text, message_id)
  VALUES (firm, cv, 'inbound', 'received', 'probe@example.test', '{}', 'Probe', 'Probe', '<' || cv || '@example.test>') RETURNING id INTO msg;
  path := firm || '/' || cv || '/' || msg || '/probe-' || tag || '.pdf';
  INSERT INTO public.conversation_message_attachments (firm_id, message_id, provider_attachment_id, file_name, size_bytes, status, scan_verdict, storage_bucket, storage_path)
  VALUES (firm, msg, 'probe-' || tag, 'probe.pdf', 1, 'stored', 'clean', 'contact-mail', path) RETURNING ctid::text INTO r;
  IF want_object THEN
    INSERT INTO storage.objects (bucket_id, name) VALUES ('contact-mail', path) RETURNING ctid::text INTO r;
  END IF;
  RETURN r;
END $$;

-- Makes a row of the registry's make_row for one firm ('a' or 'b') as the superuser and returns its ctid. Each row hangs off a
-- new intake of that firm owned by a new person, so no caller owns anything the probe makes.
CREATE FUNCTION pg_temp.store_peo_mail(msg bigint, intake uuid, tag text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE path text := intake || '/' || msg || '/probe-' || tag || '.pdf'; r text;
BEGIN
  INSERT INTO public.quote_request_message_attachments (message_id, provider_attachment_id, file_name, size_bytes, status, scan_verdict, storage_bucket, storage_path)
  VALUES (msg, 'probe-' || tag, 'probe.pdf', 1, 'stored', 'clean', 'peo-mail', path);
  INSERT INTO storage.objects (bucket_id, name) VALUES ('peo-mail', path) RETURNING ctid::text INTO r;
  RETURN r;
END $$;

-- A certification as certifying leaves it, with the triggers that guard how one is made switched off for this one row.
CREATE FUNCTION pg_temp.make_certification(intake uuid, u uuid, tag text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE r text;
BEGIN
  PERFORM set_config('session_replication_role', 'replica', true);
  INSERT INTO public.chamber_certifications (session_id, user_id, signer_name, signer_title, consent_version, consent_text, signed_at, data_sha256, superseded_at, file_id)
  VALUES (intake, u, 'Probe', 'CEO', 'v1', 'I certify.', now(), 'h' || tag, now(), 'EAA-9999-' || upper(tag)) RETURNING ctid::text INTO r;
  PERFORM set_config('session_replication_role', 'origin', true);
  RETURN r;
END $$;

-- What a firm's probe row hangs off, as one firm's context: a new person {u}, a new intake of the firm owned by them, and what the
-- statements in `need` ask for: a quote request on it ({qr}), a message on that ({msg}). Made as the superuser.
CREATE FUNCTION pg_temp.make_ctx(need text, firm text) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE
  tag text := substr(md5(random()::text), 1, 10);
  fid uuid := pg_temp.id('firm_' || firm);
  u uuid;
  s uuid;
  q bigint;
  m bigint;
BEGIN
  RESET ROLE;
  u := pg_temp.new_user('probe_' || tag || '@example.test', false);
  IF need LIKE '%{intake}%' OR need LIKE '%{qr}%' OR need LIKE '%{msg}%' OR need LIKE '%intake_consents%' OR need LIKE '%chamber_sessions%' OR need LIKE '%profiles%' THEN
    INSERT INTO public.intake_consents (user_id, consent_version, consent_text) VALUES (u, 'v1', 'I agree.');
    INSERT INTO public.chamber_sessions (user_id, chamber_data) VALUES (u, '{"company_name":"Probe"}') RETURNING id INTO s;
    UPDATE public.chamber_sessions SET firm_id = fid WHERE id = s;
  END IF;
  IF need LIKE '%{qr}%' OR need LIKE '%{msg}%' THEN
    -- A probe's quote request sits on a draft with no opportunity, which CRM-Q1.3 refuses: the rule's trigger is off for this one statement.
    ALTER TABLE public.quote_requests DISABLE TRIGGER quote_requests_has_opportunity;
    INSERT INTO public.quote_requests (session_id, peo_name, status) VALUES (s, 'Probe PEO', 'sent') RETURNING id INTO q;
    ALTER TABLE public.quote_requests ENABLE TRIGGER quote_requests_has_opportunity;
  END IF;
  IF need LIKE '%{msg}%' THEN
    INSERT INTO public.quote_request_messages (provider_message_id, quote_request_id, session_id, direction, from_address)
    VALUES ('probe-' || tag, q, s, 'received', 'probe@example.test') RETURNING id INTO m;
  END IF;
  RETURN jsonb_build_object('firm', fid, 'u', u, 'intake', s, 'qr', q, 'msg', m, 'tag', tag);
END $$;

-- A statement with a firm's context filled in. A fresh tag keeps what a caller tries from colliding with the probe's own rows.
CREATE FUNCTION pg_temp.fill(stmt text, ctx jsonb, fresh_tag boolean DEFAULT false) RETURNS text LANGUAGE sql AS $$
  SELECT replace(replace(replace(replace(replace(replace(stmt,
    '{firm}', quote_literal(ctx ->> 'firm')), '{u}', quote_literal(ctx ->> 'u')),
    '{intake}', COALESCE(quote_literal(ctx ->> 'intake'), 'NULL')), '{qr}', COALESCE(ctx ->> 'qr', 'NULL')),
    '{msg}', COALESCE(ctx ->> 'msg', 'NULL')),
    '{tag}', CASE WHEN fresh_tag THEN 'x' || substr(md5(random()::text), 1, 9) ELSE ctx ->> 'tag' END)
$$;

-- Makes the row of the registry's make_row for one firm as the superuser and returns its ctid. A maker that returns no row is a
-- failure: the probe would have nothing to test.
CREATE FUNCTION pg_temp.make_row(make text, ctx jsonb) RETURNS text LANGUAGE plpgsql AS $$
DECLARE r text;
BEGIN
  RESET ROLE;
  EXECUTE pg_temp.fill(make, ctx) INTO r;
  IF r IS NULL THEN RAISE EXCEPTION 'the statement that makes a row returned none'; END IF;
  RETURN r;
END $$;

-- Which firm's members a caller is, as the matrix has it: the first firm's, the second's, or neither (a non-member, a former
-- member, a platform admin, a guest, a prospect, an advisor behind a guest token or with no second factor, signed out).
CREATE FUNCTION pg_temp.member_of(who text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN who IN ('advisor', 'admin', 'agent_2', 'lead_1', 'advisor_pw_mfa') THEN 'a'
              WHEN who IN ('agent_b', 'owner_b') THEN 'b' END
$$;

-- Runs a statement that names no row (so row security applies only the write rule, not the read rule a WHERE would also invoke)
-- as the caller, then, as the superuser, whether any of the rows at ids was touched: a deleted or updated row is no longer at its
-- ctid. Rolls it back. 'touched', 'untouched', or the SQLSTATE the statement raised.
CREATE FUNCTION pg_temp.touches(stmt text, tbl text, ids text[]) RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  n bigint;
  s text;
  m text;
BEGIN
  BEGIN
    EXECUTE stmt;
    RESET ROLE;
    EXECUTE format('SELECT count(*) FROM %s WHERE ctid::text = ANY (%L)', tbl, ids) INTO n;
    RAISE EXCEPTION USING ERRCODE = 'ZZ999', MESSAGE = CASE WHEN n < cardinality(ids) THEN 'touched' ELSE 'untouched' END;
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS s = RETURNED_SQLSTATE, m = MESSAGE_TEXT;
    IF s = 'ZZ999' THEN RETURN m; END IF;
    RETURN s;
  END;
END $$;

CREATE FUNCTION pg_temp.count_ids(tbl text, ids text[]) RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE n bigint;
BEGIN
  EXECUTE format('SELECT count(*) FROM %s WHERE ctid::text = ANY (%L)', tbl, ids) INTO n;
  RETURN n;
EXCEPTION WHEN insufficient_privilege THEN RETURN 0;
END $$;

-- Makes a row for each firm in one registered table or bucket, then as every caller: reads it, counts it, tries to change it,
-- to delete it, to insert into the firm's records and (for a member) to move the firm's own row to the other firm. Only a current
-- member of the row's own firm may read it. Only an explicit refusal counts as safe: no row matched, or insufficient privilege;
-- any other error (a foreign key, a unique index) was raised after row security let the statement through, so it is a problem.
-- Nothing is left behind. Returns what is wrong, or NULL; sets ran when the probe reached its end.
CREATE FUNCTION pg_temp.probe_firm(p_src text, p_make text, p_member_reads boolean, p_firm_a_only boolean, p_foreign_insert text, p_move_to text,
  OUT problems text, OUT ran boolean)
LANGUAGE plpgsql AS $$
DECLARE
  tbl text := pg_temp.src_table(p_src);
  need text := p_make || COALESCE(p_foreign_insert, '') || COALESCE(p_move_to, '');
  ctx_of jsonb := '{}';
  rows_of jsonb := '{}';
  f text;
  o text;
  who text;
  side text;
  ids text[];
  one text[];
  res text;
  firm_name text;
  other_name text;
BEGIN
  problems := '';
  ran := false;
  BEGIN
    FOREACH f IN ARRAY ARRAY['a', 'b'] LOOP
      IF f = 'b' AND p_firm_a_only THEN CONTINUE; END IF;
      ctx_of := ctx_of || jsonb_build_object(f, pg_temp.make_ctx(need, f));
      rows_of := rows_of || jsonb_build_object(f, pg_temp.make_row(p_make, ctx_of -> f));
    END LOOP;
    FOREACH who IN ARRAY pg_temp.matrix_callers() LOOP
      CONTINUE WHEN who = 'service';
      side := pg_temp.member_of(who);
      PERFORM pg_temp.become(who);
      ids := pg_temp.row_ids(p_src);
      FOREACH f IN ARRAY ARRAY['a', 'b'] LOOP
        CONTINUE WHEN f = 'b' AND p_firm_a_only;
        firm_name := CASE f WHEN 'a' THEN 'first' ELSE 'second' END;
        one := ARRAY[rows_of ->> f];
        IF f IS DISTINCT FROM side THEN
          IF (rows_of ->> f) = ANY (ids) THEN problems := problems || format(E'\n    %s reads a row of the %s firm', who, firm_name); END IF;
          IF pg_temp.count_ids(tbl, one) <> 0 THEN problems := problems || format(E'\n    %s counts a row of the %s firm', who, firm_name); END IF;
          -- Changing and deleting name no row: a WHERE on a column would also invoke the read rule, which hides rows from a
          -- caller whose write rule is open. The statements run over the whole table and the row must come out untouched.
          res := pg_temp.touches(format('UPDATE %s SET %s', tbl, pg_temp.fill(p_move_to, ctx_of -> f, true)), tbl, one);
          IF res = 'untouched' OR res = '42501' THEN NULL;
          ELSIF res = 'touched' THEN problems := problems || format(E'\n    %s changes a row of the %s firm', who, firm_name);
          ELSE problems := problems || format(E'\n    %s''s change of a row of the %s firm raised %s rather than being refused', who, firm_name, res); END IF;
          res := pg_temp.touches(format('DELETE FROM %s', tbl), tbl, one);
          IF res = 'untouched' OR res = '42501' THEN NULL;
          ELSIF res = 'touched' THEN problems := problems || format(E'\n    %s deletes a row of the %s firm', who, firm_name);
          ELSE problems := problems || format(E'\n    %s''s delete of a row of the %s firm raised %s rather than being refused', who, firm_name, res); END IF;
          -- A member taking another firm's row for their own firm: the same write, with their firm's context.
          IF side IS NOT NULL AND ctx_of ? side THEN
            res := pg_temp.touches(format('UPDATE %s SET %s', tbl, pg_temp.fill(p_move_to, ctx_of -> side, true)), tbl, one);
            IF res = 'untouched' OR res = '42501' THEN NULL;
            ELSIF res = 'touched' THEN problems := problems || format(E'\n    %s takes a row of the %s firm for their own', who, firm_name);
            ELSE problems := problems || format(E'\n    %s''s taking of a row of the %s firm for their own raised %s rather than being refused', who, firm_name, res); END IF;
          END IF;
          -- A row put into the firm's records: the insert must be refused by privilege or row security, never run.
          res := pg_temp.attempt(pg_temp.fill(p_foreign_insert, ctx_of -> f, true));
          IF res = '42501' THEN NULL;
          ELSIF res LIKE 'rows:%' THEN problems := problems || format(E'\n    %s inserts into the %s firm''s records', who, firm_name);
          ELSE problems := problems || format(E'\n    %s''s insert into the %s firm''s records raised %s rather than being refused', who, firm_name, res); END IF;
        ELSE
          IF p_member_reads AND NOT (rows_of ->> f) = ANY (ids) THEN
            -- A positive control: a rule that shows a firm's rows to nobody would pass every check above.
            problems := problems || format(E'\n    %s, a member of the %s firm, cannot read its row', who, firm_name);
          END IF;
          -- A member moving their firm's own row onto the other firm: the new row must be refused too.
          o := CASE f WHEN 'a' THEN 'b' ELSE 'a' END;
          IF ctx_of ? o THEN
            other_name := CASE o WHEN 'a' THEN 'first' ELSE 'second' END;
            res := pg_temp.touches(format('UPDATE %s SET %s', tbl, pg_temp.fill(p_move_to, ctx_of -> o, true)), tbl, one);
            IF res = 'untouched' OR res = '42501' THEN NULL;
            ELSIF res = 'touched' THEN problems := problems || format(E'\n    %s moves a row of the %s firm to the %s firm', who, firm_name, other_name);
            ELSE problems := problems || format(E'\n    %s''s move of a row of the %s firm to the %s firm raised %s rather than being refused', who, firm_name, other_name, res); END IF;
          END IF;
        END IF;
      END LOOP;
      RESET ROLE;
    END LOOP;
    RAISE EXCEPTION USING ERRCODE = 'ZZ998', MESSAGE = 'probe finished; roll its rows back';
  EXCEPTION
    WHEN SQLSTATE 'ZZ998' THEN ran := true;
    WHEN OTHERS THEN problems := problems || format(E'\n    the probe could not run: %s', SQLERRM);
  END;
  RESET ROLE;
  problems := NULLIF(problems, '');
END $$;

-- Everything wrong with how the database separates firms, one per line, or NULL. It registers nothing itself: it checks
-- the registry against the catalogue, then runs the probe of every firm table and bucket.
CREATE FUNCTION pg_temp.isolation_gaps() RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  gaps text := '';
  c record;
  r record;
  pr record;
  holds_firm_data boolean;
BEGIN
  DELETE FROM probe_ran;
  -- Every public table and every bucket is registered, and nothing registered is gone.
  FOR c IN SELECT cl.oid, cl.relname FROM pg_class cl WHERE cl.relnamespace = 'public'::regnamespace AND cl.relkind IN ('r', 'p') ORDER BY cl.relname LOOP
    IF NOT EXISTS (SELECT 1 FROM registry WHERE src = 'public.' || c.relname) THEN
      gaps := gaps || format(E'\n  public.%s is not in the registry: say whether it holds a firm''s data, and if so how to make a row of it', c.relname);
    END IF;
  END LOOP;
  FOR c IN SELECT b.id FROM storage.buckets b ORDER BY b.id LOOP
    IF NOT EXISTS (SELECT 1 FROM registry WHERE src = format('storage.objects WHERE bucket_id = %L', c.id)) THEN
      gaps := gaps || format(E'\n  bucket %s is not in the registry: say whether it holds a firm''s files, and if so how to make one', c.id);
    END IF;
  END LOOP;
  FOR r IN SELECT * FROM registry ORDER BY src LOOP
    IF r.src LIKE 'public.%' AND NOT EXISTS (SELECT 1 FROM pg_class cl WHERE cl.relnamespace = 'public'::regnamespace AND cl.relkind IN ('r', 'p') AND 'public.' || cl.relname = pg_temp.src_table(r.src)) THEN
      gaps := gaps || format(E'\n  %s is in the registry but there is no such table', r.src);
      CONTINUE;
    END IF;
    IF r.src LIKE 'storage.objects%' AND NOT EXISTS (SELECT 1 FROM storage.buckets b WHERE format('storage.objects WHERE bucket_id = %L', b.id) = r.src) THEN
      gaps := gaps || format(E'\n  %s is in the registry but there is no such bucket', r.src);
      CONTINUE;
    END IF;
    IF r.scope = 'firm' THEN
      IF r.make_row IS NULL THEN
        gaps := gaps || format(E'\n  %s holds a firm''s data and has no way to make a row, so no probe', r.src);
        CONTINUE;
      END IF;
      IF COALESCE(r.foreign_insert, CASE WHEN r.make_row ~* '^\s*INSERT' THEN r.make_row END) IS NULL THEN
        gaps := gaps || format(E'\n  %s has no way to insert into a firm''s records as someone else, so its writes are not probed', r.src);
        CONTINUE;
      END IF;
      IF r.move_to IS NULL THEN
        gaps := gaps || format(E'\n  %s has no way to move a row to another firm, so its updates are not probed', r.src);
        CONTINUE;
      END IF;
      SELECT * INTO pr FROM pg_temp.probe_firm(r.src, r.make_row, r.member_reads, r.firm_a_only,
        COALESCE(r.foreign_insert, regexp_replace(r.make_row, '\s+RETURNING\s+ctid::text\s*$', '', 'i')), r.move_to);
      INSERT INTO probe_ran VALUES (r.src, pr.ran, pr.problems);
      IF pr.ran AND pr.problems IS NOT NULL THEN gaps := gaps || format(E'\n  %s is open across firms:%s', r.src, pr.problems); END IF;
    ELSIF r.scope = 'closed' AND r.src LIKE 'public.%' THEN
      IF EXISTS (SELECT 1 FROM pg_policies p WHERE p.schemaname = 'public' AND p.tablename = substr(r.src, 8)) THEN
        gaps := gaps || format(E'\n  %s is declared closed but has a policy', r.src);
      END IF;
    ELSIF r.scope IN ('platform', 'own') AND r.src LIKE 'public.%' THEN
      holds_firm_data := EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = r.src::regclass AND a.attnum > 0 AND NOT a.attisdropped
                                   AND a.attname IN ('firm_id', 'session_id', 'quote_request_id'));
      IF holds_firm_data AND NOT r.names_intakes THEN
        gaps := gaps || format(E'\n  %s has a firm_id, session_id or quote_request_id column but is declared %s', r.src, r.scope);
      END IF;
    END IF;
  END LOOP;
  -- A firm table whose probe did not run fails, whatever else is true.
  FOR r IN SELECT g.src, p.detail FROM registry g LEFT JOIN probe_ran p ON p.src = g.src
           WHERE g.scope = 'firm' AND g.make_row IS NOT NULL AND p.ran IS NOT TRUE LOOP
    gaps := gaps || format(E'\n  %s: no probe ran%s', r.src, COALESCE(E'\n  ' || r.detail, ''));
  END LOOP;
  RETURN NULLIF(gaps, '');
END $$;

-- ---------- 5j. the probe at a firm's address (CRM-S1.1b, D-40) ----------
-- The probe above also runs as callers at an address: a caller named `<who>_at_a` or `<who>_at_b` is that caller with the request
-- made at the first or second firm's address. Each firm's members at their own address and at the other's, the member of both
-- firms (`dual`, from 4j) at each, and a platform admin at one. At an address a caller is that firm's member only if they are one,
-- and no other firm's, so a member of either firm at the other's address must read, count, change and delete nothing of either
-- firm's, and the member of both reads only the address's firm. The member of both with no address reads both by design
-- (one_firm_at_a_time.sql), so is not a caller here. The plain helpers are renamed and wrapped, so nothing above changes.
INSERT INTO public.firm_memberships (firm_id, user_id, role) VALUES (pg_temp.id('firm_a'), pg_temp.id('dual'), 'agent'), (pg_temp.id('firm_b'), pg_temp.id('dual'), 'agent');

ALTER FUNCTION pg_temp.become(text) RENAME TO become_plain;
CREATE FUNCTION pg_temp.become(who text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  at text := substring(who FROM '_at_([ab])$');
  address text;
BEGIN
  RESET ROLE;
  address := (SELECT f.address FROM public.firms f WHERE f.id = pg_temp.id('firm_' || at));
  PERFORM pg_temp.become_plain(regexp_replace(who, '_at_[ab]$', ''));
  PERFORM set_config('request.headers',
    CASE WHEN at IS NULL THEN '' ELSE jsonb_build_object('accept', 'application/json', 'x-firm-address', address)::text END, false);
END $$;

ALTER FUNCTION pg_temp.member_of(text) RENAME TO member_of_plain;
CREATE FUNCTION pg_temp.member_of(who text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN t.at IS NULL THEN t.firms WHEN position(t.at IN COALESCE(t.firms, '')) > 0 THEN t.at END
  FROM (SELECT substring(who FROM '_at_([ab])$') AS at,
               CASE WHEN regexp_replace(who, '_at_[ab]$', '') = 'dual' THEN 'ab'
                    ELSE pg_temp.member_of_plain(regexp_replace(who, '_at_[ab]$', '')) END AS firms) t
$$;

ALTER FUNCTION pg_temp.matrix_callers() RENAME TO matrix_callers_plain;
CREATE FUNCTION pg_temp.matrix_callers() RETURNS text[] LANGUAGE sql AS $$
  SELECT pg_temp.matrix_callers_plain()
    || ARRAY['advisor_at_a', 'advisor_at_b', 'owner_b_at_b', 'owner_b_at_a', 'agent_b_at_a', 'dual_at_a', 'dual_at_b', 'platform_admin_at_a']
$$;

DO $$
DECLARE gaps text := pg_temp.isolation_gaps();
BEGIN
  IF gaps IS NOT NULL THEN RAISE EXCEPTION E'FAIL: the firms are not kept apart:%', gaps; END IF;
  RAISE NOTICE 'data_isolation: % firm tables and buckets probed with two firms', (SELECT count(*) FROM probe_ran WHERE ran);
END $$;

-- ---------- 5b2. closing a firm says what it does with every firm table (CRM-P1.7) ----------
-- A table registered above as a firm's data must be named in public.firm_closing_plan(): to be deleted when the firm closes, or kept, with the
-- reason. A story that adds a firm table (leads, accounts, contacts, opportunities, custom fields, imports, conversations) fails here until it
-- says which. And a plan line for something no longer registered is a stale line, which fails too.
CREATE FUNCTION pg_temp.closing_gaps() RETURNS text LANGUAGE sql AS $$
  SELECT nullif(concat_ws(E'\n',
    (SELECT 'registered as a firm''s data, but closing a firm neither deletes it nor lists it as kept (add a line to public.firm_closing_plan()): '
            || string_agg(r.src, ', ' ORDER BY r.src)
     FROM registry r WHERE r.scope = 'firm' AND NOT EXISTS (SELECT 1 FROM public.firm_closing_plan() p WHERE p.src = r.src)),
    (SELECT 'public.firm_closing_plan() names something that is not registered as a firm''s data: ' || string_agg(p.src, ', ' ORDER BY p.src)
     FROM public.firm_closing_plan() p WHERE NOT EXISTS (SELECT 1 FROM registry r WHERE r.scope = 'firm' AND r.src = p.src))), '')
$$;

DO $$
BEGIN
  IF pg_temp.closing_gaps() IS NOT NULL THEN RAISE EXCEPTION E'FAIL: closing a firm and the registry disagree:\n%', pg_temp.closing_gaps(); END IF;
  -- The check can fail: a firm table nobody told closing about is caught, and so is a stale line.
  INSERT INTO registry (src, scope, why) VALUES ('public.probe_new_firm_table', 'firm', 'a table a later story adds');
  IF pg_temp.closing_gaps() IS NULL OR pg_temp.closing_gaps() NOT LIKE '%probe_new_firm_table%' THEN RAISE EXCEPTION 'FAIL: a firm table closing says nothing about passes'; END IF;
  DELETE FROM registry WHERE src = 'public.probe_new_firm_table';
  DELETE FROM registry WHERE src = 'public.referral_partners';
  IF pg_temp.closing_gaps() IS NULL OR pg_temp.closing_gaps() NOT LIKE '%not registered%referral_partners%' THEN RAISE EXCEPTION 'FAIL: a stale line in the closing plan passes'; END IF;
  INSERT INTO registry (src, scope, why, make_row) VALUES ('public.referral_partners', 'firm', 'its own firm_id',
   $m$INSERT INTO public.referral_partners (firm_id, code, name, kind) VALUES ({firm}, 'probe-{tag}', 'Probe', 'accounting') RETURNING ctid::text$m$);
  UPDATE registry SET move_to = 'firm_id = {firm}' WHERE src = 'public.referral_partners';
  IF pg_temp.closing_gaps() IS NOT NULL THEN RAISE EXCEPTION E'FAIL: the registry was not put back:\n%', pg_temp.closing_gaps(); END IF;
  RAISE NOTICE 'data_isolation: closing a firm covers every firm table';
END $$;

-- ---------- 5c. the gate can fail ----------
-- Each of these is a table (or bucket) the gate must refuse, and one the gate must accept. The first two are the shapes
-- reviewers used to fool a check that read policy text: the policy mentions a firm helper, never ties it to the row read.
DO $$
DECLARE
  g text;
BEGIN
  IF pg_temp.isolation_gaps() IS NOT NULL THEN RAISE EXCEPTION E'FAIL: before the negative cases, the gate is not clean:%', pg_temp.isolation_gaps(); END IF;

  CREATE TABLE public.probe_exists_firms (id int, firm_id uuid);
  CREATE TABLE public.probe_exists_session (id int, session_id uuid);
  CREATE TABLE public.probe_second_policy (id int, session_id uuid);
  CREATE TABLE public.probe_no_maker (id int, session_id uuid);
  CREATE TABLE public.probe_shows_nobody (id int, session_id uuid);
  CREATE TABLE public.probe_unregistered (id int, session_id uuid);
  CREATE TABLE public.probe_bad_maker (id int, session_id uuid);
  CREATE TABLE public.probe_fine (id int, session_id uuid);
  CREATE TABLE public.probe_empty_maker (id int, session_id uuid);
  CREATE TABLE public.probe_platform (id int, firm_id uuid);
  CREATE TABLE public.probe_closed (id int);
  CREATE TABLE public.probe_insert_open (id int, session_id uuid);
  CREATE TABLE public.probe_update_open (id int, session_id uuid);
  CREATE TABLE public.probe_takeover (id int, session_id uuid);
  CREATE TABLE public.probe_delete_fk (id int PRIMARY KEY, session_id uuid);
  CREATE TABLE public.probe_delete_fk_child (id int, parent_id int REFERENCES public.probe_delete_fk (id));
  ALTER TABLE public.probe_exists_firms ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.probe_exists_session ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.probe_second_policy ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.probe_no_maker ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.probe_shows_nobody ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.probe_unregistered ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.probe_bad_maker ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.probe_fine ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.probe_empty_maker ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.probe_platform ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.probe_closed ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.probe_insert_open ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.probe_update_open ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.probe_takeover ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.probe_delete_fk ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.probe_delete_fk_child ENABLE ROW LEVEL SECURITY;
  GRANT ALL ON public.probe_takeover, public.probe_empty_maker, public.probe_insert_open, public.probe_update_open, public.probe_delete_fk, public.probe_delete_fk_child TO anon, authenticated;
  GRANT ALL ON public.probe_exists_firms, public.probe_exists_session, public.probe_second_policy, public.probe_no_maker,
    public.probe_shows_nobody, public.probe_bad_maker, public.probe_unregistered, public.probe_fine TO anon, authenticated;
  -- Any member of any firm reads every firm's rows: the helper is asked about firms the caller can see, not about the row.
  CREATE POLICY p ON public.probe_exists_firms FOR ALL TO authenticated
    USING (EXISTS (SELECT 1 FROM firms f WHERE is_firm_member(f.id)));
  -- The same through the intakes the caller can see.
  CREATE POLICY p ON public.probe_exists_session FOR ALL TO authenticated
    USING (EXISTS (SELECT 1 FROM chamber_sessions s WHERE intake_in_my_firm(s.id)));
  -- One policy is tied to the row; a second, permissive one opens the table to anyone with a session on it.
  CREATE POLICY p_read ON public.probe_second_policy FOR ALL TO authenticated USING (intake_in_my_firm(session_id));
  CREATE POLICY p_extra ON public.probe_second_policy FOR ALL TO authenticated USING (session_id IS NOT NULL);
  CREATE POLICY p ON public.probe_no_maker FOR ALL TO authenticated USING (intake_in_my_firm(session_id));
  -- A rule that shows a firm's rows to no one passes every check that the other firm sees nothing; the positive control catches it.
  CREATE POLICY p ON public.probe_shows_nobody FOR ALL TO authenticated USING (false);
  CREATE POLICY p ON public.probe_unregistered FOR ALL TO authenticated USING (true);
  CREATE POLICY p ON public.probe_bad_maker FOR ALL TO authenticated USING (intake_in_my_firm(session_id));
  -- What the real schema does: the helper is given the row's own column.
  CREATE POLICY p ON public.probe_fine FOR ALL TO authenticated USING (intake_in_my_firm(session_id));
  -- A maker that finds no row: the probe never had a row to test, so it did not run.
  CREATE POLICY p ON public.probe_empty_maker FOR ALL TO authenticated USING (true);
  CREATE POLICY p ON public.probe_platform FOR ALL TO authenticated USING (true);
  CREATE POLICY p ON public.probe_closed FOR ALL TO authenticated USING (true);
  -- Reads are tied to the row; a caller can still put a row into another firm's records.
  CREATE POLICY p_read ON public.probe_insert_open FOR SELECT TO authenticated USING (intake_in_my_firm(session_id));
  CREATE POLICY p_ins ON public.probe_insert_open FOR INSERT TO authenticated WITH CHECK (true);
  -- The new row of an update must pass the read policy too, so a rule that lets a member move a row to another firm is one whose
  -- read policy shows it there: both are open here, and the probe must name the move as well as the read.
  CREATE POLICY p_read ON public.probe_update_open FOR SELECT TO authenticated USING (true);
  CREATE POLICY p_upd ON public.probe_update_open FOR UPDATE TO authenticated USING (intake_in_my_firm(session_id)) WITH CHECK (true);
  -- Reads are tied to the row, and so is the new row of an update; but any member may update any firm's row, so a member can
  -- take another firm's row for their own firm.
  CREATE POLICY p_read ON public.probe_takeover FOR SELECT TO authenticated USING (intake_in_my_firm(session_id));
  CREATE POLICY p_upd ON public.probe_takeover FOR UPDATE TO authenticated USING (true) WITH CHECK (intake_in_my_firm(session_id));
  -- Anyone may delete the row, but another table's foreign key stops it: that error is not a refusal by row security, and
  -- must not be read as one.
  CREATE POLICY p ON public.probe_delete_fk FOR ALL TO authenticated USING (true);
  INSERT INTO registry (src, scope, why, make_row) VALUES
    ('public.probe_empty_maker', 'firm', 'probe', $m$SELECT ctid::text FROM public.probe_empty_maker WHERE session_id = {intake}$m$),
    ('public.probe_takeover', 'firm', 'probe', $m$INSERT INTO public.probe_takeover (id, session_id) VALUES (1, {intake}) RETURNING ctid::text$m$),
    ('public.probe_insert_open', 'firm', 'probe', $m$INSERT INTO public.probe_insert_open (id, session_id) VALUES (1, {intake}) RETURNING ctid::text$m$),
    ('public.probe_update_open', 'firm', 'probe', $m$INSERT INTO public.probe_update_open (id, session_id) VALUES (1, {intake}) RETURNING ctid::text$m$),
    ('public.probe_delete_fk', 'firm', 'probe',
     $m$WITH p AS (INSERT INTO public.probe_delete_fk (id, session_id) VALUES (abs(hashtext('{tag}')), {intake}) RETURNING id, ctid::text AS c),
        k AS (INSERT INTO public.probe_delete_fk_child (id, parent_id) SELECT 1, id FROM p) SELECT c FROM p$m$),
    ('public.probe_exists_firms', 'firm', 'probe', $m$INSERT INTO public.probe_exists_firms (id, firm_id) VALUES (1, {firm}) RETURNING ctid::text$m$),
    ('public.probe_exists_session', 'firm', 'probe', $m$INSERT INTO public.probe_exists_session (id, session_id) VALUES (1, {intake}) RETURNING ctid::text$m$),
    ('public.probe_second_policy', 'firm', 'probe', $m$INSERT INTO public.probe_second_policy (id, session_id) VALUES (1, {intake}) RETURNING ctid::text$m$),
    ('public.probe_no_maker', 'firm', 'probe', NULL),
    -- Its way to make a row fails (no such column), so the probe never ran: that fails the gate, not passes it.
    ('public.probe_bad_maker', 'firm', 'probe', $m$INSERT INTO public.probe_bad_maker (id, nothing) VALUES (1, {intake}) RETURNING ctid::text$m$),
    ('public.probe_shows_nobody', 'firm', 'probe', $m$INSERT INTO public.probe_shows_nobody (id, session_id) VALUES (1, {intake}) RETURNING ctid::text$m$),
    ('public.probe_fine', 'firm', 'probe', $m$INSERT INTO public.probe_fine (id, session_id) VALUES (1, {intake}) RETURNING ctid::text$m$);
  -- A firm_id column on a table registered as platform-wide, and a policy on one registered as closed.
  INSERT INTO registry (src, scope, why) VALUES ('public.probe_platform', 'platform', 'probe'), ('public.probe_closed', 'closed', 'probe'),
    ('public.probe_delete_fk_child', 'closed', 'probe');
  -- How the probe writes into each, and moves a row of each to the other firm.
  UPDATE registry SET move_to = 'session_id = {intake}' WHERE src LIKE 'public.probe\_%' AND src NOT IN ('public.probe_exists_firms', 'public.probe_platform', 'public.probe_closed', 'public.probe_delete_fk_child');
  UPDATE registry SET move_to = 'firm_id = {firm}' WHERE src = 'public.probe_exists_firms';
  UPDATE registry SET foreign_insert = $m$INSERT INTO public.probe_delete_fk (id, session_id) VALUES (abs(hashtext('{tag}')), {intake})$m$ WHERE src = 'public.probe_delete_fk';
  UPDATE registry SET foreign_insert = $m$INSERT INTO public.probe_empty_maker (id, session_id) VALUES (1, {intake})$m$ WHERE src = 'public.probe_empty_maker';
  g := pg_temp.isolation_gaps();
  IF g IS NULL
     -- Each case is matched on its own table's whole gap, so a probe that did not run cannot satisfy it.
     OR g NOT LIKE '%public.probe_exists_firms is open across firms:%agent_b reads a row of the first firm%'
     OR g NOT LIKE '%public.probe_exists_session is open across firms:%agent_b reads a row of the first firm%'
     OR g NOT LIKE '%public.probe_second_policy is open across firms:%agent_b reads a row of the first firm%'
     OR g NOT LIKE '%probe_no_maker holds a firm''s data and has no way to make a row%'
     OR g NOT LIKE '%probe_bad_maker: no probe ran%'
     OR g NOT LIKE '%probe_empty_maker: no probe ran%'
     OR g NOT LIKE '%public.probe_insert_open is open across firms:%agent_b inserts into the first firm''s records%'
     OR g NOT LIKE '%public.probe_update_open is open across firms:%agent_b moves a row of the second firm to the first firm%'
     OR g NOT LIKE '%public.probe_takeover is open across firms:%agent_b takes a row of the first firm for their own%'
     OR g NOT LIKE '%public.probe_delete_fk is open across firms:%advisor''s delete of a row of the second firm raised 23503 rather than being refused%'
     OR g NOT LIKE '%public.probe_platform has a firm_id, session_id or quote_request_id column but is declared platform%'
     OR g NOT LIKE '%public.probe_closed is declared closed but has a policy%'
     OR g NOT LIKE '%public.probe_shows_nobody is open across firms:%advisor, a member of the first firm, cannot read its row%'
     OR g NOT LIKE '%public.probe_exists_firms is open across firms:%advisor reads a row of the second firm%advisor counts a row of the second firm%advisor changes a row of the second firm%advisor deletes a row of the second firm%'
     OR g NOT LIKE '%platform_admin reads a row of the first firm%'
     OR g NOT LIKE '%former_agent reads a row of the first firm%'
     OR g NOT LIKE '%prospect_a reads a row of the first firm%'
     OR g NOT LIKE '%probe_unregistered%'
     OR g LIKE '%probe_fine%' THEN
    RAISE EXCEPTION E'FAIL: the gate did not name exactly the open, unprobed and unregistered tables:%', g;
  END IF;
  -- Each alone makes it fail.
  DELETE FROM registry WHERE src IN ('public.probe_exists_session', 'public.probe_second_policy', 'public.probe_no_maker', 'public.probe_shows_nobody', 'public.probe_bad_maker',
    'public.probe_empty_maker', 'public.probe_insert_open', 'public.probe_update_open', 'public.probe_takeover', 'public.probe_delete_fk', 'public.probe_delete_fk_child', 'public.probe_platform', 'public.probe_closed');
  DROP TABLE public.probe_exists_session, public.probe_second_policy, public.probe_no_maker, public.probe_shows_nobody, public.probe_bad_maker, public.probe_unregistered,
    public.probe_empty_maker, public.probe_insert_open, public.probe_update_open, public.probe_takeover, public.probe_delete_fk_child, public.probe_delete_fk, public.probe_platform, public.probe_closed;
  g := pg_temp.isolation_gaps();
  IF g IS NULL OR g NOT LIKE '%probe_exists_firms%' OR g LIKE '%probe_fine%' THEN RAISE EXCEPTION E'FAIL: the gate passed a policy that asks is_firm_member about the firms the caller can see:%', g; END IF;
  DELETE FROM registry WHERE src = 'public.probe_exists_firms';
  DROP TABLE public.probe_exists_firms;
  IF pg_temp.isolation_gaps() IS NOT NULL THEN RAISE EXCEPTION E'FAIL: the gate flags a table that ties the helper to its row:%', pg_temp.isolation_gaps(); END IF;
  -- A bucket that isn't registered, and a registered one that is gone.
  INSERT INTO storage.buckets (id, name, public) VALUES ('probe-bucket', 'probe-bucket', false);
  g := pg_temp.isolation_gaps();
  IF g IS NULL OR g NOT LIKE '%probe-bucket%' THEN RAISE EXCEPTION E'FAIL: the gate passed a bucket that is not registered:%', g; END IF;
  DELETE FROM storage.buckets WHERE id = 'probe-bucket';
  INSERT INTO registry (src, scope, why) VALUES ('public.probe_gone', 'platform', 'probe');
  g := pg_temp.isolation_gaps();
  IF g IS NULL OR g NOT LIKE '%probe_gone%' THEN RAISE EXCEPTION E'FAIL: the gate passed a registered table that does not exist:%', g; END IF;
  DELETE FROM registry WHERE src = 'public.probe_gone';
  -- A probe that did not run is a failure too.
  DELETE FROM registry WHERE src = 'public.probe_fine';
  DROP TABLE public.probe_fine;
  IF pg_temp.isolation_gaps() IS NOT NULL THEN RAISE EXCEPTION E'FAIL: the probes were left behind:%', pg_temp.isolation_gaps(); END IF;
  RAISE NOTICE 'data_isolation: the gate fails on the open, unprobed and unregistered tables it should';
END $$;

-- ---------- 5d. every privileged function says what it does with a firm's data (CRM-P2.1b) ----------
-- Every function in public that runs as its owner (SECURITY DEFINER) or that anon or authenticated can execute is registered here,
-- by name, with what it does with a firm's data. The catalogue (pg_proc and the privileges, never a function's text) is compared
-- with the registry, so a new privileged function that isn't registered fails the build, as a new table does (5a):
--   firm_scoped   reads or changes a firm's data on behalf of a person. It carries a two-firm probe in part 4e (fprobe): a member of
--                 the other firm, a platform admin, a former member and a non-member get none of the firm's rows and change none,
--                 by id and by listing
--   platform_wide by design: the same for every firm, kept by platform admins, or about no firm's data (the reason says which)
--   own           a person's own rows, or an answer about the caller only (what row security policies ask as the caller)
--   public        a constant, a pure check, or a name or word that shows no one's data
--   service_only  not executable by anon or authenticated: the service role's work (the scheduled jobs, the edge functions), or a
--                 helper the firm-scoped functions above call
--   trigger       a trigger function, not executable by anon or authenticated
--   deferred      not yet scoped to a firm, by the story named in `story`
-- Names are unique in public (an overloaded name must be registered by signature, which this check refuses until the registry says so).
CREATE TEMP TABLE fn_class (
  fn text PRIMARY KEY,
  class text NOT NULL CHECK (class IN ('firm_scoped', 'platform_wide', 'own', 'public', 'service_only', 'trigger', 'deferred')),
  story text,
  why text NOT NULL
);
GRANT SELECT ON fn_class TO anon, authenticated, service_role;

INSERT INTO fn_class (fn, class, why)
SELECT unnest(ARRAY[
  'advisor_add_quote_request_note', 'advisor_correct_quote_request_note', 'advisor_email_problems', 'advisor_intake_funnel', 'advisor_question_fields',
  'advisor_intake_sources', 'advisor_list_outbox_events', 'advisor_list_submissions', 'advisor_note_underwriter_question',
  'advisor_add_referral_partner', 'advisor_update_referral_partner',
  'advisor_open_quote_request_thread', 'advisor_outbox_summary', 'advisor_record_quote_send', 'advisor_reissue_quote_request_address',
  'advisor_request_information', 'advisor_requeue_outbox_event', 'advisor_set_quote_request_status', 'advisor_ask_about_question', 'advisor_decide_reply_suggestion', 'advisor_update_quote_request', 'record_quote', 'attach_quote_document', 'start_quote_document_upload', 'record_manuscript_version',
  'request_intake_deletion', 'retention_review_due', 'retry_intake_deletion', 'review_submission_field', 'revoke_chamber_session',
  'session_verified_fields', 'set_submission_needs_action', 'set_submission_status'
]), 'firm_scoped', 'an advisor''s or admin''s read or change of a firm''s submissions, quote requests, outbox or records: the caller''s own firm only (4e)';
INSERT INTO fn_class (fn, class, why) VALUES
  ('issue_bundle_link', 'firm_scoped', 'a current member of the quote request''s firm issues its bundle link; the same refusal for another firm''s quote request as for one that does not exist (4e; supabase/tests/bundle_links.sql)'),
  ('revoke_bundle_link', 'firm_scoped', 'a current member of the quote request''s firm revokes its link; the same refusal for another firm''s quote request as for one that does not exist (4e)'),
  ('send_to_peo', 'firm_scoped', 'a current member of the intake''s firm, with a connected mailbox, sends its bundle to a PEO the employer authorized (M-2.1); the same refusal for another firm''s intake as for one that does not exist (4e; supabase/tests/peo_send.sql)'),
  ('send_peo_update', 'firm_scoped', 'a current member of the intake''s firm sends a PEO holding an older version the newer one, through send_to_peo and every check of it (M-2.3); the same refusal for another firm''s intake as for one that does not exist (4e; supabase/tests/peo_update.sql)'),
  ('attach_peo_link', 'firm_scoped', 'the advisor who wrote a message to a PEO joins its bundle link to it; the same refusal for another firm''s message as for one that does not exist (4e)'),
  ('peo_send_context', 'firm_scoped', 'a current member of the intake''s firm reads their own mailbox, the PEO''s contacts and the reply address for the composer; PT404 for another firm''s intake (4e)'),
  ('follow_up_peo', 'firm_scoped', 'a current member of the quote request''s firm, with a connected mailbox, follows up with a PEO the employer authorized (M-2.4); the same refusal for another firm''s quote request as for one that does not exist (4e; supabase/tests/follow_up_and_withdraw.sql)'),
  ('withdraw_from_peo', 'firm_scoped', 'a current member of the quote request''s firm, with a connected mailbox, withdraws it from its PEO (M-2.4); the same refusal for another firm''s quote request as for one that does not exist (4e)'),
  ('close_submission_and_withdraw', 'firm_scoped', 'a current member of the intake''s firm marks it Won, Lost or Archived through set_submission_status and sends the PEOs still open one withdrawal (M-2.4); another firm''s intake is refused as one that does not exist (4e)'),
  ('record_peo_thread_message', 'service_only', 'records a follow-up or withdrawal on a PEO''s thread, inside follow_up_peo, withdraw_from_peo and close_submission_and_withdraw, which check first; no API role can call it'),
  ('peo_registered_elsewhere', 'firm_scoped', 'a current advisor of the intake''s firm reads the PEOs another firm registered the same employer with, and when, never which firm (Q-2.2); PT404 for another firm''s intake, so no firm asks about an employer it doesn''t hold (4e; supabase/tests/peo_registrations.sql)'),
  ('peo_registration_statement', 'firm_scoped', 'a current member of the firm reads its own registrations, never another firm''s; refuses a support session (4e; supabase/tests/peo_registrations.sql)'),
  ('register_peo_send', 'service_only', 'the send''s own writer of its registration, called inside send_to_peo; no API role can call it'),
  ('claim_peo_mail', 'service_only', 'the send-mail function claims PEO messages whose link has joined them, with the token; no API role can call it'),
  ('complete_peo_mail', 'service_only', 'the send-mail function records a sent PEO message, for the attempt that holds its claim; no API role can call it'),
  ('fail_peo_mail', 'service_only', 'the send-mail function records a failed attempt at a PEO message, retried or final; no API role can call it'),
  ('peo_mail_ended', 'trigger', 'a PEO message whose outbox event died by another path (the reaper) is marked failed as uncertain, inside that write'),
  ('peo_mail_requeued', 'trigger', 'the Outbox page''s retry of a dead PEO message puts the message back in the queue, inside that write'),
  ('bundle_link_folder_in_my_firm', 'own', 'storage policy helper: whether a bundle link file''s folder is a quote request of a firm the caller belongs to'),
  ('bundle_link_folder_read_only', 'own', 'storage policy helper: whether that quote request''s firm is closing'),
  ('bundle_link_open', 'service_only', 'the bundle-link edge function opens a link by its token''s hash: no API role but the service role can call it (supabase/tests/bundle_links.sql)'),
  ('bundle_link_file', 'service_only', 'the bundle-link edge function finds a live link''s file and logs the download: the service role only'),
  ('bundle_link_can_answer', 'service_only', 'the bundle-link edge function asks whether a live link takes an answer: the service role only (R-1.1)'),
  ('bundle_link_answer', 'service_only', 'the bundle-link edge function records a PEO''s answer on its own quote request''s thread: the service role only (R-1.1)'),
  ('bundle_link_for_answer', 'service_only', 'the live link behind a token''s hash, for the two functions above; no API role can call it'),
  ('bundle_link_answers_today', 'service_only', 'the day''s count of answers, for the two functions above; no API role can call it'),
  ('bundle_link_revoke', 'service_only', 'what M-1.1, M-2.3 and M-2.4 call inside their own guarded write: no API role can call it'),
  ('bundle_link_address_refused', 'service_only', 'the guessing limit, asked by the two functions above; no API role can call it'),
  ('bundle_link_miss', 'service_only', 'counts a guess that missed, for the two functions above; no API role can call it'),
  ('log_bundle_link_change', 'trigger', 'a trigger function: a link issued or revoked is on its quote request''s timeline'),
  ('invite_member', 'firm_scoped', 'a current owner of the firm invites an email with a role; refused for every other caller, another firm''s owner and a platform admin included (4e; supabase/tests/firm_invitations.sql)'),
  ('remove_member', 'firm_scoped', 'a current owner of the firm ends a member''s membership now; refused for every other caller, another firm''s owner and a platform admin included (4e; supabase/tests/firm_members.sql)'),
  ('suspend_member', 'firm_scoped', 'a current owner of the firm suspends a member; refused for every other caller (4e; supabase/tests/firm_members.sql)'),
  ('lift_member_suspension', 'firm_scoped', 'a current owner of the firm lifts a suspension; refused for every other caller, the suspended person included (4e; supabase/tests/firm_members.sql)'),
  ('firm_members', 'firm_scoped', 'a current owner reads their own firm''s current and suspended members; 42501 for every other caller (4e; supabase/tests/firm_members.sql)'),
  ('resend_invitation', 'firm_scoped', 'a current owner of the invitation''s firm sends it again with a new link; the same refusal for another firm''s invitation as for one that does not exist (4e)'),
  ('cancel_invitation', 'firm_scoped', 'a current owner of the invitation''s firm withdraws it; the same refusal for another firm''s invitation as for one that does not exist (4e)'),
  ('firm_pending_invitations', 'firm_scoped', 'a current owner reads their own firm''s pending invitations, never the token''s hash; refused for every other caller (4e)'),
  ('add_firm_organisation', 'firm_scoped', 'a current owner of the firm lists a Google domain or Microsoft tenant; refused for every other caller, a platform admin and another firm''s owner included (4e; supabase/tests/join_by_organisation.sql)'),
  ('firm_organisations', 'firm_scoped', 'a current owner reads their own firm''s listed organisations; 42501 for every other caller (4e)'),
  ('remove_firm_organisation', 'firm_scoped', 'a current owner of the listing''s firm removes it; the same refusal for another firm''s listing as for one that does not exist (4e)'),
  ('firm_join_requests', 'firm_scoped', 'a current owner reads their own firm''s open requests to join, with the person''s email; 42501 for every other caller (4e)'),
  ('approve_join_request', 'firm_scoped', 'a current owner of the request''s firm approves it with a role and the person becomes a member; the same refusal for another firm''s request as for one that does not exist (4e)'),
  ('decline_join_request', 'firm_scoped', 'a current owner of the request''s firm declines it; the same refusal for another firm''s request as for one that does not exist (4e)');

-- ---- CRM-S3.1b with S3.4b: column choices and saved views (20261117120000; supabase/tests/table_settings.sql) ----
INSERT INTO fn_class (fn, class, why) VALUES
  ('list_saved_views', 'firm_scoped', 'a current member lists their own and the firm''s shared views of a table; 42501 for anyone else (4e)'),
  ('save_view', 'firm_scoped', 'a current member saves a private view of their own in that firm; 42501 for anyone else (4e)'),
  ('rename_saved_view', 'firm_scoped', 'the saver renames their own view; the same refusal for a view the caller may not read as for one that does not exist (4e)'),
  ('change_saved_view', 'firm_scoped', 'the saver changes their own view; the same refusal for a view the caller may not read as for one that does not exist (4e)'),
  ('delete_saved_view', 'firm_scoped', 'the saver deletes their own view; the same refusal for a view the caller may not read as for one that does not exist (4e)'),
  ('share_saved_view', 'firm_scoped', 'a current owner shares a view they saved; refused for every other caller (4e)'),
  ('unshare_saved_view', 'firm_scoped', 'a current owner stops sharing a shared view of their firm; refused for every other caller (4e)'),
  ('my_table_columns', 'firm_scoped', 'a current member reads their own columns for a table or a view they may read; 42501 for anyone else (4e)'),
  ('set_my_table_columns', 'firm_scoped', 'a current member keeps their own columns for a table or a view they may read; 42501 for anyone else (4e)');

-- CRM-S5.2 (20261118130000_record_history.sql; supabase/tests/record_history.sql).
INSERT INTO fn_class (fn, class, why) VALUES
  ('export_rows', 'firm_scoped', 'a current member of the firm takes a listed table''s rows that they may see, and the export is recorded in the same step; a support session is refused first, every other caller who is not a member of that firm at this address is refused, and a whole table asks for a fresh sign-in (4e; supabase/tests/export.sql)'),
  ('record_history_list', 'firm_scoped', 'a current member reads the history of a record of their own firm that they may see; the same refusal for another firm''s record as for one that does not exist (4e)'),
  ('record_history_capture', 'trigger', 'writes a tracked record''s creation and each change of a field the trigger was told to track, inside the write that made it; no API role can run it or write the table'),
  ('record_history_can_see', 'service_only', 'whether the caller may see a record of a firm, per table: the reading function asks it; no API role can call it'),
  ('record_history_remove', 'service_only', 'the one function that deletes history, owned by the role that may (ADR 0012): a record''s once the record is gone, a firm''s only while it closes; no API role can run it'),
  ('record_history_record_exists', 'service_only', 'whether a record still exists, per table: record_history_remove asks it; no API role can call it'),
  ('record_history_who', 'service_only', 'how a history names who made a change (a member''s email, "Nevermore", "System"): the reading function and a conflict ask it, so they cannot disagree; no API role can call it (D-33, D-156)'),
  ('record_version_changes', 'service_only', 'the fields that differ from what a person started from, and who changed each: a record''s save function asks it after its own firm checks, for a record the caller may see; no API role can call it (D-155)'),
  ('firm_actor_is_staff', 'service_only', 'whether an actor was Nevermore''s own person acting on a firm they were not a member of (D-33): the firm''s record and the history of a record stamp it; no API role can call it');
-- CRM-O1.2 (20261120090000_opportunity_stage.sql; supabase/tests/opportunity_stage.sql).
INSERT INTO fn_class (fn, class, why) VALUES
  ('submission_status_history_stamp_staff', 'trigger', 'stamps each new status history row with whether the person who made the move acted as Nevermore staff, decided when the row is written (D-33); no API role can run it or write the table');

-- CRM-O1.1a (20261120120000_opportunity_page.sql; supabase/tests/opportunity_page.sql).
INSERT INTO fn_class (fn, class, why) VALUES
  ('quote_request_events_stamp_staff', 'trigger', 'stamps each new quote request event with whether the person who made it acted as Nevermore staff, decided when the row is written (D-33); no API role can run it or write the table');

-- CRM-Q1.1a (20261119100000_crm_records.sql; supabase/tests/crm_records.sql): an account's status and an opportunity's stage, worked out.
INSERT INTO fn_class (fn, class, why) VALUES
  ('account_status', 'service_only', 'whether an account is a prospect account or a client, worked out from its opportunities'' submissions; answers for any account by id, so no API role can call it: a query that has decided the caller may see the account asks it'),
  ('opportunity_stage', 'service_only', 'an opportunity''s stage, worked out from its submission''s pipeline stage; answers for any opportunity by id, so no API role can call it: a query that has decided the caller may see the opportunity asks it');
-- M-1.1 (20261122100000): the employer's PEO authorizations.
INSERT INTO fn_class (fn, class, why) VALUES
  ('peo_authorized', 'service_only', 'whether the employer authorized a PEO, for any intake by id, so no API role can call it: the functions that send ask it after their own checks (M-1.1)'),
  ('assert_peo_authorized', 'service_only', 'refuses a send to a PEO the employer never authorized or withdrew; for any intake by id, so no API role can call it: advisor_record_quote_send asks it after its firm check (M-1.1)'),
  ('quote_choice_version', 'public', 'a constant: the version of the wording an employer chooses a quote under (#85)'),
  ('peo_portal_terms_version', 'public', 'a constant: the version of the PEO portal''s terms in force; names nobody (#87)'),
  ('peo_authorization_version', 'public', 'a constant: the version of the PEO authorization wording in force'),
  ('set_peo_authorization', 'own', 'the employer authorizes or withdraws a PEO on their own intake; refused for everyone else, the intake''s firm included (supabase/tests/peo_authorizations.sql)'),
  ('peo_authorization_states', 'firm_scoped', 'each PEO''s state on one intake: its employer, or a current member of its firm; the same refusal as a submission that does not exist for everyone else (4e)'),
  ('employer_end_firm_access', 'own', 'the employer ends a firm''s access to their own intake; refused for everyone else, the intake''s firm included (supabase/tests/employer_ends_access.sql)'),
  ('my_intake_firms', 'own', 'the firm that sees each of the caller''s own intakes, by name, and nothing of anyone else''s (supabase/tests/employer_ends_access.sql)'),
  ('intake_access_ended', 'service_only', 'whether an employer has ended a firm''s access to an intake; for any intake by id, so no API role can call it: the PEO gate asks it');

-- CRM-Q1.1b (20261119110000_chain_at_certification.sql; supabase/tests/chain_at_certification.sql): the chain made when an intake is first certified.
INSERT INTO fn_class (fn, class, why) VALUES
  ('make_intake_chain', 'service_only', 'makes the account, contact and opportunity of one certified intake, in that intake''s firm, or answers the ones that are there; runs for any intake by id, so no API role can call it: the certification''s trigger and the bringing in of existing submissions (CRM-Q1.3) do'),
  ('find_duplicate_account', 'service_only', 'the firm''s earliest account that may be the same business (D-193), by id of the firm; reads every account of the firm whoever may see it, so no API role can call it: a caller decides what to show'),
  ('duplicates_of_account', 'service_only', 'the firm''s accounts that may be the same business as one described (D-193), each with why, by id of the firm; reads every account of the firm whoever may see it, so no API role can call it: the check and the chain decide what to show'),
  ('duplicates_of_contact', 'service_only', 'the firm''s contacts with a given email (D-193), by id of the firm; reads every contact of the firm whoever may see it, so no API role can call it: the check decides what to show'),
  ('duplicate_who_to_ask', 'service_only', 'the names of whom to ask about a record the caller may not see: its owner, or the firm''s owners; answers for any firm by id, so no API role can call it: the check asks it only for a record the caller may not see'),
  ('chain_at_certification', 'trigger', 'after an intake is certified, in the same transaction, makes its chain: not executable through the API');

-- CRM-Q1.3 (20261119120000_bring_submissions_in.sql; supabase/tests/bring_submissions_in.sql): the existing submissions brought in, and the rule that every submission and quote request sits on an opportunity.
INSERT INTO fn_class (fn, class, why) VALUES
  ('bring_submissions_in', 'service_only', 'makes the chain of every certified intake that has none, in each intake''s own firm, by the same step as a first certification; runs for every firm, so no API role can call it: the migration does, and the superuser if it is run again'),
  ('require_opportunity_for_intake', 'service_only', 'refuses (23514) an intake that is a submission or holds a quote request and sits on no opportunity; answers for any intake by id, so no API role can call it: the rule''s triggers ask it'),
  ('enforce_opportunity_rule', 'trigger', 'the rule''s constraint triggers on chamber_sessions, opportunities and quote_requests ask it: not executable through the API');

-- CRM-A2.1a (20261119140000_account_page.sql; supabase/tests/account_page.sql): an account's page, the level rule for changes and the save of an account's own fields.
-- CRM-E1.5 (20261119180000_calls_notes_tasks.sql; supabase/tests/calls_notes_tasks.sql): calls, notes and tasks.
INSERT INTO fn_class (fn, class, why) VALUES
  ('log_activity', 'firm_scoped', 'a current member of the firm the call acts for, who may see the account, logs a call, note or task on it; another firm''s account is as not there (4e)'),
  ('update_activity', 'firm_scoped', 'a current member saves a call or task of an account they may see when the rule gives it them, or a note of their own within a day; as not there for another firm''s (4e)'),
  ('add_to_note', 'firm_scoped', 'a current member who may see the note''s account appends a dated addition; as not there for another firm''s (4e)'),
  ('set_task_done', 'firm_scoped', 'a current member who may see the task''s account marks it done or open; as not there for another firm''s (4e)'),
  ('account_activity_options', 'firm_scoped', 'the contacts, opportunities and members the log form offers, for someone who may see the account; nothing for anyone else (4e)'),
  ('activities_guard', 'trigger', 'the note rule (D-200) and the account rule of calls, notes and tasks, held by the table whoever writes: a note''s text only by its writer within a day, additions only appended, an account only by following its contact or opportunity; not executable through the API'),
  ('can_edit_activity', 'service_only', 'whether the caller may change a call, note or task as their own (a note: its writer within a day; else the writer, the person it is for or whoever the level rule gives the account); the reading functions answer it as can_edit; no API role can call it (D-200)');
-- CRM-L2.1 (20261122220000_lead_page.sql; supabase/tests/lead_page.sql): a lead's page and its writes.
INSERT INTO fn_class (fn, class, why) VALUES
  ('lead_page', 'firm_scoped', 'a current member of the firm who may see the lead (by level) reads its page; the same nothing for another firm''s lead as for one that is not there (4e)'),
  ('lead_activity', 'firm_scoped', 'the same for a page of the lead''s calls, notes and tasks (4e)'),
  ('lead_activity_options', 'firm_scoped', 'the firm''s members the log form offers, for someone who may see the lead; nothing for anyone else (4e)'),
  ('update_lead', 'firm_scoped', 'a current member of the firm the call acts for saves a lead''s own fields from a version, when the level rule gives it them; refused for another firm''s lead as for one that is not there (4e)'),
  ('mark_lead_not_fit', 'firm_scoped', 'the same for marking a lead Not a fit (4e)'),
  ('reopen_lead', 'firm_scoped', 'the same for reopening a Not a fit lead (4e)'),
  ('log_lead_activity', 'firm_scoped', 'a current member of the firm the call acts for, who may see the lead, logs a call, note or task on it; another firm''s lead is as not there (4e)'),
  ('lead_visible', 'service_only', 'whether the caller may see a lead: the leads table''s own row rule, for the functions that read past it; no API role can call it'),
  ('lead_status_began', 'service_only', 'when a lead last became a status, from its history, for the page''s status bar; no API role can call it'),
  ('lead_to_change', 'service_only', 'the lead a write acts on, held, after the sight and level checks; no API role can call it'),
  ('activity_record_seen', 'service_only', 'whether the caller may see the account or lead a call, note or task is on; no API role can call it'),
  ('activity_lead_read_only', 'service_only', 'why a call, note or task on a lead can''t be changed (the lead is read, not changed); no API role can call it');
INSERT INTO fn_class (fn, class, why) VALUES
  ('lead_convert_context', 'firm_scoped', 'a current member of the firm who may see the lead reads the accounts that may be the same business, only those they may see; the same nothing for another firm''s lead as for one that is not there (4e)'),
  ('convert_lead', 'firm_scoped', 'a current member of the firm the call acts for converts a lead they may change into an account, a contact and an opportunity; refused for another firm''s lead as for one that is not there (4e)');
INSERT INTO fn_class (fn, class, why) VALUES
  ('contact_page', 'firm_scoped', 'a current member of the firm who may see the contact''s account (by level) reads its page; the same nothing for another firm''s contact as for one that is not there (4e)'),
  ('contact_activity', 'firm_scoped', 'the same for a page of the contact''s calls, notes and tasks (4e)'),
  ('update_contact', 'firm_scoped', 'a current member of the firm the call acts for saves a contact''s own fields from a version, when the level rule gives it them; refused for another firm''s contact as for one that is not there (4e)');
INSERT INTO fn_class (fn, class, why) VALUES
  ('opportunity_page', 'firm_scoped', 'a current member of the firm who may see the opportunity''s account (by level) reads its page; the one refusal, PT404, for another firm''s opportunity as for one that is not there (4e)'),
  ('opportunity_activity', 'firm_scoped', 'the same for a page of its calls, notes, tasks, quote requests'' events and record history (4e)'),
  ('opportunity_quote_comparison', 'firm_scoped', 'a current member of the firm who may see the opportunity''s account (by level) reads the comparison of its quotes and the notes on it; the one refusal, PT404, for another firm''s opportunity as for one that is not there (4e)'),
  ('my_quotes', 'own', 'where the caller''s own intake''s quotes stand; null for everyone else, the intake''s firm included (supabase/tests/client_quotes.sql)'),
  ('choose_quote', 'own', 'the employer says which quote they want; refused for everyone else, the intake''s firm included (supabase/tests/client_quotes.sql)'),
  ('client_quotes_state', 'firm_scoped', 'a current member of the firm the call acts for reads what the employer of an opportunity they may see is shown; refused for another firm''s as for one that is not there (4e)'),
  ('share_quotes_with_client', 'firm_scoped', 'a current member of the firm the call acts for shares an opportunity''s quotes with its employer; refused for another firm''s as for one that is not there (4e)'),
  ('invite_peo_underwriter', 'firm_scoped', 'a current member of the firm the call acts for lets a person at a PEO into the portal; refused for anyone else (4e)'),
  ('remove_peo_underwriter', 'firm_scoped', 'a current member of the firm the call acts for takes one of its underwriters out; PT404 for another firm''s as for one that is not there (4e)'),
  ('peo_underwriters_list', 'firm_scoped', 'a current member of the firm the call acts for reads who it let in for a PEO; refused for anyone else (4e)'),
  ('peo_portal_home', 'own', 'an underwriter''s own invitations and what is open to them; empty for everyone else (supabase/tests/peo_portal.sql)'),
  ('peo_portal_join', 'own', 'a yes to the terms for invitations to the caller''s own confirmed address (supabase/tests/peo_portal.sql)'),
  ('peo_portal_open', 'own', 'a submission sent to the underwriter''s PEO by a firm that let them in, while it is open; the one refusal, PT404, for everyone else (supabase/tests/peo_portal.sql)'),
  ('peo_portal_open_links', 'service_only', 'the one rule of what an account may read in the portal, for the functions beside it; no API role can call it'),
  ('peo_portal_email', 'service_only', 'the caller''s own confirmed address, for the functions beside it; no API role can call it'),
  ('peo_portal_file', 'service_only', 'the peo-portal edge function finds a file for the account it read from the sign-in and logs the download: the service role only'),
  ('bundle_link_file_at', 'service_only', 'where file n of a link is, for the two functions that hand files out; no API role can call it'),
  ('client_quote_share_now', 'service_only', 'the share in force on an intake, for the functions beside it; no API role can call it'),
  ('client_quotes_opportunity', 'service_only', 'the check that the caller sees an opportunity, for the functions beside it; no API role can call it'),
  ('queue_client_quote_email', 'service_only', 'queues an email to an intake''s own employer, for the functions beside it; no API role can call it'),
  ('queue_client_quote_expiries', 'service_only', 'the daily job: warns an employer before a shared quote expires; only the service role can call it'),
  ('brought_quotes_list', 'firm_scoped', 'a current member of the firm who may see the opportunity''s account reads the quotes the firm already had and put on it; PT404 for another firm''s opportunity as for one that is not there (4e)'),
  ('save_brought_quote', 'firm_scoped', 'a current member of the firm the call acts for puts such a quote on an opportunity they may see; refused for another firm''s opportunity as for one that is not there (4e)'),
  ('remove_brought_quote', 'firm_scoped', 'a current member of the firm the call acts for takes such a quote off an opportunity they may see; refused for another firm''s opportunity as for one that is not there (4e)'),
  ('add_comparison_note', 'firm_scoped', 'a current member of the firm the call acts for adds a note to the comparison of an opportunity they may see; refused for another firm''s opportunity as for one that is not there (4e)'),
  ('update_opportunity', 'firm_scoped', 'a current member of the firm the call acts for saves an opportunity''s own fields from a version, when the level rule gives it them; refused for another firm''s opportunity as for one that is not there (4e)');
INSERT INTO fn_class (fn, class, why) VALUES
  ('opportunity_create', 'firm_scoped', 'a current member of the firm the call acts for, who may see the account, makes an opportunity on it; another firm''s account is as not there; refused for anyone who is no member of the firm named (4e)'),
  ('opportunity_owner_choices', 'service_only', 'the firm''s current people an opportunity of an account may be given to by the level rule and who sees the account, for any firm and account owner by id, so no API role can call it: the form''s read, opportunity_create_context, asks it once the caller is known to see the account'),
  ('opportunity_create_context', 'firm_scoped', 'an account''s name, archived state, employees and contacts, the firm''s referral partners and the people who may own a new opportunity, to a member of the firm who may see the account (4e)'),
  ('opportunity_outcome', 'firm_scoped', 'a current member of the firm who may see the opportunity''s account (by level) reads how it ended: the lost reason, the placement, its renewal and payments and each quote''s close reason; the one refusal, PT404, for another firm''s opportunity as for one that is not there (4e)');
INSERT INTO fn_class (fn, class, why) VALUES
  ('account_page', 'firm_scoped', 'a current member of the firm who may see the account (by level) reads its page; the same nothing for another firm''s account as for one that is not there (4e)'),
  ('account_intake_says', 'firm_scoped', 'the same for what the account''s latest certification says where the account differs: the eight fields only, for someone who may see the account; nothing for anyone else (4e)'),
  ('teach_account_from_intake', 'service_only', 'after a certification fills the empty fields of the account its intake sits on and makes the certifier a contact; runs for any intake by id, so no API role can call it: the certification''s trigger does'),
  ('account_files', 'firm_scoped', 'the same for the files of an account''s intakes that passed the virus check: names and places, the link being Storage''s own under its file rule (4e)'),
  ('account_tab', 'firm_scoped', 'the same for a page of one tab of an account: the rows of its contacts, opportunities, quotes, history or files that passed, for someone who may see the account, and nothing for anyone else (4e)'),
  ('submission_account', 'firm_scoped', 'the id and name of the account that holds a submission, for someone who may see that account; nothing for anyone else (4e)'),
  ('update_account', 'firm_scoped', 'a current member of the firm the call acts for saves an account''s own fields from a version, when the level rule gives it them; refused for another firm''s account as for one that is not there (4e)'),
  ('create_account', 'firm_scoped', 'a current member of the firm the call acts for makes an account of that firm, owned by its maker; refused for anyone who is no member of the firm named (4e)'),
  ('create_lead', 'firm_scoped', 'a current member of the firm the call acts for makes a lead of that firm, owned by its maker; refused for anyone who is no member of the firm named (4e)'),
  ('send_conversation_message', 'firm_scoped', 'a current member of the firm the call acts for writes to a contact or lead of that firm they may see; the same refusal for another firm''s record as for one that does not exist (4e; supabase/tests/conversations.sql)'),
  ('conversation_for', 'firm_scoped', 'a current member reads the conversation of a contact or lead of that firm they may see; the same refusal for another firm''s record as for one that does not exist (4e)'),
  ('open_conversation', 'firm_scoped', 'a current member marks a conversation of that firm they may see opened for the firm; the same refusal for another firm''s as for one that does not exist (4e)'),
  ('add_sender_as_contact', 'firm_scoped', 'a current member adds the new sender of a message on a contact''s conversation of that firm as a contact on its account, through add_contact; the same refusal for another firm''s message as for one that does not exist (4e)'),
  ('account_conversation_messages', 'firm_scoped', 'a current member reads the mail of an account or opportunity of that firm they may see; the same refusal for another firm''s as for one that does not exist (4e)'),
  ('record_conversation_attachment', 'service_only', 'the receive-mail function records a received message''s attachment, pending its scan; no API role can call it'),
  ('finish_conversation_attachment', 'service_only', 'the receive-mail function settles a received attachment by its scan; no API role can call it'),
  ('claim_conversation_mail', 'service_only', 'the send-mail function claims queued messages with what it needs to send them; no API role can call it'),
  ('complete_conversation_mail', 'service_only', 'the send-mail function records a sent message, for the attempt that holds its claim; no API role can call it'),
  ('fail_conversation_mail', 'service_only', 'the send-mail function records a failed attempt, retried or final, for the attempt that holds its claim; no API role can call it'),
  ('conversation_files_for', 'firm_scoped', 'a current member lists the files a message to a contact of that firm they may see may carry; the same refusal for another firm''s contact as for one that does not exist (4e; supabase/tests/conversation_files.sql)'),
  ('conversation_file_allowed', 'service_only', 'whether a file may go with a message to a contact (D-605): the send and the list ask it; no API role can call it'),
  ('conversation_file_open', 'service_only', 'the message-file edge function opens a file link by its token''s hash and logs the download: the service role only (supabase/tests/conversation_files.sql)'),
  ('conversation_mail_ended', 'trigger', 'a message whose outbox event died by another path (the reaper) is marked failed as uncertain, inside that write; no API role can run it'),
  ('add_contact', 'firm_scoped', 'a current member of the firm the call acts for, who may see the account, adds a contact to it; another firm''s account is as not there; refused for anyone who is no member of the firm named (4e)'),
  ('move_contact', 'firm_scoped', 'a current member of the firm the call acts for moves a contact to another account of that firm by the level rule; another firm''s contact or account is as not there (4e)'),
  ('contact_move_choices', 'firm_scoped', 'the firm''s accounts a contact may be moved to, to a member of that firm who may see the contact (4e)'),
  ('add_contact_context', 'firm_scoped', 'an account''s name, archived state and main contact, to a member of the firm who may see the account (4e)'),
  ('duplicate_account_check', 'firm_scoped', 'the firm''s accounts that may be the same business as the one being typed, to a member of the firm the call acts for: those the caller may see in full, the rest as a mask; another firm''s accounts are never matched (4e)'),
  ('duplicate_contact_check', 'firm_scoped', 'the firm''s contacts with the email being typed, to a member of the firm the call acts for: those on an account the caller may see in full, the rest as a mask (4e)'),
  ('account_owner_choices', 'firm_scoped', 'the firm''s current people the caller may make an account for, by the level rule, to a member of that firm (4e)'),
  ('archive_account', 'firm_scoped', 'a current member of the firm the call acts for archives an account by the level rule; refused for another firm''s account as for one that is not there (4e)'),
  ('restore_account', 'firm_scoped', 'the same for restoring an archived account (4e)'),
  ('delete_account', 'firm_scoped', 'the same for deleting an account that has no opportunity, with its contacts, calls, notes, tasks, placements and renewals (4e)'),
  ('change_account_owner', 'firm_scoped', 'the same for giving an account, and when asked its open opportunities the caller may change, to another current member (4e)'),
  ('accounts_can_change', 'firm_scoped', 'a current member of the firm the call acts for is told which of the given accounts they may change, by the level rule; another firm''s account is never named (4e)'),
  ('leads_can_convert', 'firm_scoped', 'a current member of the firm the call acts for is told which of the given leads they may convert, by the level rule; another firm''s lead is never named (4e; supabase/tests/leads_can_convert.sql)'),
  ('account_renewals', 'firm_scoped', 'a current member of the firm who may see the account reads its renewals, with days away and whether each is done; nothing for anyone else, as for an account that is not there (4e)'),
  ('add_renewal', 'firm_scoped', 'a current member of the firm the call acts for, who may see the account, adds a renewal to it (a PEO placement makes its placement); refused for another firm''s account as for one that is not there (4e)'),
  ('update_renewal', 'firm_scoped', 'a current member of the firm the call acts for saves a renewal from a version, when the level rule gives them its account; as not there for another firm''s (4e)'),
  ('delete_renewal', 'firm_scoped', 'the same for deleting a renewal, except one a win made (4e)'),
  ('mark_renewal_not_renewed', 'firm_scoped', 'the same for "Didn''t renew": the renewal done and its placement ended, from a version (4e)'),
  ('undo_renewal_not_renewed', 'firm_scoped', 'the same for its undo: the renewal back and its placement reopened (4e)'),
  ('opportunity_mark_won', 'firm_scoped', 'a current member of the firm the call acts for marks an opportunity won, when the level rule gives them it, from a version: the quote chosen, the rest closed, the placement and renewal made, all or none; as not there for another firm''s (4e)'),
  ('opportunity_mark_lost', 'firm_scoped', 'the same for marking it lost for a reason (4e)'),
  ('opportunity_mark_won_and_withdraw', 'firm_scoped', 'a current member of the firm the call acts for, with a connected mailbox, marks an opportunity won and sends each other PEO still open the one note on its own thread, all or none (5.0y); as not there for another firm''s'),
  ('opportunity_mark_lost_and_withdraw', 'firm_scoped', 'the same for marking it lost: every PEO still open is told (5.0y)'),
  ('opportunity_withdrawal_start', 'service_only', 'the refusals and the list of PEOs to tell, read before the move, inside opportunity_mark_won_and_withdraw and opportunity_mark_lost_and_withdraw, which check the firm first; no API role can call it'),
  ('opportunity_withdrawal_send', 'service_only', 'records the one note on each PEO''s thread after the move, inside the same two functions; no API role can call it'),
  ('opportunity_reopen', 'firm_scoped', 'the same for reopening a won or lost opportunity, for its record owner or an owner of the firm (4e)'),
  ('record_commission_payment', 'firm_scoped', 'a current member of the firm the call acts for records commission received against a placement of the firm, by the level rule; as not there for another firm''s (4e)'),
  ('update_commission_payment', 'firm_scoped', 'the same for saving a payment from a version (4e)'),
  ('delete_commission_payment', 'firm_scoped', 'the same for deleting a payment from a version (4e)'),
  ('set_placement_commission', 'firm_scoped', 'a current member of the firm the call acts for adds, changes or clears the commission a placement of the firm expects, by the level rule, from a version; as not there for another firm''s (4e)'),
  ('contact_leave_error', 'service_only', 'the first two of move_contact''s three yeses, in words: the contact''s own level and the account it is on; asked by move_contact and contact_move_choices, no API role can call it'),
  ('bulk_accounts_preview', 'firm_scoped', 'a current member of the firm the call acts for is told what a bulk change would do to the accounts of that firm they may see; another firm''s account is just not available (4e)'),
  ('bulk_accounts_change', 'firm_scoped', 'the same for doing it, to the accounts the level rule gives the caller, all or none; another firm''s account is just not available (4e)'),
  ('bulk_accounts_undo', 'firm_scoped', 'the member who made a bulk change of their firm puts it back within ten minutes; as not there for anyone else''s and another firm''s (4e)'),
  ('firm_labels', 'firm_scoped', 'a current member of the firm the call acts for reads the firm''s own labels (4e)'),
  ('bulk_accounts_resolve', 'service_only', 'the accounts a bulk change is for, from ids or from the table''s filters, at most 1,000, as the caller may see them; no API role can call it'),
  ('bulk_account_outcome', 'service_only', 'what a bulk change does to one account (change, already as asked, skipped with its reason): the preview and the change ask it, so they can not disagree; no API role can call it'),
  ('account_set_field', 'service_only', 'writes one optional standard field of an account for a bulk change or its undo, after the checks; no API role can call it'),
  ('member_to_own', 'service_only', 'the chosen new owner must be a current member of the firm, held to the end of the transaction (FOR SHARE); a single and a bulk owner change both ask it; no API role can call it'),
  ('give_open_opportunities', 'service_only', 'gives an account''s open opportunities the caller may change by the level rule to a new owner, counting the rest; a single and a bulk owner change both call it; no API role can call it'),
  ('account_labels_history', 'trigger', 'writes one history entry for an account when a label is put on or taken off, inside the write that did it; not executable through the API'),
  ('account_to_change', 'service_only', 'the one start of those four: the firm''s account, held, after the may-see and level-rule questions; no API role can call it'),
  ('can_change_firm_record', 'service_only', 'the level rule for changes (D-209): may the caller change a record of this firm that this person owns; the write functions ask it, and the page answers it as can_change; no API role can call it');

-- CRM-S4.3b (20261121100000_merge_records.sql; supabase/tests/merge_records.sql): merging.
INSERT INTO fn_class (fn, class, why) VALUES
  ('merge_preview', 'firm_scoped', 'a current member who may see both records reads them side by side; another firm''s record is as not there (4e)'),
  ('merge_accounts', 'firm_scoped', 'a current member who may change both accounts merges them; another firm''s account is as not there (4e)'),
  ('merge_contacts', 'firm_scoped', 'a current member who may change both contacts merges them; another firm''s contact is as not there (4e)'),
  ('account_keep_separate', 'firm_scoped', 'a current member who may change the account clears its possible-duplicate mark; another firm''s account is as not there (4e)'),
  ('resolve_merged_record', 'firm_scoped', 'a current member of the firm the call acts for is led from a merged-away address to the kept record, if they may see it (4e)'),
  ('crm_merge_history', 'service_only', 'copies the removed record''s history to the kept one and writes its "merged" entry, inside a merge; no API role can call it'),
  ('crm_merge_recent', 'service_only', 'leads a merged-away record''s recent-record rows to the kept record, inside a merge; no API role can call it'),
  ('crm_absorb_contact', 'service_only', 'moves one contact''s calls, notes, tasks and main-contact links to another and deletes it, inside a merge; no API role can call it'),
  ('crm_merge_accounts_problem', 'service_only', 'why two accounts can''t be merged by this caller, in words; asked by the merge and its preview; no API role can call it'),
  ('crm_merge_contacts_problem', 'service_only', 'why two contacts can''t be merged by this caller, in words; asked by the merge and its preview; no API role can call it');

-- CRM-L1.1b (20261122210000_leads_bulk_and_bin.sql; supabase/tests/leads_bulk.sql): bulk changes to leads, their undo, the bin, Restore, the nightly removal and export.
INSERT INTO fn_class (fn, class, why) VALUES
  ('bulk_leads_preview', 'firm_scoped', 'a current member of the firm the call acts for is told what a bulk change would do to the leads of that firm they may see; another firm''s lead is just not available (4e)'),
  ('bulk_leads_change', 'firm_scoped', 'the same for doing it, to the leads the level rule gives the caller, all or none; another firm''s lead is just not available (4e)'),
  ('bulk_leads_undo', 'firm_scoped', 'the member who made a bulk change of their firm''s leads puts it back within ten minutes; as not there for anyone else''s and another firm''s (4e)'),
  ('leads_bin', 'firm_scoped', 'an owner of the firm the call acts for (or Nevermore support) reads that firm''s leads in the bin; refused for anyone else (4e)'),
  ('restore_leads', 'firm_scoped', 'an owner of the firm the call acts for takes that firm''s leads out of the bin; another firm''s lead is just not available (4e)'),
  ('bulk_leads_resolve', 'service_only', 'the leads a bulk change is for, from ids or from the table''s filters, at most 1,000, as the caller may see them, the bin left out; no API role can call it'),
  ('bulk_lead_outcome', 'service_only', 'what a bulk change does to one lead (change, already as asked, skipped with its reason): the preview and the change ask it; no API role can call it'),
  ('lead_set_field', 'service_only', 'writes one optional standard field of a lead for a bulk change or its undo, after the checks; no API role can call it'),
  ('lead_labels_history', 'trigger', 'writes one history entry for a lead when a label is put on or taken off, inside the write that did it; not executable through the API'),
  ('export_source_leads', 'service_only', 'the leads'' reader, run by export_rows after its checks: the leads the caller may see, the bin left out; no API role can call it'),
  ('export_source_quotes', 'service_only', 'the quotes'' reader, run by export_rows after its checks: the quotes the caller may see, by level; no API role can call it'),
  ('quotes_bulk_blocked', 'service_only', 'why a bulk change of an opportunity''s quotes is not made (the level rule, an archived account, a won or lost opportunity); bulk_quotes_change asks it; no API role can call it'),
  ('remove_binned_leads', 'service_only', 'the nightly removal of every firm''s leads 30 days in the bin, a step of the firm record''s daily job; only the service role can call it');

-- CRM-S1.2b (20261119230000_search_everywhere.sql; supabase/tests/search_everywhere.sql): search, and each person's recent records.
INSERT INTO fn_class (fn, class, why) VALUES
  ('search_records', 'firm_scoped', 'a current member of the firm the call acts for finds that firm''s accounts, contacts, opportunities and quotes by level, never an intake''s answers; nothing of another firm (4e)'),
  ('note_recent_record', 'firm_scoped', 'a current member notes a record of their own firm that they may see as recently opened, for themselves only; false for another firm''s record as for one that is not there (4e)'),
  ('my_recent_records', 'firm_scoped', 'a current member reads their own last opened records of the firm, those they may still see (4e)');

INSERT INTO fn_class (fn, class, why) VALUES
  ('admin_add_peo', 'platform_wide', 'the PEO list is the same for every firm, kept by platform admins'),
  ('admin_discard_peo_draft', 'platform_wide', 'a PEO''s requirement profile: the same for every firm'),
  ('admin_publish_peo_profile', 'platform_wide', 'the same'),
  ('admin_recheck_peo_profile', 'platform_wide', 'the same'),
  ('admin_save_peo_profile', 'platform_wide', 'the same'),
  ('admin_set_peo_listed', 'platform_wide', 'the same'),
  ('admin_register_census_template', 'platform_wide', 'a PEO''s blank template workbook: the same for every firm'),
  ('clean_template_workbook_path', 'platform_wide', 'where a PEO''s blank template workbook is; names no one'),
  ('is_clean_census_template_file', 'platform_wide', 'the storage policy on the template bucket; names no one'),
  ('peo_catalog', 'platform_wide', 'the PEOs and their published profiles: the same for every firm'),
  ('admin_waiting_firms', 'platform_wide', 'the firms waiting for a platform admin''s decision: no firm''s member sees them by row security, so only platform admins read this list'),
  ('admin_suspend_firm', 'platform_wide', 'a platform admin suspends a firm: no firm''s member can, and the firm''s data is touched by nothing (supabase/tests/firm_suspension.sql)'),
  ('admin_lift_firm_suspension', 'platform_wide', 'a platform admin lifts a firm''s suspension'),
  ('admin_firm_states', 'platform_wide', 'every firm''s state and suspension for the platform admin''s page: no firm''s member reads it'),
  ('start_support_session', 'platform_wide', 'a platform admin starts one hour of read-only support access to a firm with a reason; no member can'),
  ('end_support_session', 'platform_wide', 'a platform admin ends their own support session'),
  ('admin_support_sessions', 'platform_wide', 'every support session with who and why: no firm''s member reads it'),
  ('my_support_session_here', 'own', 'the caller''s own latest support session for the firm at the address'),
  ('firm_support_sessions', 'own', 'the reason and times of each use of support for a firm''s owners, never who'),
  ('is_support_session', 'own', 'whether the caller holds an open support session for a firm'),
  ('support_reads_firm', 'own', 'whether the caller''s support session lets them read a firm at this address'),
  ('refuse_support_session', 'own', 'raises for a caller who holds a support session for the firm: exports and sends call it'),
  ('settle_support_sessions', 'service_only', 'records the end of every support session that is over, as the daily job''s step'),
  ('support_activity_append', 'service_only', 'writes one entry of a support session into the firm''s record, always as Nevermore''s'),
  ('end_support_session_for_new_member', 'service_only', 'ends a person''s open support session for a firm when they become a member of it (accepting an invitation, an approved request); no API role runs it'),
  ('my_suspended_firm_at_address', 'own', 'whether the caller''s own firm at an address is suspended'),
  ('request_firm_closure', 'own', 'a current owner of the firm asks to close it; acts only for the caller and the firm they own (supabase/tests/close_a_firm.sql)'),
  ('withdraw_firm_closure', 'own', 'a current owner of the firm withdraws its request to close; acts only for the caller and the firm they own'),
  ('admin_stop_firm_closure', 'platform_wide', 'a platform admin ends a firm''s open request to close, with a reason: no firm''s member can, and nothing of the firm''s is touched'),
  ('intake_folder_firm_read_only', 'own', 'storage policy helper: whether the intake a folder names is of a closing firm the caller belongs to'),
  ('my_firm_closure', 'own', 'when the caller''s own firm closes, for a current member of it only'),
  ('firm_is_read_only', 'service_only', 'whether a firm is closing or closed: the helper the write paths ask, as the database''s own question; no API role can call it'),
  ('firm_is_closed', 'service_only', 'whether a firm has been closed by the daily job: the address and alert functions ask it'),
  ('firm_is_being_closed', 'service_only', 'whether the closing is running for a firm whose request is open and past its 30 days: the two triggers that let it end the last owner and clear a team ask it'),
  ('assert_firm_writable', 'service_only', 'refuses a current member of a closing firm with a plain message; every function that changes a firm''s data calls it first'),
  ('close_firm_now', 'service_only', 'closes one firm whose request is due, as the service role: deletes its working data, ends every membership and records what was deleted without content (supabase/tests/close_a_firm.sql)'),
  ('repair_default_firm_closure', 'service_only', 'ends an open request to close the default firm, once, as the migration that added it runs (supabase/tests/close_a_firm_races.sql)'),
  ('close_due_firms', 'service_only', 'the daily job''s step: closes every firm whose request is due'),
  ('firm_is_suspended', 'service_only', 'whether a firm is suspended now: the helper every policy and function asks, as the database''s own question; no API role can call it'),
  ('admin_belongs_to_firm', 'service_only', 'whether the caller is a current member of a firm, suspended or not: the helper the platform admin''s rule asks'),
  ('person_is_member_of_a_firm_in_good_standing', 'service_only', 'whether a person is a current member of a firm that is not suspended: the mailbox functions ask it'),
  ('admin_decide_firm', 'platform_wide', 'a platform admin approves or refuses a waiting firm'),
  ('leave_firm', 'own', 'a current member of the firm ends their own membership now and the firm''s owners are told; acts only on the caller''s own membership of the named firm (supabase/tests/leave_a_firm.sql)'),
  ('ask_to_join_firm', 'own', 'a signed-in person at a firm''s address who is from an organisation the firm lists asks to join it; reads only the caller''s own sign-in claims and answers asked or none, the same none for everyone else; acts only for the caller (supabase/tests/join_by_organisation.sql)'),
  ('accept_invitation', 'own', 'the invited person, signed in with the invited email verified, becomes a member of the inviting firm at that firm''s own address; acts only for the caller and the one invitation its token opens'),
  ('sign_up_firm', 'own', 'a signed-in person with a verified email makes a firm of their own and becomes its owner; acts only for the caller'),
  ('record_firm_source', 'own', 'the person who signed a firm up keeps the codes of the link they came by on it, once, within an hour; acts only on a firm the caller signed up (supabase/tests/firm_signup_source.sql)'),
  ('admin_signup_sources', 'platform_wide', 'counts of firm sign-ups and PEO requests by the link codes they carried, for platform admins; no name, email or firm (supabase/tests/firm_signup_source.sql)'),
  ('admin_ops_summary', 'platform_wide', 'counts of the platform''s own monitoring events by kind, source and code, for platform admins; no firm''s row and no id'),
  ('report_client_event', 'platform_wide', 'a browser failure report from anyone, kept in the platform''s monitoring; keeps only an intake the caller owns or is a firm member of (4h)'),
  ('request_peo_listing', 'platform_wide', 'a person at a PEO asks, on the public /peos page, to say how they want submissions sent: callable only by the peo-request edge function as the service role, after Turnstile has checked the visitor; writes one note for a platform admin and belongs to no firm (supabase/tests/peo_requests.sql)'),
  ('peo_requests_list', 'platform_wide', 'a platform admin reads the newest PEO requests; no firm''s member reads one (supabase/tests/peo_requests.sql)'),
  ('request_contact', 'platform_wide', 'a visitor on a firm''s public link asks to be contacted: callable only by the contact-request edge function as the service role, after Turnstile has checked the visitor (D-1673, amending D-1662), and writes one lead of the firm the address names and one email to its owners; no firm is chosen by the caller and nothing of a firm is read back (CRM-L1.2b, supabase/tests/request_contact.sql)'),
  ('archive_chamber_session', 'own', 'the prospect''s Start over, on their own intake'),
  ('record_intake_consent', 'own', 'the caller''s own agreement'),
  ('prospect_final_manuscript', 'own', 'the prospect''s own final Manuscript'),
  ('prospect_information_request', 'own', 'the advisor''s open request on the prospect''s own intake'),
  ('prospect_submission_status', 'own', 'the prospect''s own submission''s shared status'),
  ('record_manuscript_download', 'own', 'a download of the prospect''s own Manuscript'),
  ('consume_ai_quota', 'own', 'the caller''s own AI allowance'),
  ('my_mailbox', 'own', 'whether the caller''s own mailbox is connected; never its token'),
  ('advisor_needs_second_factor', 'own', 'whether the caller''s own password sign-in is all that holds back their role'),
  ('firm_role', 'own', 'the caller''s own role in a firm'),
  ('is_firm_member', 'own', 'whether the caller is a current member of a firm'),
  ('is_member_of_firm_address', 'own', 'whether the caller is a current member of the firm at an address'),
  ('can_see_firm_record', 'own', 'the visibility helper: whether the caller may see a firm''s record that a person owns'),
  ('intake_in_my_firm', 'own', 'row security helper: whether an intake is of a firm the caller belongs to'),
  ('intake_folder_in_my_firm', 'own', 'storage policy helper: the same for the intake a folder names'),
  ('quote_request_in_my_firm', 'own', 'row security helper: whether a quote request is on an intake of a firm the caller belongs to'),
  ('intake_owner_in_my_firm', 'own', 'row security helper: whether a person owns an intake of a firm the caller belongs to'),
  ('colleague_in_my_firm', 'own', 'row security helper: whether a person is a current member of a firm the caller belongs to'),
  ('has_role', 'own', 'whether the caller''s own token holds a role'),
  ('is_advisor', 'own', 'whether the caller''s own token holds the advisor or admin role'),
  ('is_own_final_manuscript', 'own', 'storage policy helper: the file of the caller''s own final Manuscript'),
  ('is_certified_evidence', 'own', 'storage policy helper: a file of the caller''s own certified intake'),
  ('is_withheld_document_file', 'own', 'storage policy helper: whether the document at a path has a scan that hasn''t passed'),
  ('can_read_firm_activity', 'own', 'whether the caller currently owns a firm: the visibility helper for the firm''s record (firm_activity.sql)'),
  ('firm_activity_list', 'own', 'a firm''s record of who did what, read by that firm''s owners only; 42501 for everyone else (firm_activity.sql)'),
  ('firm_activity_people', 'own', 'the people named in a firm''s record, for that firm''s owners only (firm_activity.sql)'),
  ('my_firm_at_address', 'own', 'the firm the caller belongs to at an address; about the caller only'),
  ('my_owner_firms', 'own', 'the firms the caller currently owns, by name; about the caller only'),
  ('my_firms', 'own', 'the firms the caller currently belongs to, with their role in each; about the caller only; signed-out callers can''t call it (console_per_firm.sql)'),
  ('open_submission', 'own', 'hands a submission to a current member of its firm and writes the opening in the firm''s record as the caller (firm_activity.sql)'),
  ('record_member_activity', 'own', 'writes an entry in the caller''s own firm''s record as the caller, from a fixed list of kinds'),
  ('current_intake_consent_id', 'own', 'consent trigger helper, as the caller: row security limits it to the caller''s own agreement'),
  ('firm_public_name', 'public', 'what a firm address shows before sign-in: the name of a firm that exists, nothing else (D-27)'),
  ('firm_takes_intakes', 'public', 'whether the link at a firm address takes intakes now: a yes or no, nothing else about the firm (P-2.1, D-1741)'),
  ('peek_intake_invite', 'public', 'what the page behind an invitation link shows before sign-in: the firm''s name, who it is for and when it ends, for the one link its hash opens (D-1711)'),
  ('start_broker_intake', 'firm_scoped', 'a current member of the firm starts the intake of one of its opportunities (5.3); the same refusal for another firm''s opportunity as for one that does not exist (supabase/tests/broker_intake.sql)'),
  ('invite_intake_client', 'firm_scoped', 'a current member of the intake''s firm invites the client of a broker-started intake; the same refusal for another firm''s intake as for one that does not exist (supabase/tests/broker_intake.sql)'),
  ('remind_intake_invite', 'firm_scoped', 'a current member of the intake''s firm replaces the waiting link with a fresh one; the same refusal for another firm''s intake as for one that does not exist (supabase/tests/broker_intake.sql)'),
  ('intake_invite_status', 'firm_scoped', 'a current member of the intake''s firm reads where the invitation stands, never its hash; the same refusal for another firm''s intake as for one that does not exist (supabase/tests/broker_intake.sql)'),
  ('member_may_remove_document_file', 'own', 'whether the caller may remove a stored file of the firm''s: about the caller only, false for anyone who may not enter answers into its intake'),
  ('broker_may_enter_intake', 'own', 'whether the caller may enter answers into an intake as the broker: about the caller only, false for anyone who is not a current member of its firm'),
  ('accept_intake_invite', 'own', 'the person signed in with the invited email verified takes over the intake the one link they hold opens, at that firm''s address; never a member of the firm (supabase/tests/broker_intake.sql)'),
  ('record_intake_invite_delivery', 'service_only', 'what the invite-client function records once it has tried the email: no API role can call it'),
  ('broker_intake_for_member', 'service_only', 'the broker-started intake a member is working on, locked for a write: asked inside the broker functions; no API role can call it'),
  ('work_broker_started_intake', 'trigger', 'a member''s save of an intake their firm started marks what they entered as a broker entry and leaves the employer''s answers, the FEIN and the employer alone (D-1751, D-1710)'),
  ('refuse_member_certification', 'trigger', 'refuses a certification from a member of the intake''s firm: only the employer certifies (D-1703)'),
  ('firm_for_intake_link', 'service_only', 'the firm whose link an address is, when it takes intakes now: the intake trigger and firm_takes_intakes ask it; not callable through the API'),
  ('track_quote_request_milestones', 'trigger', 'records the first send and the first quote on the funnel, for the quote request''s own intake'),
  ('track_won_milestone', 'trigger', 'records the first win on the funnel, for the submission''s own intake'),
  ('keep_intake_firm', 'trigger', 'places a new intake in the firm of the address it was started at (the default firm with none), refuses a link that takes none, and freezes the firm afterwards (P-2.1, D-1704)'),
  ('guard_firm_approved_to_send', 'trigger', 'refuses the message of a send to a PEO (direction sent) for a firm that no platform admin has approved, a refused firm included; a send by hand and mail received are not stopped (P-1.3, Q-1.2, D-1900)'),
  ('intake_accepts_files', 'deferred', 'upload policy helper: answers for any intake of any firm, not the caller''s; the file stories scope it'),
  ('can_read_peo_mail', 'own', 'row security helper: whether a message is a firm''s the caller belongs to; held mail is its firm''s, and a held message that matches no firm is read by nobody'),
  ('admin_held_mail', 'platform_wide', 'the holding list as a platform admin sees it (D-16): which messages wait, why, since when, and the File ID and PEO an address belonged to; never a sender, subject, text or file name'),
  ('admin_assignable_quote_requests', 'platform_wide', 'the quote requests a platform admin may assign held mail to, by File ID and PEO alone (D-16)'),
  ('apply_mail_move', 'service_only', 'held mail, as the service role: moving a message off a thread asks the actor''s membership of its firm; assigning asks the admin role and the message''s own firm (4i)'),
  ('plan_mail_move', 'service_only', 'held mail: the same checks, before anything is moved'),
  ('plan_held_mail_discard', 'service_only', 'held mail: discarding is a platform admin''s, the schedule''s with no actor'),
  ('finish_held_mail_discard', 'service_only', 'held mail: the same'),
  ('held_mail_due', 'service_only', 'held mail the schedule discards: ids only'),
  ('held_mail_actor_has', 'service_only', 'held mail: whether an actor holds a platform role'),
  ('outbox_alert_recipients', 'service_only', 'who a firm''s alert goes to, as the service role: the current members of the intake''s firm and nobody else (4i)'),
  ('mailbox_store', 'service_only', 'a broker''s mailbox, as the service role: only a current member of a firm may connect one (4i)'),
  ('mailbox_secret', 'service_only', 'a broker''s mailbox, as the service role: nothing for a person who is no longer a member of any firm (4i)'),
  ('mailbox_delete', 'service_only', 'a broker''s mailbox, as the service role: the person''s own');
-- Sendable (20261127090000): a firm's contacts at markets, its requests for a market, its licences on record (supabase/tests/sendable.sql).
INSERT INTO fn_class (fn, class, why) VALUES
  ('add_firm_market_contact', 'firm_scoped', 'a current member of the firm the call acts for adds a contact of that firm''s at a listed market; refused for anyone who is no member of it'),
  ('remove_firm_market_contact', 'firm_scoped', 'a current member of the firm the call acts for removes one of that firm''s contacts; PT404 for another firm''s as for one that is not there'),
  ('firm_market_contacts_list', 'firm_scoped', 'a current member of the firm the call acts for reads that firm''s contacts at every market; refused for anyone else'),
  ('request_market', 'firm_scoped', 'a current member of the firm the call acts for asks for a PEO or carrier that isn''t listed; refused for anyone who is no member of it'),
  ('firm_market_requests', 'firm_scoped', 'a current member of the firm the call acts for reads that firm''s requests and their answers; refused for anyone else'),
  ('admin_market_requests', 'platform_wide', 'every firm''s requests for a market, with the firm''s name: platform admins keep the list of markets, so only they read what is asked of it'),
  ('admin_answer_market_request', 'platform_wide', 'a platform admin answers a firm''s request for a market, once'),
  ('set_firm_market_contract', 'firm_scoped', 'a current owner of the firm the call acts for says whether it has a contract with a market; refused for every other caller'),
  ('firm_market_contracts_list', 'firm_scoped', 'a current member of the firm the call acts for reads which markets that firm has a contract with; refused for anyone else'),
  ('set_firm_npn', 'firm_scoped', 'a current owner of the firm the call acts for sets its National Producer Number; refused for every other caller'),
  ('add_firm_licence', 'firm_scoped', 'a current owner of the firm the call acts for records a licence of that firm''s; refused for every other caller'),
  ('remove_firm_licence', 'firm_scoped', 'a current owner of the firm the call acts for removes one of that firm''s licences; PT404 for another firm''s as for one that is not there'),
  ('firm_licence_record', 'firm_scoped', 'a current member of the firm the call acts for reads that firm''s producer number and licences; refused for anyone else'),
  ('admin_firm_licence_record', 'platform_wide', 'a platform admin reads a firm''s producer number and licences to check them before approving it (Q-1.1): admins approve every firm'),
  ('admin_record_licence_check', 'platform_wide', 'a platform admin records that they checked a firm''s licences, never a firm they belong to'),
  ('firm_licence_change', 'service_only', 'the shared start of every change to a firm''s licence record: holds the caller to a current owner of a writable firm; no API role can call it'),
  ('firm_licence_record_of', 'service_only', 'a firm''s licence record for the two reads above, which decide who may ask; no API role can call it'),
  ('guard_firm_licensed_for_line', 'trigger', 'refuses the message of a send to a carrier (direction sent, a workers'' comp intake) for a firm with no property and casualty licence on record that has not expired (BR-2.2, ADR 0029)');
-- The daily summary and the request emails (20261129090000).
INSERT INTO fn_class (fn, class, why) VALUES
  ('my_summary_settings', 'own', 'the caller''s own settings for the daily summary; about the caller only'),
  ('set_my_summary_settings', 'own', 'the caller changes their own settings for the daily summary; about the caller only'),
  ('note_my_time_zone', 'own', 'keeps the caller''s own time zone when they have none; about the caller only'),
  ('queue_daily_summaries', 'service_only', 'the quarter-hourly job: queues each current member''s own daily summary, of what they own in each firm; only the service role can call it'),
  ('queue_market_request_emails', 'trigger', 'queues the email to platform admins when a firm asks for a PEO or carrier, and the email to the asker when it is answered');
-- Merging two leads (20261207090000).
INSERT INTO fn_class (fn, class, why) VALUES
  ('merge_leads_preview', 'firm_scoped', 'a current member who may see both leads reads them side by side; another firm''s lead is as not there (4e)'),
  ('merge_leads', 'firm_scoped', 'a current member who may change both leads merges them; another firm''s lead is as not there (4e)'),
  ('resolve_merged_lead', 'firm_scoped', 'a current member of the firm the call acts for is led from a merged-away lead to the kept one, if they may see it (4e)');
-- Leads in the menu's search (20261205090000).
INSERT INTO fn_class (fn, class, why) VALUES
  ('search_leads', 'firm_scoped', 'a current member of the firm the call acts for finds that firm''s leads, each by the level rule; refused for anyone else');
-- Reports (20261204090000).
INSERT INTO fn_class (fn, class, why) VALUES
  ('firm_reports', 'firm_scoped', 'a current member of the firm the call acts for reads that firm''s reports, each record counted by the level rule and commission for an owner only; refused for anyone else');
-- Templates and replies (20261203090000).
INSERT INTO fn_class (fn, class, why) VALUES
  ('packet_firm', 'firm_scoped', 'the employer whose intake it is, or a current member of the firm it is with, reads that firm''s name and logo; refused for anyone else (P-3.1)'),
  ('firm_client_comparison', 'firm_scoped', 'a current member of the firm the call acts for reads that firm''s logo and whether it may make a client''s copy; refused for anyone else'),
  ('set_firm_logo', 'firm_scoped', 'a current owner of the firm named sets that firm''s logo; refused for anyone else'),
  ('firm_message_templates', 'firm_scoped', 'a current member of the firm the call acts for reads that firm''s templates; refused for anyone else'),
  ('set_firm_message_template', 'firm_scoped', 'a current owner of the firm named sets that firm''s template; refused for anyone else'),
  ('my_email_signature', 'own', 'the caller''s own email signature; about the caller only'),
  ('set_my_email_signature', 'own', 'the caller sets or clears their own email signature; about the caller only'),
  ('firm_mailbox_status', 'firm_scoped', 'a current owner of the firm named, or a support session there, reads how many of its members have connected a mailbox; refused for anyone else'),
  ('remind_to_connect_mailbox', 'firm_scoped', 'a current owner of the firm named queues a reminder to its members with no mailbox; refused for anyone else'),
  ('add_sender_signature', 'trigger', 'adds the sender''s own signature to a message the product records to send for them (direction outbound or sent), inside that insert'),
  ('account_certified_answers', 'firm_scoped', 'a current member of the firm the call acts for, who may see the account, reads what an intake could start from (#242); refused for anyone else'),
  ('start_broker_intake_from_certified', 'firm_scoped', 'a current member of the firm starts an opportunity''s intake from the account''s certified answers (#242), through start_broker_intake; the same refusal for another firm''s opportunity as for one that does not exist'),
  ('certified_answers_to_start_from', 'service_only', 'the newest certification still in force of another opportunity on the account, read inside account_certified_answers and start_broker_intake_from_certified, which check first; no API role can call it'),
  ('reply_to_peo', 'firm_scoped', 'a current member of the quote request''s firm, with a connected mailbox, replies on its PEO''s thread (BR-3.4); the same refusal for another firm''s quote request as for one that does not exist (4e)');
-- The duplicate warning for a new lead (20261202090000).
INSERT INTO fn_class (fn, class, why) VALUES
  ('duplicate_lead_check', 'firm_scoped', 'a current member of the firm the call acts for is told which of that firm''s leads and accounts match what they typed, masked where they may not see one; refused for anyone else');
-- Roles, teams and visibility (20261201090000).
INSERT INTO fn_class (fn, class, why) VALUES
  ('change_member', 'firm_scoped', 'a current owner of the firm named gives one of that firm''s members another role or team; refused for anyone else'),
  ('save_team', 'firm_scoped', 'a current owner of the firm named makes, renames or moves one of that firm''s teams; refused for anyone else'),
  ('delete_team', 'firm_scoped', 'a current owner of the firm named deletes one of that firm''s teams; refused for anyone else'),
  ('set_firm_visibility', 'firm_scoped', 'a current owner of the firm named sets that firm''s visibility; refused for anyone else'),
  ('firm_teams_page', 'firm_scoped', 'a current owner of the firm named (or support) reads that firm''s teams and members; refused for anyone else');
-- Import (20261130090000).
INSERT INTO fn_class (fn, class, why) VALUES
  ('import_preview', 'firm_scoped', 'an owner or a lead of the firm the call acts for reads what rows would make; nothing is made; refused for anyone else'),
  ('start_import', 'firm_scoped', 'an owner or a lead of the firm the call acts for starts an import of that firm; refused for anyone else'),
  ('import_rows', 'firm_scoped', 'the person who started an import of the firm the call acts for sends its rows; PT404 for another firm''s import as for one that is not there'),
  ('imports_list', 'firm_scoped', 'an owner or a lead of the firm the call acts for reads that firm''s imports; refused for anyone else'),
  ('import_problems', 'firm_scoped', 'an owner or the lead who ran it reads an import of the firm the call acts for; PT404 for another firm''s'),
  ('undo_import', 'firm_scoped', 'an owner or the lead who ran it undoes an import of the firm the call acts for; PT404 for another firm''s');
-- Home (20261128090000).
INSERT INTO fn_class (fn, class, why) VALUES
  ('home_page', 'firm_scoped', 'a current member of the firm the call acts for reads that firm''s Home, each line and count by the level rule; refused for anyone else');
-- One firm at a time (CRM-S1.1b).
INSERT INTO fn_class (fn, class, why) VALUES
  ('address_admits_firm', 'service_only', 'whether the firm address a request was made at admits a firm: firm_role() asks it; not callable through the API');
UPDATE fn_class SET story = 'CRM-P2.2' WHERE fn = 'intake_accepts_files';

INSERT INTO fn_class (fn, class, why)
SELECT unnest(ARRAY[
  'ai_event_names_ok', 'ai_event_retention', 'chamber_data_census_row_error', 'chamber_data_error', 'chamber_data_field_kind',
  'chamber_data_is_text', 'chamber_data_is_whole_number', 'chamber_data_person_error', 'chamber_data_row_field_kind',
  'chamber_data_row_list_max', 'chamber_data_scalar_reason', 'chamber_transcript_error', 'closed_draft_retention', 'default_firm_id',
  'email_event_retention', 'extra_answer_value_is_valid', 'extra_answers_error', 'intake_answers_present', 'intake_conflicting_required',
  'intake_consent_version', 'intake_deletion_max_attempts', 'intake_draft_retention', 'intake_missing_required', 'intake_required_items',
  'is_prospect_visible_status', 'is_reviewable_field', 'is_source_code', 'is_us_state_code', 'is_valid_phone', 'membership_is_current',
  'ops_alert_rules', 'ops_clean_code', 'ops_event_retention', 'ops_redact', 'provenance_entry_status', 'provenance_source_is_valid',
  'search_lower', 'second_factor_rule_met', 'submitted_record_retention'
]), 'public', 'a constant or a pure check of what it is given; reads no one''s data';

INSERT INTO fn_class (fn, class, why)
SELECT unnest(ARRAY[
  'claim_document_scans', 'claim_intake_deletions', 'claim_ops_alerts', 'claim_outbox_events', 'complete_intake_deletion',
  'current_owner_firm_ids', 'current_member_firm_ids', 'caller_is_firm_member', 'firm_activity_append', 'firm_activity_append_once', 'firm_activity_insert', 'firm_activity_resolve',
  'guard_invitation_mail_rate', 'prune_firm_activity', 'record_firm_activity', 'record_firm_event',
  'export_source_accounts', 'export_source_firm_activity', 'export_source_referral_partners',
  'complete_outbox_event', 'end_membership_now', 'outbox_owner_recipients', 'outbox_admin_recipients', 'prune_firm_outbox_events', 'consume_global_ai_budget', 'consume_ip_quota', 'document_scan_orphans', 'drop_mailboxes_of_former_members', 'enqueue_certification_notifications',
  'expire_idle_intakes', 'fail_document_scan', 'fail_intake_deletion', 'fail_outbox_event', 'finish_inbound_attachment',
  'freeze_outbox_message', 'intake_deletion_files', 'intake_owner_verified', 'intake_stored_files', 'issue_quote_request_address',
  'next_submission_reference', 'note_intake_milestone', 'note_outbox_config_problem', 'ops_alert_events', 'prune_ai_extraction_events',
  'queue_draft_expiry_reminders', 'queue_retention_deletions', 'reap_outbox_events', 'reconcile_outbox_events', 'record_census_template_scan',
  'record_document_scan', 'record_document_uploaded', 'record_invitation_delivery', 'record_email_delivery_event', 'record_inbound_attachment', 'record_inbound_mail', 'record_reply_suggestion',
  'record_ops_event', 'requeue_document_scan', 'requeue_outbox_event', 'run_retention'
]), 'service_only', 'not executable through the API: the service role''s work (the scheduled jobs and edge functions), or a helper the firm-scoped functions call after their own check';

INSERT INTO fn_class (fn, class, why)
SELECT unnest(ARRAY[
  'certify_extra_answers', 'documents_limit_unstored', 'documents_refuse_deleting_intake', 'drop_mailbox_without_role',
  'record_membership_change', 'record_send_activity', 'keep_suspension', 'drop_mailbox_when_membership_ends',
  'refuse_note_on_closing_firm', 'end_alert_of_closed_firm', 'enqueue_submission_notifications', 'queue_firm_signup_emails', 'queue_firm_decision_email', 'queue_peo_request_email', 'queue_client_packet_sent', 'handle_new_user', 'keep_deletion_firm', 'keep_firm_owner', 'log_quote_request_change',
  'log_quote_request_note_change', 'note_held_mail', 'peo_profile_template_check', 'queue_peo_mail_alert', 'record_certification',
  'record_certified_extra_answers', 'record_document_event', 'refuse_peo_firm_address', 'reset_reviews_on_answer_change',
  'snapshot_certified_evidence', 'stamp_message_firm', 'sync_submission_workflow', 'track_certification_milestone', 'track_email_verified',
  'track_intake_milestones', 'validate_certification'
]), 'trigger', 'a trigger function: not executable through the API';

-- CRM-S3.3b (20261117100000_queue_query.sql): the queue's query. The two functions the browser calls read the queue's rows through
-- advisor_list_submissions (its firm rule); the filter, sort and row helpers they call are executable by no API role, so they are
-- not privileged and need no entry.
INSERT INTO fn_class (fn, class, why) VALUES
  ('queue_list_submissions', 'firm_scoped', 'one page of the queue, filtered and sorted, with its total: the caller''s own firm only, through advisor_list_submissions (4e; supabase/tests/queue_query.sql)'),
  ('queue_view_counts', 'firm_scoped', 'the count of each view of the queue: the caller''s own firm only, through advisor_list_submissions (4e; supabase/tests/queue_query.sql)'),
  ('menu_counts', 'firm_scoped', 'the numbers on the menu: the caller''s own firm only, through is_firm_member (4e; supabase/tests/menu_counts.sql)'),
  ('inbox_list', 'firm_scoped', 'one page of the inbox: the firm named (a current member of it at this address), the messages on the threads they may see, never another firm''s (4e; supabase/tests/inbox.sql)'),
  ('inbox_view_counts', 'firm_scoped', 'the inbox''s view counts, for the firm named only (4e)'),
  ('leads_list', 'firm_scoped', 'one page of the leads table: the firm named (a current member of it at this address), the leads they may see by level, never another firm''s (4e; supabase/tests/leads_query.sql)'),
  ('leads_view_counts', 'firm_scoped', 'the leads table''s view counts, for the firm named only (4e)'),
  ('quotes_list', 'firm_scoped', 'one page of the quotes table: the firm named (a current member of it at this address), the quotes they may see by level, never another firm''s (4e; supabase/tests/quotes_query.sql)'),
  ('quotes_view_counts', 'firm_scoped', 'the quotes table''s view counts, for the firm named only (4e)'),
  ('bulk_quotes_change', 'firm_scoped', 'a current member of the firm the call acts for changes the owner of the opportunities of the quotes the level rule gives them, or closes their quote requests; another firm''s quote is just not available (4e; supabase/tests/quotes_bulk.sql)'),
  ('accounts_list', 'firm_scoped', 'one page of the accounts table: the firm named (a current member of it at this address), the accounts they may see by level, never another firm''s (4e; supabase/tests/accounts_query.sql)'),
  ('accounts_view_counts', 'firm_scoped', 'the count of each view of the accounts table: the same firm and the same accounts as the list (4e; supabase/tests/accounts_query.sql)'),
  ('firm_member_choices', 'firm_scoped', 'the firm''s current members by id and name, to a member of that firm at this address (4e; supabase/tests/accounts_query.sql)');

-- Lines (ADR 0029; 20261126090000_lines.sql; supabase/tests/lines.sql). The new trigger functions and the two helpers that say what a line's quote holds are
-- neither definer functions nor executable by an API role, so the gate does not ask for them.
INSERT INTO fn_class (fn, class, why) VALUES
  ('quote_lines', 'public', 'a constant: the lines an opportunity, an intake and a market can be of; their check constraints call it as whoever writes the row, a prospect starting an intake included');

-- Everything wrong between the registry and the catalogue, one per line, or NULL. It reads which functions exist and who may
-- execute them, never what a function says.
CREATE FUNCTION pg_temp.function_gate_problems() RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  found text;
  out text[] := '{}';
BEGIN
  SELECT string_agg(p.proname, ', ' ORDER BY p.proname) INTO found
  FROM pg_proc p
  WHERE p.pronamespace = 'public'::regnamespace
    AND (p.prosecdef OR has_function_privilege('anon', p.oid, 'EXECUTE') OR has_function_privilege('authenticated', p.oid, 'EXECUTE'))
    AND NOT EXISTS (SELECT 1 FROM fn_class c WHERE c.fn = p.proname);
  IF found IS NOT NULL THEN out := out || ('privileged functions not in the registry: ' || found); END IF;

  SELECT string_agg(c.fn, ', ' ORDER BY c.fn) INTO found
  FROM fn_class c
  WHERE NOT EXISTS (
    SELECT 1 FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace AND p.proname = c.fn
      AND (p.prosecdef OR has_function_privilege('anon', p.oid, 'EXECUTE') OR has_function_privilege('authenticated', p.oid, 'EXECUTE'))
  );
  IF found IS NOT NULL THEN out := out || ('registered functions that are gone or no longer privileged: ' || found); END IF;

  SELECT string_agg(DISTINCT p.proname, ', ' ORDER BY p.proname) INTO found
  FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace
    AND p.proname IN (SELECT fn FROM fn_class) AND (SELECT count(*) FROM pg_proc q WHERE q.pronamespace = 'public'::regnamespace AND q.proname = p.proname) > 1;
  IF found IS NOT NULL THEN out := out || ('registered names that are overloaded: ' || found); END IF;

  SELECT string_agg(c.fn, ', ' ORDER BY c.fn) INTO found
  FROM fn_class c JOIN pg_proc p ON p.pronamespace = 'public'::regnamespace AND p.proname = c.fn
  WHERE c.class IN ('service_only', 'trigger')
    AND (has_function_privilege('anon', p.oid, 'EXECUTE') OR has_function_privilege('authenticated', p.oid, 'EXECUTE'));
  IF found IS NOT NULL THEN out := out || ('registered as not callable through the API but executable by anon or authenticated: ' || found); END IF;

  SELECT string_agg(c.fn, ', ' ORDER BY c.fn) INTO found
  FROM fn_class c JOIN pg_proc p ON p.pronamespace = 'public'::regnamespace AND p.proname = c.fn
  WHERE c.class = 'trigger' AND p.prorettype <> 'trigger'::regtype;
  IF found IS NOT NULL THEN out := out || ('registered as triggers but not trigger functions: ' || found); END IF;

  SELECT string_agg(c.fn, ', ' ORDER BY c.fn) INTO found
  FROM fn_class c WHERE c.class = 'firm_scoped' AND NOT EXISTS (SELECT 1 FROM fprobe f WHERE f.fn = c.fn);
  IF found IS NOT NULL THEN out := out || ('firm-scoped functions with no two-firm probe: ' || found); END IF;

  SELECT string_agg(f.fn, ', ' ORDER BY f.fn) INTO found
  FROM fprobe f WHERE NOT EXISTS (SELECT 1 FROM fn_class c WHERE c.fn = f.fn AND c.class = 'firm_scoped');
  IF found IS NOT NULL THEN out := out || ('probed functions not registered as firm-scoped: ' || found); END IF;

  SELECT string_agg(c.fn, ', ' ORDER BY c.fn) INTO found
  FROM fn_class c WHERE c.class = 'deferred' AND c.story IS NULL;
  IF found IS NOT NULL THEN out := out || ('deferred functions that name no story: ' || found); END IF;

  -- A function the API lists for advisors or admins only can't be registered as a person's own, a constant or the service's.
  SELECT string_agg(c.fn, ', ' ORDER BY c.fn) INTO found
  FROM fn_class c JOIN callable k ON k.fn LIKE c.fn || '(%' WHERE k.audience IN ('advisor', 'admin') AND c.class NOT IN ('firm_scoped', 'platform_wide', 'deferred');
  IF found IS NOT NULL THEN out := out || ('advisor or admin functions registered as neither firm-scoped, platform-wide nor deferred: ' || found); END IF;

  RETURN array_to_string(out, E'\n');
END $$;

DO $$
DECLARE problems text := pg_temp.function_gate_problems();
BEGIN
  IF problems <> '' THEN RAISE EXCEPTION E'FAIL: privileged functions and the registry disagree:\n%', problems; END IF;
  RAISE NOTICE 'data_isolation: % privileged functions registered (% firm-scoped, each probed with two firms)',
    (SELECT count(*) FROM fn_class), (SELECT count(*) FROM fn_class WHERE class = 'firm_scoped');
END $$;

-- The gate can fail: each of these is a function it must refuse, put in and taken out again.
DO $$
DECLARE
  problems text;
  case_name text;
  stmt text;
  wanted text;
BEGIN
  FOR case_name, stmt, wanted IN VALUES
    ('a new SECURITY DEFINER function nobody registered',
     'CREATE FUNCTION public.zz_unregistered() RETURNS int LANGUAGE sql SECURITY DEFINER SET search_path = public AS $f$ SELECT 1 $f$',
     'not in the registry: zz_unregistered'),
    ('a new function the API roles can execute, nobody registered',
     'CREATE FUNCTION public.zz_callable() RETURNS int LANGUAGE sql SET search_path = public AS $f$ SELECT 1 $f$; GRANT EXECUTE ON FUNCTION public.zz_callable() TO authenticated',
     'not in the registry: zz_callable'),
    ('a registered function that is gone',
     'INSERT INTO fn_class VALUES (''zz_gone'', ''public'', NULL, ''x'')',
     'gone or no longer privileged: zz_gone'),
    ('a service-only function the API roles can execute',
     'UPDATE fn_class SET class = ''service_only'' WHERE fn = ''has_role''',
     'not callable through the API but executable by anon or authenticated: has_role'),
    ('a firm-scoped function with no two-firm probe',
     'DELETE FROM fprobe WHERE fn = ''set_submission_status''',
     'with no two-firm probe: set_submission_status'),
    ('a probe of a function registered as something else',
     'UPDATE fn_class SET class = ''platform_wide'' WHERE fn = ''set_submission_status''',
     'probed functions not registered as firm-scoped: set_submission_status'),
    ('an advisor-only function registered as a person''s own',
     'UPDATE fn_class SET class = ''own'' WHERE fn = ''advisor_list_submissions''',
     'registered as neither firm-scoped, platform-wide nor deferred: advisor_list_submissions'),
    ('a deferred function naming no story',
     'UPDATE fn_class SET story = NULL WHERE fn = ''intake_accepts_files''',
     'name no story: intake_accepts_files'),
    ('an overloaded name',
     'CREATE FUNCTION public.has_role(x int) RETURNS int LANGUAGE sql AS $f$ SELECT 1 $f$',
     'overloaded: has_role'),
    ('the old three-argument referral-partner write path back beside the firm-scoped one (the console migration once did this)',
     'CREATE FUNCTION public.advisor_add_referral_partner(a text, b text, c text) RETURNS int LANGUAGE sql AS $f$ SELECT 1 $f$',
     'overloaded: advisor_add_referral_partner'),
    ('the old three-argument referral-partner edit path back',
     'CREATE FUNCTION public.advisor_update_referral_partner(a text, b text, c text) RETURNS int LANGUAGE sql AS $f$ SELECT 1 $f$',
     'overloaded: advisor_update_referral_partner')
  LOOP
    BEGIN
      EXECUTE stmt;
      problems := pg_temp.function_gate_problems();
      IF problems NOT LIKE '%' || wanted || '%' THEN
        RAISE EXCEPTION 'FAIL: the function gate accepted %: %', case_name, COALESCE(NULLIF(problems, ''), 'no problem at all');
      END IF;
      RAISE EXCEPTION USING ERRCODE = 'ZZ999', MESSAGE = 'rolled back';
    EXCEPTION WHEN OTHERS THEN
      IF SQLSTATE <> 'ZZ999' THEN RAISE; END IF;
    END;
  END LOOP;
  RAISE NOTICE 'data_isolation: the function gate fails on the unregistered, unprobed and misregistered functions it should';
END $$;

-- ---------- 5e. every stored secret is listed, out of every caller's reach and returned by no function (CRM-P2.2, D-24, D-28) ----------
-- A token, key, password or ciphertext the product stores for a third party (a broker's mailbox) or hands out once and keeps only as a hash
-- (an invitation's link) is listed here, column by column, with what it is. The catalogue is compared with the list, so a table added
-- later with a column named like a secret (a linked CRM's token, in the epic that adds linked CRMs) fails the build until it is listed
-- and passes only when:
--   * its table is registered in 5a (a firm's table with a probe, or a closed one), as every table must be;
--   * every caller, signed out or in, is refused when it reads, writes or filters on the column (by trying, not by reading a policy);
--   * no view depends on it, no function the API roles can run returns its table's row type, and no publication streams it;
--   * every function the API roles can run that names its table is on the list of functions swept below, and none of them returns a value
--     that was planted in the column, called as every caller.
-- A function that names a secret's table and the API roles can't run is the service role's, or a trigger's: allowed.
CREATE TEMP TABLE secret_columns (tbl text NOT NULL, col text NOT NULL, kind text NOT NULL CHECK (kind IN ('ciphertext', 'hash')), why text NOT NULL, PRIMARY KEY (tbl, col));
INSERT INTO secret_columns VALUES
  ('public.broker_mailboxes', 'token_ciphertext', 'ciphertext', 'a broker''s mailbox refresh token, sealed by the mailbox function; only the sending function reads it back'),
  ('public.broker_mailboxes', 'token_iv', 'ciphertext', 'the sealing''s initialisation vector, kept with the ciphertext it belongs to'),
  ('public.firm_invitations', 'token_hash', 'hash', 'the SHA-256 of an invitation link''s secret; the link itself is mailed once and never kept'),
  ('public.intake_invitations', 'token_hash', 'hash', 'the SHA-256 of a broker-started intake''s invitation link (5.3, D-1711); the link itself is mailed once and never kept'),
  ('public.bundle_links', 'token_hash', 'hash', 'the SHA-256 of a bundle link''s token (6.6b, ADR 0003); the token is answered once to the advisor who issues it and never kept'),
  ('public.conversation_message_files', 'token_hash', 'hash', 'the SHA-256 of a file link''s token (6.3, D-605); the token is answered only to send-mail, which puts it in the message, and never kept');
-- The functions the API roles can run that name a secret's table, each swept below as every caller with a statement that calls it.
CREATE TEMP TABLE secret_readers (fn text PRIMARY KEY, call text NOT NULL);
INSERT INTO secret_readers VALUES
  ('my_mailbox()', $$SELECT public.my_mailbox()::text$$),
  -- CRM-X2.1: whether each member has a mailbox, never what is in it; and the reminder, which queues an email naming the member's address alone.
  ('firm_mailbox_status(p_firm_id uuid)', $$SELECT public.firm_mailbox_status({firm_a})::text$$),
  ('remind_to_connect_mailbox(p_firm_id uuid)', $$SELECT public.remind_to_connect_mailbox({firm_a})::text || (SELECT string_agg(o.payload::text, ',') FROM public.outbox_events o WHERE o.kind = 'mailbox_reminder')$$),
  -- #237: an opportunity's Activity names its intake's invitations (who was invited and reminded, by name); it answers the invitee and never the link's token.
  ('opportunity_activity(p_firm_id uuid, p_opportunity_id uuid, p_filter text, p_limit integer, p_offset integer)',
   $$SELECT public.opportunity_activity({firm_a}, (SELECT o.id FROM public.opportunities o WHERE o.firm_id = {firm_a} AND o.intake_id IS NOT NULL ORDER BY o.id LIMIT 1), 'all', 100, 0)::text$$),
  -- CRM-E1.2a: the send reads the caller's own mailbox address, the read whether it is connected; neither returns the token.
  ('send_conversation_message(p_contact_id uuid, p_lead_id uuid, p_subject text, p_body text, p_cc text[], p_in_reply_to uuid, p_firm_id uuid, p_document_ids uuid[])',
   $$SELECT public.send_conversation_message(p_contact_id => (SELECT c.id FROM public.contacts c WHERE c.firm_id = {firm_a} AND c.email IS NOT NULL ORDER BY c.created_at, c.id LIMIT 1), p_subject => 'Probe', p_body => 'Probe', p_firm_id => {firm_a})::text$$),
  ('conversation_for(p_contact_id uuid, p_lead_id uuid, p_firm_id uuid)',
   $$SELECT public.conversation_for(p_contact_id => (SELECT c.id FROM public.contacts c WHERE c.firm_id = {firm_a} ORDER BY c.created_at, c.id LIMIT 1), p_firm_id => {firm_a})::text$$),
  ('firm_pending_invitations(p_firm_id uuid)', $$SELECT COALESCE(string_agg(f::text, ','), '') FROM public.firm_pending_invitations({firm_a}) f$$),
  ('invite_member(p_firm_id uuid, p_email text, p_role text, p_team_id uuid, p_token_hash text)',
   $$SELECT COALESCE(string_agg(f::text, ','), '') FROM public.invite_member({firm_a}, 'secret-probe@example.test', 'agent', NULL, repeat('b', 64)) f$$),
  ('resend_invitation(p_invitation_id uuid, p_token_hash text)', $$SELECT COALESCE(string_agg(f::text, ','), '') FROM public.resend_invitation({inv_a}, repeat('a', 64)) f$$),
  ('cancel_invitation(p_invitation_id uuid)', $$SELECT public.cancel_invitation({inv_a})::text$$),
  -- 5.3: the invitation of a broker-started intake. Each reads its row to check the hash given, or to say where it stands; none answers the hash.
  ('invite_intake_client(p_intake_id uuid, p_email text, p_contact_name text, p_token_hash text)',
   $$SELECT COALESCE(string_agg(f::text, ','), '') FROM public.invite_intake_client((SELECT s.id FROM public.chamber_sessions s WHERE s.firm_id = {firm_a} ORDER BY s.created_at, s.id LIMIT 1), 'secret-probe@example.test', NULL, repeat('b', 64)) f$$),
  ('remind_intake_invite(p_intake_id uuid, p_token_hash text)',
   $$SELECT COALESCE(string_agg(f::text, ','), '') FROM public.remind_intake_invite((SELECT s.id FROM public.chamber_sessions s WHERE s.firm_id = {firm_a} ORDER BY s.created_at, s.id LIMIT 1), repeat('a', 64)) f$$),
  ('peek_intake_invite(p_token_hash text, p_firm_address text)',
   $$SELECT COALESCE(string_agg(f::text, ','), '') FROM public.peek_intake_invite(repeat('a', 64), 'acme-advisory') f$$),
  ('accept_intake_invite(p_token_hash text, p_firm_address text)', $$SELECT public.accept_intake_invite(repeat('a', 64), 'acme-advisory')::text$$),
  -- 5.6 (D-1881): the employer's view reads the invitation for who sent it; never the link's hash.
  ('my_intake_firms()', $$SELECT COALESCE(string_agg(f::text, ','), '') FROM public.my_intake_firms() f$$),
  ('intake_invite_status(p_intake_id uuid)',
   $$SELECT public.intake_invite_status((SELECT s.id FROM public.chamber_sessions s WHERE s.firm_id = {firm_a} ORDER BY s.created_at, s.id LIMIT 1))::text$$),
  ('issue_bundle_link(p_quote_request_id bigint, p_version integer, p_folder uuid, p_files jsonb, p_open_items jsonb)',
   $$SELECT public.issue_bundle_link((SELECT b.quote_request_id FROM public.bundle_links b WHERE b.firm_id = {firm_a} LIMIT 1), 1, gen_random_uuid(), '[{"name": "a.pdf", "what": "A"}]')::text$$),
  ('revoke_bundle_link(p_quote_request_id bigint, p_reason text)', $$SELECT public.revoke_bundle_link((SELECT b.quote_request_id FROM public.bundle_links b WHERE b.firm_id = {firm_a} LIMIT 1))::text$$),
  -- M-2.1: the send and the composer read the caller's own mailbox address, never its token; joining a link reads its hash to check the token given,
  -- and answers neither.
  ('send_to_peo(p_session_id uuid, p_peo text, p_to text[], p_subject text, p_note text)',
   $$SELECT public.send_to_peo((SELECT q.session_id FROM public.quote_requests q JOIN public.chamber_sessions s ON s.id = q.session_id WHERE s.firm_id = {firm_a} LIMIT 1), 'Probe PEO', ARRAY['peo@peo.example'], 'Probe', 'Probe')::text$$),
  -- M-2.3: the update reads only what send_to_peo reads, and the two certified versions' answers to name what changed by label, never a value.
  ('send_peo_update(p_session_id uuid, p_peo text, p_to text[], p_subject text, p_note text)',
   $$SELECT public.send_peo_update((SELECT q.session_id FROM public.quote_requests q JOIN public.chamber_sessions s ON s.id = q.session_id WHERE s.firm_id = {firm_a} LIMIT 1), 'Probe PEO', ARRAY['peo@peo.example'], 'Probe', 'Probe')::text$$),
  ('home_page(p_firm_id uuid, p_whose text, p_time_zone text)', $$SELECT public.home_page({firm_a}, 'everyone')::text$$),
  ('peo_send_context(p_session_id uuid, p_peo text)',
   $$SELECT public.peo_send_context((SELECT q.session_id FROM public.quote_requests q JOIN public.chamber_sessions s ON s.id = q.session_id WHERE s.firm_id = {firm_a} LIMIT 1), 'Probe PEO')::text$$),
  ('attach_peo_link(p_message_id bigint, p_link_id bigint, p_token text)',
   $$SELECT public.attach_peo_link((SELECT m.id FROM public.quote_request_messages m WHERE m.firm_id = {firm_a} AND m.direction = 'sent' LIMIT 1), (SELECT b.id FROM public.bundle_links b WHERE b.firm_id = {firm_a} LIMIT 1), 'probe')::text$$),
  -- M-2.4: a follow-up reads the caller's mailbox address and the newest link's revoke reason; a withdrawal and the closing withdrawal the address. None
  -- answers a token or its hash.
  ('follow_up_peo(p_quote_request_id bigint, p_to text[], p_subject text, p_note text)',
   $$SELECT public.follow_up_peo((SELECT b.quote_request_id FROM public.bundle_links b WHERE b.firm_id = {firm_a} LIMIT 1), ARRAY['peo@peo.example'], 'Probe', 'Probe')::text$$),
  ('withdraw_from_peo(p_quote_request_id bigint, p_to text[], p_subject text, p_note text, p_reason text)',
   $$SELECT public.withdraw_from_peo((SELECT b.quote_request_id FROM public.bundle_links b WHERE b.firm_id = {firm_a} LIMIT 1), ARRAY['peo@peo.example'], 'Probe', 'Probe', 'other')::text$$),
  ('reply_to_peo(p_quote_request_id bigint, p_to text[], p_subject text, p_note text)',
   $$SELECT public.reply_to_peo((SELECT b.quote_request_id FROM public.bundle_links b WHERE b.firm_id = {firm_a} LIMIT 1), ARRAY['peo@peo.example'], 'Probe', 'Probe')::text$$),
  ('close_submission_and_withdraw(p_session_id uuid, p_status text, p_note text, p_won_quote_request_id bigint, p_subject text, p_body text)',
   $$SELECT public.close_submission_and_withdraw((SELECT q.session_id FROM public.quote_requests q JOIN public.chamber_sessions s ON s.id = q.session_id WHERE s.firm_id = {firm_a} LIMIT 1), 'under_review', NULL, NULL, 'Probe', 'Probe')::text$$),
  ('accept_invitation(p_token_hash text, p_firm_address text)',
   $$SELECT COALESCE(string_agg(f::text, ','), '') FROM public.accept_invitation(repeat('c', 64), (SELECT address FROM public.firms WHERE id = {firm_a})) f$$);

CREATE FUNCTION pg_temp.secret_gaps() RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  gaps text := '';
  r record;
  who text;
  tname text;
  seen text;
  marker constant text := 'c0ffeec0ffee';
  call text;
  inv_a uuid;
BEGIN
  RESET ROLE;
  -- (a) A column named like a secret that is not listed.
  FOR r IN SELECT 'public.' || c.relname AS tbl, a.attname AS col
           FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid
           WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p') AND a.attnum > 0 AND NOT a.attisdropped
             AND a.attname ~* '(token|secret|cipher|passw|api_?key|credential|refresh|private_?key|_iv$)'
             AND a.atttypid IN ('text'::regtype, 'bytea'::regtype, 'jsonb'::regtype, 'varchar'::regtype)
           ORDER BY 1, 2 LOOP
    IF NOT EXISTS (SELECT 1 FROM secret_columns s WHERE s.tbl = r.tbl AND s.col = r.col) THEN
      gaps := gaps || format(E'\n  %s.%s is named like a secret and is not in the secrets list: say what it holds and close it to the API', r.tbl, r.col);
    END IF;
  END LOOP;
  FOR r IN SELECT * FROM secret_columns ORDER BY tbl, col LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = to_regclass(r.tbl) AND a.attname = r.col AND NOT a.attisdropped) THEN
      gaps := gaps || format(E'\n  %s.%s is in the secrets list but there is no such column', r.tbl, r.col);
      CONTINUE;
    END IF;
    -- (c) Every caller is refused, by trying: reading it, filtering on it, and writing it.
    FOREACH who IN ARRAY pg_temp.every_caller() || ARRAY['admin'] LOOP
      PERFORM pg_temp.become(who);
      IF pg_temp.attempt(format('SELECT %I FROM %s', r.col, r.tbl)) LIKE 'rows:%' THEN gaps := gaps || format(E'\n  %s reads %s.%s', who, r.tbl, r.col); END IF;
      IF pg_temp.attempt(format('SELECT 1 FROM %s WHERE %I IS NOT NULL', r.tbl, r.col)) LIKE 'rows:%' THEN gaps := gaps || format(E'\n  %s filters %s on %s', who, r.tbl, r.col); END IF;
      IF pg_temp.attempt(format('UPDATE %s SET %I = %I', r.tbl, r.col, r.col)) LIKE 'rows:%' THEN gaps := gaps || format(E'\n  %s writes %s.%s', who, r.tbl, r.col); END IF;
      RESET ROLE;
    END LOOP;
    -- (d) No view reads it.
    IF EXISTS (SELECT 1 FROM pg_depend d JOIN pg_rewrite w ON w.oid = d.objid JOIN pg_class v ON v.oid = w.ev_class
               WHERE d.classid = 'pg_rewrite'::regclass AND d.refobjid = to_regclass(r.tbl) AND v.relkind IN ('v', 'm')) THEN
      gaps := gaps || format(E'\n  a view reads %s, which holds a secret (%s)', r.tbl, r.col);
    END IF;
    -- (e) No function the API roles can run returns the table's row type, and no publication streams it.
    IF EXISTS (SELECT 1 FROM pg_proc p WHERE p.prorettype = to_regtype(r.tbl)
               AND (has_function_privilege('anon', p.oid, 'EXECUTE') OR has_function_privilege('authenticated', p.oid, 'EXECUTE'))) THEN
      gaps := gaps || format(E'\n  a function the API roles can run returns a %s row, which holds a secret (%s)', r.tbl, r.col);
    END IF;
    IF EXISTS (SELECT 1 FROM pg_publication_tables t WHERE t.schemaname || '.' || t.tablename = r.tbl) THEN
      gaps := gaps || format(E'\n  a publication streams %s, which holds a secret (%s)', r.tbl, r.col);
    END IF;
  END LOOP;
  -- (f) A function the API roles can run that names a secret's table is on the swept list.
  FOR r IN SELECT DISTINCT p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' AS sig, s.tbl
           FROM pg_proc p JOIN secret_columns s ON p.prosrc ~* ('\m' || split_part(s.tbl, '.', 2) || '\M')
           WHERE p.pronamespace = 'public'::regnamespace
             AND (has_function_privilege('anon', p.oid, 'EXECUTE') OR has_function_privilege('authenticated', p.oid, 'EXECUTE'))
           ORDER BY 1 LOOP
    IF NOT EXISTS (SELECT 1 FROM secret_readers s WHERE s.fn = r.sig) THEN
      gaps := gaps || format(E'\n  %s can be run through the API and names %s, which holds a secret: sweep it in secret_readers, or revoke it', r.sig, r.tbl);
    END IF;
  END LOOP;
  -- (g) Each swept function, as every caller, with a value planted in every secret column: nothing planted comes back. The plant is rolled back.
  BEGIN
    inv_a := (SELECT i.id FROM public.firm_invitations i WHERE i.firm_id = pg_temp.id('firm_a') ORDER BY i.created_at LIMIT 1);
    -- An invitation of an intake that sits on an opportunity of firm_a, for the plant to reach, if no test made one: an opportunity's Activity names the intake's
    -- invitations (#237), and the sweep proves it answers the invitee and never the link's token only if there is one to answer.
    IF NOT EXISTS (SELECT 1 FROM public.intake_invitations v JOIN public.opportunities o ON o.intake_id = v.intake_id WHERE o.firm_id = pg_temp.id('firm_a')) THEN
      INSERT INTO public.intake_invitations (firm_id, intake_id, email, contact_name, token_hash, expires_at)
      SELECT o.firm_id, o.intake_id, 'sweep@example.test', 'Sweep Probe', repeat('a', 64), now() + interval '7 days'
      FROM public.opportunities o WHERE o.firm_id = pg_temp.id('firm_a') AND o.intake_id IS NOT NULL ORDER BY o.id LIMIT 1;
    END IF;
    FOR r IN SELECT * FROM secret_columns s WHERE EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = to_regclass(s.tbl) AND a.attname = s.col AND NOT a.attisdropped) ORDER BY tbl, col LOOP
      -- Each row gets its own value (a hash column is unique, and exactly 64 hex characters), every one of them starting with the marker.
      EXECUTE format('UPDATE %s SET %I = %L || substr(md5(ctid::text) || md5(ctid::text || ''x'') || md5(ctid::text || ''y''), 1, %s)',
        r.tbl, r.col, marker, CASE WHEN r.kind = 'hash' THEN 52 ELSE 32 END);
    END LOOP;
    -- A mailbox to sweep, if no test connected one.
    IF NOT EXISTS (SELECT 1 FROM public.broker_mailboxes) THEN
      INSERT INTO public.broker_mailboxes (user_id, provider, address, scope, token_ciphertext, token_iv)
      VALUES (pg_temp.id('agent_2'), 'google', 'sweep@example.test', 's', marker || 'x', marker || 'y');
    END IF;
    FOR r IN SELECT * FROM secret_readers ORDER BY fn LOOP
      call := replace(replace(r.call, '{firm_a}', quote_literal(pg_temp.id('firm_a'))), '{inv_a}', quote_literal(inv_a));
      FOREACH who IN ARRAY pg_temp.every_caller() || ARRAY['admin'] LOOP
        seen := pg_temp.call_as(who, call);
        IF seen LIKE '%' || marker || '%' THEN gaps := gaps || format(E'\n  %s returned a stored secret to %s', r.fn, who); END IF;
      END LOOP;
    END LOOP;
    RAISE EXCEPTION USING ERRCODE = 'ZZ999', MESSAGE = gaps;
  EXCEPTION WHEN OTHERS THEN
    IF SQLSTATE <> 'ZZ999' THEN RAISE; END IF;
    GET STACKED DIAGNOSTICS seen = MESSAGE_TEXT;
    gaps := seen;
  END;
  RESET ROLE;
  RETURN NULLIF(gaps, '');
END $$;

DO $$
DECLARE g text := pg_temp.secret_gaps();
BEGIN
  IF g IS NOT NULL THEN RAISE EXCEPTION E'FAIL: stored secrets are not kept from the API:%', g; END IF;
  RAISE NOTICE 'data_isolation: % secret columns are closed to every caller and returned by no function', (SELECT count(*) FROM secret_columns);
END $$;

-- The gate can fail: a linked CRM's token table added with the usual care for its rows but none for its token; an open column; a view
-- over a secret; a function that hands one out; a column the list names that is not there.
DO $$
DECLARE g text;
BEGIN
  -- An unlisted token column, on a table that is otherwise registered and closed.
  CREATE TABLE public.probe_crm_links (id int PRIMARY KEY, crm_access_token text);
  ALTER TABLE public.probe_crm_links ENABLE ROW LEVEL SECURITY;
  g := pg_temp.secret_gaps();
  IF g IS NULL OR g NOT LIKE '%public.probe_crm_links.crm_access_token is named like a secret and is not in the secrets list%' THEN
    RAISE EXCEPTION E'FAIL: the gate passed an unlisted token column:%', g;
  END IF;
  -- Listed, and the API roles read it.
  INSERT INTO secret_columns VALUES ('public.probe_crm_links', 'crm_access_token', 'ciphertext', 'probe');
  GRANT SELECT, UPDATE ON public.probe_crm_links TO authenticated;
  CREATE POLICY p ON public.probe_crm_links FOR ALL TO authenticated USING (true);
  INSERT INTO public.probe_crm_links VALUES (1, 'x');
  g := pg_temp.secret_gaps();
  IF g IS NULL OR g NOT LIKE '%advisor reads public.probe_crm_links.crm_access_token%' OR g NOT LIKE '%advisor writes public.probe_crm_links.crm_access_token%'
     OR g NOT LIKE '%agent_b filters public.probe_crm_links on crm_access_token%' THEN
    RAISE EXCEPTION E'FAIL: the gate passed an open token column:%', g;
  END IF;
  -- Closed, but a view and a function hand it out.
  REVOKE ALL ON public.probe_crm_links FROM PUBLIC, anon, authenticated;
  DROP POLICY p ON public.probe_crm_links;
  INSERT INTO registry (src, scope, why) VALUES ('public.probe_crm_links', 'closed', 'probe');
  g := pg_temp.secret_gaps();
  IF g IS NOT NULL THEN RAISE EXCEPTION E'FAIL: the gate flagged a closed token column:%', g; END IF;
  CREATE VIEW public.probe_crm_view AS SELECT id, crm_access_token FROM public.probe_crm_links;
  g := pg_temp.secret_gaps();
  IF g IS NULL OR g NOT LIKE '%a view reads public.probe_crm_links%' THEN RAISE EXCEPTION E'FAIL: the gate passed a view over a token:%', g; END IF;
  DROP VIEW public.probe_crm_view;
  CREATE FUNCTION public.probe_crm_token() RETURNS text LANGUAGE sql SECURITY DEFINER SET search_path = public AS $f$ SELECT crm_access_token FROM public.probe_crm_links LIMIT 1 $f$;
  GRANT EXECUTE ON FUNCTION public.probe_crm_token() TO authenticated;
  g := pg_temp.secret_gaps();
  IF g IS NULL OR g NOT LIKE '%probe_crm_token() can be run through the API and names public.probe_crm_links%' THEN RAISE EXCEPTION E'FAIL: the gate passed a function over a token:%', g; END IF;
  -- Swept, it is caught by what it returns, not only by being unlisted.
  INSERT INTO secret_readers VALUES ('probe_crm_token()', $c$SELECT public.probe_crm_token()$c$);
  g := pg_temp.secret_gaps();
  IF g IS NULL OR g NOT LIKE '%probe_crm_token() returned a stored secret to advisor%' THEN RAISE EXCEPTION E'FAIL: the gate passed a function that returns a token:%', g; END IF;
  DELETE FROM secret_readers WHERE fn = 'probe_crm_token()';
  DROP FUNCTION public.probe_crm_token();
  CREATE FUNCTION public.probe_crm_row() RETURNS public.probe_crm_links LANGUAGE sql SECURITY DEFINER SET search_path = public AS $f$ SELECT * FROM public.probe_crm_links LIMIT 1 $f$;
  GRANT EXECUTE ON FUNCTION public.probe_crm_row() TO authenticated;
  g := pg_temp.secret_gaps();
  IF g IS NULL OR g NOT LIKE '%returns a public.probe_crm_links row%' THEN RAISE EXCEPTION E'FAIL: the gate passed a function that returns a token row:%', g; END IF;
  DROP FUNCTION public.probe_crm_row();
  -- A listed column that is not there.
  INSERT INTO secret_columns VALUES ('public.probe_crm_links', 'no_such_token', 'hash', 'probe');
  g := pg_temp.secret_gaps();
  IF g IS NULL OR g NOT LIKE '%public.probe_crm_links.no_such_token is in the secrets list but there is no such column%' THEN RAISE EXCEPTION E'FAIL: the gate passed a column that is not there:%', g; END IF;
  DELETE FROM secret_columns WHERE tbl = 'public.probe_crm_links';
  DELETE FROM registry WHERE src = 'public.probe_crm_links';
  DROP TABLE public.probe_crm_links;
  IF pg_temp.secret_gaps() IS NOT NULL THEN RAISE EXCEPTION E'FAIL: the probes were left behind:%', pg_temp.secret_gaps(); END IF;
  RAISE NOTICE 'data_isolation: the secrets gate fails on the unlisted, open and leaked tokens it should';
END $$;

-- ---------- 5. catalogue checks ----------
DO $$
DECLARE
  missing text;
  extra text;
  r record;
  n integer;
BEGIN
  -- (a) Every public table has row security on and a row in the matrix.
  SELECT string_agg(c.relname, ', ' ORDER BY c.relname) INTO missing
  FROM pg_class c
  WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p') AND NOT c.relrowsecurity;
  IF missing IS NOT NULL THEN RAISE EXCEPTION 'FAIL: public tables without row security: %', missing; END IF;

  SELECT string_agg(c.relname, ', ' ORDER BY c.relname) INTO missing
  FROM pg_class c
  WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p')
    AND NOT EXISTS (SELECT 1 FROM matrix m WHERE m.src = 'public.' || c.relname);
  IF missing IS NOT NULL THEN RAISE EXCEPTION 'FAIL: public tables missing from the data_isolation matrix: %', missing; END IF;

  -- (b) Every function the API roles can execute is in the allowlist, for the audience it says, and the
  --     allowlist names nothing that is gone.
  SELECT string_agg(f.sig, E'\n  ' ORDER BY f.sig) INTO missing
  FROM (
    SELECT p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' AS sig, p.oid, p.prosecdef
    FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace
  ) f
  WHERE (has_function_privilege('anon', f.oid, 'EXECUTE') OR has_function_privilege('authenticated', f.oid, 'EXECUTE'))
    AND NOT EXISTS (SELECT 1 FROM callable c WHERE c.fn = f.sig);
  IF missing IS NOT NULL THEN
    RAISE EXCEPTION E'FAIL: functions the API roles can execute that the data_isolation allowlist doesn''t cover (revoke them, or list them with a reason):\n  %', missing;
  END IF;

  SELECT string_agg(c.fn, ', ') INTO extra
  FROM callable c
  WHERE NOT EXISTS (
    SELECT 1 FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace AND p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' = c.fn
      AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
  );
  IF extra IS NOT NULL THEN RAISE EXCEPTION 'FAIL: the allowlist names functions signed-in callers can''t execute (or that are gone): %', extra; END IF;

  -- Signed-out callers reach exactly the 'anyone' functions; that includes every SECURITY DEFINER one they reach.
  FOR r IN
    SELECT p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' AS sig, p.prosecdef,
           has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_can, c.audience
    FROM pg_proc p JOIN callable c ON c.fn = p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')'
    WHERE p.pronamespace = 'public'::regnamespace
  LOOP
    IF r.anon_can <> (r.audience = 'anyone') THEN
      RAISE EXCEPTION 'FAIL: % is % to signed-out callers but listed for %', r.sig, CASE WHEN r.anon_can THEN 'executable' ELSE 'not executable' END, r.audience;
    END IF;
  END LOOP;
  SELECT string_agg(c.fn, ', ' ORDER BY c.fn) INTO missing
  FROM callable c JOIN pg_proc p ON p.pronamespace = 'public'::regnamespace AND p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' = c.fn
  -- firm_public_name is on the list on purpose (CRM-P1.3a): it is the one thing a firm address shows before sign-in: a firm's name, and nothing else (D-27).
  -- firm_takes_intakes (P-2.1) is the other: whether a firm's link takes intakes, a yes or no.
  WHERE p.prosecdef AND has_function_privilege('anon', p.oid, 'EXECUTE');
  IF missing IS DISTINCT FROM 'firm_public_name(p_address text), firm_takes_intakes(p_address text), has_role(_role app_role), is_advisor(), peek_intake_invite(p_token_hash text, p_firm_address text), report_client_event(p_kind text, p_code text, p_detail text, p_route text, p_session_id uuid)' THEN
    RAISE EXCEPTION 'FAIL: SECURITY DEFINER functions signed-out callers can run changed: %', missing;
  END IF;

  -- No trigger function is callable through the API (SR-1).
  SELECT string_agg(p.proname, ', ' ORDER BY p.proname) INTO missing
  FROM pg_proc p
  WHERE p.pronamespace = 'public'::regnamespace AND p.prorettype = 'trigger'::regtype
    AND (has_function_privilege('anon', p.oid, 'EXECUTE') OR has_function_privilege('authenticated', p.oid, 'EXECUTE'));
  IF missing IS NOT NULL THEN RAISE EXCEPTION 'FAIL: trigger functions the API roles can execute: %', missing; END IF;

  -- (c) Every bucket is private.
  SELECT string_agg(id, ', ') INTO missing FROM storage.buckets WHERE public IS DISTINCT FROM false;
  IF missing IS NOT NULL THEN RAISE EXCEPTION 'FAIL: public storage buckets: %', missing; END IF;
  IF (SELECT array_agg(id ORDER BY id) FROM storage.buckets) IS DISTINCT FROM ARRAY['bundle-links', 'contact-mail', 'documents', 'manuscripts', 'peo-mail', 'peo-templates', 'quarantine'] THEN
    RAISE EXCEPTION 'FAIL: expected exactly the bundle-links, contact-mail, documents, manuscripts, peo-mail, peo-templates and quarantine buckets';
  END IF;

  -- (d) The API roles hold no TRUNCATE (it ignores row security), REFERENCES or TRIGGER on any public table
  --     (SR-3), and nothing at all on the AI rate-limit tables (SR-4).
  SELECT string_agg(format('%s:%s:%s', c.relname, api.rolname, pr.priv), ', ' ORDER BY c.relname, api.rolname, pr.priv) INTO missing
  FROM pg_class c
  CROSS JOIN (VALUES ('anon'), ('authenticated')) api(rolname)
  CROSS JOIN (VALUES ('TRUNCATE'), ('REFERENCES'), ('TRIGGER')) pr(priv)
  WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p') AND has_table_privilege(api.rolname, c.oid, pr.priv);
  IF missing IS NOT NULL THEN RAISE EXCEPTION 'FAIL: API roles hold table privileges they never need: %', missing; END IF;

  SELECT string_agg(format('%s:%s', c.relname, api.rolname), ', ') INTO missing
  FROM pg_class c CROSS JOIN (VALUES ('anon'), ('authenticated')) api(rolname)
  WHERE c.relnamespace = 'public'::regnamespace AND c.relname IN ('ai_request_log', 'ai_ip_log', 'ai_global_usage')
    AND (has_table_privilege(api.rolname, c.oid, 'SELECT') OR has_table_privilege(api.rolname, c.oid, 'INSERT')
         OR has_table_privilege(api.rolname, c.oid, 'UPDATE') OR has_table_privilege(api.rolname, c.oid, 'DELETE'));
  IF missing IS NOT NULL THEN RAISE EXCEPTION 'FAIL: API roles can still reach the AI rate-limit tables: %', missing; END IF;

  -- A table created after the fix doesn't hand TRUNCATE back to the API roles.
  CREATE TABLE public.isolation_probe (id int);
  IF has_table_privilege('authenticated', 'public.isolation_probe', 'TRUNCATE') OR has_table_privilege('anon', 'public.isolation_probe', 'TRUNCATE') THEN
    RAISE EXCEPTION 'FAIL: a new table hands TRUNCATE to the API roles';
  END IF;
  DROP TABLE public.isolation_probe;

  -- (e) Every SECURITY DEFINER function pins its search_path, so a caller's schema can't redirect it.
  SELECT string_agg(p.proname, ', ' ORDER BY p.proname) INTO missing
  FROM pg_proc p
  WHERE p.pronamespace = 'public'::regnamespace AND p.prosecdef
    AND NOT EXISTS (SELECT 1 FROM unnest(COALESCE(p.proconfig, '{}')) cfg WHERE cfg LIKE 'search_path=%');
  IF missing IS NOT NULL THEN RAISE EXCEPTION 'FAIL: SECURITY DEFINER functions without a fixed search_path: %', missing; END IF;

  -- Revoking EXECUTE on trigger functions left the triggers working: a new account still gets its profile
  -- when the auth server (supabase_auth_admin) creates it, and prospects' writes in parts 1 to 3 fired the rest.
  SET LOCAL ROLE supabase_auth_admin;
  INSERT INTO auth.users (id, aud, role, email, is_anonymous, created_at, updated_at)
  VALUES ('00000000-0000-0000-0000-00000000beef', 'authenticated', 'authenticated', 'new@example.test', false, now(), now());
  RESET ROLE;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE user_id = '00000000-0000-0000-0000-00000000beef') THEN
    RAISE EXCEPTION 'FAIL: handle_new_user no longer gives a new account its profile';
  END IF;

  SELECT count(*) INTO n FROM callable;
  RAISE NOTICE 'data_isolation: catalogue cases passed (% tables and buckets in the matrix, % callable functions allowlisted)', (SELECT count(*) FROM matrix), n;
END $$;

\echo 'data_isolation: all cases passed'
