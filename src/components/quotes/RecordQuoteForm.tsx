import { Fragment, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { QuoteLinesField } from "@/components/quotes/QuoteLinesField";
import { asLines, blankNumberIn, FEE_BASIS_LABELS, FEE_INCLUDES_LABELS, MEDICAL_RATES_ARE_LABELS, MEDICAL_COLUMNS, medicalLines, ONE_OFF_COLUMNS, oneOffLines, UNEMPLOYMENT_COLUMNS, unemploymentLines, WORKERS_COMP_COLUMNS, workersCompLines, type Lines } from "@/components/quotes/quoteColumns";
import { DID_NOT_GO_THROUGH, failureWords, SaveFailed, useOfflineSave, useSaveFailure } from "@/components/workspace/form";
import { QUOTE_EXPERIENCE_MOD_MAX, QUOTE_LINE_AREAS, QUOTE_PREMIUM_MAX, type QuoteArea, type QuoteLine } from "@/data/lines";
import { QUOTE_ADMIN_FEE_BASES, QUOTE_FEE_INCLUDES, QUOTE_KINDS, QUOTE_KIND_LABELS, QUOTE_MEDICAL_RATES_ARE, QUOTE_NOTE_MAX, type QuoteAdminFeeBasis, type QuoteFeeIncludes, type QuoteKind, type QuoteMedicalRatesAre } from "@/data/quoteRequests";
import { describeQuoteConflict, notReadWords, type QuoteConflict } from "@/data/quoteConflicts";
import { attachQuoteDocument, recordQuote, uploadQuoteDocument, type QuoteFigure, type QuoteFileOutcome, type QuoteOffer, type QuoteRequestRow } from "@/lib/advisorApi";

const inputClass = "w-full bg-muted border border-border rounded-md px-3 py-2 text-sm";
/**
 * The form that records what a PEO or a carrier quoted (CRM-Q3.3, screen 12). Nothing is saved until the agent saves. It asks for what a quote of the
 * opportunity's line holds and nothing else (ADR 0029, QUOTE_LINE_AREAS): the database refuses a quote that holds another line's areas.
 */
export function RecordQuoteForm({ request, line = "peo", mailFiles, initial, sources, carriedOver = false, conflicts = [], notRead = [], initialMailFile, onSave, onRecorded, onCancel }: {
  request: Pick<QuoteRequestRow, "id" | "peo_name">;
  /** What the opportunity is a search for: a PEO search unless said. */
  line?: QuoteLine;
  /** The stored, scanned files on this quote request's own emails: the quote's document can be one without uploading it again (D-730). */
  mailFiles: readonly { id: number; file_name: string }[];
  /** What to start from, in recordQuote's own shape: a draft read from the quote document (N-2.3) fills the form, and nothing is recorded until the agent saves. */
  initial?: Partial<QuoteOffer>;
  /** Where each figure of `initial` was read, as the reader says it ("Page 2"): a figure in `initial` is marked Suggested, with this beside it (D-790). */
  sources?: Partial<Record<QuoteFigure, string>>;
  /** `initial` is the current quote's own figures, to revise (not a reading of a document): each is marked as the current quote's, never as Suggested. */
  carriedOver?: boolean;
  /** Where the files read together disagree (ADR 0030): each figure is left empty and both values are said, so the broker types the right one. */
  conflicts?: readonly QuoteConflict[];
  /** The files of a reading that could not be read, and why. */
  notRead?: readonly QuoteFileOutcome[];
  /** The file from the emails to name as the quote's document, chosen at the start: the first file a reading read. */
  initialMailFile?: number;
  /** Where the quote goes when it is not a quote request's: a quote the broker already had (ADR 0037). Its document isn't kept, so none is asked for. */
  onSave?: (offer: QuoteOffer) => Promise<unknown>;
  onRecorded: () => void;
  onCancel: () => void;
}) {
  const id = `record-quote-${request.id}`;
  /** The words beside a figure that was read from the document or is the current quote's, or null when the broker typed it. */
  const suggestion = (figure: QuoteFigure) =>
    initial?.[figure] == null ? null : carriedOver ? "From the current quote" : `Suggested${sources?.[figure] ? `, from ${sources[figure]}` : ""}`;
  /** The mark under a single box (its id is what the box is described by) and the box's `aria-describedby`. */
  const mark = (figure: QuoteFigure, box: string) => ({
    describedBy: suggestion(figure) ? `${id}-${box}-suggested` : undefined,
    note: suggestion(figure) && <p id={`${id}-${box}-suggested`} className="text-xs text-muted-foreground">{suggestion(figure)}</p>,
  });
  const kindMark = mark("kind", "kind");
  const feeMark = mark("adminFee", "fee");
  const includesMark = mark("feeIncludes", "includes");
  const ratesAreMark = mark("medicalRatesAre", "rates-are");
  const receivedMark = mark("receivedOn", "received");
  const expiresMark = mark("expiresOn", "expires");
  const startMark = mark("startOn", "start");
  const [kind, setKind] = useState<QuoteKind | "">(initial?.kind ?? "");
  const [fee, setFee] = useState(initial?.adminFee != null ? String(initial.adminFee) : "");
  const [basis, setBasis] = useState<QuoteAdminFeeBasis | "">(initial?.adminFeeBasis ?? "");
  const [includes, setIncludes] = useState<QuoteFeeIncludes[]>(initial?.feeIncludes ?? []);
  const [ratesAre, setRatesAre] = useState<QuoteMedicalRatesAre | "">(initial?.medicalRatesAre ?? "");
  const [receivedOn, setReceivedOn] = useState(initial?.receivedOn ?? "");
  const [expiresOn, setExpiresOn] = useState(initial?.expiresOn ?? "");
  const [startOn, setStartOn] = useState(initial?.startOn ?? "");
  const [oneOff, setOneOff] = useState<Lines>(asLines(initial?.oneOffFees));
  const [workersComp, setWorkersComp] = useState<Lines>(asLines(initial?.workersComp));
  const [unemployment, setUnemployment] = useState<Lines>(asLines(initial?.unemployment));
  const [medical, setMedical] = useState<Lines>(asLines(initial?.medical));
  const [premium, setPremium] = useState(initial?.annualPremium != null ? String(initial.annualPremium) : "");
  const [experienceMod, setExperienceMod] = useState(initial?.experienceMod != null ? String(initial.experienceMod) : "");
  const [minimum, setMinimum] = useState(initial?.minimumPremium != null ? String(initial.minimumPremium) : "");
  /** Whether a quote of this line holds the area: one it does not hold is not asked for and not sent. */
  const holds = (area: QuoteArea) => QUOTE_LINE_AREAS[line].includes(area);
  /** A figure as typed, or nothing for a blank: 0 is a figure the market gave (D-721). */
  const figure = (typed: string) => (typed.trim() !== "" ? Number(typed) : null);
  const [note, setNote] = useState(initial?.note ?? "");
  const [file, setFile] = useState<File | null>(null);
  // A quote names one document (D-730): choosing a file from the emails lets go of the one picked here, and the other way round, so the one chosen last is the one kept.
  const upload = useRef<HTMLInputElement>(null);
  const clearUpload = () => {
    setFile(null);
    if (upload.current) upload.current.value = "";
  };
  const [mailFile, setMailFile] = useState(initialMailFile !== undefined && mailFiles.some((f) => f.id === initialMailFile) ? String(initialMailFile) : "");
  const [missing, setMissing] = useState(false);
  const [blankLine, setBlankLine] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const failure = useSaveFailure("The quote wasn't recorded. Check your connection and try again. What you typed is still here.");
  const offlineSave = useOfflineSave();
  const save = async () => {
    const blank = (holds("one_off_fees") ? blankNumberIn("One-off fee", ONE_OFF_COLUMNS, oneOff) : null)
      ?? (holds("workers_comp") ? blankNumberIn("Workers' comp rate", WORKERS_COMP_COLUMNS, workersComp) : null)
      ?? (holds("unemployment") ? blankNumberIn("Unemployment line", UNEMPLOYMENT_COLUMNS, unemployment) : null)
      ?? (holds("medical") ? blankNumberIn("Medical rate", MEDICAL_COLUMNS, medical) : null);
    setMissing(kind === "");
    setBlankLine(blank);
    if (kind === "" || blank) return;
    setSaving(true);
    failure.clear();
    try {
      const offer: QuoteOffer = {
        kind,
        receivedOn: receivedOn || null,
        expiresOn: expiresOn || null,
        startOn: startOn || null,
        adminFee: holds("admin_fee") ? figure(fee) : null,
        adminFeeBasis: holds("admin_fee") ? basis || null : null,
        oneOffFees: holds("one_off_fees") && oneOff.length > 0 ? oneOffLines(oneOff) : null,
        workersComp: holds("workers_comp") && workersComp.length > 0 ? workersCompLines(workersComp) : null,
        unemployment: holds("unemployment") && unemployment.length > 0 ? unemploymentLines(unemployment) : null,
        medical: holds("medical") && medical.length > 0 ? medicalLines(medical) : null,
        // Each is said of a figure, so it goes only with that figure, and only when it is said.
        ...(holds("admin_fee") && fee.trim() !== "" && includes.length > 0 ? { feeIncludes: QUOTE_FEE_INCLUDES.filter((i) => includes.includes(i)) } : {}),
        ...(holds("medical") && medical.length > 0 && ratesAre ? { medicalRatesAre: ratesAre } : {}),
        note: note.trim() || null,
        ...(holds("annual_premium") || holds("experience_mod") || holds("minimum_premium")
          ? { annualPremium: holds("annual_premium") ? figure(premium) : null, experienceMod: holds("experience_mod") ? figure(experienceMod) : null, minimumPremium: holds("minimum_premium") ? figure(minimum) : null }
          : {}),
      };
      const recorded = onSave ? await onSave(offer) : await recordQuote(request.id, offer);
      toast.success(`Recorded ${request.peo_name}'s quote.`);
      // The quote exists now, so its document can be named (D-738): the form saves first and uploads with the new quote's id.
      if (mailFile !== "") {
        try {
          await attachQuoteDocument((recorded as { id: number }).id, Number(mailFile));
        } catch (err) {
          toast.error(`The quote was recorded, but its document was not kept: ${failureWords(err, DID_NOT_GO_THROUGH)}`);
        }
      } else if (file) {
        try {
          const kept = await uploadQuoteDocument((recorded as { id: number }).id, file);
          if (kept.status === "blocked") toast.error("The quote was recorded, but the virus check blocked its document, so it was not kept.");
        } catch (err) {
          toast.error(`The quote was recorded, but its document was not kept: ${failureWords(err, DID_NOT_GO_THROUGH)}`);
        }
      }
      onRecorded();
    } catch (err) {
      failure.failed(err);
    } finally {
      setSaving(false);
    }
  };
  return (
    <form
      aria-label={`Record the quote from ${request.peo_name}`}
      className="w-full max-w-xl space-y-2 border border-border rounded-md p-3 text-sm"
      onSubmit={(e) => {
        e.preventDefault();
        void offlineSave.guard(save)();
      }}
    >
      {conflicts.length > 0 && (
        <section aria-labelledby={`${id}-conflicts`} className="rounded-md border border-border bg-muted/50 p-2 space-y-1">
          <h3 id={`${id}-conflicts`} className="text-xs font-semibold">The files disagree</h3>
          <p className="text-xs text-muted-foreground">Nothing is filled in for these. Check the files and type the right figure.</p>
          <ul className="list-disc pl-4 text-xs">{conflicts.map((c, i) => <li key={i}>{describeQuoteConflict(c)}</li>)}</ul>
        </section>
      )}
      {notRead.length > 0 && (
        <section aria-labelledby={`${id}-not-read`} className="rounded-md border border-border p-2 space-y-1">
          <h3 id={`${id}-not-read`} className="text-xs font-semibold">Files not read</h3>
          <ul className="list-disc pl-4 text-xs">{notRead.map((f) => <li key={f.attachmentId}>{notReadWords(f)}</li>)}</ul>
        </section>
      )}
      {carriedOver && !onSave && <p className="text-xs text-muted-foreground">These are the current quote's figures. Change what {request.peo_name} revised. The dates are left blank, because a revised quote has its own.</p>}
      <label htmlFor={`${id}-kind`} className="block text-xs text-muted-foreground">Estimate or firm offer</label>
      <select id={`${id}-kind`} value={kind} onChange={(e) => setKind(e.target.value as QuoteKind | "")} aria-describedby={kindMark.describedBy} className={inputClass}>
        <option value="">Choose one</option>
        {QUOTE_KINDS.map((k) => <option key={k} value={k}>{QUOTE_KIND_LABELS[k]}</option>)}
      </select>
      {kindMark.note}
      {missing && kind === "" && <p role="alert" className="text-xs text-destructive">Say whether this is an estimate or a firm offer.</p>}
      {/* One block for each cost area a quote of this line holds, in the order its comparison shows them (QUOTE_LINE_AREAS). */}
      {QUOTE_LINE_AREAS[line].map((area) => {
        switch (area) {
          case "admin_fee":
            return (
              <Fragment key={area}>
                <label htmlFor={`${id}-fee`} className="block text-xs text-muted-foreground">Admin fee</label>
                <input id={`${id}-fee`} type="number" min={0} step="any" value={fee} onChange={(e) => setFee(e.target.value)} aria-describedby={feeMark.describedBy} className={inputClass} />
                {feeMark.note}
                <label htmlFor={`${id}-basis`} className="block text-xs text-muted-foreground">Admin fee basis</label>
                <select id={`${id}-basis`} value={basis} onChange={(e) => setBasis(e.target.value as QuoteAdminFeeBasis | "")} className={inputClass}>
                  <option value="">Not quoted</option>
                  {QUOTE_ADMIN_FEE_BASES.map((b) => <option key={b} value={b}>{FEE_BASIS_LABELS[b]}</option>)}
                </select>
                {fee.trim() !== "" && (
                  <fieldset aria-describedby={`${id}-includes-hint${includesMark.describedBy ? ` ${includesMark.describedBy}` : ""}`} className="rounded-md border border-border px-3 pb-1">
                    <legend className="px-1 text-xs text-muted-foreground">What this fee already includes</legend>
                    <p id={`${id}-includes-hint`} className="text-xs text-muted-foreground">Tick what the quote says is inside this one rate, so it isn't counted twice. Leave out what is charged on its own.</p>
                    {QUOTE_FEE_INCLUDES.map((i) => (
                      <label key={i} className="flex min-h-11 items-center gap-2">
                        <input type="checkbox" checked={includes.includes(i)} onChange={(e) => setIncludes((now) => (e.target.checked ? [...now, i] : now.filter((x) => x !== i)))} />
                        <span>{FEE_INCLUDES_LABELS[i]}</span>
                      </label>
                    ))}
                    {includesMark.note}
                  </fieldset>
                )}
              </Fragment>
            );
          case "one_off_fees":
            return <QuoteLinesField key={area} hint={suggestion("oneOffFees")} title="One-off fees" noun="one-off fee" columns={ONE_OFF_COLUMNS} lines={oneOff} onChange={setOneOff} />;
          case "workers_comp":
            return <QuoteLinesField key={area} hint={suggestion("workersComp")} title="Workers' comp rates" noun="workers' comp rate" columns={WORKERS_COMP_COLUMNS} lines={workersComp} onChange={setWorkersComp} />;
          case "unemployment":
            return <QuoteLinesField key={area} hint={suggestion("unemployment")} title="Unemployment tax" noun="unemployment line" article="an" columns={UNEMPLOYMENT_COLUMNS} lines={unemployment} onChange={setUnemployment} />;
          case "medical":
            return (
              <Fragment key={area}>
                <QuoteLinesField hint={suggestion("medical")} title="Medical rates" noun="medical rate" columns={MEDICAL_COLUMNS} lines={medical} onChange={setMedical} />
                {medical.length > 0 && (
                  <>
                    <label htmlFor={`${id}-rates-are`} className="block text-xs text-muted-foreground">What the medical rates are</label>
                    <select id={`${id}-rates-are`} value={ratesAre} onChange={(e) => setRatesAre(e.target.value as QuoteMedicalRatesAre | "")} aria-describedby={ratesAreMark.describedBy} className={inputClass}>
                      <option value="">The quote doesn't say</option>
                      {QUOTE_MEDICAL_RATES_ARE.map((r) => <option key={r} value={r}>{MEDICAL_RATES_ARE_LABELS[r]}</option>)}
                    </select>
                    {ratesAreMark.note}
                  </>
                )}
              </Fragment>
            );
          case "annual_premium":
            return (
              <Fragment key={area}>
                <label htmlFor={`${id}-premium`} className="block text-xs text-muted-foreground">Annual premium</label>
                <input id={`${id}-premium`} type="number" min={0} max={QUOTE_PREMIUM_MAX} step="0.01" value={premium} onChange={(e) => setPremium(e.target.value)} aria-describedby={`${id}-premium-hint`} className={inputClass} />
                <p id={`${id}-premium-hint`} className="text-xs text-muted-foreground">The estimated premium for the year, in dollars. Leave it blank when the quote gives none.</p>
              </Fragment>
            );
          case "experience_mod":
            return (
              <Fragment key={area}>
                <label htmlFor={`${id}-mod`} className="block text-xs text-muted-foreground">Experience modification</label>
                <input id={`${id}-mod`} type="number" min={0} max={QUOTE_EXPERIENCE_MOD_MAX} step="0.01" value={experienceMod} onChange={(e) => setExperienceMod(e.target.value)} aria-describedby={`${id}-mod-hint`} className={inputClass} />
                <p id={`${id}-mod-hint`} className="text-xs text-muted-foreground">The factor the carrier applied, such as 0.92.</p>
              </Fragment>
            );
          case "minimum_premium":
            return (
              <Fragment key={area}>
                <label htmlFor={`${id}-minimum`} className="block text-xs text-muted-foreground">Minimum premium</label>
                <input id={`${id}-minimum`} type="number" min={0} max={QUOTE_PREMIUM_MAX} step="0.01" value={minimum} onChange={(e) => setMinimum(e.target.value)} className={inputClass} />
              </Fragment>
            );
        }
      })}
      <label htmlFor={`${id}-received`} className="block text-xs text-muted-foreground">Received on</label>
      <input id={`${id}-received`} type="date" value={receivedOn} onChange={(e) => setReceivedOn(e.target.value)} aria-describedby={receivedMark.describedBy} className={inputClass} />
      {receivedMark.note}
      <label htmlFor={`${id}-expires`} className="block text-xs text-muted-foreground">Expires on</label>
      <input id={`${id}-expires`} type="date" value={expiresOn} onChange={(e) => setExpiresOn(e.target.value)} aria-describedby={expiresMark.describedBy} className={inputClass} />
      {expiresMark.note}
      <label htmlFor={`${id}-start`} className="block text-xs text-muted-foreground">Proposed start</label>
      <input id={`${id}-start`} type="date" value={startOn} onChange={(e) => setStartOn(e.target.value)} aria-describedby={startMark.describedBy} className={inputClass} />
      {startMark.note}
      <label htmlFor={`${id}-note`} className="block text-xs text-muted-foreground">Note</label>
      <textarea id={`${id}-note`} value={note} onChange={(e) => setNote(e.target.value)} maxLength={QUOTE_NOTE_MAX} rows={2} className={inputClass} />
      {mailFiles.length > 0 && (
        <>
          <label htmlFor={`${id}-mail-file`} className="block text-xs text-muted-foreground">Use a file from the emails</label>
          <select id={`${id}-mail-file`} value={mailFile} onChange={(e) => { setMailFile(e.target.value); if (e.target.value !== "") clearUpload(); }} className={inputClass}>
            <option value="">No file from the emails</option>
            {mailFiles.map((f) => <option key={f.id} value={f.id}>{f.file_name}</option>)}
          </select>
        </>
      )}
      {!onSave && <label htmlFor={`${id}-document`} className="block text-xs text-muted-foreground">Quote document</label>}
      {!onSave && <input id={`${id}-document`} ref={upload} type="file" onChange={(e) => { const picked = e.target.files?.[0] ?? null; setFile(picked); if (picked) setMailFile(""); }} className="block text-sm" />}
      {blankLine && <p role="alert" className="text-xs text-destructive">{blankLine}</p>}
      <SaveFailed message={failure.message} className="text-xs" />
      {offlineSave.reason}
      <div className="flex gap-2">
        <button type="submit" {...offlineSave.buttonProps} disabled={saving} className="min-h-11 px-4 inline-flex items-center gap-2 rounded-md bg-primary text-primary-foreground font-medium disabled:opacity-50">
          {saving && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />} Save the quote
        </button>
        <button type="button" onClick={onCancel} disabled={saving} className="min-h-11 px-4 rounded-md border border-border">Cancel</button>
      </div>
    </form>
  );
}
