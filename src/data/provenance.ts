import { isRowListField, mergeRows } from "./rowColumns";
import { z } from "zod";
import { ACORD_CLOSING_RULES, ACORD_DERIVED } from "./acordRules";
import type { AcordAnswers, ChamberData } from "./chamberTypes";
import { censusCorrections } from "./censusEdit";
import { ACORD_130_QUESTIONS, acordAnswerKey, acordExplainKey } from "../../supabase/functions/_shared/acord130.ts";
import { sanitizeChamberPatch } from "./chamberValidation";
import { INTAKE_FIELDS, INTAKE_SCHEMA } from "./intakeSchema";
import { isRequiredField } from "./readiness";
import { redactSensitive, redactForModel } from "./sensitive";
import { CERTIFICATION_REQUIRED } from "../../supabase/functions/_shared/followUp.ts";

// Every captured field records how sure we are of it and where it came from, so the
// prospect and advisor can tell what Lenore inferred from what someone confirmed.
// Kept beside ChamberData (keyed by field) rather than inside it so existing readers
// of the flat data don't change.

export type FieldKey = keyof ChamberData;

// The field statuses of GLOSSARY.md. `unknown` (the prospect doesn't know yet) and `not_applicable` (the
// field doesn't apply to them) hold no answer (D23); only the prospect marks a field not applicable (D31).
export const FIELD_STATUSES = ["confirmed", "inferred", "incomplete", "conflicting", "unknown", "not_applicable"] as const;
export type FieldStatus = (typeof FIELD_STATUSES)[number];

/** Statuses the extraction model may assign; only a disagreement makes a field conflicting. */
export type ExtractedStatus = "confirmed" | "inferred" | "incomplete";

export type FieldSource =
  // prompt_version is chamber-extract's PROMPT_VERSION (a positive integer, as ai_extraction_events records
  // it) for an extraction, typed or spoken (US-2.3b). Entries saved before versioning, and from a voice <extract>
  // before voice went through chamber-extract, have none.
  | { kind: "transcript"; message_id: string; quote?: string; prompt_version?: number }
  // A value the prospect applied from an uploaded document (document-extract's candidates).
  | { kind: "document"; document_id: string; document_name?: string; location?: string }
  | { kind: "prospect_edit" }
  // An answer a member of the firm entered in a broker-started intake (D-1710): typed on a tab, or typed or pasted to Lenore. member_id is the member (a user id); message_id and quote are
  // set when it was told to Lenore, as a transcript source's are. It is never the employer's confirmed answer: certifying confirms it (the status), and the source stays so the broker's
  // step can show what the employer changed. public.provenance_source_is_valid (20261123120000) keeps the same entries.
  | { kind: "broker_entry"; member_id: string; message_id?: string; quote?: string };

export interface FieldCandidate {
  value: unknown;
  source: FieldSource;
}

export interface FieldProvenance {
  status: FieldStatus;
  source: FieldSource;
  updated_at: string; // ISO timestamp
  /** When the employer certified over a broker's entry, which confirmed it (set by the database, D-1710). */
  employer_confirmed_at?: string;
  /** The competing values, present only while the field is conflicting. */
  candidates?: FieldCandidate[];
  /**
   * Values a source gave that the field doesn't hold: one it outranked, or one that replaced it.
   * Newest last, one per value, never the field's own value, at most MAX_ALSO_HEARD. A note only:
   * it never changes the status, and the prospect confirming, editing or resolving the field clears it.
   */
  also_heard?: FieldCandidate[];
}

export type ProvenanceMap = Partial<Record<FieldKey, FieldProvenance>>;

export interface IntakeState {
  data: ChamberData;
  provenance: ProvenanceMap;
}

/**
 * Each field's label, from the intake schema (supabase/functions/_shared/intakeSchema.ts), in the order the
 * schema lists the fields (grouped as the workspace groups them), not rank order: lists built from it,
 * such as the advisor's field review, keep their order.
 */
const LABEL_BY_KEY = new Map(INTAKE_FIELDS.map((f) => [f.key, f.label]));
export const FIELD_LABELS = Object.fromEntries(
  Object.keys(INTAKE_SCHEMA.properties as object).map((key) => [key, LABEL_BY_KEY.get(key)!]),
) as Record<FieldKey, string>;

/**
 * How an answer is edited. "fein" is nine digits typed into its own box; "choice" is one of a field's listed
 * values (FIELD_CHOICES); "naics" is an industry code picked from a search; "rows" is a table of rows, edited in
 * its own tab rather than in one input.
 */
export type FieldKind = "text" | "number" | "decimal" | "boolean" | "list" | "fein" | "choice" | "naics" | "rows";

