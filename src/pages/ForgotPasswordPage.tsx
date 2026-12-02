import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { BrandMark, Wordmark } from "@/components/BrandMark";
import LegalLinks from "@/components/LegalLinks";
import { useAuth } from "@/hooks/useAuth";
import { authErrorMessage } from "@/data/authRateLimit";

const inputClass =
  "w-full bg-muted border border-border rounded-lg px-4 py-2.5 text-sm text-foreground placeholder:text-muted-foreground outline-none focus:border-primary/50 transition-colors";
const primaryButton =
  "w-full bg-primary text-primary-foreground font-medium py-3 rounded-lg hover:bg-primary/90 transition-colors disabled:opacity-50 flex items-center justify-center gap-2";

/**
 * Where someone who can't remember their password asks for an email to set a new one (CRM password reset). It is the same for an
 * advisor or broker and for an employer: both sign in with an email and password at /login. It says the same thing whether or not the
 * address has an account, so it can't be used to find out who does. The link in the email opens /reset-password.
 */
const ForgotPasswordPage = () => {
  const { requestPasswordReset } = useAuth();
  const location = useLocation();
  const routeState = location.state as { audience?: string; from?: { pathname: string; search?: string } } | null;
  const audience = routeState?.audience;
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const address = email.trim();
    if (!address) return;
    setBusy(true);
    setError(null);
    const { error } = await requestPasswordReset(address, audience);
    setBusy(false);
    if (error) setError(authErrorMessage(error, "We couldn't send the email. Try again in a minute."));
    else setSentTo(address);
  };

  const backToSignIn = (
    <Link
      to="/login"
      state={{ audience, from: routeState?.from }}
      className="block text-center text-sm text-primary hover:text-primary/80 transition-colors"
    >
      Back to sign in
    </Link>
  );

  return (
    <div className="min-h-screen bg-background flex items-center justify-center px-6">
      <div className="w-full max-w-md relative z-10">
        <Link to="/" className="flex items-center justify-center gap-2 mb-10">
          <BrandMark className="w-9 h-9 text-primary" />
          <Wordmark className="text-3xl" />
        </Link>
        <div className="bg-card border border-border rounded-xl p-8 space-y-5">
          {sentTo ? (
            <>
              <h1 className="font-display text-2xl font-bold text-center">Check your email</h1>
              <p role="status" className="text-sm text-center bg-muted border border-border rounded-lg px-4 py-2.5">
                If {sentTo} has an account, we sent it a link to set a new password. The link works once and expires, so use the newest email.
              </p>
              <p className="text-xs text-muted-foreground text-center">Nothing after a few minutes? Check spam, or send another.</p>
              <button type="button" onClick={() => setSentTo(null)} className="w-full border border-border text-foreground font-medium py-3 rounded-lg hover:border-primary/50 transition-colors">
                Send another email
              </button>
              {backToSignIn}
            </>
          ) : (
            <>
              <div>
                <h1 className="font-display text-2xl font-bold text-center mb-2">Reset your password</h1>
                <p className="text-sm text-muted-foreground text-center">Enter the email you sign in with and we'll send you a link to set a new password.</p>
              </div>
              <form onSubmit={send} className="space-y-4">
                <div>
                  <label htmlFor="forgot-email" className="block text-xs text-muted-foreground mb-1.5">Email</label>
                  <input
                    id="forgot-email"
                    type="email"
                    autoComplete="email"
                    required
                    autoFocus
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@company.com"
                    className={inputClass}
                  />
                </div>
                <button type="submit" disabled={busy || email.trim() === ""} className={primaryButton}>
                  {busy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />} Send reset link
                </button>
                {error && <p role="alert" className="text-sm text-warning text-center">{error}</p>}
              </form>
              <p className="text-xs text-muted-foreground text-center">
                Signed in with Google or Microsoft? You have no password to reset: use that button on the sign-in page.
              </p>
              {backToSignIn}
            </>
          )}
        </div>
        <LegalLinks copyright className="text-center mt-6" />
      </div>
    </div>
  );
};

export default ForgotPasswordPage;
