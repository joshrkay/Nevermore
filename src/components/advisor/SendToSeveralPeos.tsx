import { useContext, useEffect, useId, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import MailboxForWriting from "@/components/mailbox/MailboxForWriting";
import { useFirstSend } from "@/components/mailbox/useFirstSend";
import { failureWords } from "@/components/workspace/form";
import { WorkspaceContext } from "@/components/workspace/workspaceContext";
import { MARKET_WORDS, type QuoteLine } from "@/data/lines";
import { contractedFirst, contractLine, contractWith, notContractedWords, referralToolWords, startTicked, type FirmMarketContract } from "@/data/firmContracts";
import { fillTemplate } from "@/data/messageTemplates";
import { FIT_WORDS, NOT_MET_NOTE, fitOutcome, peoFit, type FitStatus, type PeoRecord } from "@/data/peoCatalog";
import { groupByCompleteness, type CertifiedVersion, type PeoCompletenessEntry } from "@/data/peoCompleteness";
import { localToday } from "@/data/peoProfiles";
import { alreadySentWords, peoGreeting, peoSendSubject, sendBlockers } from "@/data/peoSend";
import type { PipelineStatus } from "@/data/advisor";
import { formatDay } from "@/data/accountPage";
import type { ChamberSubmission } from "@/data/manuscript";
import { bundleSummary, planBundle, type BundleSource } from "@/data/submissionBundle";
import { peoLinkIssuer } from "@/lib/peoLinkIssuer";
import { loadPeoSendContext, sendToPeo, type PeoSendContext } from "@/lib/peoSendApi";
import { fetchFirmApprovedToSend } from "@/lib/firmApi";
import { loadFirmMarketContracts } from "@/lib/marketApi";
import { firmTemplatesOrNone } from "@/lib/templatesApi";
import { loadPeoAuthorizations, type PeoAuthorizationState } from "@/lib/peoAuthorizationsApi";
import { loadRegisteredElsewhere, type RegisteredElsewhere } from "@/lib/peoRegistrationsApi";
import { registeredElsewhereWords } from "@/data/peoRegistrations";
import { STATE_WORDS, askToAddAnyPeo, askToAddPeo } from "@/data/peoAuthorizationWords";
import { requestInformation } from "@/lib/advisorApi";

export interface SendToSeveralPeosProps {
  sessionId: string;
  /** The last certified version, which each PEO's completeness, checks and bundle are worked out from. */
  certified: CertifiedVersion;
  catalog: readonly PeoRecord[];
  /** The certification on record, which each PEO's packet is stamped with. */
  submission: ChamberSubmission;
  fileId: string;
  companyName: string;
  /** This page, to come back to after connecting a mailbox. */
  returnTo: string;
  /** Open as soon as it is drawn (Choose PEOs on an opportunity's page opens it once the submission is read). */
  startOpen?: boolean;
  /** What the button that opens it says (Choose PEOs on an opportunity's page). Default: Send to several PEOs. */
  openLabel?: string;
  /** After the sends, once any went. */
  onSent: () => void;
  /** The PEOs the opportunity was already sent to, by name (any case), with the day each was sent (CRM-Q3.4, D-1891). Marked in the choosing step; a second send continues that quote. */
  alreadySent?: Readonly<Record<string, string>>;
  /** Where the submission stands in the pipeline. Given, the panel says before Send that it must be Ready for market first (D-1910); left out, it says nothing of it and the database still refuses. */
  stage?: PipelineStatus;
  /** What the opportunity is a search for (ADR 0029): a PEO search unless said. `catalog` holds the markets of this line, and the words say PEOs or carriers. */
  line?: QuoteLine;
}

/** A PEO as the choosing step lists it: what it still needs to quote and the eligibility checks it doesn't meet, either of which makes it not ready. */
interface Choice {
  peo: string;
  entry: PeoCompletenessEntry;
  missing: string[];
  notMet: string[];
  ready: boolean;
  /** Where the PEO stands across its eligibility checks, and the first check that says so (CRM-Q2.5). */
  fit: { outcome: FitStatus; reason: string | null };
}

type Step = "choose" | "review" | "done";

/** How each chosen PEO's send went: sent, or not sent with the reason. */
interface Outcome {
  peo: string;
  sent: boolean;
  words: string;
  /** The send itself failed, so it can be tried again (a PEO stopped before the send can't). */
  retry?: boolean;
}

/**
 * Send to several PEOs at once (M-2.2): every listed PEO with a profile, ticked when it is ready (nothing missing to quote and no eligibility check
 * not met) and unticked, with what it is missing, when it isn't. The advisor writes one note; a review shows each chosen PEO's recipients, greeting,
 * files and gaps; then each is sent its own message by 6.6's per-PEO send, to its own people only, with its own link from its own plan.
 */
const SendToSeveralPeos = (p: SendToSeveralPeosProps) => {
  const id = useId();
  const [open, setOpen] = useState(p.startOpen ?? false);
  const [step, setStep] = useState<Step>("choose");
  // Who this goes to, in the line's words: PEOs, or carriers on a workers' comp search.
  const market = MARKET_WORDS[p.line ?? "peo"];
  // Each PEO's composer read (peo_send_context): its people with an email; "failed" when it couldn't be read, which stops that PEO alone.
  const [contexts, setContexts] = useState<Record<string, PeoSendContext | "failed">>({});
  const [subject, setSubject] = useState(peoSendSubject(p.companyName, p.fileId, p.certified.version));
  const [note, setNote] = useState("");
  const [authorizations, setAuthorizations] = useState<PeoAuthorizationState[] | null>(null);
  // Q-2.2 (D-604): the PEOs another firm registered this employer with, and when; never who. It warns and never stops a PEO.
  const [elsewhere, setElsewhere] = useState<RegisteredElsewhere[]>([]);
  const [outcomes, setOutcomes] = useState<Outcome[]>([]);
  // D-1910: whether Nevermore approved the firm to send, read from the firm the page is in; null until read, or when it can't be (which blocks nothing).
  const firmId = useContext(WorkspaceContext)?.firm?.id ?? null;
  const [firmApproved, setFirmApproved] = useState<boolean | null>(null);
  const blockers = sendBlockers(p.stage, firmApproved);
  const [busy, setBusy] = useState(false);
  // The PEO being sent to now, and its place among them: each send takes some seconds (its files are made and stored first), and they go one after another.
  const [sending, setSending] = useState<{ peo: string; at: number; of: number } | null>(null);
  // The PEOs the employer was asked to add from here (CRM-Q2.5), so the ask isn't made twice.
  const [asked, setAsked] = useState<string[]>([]);
  const [askFailed, setAskFailed] = useState<Record<string, string>>({});
  const ask = async (peo: string, message = askToAddPeo(peo)) => {
    try {
      await requestInformation(p.sessionId, message, []);
      setAsked((now) => [...now, peo]);
      setAskFailed(({ [peo]: _gone, ...rest }) => rest);
    } catch (err) {
      setAskFailed((now) => ({ ...now, [peo]: failureWords(err, "The request didn't go through. Check your connection and try again.") }));
    }
  };
  // No "Send from your own mail" here: each PEO has its own reply address to put in CC, so that is done one PEO at a time, on its card (D-1604).
  const { beforeSend, choice } = useFirstSend({ returnTo: p.returnTo });
  const today = localToday();
  const groups = groupByCompleteness(p.certified.intake, p.certified.documents, p.catalog);
  // Q-1.3: what the firm said of its own contracts; none until read, or when they can't be, which changes nothing.
  const [contracts, setContracts] = useState<FirmMarketContract[]>([]);
  // Once the agent ticks for themselves, what is read later about contracts moves no tick.
  const tickedByHand = useRef(false);
  const unordered: Choice[] = [...groups.complete, ...groups.missing]
    .map((entry) => {
      const missing = entry.completeness.toQuote.map((i) => i.label);
      const checks = peoFit(p.certified.intake.data, entry.peo, today);
      const notMet = checks.filter((c) => c.status === "does_not_meet").map((c) => `${FIT_WORDS[c.status]} · ${c.label}`);
      const outcome = fitOutcome(checks);
      return { peo: entry.peo.name, entry, missing, notMet, ready: missing.length + notMet.length === 0, fit: { outcome, reason: checks.find((c) => c.status === outcome)?.sentence ?? null } };
    });
  const choices = contractedFirst(unordered, (c) => c.entry.peo, contracts);
  const contractOf = (c: Choice) => contractWith(contracts, c.entry.peo);
  const [ticked, setTicked] = useState<string[]>(() => choices.filter((c) => c.ready).map((c) => c.peo));
  const sentOn = (peo: string): string | undefined => Object.entries(p.alreadySent ?? {}).find(([name]) => name.toLowerCase() === peo.toLowerCase())?.[1];
  const toggle = (peo: string) => {
    tickedByHand.current = true;
    setTicked((now) => (now.includes(peo) ? now.filter((x) => x !== peo) : [...now, peo]));
  };
  const chosen = choices.filter((c) => ticked.includes(c.peo));
  // Of the unordered list, so that reading the contracts (which only reorders) reads nothing again.
  const peoNames = unordered.map((c) => c.peo).join("\n");
  const offered = useRef<{ id?: number; name: string }[]>([]);
  offered.current = unordered.map((c) => ({ id: c.entry.peo.id, name: c.peo }));

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    // The employer's say for each PEO (M-1.1). Unread, the database still refuses a send without it, and the result says so.
    loadPeoAuthorizations(p.sessionId).then((rows) => {
      if (cancelled) return;
      setAuthorizations(rows);
      // A PEO the employer hasn't authorized can't be ticked (CRM-Q2.5): any tick it started with goes.
      setTicked((now) => now.filter((peo) => rows.find((a) => a.peo.toLowerCase() === peo.toLowerCase())?.state === "authorized"));
    }, () => undefined);
    // Unread, nothing is said and nothing waits on it: the database refuses a send from a firm that isn't approved.
    if (firmId) fetchFirmApprovedToSend(firmId).then((yes) => !cancelled && setFirmApproved(yes), () => undefined);
    // Q-1.3: those the firm has a contract with come first, and it starts with only those ticked. Unread, the list is as it was before there were contracts.
    if (firmId) {
      loadFirmMarketContracts(firmId).then(({ contracts: said }) => {
        if (cancelled) return;
        setContracts(said);
        if (!tickedByHand.current) setTicked((now) => startTicked(now, offered.current, said));
      }, () => undefined);
    }
    // BR-3.5: the one note opens with the firm's own text when it has any, never over words already typed. It goes to several, so it names no one market.
    void firmTemplatesOrNone(firmId ?? null).then((t) => {
      if (cancelled || !t.send) return;
      const text = fillTemplate(t.send, { company: p.companyName, file_id: p.fileId, version: p.certified.version, sent_on: null, market: null });
      setNote((now) => (now === "" ? text : now));
    });
    // Unread, there is simply no warning: no send waits on it.
    loadRegisteredElsewhere(p.sessionId).then((rows) => !cancelled && setElsewhere(rows), () => undefined);
    for (const peo of peoNames.split("\n").filter(Boolean)) {
      loadPeoSendContext(p.sessionId, peo).then(
        (c) => !cancelled && setContexts((now) => ({ ...now, [peo]: c })),
        () => !cancelled && setContexts((now) => ({ ...now, [peo]: "failed" })),
      );
    }
    return () => {
      cancelled = true;
    };
  }, [open, p.sessionId, peoNames, firmId, p.companyName, p.fileId, p.certified.version]);

  // Each PEO's advisor bundle, from the last certified version: what its link carries and the open items its message lists.
  const sourceOf = (c: Choice): BundleSource => ({
    audience: "advisor", peo: c.entry.peo, catalog: p.catalog, intake: p.certified.intake, documents: p.certified.documents,
    submission: p.submission, fileId: p.fileId, version: p.certified.version, changedSince: p.certified.changedSince, today,
  });
  const peopleOf = (c: Choice) => {
    const read = contexts[c.peo];
    return read && read !== "failed" ? read.contacts : [];
  };
  const greetingOf = (c: Choice) => peoGreeting(peopleOf(c).map((x) => x.name));

  // What stops this PEO alone, in the database's own words (assert_peo_authorized, D-625); the rest still go.
  const stopOf = (c: Choice): string | null => {
    const state = authorizations?.find((a) => a.peo.toLowerCase() === c.peo.toLowerCase())?.state;
    if (state === "withdrawn") return `The employer withdrew ${c.peo}. Nothing more can be sent to it.`;
    if (authorizations && state !== "authorized") return `The employer hasn't authorized ${c.peo} to receive their packet. Ask them to add it.`;
    if (contexts[c.peo] === "failed") return `We couldn't load ${c.peo}'s contacts. Close this and open it again to try again.`;
    if (contexts[c.peo] && peopleOf(c).length === 0) return `There is nobody to send it to at ${c.peo}: its profile has no contact with an email, and your firm has none of its own there. Add your contact in Settings, under PEOs.`;
    return null;
  };
  // The employer as the agent says them: the certifier's first name.
  const employer = p.submission.signer_name?.trim().split(/\s+/)[0] || "the employer";
  const stateOf =(c: Choice) => authorizations?.find((a) => a.peo.toLowerCase() === c.peo.toLowerCase())?.state;
  // CRM-Q2.5: the employer's say is read and none of the listed PEOs is authorized, so there is nothing to continue with.
  const noneAuthorized = !!authorizations && choices.every((c) => stateOf(c) !== "authorized");
  const going = chosen.filter((c) => stopOf(c) === null);
  // A chosen PEO whose people aren't read yet has nobody to be sent to: Send waits for them, or that PEO would fail for a reason that isn't true.
  const readingContacts = chosen.some((c) => contexts[c.peo] === undefined);

  // One PEO's send, one at a time as each locks the submission's pipeline row; a refusal stops this PEO alone. `retry`: it failed in the send itself, so it may be tried again.
  const sendOne = async (c: Choice): Promise<Outcome> => {
    const stop = stopOf(c);
    if (stop) return { peo: c.peo, sent: false, words: stop };
    try {
      await sendToPeo({
        sessionId: p.sessionId,
        peo: c.peo,
        to: peopleOf(c).map((x) => x.email),
        subject,
        note: `${greetingOf(c)}\n\n${note}`,
        issueLink: peoLinkIssuer(p.sessionId, sourceOf(c)),
      });
      return { peo: c.peo, sent: true, words: `It is on the ${c.peo} thread.` };
    } catch (err) {
      return { peo: c.peo, sent: false, retry: true, words: failureWords(err, "The send didn't go through. Check your connection and try again.") };
    }
  };

  const send = async () => {
    const done: Outcome[] = [];
    try {
      for (const [i, c] of chosen.entries()) {
        setSending({ peo: c.peo, at: i + 1, of: chosen.length });
        done.push(await sendOne(c));
      }
    } finally {
      setSending(null);
    }
    setOutcomes(done);
    setStep("done");
    if (done.some((o) => o.sent)) p.onSent();
  };

  // Try again (CRM-Q2.6): that PEO alone, through the same mailbox check as the first send.
  const retry = async (peo: string) => {
    const c = chosen.find((x) => x.peo === peo);
    if (!c) return;
    const again = await sendOne(c);
    setOutcomes((now) => now.map((o) => (o.peo === peo ? again : o)));
    if (again.sent) p.onSent();
  };

  // Opening again starts over: the choosing step, and each PEO's contacts and the employer's say read afresh.
  const close = () => {
    setOpen(false);
    setStep("choose");
    setContexts({});
    setAuthorizations(null);
    setElsewhere([]);
    setFirmApproved(null);
    setOutcomes([]);
  };

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="min-h-11 px-4 rounded-md border border-primary text-primary text-sm font-medium">
        {p.openLabel ?? `Send to several ${market.many}`}
      </button>
    );
  }
  return (
    // basis-full: where this sits in a wrapping row (Choose PEOs, beside a panel's heading) it takes the row under the heading, not a column beside it. Anywhere else the class does nothing.
    <section aria-label={`Send to several ${market.many}`} className="basis-full border border-border rounded-md p-3 space-y-3 text-sm">
      {step !== "done" && choices.length > 0 && <MailboxForWriting returnTo={p.returnTo} />}
      {step !== "done" && choices.length > 0 && blockers.length > 0 && (
        // What the database would refuse after the click, said before it (D-1910): each is in the database's own words, and Send waits until none is left.
        <div role="alert" className="rounded-md border border-warning p-2 space-y-1">
          <p className="font-medium">Not ready to send yet</p>
          <ul className="list-disc pl-5">
            {blockers.map((b) => <li key={b}>{b}</li>)}
          </ul>
        </div>
      )}
      {step === "choose" && choices.length === 0 ? (
        // No PEO has a published profile (a PEO starts as an empty draft until Nevermore publishes it, #236, D-1787): say so and who to ask, rather than a note box and a Review with nothing to choose.
        <p role="status" className="text-muted-foreground">{`No ${market.one} can be chosen yet: none has a published profile. Ask Nevermore to publish the ${market.many} you quote with.`}</p>
      ) : step === "choose" ? (
        <>
          <ul className="space-y-2">
            {choices.map((c) => (
              <li key={c.peo} className="space-y-0.5">
                <label className="flex items-center gap-2 min-h-11">
                  <input type="checkbox" checked={ticked.includes(c.peo)} disabled={!!authorizations && stateOf(c) !== "authorized"} onChange={() => toggle(c.peo)} />
                  <span className="font-medium">{c.peo}</span>
                </label>
                {contractLine(contractOf(c)) && <p className="text-xs">{contractLine(contractOf(c))}</p>}
                {referralToolWords(contractOf(c), c.peo) && <p className="text-xs">{referralToolWords(contractOf(c), c.peo)}</p>}
                {sentOn(c.peo) && <p className="text-xs">{alreadySentWords(formatDay(sentOn(c.peo)!))}</p>}
                <p className="text-xs">{`${FIT_WORDS[c.fit.outcome]}${c.fit.reason ? ` · ${c.fit.reason}` : ""}`}</p>
                {stateOf(c) && <p className="text-xs">{STATE_WORDS[stateOf(c)!]}</p>}
                {peopleOf(c).length > 0 && <p className="text-xs">{`Contact: ${peopleOf(c).map((x) => `${x.name}${x.role ? ` (${x.role})` : ""}`).join(", ")}`}</p>}
                {authorizations && stateOf(c) !== "authorized" && (asked.includes(c.peo) ? (
                  <p className="text-xs">{`Asked ${employer} to add ${c.peo}.`}</p>
                ) : (
                  <>
                    <button type="button" onClick={() => void ask(c.peo)} className="text-xs text-primary underline underline-offset-2">
                      {`Ask ${employer} to add ${c.peo}`}
                    </button>
                    {askFailed[c.peo] && <p role="alert" className="text-xs text-destructive">{askFailed[c.peo]}</p>}
                  </>
                ))}
                <p className="text-xs text-muted-foreground">{c.ready ? "Ready" : `Not ready: ${[...c.missing, ...c.notMet].join("; ")}`}</p>
              </li>
            ))}
          </ul>
          <label className="block space-y-1">
            <span className="text-xs text-muted-foreground">Subject</span>
            <input value={subject} maxLength={300} onChange={(e) => setSubject(e.target.value)} className="w-full min-h-11 bg-muted border border-border rounded-md px-3" />
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-muted-foreground">Your note</span>
            <textarea value={note} maxLength={50000} rows={5} onChange={(e) => setNote(e.target.value)} className="w-full bg-muted border border-border rounded-md px-3 py-2" />
          </label>
          {noneAuthorized && (
            <p className="text-sm">
              {`${employer} hasn't authorized ${market.a} yet.`}{" "}
              <button type="button" onClick={() => void ask("", askToAddAnyPeo(choices.map((c) => c.peo), p.line ?? "peo"))} className="text-primary underline underline-offset-2">{`Ask ${employer}`}</button>
            </p>
          )}
          <button type="button" disabled={noneAuthorized} onClick={() => setStep("review")} className="min-h-11 px-4 rounded-md bg-primary text-primary-foreground font-medium disabled:opacity-60">Review</button>
        </>
      ) : step === "done" ? (
        <ul aria-label="What was sent" className="space-y-1">
          {outcomes.map((o) => (
            <li key={o.peo} className={o.sent ? "" : "text-destructive"}>
              {`${o.peo}: ${o.sent ? "Sent" : "Not sent"}. ${o.words}`}
              {o.retry && <button type="button" disabled={busy} onClick={() => { setBusy(true); void beforeSend(() => retry(o.peo)).finally(() => setBusy(false)); }} className="ml-2 underline underline-offset-2 disabled:opacity-60">{`Try again with ${o.peo}`}</button>}
            </li>
          ))}
        </ul>
      ) : (
        <>
          <ul className="space-y-2">
            {chosen.map((c) => {
              const plan = planBundle(sourceOf(c));
              const items = plan.missing.map((m) => m.label);
              const stop = stopOf(c);
              const notContracted = notContractedWords(contractOf(c), c.peo);
              const tool = referralToolWords(contractOf(c), c.peo);
              const registered = registeredElsewhereWords(elsewhere, c.peo, p.line);
              return (
                <li key={c.peo}>
                  <article aria-labelledby={`${id}-${c.entry.peo.id ?? c.peo}`} className="rounded-md bg-muted p-2 space-y-0.5">
                    <h4 id={`${id}-${c.entry.peo.id ?? c.peo}`} className="font-medium">{c.peo}</h4>
                    <p>{`To: ${peopleOf(c).map((x) => `${x.name}${x.role ? `, ${x.role}` : ""} (${x.email})`).join(", ")}`}</p>
                    <p className="text-xs text-muted-foreground">{`Opens with "${greetingOf(c)}", then your note.`}</p>
                    <p className="text-xs">{bundleSummary(plan)}</p>
                    <p className="text-xs">{`Open items: ${items.length > 0 ? items.join("; ") : "none"}`}</p>
                    {c.notMet.length > 0 && <p className="text-xs text-warning">{`${c.notMet.join("; ")}. ${NOT_MET_NOTE}`}</p>}
                    {contractOf(c)?.partnerCode && <p className="text-xs">{`Your firm's code there: ${contractOf(c)?.partnerCode}`}</p>}
                    {tool && <p role="note" className="text-xs text-warning">{tool}</p>}
                    {notContracted && <p role="note" className="text-xs text-warning">{notContracted}</p>}
                    {registered && <p role="note" className="text-xs text-warning">{registered}</p>}
                    {stop && <p className="text-xs text-destructive">{`Won't be sent: ${stop}`}</p>}
                  </article>
                </li>
              );
            })}
          </ul>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={busy || readingContacts || going.length === 0 || blockers.length > 0}
              onClick={() => {
                setBusy(true);
                void beforeSend(send).finally(() => setBusy(false));
              }}
              className="min-h-11 px-4 inline-flex items-center gap-2 rounded-md bg-primary text-primary-foreground font-medium disabled:opacity-60"
            >
              {busy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
              {`Send to ${going.length} ${going.length === 1 ? market.one : market.many}`}
            </button>
            <button type="button" disabled={busy} onClick={() => setStep("choose")} className="min-h-11 px-4 rounded-md border border-border">Back</button>
          </div>
          {(sending || readingContacts) && (
            <p role="status" className="text-xs text-muted-foreground">
              {sending ? `Sending to ${sending.peo}, ${sending.at} of ${sending.of}…` : "Reading who each is sent to…"}
            </p>
          )}
        </>
      )}
      <button type="button" disabled={busy} onClick={close} className="min-h-11 px-4 rounded-md border border-border">Close</button>
      {choice}
    </section>
  );
};

export default SendToSeveralPeos;
