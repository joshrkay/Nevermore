// The gate and the callback page together, under the app's real BrowserRouter: the gate's redirect
// drops the address's hash, so the callback page only knows the outcome from the address the page
// opened with (initialHref). Each case loads the modules afresh, as a page load does.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { BrowserRouter, Route, Routes } from "react-router-dom";

type TestUser = { id: string; email?: string; email_confirmed_at?: string | null };
const auth = {
  user: null as TestUser | null,
  loading: false,
  isAnonymous: false,
  confirmEmailToken: vi.fn(),
  resendConfirmation: vi.fn(),
  confirmRecoveryToken: vi.fn(),
};
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => auth }));
vi.mock("@/lib/secondFactor", () => ({ verifiedAuthenticatorId: vi.fn(), checkCode: vi.fn() }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

async function loadPage(address: string) {
  window.history.replaceState(null, "", address);
  vi.resetModules();
  const { default: AuthRedirectGate } = await import("./AuthRedirectGate");
  const { default: AuthCallbackPage } = await import("@/pages/AuthCallbackPage");
  const { default: ResetPasswordPage } = await import("@/pages/ResetPasswordPage");
  return render(
    <BrowserRouter>
      <AuthRedirectGate>
        <Routes>
          <Route path="/" element={<p>Landing page</p>} />
          <Route path="/start" element={<p>The Chamber</p>} />
          <Route path="/auth/callback" element={<AuthCallbackPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
        </Routes>
      </AuthRedirectGate>
    </BrowserRouter>,
  );
}

describe("a link result that lands outside /auth/callback", () => {
  beforeEach(() => {
    auth.user = null;
    auth.loading = false;
    auth.isAnonymous = false;
    auth.confirmEmailToken.mockReset().mockResolvedValue({ error: null, email: "pat@example.com" });
    auth.confirmRecoveryToken.mockReset().mockResolvedValue({ error: null, email: "pat@example.com" });
  });
  afterEach(() => window.history.replaceState(null, "", "/"));

  it("still explains a refused link after the gate has moved to /auth/callback without the hash", async () => {
    await loadPage("/#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired");
    expect(await screen.findByRole("heading", { name: "This link didn't work" })).toBeInTheDocument();
    expect(window.location.pathname).toBe("/auth/callback");
    expect(window.location.hash).toBe("");
    expect(screen.queryByText("Landing page")).not.toBeInTheDocument();
  });

  it("keeps a sign-up token that landed on the bare Site URL, for the click", async () => {
    await loadPage("/#token_hash=abc123&type=email");
    const button = await screen.findByRole("button", { name: "Confirm my email" });
    expect(window.location.pathname).toBe("/auth/callback");
    button.click();
    await waitFor(() => expect(auth.confirmEmailToken).toHaveBeenCalledWith("abc123", "email"));
    expect(await screen.findByText("The Chamber")).toBeInTheDocument();
  });

  // Break caught: the gate moves a reset link off the Site URL but drops its token, so the reset page opens with "Nothing to reset here".
  it("keeps a password-reset token that landed on the bare Site URL, for the click on the reset page", async () => {
    await loadPage("/#token_hash=abc123&type=recovery");
    const button = await screen.findByRole("button", { name: "Continue" });
    expect(window.location.pathname).toBe("/reset-password");
    expect(auth.confirmRecoveryToken).not.toHaveBeenCalled();
    button.click();
    await waitFor(() => expect(auth.confirmRecoveryToken).toHaveBeenCalledWith("abc123"));
  });

  it("takes a link carrying a session off /start to the callback page, which signs nobody in and drops the tokens from the address", async () => {
    const view = await loadPage("/start#access_token=a.b.c&expires_in=3600&refresh_token=r1&token_type=bearer&type=signup");
    expect(await screen.findByRole("heading", { name: "This link didn't work" })).toBeInTheDocument();
    expect(window.location.pathname).toBe("/auth/callback");
    expect(window.location.hash).toBe("");
    // The Chamber (which would start or keep a session) never opened underneath.
    expect(screen.queryByText("The Chamber")).not.toBeInTheDocument();
    view.unmount();
  });
});
