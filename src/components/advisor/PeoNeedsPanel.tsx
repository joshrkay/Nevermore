import type { QuoteLine } from "@/data/lines";
import { useId, useState } from "react";
import { AlertTriangle, ClipboardList } from "lucide-react";
import EligibilityChecks from "@/components/peo/EligibilityChecks";
import type { PeoCatalogStatus } from "@/hooks/usePeoCatalog";
import { findPeo, peoFit, type PeoRecord } from "@/data/peoCatalog";
import {
  groupByCompleteness,
  informationRequestDraft,
  missingLine,
  type CertifiedVersion,
  type InformationRequestDraft,
  type NeededItem,
  type PeoCompletenessEntry,
} from "@/data/peoCompleteness";
import { localToday, staleProfileWarning } from "@/data/peoProfiles";
import { readinessLine, sendReadiness } from "@/data/sendReadiness";
import { formatDay, isOpenQuoteRequest, updateFrom } from "@/data/quoteRequests";
import { documentFile, type QuoteRequestMessageRow, type QuoteRequestRow } from "@/lib/advisorApi";
import { recordSubmissionFileDownload } from "@/lib/activityReports";
import type { PipelineStatus } from "@/data/advisor";
import type { ChamberSubmission } from "@/data/manuscript";
import BundleDownload from "@/components/BundleDownload";
import { DownloadsOffNotice } from "@/components/workspace/downloadsOff";
import { PanelFailed, PlaceholderLines, RecordLoading } from "@/components/workspace/states";
import RecordSendPrompt from "./RecordSendPrompt";
import FollowUpOrWithdraw from "./FollowUpOrWithdraw";
import SendToPeo from "./SendToPeo";
import SendToSeveralPeos from "./SendToSeveralPeos";
import { peoLinkIssuer } from "@/lib/peoLinkIssuer";
import type { BuiltFrom } from "@/lib/certificationCheck";
import { supplementFor } from "@/data/peoSupplement";
import CensusDownload from "@/components/CensusDownload";
import SupplementDownload from "@/components/SupplementDownload";
import WorkersCompDownload from "@/components/WorkersCompDownload";
import { workersCompApplication } from "@/data/workersCompApplication";

interface PeoNeedsPanelProps {
  /** The last certified version (lastCertifiedVersion); null before the first certification. */
  certified: CertifiedVersion | null;
  catalog: readonly PeoRecord[];
  catalogStatus: PeoCatalogStatus;
  onRetryCatalog: () => void;
  /** The PEO the prospect chose when they certified, as they named it. */
  chosenPeo: string | null;
  quoteRequests: readonly QuoteRequestRow[];
  /** Why Ask the prospect can't take a request now (informationRequestBlockedReason); null when it can. */
  askBlocked: string | null;
  /** Opens Ask the prospect with this draft in it, for the advisor to edit and send. Sends nothing. */
  onDraft: (draft: InformationRequestDraft) => void;
  /** The submission's File ID and company, which each PEO's supplement is named and headed with. */
  fileId: string;
  companyName: string;
  /** The certification the files were built from, checked again at each download's click. */
  builtFrom: BuiltFrom;
  /** The certification on record, which each PEO's packet is stamped with. */
  submission: ChamberSubmission | null;
  sessionId: string;
  /** The pipeline stage, which decides whether a send can be recorded after a bundle is downloaded. */
  stage: PipelineStatus;
  /** After a send is recorded from a bundle's prompt. */
  onSendRecorded: () => void;
  /** The PEO threads' mail: a PEO sent to through the product can be followed up or withdrawn from on its card (M-2.4). */
  mail?: readonly QuoteRequestMessageRow[];
  /** What the intake is for (ADR 0029): a PEO intake unless said. `catalog` holds the markets of this line, and a send's composer is worded by it. */
  line?: QuoteLine;
}

const chip = "inline-flex items-center text-xs px-2 py-0.5 rounded-full whitespace-nowrap";

