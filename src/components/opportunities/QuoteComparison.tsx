import { useState } from "react";
import { EmptyLine, ListPanel } from "@/components/accounts/accountLists";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { QUOTE_TIER_WORDS, quoteKindLabel, type QuoteTier } from "@/data/quoteRequests";
import { formatDay, quoteStatusLabel, today } from "@/data/accountPage";
import { AREA_LABELS, lineOf, MARKET_WORDS, QUOTE_LINE_AREAS, type QuoteLine } from "@/data/lines";
import { annualTotal, currentCosts, dollars, rateDollars, type AnnualTotal } from "@/lib/annualTotal";
import { NO_FACTS, pricedClasses, typedBasis, type TypedFacts } from "@/lib/typedBasis";
import { TypedFactsForm } from "./TypedFactsForm";
import { type ComparisonArea, ComparisonColumn, ComparisonNote, NewComparisonNote, QuoteComparison as Comparison } from "@/lib/quoteComparisonApi";

// The broker's comparison of an opportunity's quotes (N-3.1, slice 7.7): one column for each PEO (each carrier, on a workers' comp search), one row for each cost
// area of the opportunity's line (ADR 0029, QUOTE_LINE_AREAS), the same rows for every column.

/** What a quote leaves out reads this, never 0 or blank (D-721). */
const NOT_QUOTED = <span className="text-muted-foreground">Not quoted</span>;

/** The administrative fee with the basis it is charged on (D-723). A waived fee is a real 0. */
const feeWords = (fee: number, basis: string | null) => (basis === "percent_of_payroll" ? `${fee}% of payroll` : `${dollars(fee)} per employee per month`);

/** A list of lines in one cell, or Not quoted when the quote leaves the area out (null, never an empty list). */
const lines = <T,>(items: T[] | null | undefined, words: (item: T) => string) =>
  items ? <ul className="space-y-1">{items.map((item, i) => <li key={i}>{words(item)}</li>)}</ul> : NOT_QUOTED;

/** What tells one column from another: a quote the broker already had has no quote request (ADR 0037). */
const columnKey = (c: ComparisonColumn) => (c.quoteRequestId === null ? `brought-${c.broughtId}` : c.quoteRequestId);

/** What a note is about: a PEO, and within it a cost area, or the comparison as a whole. */
const aboutWords = (n: ComparisonNote, columns: ComparisonColumn[]) => {
  const peo = n.quoteRequestId === null ? undefined : columns.find((c) => c.quoteRequestId === n.quoteRequestId)?.peoName;
  return [peo ?? (n.area ? null : "The comparison"), n.area ? AREA_LABELS[n.area].toLowerCase() : null].filter(Boolean).join(", ");
};

/** A row of the comparison. `area` is its cost area; the rows that say where a column stands have none. */
type Row = { label: string; area?: ComparisonArea; cell: (c: ComparisonColumn) => React.ReactNode };

/** What every comparison starts with, whatever its line: where each column stands and when its quote expires. */
const STANDING_ROWS: Row[] = [
  { label: "Status", cell: (c) => (c.quote ? quoteKindLabel(c.quote.kind) : quoteStatusLabel(c.status)) },
  {
    label: "Expires",
    cell: (c) => {
      if (!c.quote) return <span className="text-muted-foreground">Not yet quoted</span>;
      if (!c.quote.expiresOn) return <span className="text-muted-foreground">Not given</span>;
      // An expired quote is marked so it is not compared as if it still stood.
      return c.quote.expiresOn < today() ? <span className="font-medium text-destructive">Expired {formatDay(c.quote.expiresOn)}</span> : formatDay(c.quote.expiresOn);
    },
  },
];

