// The columns of a quote's cost areas and what their boxes hold (N-2.1), for the broker's form (RecordQuoteForm) and the one a PEO fills on its bundle link (R-1.2).
import type { LineColumn } from "@/components/quotes/QuoteLinesField";
import { QUOTE_TIERS, type QuoteAdminFeeBasis, type QuoteFeeIncludes, type QuoteMedicalRatesAre, type QuoteTier } from "@/data/quoteRequests";

export const FEE_BASIS_LABELS: Record<QuoteAdminFeeBasis, string> = { per_employee_per_month: "Per employee per month ($)", percent_of_payroll: "Percent of payroll (%)" };

export const FEE_INCLUDES_LABELS: Record<QuoteFeeIncludes, string> = {
  payroll_taxes: "Payroll taxes (Social Security, Medicare, federal unemployment)", unemployment: "State unemployment tax", workers_comp: "Workers' comp", medical: "The employer's share of medical",
};
export const MEDICAL_RATES_ARE_LABELS: Record<QuoteMedicalRatesAre, string> = { full_premium: "The full premium", employee_share: "Only what the employee pays" };

export type Lines = Record<string, string>[];
export const ONE_OFF_COLUMNS: LineColumn[] = [{ key: "name", label: "Name" }, { key: "amount", label: "Amount", type: "number" }];

export const WORKERS_COMP_COLUMNS: LineColumn[] = [{ key: "state", label: "State" }, { key: "class_code", label: "Class code" }, { key: "rate", label: "Rate per $100 of payroll", type: "number" }];

export const UNEMPLOYMENT_COLUMNS: LineColumn[] = [
  { key: "state", label: "State" },
  { key: "charge", label: "How it is charged", options: [{ value: "employer_rate", label: "The employer's own rate" }, { value: "peo_rate", label: "The PEO's rate" }] },
  { key: "rate", label: "Percent of taxable wages", type: "number", when: (l) => l.charge === "peo_rate" },
];

export const TIER_LABELS: Record<QuoteTier, string> = { employee_only: "Employee only", employee_spouse: "Employee and spouse", employee_children: "Employee and children", family: "Family" };
export const MEDICAL_COLUMNS: LineColumn[] = [
  { key: "plan", label: "Plan" },
  { key: "tier", label: "Tier", options: QUOTE_TIERS.map((t) => ({ value: t, label: TIER_LABELS[t] })) },
  { key: "monthly", label: "Monthly rate per employee", type: "number" },
];

/** A list of lines as the boxes hold them: every value as text. */
export const asLines = (lines: readonly object[] | null | undefined): Lines => (lines ?? []).map((l) => Object.fromEntries(Object.entries(l).map(([k, v]) => [k, String(v)])));

/**
 * What to say of a line whose number is blank, or null when every line has one. A blank is not a figure: saved, it would read as a rate or a fee of 0 the market never gave
 * (D-721). A box the line does not show (the percent of an unemployment line at the employer's own rate) is not asked for.
 */
export const blankNumberIn = (noun: string, columns: readonly LineColumn[], held: Lines): string | null => {
  for (const [at, line] of held.entries()) {
    const blank = columns.find((c) => c.type === "number" && (!c.when || c.when(line)) && (line[c.key] ?? "").trim() === "");
    if (blank) return `${noun} ${at + 1} has no ${blank.label.toLowerCase()}. Type it, or remove the line.`;
  }
  return null;
};

// The boxes' text as record_quote takes it.
const stateIn = (l: Lines[number]) => (l.state ?? "").trim().toUpperCase();
export const oneOffLines = (held: Lines) => held.map((l) => ({ name: (l.name ?? "").trim(), amount: Number(l.amount) }));
export const workersCompLines = (held: Lines) => held.map((l) => ({ state: stateIn(l), class_code: (l.class_code ?? "").trim(), rate: Number(l.rate) }));
export const unemploymentLines = (held: Lines) =>
  held.map((l) => (l.charge === "peo_rate" ? { state: stateIn(l), charge: "peo_rate" as const, rate: Number(l.rate) } : { state: stateIn(l), charge: "employer_rate" as const }));
export const medicalLines = (held: Lines) => held.map((l) => ({ plan: (l.plan ?? "").trim(), tier: l.tier as QuoteTier, monthly: Number(l.monthly) }));
