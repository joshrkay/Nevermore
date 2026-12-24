import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { lineOf, QUOTE_LINE_AREAS, type QuoteArea, type QuoteLine } from "@/data/lines";
import { QUOTE_FEE_INCLUDES, type QuoteAdminFeeBasis, type QuoteFeeIncludes, type QuoteKind, type QuoteMedicalRatesAre } from "@/data/quoteRequests";
import type { ComparisonBasis } from "@/lib/annualTotal";
import { OPPORTUNITY_WORDS } from "@/lib/opportunityPageApi";
import { Refusal, refusalOf, type DbError } from "@/lib/refusal";

// The comparison of an opportunity's quotes and the notes on it (N-3.1, N-3.2, slice 7.7; 20261125110000_quote_comparison.sql). One read, `opportunity_quote_comparison`,
// answers one column for each PEO (or, on a workers' comp search, each carrier: ADR 0029) with its current quote; a cost area a quote leaves out is null, never an
// empty list or 0 (D-721), and stays null here. The comparison says its opportunity's line, and the screen draws that line's areas (QUOTE_LINE_AREAS).

export interface OneOffFee { name: string; amount: number }
export interface WorkersCompRate { state: string; classCode: string; rate: number }
export interface UnemploymentLine { state: string; charge: "employer_rate" | "peo_rate"; rate?: number }
export interface MedicalRate { plan: string; tier: string; monthly: number }

/** A PEO's current quote: the newest row of its quote request (D-720). */
export interface ComparedQuote {
  id: number;
  kind: QuoteKind;
  receivedOn: string | null;
  expiresOn: string | null;
  proposedStartOn: string | null;
  adminFee: number | null;
  adminFeeBasis: QuoteAdminFeeBasis | null;
  oneOffFees: OneOffFee[] | null;
  workersComp: WorkersCompRate[] | null;
  unemployment: UnemploymentLine[] | null;
  medical: MedicalRate[] | null;
  note: string | null;
  /** A workers' comp quote's figures (ADR 0029): the estimated annual premium and the minimum premium in dollars, and the experience modification applied. */
  annualPremium: number | null;
  experienceMod: number | null;
  minimumPremium: number | null;
  /** The costs the fee already holds, and whether the medical rates are the full premium or what the employee pays (ADR 0038). Null or left out: the quote doesn't say. */
  feeIncludes?: QuoteFeeIncludes[] | null;
  medicalRatesAre?: QuoteMedicalRatesAre | null;
}

export interface ComparisonColumn {
  /** Null for a quote the broker already had (ADR 0037), which no quote request was sent for: it takes no note of its own and can't be marked as the one chosen. */
  quoteRequestId: number | null;
  /** Its id in brought_quotes, when it is one of those. */
  broughtId?: number;
  peoName: string;
  status: string;
  quote: ComparedQuote | null;
}

/** What a note can be about: one of the cost areas of the comparison's own line (the database refuses any other). */
export type ComparisonArea = QuoteArea;
/** Every area any line's quote holds, for reading a note's area whatever the comparison's line. */
const EVERY_AREA = [...new Set(Object.values(QUOTE_LINE_AREAS).flat())] as [QuoteArea, ...QuoteArea[]];

export interface ComparisonNote {
  id: number;
  quoteRequestId: number | null;
  area: ComparisonArea | null;
  visibility: "internal" | "client";
  body: string;
  author: string | null;
  createdAt: string;
}

export interface QuoteComparison {
  /** What the opportunity is a search for: a PEO search when the answer names no line (a database that has no lines yet). */
  line: QuoteLine;
  canAdd: boolean;
  /** What the annual total is worked out from: the intake's certification in force, summed. null before the intake is certified, and from a database that does not give it. */
  basis: ComparisonBasis | null;
  columns: ComparisonColumn[];
  notes: ComparisonNote[];
}

// The app is not compiled with strict null checks, so zod infers each key of an object as optional; the shapes below require each one, and the casts say so.
const text = z.string().nullable();
export const quoteShape = z.object({
  id: z.number().int(), kind: z.enum(["estimate", "firm_offer"]), received_on: text, expires_on: text, proposed_start_on: text,
  admin_fee: z.number().nullable(), admin_fee_basis: z.enum(["per_employee_per_month", "percent_of_payroll"]).nullable(),
  one_off_fees: z.array(z.object({ name: z.string(), amount: z.number() })).nullable(),
  workers_comp: z.array(z.object({ state: z.string(), class_code: z.string(), rate: z.number() })).nullable(),
  unemployment: z.array(z.object({ state: z.string(), charge: z.enum(["employer_rate", "peo_rate"]), rate: z.number().optional() })).nullable(),
  medical: z.array(z.object({ plan: z.string(), tier: z.string(), monthly: z.number() })).nullable(),
  note: text,
  // Missing in an answer from a database that has no lines yet: read as left out.
  annual_premium: z.number().nullish(), experience_mod: z.number().nullish(), minimum_premium: z.number().nullish(),
  // Missing in an answer from a database that has no such columns yet: read as not said.
  fee_includes: z.array(z.enum(QUOTE_FEE_INCLUDES)).nullish(), medical_rates_are: z.enum(["full_premium", "employee_share"]).nullish(),
});
const count = z.number().int().nonnegative();
const rate = z.number().nullable();
const basisShape = z.object({
  certified_at: z.string(), employees: count, contractors: count, payroll: z.number(), without_salary: count,
  by_class: z.array(z.object({ state: z.string(), class_code: z.string(), employees: count, payroll: z.number() })),
  tiers: z.object({ EE: count, "EE+SP": count, "EE+CH": count, FAM: count, WAIVE: count, unknown: count }),
  current: z.object({
    carrier: text, wc_carrier: text, wc_annual_premium: z.number().nullable(),
    medical_plans: z.array(z.object({ name: z.string(), carrier: text, rate_ee: rate, rate_ee_sp: rate, rate_ee_ch: rate, rate_fam: rate })),
  }),
});

