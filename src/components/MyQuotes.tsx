import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { SaveFailed } from "@/components/workspace/form";
import { DID_NOT_GO_THROUGH, useSaveFailure } from "@/components/workspace/form/failureWords";
import { formatDay, today } from "@/data/accountPage";
import { CLIENT_COMPARISON_NOTICE, DRAFT_WORDING_NOTICE, QUOTE_PAY_DISCLOSURE, quoteChoiceText, WORDING_IS_DRAFT } from "@/data/legalWording";
import { AREA_LABELS, MARKET_WORDS, QUOTE_LINE_AREAS, type QuoteLine } from "@/data/lines";
import { quoteKindLabel } from "@/data/quoteRequests";
import { annualTotal, areasIn, dollars, showsPayrollTaxes } from "@/lib/annualTotal";
import { chooseQuote, getMyQuotes, type MyPeoState, type MyQuotes as Quotes, type SharedQuote } from "@/lib/clientQuotesApi";
import { areaWords } from "@/lib/comparisonWords";

/** Where a PEO stands, in the employer's words: never a reason, a question or a price (#85, decision 6). */
const STATE_WORDS: Record<MyPeoState, string> = {
  not_sent: "Not sent yet",
  waiting: "Waiting for an answer",
  quoted: "Sent a quote",
  declined: "Can't offer a plan",
  closed: "No longer being considered",
  withdrawn: "You withdrew it",
};

const expired = (c: SharedQuote) => !!c.quote.expiresOn && c.quote.expiresOn < today();

