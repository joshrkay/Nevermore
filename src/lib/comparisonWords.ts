import type { QuoteArea } from "@/data/lines";
import { QUOTE_TIER_WORDS, type QuoteTier } from "@/data/quoteRequests";
import { dollars, rateDollars } from "@/lib/annualTotal";
import type { ComparedQuote, ComparisonColumn } from "@/lib/quoteComparisonApi";

// What a quote says about each cost area, in the words both the comparison on screen and the client's PDF of it use, so the two never read differently.

/** The administrative fee with the basis it is charged on (D-723). A waived fee is a real 0. */
const feeWords = (fee: number, basis: string | null) => (basis === "percent_of_payroll" ? `${fee}% of payroll` : `${dollars(fee)} per employee per month`);

/** One figure, a list of lines, or null when the quote leaves the area out: "Not quoted", never 0 (D-721). */
export function areaWords(quote: ComparedQuote | null, area: QuoteArea): string | string[] | null {
  if (!quote) return null;
  switch (area) {
    case "admin_fee": return quote.adminFee == null ? null : feeWords(quote.adminFee, quote.adminFeeBasis);
    case "one_off_fees": return quote.oneOffFees?.map((f) => `${f.name}: ${dollars(f.amount)}`) ?? null;
    case "workers_comp": return quote.workersComp?.map((w) => `${w.state} ${w.classCode}: ${rateDollars(w.rate)} per $100 of payroll`) ?? null;
    case "unemployment": return quote.unemployment?.map((u) => (u.charge === "peo_rate" ? `${u.state}: the PEO's rate, ${u.rate}% of taxable wages` : `${u.state}: the employer's own rate`)) ?? null;
    case "medical": return quote.medical?.map((m) => `${m.plan}, ${QUOTE_TIER_WORDS[m.tier as QuoteTier] ?? m.tier}: ${dollars(m.monthly)} a month`) ?? null;
    case "annual_premium": return quote.annualPremium == null ? null : `${dollars(quote.annualPremium)} a year`;
    case "experience_mod": return quote.experienceMod == null ? null : String(quote.experienceMod);
    case "minimum_premium": return quote.minimumPremium == null ? null : dollars(quote.minimumPremium);
  }
}

/** What tells one column from another: its quote request, or for a quote the broker already had, which has none, its own id (ADR 0037). */
export type ColumnKey = number | string;
export const columnKey = (c: ComparisonColumn): ColumnKey => c.quoteRequestId ?? `brought-${c.broughtId}`;