/** Input kind per field, for editing. The census has its own tab and isn't edited here. */
export const FIELD_KINDS: Record<Exclude<FieldKey, "census">, FieldKind> = {
  company_name: "text",
  industry: "text",
  hq_state: "text",
  states: "list",
  employee_count: "number",
  start_month: "text",
  multiple_entities: "boolean",
  fein_count: "number",
  virgin_medical: "boolean",
  current_carrier: "text",
  renewal_date: "text",
  rate_history: "text",
  benefits_waiting_period: "text",
  ancillary_benefits: "list",
  has_401k: "boolean",
  retirement_type: "text",
  employer_contributes: "boolean",
  payroll_vendor: "text",
  pay_frequency: "text",
  funding_days: "number",
  has_nonexempt: "boolean",
  nonexempt_count: "number",
  exempt_count: "number",
  pto_types: "list",
  accrual_method: "text",
  has_handbook: "boolean",
  handbook_last_updated: "text",
  hr_staff_count: "number",
  has_1099: "boolean",
  ca_contractors: "boolean",
  uses_physical_clocks: "boolean",
  uses_mobile_app: "boolean",
  uses_computer_timekeeping: "boolean",
  shift_differentials: "boolean",
  hris_system: "text",
  key_challenges: "text",
  business_goals: "text",
  wc_carrier: "text",
  wc_renewal_date: "text",
  wc_experience_mod: "decimal",
  wc_annual_premium: "number",
  fein: "fein",
  entity_type: "choice",
  year_founded: "number",
  street_address: "text",
  website: "text",
  entities: "rows",
  naics_code: "naics",
  operations_description: "text",
  in_peo: "boolean",
  current_peo: "text",
  peo_renewal_date: "text",
  owners_officers: "rows",
  loss_history: "rows",
  medical_plans: "rows",
  suta_rates: "rows",
  // The ACORD 130 questions (K-3.4): a yes or no each, with a text explanation.
  ...(Object.fromEntries(
    ACORD_130_QUESTIONS.flatMap((q) => [[acordAnswerKey(q.number), "boolean"], [acordExplainKey(q.number), "text"]]),
  ) as Record<keyof AcordAnswers, FieldKind>),
};

const FIELD_KEYS = Object.keys(FIELD_LABELS) as FieldKey[];
const isFieldKey = (k: unknown): k is FieldKey => typeof k === "string" && k in FIELD_LABELS;

const MAX_QUOTE_CHARS = 200;
// A cut between the halves of an emoji leaves a lone high surrogate, which Postgres jsonb
// refuses; the whole field_provenance is resent on every save, so one bad quote would fail them all.
const clip = (s: string) =>
  s.length > MAX_QUOTE_CHARS ? `${s.slice(0, MAX_QUOTE_CHARS - 1).replace(/[\uD800-\uDBFF]$/, "")}…` : s;

const MAX_ALSO_HEARD = 5;

// chamber-extract's PROMPT_VERSION: a positive integer, the smallint ai_extraction_events stores.
const promptVersionSchema = z.number().int().positive().max(32767);

// ---------- Comparing values ----------

export const isEmpty = (v: unknown) => v === null || v === undefined || v === "" || (Array.isArray(v) && v.length === 0);

const contains = (list: unknown[], items: unknown[]) => items.every((i) => list.some((l) => same(l, i)));

// The intake's lists are sets (states, benefits, PTO types), so the same entries in another order
// are the same value.
function same(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) && Array.isArray(b)) return contains(a, b) && contains(b, a);
  return JSON.stringify(a) === JSON.stringify(b);
}

// A list that adds entries and drops none ("also Texas") extends the old one rather than contradicting it.
function extendsList(prev: unknown, next: unknown): boolean {
  return Array.isArray(prev) && Array.isArray(next) && contains(next, prev) && !contains(prev, next);
}

// ---------- Parsing stored provenance ----------

// public.provenance_entry_status (migration 20261103110000) keeps and drops the same entries, so the
// database's required items read provenance as the browser does; change both together
// (src/data/requiredItems.cases.json tests them against each other).

const sourceSchema: z.ZodType<FieldSource, z.ZodTypeDef, unknown> = z.union([
  z.object({
    kind: z.literal("transcript"),
    message_id: z.string().min(1),
    quote: z.string().max(MAX_QUOTE_CHARS).optional(),
    // Only a label for tracing, so a malformed one is dropped rather than losing the whole entry.
    prompt_version: promptVersionSchema.optional().catch(undefined),
  }),
  z.object({
    kind: z.literal("document"),
    document_id: z.string().min(1),
    document_name: z.string().optional(),
    location: z.string().optional(),
  }),
  z.object({ kind: z.literal("prospect_edit") }),
  z.object({
    kind: z.literal("broker_entry"),
    member_id: z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/),
    message_id: z.string().min(1).optional(),
    quote: z.string().max(MAX_QUOTE_CHARS).optional(),
  }),
]) as unknown as z.ZodType<FieldSource, z.ZodTypeDef, unknown>;

const candidateSchema = z.object({ value: z.unknown(), source: sourceSchema });
const heardSchema = candidateSchema.refine((c) => !isEmpty(c.value));

const provenanceSchema = z.object({
  status: z.enum(FIELD_STATUSES),
  source: sourceSchema,
  updated_at: z.string(),
  // Set by the database when the employer certified over a broker's entry (20261123120000): kept, so a save sends it back as it was.
  employer_confirmed_at: z.string().optional(),
  candidates: z.array(candidateSchema).optional(),
  // Only notes, so a malformed one is dropped rather than losing the whole entry.
  also_heard: z
    .array(z.unknown())
    .transform((entries) => {
      const kept = entries.flatMap((e) => {
        const parsed = heardSchema.safeParse(e);
        return parsed.success ? [parsed.data as FieldCandidate] : [];
      });
      return kept.length > 0 ? kept.slice(-MAX_ALSO_HEARD) : undefined;
    })
    .optional()
    .catch(undefined),
}) as unknown as z.ZodType<FieldProvenance, z.ZodTypeDef, unknown>;

