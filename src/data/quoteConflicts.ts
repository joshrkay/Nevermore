// Where the files of one quote disagree (ADR 0030): read-quote-document leaves such a figure out of the proposal and says what each file gave. This words one disagreement
// for the Record the quote form, so the broker can see both values and where each was read, and type the right one.

import { feeIncludesWords, formatDay, type QuoteFeeIncludes } from "./quoteRequests";

/** A figure of a quote, as the reader names it (src/lib/advisorApi.ts QuoteFigure). */
export type ConflictFigure = "kind" | "receivedOn" | "expiresOn" | "startOn" | "adminFee" | "oneOffFees" | "workersComp" | "unemployment" | "medical" | "feeIncludes" | "medicalRatesAre";

/** What read-quote-document answers for each disagreement: the figure, the line of a cost area when it is one, and each different value with where it was read. */
export interface QuoteConflict {
  figure: ConflictFigure;
  line: string | null;
  values: { value: unknown; source: string }[];
}

const LABELS: Record<ConflictFigure, string> = {
  kind: "Estimate or firm offer",
  receivedOn: "Received on",
  expiresOn: "Expires on",
  startOn: "Proposed start",
  adminFee: "Admin fee",
  oneOffFees: "One-off fees",
  workersComp: "Workers' comp",
  unemployment: "Unemployment tax",
  medical: "Medical",
  feeIncludes: "What the fee includes",
  medicalRatesAre: "What the medical rates are",
};

const money = (n: unknown) => Number(n).toLocaleString("en-US", { style: "currency", currency: "USD" });

type Value = Record<string, unknown>;

const WORDS: Record<ConflictFigure, (v: Value) => string> = {
  kind: (v) => (v.kind === "firm_offer" ? "Firm offer" : "Estimate"),
  receivedOn: (v) => formatDay(String(v.receivedOn)),
  expiresOn: (v) => formatDay(String(v.expiresOn)),
  startOn: (v) => formatDay(String(v.startOn)),
  adminFee: (v) => (v.adminFeeBasis === "percent_of_payroll" ? `${v.adminFee}% of payroll` : `${money(v.adminFee)} per employee per month`),
  oneOffFees: (v) => money(v.amount),
  workersComp: (v) => `${v.rate} per $100 of payroll`,
  unemployment: (v) => (v.charge === "peo_rate" ? `the PEO's rate of ${v.rate}%` : "the employer's own rate"),
  medical: (v) => `${money(v.monthly)} a month`,
  feeIncludes: (v) => feeIncludesWords(v.feeIncludes as QuoteFeeIncludes[]),
  medicalRatesAre: (v) => (v.medicalRatesAre === "employee_share" ? "what the employee pays" : "the full premium"),
};

/** "Proposed start: Jan 1, 2027 (a.pdf, Page 1) or Feb 1, 2027 (b.pdf, Page 2)". */
export function describeQuoteConflict(c: QuoteConflict): string {
  const what = c.line ? `${LABELS[c.figure]}, ${c.line}` : LABELS[c.figure];
  const said = c.values.map(({ value, source }) => `${WORDS[c.figure]((value ?? {}) as Value)}${source ? ` (${source})` : ""}`);
  return `${what}: ${said.join(" or ")}`;
}

/** How reading one of several files went, as read-quote-document says it (src/lib/advisorApi.ts QuoteFileOutcome). */
export interface FileOutcome {
  fileName: string;
  status: "extracted" | "too_large" | "encrypted" | "unreadable" | "unsupported" | "failed" | "no_data" | "not_a_quote" | "another_peo";
  peoNamed?: string;
}

const NOT_READ: Record<Exclude<FileOutcome["status"], "extracted" | "another_peo">, string> = {
  too_large: "it is over 10 MB",
  encrypted: "it is password protected",
  unreadable: "it couldn't be opened",
  unsupported: "files of its type aren't read",
  failed: "reading it failed",
  no_data: "it holds no text to read",
  not_a_quote: "it doesn't look like a quote",
};

/** Why a file was left out of the quote: "locked.pdf: it is password protected", "insperity.pdf: it is a quote from Insperity". */
export const notReadWords = (f: FileOutcome): string =>
  `${f.fileName}: ${f.status === "another_peo" ? `it is a quote from ${f.peoNamed ?? "another PEO"}` : f.status === "extracted" ? "read" : NOT_READ[f.status]}`;
