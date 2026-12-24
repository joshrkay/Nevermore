import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ListPanel } from "@/components/accounts/accountLists";
import { PanelFailed, PlaceholderLines } from "@/components/workspace/states";
import { opportunityKey } from "./useOpportunityQueries";
import { ClientComparison } from "./ClientComparison";
import { QuoteComparison } from "./QuoteComparison";
import { ShareWithClient } from "./ShareWithClient";
import { addComparisonNote, getQuoteComparison } from "@/lib/quoteComparisonApi";
import { Refusal } from "@/lib/refusal";

// The comparison of one opportunity's quotes with its notes, asked of the database and drawn (N-3.1, N-3.2, slice 7.7). The opportunity's page mounts it under the quotes
// panel (CRM-Q4.2, slice 7.8, D-780).

export function QuoteComparisonPanel({ firmId, opportunityId, noNotesBecause, onChoose, brought = [], employees, client: forClient }: {
  firmId: string;
  opportunityId: string;
  noNotesBecause?: string;
  /** The quotes the broker already had (ADR 0037), read by the page: columns beside the quote requests' own. */
  brought?: readonly ComparisonColumn[];
  employees?: number | null;
  /** Mark the one chosen (D-2472): the page opens Mark won with that quote picked; left out where the opportunity can't be closed. */
  onChoose?: (quoteRequestId: number) => void;
  /** Whose copy a client's PDF would be (BR-4.2); left out for a Nevermore support session, which downloads nothing. */
  client?: { firmName: string; employer: string; submissionId: string | null };
}) {
  const client = useQueryClient();
  const key = [...opportunityKey(firmId, opportunityId), "comparison"];
  const query = useQuery({
    queryKey: key,
    queryFn: () => getQuoteComparison(firmId, opportunityId),
  });
  if (!query.data) {
    return (
      <ListPanel id="quote-comparison" heading="Compare quotes">
        {query.error instanceof Refusal && query.error.kind === "notFound" ? (
          <p role="alert" className="text-sm text-muted-foreground">That opportunity isn't available.</p>
        ) : query.isError ? (
          <PanelFailed what="the comparison" error={query.error} message="We couldn't load the comparison." onRetry={() => void query.refetch()} />
        ) : (
          <PlaceholderLines />
        )}
      </ListPanel>
    );
  }
  // By name, as the database lists its own (D-770).
  const columns = [...query.data.columns, ...brought].sort((a, b) => a.peoName.toLowerCase().localeCompare(b.peoName.toLowerCase()));
  const comparison = brought.length > 0 ? { ...query.data, columns } : query.data;
  return <QuoteComparison comparison={comparison} employees={employees} noNotesBecause={noNotesBecause} onChoose={onChoose}
    clientCopy={forClient && <ClientComparison firmId={firmId} comparison={comparison} {...forClient} />} onAddNote={async (note) => {
  return <QuoteComparison comparison={query.data} noNotesBecause={noNotesBecause} onChoose={onChoose}
    clientCopy={forClient && <><ClientComparison firmId={firmId} comparison={query.data} {...forClient} /><ShareWithClient firmId={firmId} opportunityId={opportunityId} columns={query.data.columns} /></>} onAddNote={async (note) => {
    await addComparisonNote(firmId, opportunityId, note);
    // The list is read again, as the database now has it.
    await client.invalidateQueries({ queryKey: key });
  }} />;
}