/** One stored provenance entry as parseProvenance keeps it, or null when it would drop it. */
export function parseProvenanceEntry(raw: unknown): FieldProvenance | null {
  const result = provenanceSchema.safeParse(raw);
  return result.success ? result.data : null;
}

/**
 * Rebuilds a provenance map from a stored jsonb column, dropping malformed entries. The census was
 * keyed `employees` before the census contract; that entry is read as `census`.
 */
export function parseProvenance(raw: unknown): ProvenanceMap {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return {};
  const map: ProvenanceMap = {};
  for (const [stored, value] of Object.entries(raw)) {
    const key = stored === "employees" && !("census" in raw) ? "census" : stored;
    if (!isFieldKey(key)) continue;
    const result = provenanceSchema.safeParse(value);
    if (result.success) map[key] = result.data;
  }
  return map;
}

/**
 * Whether an advisor's verification settles an answer in this status for what the prospect and the Manuscript
 * show: one that still needs the prospect (inferred, incomplete, in conflict). A confirmed answer is already
 * settled, and unknown or not applicable hold no answer, so they keep their status. A REQUIRED answer in conflict
 * is never settled this way: certification (D26, EA008) reads the field's status, not the advisor's review, so
 * it still blocks and the prospect still has to choose one answer. The required-items rule and the advisor's own
 * packet (`applyAdvisorReview`) settle every status instead, and the open-items list every status but that one
 * (`verificationClosesOpenItem`).
 */
export const verificationSettles = (status: FieldStatus | undefined, required = false): boolean =>
  status === "inferred" || status === "incomplete" || (status === "conflicting" && !required);

/**
 * Whether an advisor's verification closes an item in the open-items list: every status but a REQUIRED answer in
 * conflict, which still has to be chosen. (`verificationSettles` is narrower: it is about what the answer shows as.)
 */
export const verificationClosesOpenItem = (status: FieldStatus | undefined, required: boolean): boolean =>
  !(status === "conflicting" && required);

/**
 * The also-heard notes worth showing: those that aren't already one of a conflict's rival answers, when those
 * are listed beside them. `candidatesShown` is false where the rival answers are hidden (a conflict an advisor
 * verified), so a note repeating one still has somewhere to be seen.
 */
export function visibleAlsoHeard(entry: FieldProvenance, candidatesShown = true): FieldCandidate[] {
  const notes = entry.also_heard ?? [];
  return candidatesShown ? notes.filter((heard) => !entry.candidates?.some((c) => same(c.value, heard.value))) : notes;
}

// ---------- Merging extractions ----------

// Which source stands when two disagree: the prospect's own answer, then a document they applied,
// then the conversation. The value that loses is kept on the field as also_heard.
// A broker's entry ranks lowest (D-1710): nothing a broker entered counts as the employer's, so the employer's own word, a document they applied or their conversation with Lenore stands
// over it, and a broker's value that disagrees with theirs is only noted.
const RANK: Record<FieldSource["kind"], number> = { prospect_edit: 4, document: 3, transcript: 2, broker_entry: 1 };

// The rank a field holds: its source's, or while it is conflicting, its highest candidate's.
const fieldRank = (entry: FieldProvenance) =>
  Math.max(RANK[entry.source.kind], ...(entry.status === "conflicting" ? (entry.candidates ?? []) : []).map((c) => RANK[c.source.kind]));

/** Whether a different value from this kind of source replaces the field's, rather than conflicting or only being noted. */
export const outranks = (kind: FieldSource["kind"], entry: FieldProvenance) => RANK[kind] > fieldRank(entry);

/** A field's also_heard with `heard` added: newest last, one entry per value, never `current`. */
function noteHeard(notes: FieldCandidate[] | undefined, heard: FieldCandidate[], current: unknown): FieldCandidate[] | undefined {
  let next = notes ?? [];
  for (const h of heard) {
    // A value heard again moves to the end, keeping the higher-ranked of the sources that gave it.
    const earlier = next.find((n) => same(n.value, h.value));
    const kept = earlier && RANK[earlier.source.kind] > RANK[h.source.kind] ? earlier : h;
    next = [...next.filter((n) => !same(n.value, h.value)), kept];
  }
  next = next.filter((n) => !same(n.value, current)).slice(-MAX_ALSO_HEARD);
  return next.length > 0 ? next : undefined;
}

const withNotes = (entry: FieldProvenance, notes: FieldCandidate[] | undefined): FieldProvenance => {
  const { also_heard: _replaced, ...rest } = entry;
  return notes ? { ...rest, also_heard: notes } : rest;
};

const withoutQuote = (source: FieldSource): FieldSource => {
  if (source.kind !== "transcript") return source;
  const { quote: _quote, ...rest } = source;
  return rest;
};

// What a field holds: the competing values while it is conflicting, otherwise its value.
const heldValues = (entry: FieldProvenance, value: unknown): FieldCandidate[] =>
  entry.status === "conflicting" && entry.candidates?.length ? entry.candidates : [{ value, source: entry.source }];

