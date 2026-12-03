import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
const requestPeoListing = vi.fn();
vi.mock("@/lib/peoRequestApi", async () => {
  const actual = await vi.importActual<typeof import("@/lib/peoRequestApi")>("@/lib/peoRequestApi");
  return { ...actual, requestPeoListing: (...a: unknown[]) => requestPeoListing(...a) };
});
const recalledSource = vi.fn();
vi.mock("@/data/intakeSource", async () => {
  const actual = await vi.importActual<typeof import("@/data/intakeSource")>("@/data/intakeSource");
  return { ...actual, recalledSource: () => recalledSource() };
});
// Cloudflare's widget is faked: it mounts, and its two buttons stand for the visitor passing the check and the widget failing.
const mounted = vi.fn();
vi.mock("@/components/TurnstileWidget", async () => {
  const { useEffect, useRef } = await import("react");
  const FakeTurnstileWidget = ({ siteKey, onToken, onError }: { siteKey: string; onToken: (t: string) => void; onError: () => void }) => {
    const number = useRef(0);
    useEffect(() => {
      mounted(siteKey);
      number.current = mounted.mock.calls.length;
    }, [siteKey]);
    return (
      <div>
        <button type="button" onClick={() => onToken("token-" + number.current)}>pass the check</button>
        <button type="button" onClick={onError}>fail the check</button>
      </div>
    );
  };
  return { default: FakeTurnstileWidget };
});

const { default: PeoRequestForm } = await import("./PeoRequestForm");
const { PeoRequestError } = await import("@/lib/peoRequestApi");

// The request on the public /peos page (W-6): a person at a PEO says how they want to be sent submissions. It is not an account, a listing or an agreement.
const send = () => screen.getByRole("button", { name: "Send request" }) as HTMLButtonElement;

async function fill(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText("Your name"), "Dana Reyes");
  await user.type(screen.getByLabelText("Work email"), "dana@peo.example");
  await user.type(screen.getByLabelText("Your PEO"), "Example PEO");
  await user.type(screen.getByLabelText("Your role (optional)"), "Channel manager");
  await user.type(screen.getByLabelText("How you want submissions sent (optional)"), "Email the desk");
}

beforeEach(() => {
  requestPeoListing.mockReset();
  recalledSource.mockReset();
  recalledSource.mockReturnValue(null);
  mounted.mockReset();
  vi.stubEnv("VITE_TURNSTILE_SITE_KEY", "site-key-123");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("PeoRequestForm", () => {
  // Break caught: with no site key the form is offered anyway and nobody can pass the check (or worse, the check is skipped).
  it("is not offered, and says so, when the check cannot be made", () => {
    vi.stubEnv("VITE_TURNSTILE_SITE_KEY", "");
    render(<PeoRequestForm />);
    expect(screen.getByRole("status")).toHaveTextContent("Sending a request isn't available right now");
    expect(screen.queryByRole("button", { name: "Send request" })).not.toBeInTheDocument();
  });

  // Break caught: a request goes before the visitor has passed the check.
  it("cannot be sent until the check is passed", async () => {
    const user = userEvent.setup();
    render(<PeoRequestForm />);
    await fill(user);
    expect(send()).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "pass the check" }));
    expect(send()).toBeEnabled();
  });

  // Break caught: the typed words, the source of the link or the token are not what is sent.
  it("sends what was typed, the remembered source and the token", async () => {
    const source = { referral_code: "partner-1", utm_source: null, utm_medium: null, utm_campaign: null };
    recalledSource.mockReturnValue(source);
    requestPeoListing.mockResolvedValue("taken");
    const user = userEvent.setup();
    render(<PeoRequestForm />);
    await fill(user);
    await user.click(screen.getByRole("button", { name: "pass the check" }));
    await user.click(send());
    expect(requestPeoListing).toHaveBeenCalledWith({
      name: "Dana Reyes", email: "dana@peo.example", peo: "Example PEO", role: "Channel manager", message: "Email the desk", source, token: "token-1",
    });
  });

  // Break caught: the thanks promises a listing, an agreement or an account (the page and this line say it is none of them), or promises a time.
  it("thanks the visitor, says what it is not, and promises no time", async () => {
    requestPeoListing.mockResolvedValue("taken");
    const user = userEvent.setup();
    render(<PeoRequestForm />);
    await fill(user);
    await user.click(screen.getByRole("button", { name: "pass the check" }));
    await user.click(send());
    const done = await screen.findByRole("status");
    expect(done).toHaveTextContent("Thanks. We read every request and will write to dana@peo.example.");
    expect(done).toHaveTextContent("This is not a listing, an agreement or an account.");
    expect(done.textContent).not.toMatch(/within|hours|days/i);
    expect(screen.queryByRole("button", { name: "Send request" })).not.toBeInTheDocument();
  });

  // Break caught: a busy door is read as kept, so the visitor is thanked for a request nobody will see.
  it("says to try later, and keeps the form, when the door is busy", async () => {
    requestPeoListing.mockResolvedValue("busy");
    const user = userEvent.setup();
    render(<PeoRequestForm />);
    await fill(user);
    await user.click(screen.getByRole("button", { name: "pass the check" }));
    await user.click(send());
    expect(await screen.findByRole("alert")).toHaveTextContent("Lots of requests are coming in right now. Try again in a little while.");
    expect(screen.getByLabelText("Your name")).toHaveValue("Dana Reyes");
  });

  // Break caught: the database's words for a refused field are replaced by a generic sentence, or the typed words are lost.
  it("shows a refused field's words and keeps what was typed, and needs a fresh check to try again", async () => {
    requestPeoListing.mockRejectedValue(new PeoRequestError("invalid", "Enter the name of your PEO."));
    const user = userEvent.setup();
    render(<PeoRequestForm />);
    await fill(user);
    await user.click(screen.getByRole("button", { name: "pass the check" }));
    await user.click(send());
    expect(await screen.findByRole("alert")).toHaveTextContent("Enter the name of your PEO.");
    expect(screen.getByLabelText("Your PEO")).toHaveValue("Example PEO");
    expect(send()).toBeDisabled();
    expect(mounted).toHaveBeenCalledTimes(2);
  });

  // Break caught: a widget that fails to load leaves a form that silently does nothing.
  it("says when the check could not load", async () => {
    const user = userEvent.setup();
    render(<PeoRequestForm />);
    await user.click(screen.getByRole("button", { name: "fail the check" }));
    expect(screen.getByRole("alert")).toHaveTextContent("The check couldn't load. Reload the page and try again.");
  });
});
