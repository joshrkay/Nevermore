// Email settings (story CRM-X2.1, screen 20): the person's own mailbox and signature, and for an owner how many of the firm's members have connected a
// mailbox, with a reminder for the rest. The Mailbox page stays where a mailbox is connected and disconnected (M-4.3, D-8); this links to it.
import { useEffect, useId, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { BROKER_PROVIDER_LABELS } from "@/data/mailboxScopes";
import { cleanSignature, EMAIL_SIGNATURE_MAX_CHARS, namesInWords, signatureProblem } from "@/data/emailSettings";
import type { MyMailbox } from "@/lib/advisorApi";
import { loadMyMailbox, loadMySignature, loadTeamMailboxes, remindTeamMailboxes, saveMySignature, type TeamMailboxes } from "@/lib/emailSettingsApi";
import { LoadFailed } from "@/components/workspace/states";
import { failureWords, SaveFailed } from "@/components/workspace/form";

type Load<T> = { kind: "loading" } | { kind: "error"; error: Error } | { kind: "ready"; value: T };

/** Loads once, and again on Try again. */
function useLoad<T>(load: () => Promise<T>, key: string): [Load<T>, () => void, (value: T) => void] {
  const [state, setState] = useState<Load<T>>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setState({ kind: "loading" });
    load().then(
      (value) => !cancelled && setState({ kind: "ready", value }),
      (error: Error) => !cancelled && setState({ kind: "error", error }),
    );
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt, key]);
  return [state, () => setAttempt((n) => n + 1), (value: T) => setState({ kind: "ready", value })];
}

const today = (iso: string | null) => iso !== null && new Date(iso).toDateString() === new Date().toDateString();

const YourMailbox = () => {
  const [load, retry] = useLoad<MyMailbox>(loadMyMailbox, "mailbox");
  if (load.kind === "loading") return <p role="status" className="text-sm text-muted-foreground">Checking your mailbox…</p>;
  if (load.kind === "error") return <LoadFailed error={load.error} what="your mailbox" onRetry={retry} />;
  const mailbox = load.value;
  return mailbox.connected ? (
    <p className="text-sm">
      <span className="text-xs px-2 py-0.5 rounded-full bg-success/15 text-success font-semibold mr-2">Connected</span>
      <strong>{mailbox.address}</strong>
      {mailbox.provider && <span className="text-muted-foreground"> · {BROKER_PROVIDER_LABELS[mailbox.provider]} · sends as you</span>}
      {" · "}
      <Link to="/advisor/mailbox" className="text-primary underline hover:text-primary/90">Manage</Link>
    </p>
  ) : (
    <p className="text-sm">
      <span className="text-xs px-2 py-0.5 rounded-full bg-muted text-muted-foreground font-semibold mr-2">Not connected</span>
      Connect it so what you send goes from your own address.{" "}
      <Link to="/advisor/mailbox" className="text-primary underline hover:text-primary/90">Connect your email</Link>
    </p>
  );
};

