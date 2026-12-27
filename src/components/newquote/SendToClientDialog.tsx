import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { startBrokerIntake } from "@/lib/brokerIntake";
import { CLIENT_HOME_PATH } from "@/lib/firmHost";
import { getOpportunityPage } from "@/lib/opportunityPageApi";
import { IntakeInvite } from "./IntakeInvite";
import { LinkToCopy } from "./LinkToCopy";

/**
 * Send to client (D-2671), from a lead, an account or an opportunity: the client's intake for this opportunity, emailed or as a link to share, without opening New quote. It is New
 * quote's own invitation (`IntakeInvite`); where the opportunity has no intake yet, one is started when the agent sends, holding what the account does (D-1870). An intake the
 * client started or has signed has nothing to send, and says so.
 */
export function SendToClientDialog({ firmId, opportunityId, onClose, onSent }: {
  firmId: string;
  opportunityId: string;
  onClose: () => void;
  /** An intake was started or an invitation sent: the page beneath asks for its records again. */
  onSent?: () => void;
}) {
  // Read once, as it opens: an intake started here is kept by IntakeInvite, so the page beneath asking again never takes its form away.
  const found = useQuery({ queryKey: ["send-to-client", firmId, opportunityId], queryFn: () => getOpportunityPage(firmId, opportunityId), retry: false, gcTime: 0, staleTime: Infinity, refetchOnWindowFocus: false });
  const page = found.data;
  const body = () => {
    if (found.isError) {
      return (
        <div role="alert" className="space-y-3 text-sm">
          <p>Couldn't load the opportunity.</p>
          <Button type="button" variant="outline" onClick={() => void found.refetch()}>Try again</Button>
        </div>
      );
    }
    if (found.isPending) return <p role="status" className="text-sm text-muted-foreground">Loading the opportunity…</p>;
    if (!page) return <p role="alert" className="text-sm">This opportunity isn't available.</p>;
    const { intake, opportunity, account } = page;
    if (account.archived) return <p role="alert" className="text-sm">This account is archived. Nothing can be added to it.</p>;
    if (opportunity.stage === "won" || opportunity.stage === "lost") return <p className="text-sm">This opportunity is closed, so there is no intake to send.</p>;
    if (intake?.certifiedAt || (intake && !intake.startedByFirm)) {
      return (
        <div className="space-y-3 text-sm">
          <p>{intake.certifiedAt ? "Your client has already signed this intake, so there is nothing to finish." : "Your client started this intake themselves, so they already have it."}</p>
          <LinkToCopy url={`${window.location.origin}${CLIENT_HOME_PATH}`} label="Their client portal">They sign in with the email they use for the intake.</LinkToCopy>
        </div>
      );
    }
    return (
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">
          {`Your client answers what is left, corrects what you entered and signs. You both work in the same intake.${intake ? "" : ` It starts with what you hold on ${account.name}.`}`}
        </p>
        <IntakeInvite
          intakeId={intake?.submissionId ?? null}
          contact={page.contacts.find((c) => c.main) ?? null}
          openForm
          startIntake={async () => (await startBrokerIntake(opportunityId, firmId)).intakeId}
          onSent={onSent}
        />
      </div>
    );
  };
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle className="font-display text-xl font-bold">Send to client</DialogTitle>
          <DialogDescription>{page ? `${page.opportunity.name}, for ${page.account.name}` : "The intake for this opportunity."}</DialogDescription>
        </DialogHeader>
        {body()}
      </DialogContent>
    </Dialog>
  );
}
