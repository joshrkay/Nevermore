import { beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";

const auth = {
  loading: false,
  confirmRecoveryToken: vi.fn(),
  updatePassword: vi.fn(),
  endSessionsAfterReset: vi.fn(),
};
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => auth }));
const secondFactor = { verifiedAuthenticatorId: vi.fn(), checkCode: vi.fn() };
vi.mock("@/lib/secondFactor", () => secondFactor);

const { default: ResetPasswordPage } = await import("./ResetPasswordPage");

const LoginAt = () => {
  const { state } = useLocation();
  return <p data-testid="login">{JSON.stringify(state)}</p>;
};

/** Opens the page as the email's link does: the token in the fragment. */
const openLink = (address = "/reset-password#token_hash=abc123&type=recovery") => {
  window.history.replaceState(null, "", address);
  const url = new URL(address, window.location.origin);
  return render(
    <MemoryRouter initialEntries={[url.pathname + url.search]}>
      <Routes>
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/forgot-password" element={<p>Ask for a link</p>} />
        <Route path="/login" element={<LoginAt />} />
      </Routes>
    </MemoryRouter>,
  );
};

const click = (name: RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const choose = (password: string, again = password) => {
  fireEvent.change(screen.getByLabelText("New password"), { target: { value: password } });
  fireEvent.change(screen.getByLabelText("Type it again"), { target: { value: again } });
  click(/set new password/i);
};
const verified = async () => {
  openLink();
  click(/continue/i);
  await screen.findByText(/choose a new password for/i);
};
const refused = (message: string, extra: Record<string, unknown>) => Object.assign(new Error(message), extra);

describe("ResetPasswordPage", () => {
  beforeEach(() => {
    cleanup();
    auth.loading = false;
    auth.confirmRecoveryToken.mockReset().mockResolvedValue({ error: null, email: "rae@acme.example" });
    auth.updatePassword.mockReset().mockResolvedValue({ error: null });
    auth.endSessionsAfterReset.mockReset().mockResolvedValue({ error: null });
    secondFactor.verifiedAuthenticatorId.mockReset().mockResolvedValue(null);
    secondFactor.checkCode.mockReset().mockResolvedValue("ok");
  });

  // Break caught: verifying on page load lets a mail scanner that opens the link first use the token up, and the person then finds it "already used".
  it("does not use the link up until the person clicks", () => {
    openLink();
    expect(screen.getByRole("heading", { name: /reset your password/i })).toBeInTheDocument();
    expect(auth.confirmRecoveryToken).not.toHaveBeenCalled();
  });

  it("verifies the token on the click and says whose password is being set", async () => {
    await verified();
    expect(auth.confirmRecoveryToken).toHaveBeenCalledWith("abc123");
    expect(screen.getByText("rae@acme.example")).toBeInTheDocument();
  });

  it("sets the password, ends every session, and goes to the sign-in page with a notice", async () => {
    await verified();
    choose("a-new-password");
    await waitFor(() => expect(screen.getByTestId("login")).toBeInTheDocument());
    expect(auth.updatePassword).toHaveBeenCalledWith("a-new-password");
    expect(auth.endSessionsAfterReset).toHaveBeenCalledTimes(1);
    expect(JSON.parse(screen.getByTestId("login").textContent!)).toEqual({ reason: "password_reset" });
  });

  it("keeps an advisor's reset an advisor's sign-in", async () => {
    openLink("/reset-password?audience=advisor#token_hash=abc123&type=recovery");
    click(/continue/i);
    await screen.findByText(/choose a new password for/i);
    choose("a-new-password");
    await waitFor(() => expect(screen.getByTestId("login")).toBeInTheDocument());
    expect(JSON.parse(screen.getByTestId("login").textContent!)).toEqual({ reason: "password_reset", audience: "advisor" });
  });

  it("changes nothing when the two passwords differ or the password is too short", async () => {
    await verified();
    choose("a-new-password", "another-one");
    expect(await screen.findByRole("alert")).toHaveTextContent(/don't match/i);
    choose("abc");
    // The field's own minLength may stop the form first in a browser; either way nothing is sent.
    expect(auth.updatePassword).not.toHaveBeenCalled();
  });

  it("says the server's reason when it refuses the password, and stays signed in to try another", async () => {
    auth.updatePassword.mockResolvedValue({ error: refused("New password should be different from the old password.", { code: "same_password", status: 422 }) });
    await verified();
    choose("a-new-password");
    expect(await screen.findByRole("alert")).toHaveTextContent(/different from the old password/i);
    expect(auth.endSessionsAfterReset).not.toHaveBeenCalled();
  });

  // Break caught: a reset link alone takes over an advisor's account. Supabase refuses the change from a session that has not entered the authenticator code (insufficient_aal); the page asks for it, then changes the password.
  it("asks an account with an authenticator app for its code before the password changes", async () => {
    auth.updatePassword
      .mockResolvedValueOnce({ error: refused("AAL2 session is required to update email or password when MFA is enabled.", { code: "insufficient_aal", status: 401 }) })
      .mockResolvedValueOnce({ error: null });
    secondFactor.verifiedAuthenticatorId.mockResolvedValue("factor-1");
    await verified();
    choose("a-new-password");
    const field = await screen.findByLabelText("6-digit code");
    expect(auth.endSessionsAfterReset).not.toHaveBeenCalled();
    fireEvent.change(field, { target: { value: "123 456" } });
    click(/change password/i);
    await waitFor(() => expect(screen.getByTestId("login")).toBeInTheDocument());
    expect(secondFactor.checkCode).toHaveBeenCalledWith("factor-1", "123456");
    expect(auth.updatePassword).toHaveBeenCalledTimes(2);
    expect(auth.updatePassword).toHaveBeenLastCalledWith("a-new-password");
    expect(auth.endSessionsAfterReset).toHaveBeenCalledTimes(1);
  });

  it("does not change the password on a wrong code", async () => {
    auth.updatePassword.mockResolvedValueOnce({ error: refused("AAL2 session is required", { code: "insufficient_aal", status: 401 }) });
    secondFactor.verifiedAuthenticatorId.mockResolvedValue("factor-1");
    secondFactor.checkCode.mockResolvedValue("wrong_code");
    await verified();
    choose("a-new-password");
    fireEvent.change(await screen.findByLabelText("6-digit code"), { target: { value: "000000" } });
    click(/change password/i);
    expect(await screen.findByRole("alert")).toHaveTextContent(/code didn't work/i);
    expect(auth.updatePassword).toHaveBeenCalledTimes(1);
    expect(auth.endSessionsAfterReset).not.toHaveBeenCalled();
  });

  it("offers the same button again when ending the sessions fails after the password changed", async () => {
    auth.endSessionsAfterReset.mockResolvedValueOnce({ error: new Error("offline") }).mockResolvedValueOnce({ error: null });
    await verified();
    choose("a-new-password");
    expect(await screen.findByRole("alert")).toHaveTextContent(/couldn't sign you out/i);
    click(/try again/i);
    await waitFor(() => expect(screen.getByTestId("login")).toBeInTheDocument());
    expect(auth.updatePassword).toHaveBeenCalledTimes(1);
  });

  it("tells a used or expired link in its own words and offers a new one", async () => {
    auth.confirmRecoveryToken.mockResolvedValue({ error: refused("Email link is invalid or has expired", { code: "otp_expired", status: 403 }), email: null });
    openLink();
    click(/continue/i);
    expect(await screen.findByRole("heading", { name: /this link didn't work/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("link", { name: /send a new link/i }));
    expect(await screen.findByText("Ask for a link")).toBeInTheDocument();
  });

  it("keeps the button when the server could not be reached, since the token was not spent", async () => {
    auth.confirmRecoveryToken.mockResolvedValue({ error: refused("Failed to fetch", { status: 0 }), email: null });
    openLink();
    click(/continue/i);
    expect(await screen.findByRole("alert")).toHaveTextContent(/couldn't reach the server/i);
    expect(screen.getByRole("button", { name: /continue/i })).toBeInTheDocument();
  });

  it("opened with no link, offers a new one and does nothing else", () => {
    openLink("/reset-password");
    expect(screen.getByRole("heading", { name: /nothing to reset here/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /send a new link/i })).toBeInTheDocument();
    expect(auth.confirmRecoveryToken).not.toHaveBeenCalled();
  });

  it("does not take a sign-up link for a reset link", () => {
    openLink("/reset-password#token_hash=abc123&type=email");
    expect(screen.getByRole("heading", { name: /nothing to reset here/i })).toBeInTheDocument();
  });
});