/** "Insperity", "Insperity and Oasis", "ADP, Insperity and Oasis". */
const namesList = (names: readonly string[]) =>
  names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;

/** One thing a PEO still needs, as the boxes list it: "HRIS system: not provided". */
const itemText = (i: NeededItem) =>
  i.kind === "document" ? `${i.label}: ${i.description} (${i.reason.toLowerCase()})` : `${i.label}: ${i.reason.toLowerCase()}`;
const itemKey = (i: NeededItem) => (i.kind === "answer" ? i.field : i.kind === "question" ? `question-${i.key}` : `${i.category}-${i.description}`);

const MissingBox = ({ title, items, quiet }: { title: string; items: readonly NeededItem[]; quiet?: boolean }) => {
  const id = useId();
  if (items.length === 0) return null;
  return (
    <section aria-labelledby={id} className={quiet ? "rounded-lg border border-dashed border-border p-3" : "rounded-lg bg-muted p-3"}>
      <h5 id={id} className={`text-xs font-medium ${quiet ? "text-muted-foreground" : ""}`}>{title}</h5>
      <ul className={`mt-1 space-y-1 text-sm ${quiet ? "text-muted-foreground" : ""}`}>
        {items.map((i) => <li key={itemKey(i)}>{itemText(i)}</li>)}
      </ul>
    </section>
  );
};

/** Lines of words under a heading, as the boxes beside "Needed to quote" show them: answers that don't agree, paperwork out of date (ADR 0034). */
const WordsBox = ({ title, lines }: { title: string; lines: readonly { key: string; text: string }[] }) => {
  const id = useId();
  if (lines.length === 0) return null;
  return (
    <section aria-labelledby={id} className="rounded-lg bg-muted p-3">
      <h5 id={id} className="text-xs font-medium">{title}</h5>
      <ul className="mt-1 space-y-1 text-sm">{lines.map((l) => <li key={l.key}>{l.text}</li>)}</ul>
    </section>
  );
};

