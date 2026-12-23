import { useContext, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { quotePath } from "@/data/quotePage";
import { quoteStatusWords } from "@/data/opportunityPage";
import { WorkspaceContext } from "@/components/workspace/workspaceContext";
import { AlertTriangle, Loader2 } from "lucide-react";
import { actorName, formatDateTime } from "./format";
import AnswerPicker from "./AnswerPicker";
import type { FieldKey } from "@/data/provenance";
import { toast } from "sonner";
import { failureWords, SaveFailed, useOfflineSave, useSaveFailure } from "@/components/workspace/form";
import { answerLabel, PIPELINE_LABELS, type PipelineStatus } from "@/data/advisor";
import { hasNewMail } from "@/data/mailThread";
import { cleanPeoName, findPeo, listedPeos, PEO_NAME_MAX, peoFit, type PeoRecord } from "@/data/peoCatalog";
import type { ChamberData } from "@/data/chamberTypes";
import { localToday, staleProfileWarning } from "@/data/peoProfiles";
import EligibilityChecks from "@/components/peo/EligibilityChecks";
import { DeclineReason } from "@/components/quotes/DeclineReason";
import {
  canRecordSend, describeQuote, describeQuoteRequestEvent, formatDay, isChangeLogEvent, isOpenQuoteRequest, isQuoteNoteKind, isQuoteRequestStatus, olderVersionNote, quotedOnOlderNote,
  DECLINE_REASON_LABELS, DECLINE_REASONS, DECLINE_WORDS_MAX, QUOTE_NOTE_KIND_LABELS, QUOTE_NOTE_KINDS, QUOTE_NOTE_MAX, QUOTE_REQUEST_LABELS, quoteNoteKindLabel, quoteReplyDomain, replyAddress,
  type QuoteNoteKind,
} from "@/data/quoteRequests";
import {
  addQuoteRequestNote, correctQuoteRequestNote, recordQuoteSend, reissueQuoteRequestAddress, setQuoteRequestStatus, updateQuoteRequest,
  type OpenQuoteStatus, type QuoteAnswer, type QuoteRequestAddressRow, type QuoteRequestEventRow, type QuoteRequestMessageRow, type QuoteRequestNoteRow, type QuoteRequestRow,
  type QuoteRequestThreadReadRow,
} from "@/lib/advisorApi";

interface QuoteRequestsPanelProps {
  sessionId: string;
  prospectUserId: string;
  status: PipelineStatus;
  /** The submission's latest certified version; null before the first certification. */
  currentVersion: number | null;
  requests: readonly QuoteRequestRow[];
  events: readonly QuoteRequestEventRow[];
  /** What happened on those quote requests outside the product, the latest day first. */
  notes: readonly QuoteRequestNoteRow[];
  /** Each quote request's live reply address: the part before the @. */
  addresses: readonly QuoteRequestAddressRow[];
  /** The mail on the quote requests and when each thread was last opened, for the "new PEO mail" mark. */
  mail?: readonly QuoteRequestMessageRow[];
  threadReads?: readonly QuoteRequestThreadReadRow[];
  /** The subdomain that receives mail; null keeps reply addresses off. The app's setting unless a test supplies one. */
  replyDomain?: string | null;
  /** The answers the advisor sees, to compare with each listed PEO's sourced facts. */
  data: ChamberData;
  /** The PEOs the database holds, alphabetically, with their profiles in use (usePeoCatalog); only listed ones are offered. */
  catalog: readonly PeoRecord[];
  /** Opens Ask the prospect with an underwriter's question in it, for the advisor to edit and send as their own. */
  /** With `aboutQuestionOf`, the request is about that quote request's open question (N-1.3); with `fields`, it starts with those answers. */
  onAskProspect: (question: string, aboutQuestionOf?: number, fields?: FieldKey[]) => void;
  onChanged: () => void;
}

const inputClass = "w-full bg-muted border border-border rounded-md px-3 py-2 text-sm";

const ANSWERS: { value: QuoteAnswer["status"]; label: string }[] = [
  { value: "quoted", label: "Quoted" },
  { value: "declined", label: "Declined" },
  { value: "closed", label: "Closed (withdrawn, expired, or the employer went elsewhere)" },
];

/** Records what one PEO answered. A quote has dates and a fee; a decline or a closure has only a note. */
export const AnswerForm = ({ request, only, onSaved, onCancel }: {
  request: QuoteRequestRow;
  /** Offers this one answer and no choice (the quote's page records a decline with it; a quote has its own form, 7.8). */
  only?: QuoteAnswer["status"];
  onSaved: (status: QuoteAnswer["status"]) => void;
  onCancel: () => void;
}) => {
  const id = `answer-${request.id}`;
  const [status, setStatusValue] = useState<QuoteAnswer["status"]>(only ?? (request.status === "declined" ? "declined" : "quoted"));
  const [fee, setFee] = useState(request.admin_fee_pepm === null ? "" : String(request.admin_fee_pepm));
  const [receivedOn, setReceivedOn] = useState(request.quote_received_on ?? "");
  const [expiresOn, setExpiresOn] = useState(request.quote_expires_on ?? "");
  const [startOn, setStartOn] = useState(request.proposed_start_on ?? "");
  const [note, setNote] = useState(request.note ?? "");
  const [declineReason, setDeclineReason] = useState(request.decline_reason ?? "");
  const [declineWords, setDeclineWords] = useState(request.decline_words ?? "");
  const [saving, setSaving] = useState(false);
  const [missingReason, setMissingReason] = useState(false);
  const failure = useSaveFailure("The answer wasn't saved. Check your connection and try again. What you typed is still here.");
  const offlineSave = useOfflineSave();
  const answerButton = useRef<HTMLButtonElement>(null);
  const quoted = status === "quoted";
  const declined = status === "declined";

  const save = async () => {
    if (declined && !declineReason) {
      setMissingReason(true);
      return;
    }
    setMissingReason(false);
    setSaving(true);
    failure.clear();
    try {
      await updateQuoteRequest(request.id, {
        status,
        receivedOn: quoted ? receivedOn || null : null,
        expiresOn: quoted ? expiresOn || null : null,
        startOn: quoted ? startOn || null : null,
        adminFeePepm: quoted && fee.trim() !== "" ? Number(fee) : null,
        note: note.trim() || null,
        ...(declined ? { declineReason: declineReason || null, declineWords: declineWords.trim() || null } : {}),
      });
      toast.success(`Recorded ${request.peo_name}'s answer.`);
      onSaved(status);
    } catch (err) {
      failure.failed(err);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-2 pt-2">
      {only === undefined && (
        <>
          <label htmlFor={`${id}-status`} className="block text-xs text-muted-foreground">Answer</label>
          <select id={`${id}-status`} value={status} onChange={(e) => setStatusValue(e.target.value as QuoteAnswer["status"])} className={inputClass}>
            {ANSWERS.map((a) => (
              <option key={a.value} value={a.value}>{a.label}</option>
            ))}
          </select>
        </>
      )}
      {quoted && (
        <>
          <label htmlFor={`${id}-fee`} className="block text-xs text-muted-foreground">Admin fee per employee per month ($)</label>
          <input id={`${id}-fee`} type="number" min={0} step="0.01" value={fee} onChange={(e) => setFee(e.target.value)} className={inputClass} />
          <label htmlFor={`${id}-received`} className="block text-xs text-muted-foreground">Received on</label>
          <input id={`${id}-received`} type="date" value={receivedOn} onChange={(e) => setReceivedOn(e.target.value)} className={inputClass} />
          <label htmlFor={`${id}-expires`} className="block text-xs text-muted-foreground">Expires on</label>
          <input id={`${id}-expires`} type="date" value={expiresOn} onChange={(e) => setExpiresOn(e.target.value)} className={inputClass} />
          <label htmlFor={`${id}-start`} className="block text-xs text-muted-foreground">Proposed start</label>
          <input id={`${id}-start`} type="date" value={startOn} onChange={(e) => setStartOn(e.target.value)} className={inputClass} />
        </>
      )}
      {declined && (
        <>
          <label htmlFor={`${id}-why`} className="block text-xs text-muted-foreground">Why they declined</label>
          <select id={`${id}-why`} value={declineReason} onChange={(e) => setDeclineReason(e.target.value)} className={inputClass}>
            <option value="">Choose a reason</option>
            {DECLINE_REASONS.map((r) => (
              <option key={r} value={r}>{DECLINE_REASON_LABELS[r]}</option>
            ))}
          </select>
          <label htmlFor={`${id}-words`} className="block text-xs text-muted-foreground">What the PEO said</label>
          <textarea id={`${id}-words`} value={declineWords} onChange={(e) => setDeclineWords(e.target.value)} maxLength={DECLINE_WORDS_MAX} rows={2} className={inputClass} />
          {missingReason && <p role="alert" className="text-xs text-destructive">Choose why the PEO declined.</p>}
        </>
      )}
      <label htmlFor={`${id}-note`} className="block text-xs text-muted-foreground">Note</label>
      <textarea id={`${id}-note`} value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} rows={2} className={inputClass} />
      <SaveFailed message={failure.message} returnFocusTo={answerButton} className="text-xs" />
      {offlineSave.reason}
      <div className="flex gap-2">
        <button ref={answerButton} onClick={offlineSave.guard(save)} {...offlineSave.buttonProps} disabled={saving} className="flex-1 flex items-center justify-center gap-2 bg-primary text-primary-foreground text-sm font-medium py-1.5 rounded-md disabled:opacity-50">
          {saving && <Loader2 className="w-4 h-4 animate-spin" />} Save answer
        </button>
        <button onClick={onCancel} className="px-3 py-1.5 rounded-md border border-border text-sm">Cancel</button>
      </div>
    </div>
  );
};

const MARKS: { value: OpenQuoteStatus; label: string; words: string }[] = [
  { value: "acknowledged", label: "Acknowledged", words: "acknowledged" },
  { value: "question_open", label: "Question open", words: "question open" },
  { value: "sent", label: "Back to Sent", words: "back to Sent" },
];

/** What a PEO has said short of a quote or a decline (CRM-Q3.1): one click records Acknowledged, Question open, or back to Sent. */
export const OpenStatusButtons = ({ request, onChanged }: { request: QuoteRequestRow; onChanged: () => void }) => {
  const [saving, setSaving] = useState(false);
  const offlineSave = useOfflineSave();
  // A support session reads the firm's data and changes none of it (ADR 0024).
  const isSupport = useContext(WorkspaceContext)?.isSupport ?? false;
  const failure = useSaveFailure("The status wasn't recorded. Check your connection and try again.");
  const mark = async (status: OpenQuoteStatus) => {
    setSaving(true);
    failure.clear();
    try {
      await setQuoteRequestStatus(request.id, status);
      onChanged();
    } catch (err) {
      failure.failed(err);
    } finally {
      setSaving(false);
    }
  };
  if (isSupport) return null;
  return (
    <>
      {MARKS.filter((m) => m.value !== request.status).map((m) => (
        <button key={m.value} onClick={offlineSave.guard(() => mark(m.value))} {...offlineSave.buttonProps} disabled={saving} aria-label={`Mark ${request.peo_name} ${m.words}`} className="text-xs text-primary underline">{m.label}</button>
      ))}
      {offlineSave.reason}
      <SaveFailed message={failure.message} className="text-xs w-full" />
    </>
  );
};

/**
 * The address to put in CC when emailing a PEO from one's own mail, so the message and the PEO's replies reach
 * this quote request. An advisor can revoke it and issue a new one, after which the old one stops working.
 */
export const ReplyAddress = ({ request, address, onChanged }: { request: QuoteRequestRow; address: string; onChanged: () => void }) => {
  const id = `reply-address-${request.id}`;
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const failure = useSaveFailure("The new address wasn't issued. Check your connection and try again.");
  const offlineSave = useOfflineSave();
  const issueButton = useRef<HTMLButtonElement>(null);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(address);
      toast.success("Address copied");
    } catch {
      toast.error("Couldn't copy the address. Select it and copy it instead.");
    }
  };
  const reissue = async () => {
    setSaving(true);
    failure.clear();
    try {
      await reissueQuoteRequestAddress(request.id);
      toast.success(`Issued a new address for ${request.peo_name}.`);
      setConfirming(false);
      onChanged();
    } catch (err) {
      failure.failed(err);
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="space-y-1 rounded-md border border-border p-2">
      <label htmlFor={id} className="block text-xs text-muted-foreground">Reply address</label>
      <div className="flex gap-2">
        <input id={id} readOnly value={address} onFocus={(e) => e.target.select()} className={`${inputClass} font-mono text-xs min-w-0`} />
        <button onClick={copy} className="px-3 py-1.5 rounded-md bg-primary text-primary-foreground text-xs font-medium shrink-0">Copy</button>
      </div>
      <p className="text-xs text-muted-foreground">
        Put this address in CC when you email {request.peo_name} from your own mail. Your message and their replies then reach this quote request.
      </p>
      {confirming ? (
        <>
          <div role="alert" className="text-xs space-y-1">
            <p>Issue a new address? Mail sent to this one will no longer reach this quote request, so {request.peo_name} has to be given the new one.</p>
            <div className="flex gap-2">
              <button ref={issueButton} onClick={offlineSave.guard(reissue)} {...offlineSave.buttonProps} disabled={saving} className="flex items-center gap-1 px-2 py-1 rounded-md bg-primary text-primary-foreground disabled:opacity-50">
                {saving && <Loader2 className="w-3 h-3 animate-spin" />} Issue a new address
              </button>
              <button onClick={() => setConfirming(false)} className="px-2 py-1 rounded-md border border-border">Keep this one</button>
            </div>
          </div>
          <SaveFailed message={failure.message} returnFocusTo={issueButton} className="text-xs" />
          {offlineSave.reason}
        </>
      ) : (
        <button onClick={() => setConfirming(true)} className="text-xs text-primary underline">Revoke and issue a new address</button>
      )}
    </div>
  );
};

