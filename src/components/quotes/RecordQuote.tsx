import { useState } from "react";
import { RecordQuoteForm } from "@/components/quotes/RecordQuoteForm";
import { formatDay } from "@/data/quoteRequests";
import { failureWords } from "@/components/workspace/form";
import type { QuoteLine } from "@/data/lines";
import { MAX_QUOTE_FILES_READ, readQuoteDocument, readQuoteDocuments, type QuoteDocumentReading, type QuoteDocumentsReading, type QuoteOffer, type QuoteRecord, type QuoteRequestRow } from "@/lib/advisorApi";

/** What is said when the reading proposed nothing: the form stays as it was and the broker can still record the quote by hand (D-791). */
const NOT_PROPOSED: Record<string, string> = {
  nothing_found: "Nothing could be read from this document, so nothing is suggested. You can still record the quote by hand.",
  unavailable: "Reading documents is not set up, so nothing is suggested. You can still record the quote by hand.",
};

const NOT_PROPOSED_SEVERAL: Record<string, string> = {
  nothing_found: "Nothing could be read from these files, so nothing is suggested. You can still record the quote by hand.",
  unavailable: "Reading documents is not set up, so nothing is suggested. You can still record the quote by hand.",
};

/**
 * Which of this quote request's stored files to read as one quote (ADR 0030): a PEO can send its proposal, rate sheet and workers' comp schedule separately. Every file is
 * ticked when there are no more than may be read together; otherwise the broker ticks up to that many. Each file read is one call of the day's AI budget.
 */
function ChooseFiles({ mailFiles, onRead, onCancel }: {
  mailFiles: readonly { id: number; file_name: string }[];
  onRead: (ids: number[]) => Promise<void>;
  onCancel: () => void;
}) {
  const [ticked, setTicked] = useState<number[]>(mailFiles.length <= MAX_QUOTE_FILES_READ ? mailFiles.map((f) => f.id) : []);
  const [busy, setBusy] = useState(false);
  const full = ticked.length >= MAX_QUOTE_FILES_READ;
  return (
    <fieldset aria-label="Files to read as one quote" className="basis-full w-full max-w-xl space-y-2 border border-border rounded-md p-3 text-sm">
      <legend className="text-xs text-muted-foreground px-1">Files to read as one quote</legend>
      <p className="text-xs text-muted-foreground">Tick the files that make up this quote, up to {MAX_QUOTE_FILES_READ}. Each file read uses one of today's document readings.</p>
      {mailFiles.map((f) => {
        const on = ticked.includes(f.id);
        return (
          <label key={f.id} className="flex items-center gap-2 min-h-11">
            <input type="checkbox" checked={on} disabled={busy || (!on && full)}
              onChange={() => setTicked((t) => (on ? t.filter((x) => x !== f.id) : [...t, f.id]))} />
            <span className="break-words">{f.file_name}</span>
          </label>
        );
      })}
      <div className="flex gap-2">
        <button type="button" disabled={busy || ticked.length === 0}
          onClick={async () => { setBusy(true); try { await onRead(mailFiles.map((f) => f.id).filter((id) => ticked.includes(id))); } finally { setBusy(false); } }}
          className="min-h-11 px-4 rounded-md bg-primary text-primary-foreground font-medium disabled:opacity-50">Read these files</button>
        <button type="button" disabled={busy} onClick={onCancel} className="min-h-11 px-4 rounded-md border border-border">Cancel</button>
      </div>
    </fieldset>
  );
}

/**
 * The current quote's figures as the form takes them, to revise. Its dates and its note stay behind: they are about that quote, and an old expiry or received date carried onto
 * a new one would be a date nobody gave. Saving is a new quote as ever, and the earlier one is kept (D-720).
 */
const toRevise = (q: QuoteRecord): Partial<QuoteOffer> => ({
  kind: q.kind as QuoteOffer["kind"],
  adminFee: q.admin_fee,
  adminFeeBasis: q.admin_fee_basis as QuoteOffer["adminFeeBasis"],
  oneOffFees: q.one_off_fees as unknown as QuoteOffer["oneOffFees"],
  workersComp: q.workers_comp as unknown as QuoteOffer["workersComp"],
  unemployment: q.unemployment as unknown as QuoteOffer["unemployment"],
  medical: q.medical as unknown as QuoteOffer["medical"],
  annualPremium: q.annual_premium,
  experienceMod: q.experience_mod,
  minimumPremium: q.minimum_premium,
  feeIncludes: q.fee_includes as QuoteOffer["feeIncludes"],
  medicalRatesAre: q.medical_rates_are as QuoteOffer["medicalRatesAre"],
});

