import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { EMPTY_CHAMBER_DATA } from "@/data/chamberTypes";
import { CENSUS_ASSUMABLE, CLASSIFICATIONS, COMPENSATION_TYPES, COVERAGE_TIERS, EMPLOYMENT_TYPES, GENDERS, MAX_ANNUAL_SALARY, MAX_CENSUS_ROWS, MAX_DEPENDENTS as CENSUS_MAX_DEPENDENTS } from "@/data/census";
import {
  COUNT_MAX,
  DOB_MAX,
  DOLLARS_MAX,
  EXPERIENCE_MOD_MAX,
  MAX_DEPENDENTS,
  MAX_EMPLOYEES,
  MAX_LIST_ITEMS,
  MAX_STATES,
  NAME_MAX,
  SALARY_MAX,
  TEXT_MAX,
  US_STATE_CODES,
  YEAR_MAX,
  MONEY_MAX,
} from "@/data/chamberValidation";
import { FIELD_KINDS, FIELD_LABELS } from "@/data/provenance";
import { DRAFT_RETENTION_DAYS } from "@/data/intakeLifecycle";
import { RETENTION } from "@/data/dataPolicy";
import { INTAKE_CONSENT_VERSION } from "@/data/intakeConsent";
import { CARRIER_SEND_NOTICE, PEO_AUTHORIZATION_VERSION, PEO_PORTAL_TERMS_VERSION, PEO_SEND_NOTICE, QUOTE_CHOICE_VERSION } from "@/data/legalWording";
import { QUOTE_EXPERIENCE_MOD_MAX, QUOTE_LINE_AREAS, QUOTE_LINES, QUOTE_PREMIUM_MAX } from "@/data/lines";
import { AI_ERROR_CODES } from "../../supabase/functions/_shared/ai/errors";
import { PEO_NAME_MAX } from "@/data/peoCatalog";
import { REQUIRED_ITEMS } from "@/data/readiness";
import { isFileId } from "@/data/manuscript";
import { OPEN_ITEM_STATUSES } from "@/data/openItems";
import { INFORMATION_REQUEST_MAX, INFORMATION_REQUEST_MAX_EXTRA_QUESTIONS, NEEDS_ACTION_NOTE_MAX, PIPELINE_STATUSES, PIPELINE_TRANSITIONS } from "@/data/advisor";
import { OUTBOX_KIND_LABELS } from "@/data/outbox";
import { EMAIL_SIGNATURE_MAX_CHARS, EMAIL_SIGNATURE_MAX_LINES } from "@/data/emailSettings";
import { FUNNEL_STEPS, INTAKE_STEPS, QUOTE_STEPS } from "@/data/funnel";
import { SOURCE_CODE_MAX, SOURCE_CODE_PATTERN } from "@/data/intakeSource";
import { REFERRAL_PARTNER_KINDS } from "@/data/referralPartners";
import { OPPORTUNITY_SOURCES } from "@/data/opportunityFields";
import { MAIL_ATTACHMENT_STATUSES, MAIL_BODY_MAX, MAIL_NOT_KEPT_REASONS, QUOTE_ADMIN_FEE_BASES, QUOTE_FEE_INCLUDES, QUOTE_MEDICAL_RATES_ARE, QUOTE_KINDS, QUOTE_NOTE_KINDS, QUOTE_TIERS, QUOTE_NOTE_MAX, DECLINE_REASONS, QUOTE_REQUEST_STATUSES, SENDABLE_STAGES, WITHDRAWAL_REASONS } from "@/data/quoteRequests";
import { MAX_BODY_CHARS } from "../../supabase/functions/receive-mail/inbound";
import { MAIL_ADDRESS_PATTERN } from "../../supabase/functions/_shared/mailAddress";
import { CENSUS_FILE_FORMATS, EXTRA_QUESTION_KINDS, PROFILE_CAPS, PROFILE_PARTS, PROFILE_SOURCE_KINDS, PROFILE_STATUSES } from "@/data/peoProfiles";
import { CHECKED_ON_GRACE_DAYS, CONTACT_LIMITS, EMPTY_PROFILE, PROFILE_PATTERNS, profileProblems, TEMPLATE_LIMITS } from "@/data/peoEditor";
import { CENSUS_TEMPLATE_COLUMNS } from "@/data/census";
import { BROWSER_ACTIVITY, ENTRY_KIND_VALUES, RECORD_TYPE_VALUES } from "@/data/firmActivity";
import { EXTRA_ANSWER_LIMITS } from "@/data/extraAnswers";
import { TEMPLATE_WORKBOOK_STATUSES } from "@/lib/templateWorkbooks";
import { DOCUMENT_CATEGORIES } from "@/data/documentCategories";
import { KINDS, OUTBOX_KINDS } from "../../supabase/functions/dispatch-outbox/kinds";
import { FIELD_TYPES as CHAT_FIELD_TYPES } from "../../supabase/functions/chamber-extract/schema";
import { CHAT_CANNOT_TAKE } from "../../supabase/functions/_shared/followUp";
import { MAX_MESSAGE_CHARS, MAX_MESSAGE_ID_CHARS, MAX_TIMESTAMP_CHARS, TRANSCRIPT_SENDERS } from "@/data/chat";
import { MAX_EMPLOYEES as EXTRACT_MAX_EMPLOYEES, US_STATE_CODES as EXTRACT_STATE_CODES } from "../../supabase/functions/document-extract/parse";
import { ENTITY_TYPES, INTAKE_SCHEMA, INTAKE_SCHEMA_VERSION, LIMITS, STATE_CODES as SCHEMA_STATE_CODES, type JsonSchema } from "../../supabase/functions/_shared/intakeSchema";

// censusTemplates reads storage through the client; nothing here does.
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

// The server (supabase/migrations/20261027090000_intake_validation_and_versioning.sql, and later
// migrations that replace its functions) refuses what the client sanitiser would never produce, so the
// two sides must hold the same lists and limits. The migrations mark what is compared with
// `-- sync:begin <name>` / `-- sync:end <name>` comments. Each block belongs to the function or constraint
// it sits in, and the one the database runs is the latest migration's definition of that function. So
// each owner's blocks are read from the latest migration that defines the owner: a migration replacing
// one function that holds a `caps` block leaves another function's `caps` block to be read where it was.
const migrationFiles = readdirSync("supabase/migrations").filter((f) => f.endsWith(".sql")).sort();
const latest = new Map<string, { name: string; body: string; file: string }[]>();
for (const file of migrationFiles) {
  const sql = readFileSync(`supabase/migrations/${file}`, "utf8");
  const owners = [...sql.matchAll(/CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+([\w.]+)|ADD\s+CONSTRAINT\s+(\w+)/g)];
  const here = new Map<string, { name: string; body: string; file: string }[]>();
  for (const m of sql.matchAll(/--\s*sync:begin\s+(\w+)\s*\n([\s\S]*?)--\s*sync:end\s+\1\b/g)) {
    const owner = owners.filter((o) => o.index! < m.index!).at(-1);
    const key = owner ? owner[1] ?? owner[2] : file;
    here.set(key, [...(here.get(key) ?? []), { name: m[1], body: m[2], file }]);
  }
  for (const [owner, found] of here) latest.set(owner, found);
}