/**
 * Adds a note for something that happened outside the product (a call, a portal entry, an email sent elsewhere,
 * an underwriter's question), or corrects one. A note leaves the quote request as it is: it never records a send.
 */
const NoteForm = ({ request, note, onSaved, onCancel }: { request: QuoteRequestRow; note?: QuoteRequestNoteRow; onSaved: () => void; onCancel: () => void }) => {
  const id = note ? `note-${note.id}` : `new-note-${request.id}`;
  const [kind, setKind] = useState<QuoteNoteKind>(note && isQuoteNoteKind(note.kind) ? note.kind : "call");
  const [notedOn, setNotedOn] = useState(note?.noted_on ?? localToday());
  const [body, setBody] = useState(note?.body ?? "");
  // The answers an underwriter's question is about: optional, and kept only while the note is one.
  const [fields, setFields] = useState<FieldKey[]>(() => [...((note?.fields ?? []) as FieldKey[])]);
  const [saving, setSaving] = useState(false);
  const failure = useSaveFailure("The note wasn't saved. Check your connection and try again. What you typed is still here.");
  const offlineSave = useOfflineSave();
  const noteButton = useRef<HTMLButtonElement>(null);
  const save = async () => {
    setSaving(true);
    failure.clear();
    const input = { kind, notedOn, body, ...(kind === "underwriter_question" && { fields }) };
    try {
      if (note) await correctQuoteRequestNote(note.id, input);
      else await addQuoteRequestNote(request.id, input);
      toast.success(note ? "Corrected the note." : `Added a note on ${request.peo_name}.`);
      onSaved();
    } catch (err) {
      failure.failed(err);
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="space-y-2 pt-2">
      <label htmlFor={`${id}-kind`} className="block text-xs text-muted-foreground">Kind</label>
      <select id={`${id}-kind`} value={kind} onChange={(e) => setKind(e.target.value as QuoteNoteKind)} className={inputClass}>
        {QUOTE_NOTE_KINDS.map((k) => <option key={k} value={k}>{QUOTE_NOTE_KIND_LABELS[k]}</option>)}
      </select>
      <label htmlFor={`${id}-date`} className="block text-xs text-muted-foreground">Date it happened</label>
      <input id={`${id}-date`} type="date" value={notedOn} max={localToday()} onChange={(e) => setNotedOn(e.target.value)} className={inputClass} />
      <label htmlFor={`${id}-body`} className="block text-xs text-muted-foreground">Note</label>
      <textarea id={`${id}-body`} value={body} onChange={(e) => setBody(e.target.value)} maxLength={QUOTE_NOTE_MAX} rows={2} className={inputClass} />
      {kind === "underwriter_question" && (
        <fieldset className="space-y-2">
          <legend className="text-xs text-muted-foreground">About these answers (optional)</legend>
          <AnswerPicker
            id={`${id}-fields`}
            listLabel="Answers the question is about"
            fields={fields}
            onAdd={(f) => setFields((current) => (current.includes(f) ? current : [...current, f]))}
            onRemove={(f) => setFields((current) => current.filter((x) => x !== f))}
            none="None yet. The ones you name start the request to the prospect, and are counted on the intake funnel."
          />
        </fieldset>
      )}
      <p className="text-xs text-muted-foreground">
        {kind === "email_elsewhere"
          ? "A note doesn't record a send. If the packet went out, use Record a send below."
          : kind === "underwriter_question"
            ? "To ask the prospect, use Ask the prospect on the saved note."
            : "A note leaves the quote request's status as it is."}
      </p>
      <SaveFailed message={failure.message} returnFocusTo={noteButton} className="text-xs" />
      {offlineSave.reason}
      <div className="flex gap-2">
        <button ref={noteButton} onClick={offlineSave.guard(save)} {...offlineSave.buttonProps} disabled={saving || body.trim() === "" || !notedOn} className="flex-1 flex items-center justify-center gap-2 bg-primary text-primary-foreground text-sm font-medium py-1.5 rounded-md disabled:opacity-50">
          {saving && <Loader2 className="w-4 h-4 animate-spin" />} {note ? "Save correction" : "Save note"}
        </button>
        <button onClick={onCancel} className="px-3 py-1.5 rounded-md border border-border text-sm">Cancel</button>
      </div>
    </div>
  );
};

/**
 * The PEOs this submission went to, what each answered, and the notes on what happened outside the product.
 * Advisors send the packet outside the product and record it here; the prospect never sees any of it.
 */
const QuoteRequestsPanel = ({ sessionId, prospectUserId, status, requests, events, notes, addresses, mail = [], threadReads = [], replyDomain = quoteReplyDomain(), currentVersion, data, catalog, onAskProspect, onChanged }: QuoteRequestsPanelProps) => {
  const [catalogPeo, setCatalogPeo] = useState("");
  const [otherPeo, setOtherPeo] = useState("");
  // Today in the advisor's own calendar, as a date input holds it.
  const [sentOn, setSentOn] = useState(localToday);
  const [saving, setSaving] = useState(false);
  const failure = useSaveFailure("The send wasn't recorded. Check your connection and try again.");
  const offlineSave = useOfflineSave();
  const sendButton = useRef<HTMLButtonElement>(null);
  // The quote request whose answer is being recorded.
  const [answering, setAnswering] = useState<number | null>(null);
  // The quote request a note is being added to, and the note being corrected.
  const [noting, setNoting] = useState<number | null>(null);
  const [correcting, setCorrecting] = useState<number | null>(null);
  const peo = cleanPeoName(catalogPeo || otherPeo);
  // The PEO chosen to record a send to, when it is one we list: a stale profile is still sent to, with a warning.
  const chosen = catalogPeo ? findPeo(catalog, catalogPeo) : undefined;
  const chosenStale = chosen ? staleProfileWarning(chosen, localToday()) : null;
  // Whether the PEO being recorded is the one the employer says it is in now, names compared ignoring case and spacing.
  const sameName = (a: string, b: string) => a.trim().toLowerCase().replace(/\s+/g, " ") === b.trim().toLowerCase().replace(/\s+/g, " ");
  const isCurrentPeo = data.in_peo !== false && Boolean(peo) && Boolean(data.current_peo) && sameName(peo, data.current_peo ?? "");

  const send = async () => {
    if (!peo) return;
    setSaving(true);
    failure.clear();
    try {
      await recordQuoteSend(sessionId, peo, sentOn);
      toast.success(`Recorded the send to ${peo}.`);
      onChanged();
    } catch (err) {
      failure.failed(err);
    } finally {
      setSaving(false);
    }
  };

  return (
    <section aria-labelledby="quote-requests-heading" className="border border-border rounded-xl p-5 space-y-4">
      <h2 id="quote-requests-heading" className="font-display text-lg font-bold">Quote requests</h2>
      <ul className="space-y-3">
        {requests.map((r) => {
          const quote = r.status === "quoted" ? describeQuote(r) : "";
          const older = olderVersionNote(r, currentVersion);
          const quotedOn = quotedOnOlderNote(r);
          // The same checks the prospect saw on PEO Match, for a PEO the catalog holds.
          const listed = findPeo(catalog, r.peo_name);
          // A stale profile is still read, with when it was last checked (src/data/peoProfiles.ts).
          const stale = listed ? staleProfileWarning(listed, localToday()) : null;
          // Shown only while a receiving subdomain is set: an address that can't receive would bounce.
          const local = replyDomain ? addresses.find((a) => a.quote_request_id === r.id && a.revoked_at === null)?.local_part : undefined;
          return (
            <li key={r.id} data-testid={`quote-request-${r.id}`} className="border-l-2 border-border pl-3 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium">{r.peo_name}</span>
                <span className="flex items-center gap-1.5">
                  {hasNewMail(r.id, mail, threadReads) && (
                    <span className="text-xs px-2 py-0.5 rounded-full bg-secondary text-secondary-foreground font-semibold whitespace-nowrap">New PEO mail</span>
                  )}
                  <span className="text-xs px-2 py-0.5 rounded-full bg-muted">
                    {isQuoteRequestStatus(r.status) ? (r.status === "acknowledged" || r.status === "question_open" ? quoteStatusWords(r.status, QUOTE_REQUEST_LABELS[r.status], r.sent_on, localToday()) : QUOTE_REQUEST_LABELS[r.status]) : r.status}
                  </span>
                </span>
              </div>
              {r.sent_on && (
                <p className="text-xs text-muted-foreground">
                  {`Sent ${formatDay(r.sent_on)}${r.sent_version !== null ? ` · version ${r.sent_version}` : ""}`}
                </p>
              )}
              {older && (
                <p className="text-xs px-2 py-0.5 rounded-full bg-warning/15 text-warning inline-block">{older}</p>
              )}
              {listed && <EligibilityChecks peo={listed.name} checks={peoFit(data, listed, localToday())} />}
              {stale && (
                <p className="text-xs text-warning flex items-start gap-1">
                  <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5" aria-hidden="true" />
                  {stale}
                </p>
              )}
              {quote && <p className="text-sm">{quote}</p>}
              <DeclineReason request={r} />
              {quotedOn && <p className="text-xs text-muted-foreground">{quotedOn}</p>}
              {local && replyDomain && <ReplyAddress request={r} address={replyAddress(local, replyDomain)} onChanged={onChanged} />}
              {r.note && <p className="text-xs text-muted-foreground italic">{r.note}</p>}
              <Link to={quotePath(r.id)} className="inline-block text-xs text-primary underline underline-offset-2 py-1">{`Open ${r.peo_name}'s quote page`}</Link>
              {answering === r.id ? (
                <AnswerForm
                  request={r}
                  onCancel={() => setAnswering(null)}
                  onSaved={() => {
                    setAnswering(null);
                    onChanged();
                  }}
                />
              ) : noting === r.id ? (
                <NoteForm
                  request={r}
                  onCancel={() => setNoting(null)}
                  onSaved={() => {
                    setNoting(null);
                    onChanged();
                  }}
                />
              ) : (
                <div className="flex gap-3">
                  {r.status !== "closed" && (
                    <button onClick={() => setAnswering(r.id)} className="text-xs text-primary underline">Record answer</button>
                  )}
                  {isOpenQuoteRequest(r.status) && <OpenStatusButtons request={r} onChanged={onChanged} />}
                  {r.status === "question_open" && (
                    // Never filled with the PEO's own words: the agent writes what the employer reads (N-1.3, D-751).
                    <button onClick={() => onAskProspect("", r.id)} className="text-xs text-primary underline">Ask the prospect about this question</button>
                  )}
                  <button onClick={() => setNoting(r.id)} className="text-xs text-primary underline">Add a note</button>
                </div>
              )}
              <ul aria-label={`${r.peo_name} notes`} className="space-y-2 pt-1">
                {notes.filter((n) => n.quote_request_id === r.id).map((n) => (
                  <li key={n.id} data-testid={`quote-note-${n.id}`} className="text-xs rounded-md bg-muted px-2 py-1.5 space-y-1">
                    {correcting === n.id ? (
                      <NoteForm
                        request={r}
                        note={n}
                        onCancel={() => setCorrecting(null)}
                        onSaved={() => {
                          setCorrecting(null);
                          onChanged();
                        }}
                      />
                    ) : (
                      <>
                        <p className="text-muted-foreground">
                          <span className="font-medium text-foreground">{quoteNoteKindLabel(n.kind)}</span> · {formatDay(n.noted_on)} · {actorName(n.created_by, n.created_by_email, prospectUserId)}
                          {events.some((e) => e.note_id === n.id) && " · corrected"}
                        </p>
                        <p className="text-sm whitespace-pre-wrap break-words">{n.body}</p>
                        {n.fields?.length > 0 && <p className="text-muted-foreground">About: {n.fields.map(answerLabel).join(", ")}</p>}
                        <div className="flex gap-3">
                          <button onClick={() => setCorrecting(n.id)} className="text-primary underline">Correct</button>
                          {n.kind === "underwriter_question" && (
                            <button onClick={() => onAskProspect(n.body, undefined, n.fields?.length ? (n.fields as FieldKey[]) : undefined)} className="text-primary underline">Ask the prospect</button>
                          )}
                        </div>
                      </>
                    )}
                  </li>
                ))}
              </ul>
              <ol aria-label={`${r.peo_name} history`} className="space-y-1 pt-1">
                {events.filter((e) => e.quote_request_id === r.id && isChangeLogEvent(e)).map((e) => (
                  <li key={e.id} className="text-xs text-muted-foreground">
                    {describeQuoteRequestEvent(e)} · {actorName(e.changed_by, e.changed_by_email, prospectUserId)} · {formatDateTime(e.changed_at)}
                  </li>
                ))}
              </ol>
            </li>
          );
        })}
      </ul>

      {!canRecordSend(status) ? (
        <p className="text-xs text-muted-foreground">Move to Ready for market first.</p>
      ) : (
      <div className="space-y-2">
        <h3 className="text-sm font-medium">Record a send</h3>
        <label htmlFor="quote-peo" className="block text-xs text-muted-foreground">PEO</label>
        <select id="quote-peo" value={catalogPeo} onChange={(e) => setCatalogPeo(e.target.value)} className={inputClass}>
          <option value="">Another PEO (type it below)</option>
          {listedPeos(catalog).map((p) => (
            <option key={p.name} value={p.name}>{p.name}</option>
          ))}
        </select>
        {chosen && <EligibilityChecks peo={chosen.name} checks={peoFit(data, chosen, localToday())} />}
        {chosenStale && (
          <p className="text-xs text-warning flex items-start gap-1">
            <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5" aria-hidden="true" />
            {chosenStale}
          </p>
        )}
        {!catalogPeo && (
          <>
            <label htmlFor="quote-other-peo" className="block text-xs text-muted-foreground">Another PEO</label>
            <input
              id="quote-other-peo"
              value={otherPeo}
              onChange={(e) => setOtherPeo(e.target.value)}
              maxLength={PEO_NAME_MAX}
              className={inputClass}
            />
          </>
        )}
        {/* The employer's own PEO (K-1.3): a warning, never a block, as an eligibility check is. */}
        {isCurrentPeo && (
          <p role="alert" className="text-xs text-warning">
            This employer says it is with {data.current_peo} now. Check before sending its packet to its own PEO.
          </p>
        )}
        <label htmlFor="quote-sent-on" className="block text-xs text-muted-foreground">Sent on</label>
        <input id="quote-sent-on" type="date" value={sentOn} onChange={(e) => setSentOn(e.target.value)} className={inputClass} />
        <SaveFailed message={failure.message} returnFocusTo={sendButton} className="text-xs" />
        {offlineSave.reason}
        <button
          ref={sendButton}
          onClick={offlineSave.guard(send)}
          {...offlineSave.buttonProps}
          disabled={saving || !peo || !sentOn}
          className="w-full flex items-center justify-center gap-2 bg-primary text-primary-foreground text-sm font-medium py-2 rounded-md hover:bg-primary/90 disabled:opacity-50"
        >
          {saving && <Loader2 className="w-4 h-4 animate-spin" />} Record send
        </button>
      </div>
      )}
    </section>
  );
};

export default QuoteRequestsPanel;
