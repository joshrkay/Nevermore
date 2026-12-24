import { useCallback, useRef, useState } from "react";
import { Navigate, useLocation, useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import PlaceToWrite from "@/components/conversations/PlaceToWrite";
import { LeadDetailsPanel } from "@/components/leads/LeadDetails";
import { LeadActionsProvider } from "@/components/leads/leadActions";
import { LeadHeader, LeadHeaderLoading } from "@/components/leads/LeadHeader";
import { ConvertedBanner, ConvertingMakes, LeadActivity, NotFitBanner } from "@/components/leads/LeadPanels";
import { LeadStatusBar } from "@/components/leads/LeadStatusBar";
import { SendToClientDialog } from "@/components/newquote/SendToClientDialog";
import { openNewQuoteAt } from "@/components/newquote/openNewQuote";
import { NotFitDialog } from "@/components/leads/NotFitDialog";
import { useConvertLead } from "@/components/leads/useConvertLead";
import { leadKey, useLeadPageQuery } from "@/components/leads/useLeadQueries";
import { LoadFailed, NotAvailable, PlaceholderLines, PlaceholderPanel, RecordLoading, SlowLoadLine, useSlowLoad } from "@/components/workspace/states";
import { useWorkspace } from "@/components/workspace/useWorkspace";
import { useAuth } from "@/hooks/useAuth";
import { reopenLead, type LeadFields, type LeadPage as Page } from "@/lib/leadPageApi";
import { MergedNote } from "@/components/accounts/MergedAddress";
import { resolveMergedLead } from "@/lib/mergeApi";
import { refusedWords } from "@/lib/refusal";

/**
 * A lead's page (story CRM-L2.1, slice 8.5, screen 15; `/leads/:id` inside the workspace layout). The database decides who may see the lead and who may change it
 * (the level rule on its owner, D-809), and what Converted, Not a fit and the bin allow (CRM-L1.1); this draws what it answers.
 */
const LeadPage = () => {
  const { id = "" } = useParams();
  const { firm, isSupport } = useWorkspace();
  const { user } = useAuth();
  const firmId = firm?.id ?? null;
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const query = useLeadPageQuery(firmId, id);
  // The old address of a lead that was merged into another (CRM-S4.3, D-644): asked once, and only when this address is told "not found". The database
  // answers only for a kept lead the person may see, so an old address never shows that a lead exists to someone who could not have opened it.
  const merged = useQuery({
    queryKey: ["merged-address", firmId, "lead", id],
    queryFn: () => resolveMergedLead(firmId as string, id),
    enabled: firmId !== null && query.data === null,
    retry: false,
    staleTime: 0,
  });
  const retry = useCallback(() => void query.refetch(), [query]);
  const waiting = firmId === null || (query.data === undefined && !query.isError);
  const slow = useSlowLoad(waiting, retry);
  const [markingNotFit, setMarkingNotFit] = useState(false);
  const [reopening, setReopening] = useState(false);
  // Whether the convert under way was asked for by "Send to client and convert", and the opportunity whose intake is being sent (D-2671).
  const sendAfter = useRef(false);
  const [sendingFor, setSendingFor] = useState<string | null>(null);

  // The saved fields go on the page at once (the reload that follows confirms them, and brings the status a save may have moved); every list of the lead is
  // asked again.
  const saved = useCallback((fields: LeadFields) => {
    queryClient.setQueryData<Page | null>([...leadKey(firmId, id), "page"], (old) => (old ? { ...old, lead: { ...old.lead, ...fields } } : old));
    void queryClient.invalidateQueries({ queryKey: leadKey(firmId, id) });
  }, [queryClient, firmId, id]);

  const reopen = async () => {
    if (!firmId) return;
    setReopening(true);
    try {
      saved(await reopenLead(firmId, id));
      toast.success("Lead reopened");
    } catch (err) {
      toast.error(refusedWords(err) ?? "Couldn't reopen the lead. Check your connection and try again.");
    }
    setReopening(false);
  };

  // Convert is one click where nothing needs deciding (useConvertLead); the dialog opens only when an account may be the lead's business or its person can't be a contact.
  // New quote opens at the new opportunity, over this page, from "Convert and start a quote" or the toast's "Start a quote".
  const { convert, converting, dialog: convertDialog } = useConvertLead(firmId ?? undefined, (made, startQuote) => {
    const send = sendAfter.current && !startQuote && made.opportunity !== null;
    toast.success(`Converted into ${made.account.name}`, !startQuote && !send && made.opportunity ? { action: { label: "Start a quote", onClick: () => openNewQuoteAt(navigate, made.opportunity!.id, location) } } : undefined);
    // The lead is Converted now: what the page holds is read again, and every list of it with it.
    void queryClient.invalidateQueries({ queryKey: leadKey(firmId, id) });
    if (startQuote && made.opportunity) openNewQuoteAt(navigate, made.opportunity.id, location);
    if (send) setSendingFor(made.opportunity!.id);
  });

  // Only the answer for this address is drawn: what is held for another lead (or firm) is not shown under it.
  const answered = query.data === null || query.data === undefined || query.data.lead.id === id;
  if (waiting || !answered) return <Frame><LeadLoading slow={slow.slow} onTryAgain={slow.tryAgain} /></Frame>;
  if (query.isError && query.data === undefined) {
    // An address whose id is no id at all (the database refuses it, 22P02) is a lead that isn't there, not a load that could work next time.
    if ((query.error as { code?: string }).code === "22P02") return <Frame><NotAvailable noun="lead" backTo="/leads" backLabel="Back to all leads" /></Frame>;
    return <Frame><LoadFailed error={query.error as Error} what="this lead" onRetry={retry} /></Frame>;
  }
  const page = query.data;
  // The same answer for a lead that is gone, another firm's, or one the person's level does not reach.
  if (!page) {
    if (merged.isLoading) return <Frame><LeadLoading slow={slow.slow} onTryAgain={slow.tryAgain} /></Frame>;
    if (merged.data) return <Navigate to={`/leads/${merged.data.id}`} replace state={{ mergedInto: merged.data.name }} />;
    return <Frame><NotAvailable noun="lead" backTo="/leads" backLabel="Back to all leads" /></Frame>;
  }
  const { lead } = page;
  // Calls, notes and tasks can be acted on only where the database will take them: not during a Nevermore support session (ADR 0024).
  const canAct = firmId !== null && !isSupport;
  const canConvert = canAct && page.canChange && (lead.status === "new" || lead.status === "working") && !page.inBin;
  const body = (
    <>
      <MergedNote />
      <LeadHeader
        lead={lead}
        canEmail={lead.status !== "converted" && !page.inBin}
        onNotFit={canAct && page.canChange ? () => setMarkingNotFit(true) : null}
        onConvert={canConvert ? () => { sendAfter.current = false; void convert(lead); } : null}
        onConvertAndSend={canConvert ? () => { sendAfter.current = true; void convert(lead); } : null}
        converting={converting}
      />
      {lead.status === "converted" && page.converted && <ConvertedBanner on={page.stages.converted} made={page.converted} onStartQuote={firmId !== null && !isSupport ? (opportunityId) => openNewQuoteAt(navigate, opportunityId, location) : undefined} onSendToClient={canAct ? setSendingFor : undefined} />}
      {lead.status === "not_fit" && (
        <NotFitBanner since={page.stages.notFit} reason={lead.notFitReason} onReopen={canAct && page.canReopen ? () => void reopen() : null} reopening={reopening} />
      )}
      <LeadStatusBar status={lead.status} stages={page.stages} />
      <div className="grid gap-6 lg:grid-cols-[22rem_minmax(0,1fr)] items-start">
        <div className="space-y-6 min-w-0">
          {firmId && <LeadDetailsPanel key={lead.id} firmId={firmId} lead={lead} canChange={canAct && page.canChange} onSaved={saved} />}
          {lead.status !== "converted" && <ConvertingMakes lead={lead} />}
        </div>
        <div className="min-w-0 space-y-6">
          {/* The emails with the lead and the place to write (CRM-E1.2, D-603); not on a converted lead, whose mail is its contact's now, or one in the bin. */}
          {firmId && lead.status !== "converted" && !page.inBin && (
            <PlaceToWrite
              key={`emails-${lead.id}`}
              firmId={firmId}
              recipient={{ leadId: lead.id, name: lead.name, email: lead.email, doNotEmail: false }}
              returnTo={`/leads/${lead.id}`}
              anchorId="emails"
            />
          )}
          {firmId && <LeadActivity key={lead.id} firmId={firmId} leadId={lead.id} />}
        </div>
      </div>
      {convertDialog}
      {sendingFor && firmId && <SendToClientDialog firmId={firmId} opportunityId={sendingFor} onClose={() => setSendingFor(null)} />}
      {markingNotFit && firmId && (
        <NotFitDialog
          firmId={firmId}
          lead={lead}
          onClose={() => setMarkingNotFit(false)}
          onMarked={(fields) => {
            setMarkingNotFit(false);
            toast.success("Marked Not a fit");
            saved(fields);
          }}
        />
      )}
    </>
  );
  return (
    <Frame>
      {canAct ? (
        <LeadActionsProvider firmId={firmId} leadId={lead.id} leadName={lead.name} userId={user?.id ?? null} canAdd={page.canAdd}>{body}</LeadActionsProvider>
      ) : body}
    </Frame>
  );
};

const Frame = ({ children }: { children: React.ReactNode }) => (
  <div className="bg-background">
    <main className="container mx-auto px-6 py-8">{children}</main>
  </div>
);

/** What the page shows while the lead is on its way (CRM-L2.1's Loading state): the header, and the panels each under its own heading with grey lines. */
const LeadLoading = ({ slow, onTryAgain }: { slow: boolean; onTryAgain: () => void }) => (
  <RecordLoading name="lead">
    <LeadHeaderLoading />
    <SlowLoadLine loading slow={slow} onTryAgain={onTryAgain} />
    <div className="grid gap-6 lg:grid-cols-[22rem_minmax(0,1fr)] items-start">
      <div className="space-y-6">
        <PlaceholderPanel heading="Details"><PlaceholderLines count={8} /></PlaceholderPanel>
        <PlaceholderPanel heading="Converting makes"><PlaceholderLines count={3} /></PlaceholderPanel>
      </div>
      <div className="space-y-6">
        <PlaceholderPanel heading="Emails"><PlaceholderLines count={3} /></PlaceholderPanel>
        <PlaceholderPanel heading="Calls, notes and tasks"><PlaceholderLines count={4} /></PlaceholderPanel>
      </div>
    </div>
  </RecordLoading>
);

export default LeadPage;
