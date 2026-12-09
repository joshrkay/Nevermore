import { useState } from "react";
import { RecordQuoteForm } from "@/components/quotes/RecordQuoteForm";
import { failureWords } from "@/components/workspace/form";
import { describeQuoteConflict, notReadWords } from "@/data/quoteConflicts";
import { MAX_QUOTE_FILES_READ, readQuoteDocuments, type QuoteDocumentsReading, type QuoteRequestRow, type SubmissionDetail } from "@/lib/advisorApi";

type File = { id: number; file_name: string };

/** Each open quote request with the stored (scanned clean) files on its own emails, in the order the submission lists them. Closed ones take no quote (D-725). */
const quoteFilesOf = (detail: Partial<Pick<SubmissionDetail, "quoteRequests" | "quoteRequestMessages" | "quoteRequestMailAttachments">>) =>
  (detail.quoteRequests ?? [])
    .filter((r) => r.status !== "closed")
    .map((request) => ({
      request,
      files: (detail.quoteRequestMailAttachments ?? [])
        .filter((a) => a.status === "stored" && (detail.quoteRequestMessages ?? []).some((m) => m.id === a.message_id && m.quote_request_id === request.id))
        .map((a) => ({ id: a.id, file_name: a.file_name })),
    }))
    .filter((q) => q.files.length > 0);

type Outcome = { kind: "reading" } | { kind: "read"; reading: QuoteDocumentsReading } | { kind: "failed"; words: string } | { kind: "recorded" };

/** How many figures a reading proposed: the fee and its basis are one. */
const figuresIn = (r: QuoteDocumentsReading) => Object.keys(r.draft).filter((k) => k !== "adminFeeBasis").length;

/**
 * Read quote files (ADR 0030): every open PEO's quote, read from the files on its own emails, from the opportunity. A PEO's files are read together as its one quote
 * (read-quote-document merges them, says where they disagree and leaves out a file that is not a quote or names another PEO); one PEO's files are never read with another's.
 * Each PEO's reading opens the same Record the quote form its page uses, so nothing is recorded until the broker has checked it and saved. Each file read spends one call
 * of the day's AI budget, so nothing is read until asked.
 */
export function ReadQuoteFiles({ detail, onRecorded }: {
  /** The submission's read (the opportunity's page has it already, for what each PEO still needs). */
  detail: Partial<Pick<SubmissionDetail, "quoteRequests" | "quoteRequestMessages" | "quoteRequestMailAttachments">>;
  onRecorded: () => void;
}) {
  const quoteFiles = quoteFilesOf(detail);
  const [choosing, setChoosing] = useState(false);
  const [ticked, setTicked] = useState<Record<number, number[]>>({});
  const [outcomes, setOutcomes] = useState<Record<number, Outcome> | null>(null);
  const [recording, setRecording] = useState<number | null>(null);
  if (quoteFiles.length === 0) return null;

  const start = () => {
    setTicked(Object.fromEntries(quoteFiles.map((q) => [q.request.id, q.files.length <= MAX_QUOTE_FILES_READ ? q.files.map((f) => f.id) : []])));
    setOutcomes(null);
    setChoosing(true);
  };
  const toggle = (requestId: number, fileId: number) =>
    setTicked((t) => {
      const now = t[requestId] ?? [];
      return { ...t, [requestId]: now.includes(fileId) ? now.filter((x) => x !== fileId) : [...now, fileId] };
    });
  const read = async () => {
    const asked = quoteFiles.filter((q) => (ticked[q.request.id] ?? []).length > 0);
    setChoosing(false);
    setOutcomes(Object.fromEntries(asked.map((q) => [q.request.id, { kind: "reading" } as Outcome])));
    // One PEO at a time: each reading spends budget, and a refusal for one (the day's use spent) is said for that PEO without hiding what the others came to.
    for (const q of asked) {
      const ids = q.files.map((f) => f.id).filter((id) => ticked[q.request.id].includes(id));
      let outcome: Outcome;
      try {
        outcome = { kind: "read", reading: await readQuoteDocuments(q.request.id, ids) };
      } catch (err) {
        outcome = { kind: "failed", words: failureWords(err, "The files could not be read. Try again.") };
      }
      setOutcomes((o) => ({ ...o, [q.request.id]: outcome }));
    }
  };

  if (choosing) {
    const none = quoteFiles.every((q) => (ticked[q.request.id] ?? []).length === 0);
    return (
      <section aria-labelledby="read-quote-files-heading" className="basis-full w-full space-y-3 border border-border rounded-md p-3 text-sm">
        <h3 id="read-quote-files-heading" className="font-medium">Read quote files</h3>
        <p className="text-xs text-muted-foreground">
          Each PEO's ticked files are read together as its one quote, up to {MAX_QUOTE_FILES_READ} files a PEO. Each file read uses one of today's document readings.
        </p>
        {quoteFiles.map(({ request, files }) => {
          const on = ticked[request.id] ?? [];
          return (
            <fieldset key={request.id} aria-label={`${request.peo_name}'s files`} className="space-y-1">
              <legend className="text-xs font-semibold">{request.peo_name}</legend>
              {files.map((f) => (
                <label key={f.id} className="flex items-center gap-2 min-h-11">
                  <input type="checkbox" checked={on.includes(f.id)} disabled={!on.includes(f.id) && on.length >= MAX_QUOTE_FILES_READ} onChange={() => toggle(request.id, f.id)} />
                  <span className="break-words">{f.file_name}</span>
                </label>
              ))}
            </fieldset>
          );
        })}
        <div className="flex gap-2">
          <button type="button" disabled={none} onClick={() => void read()} className="min-h-11 px-4 rounded-md bg-primary text-primary-foreground font-medium disabled:opacity-50">Read the ticked files</button>
          <button type="button" onClick={() => setChoosing(false)} className="min-h-11 px-4 rounded-md border border-border">Cancel</button>
        </div>
      </section>
    );
  }

  return (
    <>
      <button type="button" onClick={start} className="min-h-11 px-4 rounded-md border border-border text-sm font-medium">Read quote files</button>
      {outcomes && (
        <div className="basis-full w-full space-y-3">
          {quoteFiles.filter((q) => outcomes[q.request.id]).map(({ request, files }) => (
            <PeoReading key={request.id} request={request} files={files} outcome={outcomes[request.id]} recording={recording === request.id}
              onRecord={() => setRecording(request.id)} onCancel={() => setRecording(null)}
              onRecorded={() => { setRecording(null); setOutcomes((o) => ({ ...o, [request.id]: { kind: "recorded" } })); onRecorded(); }} />
          ))}
        </div>
      )}
    </>
  );
}

