import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { EmptyLine, ListPanel } from "@/components/accounts/accountLists";
import { RecordQuoteForm } from "@/components/quotes/RecordQuoteForm";
import { failureWords } from "@/components/workspace/form";
import { PanelFailed } from "@/components/workspace/states";
import { formatDay } from "@/data/accountPage";
import { BROUGHT_FILE_TYPES, MAX_BROUGHT_FILE_BYTES, MAX_BROUGHT_FILES, peoNameFor, quotesFromFiles, type QuoteFromFiles, type ReadFile } from "@/data/broughtQuotes";
import { MARKET_WORDS, type QuoteLine } from "@/data/lines";
import { describeQuoteConflict, notReadWords, type FileOutcome } from "@/data/quoteConflicts";
import { quoteKindLabel } from "@/data/quoteRequests";
import type { QuoteOffer } from "@/lib/advisorApi";
import { offerOf, readQuoteFile, removeBroughtQuote, saveBroughtQuote, type BroughtQuote, type BroughtQuotes as Brought } from "@/lib/broughtQuotesApi";
import { readPeoCatalog } from "@/lib/peoCatalog";

const button = "min-h-11 px-4 rounded-md border border-border text-sm font-medium disabled:opacity-50";
const primary = "min-h-11 px-4 rounded-md bg-primary text-primary-foreground text-sm font-medium disabled:opacity-50";
const input = "w-full max-w-xs bg-muted border border-border rounded-md px-3 py-2 text-sm";

/** A chosen file: on its way, read into figures, or why it gives none. */
type Chosen = { id: number; name: string } & ({ state: "reading" } | { state: "read"; peo: string; proposal: ReadFile["proposal"] } | { state: "left_out"; words: string });

/** The one form open: a quote from files, one typed in, or a saved one being changed. */
type Open = { kind: "files"; peo: string } | { kind: "typing"; peo: string } | { kind: "change"; id: number };

const FILES_AT_ONCE = 3;
const figuresIn = (q: QuoteFromFiles) => Object.keys(q.merged.draft).filter((k) => k !== "adminFeeBasis").length;
const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

/**
 * Quotes the broker already has (docs/adr/0037): files read here and put together by PEO, or figures typed in, each checked in the Record the quote form before it is
 * saved. None was sent for through Nevermore, so the opportunity needs no intake, and the comparison shows them beside any that were.
 */