/** How each cost area is drawn in a column. A figure a quote leaves out is Not quoted; 0 is a figure (D-721). */
const AREA_CELLS: Record<ComparisonArea, (c: ComparisonColumn) => React.ReactNode> = {
  admin_fee: (c) => (c.quote?.adminFee != null ? feeWords(c.quote.adminFee, c.quote.adminFeeBasis) : NOT_QUOTED),
  one_off_fees: (c) => lines(c.quote?.oneOffFees, (f) => `${f.name}: ${dollars(f.amount)}`),
  workers_comp: (c) => lines(c.quote?.workersComp, (w) => `${w.state} ${w.classCode}: ${rateDollars(w.rate)} per $100 of payroll`),
  unemployment: (c) => lines(c.quote?.unemployment, (u) => (u.charge === "peo_rate" ? `${u.state}: the PEO's rate, ${u.rate}% of taxable wages` : `${u.state}: the employer's own rate`)),
  medical: (c) => lines(c.quote?.medical, (m) => `${m.plan}, ${QUOTE_TIER_WORDS[m.tier as QuoteTier] ?? m.tier}: ${dollars(m.monthly)} a month`),
  annual_premium: (c) => (c.quote?.annualPremium != null ? `${dollars(c.quote.annualPremium)} a year` : NOT_QUOTED),
  experience_mod: (c) => (c.quote?.experienceMod != null ? String(c.quote.experienceMod) : NOT_QUOTED),
  minimum_premium: (c) => (c.quote?.minimumPremium != null ? dollars(c.quote.minimumPremium) : NOT_QUOTED),
};

/** The rows of a comparison: where each column stands, then one row for each cost area of the line, in the line's order. */
const rowsOf = (line: QuoteLine): Row[] => [...STANDING_ROWS, ...QUOTE_LINE_AREAS[line].map((area) => ({ label: AREA_LABELS[area], area, cell: AREA_CELLS[area] }))];

const NOT_WORKED_OUT = <span className="text-muted-foreground">Not worked out</span>;

/** The current column's cell for one row: what the intake gives for that row's area, why it can't be worked out, or a dash when the intake holds no current cost of that kind. */
function currentCell(current: AnnualTotal, area: ComparisonArea | undefined) {
  const part = current.counted.find((p) => p.area === area);
  if (part) return `${dollars(part.amount)} a year`;
  const why = current.uncounted.find((p) => p.area === area);
  return why ? <span className="text-muted-foreground">Not worked out: {why.why}</span> : <span className="text-muted-foreground" aria-label="Not given">—</span>;
}

/** What an annual total counts and does not, in the total's own cell, so a total is never read as more than it is. */
function TotalCell({ result }: { result: AnnualTotal }) {
  return (
    <div>
      <p className="font-medium">{result.total === null ? NOT_WORKED_OUT : dollars(result.total)}</p>
      {result.counted.length > 0 && <p className="text-xs text-muted-foreground">Counts: {result.counted.map((p) => AREA_LABELS[p.area]).join(", ")}</p>}
      {result.uncounted.length > 0 && <p className="text-xs text-muted-foreground">Not counted: {result.uncounted.map((p) => AREA_LABELS[p.area]).join(", ")}</p>}
    </div>
  );
}

/** The arithmetic behind a total, one line for each area counted and one for each not counted with its reason. */
function Arithmetic({ result }: { result: AnnualTotal }) {
  if (result.counted.length === 0 && result.uncounted.length === 0) return <span className="text-muted-foreground">Nothing to work out</span>;
  return (
    <details>
      <summary className="cursor-pointer text-muted-foreground">Show the arithmetic</summary>
      <ul className="mt-1 space-y-1">
        {result.counted.map((p) => <li key={p.area}><span className="font-medium">{AREA_LABELS[p.area]}:</span> {p.working}</li>)}
        {result.uncounted.map((p) => <li key={p.area} className="text-muted-foreground"><span className="font-medium">{AREA_LABELS[p.area]}</span> is not counted: {p.why}.</li>)}
      </ul>
    </details>
  );
}