/** The basis as the screen holds it, or null when the database gave none or gave one this build cannot read: a comparison without a total is still a comparison. */
export function readBasis(raw: unknown): ComparisonBasis | null {
  const parsed = basisShape.safeParse(raw);
  if (!parsed.success) return null;
  const b = parsed.data;
  return {
    certifiedAt: b.certified_at, employees: b.employees, contractors: b.contractors, payroll: b.payroll, withoutSalary: b.without_salary,
    byClass: b.by_class.map((c) => ({ state: c.state as string, classCode: c.class_code as string, employees: c.employees as number, payroll: c.payroll as number })),
    tiers: b.tiers as ComparisonBasis["tiers"],
    current: {
      carrier: b.current.carrier, wcCarrier: b.current.wc_carrier, wcAnnualPremium: b.current.wc_annual_premium,
      medicalPlans: b.current.medical_plans.map((m) => ({ name: m.name as string, carrier: m.carrier, rateEe: m.rate_ee, rateEeSp: m.rate_ee_sp, rateEeCh: m.rate_ee_ch, rateFam: m.rate_fam })),
    },
  };
}

/** A quote as a column holds it, from the database's answer: a quote request's current quote, or one the broker already had. */
export const comparedQuote = (q: z.infer<typeof quoteShape>): ComparedQuote => ({
  id: q.id as number, kind: q.kind as QuoteKind, receivedOn: q.received_on, expiresOn: q.expires_on, proposedStartOn: q.proposed_start_on,
  adminFee: q.admin_fee, adminFeeBasis: q.admin_fee_basis, oneOffFees: q.one_off_fees as OneOffFee[] | null,
  workersComp: q.workers_comp && q.workers_comp.map((w) => ({ state: w.state as string, classCode: w.class_code as string, rate: w.rate as number })),
  unemployment: q.unemployment as UnemploymentLine[] | null, medical: q.medical as MedicalRate[] | null, note: q.note,
  annualPremium: q.annual_premium ?? null, experienceMod: q.experience_mod ?? null, minimumPremium: q.minimum_premium ?? null,
  feeIncludes: (q.fee_includes as QuoteFeeIncludes[] | null | undefined) ?? null, medicalRatesAre: q.medical_rates_are ?? null,
});

const answerShape = z.object({
  basis: z.unknown().optional(),
  line: z.string().nullish(),
  can_add: z.boolean(),
  columns: z.array(z.object({ quote_request_id: z.number().int(), peo_name: z.string(), status: z.string(), quote: quoteShape.nullable() })),
  notes: z.array(z.object({
    id: z.number().int(), quote_request_id: z.number().int().nullable(), area: z.enum(EVERY_AREA).nullable(), visibility: z.enum(["internal", "client"]),
    body: z.string(), author: text, created_at: z.string(),
  })),
});

const FALLBACK = "Couldn't load the comparison. Try again.";

/** A refusal in the screen's shape: the database's one answer for an opportunity that isn't there or isn't theirs is `notFound`. */
const refusal = (error: DbError): Refusal =>
  refusalOf(error, { ...OPPORTUNITY_WORDS, fallback: FALLBACK, also: { "55000": { kind: "readOnly", words: "This can't be changed right now." }, "42501": { kind: "failed", words: () => FALLBACK } } });

export interface NewComparisonNote { quoteRequestId: number | null; area: ComparisonArea | null; visibility: "internal" | "client"; body: string }

/** Adds a note to the comparison (N-3.2): about a PEO's column, and within it a cost area, or about the whole comparison; marked internal or for the client. */
export async function addComparisonNote(firmId: string, opportunityId: string, note: NewComparisonNote): Promise<void> {
  const { error } = await supabase.rpc("add_comparison_note", {
    p_firm_id: firmId, p_opportunity_id: opportunityId, p_quote_request_id: note.quoteRequestId, p_area: note.area, p_visibility: note.visibility, p_body: note.body,
  });
  if (error) throw refusal(error);
}

export async function getQuoteComparison(firmId: string, opportunityId: string): Promise<QuoteComparison> {
  const { data, error } = await supabase.rpc("opportunity_quote_comparison", { p_firm_id: firmId, p_opportunity_id: opportunityId });
  if (error) throw refusal(error);
  const parsed = answerShape.safeParse(data);
  if (!parsed.success) throw new Refusal("failed", FALLBACK);
  const a = parsed.data;
  return {
    line: lineOf(a.line),
    canAdd: a.can_add,
    basis: readBasis(a.basis),
    columns: a.columns.map((c) => ({
      quoteRequestId: c.quote_request_id, peoName: c.peo_name, status: c.status,
      quote: c.quote && comparedQuote(c.quote),
    })),
    notes: a.notes.map((n) => ({ id: n.id, quoteRequestId: n.quote_request_id, area: n.area, visibility: n.visibility, body: n.body, author: n.author, createdAt: n.created_at })),
  };
}
