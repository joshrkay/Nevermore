// Who at a PEO can sign in to read what the firm sends it (joshrkay/Nevermore#87, D-2641). Nothing is drawn while the portal is off and the firm has let nobody in.
import { useCallback, useEffect, useId, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { failureWords, SaveFailed } from "@/components/workspace/form";
import { LoadFailed } from "@/components/workspace/states";
import { invitePortalPerson, loadPortalPeople, removePortalPerson, type PortalPerson } from "@/lib/peoPortalApi";
import { buttonClass, inputClass, primaryClass } from "./shared";

const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });
const by = (who: string | null) => (who ? ` by ${who}` : "");

function standing(p: PortalPerson): string {
  const invited = `Invited ${day(p.invited_at)}${by(p.invited_by)}`;
  if (p.removed_at) return `${invited}. Removed ${day(p.removed_at)}${by(p.removed_by)}.`;
  if (p.joined_at) return `${invited}. Signed in and agreed to the terms ${day(p.joined_at)}.`;
  return Date.parse(p.expires_at) > Date.now() ? `${invited}. Hasn't signed in yet; the invitation works until ${day(p.expires_at)}.` : `${invited}. The invitation has expired.`;
}

const PortalAccess = ({ firmId, peoId, peoName }: { firmId: string; peoId: number; peoName: string }) => {
  const id = useId();
  const [state, setState] = useState<{ on: boolean; people: PortalPerson[] } | null>(null);
  const [loadError, setLoadError] = useState<Error | null>(null);
  const [draft, setDraft] = useState({ email: "", name: "" });
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const load = useCallback(() => loadPortalPeople(firmId, peoId).then((s) => { setState(s); setLoadError(null); }, setLoadError), [firmId, peoId]);
  useEffect(() => void load(), [load]);

  const act = async (work: () => Promise<void>, fallback: string) => {
    setBusy(true);
    setProblem(null);
    try {
      await work();
    } catch (err) {
      setProblem(failureWords(err, fallback));
    } finally {
      setBusy(false);
      void load();
    }
  };

  const invite = (email: string, name: string) =>
    act(async () => {
      const delivery = await invitePortalPerson(firmId, peoId, email, name);
      setDraft({ email: "", name: "" });
      if (delivery === "sent") toast.success(`${email.trim()} was emailed an invitation.`);
      else setProblem(delivery === "failed" ? `The email to ${email.trim()} wasn't sent. Invite them again.` : `We can't tell whether the email to ${email.trim()} went. Check with them, or invite them again.`);
    }, "The invitation wasn't sent. Check your connection and try again.");

  if (loadError) return <LoadFailed error={loadError} what="who can sign in to the PEO portal" onRetry={() => void load()} />;
  if (!state || (!state.on && state.people.length === 0)) return null;
  const now = state.people.filter((p) => !p.removed_at);
  const before = state.people.filter((p) => p.removed_at);

  return (
    <section aria-labelledby={`${id}-heading`} className="bg-card border border-border rounded-xl p-4 sm:p-6 space-y-4 min-w-0">
      <div>
        <h2 id={`${id}-heading`} className="font-display text-xl font-bold">Who can sign in at {peoName}</h2>
        <p className="text-sm text-muted-foreground">
          They read only what your firm sends to {peoName}, while the quote request is open. Each submission they open and each file they download is on its timeline.
          {!state.on && " The PEO portal is switched off, so nobody can sign in now."}
        </p>
      </div>
      {now.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nobody at {peoName} can sign in yet.</p>
      ) : (
        <ul aria-label={`Who can sign in at ${peoName}`} className="divide-y divide-border border border-border rounded-lg">
          {now.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
              <span className="flex-1 min-w-0 basis-56">
                <span className="block font-medium break-all">{p.name ?? p.email}</span>
                {p.name && <span className="block text-sm text-muted-foreground break-all">{p.email}</span>}
                <span className="block text-sm text-muted-foreground">{standing(p)}</span>
              </span>
              {state.on && !p.joined_at && <button type="button" disabled={busy} onClick={() => void invite(p.email, p.name ?? "")} className={buttonClass} aria-label={`Invite ${p.email} again`}>Invite again</button>}
              <button
                type="button" disabled={busy} className={buttonClass} aria-label={`Remove ${p.email}`}
                onClick={() => void act(async () => { await removePortalPerson(firmId, p.id); toast.success(`${p.email} can no longer sign in for your firm.`); }, "That person wasn't removed. Check your connection and try again.")}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      {state.on && (
        <form aria-label={`Invite someone at ${peoName}`} className="space-y-3" onSubmit={(e: FormEvent) => { e.preventDefault(); void invite(draft.email, draft.name); }}>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label htmlFor={`${id}-email`} className="text-sm font-medium">Work email (required)</label>
              <input id={`${id}-email`} type="email" required autoComplete="off" value={draft.email} onChange={(e) => setDraft({ ...draft, email: e.target.value })} className={inputClass} />
            </div>
            <div className="space-y-1">
              <label htmlFor={`${id}-name`} className="text-sm font-medium">Name</label>
              <input id={`${id}-name`} autoComplete="off" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} className={inputClass} />
            </div>
          </div>
          <button type="submit" disabled={busy} className={primaryClass}>Invite</button>
        </form>
      )}
      <SaveFailed message={problem} className="font-normal" />
      {before.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer min-h-11 flex items-center">{`Earlier invitations (${before.length})`}</summary>
          <ul className="space-y-1 text-muted-foreground">{before.map((p) => <li key={p.id} className="break-words">{`${p.email}: ${standing(p)}`}</li>)}</ul>
        </details>
      )}
    </section>
  );
};

export default PortalAccess;