/** The form for a note (N-3.2). Internal unless the broker marks it for the client. */
function NoteForm({ line, columns, onAddNote }: { line: QuoteLine; columns: ComparisonColumn[]; onAddNote: (note: NewComparisonNote) => Promise<void> }) {
  const [body, setBody] = useState("");
  const [peo, setPeo] = useState<number | null>(null);
  const [area, setArea] = useState<ComparisonArea | null>(null);
  const [visibility, setVisibility] = useState<"internal" | "client">("internal");
  const [refused, setRefused] = useState<string | null>(null);
  const select = "block w-full rounded-md border border-input bg-background px-2 py-1.5 text-sm";
  return (
    <form
      className="mt-3 space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        setRefused(null);
        onAddNote({ quoteRequestId: peo, area, visibility, body: body.trim() }).then(
          () => setBody(""),
          (err: unknown) => setRefused(err instanceof Error ? err.message : "The note couldn't be added. Try again."),
        );
      }}
    >
      <div className="grid gap-2 sm:grid-cols-2">
        <div>
          <label htmlFor="comparison-note-peo" className="block text-xs text-muted-foreground">About</label>
          <select id="comparison-note-peo" className={select} value={peo ?? ""} onChange={(e) => setPeo(e.target.value === "" ? null : Number(e.target.value))}>
            <option value="">The whole comparison</option>
            {columns.filter((c) => c.quoteRequestId !== null).map((c) => <option key={c.quoteRequestId} value={c.quoteRequestId}>{c.peoName}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="comparison-note-area" className="block text-xs text-muted-foreground">Cost area</label>
          <select id="comparison-note-area" className={select} value={area ?? ""} onChange={(e) => setArea(e.target.value === "" ? null : (e.target.value as ComparisonArea))}>
            <option value="">No particular area</option>
            {QUOTE_LINE_AREAS[line].map((a) => <option key={a} value={a}>{AREA_LABELS[a]}</option>)}
          </select>
        </div>
      </div>
      <fieldset className="flex gap-4 text-sm">
        <legend className="sr-only">Who may read it</legend>
        <label className="flex items-center gap-1.5"><input type="radio" name="comparison-note-visibility" checked={visibility === "internal"} onChange={() => setVisibility("internal")} />Internal</label>
        <label className="flex items-center gap-1.5"><input type="radio" name="comparison-note-visibility" checked={visibility === "client"} onChange={() => setVisibility("client")} />For the client</label>
      </fieldset>
      <label htmlFor="comparison-note" className="block text-xs text-muted-foreground">Note</label>
      <Textarea id="comparison-note" value={body} rows={3} maxLength={2000} onChange={(e) => setBody(e.target.value)} />
      {refused && <p role="alert" className="text-sm text-destructive">{refused}</p>}
      <Button type="submit" disabled={body.trim() === ""}>Add note</Button>
    </form>
  );
}

