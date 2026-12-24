import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Pill } from "@/components/accounts/accountLists";
import { contactPath } from "@/components/accounts/accountColumns";
import { PlaceholderLine } from "@/components/workspace/states";
import { formatDay, STAGE_LABELS } from "@/data/accountPage";
import { employeeCountWords, nextStepWords, stageBar } from "@/data/opportunityPage";
import { lineOf } from "@/data/lines";
import type { OpportunityPage } from "@/lib/opportunityPageApi";

/**
 * The top of the opportunity's page (screen 19, D-431): "Opportunity", the name with its stage, one line of target start, employees, main contact and owner,
 * the stage bar and, under it, what would move it on (D-414), and Mark won or lost (CRM-O1.3b, D-431) for those who may. Email the contact and Send to a PEO are off
 * (D-402), so none is drawn: nothing here is a button that does nothing (D-24). The trail is drawn by the page.
 */
export function OpportunityHeader({ page, email, onSendToClient, onMarkWonOrLost }: {
  page: OpportunityPage;
  /** Email the contact, given to those who can act (D-1728). */
  email?: React.ReactNode;
  /** Send the client their intake (D-2671), given only while there is an unsigned intake of the firm's, or none, to send. */
  onSendToClient?: () => void;
  /** Given only to those who may close an open opportunity (D-431): whoever may change it, outside a support session. */
  onMarkWonOrLost?: () => void;
}) {
  const { opportunity: o, mainContact, owner, intake, contacts } = page;
  // Who the intake waits on: the prospect by the name they gave (gone once the intake is submitted), else the contact made from them, else who certified it.
  const waitingOn = intake?.prospectName ?? contacts.find((c) => c.fillsInIntake)?.name ?? intake?.certifiedBy ?? null;
  const guidance = nextStepWords(o.stage, intake?.pipelineStatus ?? null, waitingOn, mainContact?.name ?? null, lineOf(o.line));
  const places = stageBar(o.stage);
  return (
    <header className="mb-6">
      <p className="text-sm text-muted-foreground">Opportunity</p>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="font-display text-3xl font-bold break-words">{o.name}</h1>
        <Pill>{STAGE_LABELS[o.stage]}</Pill>
        <div className="ml-auto flex flex-wrap gap-2">
          {email}
          {onSendToClient && <Button type="button" variant="outline" onClick={onSendToClient}>Send to client</Button>}
          {onMarkWonOrLost && o.stage !== "won" && o.stage !== "lost" && (
            <Button type="button" variant="outline" onClick={onMarkWonOrLost}>Mark won or lost</Button>
          )}
        </div>
      </div>
      <p className="mt-1 text-sm text-muted-foreground break-words">
        {o.targetStart && <>Target start {formatDay(o.targetStart)} · </>}
        {o.employees !== null && <>{employeeCountWords(o.employees)} · </>}
        {mainContact
          ? <>Main contact <Link to={contactPath(mainContact.id)} className="text-primary underline underline-offset-2 hover:text-primary/90">{mainContact.name}</Link></>
          : "No main contact"}
        {" · "}
        {owner ? `Owner ${owner.name}` : "No owner"}
      </p>
      <ol aria-label="Stage" className="mt-4 grid grid-cols-3 gap-1 text-sm sm:grid-cols-6">
        {places.map((p) => (
          <li
            key={p.stage}
            aria-current={p.current ? "step" : undefined}
            className={`rounded-md px-3 py-2 ${p.current ? "bg-primary font-medium text-primary-foreground" : p.done ? "bg-primary/10 text-foreground" : "bg-muted text-muted-foreground"}`}
          >
            {p.label}
            {p.done && <span className="sr-only"> (done)</span>}
          </li>
        ))}
      </ol>
      {guidance && <p className="mt-2 text-sm text-muted-foreground">{guidance}</p>}
    </header>
  );
}

/** The header as it is drawn while the opportunity is on its way: the page's frame shows at once, with grey where the name and facts will be. */
export function OpportunityHeaderLoading() {
  return (
    <header aria-hidden="true" aria-busy="true" className="mb-6 space-y-2">
      <PlaceholderLine width="name" className="h-8 w-72" />
      <PlaceholderLine width="name" className="w-96" />
      <PlaceholderLine width="full" className="h-9" />
    </header>
  );
}
