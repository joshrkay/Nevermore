import { useState, type FormEvent } from "react";
import { Link, useLocation } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { BrandMark, Wordmark } from "@/components/BrandMark";
import LegalLinks from "@/components/LegalLinks";
import { SITE_DOMAIN } from "@/data/site";
import { useAuth } from "@/hooks/useAuth";
import { addressFromName, firmUrlFrom } from "@/lib/firmHost";
import { signUpFirm } from "@/lib/firmApi";
import { BROKER_PROVIDER_LABELS, BROKER_PROVIDERS, type BrokerProvider } from "@/data/mailboxScopes";
import { startBrokerSignIn } from "@/lib/brokerAuth";
import { recalledSource } from "@/data/intakeSource";
import { recordFirmSource } from "@/lib/signupSourceApi";

const input = "w-full min-h-11 bg-muted border border-border rounded-md px-3 text-sm";

/**
 * Where a person signs their firm up (story CRM-P1.1): a name and an address, from a signed-in account whose email is
 * verified (the sign-in screens verify it). They become the firm's owner; the firm waits for a platform admin's approval
 * and cannot send to a PEO until then. The database applies every rule and says why it refuses one.
 */
const SignUpFirmPage = () => {
  const { user, loading, isAnonymous } = useAuth();
  const location = useLocation();
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  // The address follows the name (<name>.nevermorepeo.com is where the firm signs in) until the person types an address of their own.
  const [addressTyped, setAddressTyped] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ name: string; url: string } | null>(null);
  // The account step, for a visitor who is not signed in: which provider is starting, or why one could not start.
  const [starting, setStarting] = useState<BrokerProvider | null>(null);
  const [startFailed, setStartFailed] = useState<BrokerProvider | null>(null);

  if (loading) return <div className="min-h-screen bg-background" role="status" aria-label="Checking your sign-in" />;
  if (!user || isAnonymous) {
    // The account step (docs/SIGNUP_FLOWS_SPEC.md, W-3): Google or Microsoft come back to this form (the allow-list in brokerAuth.ts keeps it); the email route is the sign-in page,
    // which brings the person back here too. A guest session is no account, so it sees this step as well.
    const start = async (provider: BrokerProvider) => {
      setStarting(provider);
      setStartFailed(null);
      try {
        await startBrokerSignIn(provider, "/firms/new");
      } catch {
        setStartFailed(provider);
        setStarting(null);
      }
    };
    return (
      <div className="min-h-screen bg-background flex items-center justify-center px-6 py-10">
        <div className="w-full max-w-md">
          <Link to="/" className="flex items-center justify-center gap-2 mb-10">
            <BrandMark className="w-9 h-9 text-primary" />
            <Wordmark className="text-3xl" />
          </Link>
          <div className="bg-card border border-border rounded-xl p-8 space-y-5">
            <div>
              <h1 className="font-display text-2xl font-bold">Sign up your firm</h1>
              <p className="text-sm text-muted-foreground mt-2">
                First, an account. You'll be the firm's owner, and the firm can work at once, but it can't send to a PEO until a Nevermore admin approves it.
              </p>
            </div>
            <div className="space-y-3">
              {BROKER_PROVIDERS.map((provider) => (
                <button key={provider} type="button" onClick={() => start(provider)} disabled={starting !== null}
                  className="w-full min-h-12 border border-border rounded-lg font-medium hover:bg-muted transition-colors disabled:opacity-50 flex items-center justify-center gap-2">
                  {starting === provider && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                  {`Continue with ${BROKER_PROVIDER_LABELS[provider]}`}
                </button>
              ))}
              {startFailed && <p role="alert" className="text-sm text-destructive">{`We couldn't start signing in with ${BROKER_PROVIDER_LABELS[startFailed]}. Try again in a minute.`}</p>}
              <p className="text-xs text-muted-foreground">
                Google or Microsoft lets Nevermore send submissions from your own address, only when you send one, and it never reads your mail.
              </p>
            </div>
            <div className="border-t border-border pt-4 space-y-1">
              <Link to="/login" state={{ from: location, reason: "account_needed" }} className="inline-block py-2 text-sm text-primary underline hover:text-primary/90">
                Use an email instead
              </Link>
              <p className="text-xs text-muted-foreground">An email account works the same, but doesn't connect a mailbox. You can connect a mailbox later.</p>
            </div>
          </div>
          <div className="mt-6 flex justify-center"><LegalLinks compact /></div>
        </div>
      </div>
    );
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const firmId = await signUpFirm(name, address);
      // Where the person came from (W-7), kept once on the firm. Best effort: it never throws, and a firm without a source is a firm all the same.
      await recordFirmSource(firmId, recalledSource());
      // The firm's address on the site this page is served from: the production domain there, <address>.localhost in development.
      setDone({ name: name.trim(), url: firmUrlFrom(address) });
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  };

  return (
    <div className="min-h-screen bg-background flex items-center justify-center px-6 py-10">
      <div className="w-full max-w-md">
        <Link to="/" className="flex items-center justify-center gap-2 mb-10">
          <BrandMark className="w-9 h-9 text-primary" />
          <Wordmark className="text-3xl" />
        </Link>
        <div className="bg-card border border-border rounded-xl p-8 space-y-5">
          {done ? (
            <>
              <h1 className="font-display text-2xl font-bold">{done.name} is set up</h1>
              <p className="text-sm text-muted-foreground">
                Your firm is waiting for approval by a Nevermore admin. You can work in it now; it can't send to a PEO until it is approved.
              </p>
              <p className="text-sm">
                Your firm's address is{" "}
                <a href={done.url} className="text-primary underline break-all">{done.url}</a>. Sign in there.
              </p>
              {/* What to do next (docs/SIGNUP_FLOWS_SPEC.md, W-4). Only the first step is a link: a session belongs to one firm address (ADR 0015, 0016), so the rest are done once signed in at it. */}
              <ol aria-label="What to do next" className="space-y-3 text-sm list-decimal pl-5">
                <li>
                  <span className="font-medium">Sign in at your firm's address</span> with <strong>{user.email}</strong>. Each firm has its own address and a sign-in is kept for one address only, so this is a second sign-in, not a mistake.
                  <div className="mt-2">
                    <a href={done.url} className="inline-flex items-center min-h-11 px-4 rounded-md border border-primary bg-primary text-primary-foreground text-sm hover:bg-primary/90">Go to your firm</a>
                  </div>
                </li>
                <li><span className="font-medium">Connect your mailbox</span> so quotes go out from your own address. Google or Microsoft only; you can do this later and send by hand until then.</li>
                <li><span className="font-medium">Invite a colleague</span> from Invitations, if others will work in the firm.</li>
                <li><span className="font-medium">Start a first quote</span> from New quote.</li>
                <li><span className="font-medium">Import your contacts</span> from Import, if you have a list.</li>
              </ol>
              <section aria-label="About approval" className="bg-muted border border-border rounded-lg p-4 space-y-1 text-sm">
                <p className="font-semibold">About approval</p>
                <p>
                  A Nevermore admin checks the firm's name and address, such as a look-alike of a PEO or of another firm. Until it is approved the firm can't send to a PEO; everything else works.
                  Home shows where it stands, and we email you when it is decided.
                </p>
              </section>
            </>
          ) : (
            <form onSubmit={submit} className="space-y-4" aria-label="Sign up your firm">
              <div>
                <h1 className="font-display text-2xl font-bold">Sign up your firm</h1>
                <p className="text-sm text-muted-foreground mt-2">
                  You'll be the firm's owner, signed in as {user.email}. Your firm can work at once, but can't send to a PEO until a Nevermore admin approves it.
                </p>
              </div>
              <div>
                <label htmlFor="firm-name" className="text-xs text-muted-foreground">Firm name</label>
                <input id="firm-name" value={name} onChange={(e) => { setName(e.target.value); if (!addressTyped) setAddress(addressFromName(e.target.value)); }} maxLength={80} required className={input} autoComplete="organization" />
              </div>
              <div>
                <label htmlFor="firm-address" className="text-xs text-muted-foreground">Firm address</label>
                <div className="flex items-center gap-2">
                  <input id="firm-address" value={address} onChange={(e) => { setAddress(e.target.value); setAddressTyped(true); }} required className={`${input} font-mono`}
                    autoCapitalize="none" autoCorrect="off" spellCheck={false} aria-describedby="firm-address-rule" />
                  <span className="text-sm text-muted-foreground whitespace-nowrap">.{SITE_DOMAIN}</span>
                </div>
                <p id="firm-address-rule" className="text-xs text-muted-foreground mt-1">Filled in from your firm name; change it if you like. This is where your firm signs in. 3 to 40 letters, digits or hyphens.</p>
              </div>
              {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
              <button type="submit" disabled={busy || !name.trim() || !address.trim()}
                className="min-h-11 px-4 rounded-md border border-primary bg-primary text-primary-foreground text-sm hover:bg-primary/90 disabled:opacity-50">
                {busy ? <Loader2 className="w-4 h-4 animate-spin" aria-label="Signing up" /> : "Sign up your firm"}
              </button>
            </form>
          )}
        </div>
        <div className="mt-6 flex justify-center"><LegalLinks compact /></div>
      </div>
    </div>
  );
};

export default SignUpFirmPage;
