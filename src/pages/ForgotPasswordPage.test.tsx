import { beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";

const auth = { requestPasswordReset: vi.fn() };
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => auth }));

const { default: ForgotPasswordPage } = await import("./ForgotPasswordPage");

const renderPage = (state?: Record<string, unknown>) =>
  render(
    <MemoryRouter initialEntries={[{ pathname: "/forgot-password", state }]}>
      <Routes>
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/login" element={<p>The sign-in page</p>} />
      </Routes>
    </MemoryRouter>,
  );

const ask = (address: string) => {
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: address } });
  fireEvent.click(screen.getByRole("button", { name: /send reset link/i }));
};

describe("ForgotPasswordPage", () => {
  beforeEach(() => {
    cleanup();
    auth.requestPasswordReset.mockReset().mockResolvedValue({ error: null });
  });

  it("asks for the reset email for the address typed, trimmed", async () => {
    renderPage();
    ask("  rae@acme.example ");
    await screen.findByText(/check your email/i);
    expect(auth.requestPasswordReset).toHaveBeenCalledWith("rae@acme.example", undefined);
  });

  it("keeps an advisor's sign-in as the place the reset returns to", async () => {
    renderPage({ audience: "advisor" });
    ask("rae@acme.example");
    await screen.findByText(/check your email/i);
    expect(auth.requestPasswordReset).toHaveBeenCalledWith("rae@acme.example", "advisor");
  });

  // Break caught: an answer that differs for an address with no account would let anyone find out who has one. Supabase answers the same, and so does the page.
  it("says the same thing for any address, and never that one has no account", async () => {
    renderPage();
    ask("nobody@nowhere.example");
    expect(await screen.findByText(/if nobody@nowhere\.example has an account/i)).toBeInTheDocument();
    expect(screen.queryByText(/no account|not found|doesn't exist/i)).toBeNull();
  });

  it("explains a rate limit in its own words instead of Supabase's", async () => {
    auth.requestPasswordReset.mockResolvedValue({ error: Object.assign(new Error("For security purposes, you can only request this after 42 seconds."), { status: 429 }) });
    renderPage();
    ask("rae@acme.example");
    expect(await screen.findByRole("alert")).toHaveTextContent(/wait 42 seconds/i);
    expect(screen.queryByText(/check your email/i)).toBeNull();
  });

  it("lets the person send another email, and go back to sign in", async () => {
    renderPage();
    ask("rae@acme.example");
    fireEvent.click(await screen.findByRole("button", { name: /send another email/i }));
    expect(screen.getByLabelText("Email")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("link", { name: /back to sign in/i }));
    await waitFor(() => expect(screen.getByText("The sign-in page")).toBeInTheDocument());
  });

  it("points a Google or Microsoft account at its own button, since it has no password", () => {
    renderPage();
    expect(screen.getByText(/signed in with google or microsoft/i)).toBeInTheDocument();
  });
});
