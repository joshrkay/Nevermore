import { Link } from "react-router-dom";
import { EmptyLine, ListPanel, Pill, Rows, type Column } from "@/components/accounts/accountLists";
import { quotePath } from "@/data/quotePage";
import { PanelFailed, PlaceholderLine } from "@/components/workspace/states";
import { formatDay, quoteStatusLabel, today } from "@/data/accountPage";
import { quoteCloseWords } from "@/data/opportunityClose";
import { lineOf, MARKET_WORDS } from "@/data/lines";
import { adminFeeWords, quoteStatusWords } from "@/data/opportunityPage";
import type { OpportunityPage, OpportunityQuote } from "@/lib/opportunityPageApi";
import type { useStillNeeds } from "./useStillNeeds";

// The quotes panel (screen 19, D-424): one row per quote request of the opportunity's intake. Each PEO opens the quote's own page (CRM-Q3.2, D-1796)
// The Emails column and Compare are off (D-402); Send to another PEO sits beside Choose PEOs, drawn by the page (CRM-Q3.4, D-1890). What a PEO still needs loads as the panel's own read, not inside the
// opportunity's page, which stays a summary; a failure of it keeps the rows and says so with its own Try again.

const muted = (words: string) => <span className="text-muted-foreground">{words}</span>;
const notYet = muted("Not yet");
const linkClass = "text-primary underline underline-offset-2 hover:text-primary/90";

export function QuotesPanel({ page, needs, action, closeReasons = {} }: {
  page: OpportunityPage;
  /** The page's one read of the submission (D-1726). */
  needs: ReturnType<typeof useStillNeeds>;
  /** What sits beside the heading: Choose PEOs (D-1727). */
  action?: React.ReactNode;
  /** By quote request id: why a closed quote closed (D-424, CRM-O1.3b). Empty until it is read. */
  closeReasons?: Readonly<Record<number, string | null>>;
}) {
  const { quotes, intake } = page;
  const day = today();
  // Who the quote requests went to, in the line's words (ADR 0029): PEOs, or carriers on a workers' comp search.
  const line = lineOf(page.opportunity.line);
  const market = MARKET_WORDS[line];
  const title = market.one.charAt(0).toUpperCase() + market.one.slice(1);
  const columns: Column<OpportunityQuote>[] = [
    { header: title, cell: (q) => <Link to={quotePath(q.id)} className={linkClass}>{q.peoName}</Link> },
    {
      header: "Status",
      cell: (q) => {
        const why = q.status === "closed" ? quoteCloseWords(closeReasons[q.id] ?? null) : null;
        return <><Pill>{quoteStatusWords(q.status, quoteStatusLabel(q.status), q.sentOn, day)}</Pill>{why && <span className="ml-2 text-xs text-muted-foreground">{why}</span>}</>;
      },
    },
    { header: "Sent", cell: (q) => (q.sentOn ? formatDay(q.sentOn) : notYet), className: "whitespace-nowrap" },
    // A PEO's quote has an admin fee; a carrier's has a premium, which the comparison below shows with the rest of what it quoted.
    // This page's read holds only a fee per employee per month: a PEO that quoted a percent of payroll, or no fee, has quoted, so its row points at the comparison, which says which.
    ...(line === "peo" ? [{ header: "Admin fee", cell: (q: OpportunityQuote) => (q.adminFeePepm !== null ? adminFeeWords(q.adminFeePepm) : q.status === "quoted" ? muted("See the comparison") : notYet) }] : []),
    { header: "Expires", cell: (q) => (q.quoteExpiresOn ? formatDay(q.quoteExpiresOn) : notYet), className: "whitespace-nowrap" },
    {
      header: "Still needs",
      cell: (q) => (needs.status === "loading" ? <PlaceholderLine width="name" /> : needs.status === "failed" ? muted("Not checked") : needs.of(q.peoName)),
    },
  ];
  return (
    <ListPanel id="opportunity-quotes" heading="Quotes" count={quotes.length} seeAll={action}>
      {quotes.length === 0 ? (
        <EmptyLine>{intake ? `No quotes yet. Quotes appear when the opportunity is sent to ${market.a}.` : "No quotes yet."}</EmptyLine>
      ) : (
        <>
          <Rows caption="The opportunity's quote requests" columns={columns} rows={quotes} rowKey={(q) => String(q.id)} />
          {needs.status === "failed" && <PanelFailed what={`what each ${market.one} still needs`} message={`We couldn't check what each ${market.one} still needs.`} onRetry={needs.retry} className="mt-3 text-sm space-y-1" />}
        </>
      )}
    </ListPanel>
  );
}
