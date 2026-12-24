import { useId, useRef, useState, type FormEvent } from "react";
import { Loader2 } from "lucide-react";
import { QuoteLinesField } from "@/components/quotes/QuoteLinesField";
import {
  blankNumberIn, FEE_BASIS_LABELS, MEDICAL_COLUMNS, medicalLines, ONE_OFF_COLUMNS, oneOffLines, UNEMPLOYMENT_COLUMNS, unemploymentLines, WORKERS_COMP_COLUMNS, workersCompLines, type Lines,
} from "@/components/quotes/quoteColumns";
import { AnswerRefused, type LinkAnswer } from "@/data/linkAnswer";
import { QUOTE_ADMIN_FEE_BASES, QUOTE_KIND_LABELS, QUOTE_KINDS } from "@/data/quoteRequests";

interface AnswerFormProps {
  /** Whether a quote's figures can be filled in: a PEO's quote only. */
  withFigures: boolean;
  /** Sends it; null when the link no longer works. */
  send: (a: LinkAnswer) => Promise<{ blocked: number } | null>;
  onGone: () => void;
}

const box = "w-full min-h-11 bg-background border border-border rounded-md px-3 py-2 text-sm";
const MAX_FILES = 5;
const MAX_TOGETHER = 20 * 1024 * 1024;

/**
 * Where a PEO answers on its bundle link (R-1.1): a question, the quote as files, or the quote's figures (R-1.2). It goes to the broker as a reply to their email would, and
 * the broker checks any figures before they count as a quote.
 */