const PeoCard = ({ entry, certified, chosen, sent, askBlocked, onDraft, today, fileId, companyName, builtFrom, bundle }: {
  entry: PeoCompletenessEntry;
  certified: CertifiedVersion;
  chosen: boolean;
  sent: QuoteRequestRow | undefined;
  askBlocked: string | null;
  onDraft: (draft: InformationRequestDraft) => void;
  today: string;
  fileId: string;
  companyName: string;
  builtFrom: BuiltFrom;
  bundle: Pick<PeoNeedsPanelProps, "catalog" | "submission" | "sessionId" | "stage" | "onSendRecorded" | "mail" | "line">;
}) => {
  const id = useId();
  const [open, setOpen] = useState(false);
  // Right after a bundle is saved: did it go to the PEO?
  const [asking, setAsking] = useState(false);
  const { peo, completeness: c } = entry;
  const stale = staleProfileWarning(peo, today);
  // Before sending (ADR 0034): what it needs to quote, answers that disagree and paperwork too old, as of the certification on record.
  const readiness = sendReadiness(certified.intake, certified.documents, peo.profile, peo.id, today, bundle.submission ? (bundle.submission.certified_at ?? bundle.submission.signed_at) : null);
  const anything = c.toQuote.length + c.beforeSigning.length + readiness.disagree.length + readiness.stale.length > 0;
  const census = certified.intake.data.census;
  const supplement = supplementFor(peo, { certified: certified.intake.extraAnswers, fileId, version: certified.version, companyName });
  // The same for every PEO: no profile asks anything else of it.
  const application = workersCompApplication({ intake: certified.intake, fileId, version: certified.version, changedSince: certified.changedSince });
  // The newest message the product sent on this PEO's thread: who a follow-up or a withdrawal goes to, and the subject it answers.
  const lastSent = sent
    ? (bundle.mail ?? []).filter((m) => m.quote_request_id === sent.id && m.direction === "sent").sort((a, b) => b.recorded_at.localeCompare(a.recorded_at))[0]
    : undefined;
  return (
    <article aria-labelledby={`${id}-name`} className="bg-card border border-border rounded-xl p-4 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h4 id={`${id}-name`} className="font-medium">{peo.name}</h4>
        {chosen && <span className={`${chip} bg-highlight text-highlight-foreground`}>Prospect's choice</span>}
        {sent?.sent_on && (
          <span className={`${chip} bg-muted`}>{`Sent ${formatDay(sent.sent_on)}${sent.sent_version !== null ? ` · version ${sent.sent_version}` : ""}`}</span>
        )}
      </div>
      <p className="text-sm text-muted-foreground">{missingLine(c)}</p>
      <p className={`text-sm font-medium ${readiness.ready ? "text-success" : "text-warning"}`}>{readinessLine(readiness)}</p>
      {stale && (
        <p className="text-xs text-warning flex items-start gap-1.5">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
          {stale}
        </p>
      )}
      {anything && (
        <>
          <button
            type="button"
            onClick={() => setOpen(!open)}
            aria-expanded={open}
            aria-controls={`${id}-missing`}
            className="min-h-11 text-sm text-primary underline hover:text-primary/90"
          >
            {open ? "Hide what's missing" : "Show what's missing"}
          </button>
          {open && (
            <div id={`${id}-missing`} className="grid gap-2 sm:grid-cols-2">
              <MissingBox title="Needed to quote" items={c.toQuote} />
              <MissingBox title="Needed only before signing" items={c.beforeSigning} quiet />
              <WordsBox title="Answers that don't agree" lines={readiness.disagree.map((d) => ({ key: d.key, text: `${d.label}: ${d.detail}` }))} />
              <WordsBox title="Out of date" lines={readiness.stale.map((d) => ({ key: d.key, text: `${d.label}: ${d.detail}` }))} />
            </div>
          )}
        </>
      )}
      <EligibilityChecks peo={peo.name} checks={peoFit(certified.intake.data, peo, today)} />
      {/* Its files, built from the last certified version: the census in its layout, the workers' comp application
          data, and its own questions, which go to it alone. */}
      <div className="space-y-3 border-t border-border pt-3">
        {application.changedNotice && <p className="text-xs text-muted-foreground">{application.changedNotice}</p>}
        {census.length > 0 && <CensusDownload census={census} fileId={fileId} version={certified.version} peo={peo.name} catalog={[peo]} builtFrom={builtFrom} onDownloaded={() => recordSubmissionFileDownload(bundle.sessionId)} />}
        {supplement && <SupplementDownload supplement={supplement} builtFrom={builtFrom} onDownloaded={() => recordSubmissionFileDownload(bundle.sessionId)} />}
        <WorkersCompDownload application={application} builtFrom={builtFrom} onDownloaded={() => recordSubmissionFileDownload(bundle.sessionId)} />
        <DownloadsOffNotice />
      </div>
      {!c.complete && askBlocked !== null && (
        <p className="text-sm text-muted-foreground">{`The prospect can't be asked for it now: ${askBlocked.charAt(0).toLowerCase()}${askBlocked.slice(1)}`}</p>
      )}
      {/* The main action: complete, its bundle; something missing, a draft request, with the bundle anyway beside it. */}
      <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-start gap-3">
        {!c.complete && askBlocked === null && (
          <button
            type="button"
            onClick={() => onDraft(informationRequestDraft(c, peo.id))}
            className="min-h-11 w-full sm:w-auto px-4 inline-flex items-center justify-center gap-2 text-sm font-medium rounded-md bg-primary text-primary-foreground hover:bg-primary/90"
          >
            Draft information request
          </button>
        )}
        {bundle.submission && (
          <div className="flex-1 min-w-0">
            <BundleDownload
              source={{
                audience: "advisor", peo, catalog: bundle.catalog, intake: certified.intake, documents: certified.documents,
                submission: bundle.submission, fileId, version: certified.version, changedSince: certified.changedSince, today,
              }}
              builtFrom={builtFrom}
              label={c.complete ? "Download bundle" : "Download bundle anyway"}
              primary={c.complete}
              fetchDocument={documentFile}
              onSaved={() => {
                recordSubmissionFileDownload(bundle.sessionId);
                setAsking(true);
              }}
            />
          </div>
        )}
      </div>
      {/* M-2.1: the bundle sent from the advisor's own mailbox, by link, on this PEO's quote request. The link is issued from the same plan as the
          download, for the quote request the send made, and carries the certified answers as JSON. */}
      {bundle.submission && (
        <SendToPeo
          sessionId={bundle.sessionId}
          line={bundle.line}
          peo={peo.name}
          companyName={companyName}
          fileId={fileId}
          version={certified.version}
          updateFrom={updateFrom(sent, certified.version)}
          openItems={c.toQuote.map((i) => i.label)}
          returnTo={`/advisor/submissions/${bundle.sessionId}`}
          issueLink={peoLinkIssuer(bundle.sessionId, {
            audience: "advisor", peo, catalog: bundle.catalog, intake: certified.intake, documents: certified.documents,
            submission: bundle.submission, fileId, version: certified.version, changedSince: certified.changedSince, today,
          })}
          onSent={bundle.onSendRecorded}
          onSendYourself={() => setAsking(true)}
        />
      )}
      {/* M-2.4: on the PEO's own thread, once the product has sent it something and while its quote request is open. */}
      {bundle.submission && sent && (isOpenQuoteRequest(sent.status) || sent.status === "quoted") && lastSent && (
        <FollowUpOrWithdraw
          quoteRequestId={sent.id}
          peo={peo.name}
          companyName={companyName}
          fileId={fileId}
          version={sent.sent_version}
          certifiedVersion={certified.version}
          sentOn={sent.sent_on}
          lastSent={{ to: lastSent.to_addresses ?? [], subject: lastSent.subject }}
          returnTo={`/advisor/submissions/${bundle.sessionId}`}
          issueLink={peoLinkIssuer(bundle.sessionId, {
            audience: "advisor", peo, catalog: bundle.catalog, intake: certified.intake, documents: certified.documents,
            submission: bundle.submission, fileId, version: certified.version, changedSince: certified.changedSince, today,
          })}
          onDone={bundle.onSendRecorded}
        />
      )}
      {asking && (
        <RecordSendPrompt
          sessionId={bundle.sessionId}
          peo={peo.name}
          stage={bundle.stage}
          builtFrom={builtFrom}
          existing={sent}
          onClose={() => setAsking(false)}
          onRecorded={() => { setAsking(false); bundle.onSendRecorded(); }}
        />
      )}
    </article>
  );
};

/**
 * What each PEO still needs (L-2.2): every PEO an admin lists, grouped by whether the last certified version is
 * complete for it (GLOSSARY.md, Complete for a PEO), alphabetical in each group. Each says what is missing to quote and,
 * apart, what it needs only before signing, with its eligibility checks as warnings beside it, and drafts an
 * information request from what is missing. Nothing here ranks a PEO or sends anything.
 */
const PeoNeedsPanel = ({ certified, catalog, catalogStatus, onRetryCatalog, chosenPeo, quoteRequests, askBlocked, onDraft, fileId, companyName, builtFrom, submission, sessionId, stage, onSendRecorded, mail, line }: PeoNeedsPanelProps) => {
  const today = localToday();
  const bundle = { catalog, submission, sessionId, stage, onSendRecorded, mail, line };
  const body = () => {
    if (!certified) return <p className="text-sm text-muted-foreground">Available once the prospect has certified their intake: each PEO's list is built from what they certified.</p>;
    if (certified.cantTell) {
      return (
        <p className="text-sm text-muted-foreground">
          {`Version ${certified.version ?? "on record"} was certified before we kept each answer's status and the documents it covered, so we can't tell what each PEO still needs from it. Ask the prospect to certify again.`}
        </p>
      );
    }
    if (catalogStatus === "loading") {
      // The shared loading pieces (CRM-S2.3, D-146): one status for a screen reader, grey lines where the PEOs will be.
      return (
        <RecordLoading name="the PEOs' profiles">
          <div aria-hidden="true" aria-busy="true"><PlaceholderLines count={4} /></div>
        </RecordLoading>
      );
    }
    if (catalogStatus === "failed") {
      return <PanelFailed what="the PEOs' profiles" focusKey="peo-needs" message="We couldn't load the PEOs' profiles, so we can't say what each still needs." onRetry={onRetryCatalog} />;
    }
    const groups = groupByCompleteness(certified.intake, certified.documents, catalog);
    const chosen = chosenPeo ? findPeo(catalog, chosenPeo) : undefined;
    const isChosen = (p: PeoRecord) => chosen === p;
    const sentTo = (p: PeoRecord) => quoteRequests.find((r) => findPeo(catalog, r.peo_name) === p);
    const group = (title: string, entries: readonly PeoCompletenessEntry[]) => (
      <div className="space-y-2">
        <h3 className="text-sm font-medium">{`${title} · ${entries.length}`}</h3>
        {entries.length === 0 ? <p className="text-sm text-muted-foreground">None.</p> : (
          <ul aria-label={title} className="space-y-3">
            {entries.map((e) => (
              <li key={e.peo.name}>
                <PeoCard entry={e} certified={certified} chosen={isChosen(e.peo)} sent={sentTo(e.peo)} askBlocked={askBlocked} onDraft={onDraft} today={today} fileId={fileId} companyName={companyName} builtFrom={builtFrom} bundle={bundle} />
              </li>
            ))}
          </ul>
        )}
      </div>
    );
    const noProfile = groups.noProfile.map((p) => (isChosen(p) ? `${p.name} (the prospect's choice)` : p.name));
    return (
      <>
        <p className="text-xs text-muted-foreground">
          {certified.changedSince
            ? `The prospect has changed answers since certifying. What's listed here is as of version ${certified.version ?? "on record"}.`
            : `From version ${certified.version ?? "on record"}, the prospect's last certification.`}{" "}
          Alphabetical in each group. Nothing here is a ranking.
        </p>
        {/* M-2.2: one note, each chosen PEO sent its own message, link and open items by the same send as its card's. */}
        {submission && (
          <SendToSeveralPeos
            sessionId={sessionId}
            certified={certified}
            catalog={catalog}
            submission={submission}
            fileId={fileId}
            companyName={companyName}
            returnTo={`/advisor/submissions/${sessionId}`}
            stage={stage}
            onSent={onSendRecorded}
          />
        )}
        {group("Complete", groups.complete)}
        {group("Something missing", groups.missing)}
        <div className="space-y-1">
          <h3 className="text-sm font-medium">{`No profile yet · ${groups.noProfile.length}`}</h3>
          <p className="text-sm text-muted-foreground">
            {groups.noProfile.length === 0 ? "Every listed PEO has a profile." : `No profile yet for ${namesList(noProfile)}, so there's nothing to check against.`}
          </p>
        </div>
        {chosenPeo && !chosen && (
          <p className="text-sm text-muted-foreground">{`The prospect named ${chosenPeo}, which isn't on the PEO list, so it has no profile.`}</p>
        )}
        {chosen && !chosen.listed && (
          <p className="text-sm text-muted-foreground">{`The prospect chose ${chosen.name}, which has been taken off the PEO list, so it isn't shown here.`}</p>
        )}
      </>
    );
  };
  return (
    <section aria-labelledby="peo-needs-heading" className="border border-border rounded-xl p-5 space-y-4">
      <h2 id="peo-needs-heading" className="font-display text-lg font-bold flex items-center gap-2">
        <ClipboardList className="w-4 h-4 text-muted-foreground" aria-hidden="true" />
        What each PEO still needs
      </h2>
      {body()}
    </section>
  );
};

export default PeoNeedsPanel;
