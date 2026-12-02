import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { EmailOtpType, User, Session } from "@supabase/supabase-js";
import { clearAllBackups } from "@/data/intakeBackup";
import { authCallbackUrl, resetPasswordUrl } from "@/lib/authRedirect";
import { firmAddressFromHost } from "@/lib/firmHost";

/**
 * Why a signed-in session is gone: the person signed out, it ended on its own (expiry, another tab), or the app ended this device's session so the
 * person signs in again for an export of a whole table (`step_up`, story CRM-S3.8a): they come back to the page they were on.
 */
export type SessionEnded = "signed_out" | "expired" | "step_up";

interface AuthContextType {
  user: User | null;
  session: Session | null;
  loading: boolean;
  /** True for a guest session that hasn't been upgraded to a verified email account. */
  isAnonymous: boolean;
  /** `captchaToken` is the Turnstile token when CAPTCHA protection is on. */
  signInAnonymously: (captchaToken?: string) => Promise<{ error: Error | null }>;
  /** Attaches an email to the current guest and emails a code. `emailInUse` means that address already has an account. */
  requestEmailCode: (email: string) => Promise<{ error: Error | null; emailInUse: boolean }>;
  /** Confirms the emailed code, turning the guest into a verified account in place. */
  verifyEmailCode: (email: string, code: string) => Promise<{ error: Error | null }>;
  /**
   * Emails a sign-in code to an existing account (never creates one), so someone can get back to their
   * intake from another browser or after this one's data was cleared. `noAccount` means there is no
   * account for that address; say the same thing either way, so the form doesn't reveal who has one.
   */
  requestSignInCode: (email: string) => Promise<{ error: Error | null; noAccount: boolean }>;
  /** Signs in with the emailed code. The browser's current (guest) sign-in is replaced. */
  verifySignInCode: (email: string, code: string) => Promise<{ error: Error | null }>;
  /**
   * Creates an account and emails a confirmation link that comes back to /auth/callback, then `next`.
   * `alreadyRegistered` means the address has an account: Supabase answers as if it signed up, to
   * avoid revealing who has one, but sends no confirmation link.
   */
  signUp: (email: string, password: string, companyName?: string, next?: string) => Promise<{ error: Error | null; alreadyRegistered: boolean }>;
  /** Emails a fresh confirmation link to an address that signed up but hasn't confirmed. */
  resendConfirmation: (email: string, next?: string) => Promise<{ error: Error | null }>;
  /** Confirms a sign-up with the 6-digit code from its email, signing the person in. */
  verifySignupCode: (email: string, code: string) => Promise<{ error: Error | null }>;
  /** Verifies the token from an email link that points at this app (`#token_hash=…&type=…`), signing the person in as `email`. */
  confirmEmailToken: (tokenHash: string, type: EmailOtpType) => Promise<{ error: Error | null; email: string | null }>;
  signIn: (email: string, password: string) => Promise<{ error: Error | null }>;
  /**
   * Emails a password-reset link to an address. Supabase answers the same whether or not the address has an account, so the form can't
   * reveal who has one. The link returns to this site's reset page (`audience` "advisor" is kept so the sign-in after it is the advisor's).
   */
  requestPasswordReset: (email: string, audience?: string) => Promise<{ error: Error | null }>;
  /** Verifies the token from a password-reset link, which signs this browser in as `email` until the new password is set. */
  confirmRecoveryToken: (tokenHash: string) => Promise<{ error: Error | null; email: string | null }>;
  /**
   * Sets the signed-in person's password. An account with an authenticator app is refused (`insufficient_aal`) until the session has
   * entered that app's code, so a reset link alone can't take over an advisor's account.
   */
  updatePassword: (password: string) => Promise<{ error: Error | null }>;
  /** Ends the person's sessions on every device, after a reset: whoever held the old password is signed out too. */
  endSessionsAfterReset: () => Promise<{ error: Error | null }>;
  /** Why the last signed-in session ended; null while signed in, and until someone has signed in. */
  sessionEnded: SessionEnded | null;
  /**
   * `"expired"` records that the app is ending a session the server no longer accepts. `"step_up"` ends this device's session only (never the person's
   * others), to sign in again for an export.
   */
  signOut: (reason?: SessionEnded) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [sessionEnded, setSessionEnded] = useState<SessionEnded | null>(null);
  // Supabase reports a deliberate sign-out and a lapsed session with the same SIGNED_OUT event, so
  // remember which one we asked for.
  const requestedEnd = useRef<SessionEnded | null>(null);
  const hadUser = useRef(false);

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (event, session) => {
        if (session?.user) {
          hadUser.current = true;
          setSessionEnded(null);
        } else if (event === "SIGNED_OUT" && hadUser.current) {
          hadUser.current = false;
          setSessionEnded(requestedEnd.current ?? "expired");
          requestedEnd.current = null;
        }
        setSession(session);
        setUser(session?.user ?? null);
        setLoading(false);
      }
    );

    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session?.user) hadUser.current = true;
      setSession(session);
      setUser(session?.user ?? null);
      setLoading(false);
    });

    return () => subscription.unsubscribe();
  }, []);

  const signUp = async (email: string, password: string, companyName?: string, next?: string) => {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        // The confirmation link lands on a page that says whether it worked, then goes on to `next`.
        emailRedirectTo: authCallbackUrl(window.location.origin, next),
        // Copied into the profile row by the handle_new_user trigger.
        data: companyName ? { company_name: companyName } : undefined,
      },
    });
    const alreadyRegistered = !error && !!data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0;
    return { error: error as Error | null, alreadyRegistered };
  };

  const resendConfirmation = async (email: string, next?: string) => {
    const { error } = await supabase.auth.resend({
      type: "signup",
      email,
      options: { emailRedirectTo: authCallbackUrl(window.location.origin, next) },
    });
    return { error: error as Error | null };
  };

  const verifySignupCode = async (email: string, code: string) => {
    // "email" covers a sign-up confirmation code (Supabase's older "signup" type is deprecated).
    const { error } = await supabase.auth.verifyOtp({ email, token: code, type: "email" });
    return { error: error as Error | null };
  };

  const confirmEmailToken = async (tokenHash: string, type: EmailOtpType) => {
    const { data, error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
    return { error: error as Error | null, email: data?.user?.email ?? null };
  };

  const signIn = async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    return { error: error as Error | null };
  };

  const requestPasswordReset = async (email: string, audience?: string) => {
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: resetPasswordUrl(window.location.origin, audience) });
    return { error: error as Error | null };
  };

  const confirmRecoveryToken = async (tokenHash: string) => {
    const { data, error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: "recovery" });
    return { error: error as Error | null, email: data?.user?.email ?? null };
  };

  const updatePassword = async (password: string) => {
    const { error } = await supabase.auth.updateUser({ password });
    return { error: error as Error | null };
  };

  const endSessionsAfterReset = async () => {
    // A deliberate end, not a lapse; and every device's, unlike a sign-out at a firm's address, which ends only that address's.
    requestedEnd.current = "signed_out";
    const { error } = await supabase.auth.signOut({ scope: "global" });
    return { error: error as Error | null };
  };

  const signInAnonymously = async (captchaToken?: string) => {
    const { error } = await supabase.auth.signInAnonymously(captchaToken ? { options: { captchaToken } } : undefined);
    return { error: error as Error | null };
  };

  const requestEmailCode = async (email: string) => {
    // The template should send a 6-digit code (docs/SUPABASE_SETUP.md). If it still sends Supabase's
    // default link, the link comes back to the callback page instead of the Site URL.
    const { error } = await supabase.auth.updateUser({ email }, { emailRedirectTo: authCallbackUrl(window.location.origin) });
    const code = (error as { code?: string } | null)?.code;
    const emailInUse = code === "email_exists" || /already (been )?registered/i.test(error?.message ?? "");
    return { error: error as Error | null, emailInUse };
  };

  const verifyEmailCode = async (email: string, code: string) => {
    const { error } = await supabase.auth.verifyOtp({ email, token: code, type: "email_change" });
    return { error: error as Error | null };
  };

  const requestSignInCode = async (email: string) => {
    const { error } = await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: false } });
    const code = (error as { code?: string } | null)?.code;
    const noAccount = code === "otp_disabled" || code === "user_not_found" || /signups? not allowed/i.test(error?.message ?? "");
    return { error: noAccount ? null : (error as Error | null), noAccount };
  };

  const verifySignInCode = async (email: string, code: string) => {
    const { error } = await supabase.auth.verifyOtp({ email, token: code, type: "email" });
    return { error: error as Error | null };
  };

  const signOut = async (reason: SessionEnded = "signed_out") => {
    requestedEnd.current = reason;
    // Unsaved answers kept in this browser go with the person who chose to leave it.
    if (reason === "signed_out") clearAllBackups();
    // On a firm's address (D-27) a session belongs to that address: sign-out ends it only, never the person's session
    // at another firm's address (the default scope revokes every refresh token they hold). The bare domain and www
    // keep the plain sign-out they always had, which ends every session of that person.
    // A sign-in again for an export is never a reason to end the person's sessions on their other devices.
    if (reason === "step_up" || firmAddressFromHost(window.location.hostname)) await supabase.auth.signOut({ scope: "local" });
    else await supabase.auth.signOut();
  };

  return (
    <AuthContext.Provider value={{
        user, session, loading, isAnonymous: user?.is_anonymous === true, sessionEnded,
        signInAnonymously, requestEmailCode, verifyEmailCode, requestSignInCode, verifySignInCode, signUp, resendConfirmation, verifySignupCode, confirmEmailToken, signIn, requestPasswordReset, confirmRecoveryToken, updatePassword, endSessionsAfterReset, signOut,
      }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within an AuthProvider");
  return context;
};
