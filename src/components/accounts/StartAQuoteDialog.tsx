import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { STAGE_LABELS } from "@/data/accountPage";
import { listAccountTab } from "@/lib/accountPageApi";

/** The most opportunities asked for: an account holds few that are open, and the tab is newest first (as New quote's step 1 asks, ExistingAccount). */
const OPPORTUNITIES_ASKED = 50;
const CLOSED = ["won", "lost"];
const NEW = "new";

/**
 * An account's "Start a quote" (CRM-Q2.1, #242): started from an account, step 1 of New quote is done, so the quote is for the account's open opportunity. With one,
 * it goes straight there; with none, the New opportunity form comes first; with several, the agent picks one (the newest is chosen) or a new opportunity. Nothing is
 * drawn while the account's opportunities are read but a line saying so.
 */
export function StartAQuoteDialog({ firmId, accountId, toSend = false, onOpportunity, onNew, onClose }: {
  firmId: string;
  accountId: string;
  /** Opened from "Send to client" (D-2671): the same choice, in its words. */
  toSend?: boolean;
  /** Open New quote at this opportunity. */
  onOpportunity: (opportunityId: string) => void;
  /** Make a new opportunity first (the New opportunity form, whose save opens New quote). */
  onNew: () => void;
  onClose: () => void;
}) {
  const list = useQuery({ queryKey: ["start-a-quote", firmId, accountId], queryFn: () => listAccountTab(firmId, accountId, "opportunities", { limit: OPPORTUNITIES_ASKED }), retry: false, gcTime: 0 });
  const open = (list.data?.rows ?? []).filter((o) => !CLOSED.includes(o.stage));
  const [chosen, setChosen] = useState<string | null>(null);
  const choice = chosen ?? open[0]?.id ?? NEW;
  const decided = list.data !== undefined && open.length < 2;
  useEffect(() => {
    if (!decided) return;
    if (open.length === 1) onOpportunity(open[0].id);
    else onNew();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the list arrives
  }, [decided]);

  return (
    <Dialog open onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-display text-xl font-bold">{toSend ? "Send to client" : "Start a quote"}</DialogTitle>
          <DialogDescription>{open.length > 1 ? "This account has more than one open opportunity. Which is the quote for?" : "For this account's open opportunity."}</DialogDescription>
        </DialogHeader>
        {list.isError ? (
          <div role="alert" className="space-y-3 text-sm">
            <p>Couldn't load the account's opportunities.</p>
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={() => void list.refetch()}>Try again</Button>
              <Button type="button" variant="outline" onClick={onClose}>Close</Button>
            </div>
          </div>
        ) : open.length < 2 ? (
          <p role="status" className="text-sm text-muted-foreground">Finding the account's open opportunity…</p>
        ) : (
          <>
            <fieldset className="space-y-2">
              <legend className="sr-only">Opportunity</legend>
              {open.map((o) => (
                <label key={o.id} className="flex items-center gap-2 text-sm">
                  <input type="radio" name="start-a-quote" checked={choice === o.id} onChange={() => setChosen(o.id)} />
                  {`${o.name}, ${STAGE_LABELS[o.stage]}`}
                </label>
              ))}
              <label className="flex items-center gap-2 text-sm">
                <input type="radio" name="start-a-quote" checked={choice === NEW} onChange={() => setChosen(NEW)} />
                New opportunity
              </label>
            </fieldset>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
              <Button type="button" onClick={() => (choice === NEW ? onNew() : onOpportunity(choice))}>Continue</Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
