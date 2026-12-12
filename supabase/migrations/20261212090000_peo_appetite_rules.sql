-- Two more eligibility rules on a PEO's requirement profile (ADR 0031): the highest workers' comp experience mod it takes, and the NAICS codes it won't take.
-- PEOs publish both (Paychex's channel partner agreement: an experience mod no higher than 1.2; Insperity's 10-K: it avoids certain NAICS codes), and the
-- intake already holds what each is checked against (wc_experience_mod, naics_code). Each is null until sourced, as every rule is: "can't tell yet".
--
-- * peo_profile_versions.max_experience_mod numeric(4,2) and excluded_naics text[] (each 2 to 6 digits; one covers every code starting with it).
-- * peo_profile_version_error() restated from its only definition (20261115090000) with every line kept, and the two rules: their shape, a source only for
--   a rule that is set, and a source before publishing.
-- * admin_save_peo_profile() restated from 20261115110000, taking them; admin_recheck_peo_profile() restated from 20261115110000, carrying them into the
--   new version. peo_catalog() already returns every column of the version in use.
--
-- Deploy this migration before the front end that sends max_experience_mod or excluded_naics (src/data/peoEditor.ts): the older one never sends them.

SET lock_timeout = '5s';

ALTER TABLE public.peo_profile_versions ADD COLUMN max_experience_mod numeric(4, 2), ADD COLUMN excluded_naics text[];