export function BroughtQuotes({ firmId, opportunityId, line, brought, error, onRetry, canAdd, onSaved }: {
  firmId: string;
  opportunityId: string;
  line: QuoteLine;
  /** Undefined while loading, or when the read failed (`error`). */
  brought: Brought | undefined;
  error: Error | null;
  onRetry: () => void;
  /** Whether this person may change anything here (a support session may not); the database's own answer is asked too. */
  canAdd: boolean;
  onSaved: () => void;
}) {
  const market = MARKET_WORDS[line];
  const [chosen, setChosen] = useState<Chosen[]>([]);
  const [open, setOpen] = useState<Open | null>(null);
  const [naming, setNaming] = useState<string | null>(null);
  const [removing, setRemoving] = useState<number | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const nextId = useRef(1);
  const picker = useRef<HTMLInputElement>(null);
  const saved = brought?.quotes ?? [];
  const canChange = canAdd && brought?.canChange === true;
  // The PEOs on the list, so a legal name on a document is known for the PEO it is. Without them the name on the document is used as it stands.
  const catalog = useQuery({ queryKey: ["peo-catalog"], queryFn: readPeoCatalog, enabled: canChange && line === "peo", retry: false, staleTime: 300_000 });
  const listed = (catalog.data ?? []).map((p) => p.name);

  const savedFrom = (peo: string) => saved.find((q) => q.peoName.toLowerCase() === peo.trim().toLowerCase());
  const settle = (id: number, now: Chosen) => setChosen((all) => all.map((c) => (c.id === id ? now : c)));

  const read = async (picked: File[]) => {
    setProblem(picked.length > MAX_BROUGHT_FILES ? `Choose up to ${MAX_BROUGHT_FILES} files at a time. The first ${MAX_BROUGHT_FILES} were taken.` : null);
    const files = picked.slice(0, MAX_BROUGHT_FILES).map((file) => ({ id: nextId.current++, file }));
    setChosen((all) => [...all, ...files.map(({ id, file }) => ({ id, name: file.name, state: "reading" as const }))]);
    const one = async ({ id, file }: { id: number; file: File }) => {
      const leftOut = (status: FileOutcome["status"]) => settle(id, { id, name: file.name, state: "left_out", words: notReadWords({ fileName: file.name, status }) });
      if (file.size > MAX_BROUGHT_FILE_BYTES) return leftOut("too_large");
      try {
        const reading = await readQuoteFile(firmId, opportunityId, file);
        if (reading.status === "proposed") settle(id, { id, name: file.name, state: "read", peo: peoNameFor(reading.peoNamed, listed), proposal: reading.proposal });
        else if (reading.status === "unavailable") settle(id, { id, name: file.name, state: "left_out", words: `${file.name}: reading documents is not set up. Type the quote in instead.` });
        else if (reading.status === "nothing_found") settle(id, { id, name: file.name, state: "left_out", words: `${file.name}: no figures could be read from it. Type the quote in instead.` });
        else leftOut(reading.status);
      } catch (err) {
        settle(id, { id, name: file.name, state: "left_out", words: `${file.name}: ${failureWords(err, "it could not be read. Try again.")}` });
      }
    };
    const waiting = [...files];
    const worker = async () => { for (let f = waiting.shift(); f; f = waiting.shift()) await one(f); };
    await Promise.all(Array.from({ length: Math.min(FILES_AT_ONCE, files.length) }, worker));
  };

  const save = (peo: string, fileNames: readonly string[]) => (offer: QuoteOffer) => saveBroughtQuote(firmId, opportunityId, peo, offer, fileNames);
  const done = (files: readonly ReadFile[] = []) => {
    const used = new Set(files.map((f) => f.id));
    setChosen((all) => all.filter((c) => !used.has(c.id)));
    setOpen(null);
    setNaming(null);
    onSaved();
  };
  const remove = async (q: BroughtQuote) => {
    try {
      await removeBroughtQuote(firmId, opportunityId, q.id);
      toast.success(`Removed ${q.peoName}'s quote.`);
      setRemoving(null);
      onSaved();
    } catch (err) {
      setProblem(failureWords(err, "The quote wasn't removed. Try again."));
    }
  };

  const readFiles = chosen.filter((c): c is Extract<Chosen, { state: "read" }> => c.state === "read");
  const quotes = quotesFromFiles(readFiles);
  // The form takes its figures when it opens, so it opens only once no file can still add to them.
  const reading = chosen.some((c) => c.state === "reading");
  const replaces = (peo: string) => savedFrom(peo) && <p className="text-xs text-muted-foreground">Saving this replaces the quote from {savedFrom(peo)!.peoName} already here.</p>;

  return (
    <ListPanel id="brought-quotes" heading="Add quotes you already have" count={saved.length || undefined}>
      {brought === undefined && error ? (
        <PanelFailed what="these quotes" error={error} message="We couldn't load the quotes you already have." onRetry={onRetry} />
      ) : (
        <div className="space-y-4 text-sm">
          {saved.length === 0 && chosen.length === 0 && (
            <EmptyLine>{canChange ? `Already have quotes from ${market.many}? Add them here to compare them. No intake is needed.` : "None added."}</EmptyLine>
          )}
          {saved.length > 0 && (
            <ul className="divide-y divide-border/60">
              {saved.map((q) => (
                <li key={q.id} className="py-2 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-medium">{q.peoName}</p>
                      <p className="text-xs text-muted-foreground">
                        {quoteKindLabel(q.quote.kind)}{q.quote.expiresOn ? ` · expires ${formatDay(q.quote.expiresOn)}` : ""}{q.fileNames.length > 0 ? ` · from ${q.fileNames.join(", ")}` : " · typed in"}
                      </p>
                    </div>
                    {canChange && open === null && (removing === q.id ? (
                      <span className="flex items-center gap-2">
                        <button type="button" onClick={() => void remove(q)} className={button}>Remove {q.peoName}'s quote</button>
                        <button type="button" onClick={() => setRemoving(null)} className={button}>Keep it</button>
                      </span>
                    ) : (
                      <span className="flex gap-2">
                        <button type="button" onClick={() => setOpen({ kind: "change", id: q.id })} aria-label={`Change ${q.peoName}'s quote`} className={button}>Change</button>
                        <button type="button" onClick={() => setRemoving(q.id)} aria-label={`Remove ${q.peoName}'s quote…`} className={button}>Remove</button>
                      </span>
                    ))}
                  </div>
                  {canChange && open?.kind === "change" && open.id === q.id && (
                    <RecordQuoteForm request={{ id: q.id, peo_name: q.peoName }} line={line} mailFiles={[]} initial={offerOf(q.quote)} carriedOver onSave={save(q.peoName, q.fileNames)} onRecorded={() => done()} onCancel={() => setOpen(null)} />
                  )}
                </li>
              ))}
            </ul>
          )}

          {canChange && chosen.length > 0 && (
            <section aria-labelledby="brought-files" className="space-y-3 rounded-md border border-border p-3">
              <h3 id="brought-files" className="font-medium">Files</h3>
              <ul className="space-y-2">
                {chosen.map((c) => (
                  <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    {c.state === "left_out" ? <span role="status" className="flex-1 break-words text-muted-foreground">Left out: {c.words}</span> : <span className="flex-1 min-w-40 break-words">{c.name}</span>}
                    {c.state === "reading" && <span role="status" className="text-muted-foreground">Reading…</span>}
                    {c.state === "read" && (
                      <label className="flex items-center gap-2 text-xs text-muted-foreground">
                        From
                        <input aria-label={`Who ${c.name} is from`} list="brought-listed" maxLength={80} value={c.peo} disabled={open !== null}
                          onChange={(e) => settle(c.id, { ...c, peo: e.target.value })} className={`${input} text-foreground`} />
                      </label>
                    )}
                    {c.state !== "reading" && open === null && <button type="button" aria-label={`Take ${c.name} off`} onClick={() => setChosen((all) => all.filter((x) => x.id !== c.id))} className="min-h-11 px-2 text-xs underline">Take off</button>}
                  </li>
                ))}
              </ul>
              {readFiles.some((f) => f.peo.trim() === "") && <p role="status">Say who each file is from to go on.</p>}
              {quotes.map((q) => (
                <section key={q.peo.toLowerCase()} aria-label={`${q.peo}'s quote`} className="space-y-2 border-t border-border/60 pt-3">
                  <p><span className="font-medium">{q.peo}</span>: {plural(figuresIn(q), "figure")} read from {plural(q.files.length, "file")}{q.merged.conflicts.length > 0 ? `; the files disagree on ${q.merged.conflicts.length}` : ""}.</p>
                  {open?.kind === "files" && open.peo === q.peo ? (
                    <>
                      {replaces(q.peo)}
                      <RecordQuoteForm request={{ id: 0, peo_name: q.peo }} line={line} mailFiles={[]} initial={q.merged.draft as Partial<QuoteOffer>} sources={q.merged.sources} conflicts={q.merged.conflicts}
                        onSave={save(q.peo, q.files.map((f) => f.name))} onRecorded={() => done(q.files)} onCancel={() => setOpen(null)} />
                    </>
                  ) : (
                    <>
                      {q.merged.conflicts.length > 0 && <ul className="list-disc pl-4 text-xs">{q.merged.conflicts.map((c, i) => <li key={i}>{describeQuoteConflict(c)}</li>)}</ul>}
                      {reading && <p className="text-xs text-muted-foreground">You can check it once every file is read.</p>}
                      {open === null && !reading && <button type="button" onClick={() => setOpen({ kind: "files", peo: q.peo })} className={primary}>Check and save {q.peo}'s quote</button>}
                    </>
                  )}
                </section>
              ))}
            </section>
          )}

          {canChange && open?.kind === "typing" && (
            <div className="space-y-2">
              {replaces(open.peo)}
              <RecordQuoteForm request={{ id: 0, peo_name: open.peo }} line={line} mailFiles={[]} onSave={save(open.peo, [])} onRecorded={() => done()} onCancel={() => { setOpen(null); setNaming(null); }} />
            </div>
          )}
          {canChange && open === null && naming !== null && (
            <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (naming.trim()) setOpen({ kind: "typing", peo: naming.trim().replace(/\s+/g, " ") }); }}>
              <label className="space-y-1 text-xs text-muted-foreground">
                <span className="block">Which {market.one} is it from?</span>
                <input list="brought-listed" maxLength={80} value={naming} onChange={(e) => setNaming(e.target.value)} className={`${input} text-foreground`} />
              </label>
              <button type="submit" disabled={naming.trim() === ""} className={primary}>Continue</button>
              <button type="button" onClick={() => setNaming(null)} className={button}>Cancel</button>
            </form>
          )}
          {canChange && open === null && naming === null && (
            <div className="space-y-2">
              <div className="flex flex-wrap gap-2">
                {/* Only a PEO's quote is read from its files (ADR 0029): a carrier's is typed in. */}
                {line === "peo" && (
                  <>
                    <button type="button" onClick={() => picker.current?.click()} className={button}>Add quote files</button>
                    <input ref={picker} type="file" multiple accept={BROUGHT_FILE_TYPES} aria-label="Quote files" className="sr-only" tabIndex={-1}
                      onChange={(e) => { const files = Array.from(e.target.files ?? []); e.target.value = ""; if (files.length > 0) void read(files); }} />
                  </>
                )}
                <button type="button" onClick={() => setNaming("")} className={button}>Type a quote in</button>
              </div>
              {line === "peo" && <p className="text-xs text-muted-foreground">Choose every PEO's files together: they are sorted by PEO. PDF, Word, Excel or CSV, up to 10 MB each. Each file uses one of today's document readings. The files are read, not kept.</p>}
            </div>
          )}
          {problem && <p role="alert" className="text-destructive">{problem}</p>}
          <datalist id="brought-listed">{listed.map((n) => <option key={n} value={n} />)}</datalist>
        </div>
      )}
    </ListPanel>
  );
}