export interface ExtractionOptions {
  source: FieldSource;
  /** Model-assigned status per field; defaults to "inferred". */
  statuses?: Partial<Record<FieldKey, ExtractedStatus>>;
  /** Short supporting quote per field; overrides the source's own quote. */
  evidence?: Partial<Record<FieldKey, string>>;
  /** Fields the prospect explicitly corrected, which replace rather than conflict. */
  corrections?: FieldKey[];
  /**
   * Fields the prospect said they don't know (the model's "unknown", D23, D31). They hold no answer: one is
   * marked unknown only while it has none, and never over the prospect's own edit or "Doesn't apply".
   */
  unknown?: FieldKey[];
  /** AI proposals require user review; set by transcriptExtraction, never by model metadata. */
  reviewRequired?: boolean;
  now?: Date;
}

/**
 * How one heard value merges into an answer (a field's, or an extra question's): what the answer then holds and its
 * provenance, or null when it stays as it is. The rules of applyExtraction: a prospect's own answer and "Doesn't
 * apply" are never overwritten; an empty answer takes the value; the same value again can raise its confidence; a
 * correction, a list that only adds entries, or a higher-ranked source replaces it, noting what it held; a
 * lower-ranked source is only noted; two values from sources of the same rank are kept as a conflict.
 */
export function mergeHeard(
  prev: FieldProvenance | undefined,
  prevValue: unknown,
  value: unknown,
  heard: {
    source: FieldSource;
    status: ExtractedStatus;
    corrected: boolean;
    reviewRequired?: boolean;
    updated_at: string;
    /** The heard value replaces whatever was held (the census roster). */
    replaces?: boolean;
    /** A table: one the prospect saved with nothing in it is still open to what is heard later. */
    openWhenEmpty?: boolean;
  },
): { value: unknown; entry: FieldProvenance } | null {
  const { source, status, updated_at } = heard;
  if (prev?.source.kind === "prospect_edit" && !(heard.openWhenEmpty && isEmpty(prevValue))) return null;
  // Only the prospect marks a field not applicable, and only they can take it back.
  if (prev?.status === "not_applicable") return null;

  // The answer takes the incoming value; `displaced` are the values it held that are noted.
  const take = (takenStatus: FieldStatus, displaced: FieldCandidate[] = []) => ({
    value,
    entry: withNotes({ status: takenStatus, source, updated_at }, noteHeard(prev?.also_heard, displaced, value)),
  });

  // Nothing recorded yet (or a session saved before provenance existed).
  if (!prev || isEmpty(prevValue) || heard.replaces) return take(status);

  const rank = RANK[source.kind];
  const heldRank = fieldRank(prev);
  const conflicting = prev.status === "conflicting";
  const held = heldValues(prev, prevValue);

  if (!conflicting && same(prevValue, value)) {
    // Hearing the same value again (a list in any order) can raise confidence, never lower it,
    // and never trades the source for a lower-ranked one. The stored value is kept as it is.
    const keep = prev.status === "confirmed" && status !== "confirmed";
    return {
      value: prevValue,
      entry: withNotes(
        { status: keep ? prev.status : status, source: rank < heldRank ? prev.source : source, updated_at },
        noteHeard(prev.also_heard, [], value),
      ),
    };
  }

  // A broker's later entry replaces their own earlier one (the same source kind, not two voices disagreeing: the firm is correcting itself), whoever the member was.
  if (source.kind === "broker_entry" && prev.source.kind === "broker_entry" && !conflicting) return take(status);

  // Trusted import corrections may replace values. AI proposals never receive this authority (ADR 0028).
  if (heard.corrected && !heard.reviewRequired) return take(status, held.filter((c) => c.source.kind !== source.kind));

  // A proposed chat replacement needs the prospect's choice, even over a document.
  if (heard.reviewRequired && !extendsList(prevValue, value)) {
    if (held.some((c) => same(c.value, value))) return null;
    return { value: prevValue, entry: withNotes({ status: "conflicting", source: prev.source, updated_at,
      candidates: [...held, { value, source }] }, noteHeard(prev.also_heard, [], prevValue)) };
  }

  // Extended by a lower-ranked source, the prospect confirms the whole list again.
  if (extendsList(prevValue, value)) return take(rank < heldRank ? "inferred" : status, held.filter((c) => !extendsList(c.value, value)));

  if (rank > heldRank) return take(status, held);

  if (held.some((c) => same(c.value, value))) return null; // already one of the competing values

  if (rank < heldRank) return { value: prevValue, entry: withNotes({ ...prev, updated_at }, noteHeard(prev.also_heard, [{ value, source }], prevValue)) };

  return {
    value: prevValue,
    entry: withNotes(
      { status: "conflicting", source: prev.source, updated_at, candidates: [...held, { value, source }] },
      noteHeard(prev.also_heard, [], prevValue),
    ),
  };
}

/**
 * Applies an untrusted AI patch (an extraction from a typed or spoken message, or a document the prospect applied). A prospect's own
 * edit is never overwritten. Otherwise, when values disagree, the higher-ranked source (RANK) stands
 * and the other is noted in also_heard; two values from sources of the same rank are kept as a
 * conflict for the prospect to settle. An explicit correction and a list that only adds entries
 * replace the value instead.
 */