const Signature = () => {
  const id = useId();
  const [load, retry, setSaved] = useLoad<string>(loadMySignature, "signature");
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  if (load.kind === "loading") return <p role="status" className="text-sm text-muted-foreground">Loading your signature…</p>;
  if (load.kind === "error") return <LoadFailed error={load.error} what="your signature" onRetry={retry} />;
  const saved = load.value;
  const text = draft ?? saved;
  const tooLong = signatureProblem(text);
  const changed = cleanSignature(text) !== saved;

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (tooLong) return;
    setBusy(true);
    setProblem(null);
    try {
      const now = await saveMySignature(text);
      setSaved(now);
      setDraft(null);
      toast.success(now ? "Your signature is saved. It goes under everything you send from Nevermore." : "Your signature is cleared.");
    } catch (err) {
      setProblem(failureWords(err, "Your signature wasn't saved. Check your connection and try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(e) => void save(e)} className="space-y-2">
      <label htmlFor={`${id}-signature`} className="text-sm font-medium">Signature</label>
      <textarea
        id={`${id}-signature`}
        rows={4}
        value={text}
        onChange={(e) => setDraft(e.target.value)}
        aria-describedby={`${id}-hint`}
        className="w-full bg-muted border border-border rounded-md px-3 py-2 text-sm"
      />
      <p id={`${id}-hint`} className="text-xs text-muted-foreground">
        Added under everything you send from Nevermore: to contacts, leads, PEOs and carriers. At most {EMAIL_SIGNATURE_MAX_CHARS.toLocaleString("en-US")} characters
        and 10 lines. Leave it empty for none.
      </p>
      <SaveFailed message={tooLong ?? problem} className="font-normal" />
      <button type="submit" disabled={busy || !changed || tooLong !== null}
        className="inline-flex items-center justify-center min-h-11 px-4 rounded-md bg-primary text-primary-foreground text-sm font-medium hover:bg-primary/90 disabled:opacity-50">
        Save
      </button>
    </form>
  );
};

const TeamMailboxesLine = ({ firmId, canRemind }: { firmId: string; canRemind: boolean }) => {
  const [load, retry, setTeam] = useLoad<TeamMailboxes>(() => loadTeamMailboxes(firmId), firmId);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  if (load.kind === "loading") return <p role="status" className="text-sm text-muted-foreground">Checking who has connected a mailbox…</p>;
  if (load.kind === "error") return <LoadFailed error={load.error} what="who has connected a mailbox" onRetry={retry} />;
  const team = load.value;
  // The owner asking connects their own above, so the reminder is for everyone else; anyone already reminded today isn't reminded twice.
  const others = team.notConnected.filter((m) => !m.isYou);
  const toRemind = others.filter((m) => !today(m.remindedAt));

  const remind = async () => {
    setBusy(true);
    setProblem(null);
    try {
      const { reminded } = await remindTeamMailboxes(firmId);
      toast.success(reminded === 0 ? "Everyone was already reminded today." : `Reminded ${reminded === 1 ? "1 member" : `${reminded} members`} to connect their email.`);
      setTeam(await loadTeamMailboxes(firmId));
    } catch (err) {
      setProblem(failureWords(err, "The reminder wasn't sent. Check your connection and try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2">
      <h3 className="text-sm font-medium">Team mailboxes</h3>
      <p className="text-sm">
        {team.connected === team.members
          ? `All ${team.members === 1 ? "1 member has" : `${team.members} members have`} connected.`
          : `${team.connected} of ${team.members} members connected.`}
        {others.length > 0 && <span className="text-muted-foreground"> Not yet: {others.map((m) => (today(m.remindedAt) ? `${m.name} (reminded today)` : m.name)).join(", ")}.</span>}
      </p>
      <SaveFailed message={problem} className="font-normal" />
      {canRemind && toRemind.length > 0 && (
        <button type="button" disabled={busy} onClick={() => void remind()}
          className="min-h-11 px-3 rounded-md border border-border text-sm hover:bg-muted disabled:opacity-50">
          Remind {namesInWords(toRemind.map((m) => m.name))}
        </button>
      )}
    </div>
  );
};

/**
 * The Email section. `own` shows the person's own mailbox and signature (not for a support session, which sends nothing); `team` shows the firm's count
 * (an owner's, or a support session's to read); `canRemind` lets an owner send the reminder.
 */
export const EmailSettings = ({ firmId, own, team, canRemind }: { firmId: string; own: boolean; team: boolean; canRemind: boolean }) => (
  <div className="space-y-5">
    {own && (
      <>
        <div className="space-y-1">
          <h3 className="text-sm font-medium">Your mailbox</h3>
          <YourMailbox />
        </div>
        <Signature />
      </>
    )}
    {team && <TeamMailboxesLine firmId={firmId} canRemind={canRemind} />}
  </div>
);