function PeoReading({ request, files, outcome, recording, onRecord, onCancel, onRecorded }: {
  request: QuoteRequestRow; files: File[]; outcome: Outcome; recording: boolean;
  onRecord: () => void; onCancel: () => void; onRecorded: () => void;
}) {
  const headingId = `read-quote-files-${request.id}`;
  const reading = outcome.kind === "read" ? outcome.reading : null;
  return (
    <section aria-labelledby={headingId} className="border border-border rounded-md p-3 text-sm space-y-2">
      <h4 id={headingId} className="font-medium">{request.peo_name}</h4>
      {outcome.kind === "reading" && <p role="status" className="text-muted-foreground">Reading {request.peo_name}'s files…</p>}
      {outcome.kind === "failed" && <p role="status">{outcome.words}</p>}
      {outcome.kind === "recorded" && <p role="status">Recorded. It is now {request.peo_name}'s current quote.</p>}
      {reading && reading.status !== "proposed" && (
        <p role="status">{reading.status === "unavailable" ? "Reading documents is not set up." : reading.message ?? "Nothing could be read from these files."}</p>
      )}
      {reading && reading.status === "proposed" && (
        recording ? (
          <RecordQuoteForm request={request} mailFiles={files} initial={reading.draft} sources={reading.sources} conflicts={reading.conflicts}
            notRead={reading.files.filter((f) => f.status !== "extracted")} initialMailFile={reading.files.find((f) => f.status === "extracted")?.attachmentId}
            onRecorded={onRecorded} onCancel={onCancel} />
        ) : (
          <>
            <p>
              {figuresIn(reading)} {figuresIn(reading) === 1 ? "figure" : "figures"} read
              {reading.conflicts.length > 0 ? `; the files disagree on ${reading.conflicts.length}` : ""}.
            </p>
            {reading.conflicts.length > 0 && <ul className="list-disc pl-4 text-xs">{reading.conflicts.map((c, i) => <li key={i}>{describeQuoteConflict(c)}</li>)}</ul>}
            {reading.files.some((f) => f.status !== "extracted") && (
              <ul className="list-disc pl-4 text-xs text-muted-foreground">{reading.files.filter((f) => f.status !== "extracted").map((f) => <li key={f.attachmentId}>Left out: {notReadWords(f)}</li>)}</ul>
            )}
            <button type="button" onClick={onRecord} className="min-h-11 px-4 rounded-md bg-primary text-primary-foreground font-medium">Record {request.peo_name}'s quote</button>
          </>
        )
      )}
    </section>
  );
}
