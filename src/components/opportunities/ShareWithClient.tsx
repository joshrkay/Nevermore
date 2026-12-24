import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatDay, today } from "@/data/accountPage";
import { getClientQuotesState, shareQuotesWithClient } from "@/lib/clientQuotesApi";
import type { ComparisonColumn } from "@/lib/quoteComparisonApi";
import { opportunityKey } from "./useOpportunityQueries";

/** The quotes that can be shared: each PEO's current one, while it stands. */
const standing = (columns: readonly ComparisonColumn[]) => columns.filter((c) => c.quoteRequestId !== null && c.quote && c.status === "quoted" && !(c.quote.expiresOn && c.quote.expiresOn < today()));

/**
 * Shares the comparison with the client in their own intake (N-3.3), and says which quote they want (N-3.4). What is shared is the quotes and client notes as they stand
 * now; a newer quote waits until the broker shares again. Draws nothing while the database says it is off, or when it can't say.
 */
export function ShareWithClient({ firmId, opportunityId, columns }: { firmId: string; opportunityId: string; columns: readonly ComparisonColumn[] }) {
  const client = useQueryClient();
  const key = [...opportunityKey(firmId, opportunityId), "client-quotes"];
  const state = useQuery({ queryKey: key, queryFn: () => getClientQuotesState(firmId, opportunityId) });
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  if (!state.data?.on) return null;
  const { hasClient, sharedAt, sharedQuoteIds, choice } = state.data;
  const able = standing(columns);
  const shared = columns.filter((c) => c.quote && sharedQuoteIds.includes(c.quote.id)).map((c) => c.peoName);
  const newer = sharedAt !== null && shared.length < sharedQuoteIds.length;

  const share = async (ids: number[]) => {
    setBusy(true);
    setProblem(null);
    try {
      await shareQuotesWithClient(firmId, opportunityId, ids);
      setOpen(false);
      await client.invalidateQueries({ queryKey: key });
    } catch (e) {
      setProblem(e instanceof Error && e.message ? e.message : "That didn't go through. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-4 space-y-2 text-sm">
      {choice && <p role="status" className="font-medium">The client wants {choice.peoName}'s quote (said {formatDay(choice.chosenAt.slice(0, 10))}). Confirm it with them, then mark the opportunity won.</p>}
      {sharedAt && <p className="text-muted-foreground">The client sees {shared.length > 0 ? shared.join(", ") : "earlier quotes"}, shared {formatDay(sharedAt.slice(0, 10))}.{newer && " A PEO has sent a newer quote since. Share again to show it."}</p>}
      {!hasClient ? (
        <p className="text-muted-foreground">You can share the quotes once the client takes up this intake.</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {able.length > 0 && <Button type="button" variant="outline" onClick={() => { setChosen(able.map((c) => c.quote!.id)); setProblem(null); setOpen(true); }}>{sharedAt ? "Share again" : "Share with the client"}</Button>}
          {sharedAt && <Button type="button" variant="ghost" disabled={busy} onClick={() => void share([])}>Stop sharing</Button>}
        </div>
      )}
      {problem && !open && <p role="alert" className="text-destructive">{problem}</p>}
      <Dialog open={open} onOpenChange={(o) => !busy && setOpen(o)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Share with the client</DialogTitle>
            <DialogDescription>They'll see these quotes side by side in their intake, with the notes marked for the client, and get an email. Internal notes are never shown.</DialogDescription>
          </DialogHeader>
          <fieldset className="space-y-2 text-sm">
            <legend className="mb-1 font-medium">Quotes to share</legend>
            {able.map((c) => (
              <label key={c.quote!.id} className="flex min-h-11 items-center gap-3 rounded-md border border-border px-3 py-2">
                <input type="checkbox" className="h-4 w-4" checked={chosen.includes(c.quote!.id)}
                  onChange={(e) => setChosen((now) => (e.target.checked ? [...now, c.quote!.id] : now.filter((id) => id !== c.quote!.id)))} />
                <span className="font-medium">{c.peoName}</span>
              </label>
            ))}
          </fieldset>
          {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
          <DialogFooter>
            <Button type="button" disabled={busy || chosen.length === 0} onClick={() => void share(chosen)}>{busy ? "Sharing…" : "Share"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