/** Every figure the PEO filled in says it is theirs, as a figure read from a document says its page. */
const sourcesOfGiven = (given: Partial<QuoteOffer>, peo: string) => Object.fromEntries(Object.keys(given).map((k) => [k, `${peo}'s answer`]));

/**
 * Record the quote (CRM-Q3.3): the button, and the form that records what a PEO quoted. Where the current quote names a document (`documentOf` is that quote's id), "Read the
 * document" (N-2.3, D-790) reads it on a click and opens the form for a revised quote, filled with what was read; nothing is recorded until the form is saved.
 */
export function RecordQuote({ request, line = "peo", mailFiles, documentOf, current, given, onRecorded }: {
  request: QuoteRequestRow;
  /** What the opportunity is a search for: a PEO search unless said. The form asks for what a quote of this line holds (ADR 0029). */
  line?: QuoteLine;
  mailFiles: readonly { id: number; file_name: string }[];
  documentOf?: number;
  /** The current quote, once there is one: "Revise the current quote" opens the form with its figures, so a PEO that changes one figure costs one change. */
  current?: QuoteRecord | null;
  /** The figures the PEO filled in on its bundle link (R-1.2): the form starts from them, each marked Suggested, and nothing is the quote until it is saved. */
  given?: Partial<QuoteOffer> & { receivedOn: string };
  onRecorded: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [useGiven, setUseGiven] = useState(false);
  const [reading, setReading] = useState<QuoteDocumentReading | QuoteDocumentsReading | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [words, setWords] = useState<string | null>(null);
  const [revising, setRevising] = useState(false);
  const close = () => { setOpen(false); setReading(null); setRevising(false); setUseGiven(false); };
  if (open) {
    const several = reading && "files" in reading ? reading : null;
    return (
      <RecordQuoteForm request={request} line={line} mailFiles={mailFiles} initial={revising && current ? toRevise(current) : useGiven ? given : reading?.draft} sources={useGiven && given ? sourcesOfGiven(given, request.peo_name) : reading?.sources} carriedOver={revising}
        conflicts={several?.conflicts} notRead={several?.files.filter((f) => f.status !== "extracted")}
        initialMailFile={several?.files.find((f) => f.status === "extracted")?.attachmentId}
        onRecorded={() => { close(); onRecorded(); }} onCancel={close} />
    );
  }
  if (choosing) {
    return (
      <ChooseFiles mailFiles={mailFiles} onCancel={() => setChoosing(false)}
        onRead={async (ids) => {
          setWords(null);
          let result: QuoteDocumentsReading;
          try {
            result = await readQuoteDocuments(request.id, ids);
          } catch (err) {
            setWords(failureWords(err, "The files could not be read. Try again."));
            setChoosing(false);
            return;
          }
          setChoosing(false);
          if (result.status !== "proposed") {
            setWords(NOT_PROPOSED_SEVERAL[result.status] ?? result.message ?? "The files could not be read.");
            return;
          }
          setReading(result);
          setOpen(true);
        }} />
    );
  }
  const read = async () => {
    setWords(null);
    setBusy(true);
    let result: QuoteDocumentReading;
    try {
      result = await readQuoteDocument(documentOf!);
    } catch (err) {
      setWords(failureWords(err, "The document could not be read. Try again."));
      return;
    } finally {
      setBusy(false);
    }
    if (result.status !== "proposed") {
      setWords(NOT_PROPOSED[result.status] ?? result.message ?? "The document could not be read.");
      return;
    }
    setReading(result);
    setOpen(true);
  };
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="min-h-11 px-4 rounded-md bg-primary text-primary-foreground text-sm font-medium">Record the quote</button>
      {given && line === "peo" && <button type="button" onClick={() => { setWords(null); setUseGiven(true); setOpen(true); }} className="min-h-11 px-4 rounded-md border border-border text-sm font-medium">{`Check the figures sent ${formatDay(given.receivedOn)}`}</button>}
      {current && <button type="button" onClick={() => { setWords(null); setRevising(true); setOpen(true); }} className="min-h-11 px-4 rounded-md border border-border text-sm font-medium">Revise the current quote</button>}
      {/* The reader proposes a PEO's figures and knows no other line's (N-2.3): it is offered on a PEO's quote only, never as a button that fills the wrong form. */}
      {documentOf !== undefined && line === "peo" && <button type="button" disabled={busy} onClick={() => void read()} className="min-h-11 px-4 rounded-md border border-border text-sm font-medium">Read the document</button>}
      {line === "peo" && mailFiles.length > 0 && <button type="button" onClick={() => { setWords(null); setChoosing(true); }} className="min-h-11 px-4 rounded-md border border-border text-sm font-medium">Read files from the emails</button>}
      {words && <p role="status" className="basis-full text-sm text-muted-foreground">{words}</p>}
    </>
  );
}