export function applyExtraction(state: IntakeState, raw: unknown, opts: ExtractionOptions): IntakeState {
  const patch = sanitizeChamberPatch(raw);
  const data = { ...state.data };
  const provenance = { ...state.provenance };
  const updated_at = (opts.now ?? new Date()).toISOString();

  for (const field of Object.keys(patch) as FieldKey[]) {
    const value = patch[field];
    if (isEmpty(value)) continue;
    const quote = opts.evidence?.[field];
    const source: FieldSource =
      quote && opts.source.kind === "transcript" ? { ...opts.source, quote: clip(quote) } : opts.source;
    const proposed = opts.statuses?.[field] ?? "inferred";
    const status: ExtractedStatus = opts.reviewRequired && proposed === "confirmed" ? "inferred" : proposed;
    const prev = provenance[field];
    const prevValue = data[field];

    // A table of rows is added to, never traded: what was heard fills in or extends what the table holds, the
    // prospect's own rows included, and only a better source changes a value already there.
    // (A table closed as "Doesn't apply" holds no rows, and one the prospect typed outranks every source.)
    const typed = prev?.source.kind === "prospect_edit";
    if (isRowListField(field) && !isEmpty(prevValue)) {
      // Additive rows still merge (ADR 0007). AI changes to populated cells require a choice (ADR 0028).
      const better = (!opts.reviewRequired && opts.corrections?.includes(field) === true && !typed) || (prev !== undefined && RANK[source.kind] > fieldRank(prev));
      if (opts.reviewRequired && !typed) {
        const proposed = mergeRows(field, prevValue as object[], value as object[], true);
        const retained = mergeRows(field, prevValue as object[], value as object[], false);
        if (JSON.stringify(proposed) !== JSON.stringify(retained)) {
          const merged = mergeHeard(prev, prevValue, proposed, { source, status, corrected: false, reviewRequired: true, updated_at });
          if (merged) provenance[field] = merged.entry;
          continue;
        }
      }
      const merged = mergeRows(field, prevValue as object[], value as object[], better);
      if (JSON.stringify(merged) === JSON.stringify(prevValue)) continue;
      (data as Record<FieldKey, unknown>)[field] = merged;
      // The prospect confirms the whole table again, unless a document they applied supplied the rows. A table
      // has one source, so one the prospect typed stays theirs: its rows are never fair game for a later source.
      provenance[field] = { status: source.kind === "document" && !typed ? status : "inferred", source: typed ? prev!.source : source, updated_at };
      continue;
    }

    const merged = mergeHeard(prev, prevValue, value, {
      source,
      status,
      corrected: opts.corrections?.includes(field) ?? false,
      reviewRequired: opts.reviewRequired,
      updated_at,
      // The roster is rebuilt as it grows; documents merge it in documentCandidates.ts.
      replaces: field === "census",
      // A table the prospect saved with nothing in it is still open to what is heard or read later.
      openWhenEmpty: isRowListField(field),
    });
    if (!merged) continue;
    (data as Record<FieldKey, unknown>)[field] = merged.value;
    provenance[field] = merged.entry;
  }

  for (const field of opts.unknown ?? []) {
    if (field in patch) continue; // an answer in the same message wins
    const prev = provenance[field];
    if (prev?.source.kind === "prospect_edit" || prev?.status === "not_applicable") continue;
    // An answer already given stands: "I don't know" about it is for the prospect to settle in Review.
    if (!isEmpty(data[field])) continue;
    // No quote: a field with no answer has nothing a quote could be evidence for, and the message's own words (the
    // fallback quote) are evidence of what it did answer, not of this field (QA F11). The message id still says
    // where the prospect said it.
    provenance[field] = { status: "unknown", source: withoutQuote(opts.source), updated_at };
  }

  return applyClosingRules(state, { data, provenance }, opts.now ?? new Date());
}

// ---------- Answers that close other answers ----------

/**
 * An answer that makes other questions pointless: an employer in no PEO has no current PEO and no agreement to
 * renew (K-1.3). While `by` holds `when`, each of `closes` that holds no answer is marked "Doesn't apply".
 */
const CLOSING_RULES: readonly { by: FieldKey; when: unknown; closes: readonly FieldKey[] }[] = [
  { by: "in_peo", when: false, closes: ["current_peo", "peo_renewal_date"] },
];

/**
 * Applies the closing rules after an answer changed (`before` is the intake as it was). A closed field carries
 * the source of the answer that closed it. An answer already given is never closed: it stays for the prospect to
 * settle. When the closing answer changes to something else, what it closed is opened again.
 */
