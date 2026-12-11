import { beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";

const auth = { user: null as { id: string; email: string } | null, loading: false, isAnonymous: false };
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => auth }));
const startBrokerSignIn = vi.fn();
vi.mock("@/lib/brokerAuth", () => ({ startBrokerSignIn: (...a: unknown[]) => startBrokerSignIn(...a) }));
const recordFirmSource = vi.fn();
vi.mock("@/lib/signupSourceApi", () => ({ recordFirmSource: (...a: unknown[]) => recordFirmSource(...a) }));
const recalledSource = vi.fn();
vi.mock("@/data/intakeSource", () => ({ recalledSource: () => recalledSource() }));
const signUpFirm = vi.fn();
vi.mock("@/lib/firmApi", () => ({ signUpFirm: (...a: unknown[]) => signUpFirm(...a) }));

const { default: SignUpFirmPage } = await import("./SignUpFirmPage");

// Stands in for the sign-in page: shows where it was sent from and why.
const SignIn = () => {
  const state = useLocation().state as { from?: { pathname: string }; reason?: string } | null;
  return <p>Sign in page, back to {state?.from?.pathname}, {state?.reason}</p>;
};

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={["/firms/new"]}>
      <Routes>
        <Route path="/firms/new" element={<SignUpFirmPage />} />
        <Route path="/login" element={<SignIn />} />
      </Routes>
    </MemoryRouter>,
  );

const fill = (name: string, address: string) => {
  fireEvent.change(screen.getByLabelText("Firm name"), { target: { value: name } });
  fireEvent.change(screen.getByLabelText("Firm address"), { target: { value: address } });
};

