import { useState, type FormEvent } from "react";
import TurnstileWidget from "@/components/TurnstileWidget";
import { recalledSource } from "@/data/intakeSource";
import { NOT_AVAILABLE, peoRequestAvailable, requestPeoListing } from "@/lib/peoRequestApi";

// The request on the public /peos page (docs/SIGNUP_FLOWS_SPEC.md, W-6): a person at a PEO says how they want to be sent submissions. A Cloudflare Turnstile check stands in
// front of it, and Turnstile's script is loaded only here, when the form is on the page. It makes no account, no listing and no agreement, and says so. The database decides every
// rule; this holds what the visitor typed and says what came of it. Never open without the check: with no site key the form is not offered.
const field = "w-full min-h-[44px] rounded-xl border border-input bg-background px-3 py-2";

const PeoRequestForm = () => {
  const [values, setValues] = useState({ name: "", email: "", peo: "", role: "", message: "" });
  const [done, setDone] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  // A token is good for one request. After each try the widget is mounted anew (a new `round`), so the next press needs a fresh check.
  const [token, setToken] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const [checkFailed, setCheckFailed] = useState(false);
  const set = (key: keyof typeof values) => (e: { target: { value: string } }) => setValues((v) => ({ ...v, [key]: e.target.value }));
  const siteKey = (import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined)?.trim();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!token || sending) return;
    setProblem(null);
    setSending(true);
    try {
      if ((await requestPeoListing({ ...values, source: recalledSource(), token })) === "busy") setProblem("Lots of requests are coming in right now. Try again in a little while.");
      else setDone(values.email.trim());
    } catch (err) {
      setProblem(err instanceof Error ? err.message : "Couldn't send your request. Try again.");
    } finally {
      setToken(null);
      setRound((r) => r + 1);
      setSending(false);
    }
  };

  if (!peoRequestAvailable() || !siteKey) return <p role="status">{NOT_AVAILABLE}</p>;
  if (done) {
    return (
      <p role="status">
        Thanks. We read every request and will write to {done}. This is not a listing, an agreement or an account.
      </p>
    );
  }
  return (
    <form onSubmit={submit} className="space-y-4 text-left" aria-label="Tell us how you want submissions sent">
      <label className="block">
        <span className="font-semibold">Your name</span>
        <input className={field} value={values.name} onChange={set("name")} autoComplete="name" required />
      </label>
      <label className="block">
        <span className="font-semibold">Work email</span>
        <input className={field} type="email" value={values.email} onChange={set("email")} autoComplete="email" required />
      </label>
      <label className="block">
        <span className="font-semibold">Your PEO</span>
        <input className={field} value={values.peo} onChange={set("peo")} autoComplete="organization" required />
      </label>
      <label className="block">
        <span className="font-semibold">Your role (optional)</span>
        <input className={field} value={values.role} onChange={set("role")} autoComplete="organization-title" />
      </label>
      <label className="block">
        <span className="font-semibold">How you want submissions sent (optional)</span>
        <textarea className={field} rows={3} value={values.message} onChange={set("message")} />
      </label>
      <TurnstileWidget
        key={round}
        siteKey={siteKey}
        onToken={(t) => { setCheckFailed(false); setToken(t); }}
        onError={() => { setToken(null); setCheckFailed(true); }}
      />
      {checkFailed && <p role="alert" className="text-destructive font-semibold">The check couldn&apos;t load. Reload the page and try again.</p>}
      {problem && <p role="alert" className="text-destructive font-semibold">{problem}</p>}
      <button
        type="submit"
        disabled={sending || !token}
        className="inline-flex items-center justify-center min-h-[48px] px-6 rounded-full bg-primary text-primary-foreground font-bold hover:bg-primary/90 transition-colors disabled:opacity-50"
      >
        {sending ? "Sending…" : "Send request"}
      </button>
    </form>
  );
};

export default PeoRequestForm;