function applyClosingRules(before: IntakeState, after: IntakeState, now: Date): IntakeState {
  let provenance = after.provenance;
  for (const rule of CLOSING_RULES) {
    const closing = after.data[rule.by] === rule.when;
    const wasClosing = before.data[rule.by] === rule.when;
    for (const field of rule.closes) {
      const status = provenance[field]?.status;
      if (closing && isEmpty(after.data[field]) && status !== "not_applicable") {
        const source = provenance[rule.by]?.source ?? { kind: "prospect_edit" as const };
        provenance = { ...provenance, [field]: { status: "not_applicable", source: withoutQuote(source), updated_at: now.toISOString() } };
      } else if (!closing && wasClosing && status === "not_applicable") {
        const { [field]: _closed, ...rest } = provenance;
        provenance = rest;
      }
    }
  }
  // The ACORD 130 questions (K-3.4, src/data/acordRules.ts). A question is closed once, when its rule becomes
  // true, and only while unanswered and untouched, so one the prospect reopens stays open.
  for (const rule of ACORD_CLOSING_RULES) {
    const closing = rule.when(after.data);
    const wasClosing = rule.when(before.data);
    for (const field of rule.closes) {
      if (closing && !wasClosing && isEmpty(after.data[field]) && provenance[field] === undefined) {
        provenance = { ...provenance, [field]: { status: "not_applicable", source: { kind: "prospect_edit" }, updated_at: now.toISOString() } };
      } else if (!closing && wasClosing && provenance[field]?.status === "not_applicable") {
        const { [field]: _closed, ...rest } = provenance;
        provenance = rest;
      }
    }
  }

  // Questions the intake can answer from what it holds are answered for the prospect to confirm. An answer worked
  // out this way follows what it came from until the prospect confirms or changes it; never after.
  let data = after.data;
  const forget = (field: FieldKey) => {
    data = { ...data, [field]: null };
    const { [field]: _gone, ...rest } = provenance;
    provenance = rest;
  };
  for (const rule of ACORD_DERIVED) {
    const answer = rule.answer(data, now);
    const was = rule.answer(before.data, now);
    const entry = provenance[rule.field];
    const held = data[rule.field];
    const untouched = isEmpty(held) && entry === undefined;
    const stillDerived = entry?.status === "inferred" && was !== undefined && held === was.value;
    if (!(untouched || stillDerived)) continue;
    // The explanation follows too, while it is empty or still the one worked out.
    const explain = rule.explain && (isEmpty(data[rule.explain]) || data[rule.explain] === was?.explain) ? rule.explain : undefined;
    if (!answer) {
      // What it came from no longer says anything: an answer nobody confirmed goes with it.
      if (stillDerived) {
        forget(rule.field);
        if (explain && !isEmpty(data[explain])) forget(explain);
      }
      continue;
    }
    const source = withoutQuote(provenance[rule.from]?.source ?? { kind: "prospect_edit" as const });
    if (untouched || held !== answer.value) {
      data = { ...data, [rule.field]: answer.value };
      provenance = { ...provenance, [rule.field]: { status: "inferred", source, updated_at: now.toISOString() } };
    }
    if (explain && (data[explain] ?? null) !== (answer.explain ?? null)) {
      if (answer.explain) {
        data = { ...data, [explain]: answer.explain };
        provenance = { ...provenance, [explain]: { status: "inferred", source, updated_at: now.toISOString() } };
      } else forget(explain);
    }
  }
  return provenance === after.provenance && data === after.data ? after : { data, provenance };
}

// ---------- Prospect actions ----------

export type FieldAction =
  | { type: "confirm"; field: FieldKey }
  | { type: "edit"; field: FieldKey; value: unknown }
  | { type: "resolve"; field: FieldKey; candidate: number }
  // "Doesn't apply" (D31): only the prospect closes a field this way, and can take it back with "reopen".
  | { type: "not_applicable"; field: FieldKey }
  | { type: "reopen"; field: FieldKey };

/**
 * Whether the prospect may mark a field "Doesn't apply": a field they haven't answered that certification doesn't
 * need. A required answer is needed whatever the business, and the census is a document.
 */
export const canMarkNotApplicable = (field: FieldKey, data: ChamberData): boolean =>
  field !== "census" && !(CERTIFICATION_REQUIRED as readonly string[]).includes(field) && isEmpty(data[field]);

/** Applies a prospect's confirm, edit, or conflict resolution. Invalid edits change nothing. */
export function applyFieldAction(state: IntakeState, action: FieldAction, now = new Date()): IntakeState {
  const confirmed = (): FieldProvenance => ({ status: "confirmed", source: { kind: "prospect_edit" }, updated_at: now.toISOString() });
  const { field } = action;

  if (action.type === "confirm") {
    if (state.provenance[field]?.status === "conflicting") return state; // must pick a value first
    if (isEmpty(state.data[field])) return state; // nothing to confirm (an unknown or not applicable field holds no answer)
    return { data: state.data, provenance: { ...state.provenance, [field]: confirmed() } };
  }

  if (action.type === "not_applicable") {
    if (!canMarkNotApplicable(field, state.data)) return state;
    return {
      data: state.data,
      provenance: { ...state.provenance, [field]: { status: "not_applicable", source: { kind: "prospect_edit" }, updated_at: now.toISOString() } },
    };
  }

  if (action.type === "reopen") {
    if (state.provenance[field]?.status !== "not_applicable") return state;
    const { [field]: _closed, ...rest } = state.provenance;
    return { data: state.data, provenance: rest };
  }

  const value = action.type === "edit" ? action.value : state.provenance[field]?.candidates?.[action.candidate]?.value;
  if (action.type === "resolve" && value === undefined) return state;
  const patch = sanitizeChamberPatch({ [field]: value });
  if (!(field in patch)) return state;
  const entry = action.type === "resolve"
    ? withNotes(confirmed(), noteHeard(state.provenance[field]?.also_heard,
      state.provenance[field]?.candidates ?? [], patch[field]))
    : confirmed();
  return applyClosingRules(state, {
    data: { ...state.data, [field]: patch[field] },
    provenance: { ...state.provenance, [field]: entry },
  }, now);
}