// A person signs their firm up here (story CRM-P1.1). The database applies every rule; the page shows what it said.
describe("SignUpFirmPage", () => {
  beforeEach(() => {
    cleanup();
    auth.user = { id: "u1", email: "founder@example.test" };
    auth.loading = false;
    auth.isAnonymous = false;
    signUpFirm.mockReset().mockResolvedValue("firm-1");
    recordFirmSource.mockReset().mockResolvedValue(true);
    recalledSource.mockReset().mockReturnValue(null);
  });

  // Catches: a broker who has to leave the page to find a sign-in, or who is offered only the email route and so never sees that Google and Microsoft exist (W-3).
  it("offers a signed-out visitor both ways to make an account, side by side, with no form yet", () => {
    auth.user = null;
    renderPage();
    expect(screen.getByRole("heading", { name: "Sign up your firm" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Continue with Google" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Continue with Microsoft" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Use an email instead" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Firm name")).not.toBeInTheDocument();
  });

  // Catches: the email route used to be the only one and must still bring the person back to this form.
  it("sends the email route to the sign-in page and brings the person back here", () => {
    auth.user = null;
    renderPage();
    fireEvent.click(screen.getByRole("link", { name: "Use an email instead" }));
    expect(screen.getByText("Sign in page, back to /firms/new, account_needed")).toBeInTheDocument();
  });

  // Catches: a broker who chooses Google or Microsoft being returned to Home, not this form (W-3), or the choice being lost.
  it("starts Google or Microsoft with this form as the place to come back to", async () => {
    auth.user = null;
    startBrokerSignIn.mockReset().mockResolvedValue(undefined);
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Continue with Microsoft" }));
    await waitFor(() => expect(startBrokerSignIn).toHaveBeenCalledWith("microsoft", "/firms/new"));
    // The browser leaves for the provider, so the buttons stay off; a second visit starts afresh.
    cleanup();
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Continue with Google" }));
    await waitFor(() => expect(startBrokerSignIn).toHaveBeenCalledWith("google", "/firms/new"));
  });

  // Catches: a refused start leaves the buttons disabled for good, or fails silently.
  it("says so and frees the buttons when the sign-in cannot start", async () => {
    auth.user = null;
    startBrokerSignIn.mockReset().mockRejectedValue(new Error("no"));
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Continue with Google" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("We couldn't start signing in with Google. Try again in a minute.");
    expect(screen.getByRole("button", { name: "Continue with Google" })).toBeEnabled();
  });

  // Catches: the page promises something the choice does not give: the email route cannot connect a mailbox, and it must say so, as the spec requires.
  it("says plainly what each route gives, and that a mailbox can be connected later", () => {
    auth.user = null;
    renderPage();
    expect(screen.getByText(/lets Nevermore send submissions from your own address/)).toBeInTheDocument();
    expect(screen.getByText(/connect a mailbox later/)).toBeInTheDocument();
  });

  it("does not take a guest session for an account", () => {
    auth.isAnonymous = true;
    renderPage();
    expect(screen.getByRole("button", { name: "Continue with Google" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Firm name")).not.toBeInTheDocument();
  });

  it("shows nothing while it is not yet known who is signed in", () => {
    auth.user = null;
    auth.loading = true;
    renderPage();
    expect(screen.queryByText(/^Sign in page/)).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Firm name")).not.toBeInTheDocument();
  });

  it("asks for the firm's name and its address, and shows where the address will be", () => {
    renderPage();
    expect(screen.getByLabelText("Firm name")).toBeInTheDocument();
    expect(screen.getByLabelText("Firm address")).toBeInTheDocument();
    expect(screen.getByText(".nevermorepeo.com")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sign up your firm" })).toBeDisabled();
  });

  it("suggests the address from the name as it is typed, so the firm's login is <name>.nevermorepeo.com", () => {
    renderPage();
    fireEvent.change(screen.getByLabelText("Firm name"), { target: { value: "Fresh Benefits" } });
    expect(screen.getByLabelText("Firm address")).toHaveValue("fresh-benefits");
  });

  it("stops following the name once the person has typed their own address", () => {
    renderPage();
    fireEvent.change(screen.getByLabelText("Firm name"), { target: { value: "Fresh" } });
    fireEvent.change(screen.getByLabelText("Firm address"), { target: { value: "fresh-pay" } });
    fireEvent.change(screen.getByLabelText("Firm name"), { target: { value: "Fresh Benefits" } });
    expect(screen.getByLabelText("Firm address")).toHaveValue("fresh-pay");
  });

  it("says who the owner will be, and that approval is needed before anything is sent to a PEO", () => {
    renderPage();
    expect(screen.getByText(/You'll be the firm's owner, signed in as founder@example\.test/)).toBeInTheDocument();
    expect(screen.getByText(/can't send to a PEO until a Nevermore admin approves it/)).toBeInTheDocument();
  });

  it("signs the firm up with what was typed, and then says it is waiting for approval and where it is", async () => {
    renderPage();
    fill("Fresh Benefits", "Fresh-Benefits");
    fireEvent.click(screen.getByRole("button", { name: "Sign up your firm" }));
    await waitFor(() => expect(signUpFirm).toHaveBeenCalledWith("Fresh Benefits", "Fresh-Benefits"));
    expect(await screen.findByRole("heading", { name: "Fresh Benefits is set up" })).toBeInTheDocument();
    expect(screen.getByText(/waiting for approval/)).toBeInTheDocument();
    // The address is on the site the page is served from: <address>.localhost here, as in development.
    const { protocol, port } = window.location;
    const local = `${protocol}//fresh-benefits.localhost${port ? `:${port}` : ""}`;
    expect(screen.getByRole("link", { name: local })).toHaveAttribute("href", local);
    expect(screen.getByText(/Sign in there/)).toBeInTheDocument();
  });

  // Catches: a partner's link brings a firm in and nobody can tell afterwards (W-7), or the source is sent for another firm.
  it("keeps the source of the link the person came by on the firm just signed up", async () => {
    const source = { referral_code: "partner-one", utm_source: null, utm_medium: null, utm_campaign: "dec-launch" };
    recalledSource.mockReturnValue(source);
    renderPage();
    fill("Fresh Benefits", "Fresh-Benefits");
    fireEvent.click(screen.getByRole("button", { name: "Sign up your firm" }));
    await screen.findByRole("heading", { name: "Fresh Benefits is set up" });
    expect(recordFirmSource).toHaveBeenCalledWith("firm-1", source);
  });

  // Catches: a source that cannot be kept holds the broker on the form, or hides that the firm was made.
  it("still says the firm is set up when its source could not be kept", async () => {
    recalledSource.mockReturnValue({ referral_code: "partner-one", utm_source: null, utm_medium: null, utm_campaign: null });
    recordFirmSource.mockResolvedValue(false);
    renderPage();
    fill("Fresh Benefits", "Fresh-Benefits");
    fireEvent.click(screen.getByRole("button", { name: "Sign up your firm" }));
    expect(await screen.findByRole("heading", { name: "Fresh Benefits is set up" })).toBeInTheDocument();
  });

  // Catches: a source recorded for a sign-up the database refused.
  it("records nothing when the firm was not made", async () => {
    recalledSource.mockReturnValue({ referral_code: "partner-one", utm_source: null, utm_medium: null, utm_campaign: null });
    signUpFirm.mockRejectedValue(new Error("That address is taken. Choose another."));
    renderPage();
    fill("Fresh Benefits", "Fresh-Benefits");
    fireEvent.click(screen.getByRole("button", { name: "Sign up your firm" }));
    await screen.findByRole("alert");
    expect(recordFirmSource).not.toHaveBeenCalled();
  });

  // Catches: a broker finishes sign-up with no idea what to do next, or why a second sign-in is asked of them (W-4; sessions are per firm address, ADR 0015 and 0016).
  it("says what happens next: sign in at the firm's address, then the first things to do, in order", async () => {
    renderPage();
    fill("Fresh Benefits", "Fresh-Benefits");
    fireEvent.click(screen.getByRole("button", { name: "Sign up your firm" }));
    await screen.findByRole("heading", { name: "Fresh Benefits is set up" });
    const steps = within(screen.getByRole("list", { name: "What to do next" })).getAllByRole("listitem");
    expect(steps).toHaveLength(5);
    expect(steps[0]).toHaveTextContent("Sign in at your firm's address");
    expect(steps[0]).toHaveTextContent("Each firm has its own address");
    expect(steps[1]).toHaveTextContent("Connect your mailbox");
    expect(steps[2]).toHaveTextContent("Invite a colleague");
    expect(steps[3]).toHaveTextContent("Start a first quote");
    expect(steps[4]).toHaveTextContent("Import your contacts");
  });

  // Catches: the one button on the page does not go to the firm's address, so the broker is stranded on the bare domain, signed out there.
  it("makes the firm's address a button that opens it, signed in with the same email", async () => {
    renderPage();
    fill("Fresh Benefits", "Fresh-Benefits");
    fireEvent.click(screen.getByRole("button", { name: "Sign up your firm" }));
    await screen.findByRole("heading", { name: "Fresh Benefits is set up" });
    const { protocol, port } = window.location;
    const local = `${protocol}//fresh-benefits.localhost${port ? `:${port}` : ""}`;
    expect(screen.getByRole("link", { name: "Go to your firm" })).toHaveAttribute("href", local);
    expect(screen.getByText(/founder@example.test/)).toBeInTheDocument();
  });

  // Catches: a promised approval time Nevermore has not set, or a claim that approval is automatic.
  it("says what approval means and who does it, and promises no time", async () => {
    renderPage();
    fill("Fresh Benefits", "Fresh-Benefits");
    fireEvent.click(screen.getByRole("button", { name: "Sign up your firm" }));
    await screen.findByRole("heading", { name: "Fresh Benefits is set up" });
    const approval = screen.getByRole("region", { name: "About approval" });
    expect(approval).toHaveTextContent("A Nevermore admin checks the firm's name and address");
    expect(approval).toHaveTextContent("Until it is approved the firm can't send to a PEO");
    expect(approval).not.toHaveTextContent(/\b(hours?|days?|minutes?|instantly|immediately|within)\b/i);
  });

  it("on the site's own domain, the firm's address is <address>.nevermorepeo.com", async () => {
    const original = window.location;
    Object.defineProperty(window, "location", { value: { ...original, hostname: "nevermorepeo.com", protocol: "https:", port: "" }, configurable: true });
    try {
      renderPage();
      fill("Fresh Benefits", "Fresh-Benefits");
      fireEvent.click(screen.getByRole("button", { name: "Sign up your firm" }));
      const link = await screen.findByRole("link", { name: "https://fresh-benefits.nevermorepeo.com" });
      expect(link).toHaveAttribute("href", "https://fresh-benefits.nevermorepeo.com");
    } finally {
      Object.defineProperty(window, "location", { value: original, configurable: true });
    }
  });

  it("shows the reason when the database refuses, and keeps what was typed", async () => {
    signUpFirm.mockRejectedValue(new Error("That address is taken. Choose another."));
    renderPage();
    fill("Fresh Benefits", "taken");
    fireEvent.click(screen.getByRole("button", { name: "Sign up your firm" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("That address is taken. Choose another.");
    expect(screen.getByLabelText("Firm name")).toHaveValue("Fresh Benefits");
    expect(screen.getByLabelText("Firm address")).toHaveValue("taken");
    expect(screen.getByRole("button", { name: "Sign up your firm" })).toBeEnabled();
  });

  it("does not send twice while the first is on its way", async () => {
    let finish: (id: string) => void = () => {};
    signUpFirm.mockReturnValue(new Promise<string>((resolve) => { finish = resolve; }));
    renderPage();
    fill("Fresh Benefits", "fresh-benefits");
    const button = screen.getByRole("button", { name: "Sign up your firm" });
    fireEvent.click(button);
    expect(button).toBeDisabled();
    fireEvent.click(button);
    finish("firm-1");
    await screen.findByRole("heading", { name: "Fresh Benefits is set up" });
    expect(signUpFirm).toHaveBeenCalledTimes(1);
  });

  it("does not send twice when the form is submitted again by the keyboard while the first is on its way", async () => {
    let finish: (id: string) => void = () => {};
    signUpFirm.mockReturnValue(new Promise<string>((resolve) => { finish = resolve; }));
    renderPage();
    fill("Fresh Benefits", "fresh-benefits");
    const form = screen.getByRole("form", { name: "Sign up your firm" });
    fireEvent.submit(form);
    fireEvent.submit(form);
    finish("firm-1");
    await screen.findByRole("heading", { name: "Fresh Benefits is set up" });
    expect(signUpFirm).toHaveBeenCalledTimes(1);
  });

  it("names the firm without the spaces around what was typed", async () => {
    renderPage();
    fill("  Fresh Benefits  ", "fresh-benefits");
    fireEvent.click(screen.getByRole("button", { name: "Sign up your firm" }));
    await screen.findByText(/waiting for approval/);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Fresh Benefits is set up");
  });
});