const AnswerForm = ({ withFigures, send, onGone }: AnswerFormProps) => {
  const id = useId();
  // What was last sent, and its id: the same content sent again after a failure is recorded once, and content changed since is an answer of its own.
  const lastSent = useRef<{ id: string; content: string } | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [figures, setFigures] = useState(false);
  const [kind, setKind] = useState("");
  const [fee, setFee] = useState("");
  const [basis, setBasis] = useState("");
  const [expiresOn, setExpiresOn] = useState("");
  const [startOn, setStartOn] = useState("");
  const [oneOff, setOneOff] = useState<Lines>([]);
  const [workersComp, setWorkersComp] = useState<Lines>([]);
  const [unemployment, setUnemployment] = useState<Lines>([]);
  const [medical, setMedical] = useState<Lines>([]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [sent, setSent] = useState<{ blocked: number } | null>(null);

  const wrong = (): string | null => {
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) return "Give the email address the broker can answer.";
    if (message.trim() === "" && files.length === 0 && !figures) return "Write a question, attach a quote or fill in its figures.";
    if (files.length > MAX_FILES) return `Attach up to ${MAX_FILES} files at a time.`;
    if (files.reduce((sum, f) => sum + f.size, 0) > MAX_TOGETHER) return "The files are more than 20 MB together. Send fewer at a time.";
    if (!figures) return null;
    if (kind === "") return "Say whether this is an estimate or a firm offer.";
    if ((fee.trim() === "") !== (basis === "")) return "Give the admin fee and what it is charged on, or leave both blank.";
    return blankNumberIn("One-off fee", ONE_OFF_COLUMNS, oneOff) ?? blankNumberIn("Workers' comp rate", WORKERS_COMP_COLUMNS, workersComp)
      ?? blankNumberIn("Unemployment line", UNEMPLOYMENT_COLUMNS, unemployment) ?? blankNumberIn("Medical rate", MEDICAL_COLUMNS, medical);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const found = wrong();
    setProblem(found);
    if (found) return;
    setBusy(true);
    try {
      const held = <T,>(l: Lines, read: (l: Lines) => T[]) => (l.length > 0 ? read(l) : null);
      const answer = {
        name: name.trim(), email: email.trim(), message: message.trim(), files,
        offer: figures ? {
          kind, adminFee: fee.trim() === "" ? null : Number(fee), adminFeeBasis: basis || null, expiresOn: expiresOn || null, startOn: startOn || null,
          oneOffFees: held(oneOff, oneOffLines), workersComp: held(workersComp, workersCompLines), unemployment: held(unemployment, unemploymentLines), medical: held(medical, medicalLines),
        } : null,
      };
      const content = JSON.stringify({ ...answer, files: files.map((f) => [f.name, f.size, f.lastModified]) });
      if (lastSent.current?.content !== content) lastSent.current = { id: crypto.randomUUID(), content };
      const result = await send({ id: lastSent.current.id, ...answer });
      if (result) setSent(result);
      else onGone();
    } catch (err) {
      setProblem(err instanceof AnswerRefused ? err.message : "Your answer wasn't sent. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const another = () => {
    lastSent.current = null;
    setMessage("");
    setFiles([]);
    setFigures(false);
    setSent(null);
  };

  if (sent) {
    return (
      <section role="status" className="rounded-md border border-border p-4 space-y-2">
        <h2 className="text-base font-semibold">Your answer was sent</h2>
        <p className="text-sm text-muted-foreground">The broker has it now and will answer at the email address you gave.</p>
        {sent.blocked > 0 && <p className="text-sm text-destructive">{sent.blocked === 1 ? "The virus check stopped one file, so it was not kept." : `The virus check stopped ${sent.blocked} files, so they were not kept.`}</p>}
        <button type="button" onClick={another} className="min-h-11 px-4 rounded-md border border-border text-sm">Send something else</button>
      </section>
    );
  }

  return (
    <form aria-labelledby={`${id}-title`} onSubmit={submit} noValidate className="rounded-md border border-border p-4 space-y-4">
      <div>
        <h2 id={`${id}-title`} className="text-base font-semibold">Ask a question or send a quote</h2>
        <p className="text-sm text-muted-foreground">It goes to the broker who sent you this link.</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm space-y-1"><span>Your name</span><input value={name} onChange={(e) => setName(e.target.value)} maxLength={200} autoComplete="name" className={box} /></label>
        <label className="text-sm space-y-1"><span>Your work email</span><input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} maxLength={320} autoComplete="email" className={box} /></label>
      </div>
      <label className="block text-sm space-y-1"><span>Message</span><textarea value={message} onChange={(e) => setMessage(e.target.value)} rows={4} maxLength={20000} className={box} /></label>
      <div className="text-sm space-y-1">
        <label htmlFor={`${id}-files`} className="block">Attach files</label>
        <input id={`${id}-files`} type="file" multiple accept=".pdf,.xlsx,.xls,.docx,.doc,.csv" aria-describedby={`${id}-files-hint`} onChange={(e) => setFiles([...(e.target.files ?? [])])} className="block max-w-full text-sm" />
        <p id={`${id}-files-hint`} className="text-xs text-muted-foreground">PDF, Word, Excel or CSV. Up to {MAX_FILES} files, 20 MB together.</p>
      </div>
      {withFigures && (
        <label className="flex items-center gap-2 min-h-11 text-sm">
          <input type="checkbox" checked={figures} onChange={(e) => setFigures(e.target.checked)} />
          Fill in the quote's figures
        </label>
      )}
      {withFigures && figures && (
        <fieldset className="space-y-4">
          <legend className="sr-only">The quote's figures</legend>
          <p className="text-xs text-muted-foreground">Leave out anything you aren't quoting. The broker checks these with you before they count as your quote.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm space-y-1"><span>Estimate or firm offer</span>
              <select value={kind} onChange={(e) => setKind(e.target.value)} className={box}>
                <option value="">Choose one</option>
                {QUOTE_KINDS.map((k) => <option key={k} value={k}>{QUOTE_KIND_LABELS[k]}</option>)}
              </select>
            </label>
            <span className="hidden sm:block" />
            <label className="text-sm space-y-1"><span>Admin fee</span><input type="number" min={0} step="any" value={fee} onChange={(e) => setFee(e.target.value)} className={box} /></label>
            <label className="text-sm space-y-1"><span>Admin fee basis</span>
              <select value={basis} onChange={(e) => setBasis(e.target.value)} className={box}>
                <option value="">Not quoted</option>
                {QUOTE_ADMIN_FEE_BASES.map((b) => <option key={b} value={b}>{FEE_BASIS_LABELS[b]}</option>)}
              </select>
            </label>
            <label className="text-sm space-y-1"><span>Expires on</span><input type="date" value={expiresOn} onChange={(e) => setExpiresOn(e.target.value)} className={box} /></label>
            <label className="text-sm space-y-1"><span>Proposed start</span><input type="date" value={startOn} onChange={(e) => setStartOn(e.target.value)} className={box} /></label>
          </div>
          <QuoteLinesField title="One-off fees" noun="one-off fee" columns={ONE_OFF_COLUMNS} lines={oneOff} onChange={setOneOff} />
          <QuoteLinesField title="Workers' comp rates" noun="workers' comp rate" columns={WORKERS_COMP_COLUMNS} lines={workersComp} onChange={setWorkersComp} />
          <QuoteLinesField title="Unemployment tax" noun="unemployment line" article="an" columns={UNEMPLOYMENT_COLUMNS} lines={unemployment} onChange={setUnemployment} />
          <QuoteLinesField title="Medical rates" noun="medical rate" columns={MEDICAL_COLUMNS} lines={medical} onChange={setMedical} />
        </fieldset>
      )}
      {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
      <button type="submit" disabled={busy} className="min-h-11 px-4 inline-flex items-center gap-2 rounded-md bg-primary text-primary-foreground text-sm font-medium disabled:opacity-60">
        {busy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />} Send to the broker
      </button>
    </form>
  );
};

export default AnswerForm;