/**
 * The prospect choosing a sourced value over the field's (a document's, in the Upload tab's
 * conflict dialog), recorded as confirmed with that source. Like a correction, it replaces
 * whatever the field held, their own answer included, and a replaced value from another kind of
 * source is noted in also_heard. Invalid values change nothing.
 */
export function applyChosenValue(state: IntakeState, field: FieldKey, raw: unknown, source: FieldSource, now = new Date()): IntakeState {
  const patch = sanitizeChamberPatch({ [field]: raw });
  if (!(field in patch)) return state;
  const value = patch[field];
  const prev = state.provenance[field];
  const prevValue = state.data[field];
  // The census isn't ranked, so a replaced roster isn't noted (as in applyExtraction).
  const displaced =
    prev && field !== "census" && !isEmpty(prevValue) ? heldValues(prev, prevValue).filter((c) => c.source.kind !== source.kind) : [];
  return applyClosingRules(state, {
    data: { ...state.data, [field]: value },
    provenance: {
      ...state.provenance,
      [field]: withNotes({ status: "confirmed", source, updated_at: now.toISOString() }, noteHeard(prev?.also_heard, displaced, value)),
    },
  }, now);
}

// ---------- Open items ----------

export type FieldOpenReason = "Conflicting answers" | "Incomplete" | "Prospect to provide" | "Please confirm";

export interface FieldOpenItem {
  field: FieldKey;
  label: string;
  reason: FieldOpenReason;
}

/**
 * The statuses that leave a field open, most pressing first. The advisor queue counts the same ones
 * (`open_item_statuses` in its migration; src/data/schemaSync.test.ts compares them).
 */
export const OPEN_FIELD_STATUSES = ["conflicting", "incomplete", "unknown", "inferred"] as const satisfies readonly FieldStatus[];

/** What the prospect is told about a field in each status that still needs them. */
export const FIELD_OPEN_REASONS: Record<Exclude<FieldStatus, "confirmed" | "not_applicable">, FieldOpenReason> = {
  conflicting: "Conflicting answers",
  incomplete: "Incomplete",
  unknown: "Prospect to provide",
  inferred: "Please confirm",
};

/**
 * Fields that still need the prospect: conflicts first, then incomplete, then unknown, then inferred.
 * A field marked not applicable is closed and never listed, and a field in `verified` (an advisor
 * verified it) is settled, so it is left out too, except a required answer in conflict: it still has to be
 * chosen (`verificationSettles`), and the Manuscript would otherwise mark it unresolved with nothing to point to.
 */
export function fieldOpenItems(provenance: ProvenanceMap, verified: ReadonlySet<string> = new Set()): FieldOpenItem[] {
  return OPEN_FIELD_STATUSES.flatMap((status) =>
    FIELD_KEYS.filter((f) => provenance[f]?.status === status && !(verified.has(f) && verificationClosesOpenItem(status, isRequiredField(f)))).map((field) => ({
      field,
      label: FIELD_LABELS[field],
      reason: FIELD_OPEN_REASONS[status],
    })),
  );
}

// ---------- Display ----------

export function formatFieldValue(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (Array.isArray(value)) {
    if (value.every((v) => typeof v !== "object")) return value.join(", ");
    return `${value.length} entr${value.length === 1 ? "y" : "ies"}`;
  }
  return String(value);
}

/**
 * Whether a field's source is shown beside it: only when it holds an answer. A field with no answer (not known yet,
 * doesn't apply, or never asked) has nothing a source could vouch for, so the Manuscript, the Review tab and the
 * advisor's review show its status alone. Intakes saved before unknown fields stopped keeping a quote still carry
 * one (QA F11: every unknown field quoted the same unrelated message); this keeps it from being shown.
 */
export const showsSource = (value: unknown): boolean => !isEmpty(value);

export function describeSource(source: FieldSource): string {
  switch (source.kind) {
    case "transcript":
      return source.quote ? `From the conversation: “${source.quote}”` : "From the conversation";
    case "document":
      return `From document ${source.document_name ?? source.document_id}${source.location ? ` (${source.location})` : ""}`;
    case "prospect_edit":
      return "Entered or confirmed by the prospect";
    case "broker_entry":
      // Words with no message are a correction to the census (censusCorrections): who, and what about them.
      if (source.quote && !source.message_id) return `Entered by the firm, which corrected ${source.quote}`;
      return source.quote ? `Told to Lenore by the firm: “${source.quote}”` : "Entered by the firm";
  }
}

export const STATUS_LABELS: Record<FieldStatus, string> = {
  confirmed: "Confirmed",
  inferred: "Inferred",
  incomplete: "Incomplete",
  conflicting: "Conflicting",
  unknown: "Not known yet",
  not_applicable: "Doesn't apply",
};