-- A maximum experience mod as sent: null for none (not checked yet), else a JSON number kept to two decimal places, never rounded into one the admin didn't
-- type. The shape check refuses one out of range.
CREATE FUNCTION public.peo_profile_mod(p_value jsonb)
RETURNS numeric
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
BEGIN
  IF p_value IS NULL OR jsonb_typeof(p_value) = 'null' THEN
    RETURN NULL;
  END IF;
  IF jsonb_typeof(p_value) <> 'number' OR (p_value #>> '{}')::numeric <> round((p_value #>> '{}')::numeric, 2) THEN
    RAISE EXCEPTION 'A maximum experience mod is a number above 0 and up to 10, to two decimal places, such as 1.20' USING ERRCODE = '22023';
  END IF;
  RETURN (p_value #>> '{}')::numeric;
END;
$$;

REVOKE ALL ON FUNCTION public.peo_profile_mod(jsonb) FROM PUBLIC, anon, authenticated;

-- As 20261115090000 wrote it, with the two rules.
CREATE OR REPLACE FUNCTION public.peo_profile_version_error(v public.peo_profile_versions)
RETURNS text
LANGUAGE plpgsql
STABLE
SET search_path = public, pg_temp
AS $$
DECLARE
  -- sync:begin peo_profile_caps
  max_census_columns constant integer := 200;
  max_documents constant integer := 30;
  max_extra_questions constant integer := 30;
  max_choices constant integer := 20;
  max_list_items constant integer := 100;
  max_header constant integer := 100;
  max_text constant integer := 500;
  max_source_name constant integer := 300;
  max_link constant integer := 2000;
  max_headcount constant integer := 100000;
  max_experience_mod constant integer := 10;
  -- sync:end peo_profile_caps
  census_columns constant text[] := ARRAY[
    -- sync:begin peo_census_columns
    'first_name', 'last_name', 'relationship', 'dob', 'gender', 'hire_date', 'work_state', 'home_state', 'zip_code',
    'worksite', 'remote', 'travels', 'job_title', 'annual_salary', 'compensation_type', 'employment_type',
    'classification', 'coverage_tier', 'cobra', 'class_code'
    -- sync:end peo_census_columns
  ];
  census_formats constant text[] := ARRAY[
    -- sync:begin peo_census_formats
    'csv', 'xlsx'
    -- sync:end peo_census_formats
  ];
  document_categories constant text[] := ARRAY[
    -- sync:begin peo_document_categories
    'employee_census', 'benefits_summary', 'payroll_report', 'workers_comp_loss_runs', 'peo_invoice', 'prior_proposal', 'other'
    -- sync:end peo_document_categories
  ];
  question_kinds constant text[] := ARRAY[
    -- sync:begin peo_question_kinds
    'text', 'yes_no', 'number', 'choice'
    -- sync:end peo_question_kinds
  ];
  profile_parts constant text[] := ARRAY[
    -- sync:begin peo_profile_parts
    'answers', 'census_layout', 'documents', 'extra_questions', 'contacts',
    'min_headcount', 'states_served', 'excluded_industries', 'excluded_class_codes', 'min_enrolment_percent', 'max_experience_mod', 'excluded_naics'
    -- sync:end peo_profile_parts
  ];
  source_kinds constant text[] := ARRAY[
    -- sync:begin peo_source_kinds
    'document', 'person'
    -- sync:end peo_source_kinds
  ];
  layout jsonb := v.census_layout;
  item jsonb;
  bad text;
  part text;
  checked date;
  missing text;
BEGIN
  -- The answers it needs: intake fields (the roster's old name isn't one), each once, to quote or before signing.
  SELECT f INTO bad FROM unnest(v.needed_to_quote || v.needed_before_signing) f
  WHERE f IS NULL OR f = 'employees' OR public.chamber_data_field_kind(f) IS NULL LIMIT 1;
  IF FOUND THEN RETURN format('%s isn''t an answer the intake asks for', COALESCE(bad, 'An empty name')); END IF;
  -- What each PEO still needs counts each answer once, so none is both needed to quote and needed before signing.
  -- sync:begin peo_answer_listed_once
  IF cardinality(v.needed_to_quote || v.needed_before_signing) <> (SELECT count(DISTINCT f) FROM unnest(v.needed_to_quote || v.needed_before_signing) f) THEN
    RETURN 'Each answer is listed once: needed to quote, or needed only before signing';
  END IF;
  -- sync:end peo_answer_listed_once

  -- The census layout: a format we make, an optional template file, and 1 to 200 columns, each with its own
  -- header, filled from one of our census columns or left blank.
  IF layout IS NOT NULL THEN
    IF jsonb_typeof(layout) <> 'object' OR EXISTS (SELECT 1 FROM jsonb_object_keys(layout) k WHERE k NOT IN ('format', 'template_file', 'columns')) THEN
      RETURN 'A census layout has a format, a template file and columns, and nothing else';
    END IF;
    IF NOT COALESCE(layout ->> 'format' = ANY (census_formats), false) THEN
      RETURN 'A census file is CSV or xlsx';
    END IF;
    -- The PEO's own template file, when the census fills one (L-3.1): the template uploaded (its id in
    -- peo_census_templates, 20261115140000, which checks it is this PEO's), the sheet, the row its headers are on and
    -- the first row of data below them. Only an xlsx file can fill it.
    -- sync:begin peo_template_rules
    IF jsonb_typeof(layout -> 'template_file') IS DISTINCT FROM 'null' AND (
         jsonb_typeof(layout -> 'template_file') IS DISTINCT FROM 'object'
         OR EXISTS (SELECT 1 FROM jsonb_object_keys(layout -> 'template_file') k WHERE k NOT IN ('id', 'sheet', 'header_row', 'first_row'))
         OR jsonb_typeof(layout #> '{template_file,id}') IS DISTINCT FROM 'number'
         OR (layout #>> '{template_file,id}') !~ '^[1-9][0-9]{0,18}$'
         OR jsonb_typeof(layout #> '{template_file,sheet}') IS DISTINCT FROM 'string'
         OR char_length(btrim(layout #>> '{template_file,sheet}')) NOT BETWEEN 1 AND 31
         OR jsonb_typeof(layout #> '{template_file,header_row}') IS DISTINCT FROM 'number'
         OR jsonb_typeof(layout #> '{template_file,first_row}') IS DISTINCT FROM 'number'
         OR (layout #>> '{template_file,header_row}') !~ '^[1-9][0-9]{0,6}$'
         OR (layout #>> '{template_file,first_row}') !~ '^[1-9][0-9]{0,6}$'
         OR (layout #>> '{template_file,header_row}')::integer > 1000
         OR (layout #>> '{template_file,first_row}')::integer > 1048576
         OR (layout #>> '{template_file,first_row}')::integer <= (layout #>> '{template_file,header_row}')::integer) THEN
      RETURN 'A template workbook is the one uploaded, a sheet named in 1 to 31 characters, the row its headers are on (1 to 1,000) and the first row of data below them';
    END IF;
    IF jsonb_typeof(layout -> 'template_file') = 'object' AND layout ->> 'format' <> 'xlsx' THEN
      RETURN 'Only an xlsx census fills the PEO template workbook';
    END IF;
    -- sync:end peo_template_rules
    IF jsonb_typeof(layout -> 'columns') IS DISTINCT FROM 'array' OR jsonb_array_length(layout -> 'columns') NOT BETWEEN 1 AND max_census_columns THEN
      RETURN format('A census layout has 1 to %s columns', max_census_columns);
    END IF;
    FOR item IN SELECT c FROM jsonb_array_elements(layout -> 'columns') c LOOP
      IF jsonb_typeof(item) <> 'object' OR EXISTS (SELECT 1 FROM jsonb_object_keys(item) k WHERE k NOT IN ('header', 'from'))
         OR jsonb_typeof(item -> 'header') IS DISTINCT FROM 'string'
         OR char_length(btrim(item ->> 'header')) NOT BETWEEN 1 AND max_header THEN
        RETURN format('Each census column has a header of 1 to %s characters, and a census column it is filled from or none', max_header);
      END IF;
      IF jsonb_typeof(item -> 'from') IS DISTINCT FROM 'null' AND NOT COALESCE(item ->> 'from' = ANY (census_columns), false) THEN
        RETURN format('%s isn''t one of our census columns', item -> 'from');
      END IF;
    END LOOP;
    IF (SELECT count(DISTINCT lower(btrim(c ->> 'header'))) FROM jsonb_array_elements(layout -> 'columns') c) <> jsonb_array_length(layout -> 'columns') THEN
      RETURN 'Each census column has a header of its own';
    END IF;
  END IF;

  -- The documents: up to 30, each a kind of document we take and what exactly the PEO wants.
  IF jsonb_typeof(v.documents) <> 'array' OR jsonb_array_length(v.documents) > max_documents THEN
    RETURN format('A profile lists up to %s documents', max_documents);
  END IF;
  FOR item IN SELECT d FROM jsonb_array_elements(v.documents) d LOOP
    IF jsonb_typeof(item) <> 'object' OR EXISTS (SELECT 1 FROM jsonb_object_keys(item) k WHERE k NOT IN ('category', 'description'))
       OR NOT COALESCE(item ->> 'category' = ANY (document_categories), false) THEN
      RETURN 'Each document is one of the kinds of document the intake takes';
    END IF;
    IF jsonb_typeof(item -> 'description') IS DISTINCT FROM 'string' OR char_length(btrim(item ->> 'description')) NOT BETWEEN 1 AND max_text THEN
      RETURN format('Each document says what the PEO wants, in 1 to %s characters', max_text);
    END IF;
  END LOOP;

  -- The eligibility rules, each null until sourced.
  IF v.min_headcount IS NOT NULL AND v.min_headcount NOT BETWEEN 1 AND max_headcount THEN
    RETURN 'A minimum headcount is a whole number of employees from 1 to 100,000';
  END IF;
  IF v.states_served IS NOT NULL AND (cardinality(v.states_served) = 0
       OR EXISTS (SELECT 1 FROM unnest(v.states_served) st WHERE NOT public.is_us_state_code(st))
       OR cardinality(v.states_served) <> (SELECT count(DISTINCT st) FROM unnest(v.states_served) st)) THEN
    RETURN 'The states served are US state or territory codes such as CA, each once, and at least one';
  END IF;
  IF cardinality(v.excluded_industries) > max_list_items
     OR EXISTS (SELECT 1 FROM unnest(v.excluded_industries) i WHERE char_length(btrim(COALESCE(i, ''))) NOT BETWEEN 1 AND max_header OR i <> btrim(i)) THEN
    RETURN format('Up to %s excluded industries, each named in 1 to %s characters', max_list_items, max_header);
  END IF;
  IF cardinality(v.excluded_class_codes) > max_list_items
     OR EXISTS (SELECT 1 FROM unnest(v.excluded_class_codes) c WHERE c IS NULL OR c !~ '^[0-9]{4}$') THEN
    RETURN format('Up to %s excluded class codes, each four digits', max_list_items);
  END IF;
  IF v.min_enrolment_percent IS NOT NULL AND (v.min_enrolment_percent <= 0 OR v.min_enrolment_percent > 100) THEN
    RETURN 'A minimum participation is a percentage above 0 and up to 100';
  END IF;
  -- ADR 0031: the highest workers' comp experience mod the PEO takes, kept to two decimal places by its column, and the NAICS codes it won't take,
  -- each 2 to 6 digits (one covers every code that starts with it).
  IF v.max_experience_mod IS NOT NULL AND (v.max_experience_mod <= 0 OR v.max_experience_mod > max_experience_mod) THEN
    RETURN format('A maximum experience mod is a number above 0 and up to %s, to two decimal places, such as 1.20', max_experience_mod);
  END IF;
  IF cardinality(v.excluded_naics) > max_list_items
     OR EXISTS (SELECT 1 FROM unnest(v.excluded_naics) c WHERE c IS NULL OR c !~ '^[0-9]{2,6}$')
     OR cardinality(v.excluded_naics) <> (SELECT count(DISTINCT c) FROM unnest(v.excluded_naics) c) THEN
    RETURN format('Up to %s excluded NAICS codes, each 2 to 6 digits and each once', max_list_items);
  END IF;

  -- The extra questions: up to 30, each with a key of its own, its text and a kind; a choice has 2 to 20 choices.
  IF jsonb_typeof(v.extra_questions) <> 'array' OR jsonb_array_length(v.extra_questions) > max_extra_questions THEN
    RETURN format('A profile has up to %s extra questions', max_extra_questions);
  END IF;
  FOR item IN SELECT q FROM jsonb_array_elements(v.extra_questions) q LOOP
    IF jsonb_typeof(item) <> 'object' OR EXISTS (SELECT 1 FROM jsonb_object_keys(item) k WHERE k NOT IN ('key', 'text', 'kind', 'choices'))
       OR NOT COALESCE(item ->> 'key' ~ '^[a-z][a-z0-9_]{0,39}$', false) THEN
      RETURN 'Each extra question has a key of lower-case letters, digits and underscores, starting with a letter, up to 40 characters';
    END IF;
    IF jsonb_typeof(item -> 'text') IS DISTINCT FROM 'string' OR char_length(btrim(item ->> 'text')) NOT BETWEEN 1 AND max_text THEN
      RETURN format('Each extra question is 1 to %s characters', max_text);
    END IF;
    IF NOT COALESCE(item ->> 'kind' = ANY (question_kinds), false) THEN
      RETURN 'An extra question is answered as text, yes or no, a number, or a choice';
    END IF;
    IF (item ->> 'kind' = 'choice') <> (item ? 'choices') THEN
      RETURN 'A choice question lists its choices, and only a choice question has them';
    END IF;
    IF item ? 'choices' AND (jsonb_typeof(item -> 'choices') <> 'array'
         OR jsonb_array_length(item -> 'choices') NOT BETWEEN 2 AND max_choices
         OR EXISTS (SELECT 1 FROM jsonb_array_elements(item -> 'choices') c
                    WHERE jsonb_typeof(c) <> 'string' OR char_length(btrim(c #>> '{}')) NOT BETWEEN 1 AND max_header)
         OR (SELECT count(DISTINCT lower(btrim(c #>> '{}'))) FROM jsonb_array_elements(item -> 'choices') c) <> jsonb_array_length(item -> 'choices')) THEN
      RETURN format('A choice question has 2 to %s different choices, each 1 to %s characters', max_choices, max_header);
    END IF;
  END LOOP;
  IF (SELECT count(DISTINCT q ->> 'key') FROM jsonb_array_elements(v.extra_questions) q) <> jsonb_array_length(v.extra_questions) THEN
    RETURN 'Each extra question has a key of its own';
  END IF;

  -- Where each part was checked, and when. Each source belongs to a part the profile has; a rule or a census layout
  -- that is null is not sourced, so it has no source. A section with nothing in it can be sourced: the PEO asks for
  -- none.
  IF jsonb_typeof(v.sources) <> 'object' THEN
    RETURN 'The sources are one per part of the profile';
  END IF;
  FOR part, item IN SELECT key, value FROM jsonb_each(v.sources) LOOP
    IF NOT part = ANY (profile_parts) THEN
      RETURN format('A profile has no part called %s to source', part);
    END IF;
    IF (part = 'census_layout' AND v.census_layout IS NULL)
       OR (part = 'min_headcount' AND v.min_headcount IS NULL) OR (part = 'states_served' AND v.states_served IS NULL)
       OR (part = 'excluded_industries' AND v.excluded_industries IS NULL)
       OR (part = 'excluded_class_codes' AND v.excluded_class_codes IS NULL)
       OR (part = 'min_enrolment_percent' AND v.min_enrolment_percent IS NULL)
       OR (part = 'max_experience_mod' AND v.max_experience_mod IS NULL)
       OR (part = 'excluded_naics' AND v.excluded_naics IS NULL) THEN
      RETURN format('%s isn''t set, so it has no source', replace(part, '_', ' '));
    END IF;
    IF jsonb_typeof(item) <> 'object' OR EXISTS (SELECT 1 FROM jsonb_object_keys(item) k WHERE k NOT IN ('kind', 'name', 'role', 'link', 'checked_on'))
       OR NOT COALESCE(item ->> 'kind' = ANY (source_kinds), false) THEN
      RETURN 'A source is a document, or a named person at the PEO';
    END IF;
    IF jsonb_typeof(item -> 'name') IS DISTINCT FROM 'string' OR char_length(btrim(item ->> 'name')) NOT BETWEEN 1 AND max_source_name
       OR item ->> 'name' <> btrim(item ->> 'name') THEN
      RETURN format('A source is named, by its title or the person''s name, in 1 to %s characters', max_source_name);
    END IF;
    -- A document: its title, with a link when there is one. A person at the PEO: their name and role.
    IF item ->> 'kind' = 'person' AND (item ? 'link'
         OR jsonb_typeof(item -> 'role') IS DISTINCT FROM 'string' OR char_length(btrim(item ->> 'role')) NOT BETWEEN 1 AND max_header) THEN
      RETURN format('A person at the PEO is named with their role, of 1 to %s characters, and has no link', max_header);
    END IF;
    IF item ->> 'kind' = 'document' AND (item ? 'role' OR (item ? 'link' AND (jsonb_typeof(item -> 'link') <> 'string'
         OR item ->> 'link' !~ '^https?://[^\s]+$' OR char_length(item ->> 'link') > max_link))) THEN
      RETURN 'A document has no role, and its link, when it has one, is a web address starting http:// or https://';
    END IF;
    IF NOT COALESCE(item ->> 'checked_on' ~ '^\d{4}-\d{2}-\d{2}$', false) THEN
      RETURN 'Each source has the date it was checked, as YYYY-MM-DD';
    END IF;
    BEGIN
      checked := (item ->> 'checked_on')::date;
    EXCEPTION WHEN invalid_datetime_format OR datetime_field_overflow THEN
      RETURN format('%s isn''t a date', item ->> 'checked_on');
    END;
    -- One day of grace: an admin ahead of the database's clock enters their own today.
    IF checked > current_date
      -- sync:begin peo_check_grace_days
      + 1
      -- sync:end peo_check_grace_days
    THEN
      RETURN 'A source can''t be checked on a date that hasn''t come';
    END IF;
  END LOOP;

  -- A published version says where every part it holds came from, and holds something.
  IF v.status = 'published' THEN
    SELECT h.part INTO missing FROM (VALUES
      ('answers', cardinality(v.needed_to_quote || v.needed_before_signing) > 0),
      ('census_layout', v.census_layout IS NOT NULL),
      ('documents', jsonb_array_length(v.documents) > 0),
      ('extra_questions', jsonb_array_length(v.extra_questions) > 0),
      ('contacts', EXISTS (SELECT 1 FROM public.peo_contacts c WHERE c.profile_version_id = v.id)),
      ('min_headcount', v.min_headcount IS NOT NULL),
      ('states_served', v.states_served IS NOT NULL),
      ('excluded_industries', v.excluded_industries IS NOT NULL),
      ('excluded_class_codes', v.excluded_class_codes IS NOT NULL),
      ('min_enrolment_percent', v.min_enrolment_percent IS NOT NULL),
      ('max_experience_mod', v.max_experience_mod IS NOT NULL),
      ('excluded_naics', v.excluded_naics IS NOT NULL)
    ) AS h(part, holds)
    WHERE h.holds AND NOT v.sources ? h.part
    LIMIT 1;
    IF missing IS NOT NULL THEN
      RETURN format('Name where the %s came from, and when it was checked, before publishing', replace(missing, '_', ' '));
    END IF;
    IF v.sources = '{}'::jsonb THEN
      RETURN 'A profile with nothing sourced has nothing to publish';
    END IF;
  END IF;
  RETURN NULL;
END;
$$;

-- As 20261115110000 wrote it, taking the two rules.
CREATE OR REPLACE FUNCTION public.admin_save_peo_profile(p_peo_id bigint, p_profile jsonb, p_draft_revision uuid, p_in_use_version integer)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  draft public.peo_profile_versions;
  unknown text;
  contact jsonb;
  problem text;
  n integer := 0;
BEGIN
  IF NOT public.has_role('admin') THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(p_profile) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'A profile is an object' USING ERRCODE = '22023';
  END IF;
  SELECT string_agg(k, ', ' ORDER BY k) INTO unknown FROM jsonb_object_keys(p_profile) k
  WHERE k NOT IN ('needed_to_quote', 'needed_before_signing', 'census_layout', 'documents', 'min_headcount',
    'states_served', 'excluded_industries', 'excluded_class_codes', 'min_enrolment_percent', 'extra_questions',
    'sources', 'contacts', 'excluded_industry_codes', 'max_experience_mod', 'excluded_naics');
  IF unknown IS NOT NULL THEN
    RAISE EXCEPTION 'A profile has no %', unknown USING ERRCODE = '22023';
  END IF;
  -- Hold the PEO still, so two saves can't both make its next version.
  PERFORM 1 FROM public.peos WHERE id = p_peo_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'PEO not found' USING ERRCODE = 'PT404';
  END IF;

  SELECT * INTO draft FROM public.peo_profile_versions WHERE peo_id = p_peo_id AND status = 'draft';
  IF (FOUND AND p_draft_revision IS DISTINCT FROM draft.revision)
     OR (NOT FOUND AND (p_draft_revision IS NOT NULL OR p_in_use_version IS DISTINCT FROM
       (SELECT max(version) FROM public.peo_profile_versions WHERE peo_id = p_peo_id AND status = 'published'))) THEN
    RAISE EXCEPTION 'This draft changed since you opened it. Reload to see the latest' USING ERRCODE = 'PT409';
  END IF;
  IF draft.id IS NULL THEN
    INSERT INTO public.peo_profile_versions (peo_id, version, created_by)
    VALUES (p_peo_id, (SELECT COALESCE(max(version), 0) + 1 FROM public.peo_profile_versions WHERE peo_id = p_peo_id), auth.uid())
    RETURNING * INTO draft;
  END IF;

  UPDATE public.peo_profile_versions
  SET needed_to_quote = COALESCE(public.peo_profile_text_list(p_profile -> 'needed_to_quote', 'The answers needed to quote'), '{}'),
      needed_before_signing = COALESCE(public.peo_profile_text_list(p_profile -> 'needed_before_signing', 'The answers needed before signing'), '{}'),
      census_layout = NULLIF(p_profile -> 'census_layout', 'null'::jsonb),
      documents = COALESCE(NULLIF(p_profile -> 'documents', 'null'::jsonb), '[]'::jsonb),
      min_headcount = public.peo_profile_number(p_profile -> 'min_headcount', 'The minimum headcount', true),
      states_served = public.peo_profile_text_list(p_profile -> 'states_served', 'The states served'),
      excluded_industries = public.peo_profile_text_list(p_profile -> 'excluded_industries', 'The excluded industries'),
      excluded_industry_codes = COALESCE(NULLIF(p_profile -> 'excluded_industry_codes', 'null'::jsonb), '{}'::jsonb),
      excluded_class_codes = public.peo_profile_text_list(p_profile -> 'excluded_class_codes', 'The excluded class codes'),
      min_enrolment_percent = public.peo_profile_number(p_profile -> 'min_enrolment_percent', 'The minimum participation', false),
      max_experience_mod = public.peo_profile_mod(p_profile -> 'max_experience_mod'),
      excluded_naics = public.peo_profile_text_list(p_profile -> 'excluded_naics', 'The excluded NAICS codes'),
      extra_questions = COALESCE(NULLIF(p_profile -> 'extra_questions', 'null'::jsonb), '[]'::jsonb),
      sources = COALESCE(NULLIF(p_profile -> 'sources', 'null'::jsonb), '{}'::jsonb),
      -- The admin who started the draft stays its creator; a seeded draft takes the first admin to save it.
      created_by = COALESCE(created_by, auth.uid()),
      revision = gen_random_uuid()
  WHERE id = draft.id
  RETURNING * INTO draft;

  DELETE FROM public.peo_contacts WHERE profile_version_id = draft.id;
  IF p_profile ? 'contacts' AND jsonb_typeof(p_profile -> 'contacts') <> 'null' THEN
    IF jsonb_typeof(p_profile -> 'contacts') <> 'array'
       OR EXISTS (SELECT 1 FROM jsonb_array_elements(p_profile -> 'contacts') c WHERE jsonb_typeof(c) <> 'object') THEN
      RAISE EXCEPTION 'The contacts must be a list of people' USING ERRCODE = '22023';
    END IF;
    IF jsonb_array_length(p_profile -> 'contacts') >
      -- sync:begin peo_max_contacts
      20
      -- sync:end peo_max_contacts
    THEN
      RAISE EXCEPTION 'A profile names up to 20 contacts' USING ERRCODE = '22023';
    END IF;
    FOR contact IN SELECT c FROM jsonb_array_elements(p_profile -> 'contacts') c LOOP
      n := n + 1;
      problem := public.peo_contact_error(btrim(COALESCE(contact ->> 'name', '')), NULLIF(btrim(COALESCE(contact ->> 'role', '')), ''),
        NULLIF(btrim(COALESCE(contact ->> 'email', '')), ''), NULLIF(btrim(COALESCE(contact ->> 'phone', '')), ''));
      IF problem IS NOT NULL THEN
        RAISE EXCEPTION '%', problem USING ERRCODE = '22023';
      END IF;
      INSERT INTO public.peo_contacts (profile_version_id, position, name, role, email, phone)
      VALUES (draft.id, n, btrim(COALESCE(contact ->> 'name', '')), NULLIF(btrim(COALESCE(contact ->> 'role', '')), ''),
        NULLIF(btrim(COALESCE(contact ->> 'email', '')), ''), NULLIF(btrim(COALESCE(contact ->> 'phone', '')), ''));
    END LOOP;
  END IF;
  RETURN to_jsonb(draft);
END;
$$;

-- As 20261115110000 wrote it, carrying the two rules into the new version.
CREATE OR REPLACE FUNCTION public.admin_recheck_peo_profile(p_peo_id bigint, p_sources jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  in_use public.peo_profile_versions;
  v public.peo_profile_versions;
BEGIN
  IF NOT public.has_role('admin') THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(p_sources) IS DISTINCT FROM 'object' OR p_sources = '{}'::jsonb THEN
    RAISE EXCEPTION 'Name at least one part you checked again, with where and when' USING ERRCODE = '22023';
  END IF;
  -- Hold the PEO still, so a save can't make a draft (or another re-check a version) at the same time.
  PERFORM 1 FROM public.peos WHERE id = p_peo_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'PEO not found' USING ERRCODE = 'PT404';
  END IF;
  SELECT * INTO in_use FROM public.peo_profile_versions
  WHERE peo_id = p_peo_id AND status = 'published' ORDER BY version DESC LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'This PEO has no profile in use to check again' USING ERRCODE = 'PT404';
  END IF;
  IF EXISTS (SELECT 1 FROM public.peo_profile_versions WHERE peo_id = p_peo_id AND status = 'draft') THEN
    RAISE EXCEPTION 'This PEO has a draft. Publish or discard it before recording a re-check' USING ERRCODE = '55000';
  END IF;

  -- The same content as the version in use, as the next version; the shape check refuses a source for a part it
  -- doesn't hold, an unknown part or a bad source.
  INSERT INTO public.peo_profile_versions (peo_id, version, needed_to_quote, needed_before_signing, census_layout,
    documents, min_headcount, states_served, excluded_industries, excluded_industry_codes, excluded_class_codes,
    min_enrolment_percent, max_experience_mod, excluded_naics, extra_questions, sources, created_by)
  VALUES (p_peo_id, in_use.version + 1, in_use.needed_to_quote, in_use.needed_before_signing, in_use.census_layout,
    in_use.documents, in_use.min_headcount, in_use.states_served, in_use.excluded_industries, in_use.excluded_industry_codes,
    in_use.excluded_class_codes,
    in_use.min_enrolment_percent, in_use.max_experience_mod, in_use.excluded_naics, in_use.extra_questions, in_use.sources || p_sources, auth.uid())
  RETURNING * INTO v;
  INSERT INTO public.peo_contacts (profile_version_id, position, name, role, email, phone)
  SELECT v.id, position, name, role, email, phone FROM public.peo_contacts WHERE profile_version_id = in_use.id;

  UPDATE public.peo_profile_versions
  SET status = 'published', published_at = now(), published_by = auth.uid()
  WHERE id = v.id
  RETURNING * INTO v;
  RETURN to_jsonb(v);
END;
$$;