const ownersOf = (name: string) => [...latest].filter(([, found]) => found.some((b) => b.name === name)).map(([owner]) => owner).sort();

const blocks = (name: string): string[] => {
  const found = [...latest.values()].flat().filter((b) => b.name === name).map((b) => b.body);
  expect(found.length, `sync block ${name} missing from the migrations`).toBeGreaterThan(0);
  return found;
};

// A list a later migration drops and adds again (a CHECK whose kinds grew) is the list of the latest migration that holds it.
const latestBlock = (name: string): string => {
  const found = [...latest.values()].flat().filter((b) => b.name === name);
  expect(found.length, `sync block ${name} missing from the migrations`).toBeGreaterThan(0);
  const newest = found.map((b) => b.file).sort().at(-1);
  return found.filter((b) => b.file === newest).map((b) => b.body).join("\n");
};

describe("reading the migrations' sync blocks", () => {
  it("keeps each function's blocks from the latest migration that defines that function", () => {
    // 20261103120000 replaces chamber_data_error; the census row's caps stay those of 20261029092000.
    expect(ownersOf("caps")).toEqual(["public.chamber_data_census_row_error", "public.chamber_data_error", "public.chamber_data_scalar_reason"]);
    expect(ownersOf("field_kinds")).toEqual(["public.chamber_data_field_kind"]);
    expect(ownersOf("intake_schema_version")).toEqual(["chamber_sessions_schema_version_check"]);
  });
});

const quoted = (sql: string) => [...sql.matchAll(/'([^']+)'/g)].map((m) => m[1]);

