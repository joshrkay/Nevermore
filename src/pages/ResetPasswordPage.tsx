import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { BrandMark, Wordmark } from "@/components/BrandMark";
import LegalLinks from "@/components/LegalLinks";
import { useAuth } from "@/hooks/useAuth";
import { authErrorMessage } from "@/data/authRateLimit";
import { MIN_PASSWORD_LENGTH } from "@/data/passwordPolicy";
import { FORGOT_PASSWORD_PATH, parseRecoveryLink, tokenRefused } from "@/lib/authRedirect";
import { checkCode, verifiedAuthenticatorId } from "@/lib/secondFactor";

const inputClass =
  "w-full bg-muted border border-border rounded-lg px-4 py-2.5 text-sm text-foreground placeholder:text-muted-foreground outline-none focus:border-primary/50 transition-colors";
const primaryButton =
  "w-full bg-primary text-primary-foreground font-medium py-3 rounded-lg hover:bg-primary/90 transition-colors disabled:opacity-50 flex items-center justify-center gap-2";

const Card = ({ title, children }: { title: string; children: ReactNode }) => {
  // Each step replaces the last in the same place, sometimes under the button that had focus: move focus to the new heading.
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), [title]);
  return (
    <div className="min-h-screen bg-background flex items-center justify-center px-6">
      <div className="w-full max-w-md relative z-10">
        <Link to="/" className="flex items-center justify-center gap-2 mb-10">
          <BrandMark className="w-9 h-9 text-primary" />
          <Wordmark className="text-3xl" />
        </Link>
        <div className="bg-card border border-border rounded-xl p-8 space-y-5">
          <h1 ref={heading} tabIndex={-1} className="font-display text-2xl font-bold text-center outline-none">{title}</h1>
          {children}
        </div>
        <LegalLinks className="text-center mt-6" />
      </div>
    </div>
  );
};

type Phase =
  | { kind: "start" }
  | { kind: "verifying" }
  // The link worked: this browser holds a reset session for `email` until the password is set.
  | { kind: "set"; email: string | null }
  // The account has an authenticator app, which must be answered before its password can change.
  | { kind: "code"; email: string | null; factorId: string }
  // The password is changed; ending the person's sessions on every device did not go through.
  | { kind: "signing_out" }
  | { kind: "link_failed" };

/**
 * Where the link in a password-reset email lands (CRM password reset). It verifies the token only when the person clicks, so a mail
 * scanner that opens the link first can't use it up. Then it sets the new password, asks for the authenticator code first when the
 * account has one (Supabase refuses a password change from a session that hasn't entered it, so a reset link alone can't take over an
 * advisor's account), and ends every session of the account: this one, and any held by whoever had the old password. The person signs in
 * again with the new password, which is also when a password sign-in owes its second factor (D-19).
 */