/** The quotes the broker shared, on the same lines for each, alphabetical as the database lists them. What a quote leaves out reads "Not quoted", never zero. */
function SharedQuotes({ line, comparison, choose }: {
  line: QuoteLine;
  comparison: NonNullable<Quotes["comparison"]>;
  /** The last row's cell: the way to choose, or nothing once the search is over. */
  choose: ((c: SharedQuote) => React.ReactNode) | null;
}) {
  const { basis, columns, notes } = comparison;
  // As the broker's screen and the PDF have it, whichever quotes were shared (D-2663). A quote shared before it was revised can call for them on its own.
  const options = { payrollTaxes: comparison.payrollTaxes || showsPayrollTaxes(columns.map((c) => c.quote)) };
  const rows: { label: string; cell: (c: SharedQuote) => React.ReactNode }[] = [
    { label: "What it is", cell: (c) => quoteKindLabel(c.quote.kind) },
    { label: "Expires", cell: (c) => (!c.quote.expiresOn ? "Not given" : expired(c) ? <span className="text-destructive">Expired {formatDay(c.quote.expiresOn)}</span> : formatDay(c.quote.expiresOn)) },
    { label: "Proposed start", cell: (c) => (c.quote.proposedStartOn ? formatDay(c.quote.proposedStartOn) : "Not given") },
    ...QUOTE_LINE_AREAS[line].map((area) => ({
      label: AREA_LABELS[area],
      cell: (c: SharedQuote) => {
        const words = areaWords(c.quote, area);
        if (words === null) return <span className="text-muted-foreground">Not quoted</span>;
        return Array.isArray(words) ? <ul className="space-y-1">{words.map((w, i) => <li key={i}>{w}</li>)}</ul> : words;
      },
    })),
    {
      label: "Annual total",
      cell: (c) => {
        const t = basis && annualTotal(c.quote, line, basis, options);
        if (!t || t.total === null) return <span className="text-muted-foreground">Not worked out</span>;
        const counted = areasIn(t);
        const left = QUOTE_LINE_AREAS[line].filter((a) => !counted.has(a));
        return (
          <>
            <span className="font-medium">{dollars(t.total)}</span>
            {counted.has("payroll_taxes") && <span className="block text-xs text-muted-foreground">Includes your employer payroll taxes</span>}
            {left.length > 0 && <span className="block text-xs text-muted-foreground">Leaves out: {left.map((a) => AREA_LABELS[a].toLowerCase()).join(", ")}</span>}
          </>
        );
      },
    },
    ...(choose ? [{ label: "Your choice", cell: choose }] : []),
  ];
  return (
    <div className="space-y-3">
      <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Your quotes side by side">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr>
              <td />
              {columns.map((c) => <th key={c.quoteRequestId} scope="col" className="min-w-40 py-2 pr-4 text-left font-medium">{c.peoName}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.label} className="border-t border-border/60 align-top">
                <th scope="row" className="py-2 pr-4 text-left font-normal text-muted-foreground">{r.label}</th>
                {columns.map((c) => <td key={c.quoteRequestId} className="py-2 pr-4">{r.cell(c)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {notes.length > 0 && (
        <div className="space-y-1 text-sm">
          <h3 className="font-medium">From your advisor</h3>
          <ul className="space-y-1">
            {notes.map((n, i) => {
              const about = [columns.find((c) => c.quoteRequestId === n.quoteRequestId)?.peoName, n.area && AREA_LABELS[n.area].toLowerCase()].filter(Boolean).join(", ");
              return <li key={i}>{about && <span className="text-muted-foreground">{about}: </span>}{n.body}</li>;
            })}
          </ul>
        </div>
      )}
      <p className="text-sm">{QUOTE_PAY_DISCLOSURE}</p>
      <p className="text-xs text-muted-foreground">{CLIENT_COMPARISON_NOTICE[line]}</p>
      {WORDING_IS_DRAFT && <p className="text-xs text-muted-foreground">{DRAFT_WORDING_NOTICE}</p>}
    </div>
  );
}

/**
 * Where the employer's quotes stand, on their packet's page (#85): each PEO they authorized, the quotes their broker shared side by side, and the one they want. Draws
 * nothing when the database has nothing for them, which is always so while the switch is off.
 */
const MyQuotes = ({ sessionId }: { sessionId: string }) => {
  const [mine, setMine] = useState<Quotes | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [asking, setAsking] = useState<SharedQuote | null>(null);
  const [busy, setBusy] = useState(false);
  const failure = useSaveFailure(DID_NOT_GO_THROUGH);

  const load = useCallback(async () => {
    try {
      setMine(await getMyQuotes(sessionId));
      setLoadFailed(false);
    } catch {
      setLoadFailed(true);
    }
  }, [sessionId]);
  useEffect(() => { void load(); }, [load]);

  const say = async (quote: { id: number; peoName: string }, want: boolean) => {
    failure.clear();
    setBusy(true);
    try {
      await chooseQuote(sessionId, quote, want);
      setAsking(null);
      await load();
    } catch (error) {
      failure.failed(error);
    } finally {
      setBusy(false);
    }
  };

  if (loadFailed) {
    return (
      <div role="alert" className="rounded-xl border border-border p-4 text-sm">
        <p>We couldn't load where your quotes stand.</p>
        <button type="button" onClick={() => void load()} className="min-h-11 text-primary underline underline-offset-2">Try again</button>
      </div>
    );
  }
  if (!mine || (mine.peos.length === 0 && !mine.comparison)) return null;
  const { choice, comparison, outcome } = mine;
  const market = MARKET_WORDS[mine.line].one;

  return (
    <section aria-labelledby="my-quotes" className="space-y-4 rounded-xl border border-border bg-card p-4">
      <h2 id="my-quotes" className="text-lg font-medium">Your quotes</h2>
      {outcome === "won" && <p className="text-sm">{mine.wonWith ? `You're going with ${mine.wonWith}.` : "Your search is finished."}</p>}
      {outcome === "closed" && <p className="text-sm">This search is closed. Your packet is still yours to download.</p>}
      {outcome === "open" && (
        <dl className="space-y-1 text-sm">
          {mine.peos.map((p) => (
            <div key={p.name} className="flex flex-wrap justify-between gap-x-4 border-b border-border/60 py-1.5">
              <dt className="font-medium">{p.name}</dt>
              <dd className="text-muted-foreground">{STATE_WORDS[p.state]}</dd>
            </div>
          ))}
        </dl>
      )}
      {!comparison && outcome === "open" && mine.peos.some((p) => p.state === "quoted") && (
        <p className="text-sm text-muted-foreground">Your advisor is checking the quotes and will share them here.</p>
      )}
      {choice && outcome === "open" && (
        <div role="status" className="space-y-1 rounded-md border border-primary/30 bg-primary/5 p-3 text-sm">
          <p>You told your advisor you want {choice.peoName}'s quote. They'll confirm it with you.</p>
          <button type="button" disabled={busy} onClick={() => void say({ id: choice.quoteId, peoName: choice.peoName }, false)}
            className="min-h-11 text-primary underline underline-offset-2">I've changed my mind</button>
        </div>
      )}
      {comparison && comparison.columns.length > 0 && (
        <SharedQuotes line={mine.line} comparison={comparison} choose={outcome !== "open" ? null : (c) => (
          c.quote.id === choice?.quoteId ? <span className="font-medium">The one you want</span>
            : c.status !== "quoted" || expired(c) ? <span className="text-muted-foreground">Ask your advisor</span>
              : <Button type="button" variant="outline" size="sm" className="min-h-11" aria-label={`I want ${c.peoName}'s quote`} onClick={() => { failure.clear(); setAsking(c); }}>I want this one</Button>
        )} />
      )}
      {asking && (
        <div role="group" aria-label={`Choose ${asking.peoName}`} className="space-y-3 rounded-md border border-border p-3 text-sm">
          <p>{quoteChoiceText(asking.peoName)}</p>
          {WORDING_IS_DRAFT && <p className="text-xs text-muted-foreground">{DRAFT_WORDING_NOTICE}</p>}
          <div className="flex flex-wrap gap-2">
            <Button type="button" disabled={busy} onClick={() => void say({ id: asking.quote.id, peoName: asking.peoName }, true)}>Tell my advisor</Button>
            <Button type="button" variant="outline" disabled={busy} onClick={() => setAsking(null)}>Not now</Button>
          </div>
        </div>
      )}
      <SaveFailed message={failure.message} />
      {outcome === "open" && <p className="text-xs text-muted-foreground">You can add or withdraw a {market} at any time from your <a className="underline underline-offset-2" href="/profile">profile</a>.</p>}
    </section>
  );
};

export default MyQuotes;