export function QuoteComparison({ comparison, onAddNote, noNotesBecause, onChoose, employees = null }: {
  comparison: Comparison;
  /** The employees the opportunity gives, to start the typed numbers with when there is no certified intake. */
  employees?: number | null;
  onAddNote: (note: NewComparisonNote) => Promise<void>;
  /**
   * Mark the one chosen (CRM-Q4.2, D-2472): opens Mark won with this quote request's quote picked. Offered under each PEO whose quote can be taken (status quoted,
   * as Mark won's own list, D-463); left out where the opportunity can't be closed, and then the Chosen row is not drawn.
   */
  onChoose?: (quoteRequestId: number) => void;
  /** Why no note can be added when the account itself takes notes (a Nevermore support session changes nothing, ADR 0024); said in place of the form. */
  noNotesBecause?: string;
}) {
  // A comparison that names no line is a PEO search's (lineOf), so a read that lacks it draws as every comparison did before lines.
  const line = lineOf(comparison.line);
  // The annual total and the current costs come from the intake's certification in force; before it there is nothing to work them out from.
  // A quote the broker already had may have no intake at all, so there the numbers can be typed (D-2586). A certified intake's are never typed over.
  const typing = comparison.basis === null && comparison.columns.some((c) => c.quoteRequestId === null);
  const [facts, setFacts] = useState<TypedFacts>({ ...NO_FACTS, employees: employees === null ? "" : String(employees) });
  const classes = pricedClasses(comparison.columns.map((c) => c.quote));
  const basis = typing ? typedBasis(facts, classes) : comparison.basis;
  const current = basis ? currentCosts(basis, line) : null;
  const totalOf = (c: ComparisonColumn) => (c.quote && basis ? annualTotal(c.quote, line, basis) : null);
  // One quote's fee beside another's fee and medical looks far cheaper than it is, so totals that count different costs are said to be no like-for-like.
  const counts = comparison.columns.map(totalOf).filter((t) => t !== null && t.total !== null).map((t) => t!.counted.map((p) => p.area).join());
  const unlike = new Set(counts).size > 1;
  return (
    <ListPanel id="quote-comparison" heading="Compare quotes">
      {comparison.columns.length === 0 ? (
        <EmptyLine>No quotes to compare yet. Quotes appear here once the opportunity is sent to {MARKET_WORDS[line].a}.</EmptyLine>
      ) : (
      <>
        {comparison.columns.every((c) => c.quote === null) && <p className="mb-3 text-sm text-muted-foreground">No quotes are back yet.</p>}
        {comparison.columns.filter((c) => c.quote !== null).length === 1 && <p className="mb-3 text-sm text-muted-foreground">Only one quote is back, so there is nothing to compare it with yet.</p>}
        {typing && <TypedFactsForm facts={facts} classes={classes} medical={comparison.columns.some((c) => c.quote?.medical)} onChange={setFacts} />}
      <div className="overflow-x-auto">
        <table className="w-full text-sm border-collapse">
          <caption className="sr-only">Quotes side by side</caption>
          <thead>
            <tr>
              <th scope="col" className="py-2 pr-4 text-left text-xs font-normal text-muted-foreground">Cost area</th>
              {current && <th scope="col" className="py-2 pr-4 text-left font-medium">Current costs<span className="block text-xs font-normal text-muted-foreground">From the certified intake</span></th>}
              {comparison.columns.map((c) => <th key={columnKey(c)} scope="col" className="py-2 pr-4 text-left font-medium">{c.peoName}{c.quoteRequestId === null && <span className="block text-xs font-normal text-muted-foreground">Added by you</span>}</th>)}
            </tr>
          </thead>
          <tbody>
            {rowsOf(line).map((row) => (
              <tr key={row.label} className="border-t border-border/60 align-top">
                <th scope="row" className="py-2 pr-4 text-left font-normal text-muted-foreground">{row.label}</th>
                {current && <td className="py-2 pr-4">{currentCell(current, row.area)}</td>}
                {comparison.columns.map((c) => <td key={columnKey(c)} className="py-2 pr-4">{row.cell(c)}</td>)}
              </tr>
            ))}
            <tr className="border-t-2 border-border align-top">
              <th scope="row" className="py-2 pr-4 text-left font-medium">Annual total</th>
              {current && <td className="py-2 pr-4"><TotalCell result={current} /></td>}
              {comparison.columns.map((c) => {
                const result = totalOf(c);
                return (
                  <td key={columnKey(c)} className="py-2 pr-4">
                    {result ? <TotalCell result={result} /> : <span className="text-muted-foreground">{c.quote ? typing ? "Type the company's numbers above" : "Waiting for the intake to be certified" : "No quote yet"}</span>}
                  </td>
                );
              })}
            </tr>
            <tr className="align-top">
              <th scope="row" className="py-2 pr-4 text-left font-normal text-muted-foreground">How it is worked out</th>
              {current && <td className="py-2 pr-4"><Arithmetic result={current} /></td>}
              {comparison.columns.map((c) => {
                const result = totalOf(c);
                return <td key={columnKey(c)} className="py-2 pr-4">{result ? <Arithmetic result={result} /> : null}</td>;
              })}
            </tr>
            {onChoose && comparison.columns.some((c) => c.status === "quoted" && c.quoteRequestId !== null) && (
              <tr className="border-t border-border/60 align-top">
                <th scope="row" className="py-2 pr-4 text-left font-normal text-muted-foreground">Chosen</th>
                {current && <td className="py-2 pr-4" />}
                {comparison.columns.map((c) => (
                  <td key={columnKey(c)} className="py-2 pr-4">
                    {c.status === "quoted" && c.quoteRequestId !== null && (
                      <Button type="button" variant="outline" size="sm" aria-label={`Mark ${c.peoName} as the one chosen`} onClick={() => onChoose(c.quoteRequestId)}>Mark the one chosen</Button>
                    )}
                  </td>
                ))}
              </tr>
            )}
          </tbody>
        </table>
      </div>
      </>
      )}
      {unlike && <p role="note" className="mt-3 text-sm font-medium">These totals don't count the same costs, so don't compare them as they stand. Each says what it counts.</p>}
      <section aria-labelledby="comparison-notes" className="mt-5">
        <h3 id="comparison-notes" className="mb-2 text-sm font-medium">Notes</h3>
        <ul className="space-y-2 text-sm">
          {comparison.notes.map((n) => (
            <li key={n.id} className="rounded-md border border-border/60 p-3">
              <p>{n.body}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {n.visibility === "client" ? "For the client" : "Internal"} · {aboutWords(n, comparison.columns)}{n.author ? ` · ${n.author}` : ""}
              </p>
            </li>
          ))}
        </ul>
        {comparison.canAdd && !noNotesBecause ? (
          <NoteForm line={line} columns={comparison.columns} onAddNote={onAddNote} />
        ) : (
          <p className="mt-3 text-sm text-muted-foreground">{noNotesBecause ?? "This account is archived, so notes can't be added."}</p>
        )}
      </section>
    </ListPanel>
  );
}
