import type { ReactNode } from "react";
import type { AccountDetails } from "@/lib/accountPageApi";
import { useAccountActions } from "./useAccountActions";
import { employeesWords, initialsOf, locationOf, STATUS_LABELS } from "@/data/accountPage";
import { Button } from "@/components/ui/button";
import { Pill } from "./accountLists";
import { PlaceholderLine } from "@/components/workspace/states";
import { TAB_IDS, TAB_LABELS } from "./accountColumns";

/**
 * The top of an account's page (screen 17): its name and status, then one line of industry, location, employees, website and owner, whichever of them it has.
 * Email (CRM-E1.2, slice 6.3) asks which contact and opens the place to write. Log a call, Add a task (CRM-E1.5), New opportunity (CRM-A2.3, D-436) and Start a quote (CRM-Q2.1, #242: New quote at the
 * account's open opportunity, or a new one first) are offered only where there are actions to take: not in a Nevermore

 * support session (ADR 0024) and not on an archived account, so nothing here is a button that does nothing (D-24).
 */
export function AccountHeader({ account, menu, email }: { account: AccountDetails; menu?: ReactNode; email?: ReactNode }) {
  const actions = useAccountActions();
  const facts = [
    account.industry,
    locationOf(account),
    employeesWords(account.employees),
    account.website,
    account.owner ? `Owner ${account.owner.name}` : "No owner",
  ].filter((f): f is string => !!f && f.trim() !== "");
  return (
    <header className="mb-6">
      <div className="flex items-start gap-4">
        <span aria-hidden="true" className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-lg font-semibold text-primary">
          {initialsOf(account.name)}
        </span>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-display text-3xl font-bold break-words">{account.name}</h1>
            <Pill>{STATUS_LABELS[account.status]}</Pill>
          </div>
          <p className="mt-1 text-sm text-muted-foreground break-words">{facts.join(" · ")}</p>
        </div>
        {menu && <div className="ml-auto shrink-0">{menu}</div>}
      </div>
      {(actions?.canAdd || email) && (
        <div data-account-actions className="mt-4 flex flex-wrap gap-2">
          {actions?.canAdd && <Button type="button" onClick={() => actions.log("call")}>Log a call</Button>}
          {actions?.canAdd && <Button type="button" variant="outline" onClick={() => actions.log("task")}>Add a task</Button>}
          {actions?.canAdd && <Button type="button" variant="outline" onClick={actions.newOpportunity}>New opportunity</Button>}
          {actions?.canAdd && <Button type="button" variant="outline" onClick={actions.startQuote}>Start a quote</Button>}
          {actions?.canAdd && <Button type="button" variant="outline" onClick={actions.sendToClient}>Send to client</Button>}
          {email}

        </div>
      )}
    </header>
  );
}

/** The header and tabs as they are drawn while the account is on its way: the page's frame shows at once, with grey where the name and facts will be. */
export function AccountHeaderLoading() {
  return (
    <>
      <header aria-hidden="true" aria-busy="true" className="mb-6 flex items-start gap-4">
        <span className="h-14 w-14 shrink-0 rounded-lg bg-muted-foreground/30 motion-safe:animate-pulse" />
        <div className="space-y-2">
          <PlaceholderLine width="name" className="h-8 w-72" />
          <PlaceholderLine width="name" className="w-96" />
        </div>
      </header>
      <ul aria-hidden="true" className="mb-6 flex gap-4 overflow-x-auto border-b border-border text-sm text-muted-foreground">
        {TAB_IDS.map((t) => <li key={t} className="px-2 py-2.5">{TAB_LABELS[t]}</li>)}
      </ul>
    </>
  );
}