describe("server and client intake rules agree", () => {
  it("accepts exactly the state codes the client accepts", () => {
    const serverCodes = quoted(blocks("us_state_codes").join("\n"));
    expect(new Set(serverCodes).size, "duplicate state code in the migration").toBe(serverCodes.length);
    expect(serverCodes.length).toBe(56);
    expect([...serverCodes].sort()).toEqual([...US_STATE_CODES].sort());
  });

  // Each WHEN names one key (`= 'a'`) or several (`IN ('a', 'b')`) and the kind they are checked as.
  const serverKinds = new Map<string, string>();
  for (const m of blocks("field_kinds").join("\n").matchAll(/WHEN field (?:= ('[^']+')|IN \(([^)]*)\)) THEN '(\w+)'/g)) {
    for (const key of quoted(m[1] ?? m[2])) serverKinds.set(key, m[3]);
  }

  // The roster's old name stays valid on the server: intakes saved before the census, and browsers that
  // have not yet loaded the version that writes `census`, still save it. The front end reads it as `census`.
  const LEGACY_KEYS = ["employees"];

  it("knows exactly the top-level keys of an intake, and the roster's old name", () => {
    expect(serverKinds.size).toBeGreaterThan(0);
    expect([...serverKinds.keys()].sort()).toEqual([...Object.keys(EMPTY_CHAMBER_DATA), ...LEGACY_KEYS].sort());
  });

  it("checks each key as the kind the client edits it as", () => {
    // Where the database's kind is narrower than the input the client edits the answer with.
    const NARROWER: Record<string, string> = { wc_annual_premium: "dollars", year_founded: "year", entity_type: "entity_type", hq_state: "state" };
    const clientKind = (key: string) => {
      if (key === "employees" || key === "census") return key;
      if (key in NARROWER) return NARROWER[key];
      const kind = FIELD_KINDS[key as keyof typeof FIELD_KINDS];
      if (kind === "decimal") return "experience_mod";
      if (kind === "number") return "count";
      if (kind === "list") return key === "states" ? "state_list" : "text_list";
      return kind;
    };
    const mismatched = [...serverKinds].filter(([key, kind]) => clientKind(key) !== kind).map(([key]) => key);
    expect(mismatched).toEqual([]);
  });

  it("holds the same caps and limits", () => {
    const server = new Map<string, number>();
    for (const sql of [...blocks("caps"), ...blocks("caps_person")]) {
      for (const m of sql.matchAll(/(max_\w+)\s+constant\s+integer\s*:=\s*(\d+)/g)) {
        const value = Number(m[2]);
        // A cap declared in two functions must say the same thing in both.
        expect(server.get(m[1]) ?? value, `${m[1]} differs between functions`).toBe(value);
        server.set(m[1], value);
      }
    }
    expect(Object.fromEntries(server)).toEqual({
      max_employees: MAX_EMPLOYEES,
      max_dependents: MAX_DEPENDENTS,
      max_states: MAX_STATES,
      max_list_items: MAX_LIST_ITEMS,
      max_text: TEXT_MAX,
      max_name: NAME_MAX,
      max_dob: DOB_MAX,
      max_count: COUNT_MAX,
      max_salary: SALARY_MAX,
      max_experience_mod: EXPERIENCE_MOD_MAX,
      max_dollars: DOLLARS_MAX,
      max_year: YEAR_MAX,
      max_percent: 100,
      max_money: MONEY_MAX,
    });
  });

  // The census row's allowed values are checked by name, because the server lists them inline.
  it("accepts exactly the census values the client writes", () => {
    const server = (name: string) => quoted(blocks(name).join("\n"));
    expect(server("census_compensation_types")).toEqual([...COMPENSATION_TYPES]);
    expect(server("census_employment_types")).toEqual([...EMPLOYMENT_TYPES]);
    expect(server("census_classifications")).toEqual([...CLASSIFICATIONS]);
    expect(server("census_coverage_tiers")).toEqual([...COVERAGE_TIERS]);
    expect(server("census_genders")).toEqual([...GENDERS]);
  });

  it("holds the same census limits as the shared census module", () => {
    expect(MAX_CENSUS_ROWS).toBe(MAX_EMPLOYEES);
    expect(CENSUS_MAX_DEPENDENTS).toBe(MAX_DEPENDENTS);
    expect(MAX_ANNUAL_SALARY).toBe(SALARY_MAX);
  });

  it("requires the same answers before certifying", () => {
    const keys = [...blocks("required_items").join("\n").matchAll(/THEN '(\w+)' END/g)].map((m) => m[1]);
    expect(keys).toEqual(REQUIRED_ITEMS.map((item) => item.key));
  });

  it("blocks certification on a conflict in the same required fields", () => {
    const keys = quoted(blocks("required_conflict_fields").join("\n"));
    expect(keys).toEqual(REQUIRED_ITEMS.flatMap((item) => (item.field ? [item.field] : [])));
  });

  it("holds transcript messages to the same senders and lengths", () => {
    const [sql] = blocks("transcript_rules");
    const limit = (key: string) => Number(new RegExp(`char_length\\(m ->> '${key}'\\) > (\\d+)`).exec(sql)?.[1]);
    expect(limit("id")).toBe(MAX_MESSAGE_ID_CHARS);
    expect(limit("text")).toBe(MAX_MESSAGE_CHARS);
    expect(limit("timestamp")).toBe(MAX_TIMESTAMP_CHARS);
    const senders = /NOT IN \(([^)]*)\)/.exec(sql)?.[1] ?? "";
    expect(quoted(senders)).toEqual([...TRANSCRIPT_SENDERS]);
  });

  // The File ID the database assigns (D15) is one the Manuscript route accepts.
  it("assigns File IDs in the form the Manuscript route accepts", () => {
    const sql = blocks("reference_format").join("\n");
    expect(sql).toMatch(/format\('EAA-%s-%s', p_year, lpad\(n::text, greatest\(4, length\(n::text\)\), '0'\)\)/);
    expect(isFileId("EAA-2026-0001")).toBe(true);
    expect(isFileId("EAA-2026-12345")).toBe(true);
  });

  it("counts the same open items in the advisor queue as Review and The Manuscript list (US-2.2a)", () => {
    // Each copy is checked on its own: the queue's and the one an opportunity's intake summary repeats for a single intake (CRM-O1.1a).
    const copies = blocks("open_item_statuses");
    expect(copies.length).toBeGreaterThanOrEqual(2);
    for (const copy of copies) expect(quoted(copy)).toEqual([...OPEN_ITEM_STATUSES]);
  });

  it("caps a needs-advisor-action note as the database does (F-4.3)", () => {
    const [sql] = blocks("needs_action_note_length");
    expect(/BETWEEN\s+(\d+)\s+AND\s+(\d+)/.exec(sql)?.slice(1).map(Number)).toEqual([1, NEEDS_ACTION_NOTE_MAX]);
  });

  it("caps a request for information as the database does", () => {
    const sql = readFileSync("supabase/migrations/20261105090000_information_requests.sql", "utf8");
    expect(Number(/char_length\(message\) <= (\d+)/.exec(sql)?.[1])).toBe(INFORMATION_REQUEST_MAX);
  });

  it("caps the PEO extra questions a request names as the database does, in its function and its table", () => {
    const [sql] = blocks("request_max_extra_questions");
    expect(Number(/jsonb_array_length\(questions\) > (\d+)/.exec(sql)?.[1])).toBe(INFORMATION_REQUEST_MAX_EXTRA_QUESTIONS);
    const table = readFileSync("supabase/migrations/20261115130000_information_request_extra_questions.sql", "utf8");
    expect(Number(/jsonb_array_length\(extra_questions\) <= (\d+)/.exec(table)?.[1])).toBe(INFORMATION_REQUEST_MAX_EXTRA_QUESTIONS);
  });

  it("lists the funnel's steps in the order the database records and counts them", () => {
    expect(quoted(blocks("intake_milestones_all").join("\n"))).toEqual([...FUNNEL_STEPS]);
    const sql = readFileSync("supabase/migrations/20261223100000_quote_funnel_and_question_fields.sql", "utf8");
    const counted = /unnest\(ARRAY\[([\s\S]*?)\]\) WITH ORDINALITY AS s\(name, ord\)/.exec(sql)?.[1] ?? "";
    expect(quoted(counted)).toEqual([...FUNNEL_STEPS]);
  });

  // Break caught: a step timed from certification in the database and labelled "Starting" on the page, or the reverse.
  it("times the same steps from certification as the page says", () => {
    const sql = readFileSync("supabase/migrations/20261223100000_quote_funnel_and_question_fields.sql", "utf8");
    const lists = [...sql.matchAll(/(?:s\.name|p_milestone) IN \(([^)]*)\)/g)].map((m) => quoted(m[1]));
    expect(lists).toEqual([[...QUOTE_STEPS], [...QUOTE_STEPS]]);
  });

  it("accepts the same intake source codes in the browser and the database", () => {
    const pattern = quoted(blocks("source_code_pattern").join("\n"));
    expect(pattern).toEqual([SOURCE_CODE_PATTERN.source]);
    expect(SOURCE_CODE_PATTERN.source).toContain(`{0,${SOURCE_CODE_MAX - 1}}`);
  });

  it("offers the referral partner kinds the database accepts", () => {
    expect(quoted(blocks("referral_partner_kinds").join("\n"))).toEqual([...REFERRAL_PARTNER_KINDS]);
  });

  // New opportunity's Source box offers the words the database accepts (D-439, CRM-A2.3): one list in each place, the same words in the same order.
  it("offers the opportunity sources the database accepts", () => {
    expect(quoted(blocks("opportunity_sources").join("\n"))).toEqual([...OPPORTUNITY_SOURCES]);
  });

  it("counts the funnel's steps, in order, for each source", () => {
    const sql = readFileSync("supabase/migrations/20261106100000_intake_sources.sql", "utf8");
    const returned = /advisor_intake_sources\([^)]*\)\s*RETURNS TABLE \(([\s\S]*?)\)\s*LANGUAGE/.exec(sql)?.[1] ?? "";
    const columns = [...returned.matchAll(/^\s*(\w+) bigint/gm)].map((m) => m[1]);
    expect(columns).toEqual([...INTAKE_STEPS]);
    const counted = [...sql.matchAll(/FILTER \(WHERE m\.milestone = '(\w+)'\),?\n/g)].map((m) => m[1]);
    expect(counted).toEqual([...INTAKE_STEPS]);
  });

  // CRM-E1.2a (20261122090000): the one address rule. Break caught: the database takes a CC or a person's address that the send-mail
  // function's message builder then refuses (a message queued that can never go), or the builder puts in a header what the database never checked.
  it("holds the same address rule in the database and the message builder", () => {
    expect(quoted(blocks("mail_address_pattern").join("\n"))).toEqual([MAIL_ADDRESS_PATTERN.source]);
  });

  it("knows every kind of email the outbox holds, and which of them go to the prospect", () => {
    expect(quoted(blocks("outbox_kinds").join("\n")).sort()).toEqual(Object.keys(OUTBOX_KIND_LABELS).sort());
    expect(quoted(blocks("prospect_outbox_kinds").join("\n")).sort()).toEqual(OUTBOX_KINDS.filter((kind) => KINDS[kind].to === "prospect").sort());
  });

  // Break caught: the database queues a kind that nothing sends. The dispatcher only claims the kinds in its table, so that email would
  // wait in the queue for good, with no attempt spent and nothing in a log. The send-mail function claims its own two kinds through its
  // own queues (claim_conversation_mail and claim_peo_mail), so they have no entry in the dispatcher's table.
  it("has a sender for every kind the database can queue", () => {
    const sentBySendMail = ["conversation_message", "peo_message"];
    expect([...OUTBOX_KINDS, ...sentBySendMail].sort()).toEqual(quoted(blocks("outbox_kinds").join("\n")).sort());
  });

  // What an advisor can review is whatever the database knows as an answer (20261112091000): the SQL test
  // supabase/tests/intake_schema_v3.sql holds it, and no list is kept to compare here.

  // Quote requests (20261110090000): the statuses the panel shows and the stages it offers a send at.
  it("holds the same quote request statuses, and records sends at the same stages", () => {
    expect(quoted(blocks("quote_request_statuses").join("\n"))).toEqual([...QUOTE_REQUEST_STATUSES]);
    expect(quoted(blocks("quote_sendable_stages").join("\n"))).toEqual([...SENDABLE_STAGES]);
  });

  // M-2.4 (20261122190000): why a PEO was withdrawn, the four the withdrawal form offers and the database accepts.
  it("holds the same reasons a PEO is withdrawn for", () => {
    expect(quoted(blocks("withdrawal_reasons").join("\n"))).toEqual([...WITHDRAWAL_REASONS]);
  });

  // N-1.4 (20261124130000): why a PEO declined, the eight the decline form offers and the database accepts.
  it("holds the same reasons a PEO declines for", () => {
    expect(quoted(blocks("decline_reasons").join("\n"))).toEqual([...DECLINE_REASONS]);
  });

  // The record of who did what (20261116160001): the kinds of entry the table accepts and the page names.
  it("holds the same kinds of entry in a firm's record as the page names", () => {
    expect(quoted(latestBlock("firm_activity_kinds"))).toEqual(ENTRY_KIND_VALUES);
  });

  it("lets a browser report exactly the pairs of kind and record the client sends", () => {
    expect(quoted(blocks("firm_activity_browser_pairs").join("\n"))).toEqual(BROWSER_ACTIVITY.flat());
  });

  it("holds the same kinds of record in a firm's record as the page labels", () => {
    expect(quoted(latestBlock("firm_activity_record_types"))).toEqual(RECORD_TYPE_VALUES);
  });

  // Quote request notes (20261111090000): the kinds the note form offers, and how long a note can be.
  it("holds the same kinds of quote request note, in the table and in the function that checks one", () => {
    expect(quoted(blocks("quote_request_note_kinds").join("\n"))).toEqual([...QUOTE_NOTE_KINDS]);
    expect(quoted(blocks("quote_request_note_kinds_checked").join("\n"))).toEqual([...QUOTE_NOTE_KINDS]);
  });

  // A quote's whole offer (20261124140000): the mark it carries.
  it("holds the same marks on a quote: an estimate or a firm offer", () => {
    expect(quoted(blocks("quote_kinds").join("\n"))).toEqual([...QUOTE_KINDS]);
  });

  // Lines (ADR 0029, 20261126090000): what an opportunity can be a search for.
  it("holds the same lines an opportunity, an intake and a market can be of", () => {
    expect(quoted(blocks("quote_lines").join("\n"))).toEqual([...QUOTE_LINES]);
  });

  it("holds the same cost areas for each line's quote, in the comparison's order", () => {
    expect(quoted(blocks("quote_line_areas_peo").join("\n"))).toEqual([...QUOTE_LINE_AREAS.peo]);
    expect(quoted(blocks("quote_line_areas_workers_comp").join("\n"))).toEqual([...QUOTE_LINE_AREAS.workers_comp]);
    // Every line has its areas: a line added to the list without them would have a quote that holds nothing.
    expect(Object.keys(QUOTE_LINE_AREAS).sort()).toEqual([...QUOTE_LINES].sort());
  });

  it("holds the same limits for a workers' comp quote's premium and experience modification", () => {
    expect(Number(/(\d+)/.exec(blocks("quote_premium_max").join("\n"))?.[1])).toBe(QUOTE_PREMIUM_MAX);
    expect(Number(/(\d+)/.exec(blocks("quote_experience_mod_max").join("\n"))?.[1])).toBe(QUOTE_EXPERIENCE_MOD_MAX);
  });

  it("holds the same bases an administrative fee is charged on", () => {
    expect(quoted(blocks("quote_admin_fee_bases").join("\n"))).toEqual([...QUOTE_ADMIN_FEE_BASES]);
  });

  it("holds the same costs a fee can include, and the same two kinds of medical rate", () => {
    expect(quoted(blocks("quote_fee_includes").join("\n"))).toEqual([...QUOTE_FEE_INCLUDES]);
    expect(quoted(blocks("quote_medical_rates_are").join("\n"))).toEqual([...QUOTE_MEDICAL_RATES_ARE]);
  });

  it("holds the same coverage tiers a medical rate is quoted at", () => {
    expect(quoted(blocks("quote_tiers").join("\n"))).toEqual([...QUOTE_TIERS]);
  });

  it("caps a quote request note at the same length", () => {
    const [sql] = blocks("quote_request_note_length");
    expect(Number(/>\s*(\d+)/.exec(sql)?.[1])).toBe(QUOTE_NOTE_MAX);
  });

  // Received PEO mail (20261111110000): what became of an attachment, and how long a message's text can be.
  it("holds the same attachment statuses and reasons for not keeping one", () => {
    expect(quoted(blocks("mail_attachment_statuses").join("\n"))).toEqual([...MAIL_ATTACHMENT_STATUSES]);
    expect(quoted(blocks("mail_not_kept_reasons").join("\n"))).toEqual([...MAIL_NOT_KEPT_REASONS]);
  });

  it("caps a received message's text at the same length in the database, the console and the function", () => {
    const [sql] = blocks("mail_body_length");
    expect(Number(/<=\s*(\d+)/.exec(sql)?.[1])).toBe(MAIL_BODY_MAX);
    expect(MAX_BODY_CHARS).toBe(MAIL_BODY_MAX);
  });

  it("caps the PEO a packet went to at the longest PEO name", () => {
    const [sql] = blocks("quote_peo_length");
    expect(Number(/>\s*(\d+)/.exec(sql)?.[1])).toBe(PEO_NAME_MAX);
  });

  it("keeps the same longest PEO name", () => {
    const [sql] = blocks("chosen_peo_length");
    const limits = /BETWEEN\s+(\d+)\s+AND\s+(\d+)/.exec(sql);
    expect(limits?.slice(1).map(Number)).toEqual([1, PEO_NAME_MAX]);
  });

  // Requirement profiles (20261115090000): the database refuses a profile the browser would describe differently.
  it("holds the same requirement profile lists and caps", () => {
    expect(quoted(blocks("peo_profile_statuses").join("\n"))).toEqual([...PROFILE_STATUSES]);
    expect(quoted(blocks("peo_census_formats").join("\n"))).toEqual([...CENSUS_FILE_FORMATS]);
    expect(quoted(blocks("peo_question_kinds").join("\n"))).toEqual([...EXTRA_QUESTION_KINDS]);
    expect(quoted(blocks("peo_source_kinds").join("\n"))).toEqual([...PROFILE_SOURCE_KINDS]);
    // Each of these parts carries its own source and date.
    expect(quoted(blocks("peo_profile_parts").join("\n"))).toEqual([...PROFILE_PARTS]);
    // A census column is filled from one of the census template's columns, the ones our census export knows.
    expect(quoted(blocks("peo_census_columns").join("\n"))).toEqual([...CENSUS_TEMPLATE_COLUMNS]);
    // A document a PEO asks for is one of the kinds the intake takes.
    expect(quoted(blocks("peo_document_categories").join("\n"))).toEqual(DOCUMENT_CATEGORIES.map((c) => c.key));
    const [caps] = blocks("peo_profile_caps");
    expect(Object.fromEntries([...caps.matchAll(/max_(\w+)\s+constant\s+integer\s*:=\s*(\d+)/g)].map((m) => [m[1], Number(m[2])]))).toEqual({
      census_columns: PROFILE_CAPS.censusColumns,
      documents: PROFILE_CAPS.documents,
      extra_questions: PROFILE_CAPS.extraQuestions,
      choices: PROFILE_CAPS.choices,
      list_items: PROFILE_CAPS.listItems,
      header: PROFILE_CAPS.header,
      text: PROFILE_CAPS.text,
      source_name: PROFILE_CAPS.sourceName,
      link: PROFILE_CAPS.link,
      headcount: PROFILE_CAPS.headcount,
      experience_mod: PROFILE_CAPS.experienceMod,
    });
  });

  // The PEOs page's editor (L-1.2) refuses, next to each field, what the database would refuse on saving.
  it("holds the same contact limits, contact cap and date grace as the editor", () => {
    const [contact] = blocks("peo_contact_limits");
    expect({
      name: Number(/btrim\(COALESCE\(p_name, ''\)\)\) NOT BETWEEN 1 AND (\d+)/.exec(contact)?.[1]),
      role: Number(/char_length\(p_role\) > (\d+)/.exec(contact)?.[1]),
      email: Number(/char_length\(p_email\) > (\d+)/.exec(contact)?.[1]),
      phone: Number(/char_length\(p_phone\) > (\d+)/.exec(contact)?.[1]),
    }).toEqual(CONTACT_LIMITS);
    expect(Number(blocks("peo_max_contacts")[0].trim())).toBe(PROFILE_CAPS.contacts);
    expect(Number(/\+\s*(\d+)/.exec(blocks("peo_check_grace_days")[0])?.[1])).toBe(CHECKED_ON_GRACE_DAYS);
    // The class codes an excluded industry maps to (20261115110000).
    expect(Number(blocks("peo_industry_codes_max")[0].trim())).toBe(PROFILE_CAPS.industryCodes);
  });

  // What each PEO still needs (peoCompleteness) counts an answer once: needed to quote, or only before signing.
  it("refuses an answer listed both to quote and before signing, with the editor's words", () => {
    const [sql] = blocks("peo_answer_listed_once");
    expect(sql).toMatch(/cardinality\(v\.needed_to_quote \|\| v\.needed_before_signing\) <> \(SELECT count\(DISTINCT f\)/);
    const [problem] = profileProblems({ ...EMPTY_PROFILE, neededToQuote: ["states"], neededBeforeSigning: ["states"] }, "2026-11-11");
    expect(sql).toContain(`RETURN '${problem.message}'`);
  });

  it("checks a question's key, a class code, a link and a contact's email with the database's own patterns", () => {
    // The NAICS pattern came with the rule it checks (20261212090000, ADR 0031).
    const sql = ["20261115090000_peo_requirement_profiles.sql", "20261212090000_peo_appetite_rules.sql"].map((f) => readFileSync(`supabase/migrations/${f}`, "utf8")).join("\n");
    for (const pattern of Object.values(PROFILE_PATTERNS)) expect(sql).toContain(`'${pattern}'`);
  });

  // Extra answers (20261115120000): the browser keeps what the database accepts, within the same limits.
  it("holds the same limits on extra answers", () => {
    const [caps] = blocks("extra_answer_caps");
    expect(Object.fromEntries([...caps.matchAll(/max_(\w+)\s+constant\s+integer\s*:=\s*(\d+)/g)].map((m) => [m[1], Number(m[2])]))).toEqual({
      peos: EXTRA_ANSWER_LIMITS.peos,
      answers: EXTRA_ANSWER_LIMITS.answersPerPeo,
      question: EXTRA_ANSWER_LIMITS.question,
    });
    const [values] = blocks("extra_answer_limits");
    expect(Number(/abs\(.*?\)\s*<=\s*(\d+)/.exec(values)?.[1])).toBe(EXTRA_ANSWER_LIMITS.number);
    // Text is measured as the profile measures a question and its choices: trimmed, in characters.
    expect(values).toMatch(/'text' THEN .*char_length\(btrim\(v #>> '\{\}'\)\) BETWEEN 1 AND (\d+)/);
    expect(Number(/'text' THEN .*BETWEEN 1 AND (\d+)/.exec(values)?.[1])).toBe(EXTRA_ANSWER_LIMITS.text);
    expect(Number(/'choice' THEN .*char_length\(btrim\(v #>> '\{\}'\)\) BETWEEN 1 AND (\d+)/.exec(values)?.[1])).toBe(EXTRA_ANSWER_LIMITS.choice);
    // The limits chamber-extract shares are a profile's: a question is a profile's text, a choice one of its choices.
    expect(EXTRA_ANSWER_LIMITS.question).toBe(PROFILE_CAPS.text);
    expect(EXTRA_ANSWER_LIMITS.choice).toBe(PROFILE_CAPS.header);
    expect(EXTRA_ANSWER_LIMITS.text).toBe(TEXT_MAX);
    // An answer's key is a profile question's key.
    expect(readFileSync("supabase/migrations/20261115120000_extra_answers.sql", "utf8")).toContain(`'${PROFILE_PATTERNS.questionKey}'`);
  });

  it("knows every state a PEO's census template's virus check can leave it in", () => {
    expect(quoted(blocks("template_workbook_statuses").join("\n"))).toEqual([...TEMPLATE_WORKBOOK_STATUSES]);
  });

  // A census layout's template file (L-3.1): where it is filled, with the editor's words.
  it("checks where a PEO's template is filled as the database does, with the editor's words", () => {
    const [sql] = blocks("peo_template_rules");
    expect(Number(/BETWEEN 1 AND (\d+)/.exec(sql)?.[1])).toBe(TEMPLATE_LIMITS.sheet);
    expect(Number(/header_row\}'\)::integer > (\d+)/.exec(sql)?.[1])).toBe(TEMPLATE_LIMITS.headerRow);
    expect(Number(/first_row\}'\)::integer > (\d+)/.exec(sql)?.[1])).toBe(TEMPLATE_LIMITS.lastRow);
    const layout = (template: object, format = "xlsx") => ({ ...EMPTY_PROFILE, censusLayout: { peo: "TriNet", format, template, columns: [{ header: "Name", from: null }] } }) as never;
    const [shape] = profileProblems(layout({ id: 1, sheet: " ", headerRow: 1, firstRow: 2 }), "2026-11-11");
    const [csv] = profileProblems(layout({ id: 1, sheet: "Census", headerRow: 1, firstRow: 2 }, "csv"), "2026-11-11");
    expect(sql).toContain(`RETURN '${shape.message}'`);
    expect(sql).toContain(`RETURN '${csv.message.replace("'", "''")}'`);
  });

  it("keeps a listed PEO's name to the longest PEO name", () => {
    const [sql] = blocks("peo_name_limits");
    expect(/(\d+)\s+AND\s+(\d+)/.exec(sql)?.slice(1).map(Number)).toEqual([1, PEO_NAME_MAX]);
  });

  // document-extract can't import from src/, so it keeps its own copies of the roster cap and the state list.
  it("has the same roster cap and state codes in document-extract", () => {
    expect(EXTRACT_MAX_EMPLOYEES).toBe(MAX_EMPLOYEES);
    expect([...EXTRACT_STATE_CODES].sort()).toEqual([...US_STATE_CODES].sort());
  });

  // chamber-extract keeps its own field list (it can't import from src/). Chat asks for every answer the
  // intake holds except the census, which comes from a document, so a field added to ChamberData and not
  // to the tool would never be extracted from chat.
  it("has chamber-extract ask for every answer chat can take, as the JSON type of the kind the client edits", () => {
    const fromChat = (key: string) => !CHAT_CANNOT_TAKE.has(key);
    expect(Object.keys(CHAT_FIELD_TYPES).sort()).toEqual(Object.keys(EMPTY_CHAMBER_DATA).filter(fromChat).sort());
    // The census is a file, and the FEIN is typed into its own box, never into the conversation (K-1.1).
    expect([...CHAT_CANNOT_TAKE].sort()).toEqual(["census", "entities", "fein"]);
    const kindOf = (schema: unknown) => {
      const json = JSON.stringify(schema);
      if (json === '{"type":"string"}') return "text";
      if (json === '{"type":"integer"}') return "number";
      if (json === '{"type":"number"}') return "decimal";
      if (json === '{"type":"boolean"}') return "boolean";
      if (json === '{"type":"array","items":{"type":"string"}}') return "list";
      if (/^\{"type":"string","enum":\[/.test(json)) return "choice";
      if (/^\{"type":"array","items":\{"type":"object"/.test(json)) return "rows";
      return json;
    };
    // An industry code is picked from a search in the app; the model sends it as text.
    const expected = Object.fromEntries(Object.entries(FIELD_KINDS).filter(([key]) => fromChat(key)).map(([key, kind]) => [key, kind === "naics" ? "text" : kind]));
    expect(Object.fromEntries(Object.entries(CHAT_FIELD_TYPES).map(([key, schema]) => [key, kindOf(schema)]))).toEqual(expected);
  });

  // The intake schema (supabase/functions/_shared/intakeSchema.ts) must never accept what the database
  // refuses, so it holds the same codes, caps and value lists, and checks each key as the same kind.
  describe("intake schema", () => {
    const props = INTAKE_SCHEMA.properties as Record<string, JsonSchema>;
    const defs = INTAKE_SCHEMA.$defs as Record<string, JsonSchema>;
    const row = (defs.censusRow.properties ?? {}) as Record<string, JsonSchema>;
    const dependent = (defs.dependent.properties ?? {}) as Record<string, JsonSchema>;

    it("is the version the database records on each session", () => {
      const version = /schema_version\s*=\s*(\d+)/.exec(blocks("intake_schema_version").join("\n"))?.[1];
      expect(Number(version)).toBe(INTAKE_SCHEMA_VERSION);
    });

    it("accepts the same state codes", () => {
      expect([...SCHEMA_STATE_CODES].sort()).toEqual([...quoted(blocks("us_state_codes").join("\n"))].sort());
    });

    it("holds the same caps", () => {
      const server = new Map<string, number>();
      for (const sql of [...blocks("caps"), ...blocks("caps_person")]) {
        for (const m of sql.matchAll(/(max_\w+)\s+constant\s+integer\s*:=\s*(\d+)/g)) server.set(m[1], Number(m[2]));
      }
      expect({
        max_employees: LIMITS.census, max_dependents: LIMITS.dependents, max_states: LIMITS.states, max_list_items: LIMITS.listItems,
        max_text: LIMITS.text, max_name: LIMITS.name, max_dob: LIMITS.dob, max_count: LIMITS.count, max_salary: LIMITS.salary,
        max_experience_mod: LIMITS.experienceMod, max_dollars: LIMITS.dollars, max_year: LIMITS.yearMax,
        max_percent: LIMITS.percent, max_money: LIMITS.money,
      }).toEqual(Object.fromEntries(server));
      expect(props.year_founded.maximum).toBe(server.get("max_year"));
      expect(props.wc_experience_mod.maximum).toBe(server.get("max_experience_mod"));
      expect(props.wc_annual_premium.maximum).toBe(server.get("max_dollars"));
      expect(props.census.maxItems).toBe(server.get("max_employees"));
      expect(props.states.maxItems).toBe(server.get("max_states"));
      expect(props.pto_types.maxItems).toBe(server.get("max_list_items"));
      expect(row.annual_salary.maximum).toBe(server.get("max_salary"));
      expect(row.dependents.maxItems).toBe(server.get("max_dependents"));
      expect([row.last_name.maxLength, row.job_title.maxLength, dependent.last_name.maxLength]).toEqual(Array(3).fill(server.get("max_name")));
      expect([row.dob.maxLength, dependent.dob.maxLength]).toEqual(Array(2).fill(server.get("max_dob")));
    });

    it("accepts the same census values", () => {
      const server = (name: string) => quoted(blocks(name).join("\n"));
      expect(row.compensation_type.enum).toEqual(server("census_compensation_types"));
      expect(row.employment_type.enum).toEqual(server("census_employment_types"));
      expect(row.classification.enum).toEqual(server("census_classifications"));
      expect(row.coverage_tier.enum).toEqual(server("census_coverage_tiers"));
      expect(row.gender.enum).toEqual(server("census_genders"));
      expect(row.home_state.enum).toEqual([...SCHEMA_STATE_CODES]);
      expect(row.hire_date.maxLength).toBe(LIMITS.dob);
    });

    it("lists the same defaulted facts a census row can carry", () => {
      const items = row.assumed.items as JsonSchema;
      expect(items.enum).toEqual([...CENSUS_ASSUMABLE]);
      expect(row.assumed.maxItems).toBe(CENSUS_ASSUMABLE.length);
    });

    // The kind the database checks one value as, read from its rule in the schema.
    const scalarKindOf = (schema: JsonSchema): string => {
      const types = ([] as unknown[]).concat(schema.type);
      const values = ((schema.enum ?? []) as unknown[]).filter((v) => v !== null);
      if (values.length > 0) return values.includes("CA") ? "state" : JSON.stringify(values) === JSON.stringify(ENTITY_TYPES) ? "entity_type" : "unknown enum";
      if (types.includes("number")) return schema.maximum === LIMITS.percent ? "percent" : schema.maximum === LIMITS.money ? "money" : "experience_mod";
      if (types.includes("integer")) return schema.maximum === LIMITS.dollars ? "dollars" : schema.maximum === LIMITS.yearMax ? "year" : "count";
      if (types.includes("boolean")) return "boolean";
      if (schema.pattern === "^[0-9]{9}$") return "fein";
      if (schema.pattern === "^[0-9]{6}$") return "naics";
      return schema.maxLength === LIMITS.name ? "name" : "text";
    };

    const kindOf = (schema: JsonSchema): string => {
        const types = ([] as unknown[]).concat(schema.type);
        if (types.includes("array")) {
          const items = schema.items as JsonSchema;
          if (items.$ref === "#/$defs/stateCode") return "state_list";
          if (items.$ref === "#/$defs/censusRow") return "census";
          if (items.$ref) return "rows";
          return "text_list";
        }
      return scalarKindOf(schema);
    };

    it("checks each key as the kind the database checks it as", () => {
      const schemaKinds = Object.fromEntries(Object.entries(props).map(([key, schema]) => [key, kindOf(schema)]));
      // The legacy roster is the one key the database knows and v1 does not.
      const dbKinds = Object.fromEntries([...serverKinds].filter(([key]) => !LEGACY_KEYS.includes(key)));
      expect(schemaKinds).toEqual(dbKinds);
    });

    // v3's lists of rows: the database names each list's keys, their kinds and the most rows it holds.
    it("checks each key of a list of rows as the kind the database checks it as, and holds each list to the same cap", () => {
      const dbRowKinds: Record<string, Record<string, string>> = {};
      for (const m of blocks("row_field_kinds").join("\n").matchAll(/WHEN list = '(\w+)' AND key IN \(([^)]*)\) THEN '(\w+)'/g)) {
        for (const key of quoted(m[2])) (dbRowKinds[m[1]] ??= {})[key] = m[3];
      }
      const dbCaps = Object.fromEntries([...blocks("row_caps").join("\n").matchAll(/WHEN list = '(\w+)' THEN (\d+)/g)].map((m) => [m[1], Number(m[2])]));
      const lists = Object.entries(props).filter(([, schema]) => kindOf(schema) === "rows");
      const defOf = (schema: JsonSchema) => defs[String((schema.items as JsonSchema).$ref).slice("#/$defs/".length)];
      expect(Object.fromEntries(lists.map(([key, schema]) => [
        key, Object.fromEntries(Object.entries(defOf(schema).properties as Record<string, JsonSchema>).map(([rowKey, rule]) => [rowKey, scalarKindOf(rule)])),
      ]))).toEqual(dbRowKinds);
      expect(Object.fromEntries(lists.map(([key, schema]) => [key, schema.maxItems]))).toEqual(dbCaps);
      // A row is strict on both sides: no unknown key, no null.
      for (const [, schema] of lists) {
        expect(defOf(schema).additionalProperties).toBe(false);
        for (const rule of Object.values(defOf(schema).properties as Record<string, JsonSchema>)) expect(([] as unknown[]).concat(rule.type)).not.toContain("null");
      }
    });

    it("accepts the same entity types", () => {
      expect(quoted(blocks("entity_types").join("\n"))).toEqual([...ENTITY_TYPES]);
    });
  });

  // An extraction event stores the code the function answered with, so both lists must be the same.
  it("records exactly the error codes the AI functions answer with", () => {
    expect(quoted(blocks("ai_error_codes").join("\n"))).toEqual([...AI_ERROR_CODES]);
  });

  // The Chamber tells a prospect how long a draft is kept; the database is what keeps (and expires) it.
  it("tells prospects the retention window the database applies", () => {
    const days = /interval\s+'(\d+) days'/.exec(blocks("draft_retention").join("\n"))?.[1];
    expect(Number(days)).toBe(DRAFT_RETENTION_DAYS);
  });

  // The Privacy page and docs/DATA_HANDLING.md state these (src/data/dataPolicy.ts); the database deletes
  // and prunes by them (20261104091000_ops_monitoring.sql, 20261104092000_data_retention_and_deletion.sql).
  it.each([
    ["closed_draft_retention", "days", RETENTION.closedDraftDays],
    ["submitted_record_retention", "years", RETENTION.submittedYears],
    ["ops_event_retention", "days", RETENTION.opsEventDays],
    ["firm_activity_retention", "days", RETENTION.firmActivityDays],
    ["email_event_retention", "days", RETENTION.emailEventDays],
    ["ai_event_retention", "days", RETENTION.aiEventDays],
    ["funnel_retention", "days", RETENTION.funnelDays],
    ["held_mail_retention", "days", RETENTION.heldMailDays],
  ] as const)("states the %s window the database enforces", (block, unit, value) => {
    const found = new RegExp(`interval\\s+'(\\d+) ${unit}'`).exec(blocks(block).join("\n"))?.[1];
    expect(Number(found)).toBe(value);
  });

  // docs/RUNBOOK.md tells whoever is on call when each kind alerts; public.ops_alert_rules() is what alerts.
  it("documents the alert thresholds the monitor applies", () => {
    const rules = [...blocks("ops_alert_rules").join("\n").matchAll(/\('(\w+)'(?:::text)?,\s*(\d+),\s*(\d+),\s*(\d+)\)/g)].map((m) => ({
      kind: m[1],
      window: Number(m[2]),
      threshold: Number(m[3]),
      cooldown: Number(m[4]),
    }));
    expect(rules.map((r) => r.kind).sort()).toEqual(["ai_failed", "app_error", "auth_denied", "deletion_failed", "held_mail", "malware_detected", "scan_failed", "upload_failed", "voice_failed"]);
    const runbook = readFileSync("docs/RUNBOOK.md", "utf8");
    for (const r of rules) {
      const row = new RegExp(
        `\\| \`${r.kind}\` \\| ${r.threshold} events? \\| ${r.window} minutes \\| ${r.cooldown} minutes \\|`,
      );
      expect(runbook, `docs/RUNBOOK.md alert row for ${r.kind}`).toMatch(row);
    }
  });

  it("documents the caps on browser reports", () => {
    const caps = blocks("ops_report_caps").join("\n");
    const cap = (name: string) => Number(new RegExp(`${name} constant integer := (\\d+);`).exec(caps)?.[1]);
    const runbook = readFileSync("docs/RUNBOOK.md", "utf8");
    expect(runbook).toContain(`drops reports past ${cap("per_account")} an hour per`);
    expect(runbook).toContain(`${cap("signed_out")} an hour for all signed-out visitors`);
    expect(runbook).toContain(`${cap("everyone").toLocaleString("en-US")} an hour overall`);
  });

  // CRM-X2.1 (20261208090000): the form says what is too long by the same limits the database refuses past.
  it("holds a signature to the limits the database keeps", () => {
    const limits = blocks("email_signature_limits").join("\n");
    const limit = (name: string) => Number(new RegExp(`${name} constant integer := (\\d+);`).exec(limits)?.[1]);
    expect(limit("max_chars")).toBe(EMAIL_SIGNATURE_MAX_CHARS);
    expect(limit("max_lines")).toBe(EMAIL_SIGNATURE_MAX_LINES);
  });

  // A prospect agrees to the wording in src/data/intakeConsent.ts; the database refuses any other version.
  it("asks for agreement to the consent version the database requires", () => {
    expect(quoted(blocks("intake_consent_version").join("\n"))).toEqual([INTAKE_CONSENT_VERSION]);
  });

  // M-1.1: the employer authorizes a PEO under the wording in src/data/legalWording.ts; the database refuses any other version (EA005).
  it("asks for authorization under the PEO authorization version the database requires", () => {
    expect(quoted(blocks("peo_authorization_version").join("\n"))).toEqual([PEO_AUTHORIZATION_VERSION]);
  });

  // #85: the employer chooses a quote under the wording in src/data/legalWording.ts; the database refuses any other version (EA005).
  it("asks for a choice under the version the database requires", () => {
    expect(quoted(blocks("quote_choice_version").join("\n"))).toEqual([QUOTE_CHOICE_VERSION]);
  });

  // #87: an underwriter agrees to the portal's terms in src/data/legalWording.ts; the database refuses any other version (EA005).
  it("asks for the portal's terms under the version the database requires", () => {
    expect(quoted(blocks("peo_portal_terms_version").join("\n"))).toEqual([PEO_PORTAL_TERMS_VERSION]);
  });

  // M-2.1, D-12: every message to a PEO carries the line in src/data/legalWording.ts; the database's copy (public.peo_send_notice) must be it, word for
  // word, so the email says what the composer previews and counsel's text stays one change.
  it("puts the legal-wording module's line on every message to a PEO", () => {
    expect(quoted(blocks("peo_send_notice").join("\n"))).toEqual([PEO_SEND_NOTICE]);
  });

  // ADR 0029, D-12: a message to a carrier carries its own line, never the PEO's; the database's copy (public.carrier_send_notice) must be the module's, word
  // for word.
  it("holds the same line that every message to a carrier carries", () => {
    expect(quoted(blocks("carrier_send_notice").join("\n"))).toEqual([CARRIER_SEND_NOTICE]);
  });

  // M-2.3, D-1612: an update names what changed by each answer's label, the one the advisor's field review shows (FIELD_LABELS); the database writes
  // it, so its copy (public.intake_field_labels) must be the same labels in the same order. The census is counted, never named, so it is left out.
  it("names what changed in an update by the labels the field review shows", () => {
    const server = [...blocks("intake_field_labels").join("\n").matchAll(/\('(\w+)', '((?:[^']|'')+)'\)/g)].map((m) => [m[1], m[2].replace(/''/g, "'")]);
    expect(server).toEqual(Object.entries(FIELD_LABELS).filter(([key]) => key !== "census"));
  });
});

// F-4.1: the stages the database accepts and the moves set_submission_status allows from each are the ones
// the advisor's Status panel offers (migration 20261104122000_pipeline_transitions.sql).
describe("server and client pipeline agree", () => {
  it("holds the same stages, in the same order", () => {
    expect(ownersOf("pipeline_statuses")).toEqual(["submission_workflow_status_check"]);
    expect(quoted(blocks("pipeline_statuses").join("\n"))).toEqual([...PIPELINE_STATUSES]);
  });

  it("allows the same moves from each stage", () => {
    expect(ownersOf("pipeline_transitions")).toEqual(["public.pipeline_next_statuses"]);
    const server = Object.fromEntries(
      [...blocks("pipeline_transitions").join("\n").matchAll(/WHEN '(\w+)' THEN ARRAY\[([^\]]*)\]/g)].map((m) => [m[1], quoted(m[2])]),
    );
    expect(server).toEqual(Object.fromEntries(Object.entries(PIPELINE_TRANSITIONS).map(([from, to]) => [from, [...to]])));
  });
});