/** Parses the model's per-field status map, ignoring unknown fields and statuses. */
export function parseExtractedStatuses(raw: unknown): Partial<Record<FieldKey, ExtractedStatus>> {
  const out: Partial<Record<FieldKey, ExtractedStatus>> = {};
  if (typeof raw !== "object" || raw === null) return out;
  for (const [k, v] of Object.entries(raw)) {
    if (isFieldKey(k) && (v === "confirmed" || v === "inferred" || v === "incomplete")) out[k] = v;
  }
  return out;
}

/** The fields the model marked "unknown": the prospect said they don't know them. The census is never one. */
export function parseUnknownFields(raw: unknown): FieldKey[] {
  if (typeof raw !== "object" || raw === null) return [];
  return Object.entries(raw).flatMap(([k, v]) => (isFieldKey(k) && k !== "census" && v === "unknown" ? [k] : []));
}

/** Parses the model's per-field evidence quotes. */
export function parseEvidence(raw: unknown): Partial<Record<FieldKey, string>> {
  const out: Partial<Record<FieldKey, string>> = {};
  if (typeof raw !== "object" || raw === null) return out;
  for (const [k, v] of Object.entries(raw)) {
    if (isFieldKey(k) && typeof v === "string" && v.trim()) out[k] = clip(redactForModel(v.trim()));
  }
  return out;
}

export function parseFieldList(raw: unknown): FieldKey[] {
  return Array.isArray(raw) ? raw.filter(isFieldKey) : [];
}

/**
 * Extraction options for a reply to a transcript message, typed or spoken. `meta` carries the model's
 * optional field_status, evidence and corrected_fields, and chamber-extract's prompt_version;
 * the message text is the fallback quote for fields with no evidence of their own. A spoken message's
 * answers are inferred at most (D33).
 */
export function transcriptExtraction(message: { id: string; text: string; spoken?: boolean }, meta: unknown): ExtractionOptions {
  const m = (typeof meta === "object" && meta !== null ? meta : {}) as Record<string, unknown>;
  const version = promptVersionSchema.safeParse(m.prompt_version);
  const statuses = parseExtractedStatuses(m.field_status);
  const unknown = parseUnknownFields(m.field_status);
  // Neither typed nor spoken AI output establishes confirmation; only workspace review does (ADR 0028).
  for (const field of Object.keys(statuses) as FieldKey[]) if (statuses[field] === "confirmed") statuses[field] = "inferred";
  return {
    source: {
      kind: "transcript",
      message_id: message.id,
      quote: clip(message.text.trim()),
      ...(version.success ? { prompt_version: version.data } : {}),
    },
    statuses,
    evidence: parseEvidence(m.evidence),
    corrections: [],
    reviewRequired: true,
    unknown,
  };
}

// ---------- A broker working the chamber (D-1751) ----------

/** Whether an answer is the employer's, so nothing a member of the firm enters replaces it (public.work_broker_started_intake keeps it too). The FEIN always is. */
export function employerHolds(state: IntakeState, key: FieldKey): boolean {
  const held = state.provenance[key];
  return key === "fein" || held?.source.kind === "prospect_edit" || held?.status === "not_applicable"
    || (!isEmpty((state.data as unknown as Record<string, unknown>)[key]) && held?.source.kind !== "broker_entry");
}

/**
 * What the chamber holds after a member of the firm changed an intake the firm started, as the database will keep it (public.work_broker_started_intake): every answer whose value changed is a broker
 * entry naming the member, inferred, with the message and words kept when it was heard from a message; an answer the employer typed, closed or gave Lenore keeps what it held, and the FEIN, which only
 * the employer types, is never changed. Everything that goes into the chamber (typing, Lenore, a document) goes through updateIntake, so this is the one place the broker's marks are made on screen.
 */
export function markBrokerEntries(before: IntakeState, after: IntakeState, memberId: string, now: Date = new Date()): IntakeState {
  const data = { ...after.data } as Record<string, unknown>;
  const provenance: ProvenanceMap = { ...before.provenance };
  const was = before.data as unknown as Record<string, unknown>;
  for (const key of Object.keys(after.data) as FieldKey[]) {
    if (JSON.stringify(data[key]) === JSON.stringify(was[key])) {
      data[key] = was[key];
      continue;
    }
    if (employerHolds(before, key)) {
      data[key] = was[key];
      continue;
    }
    const heard = after.provenance[key]?.source;
    const source: FieldSource = { kind: "broker_entry", member_id: memberId };
    if (heard && (heard.kind === "transcript" || heard.kind === "broker_entry")) {
      const messageId = heard.message_id;
      if (messageId) source.message_id = messageId;
      if (heard.quote) source.quote = heard.quote;
    }
    // A row of their census corrected by hand (K-2.4): the client reads who was changed and what, after what was corrected before.
    if (key === "census" && heard?.kind === "prospect_edit") {
      const held = before.provenance.census?.source;
      const earlier = held?.kind === "broker_entry" && !held.message_id ? held.quote : undefined;
      const corrected = censusCorrections(before.data.census, after.data.census);
      const said = [corrected, earlier].filter(Boolean).join("; ");
      if (said) source.quote = clip(said);
    }
    if (isEmpty(data[key])) delete provenance[key];
    else provenance[key] = { status: "inferred", source, updated_at: now.toISOString() };
  }
  return { data: data as unknown as ChamberData, provenance };
}