const ResetPasswordPage = () => {
  const { loading, confirmRecoveryToken, updatePassword, endSessionsAfterReset } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const audience = searchParams.get("audience") === "advisor" ? "advisor" : undefined;
  // Read once: the address is what the email brought, and nothing on this page rewrites it.
  const [link] = useState(() => parseRecoveryLink(window.location.href));
  const [phase, setPhase] = useState<Phase>({ kind: "start" });
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const confirm = async () => {
    if (!link) return;
    setBusy(true);
    setNote(null);
    const { error, email } = await confirmRecoveryToken(link.tokenHash);
    setBusy(false);
    if (error && !tokenRefused(error)) {
      // The token wasn't spent: keep the button.
      setNote("We couldn't reach the server. Check your connection and try again.");
      return;
    }
    setPhase(error ? { kind: "link_failed" } : { kind: "set", email });
  };

  const finish = async () => {
    setPhase({ kind: "signing_out" });
    setBusy(true);
    const { error } = await endSessionsAfterReset();
    setBusy(false);
    if (error) {
      setProblem("Your password is changed, but we couldn't sign you out just now. Try again.");
      return;
    }
    navigate("/login", { replace: true, state: { reason: "password_reset", audience } });
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (phase.kind !== "set" && phase.kind !== "code") return;
    setProblem(null);
    if (phase.kind === "set") {
      if (password.length < MIN_PASSWORD_LENGTH) return setProblem(`Use at least ${MIN_PASSWORD_LENGTH} characters.`);
      if (password !== confirmation) return setProblem("The two passwords don't match.");
    }
    setBusy(true);
    if (phase.kind === "code") {
      const result = await checkCode(phase.factorId, code.replace(/\s/g, ""));
      if (result !== "ok") {
        setBusy(false);
        return setProblem(
          result === "wrong_code"
            ? "That code didn't work. Check it, or wait for the next one, and try again."
            : "We couldn't check your code just now. Try again in a minute.",
        );
      }
    }
    const { error } = await updatePassword(password);
    if (error) {
      const aalRequired = (error as { code?: string }).code === "insufficient_aal" || /aal2/i.test(error.message);
      if (aalRequired && phase.kind === "set") {
        try {
          const factorId = await verifiedAuthenticatorId();
          if (factorId) {
            setPhase({ kind: "code", email: phase.email, factorId });
            setBusy(false);
            return;
          }
        } catch {
          // Falls through to the message below.
        }
        setBusy(false);
        return setProblem("We couldn't check your second sign-in step. Ask for a new link and try again.");
      }
      setBusy(false);
      return setProblem(authErrorMessage(error, "We couldn't change your password. Try again."));
    }
    setBusy(false);
    await finish();
  };

  if (loading) {
    return (
      <Card title="Reset your password">
        <p role="status" className="text-sm text-muted-foreground text-center flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> One moment…
        </p>
      </Card>
    );
  }

  const askAgain = (
    <Link to={FORGOT_PASSWORD_PATH} state={{ audience }} className="block text-center text-sm font-medium border border-border rounded-lg py-3 hover:border-primary/50 transition-colors">
      Send a new link
    </Link>
  );

  if (phase.kind === "link_failed") {
    return (
      <Card title="This link didn't work">
        <p role="alert" className="text-sm text-muted-foreground text-center">
          This link has expired or was already used. Each link works once, and some email security tools open links before you do. Ask for a new one.
        </p>
        {askAgain}
      </Card>
    );
  }

  if (phase.kind === "signing_out") {
    return (
      <Card title="Password changed">
        {problem ? (
          <>
            <p role="alert" className="text-sm text-warning text-center">{problem}</p>
            <button type="button" onClick={finish} disabled={busy} className={primaryButton}>
              {busy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />} Try again
            </button>
          </>
        ) : (
          <p role="status" className="text-sm text-muted-foreground text-center flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> Signing you out everywhere…
          </p>
        )}
      </Card>
    );
  }

  if (phase.kind === "set" || phase.kind === "code") {
    const email = phase.email;
    return (
      <Card title={phase.kind === "code" ? "Enter your code" : "Set a new password"}>
        <form onSubmit={save} className="space-y-4">
          {phase.kind === "set" ? (
            <>
              <p className="text-sm text-muted-foreground text-center">
                {email ? <>Choose a new password for <span className="font-medium text-foreground">{email}</span>.</> : "Choose a new password."}{" "}
                You'll be signed out on every device, then sign in with it.
              </p>
              <div>
                <label htmlFor="reset-password" className="block text-xs text-muted-foreground mb-1.5">New password</label>
                <input
                  id="reset-password"
                  type="password"
                  autoComplete="new-password"
                  required
                  autoFocus
                  minLength={MIN_PASSWORD_LENGTH}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="reset-password-confirm" className="block text-xs text-muted-foreground mb-1.5">Type it again</label>
                <input
                  id="reset-password-confirm"
                  type="password"
                  autoComplete="new-password"
                  required
                  value={confirmation}
                  onChange={(e) => setConfirmation(e.target.value)}
                  className={inputClass}
                />
              </div>
            </>
          ) : (
            <div>
              <p className="text-sm text-muted-foreground text-center mb-4">
                This account has a second sign-in step. Open your authenticator app and type the 6-digit code it shows for Nevermore to change the password.
              </p>
              <label htmlFor="reset-code" className="block text-xs text-muted-foreground mb-1.5">6-digit code</label>
              <input
                id="reset-code"
                inputMode="numeric"
                autoComplete="one-time-code"
                autoFocus
                maxLength={7}
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className={`${inputClass} font-mono tracking-widest`}
              />
            </div>
          )}
          {problem && <p role="alert" className="text-sm text-warning text-center">{problem}</p>}
          <button type="submit" disabled={busy || (phase.kind === "code" && code.replace(/\s/g, "").length < 6)} className={primaryButton}>
            {busy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />} {phase.kind === "code" ? "Change password" : "Set new password"}
          </button>
        </form>
      </Card>
    );
  }

  if (link) {
    return (
      <Card title="Reset your password">
        <p className="text-sm text-muted-foreground text-center">One click, then choose a new password.</p>
        <button type="button" onClick={confirm} disabled={busy} className={primaryButton}>
          {busy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />} Continue
        </button>
        {note && <p role="alert" className="text-sm text-warning text-center">{note}</p>}
      </Card>
    );
  }

  return (
    <Card title="Nothing to reset here">
      <p className="text-sm text-muted-foreground text-center">
        This page sets a new password from the link in a password-reset email. Open that link, or ask for a new one.
      </p>
      {askAgain}
    </Card>
  );
};

export default ResetPasswordPage;
