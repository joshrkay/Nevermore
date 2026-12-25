import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Send to client (D-2670, D-2671) over a faked client: when an intake is started, what is sent or shared, and what is said where there is nothing to send.

const brokerIntake = { startBrokerIntake: vi.fn(), inviteClient: vi.fn(), remindClient: vi.fn(), makeClientLink: vi.fn(), fetchIntakeInviteStatus: vi.fn() };
vi.mock("@/lib/brokerIntake", () => brokerIntake);
const getOpportunityPage = vi.fn();
vi.mock("@/lib/opportunityPageApi", () => ({ getOpportunityPage: (...a: unknown[]) => getOpportunityPage(...a) }));

const { SendToClientDialog } = await import("./SendToClientDialog");

const page = (intake: unknown = null, over: Record<string, unknown> = {}) => ({
  opportunity: { id: "o1", name: "PEO search", stage: "qualifying" }, account: { id: "a1", name: "Harborview Dental", archived: false }, intake,
  contacts: [{ id: "c1", name: "Lucia Torres", email: "lucia@harborview.example", main: true }], ...over,
});
const waiting = (over = {}) => ({ state: "waiting", email: "lucia@harborview.example", contactName: "Lucia Torres", invitedAt: new Date("2026-12-20T10:00:00Z"), lastOpenedAt: null, expiresAt: new Date("2027-01-03T10:00:00Z"), sendCount: 1, acceptedAt: null, delivery: null, ...over });
const URL_MADE = "https://acme.nevermorepeo.com/intake-invite#token=abc";
const onSent = vi.fn();
const open = () => {
  const user = userEvent.setup();
  render(<QueryClientProvider client={new QueryClient()}><SendToClientDialog firmId="f1" opportunityId="o1" onClose={vi.fn()} onSent={onSent} /></QueryClientProvider>);
  return user;
};

beforeEach(() => {
  for (const m of [getOpportunityPage, onSent, ...Object.values(brokerIntake)]) m.mockReset();
  getOpportunityPage.mockResolvedValue(page());
  brokerIntake.startBrokerIntake.mockResolvedValue({ intakeId: "i1" });
  brokerIntake.inviteClient.mockResolvedValue({ invitationId: "v1", delivery: "sent" });
  brokerIntake.fetchIntakeInviteStatus.mockResolvedValue(waiting());
  brokerIntake.makeClientLink.mockResolvedValue({ url: URL_MADE, email: "lucia@harborview.example", expiresAt: new Date("2027-01-07T10:00:00Z") });
});

describe("SendToClientDialog", () => {
  // Break caught: only looking at the dialog starts an intake.
  it("starts nothing until the agent sends, then starts the intake and emails the main contact", async () => {
    const user = open();
    expect(await screen.findByLabelText("Contact's email")).toHaveValue("lucia@harborview.example");
    expect(brokerIntake.startBrokerIntake).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Send invitation" }));
    expect(await screen.findByText("Waiting for Lucia to certify")).toBeInTheDocument();
    expect(brokerIntake.startBrokerIntake).toHaveBeenCalledWith("o1", "f1");
    expect(brokerIntake.inviteClient).toHaveBeenCalledWith({ intakeId: "i1", email: "lucia@harborview.example", name: "Lucia Torres" });
    expect(onSent).toHaveBeenCalled();
  });

  it("gives a link to share, says who it is for, and copies it", async () => {
    const user = open();
    await user.click(await screen.findByRole("button", { name: "Get a link to share" }));
    expect(await screen.findByLabelText("Link to send your client")).toHaveValue(URL_MADE);
    expect(screen.getByText(/signed in as lucia@harborview.example\.$/)).toBeInTheDocument();
    expect(brokerIntake.makeClientLink).toHaveBeenCalledWith({ intakeId: "i1", replace: false, email: "lucia@harborview.example", name: "Lucia Torres" });
    expect(brokerIntake.inviteClient).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Copy" }));
    expect(await screen.findByText("Copied.")).toBeInTheDocument();
    expect(await navigator.clipboard.readText()).toBe(URL_MADE);
  });

  // Break caught: a send that failed after the intake was started starts a second one, which the database refuses, so the agent can never send.
  it("keeps the intake it started when the send fails, and says why", async () => {
    brokerIntake.fetchIntakeInviteStatus.mockResolvedValue({ state: "none" });
    brokerIntake.inviteClient.mockRejectedValueOnce(new Error("Check the email address."));
    const user = open();
    await user.click(await screen.findByRole("button", { name: "Send invitation" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Check the email address.");
    await user.click(await screen.findByRole("button", { name: "Send invitation" }));
    await waitFor(() => expect(brokerIntake.inviteClient).toHaveBeenCalledTimes(2));
    expect(brokerIntake.startBrokerIntake).toHaveBeenCalledTimes(1);
  });

  // Break caught: the invitation's state, read while the first link is being made, says there is none; the form comes back and the link made is never shown.
  it("shows the first link even when the invitation's state is only right once it is made", async () => {
    let made = false;
    brokerIntake.fetchIntakeInviteStatus.mockImplementation(async () => (made ? waiting() : { state: "none" }));
    brokerIntake.makeClientLink.mockImplementation(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30));
      made = true;
      return { url: URL_MADE, email: "lucia@harborview.example", expiresAt: new Date("2027-01-07T10:00:00Z") };
    });
    const user = open();
    await user.click(await screen.findByRole("button", { name: "Get a link to share" }));
    expect(await screen.findByText("Waiting for Lucia to certify")).toBeInTheDocument();
    expect(screen.getByLabelText("Link to send your client")).toHaveValue(URL_MADE);
  });

  // Break caught: a second link is made as a first invitation, which the database refuses while one is waiting.
  it("replaces the link of an invitation already waiting", async () => {
    getOpportunityPage.mockResolvedValue(page({ submissionId: "i9", certifiedAt: null, startedByFirm: true }));
    const user = open();
    await user.click(await screen.findByRole("button", { name: "Get a new link to share" }));
    expect(await screen.findByLabelText("Link to send your client")).toHaveValue(URL_MADE);
    expect(brokerIntake.makeClientLink).toHaveBeenCalledWith(expect.objectContaining({ intakeId: "i9", replace: true }));
    expect(screen.getByText(/Any link sent before has stopped working/)).toBeInTheDocument();
    expect(brokerIntake.startBrokerIntake).not.toHaveBeenCalled();
  });

  // Break caught: once the client has the intake, Remind is offered and the database refuses it: there is no link left to replace.
  it("offers the portal's address, not another invitation, once the client has opened the intake", async () => {
    getOpportunityPage.mockResolvedValue(page({ submissionId: "i9", certifiedAt: null, startedByFirm: true }));
    brokerIntake.fetchIntakeInviteStatus.mockResolvedValue(waiting({ state: "accepted", acceptedAt: new Date("2026-12-21T10:00:00Z") }));
    open();
    expect(await screen.findByLabelText("Their client portal")).toHaveValue(`${window.location.origin}/client`);
    expect(screen.queryByRole("button", { name: "Remind" })).not.toBeInTheDocument();
  });

  it.each([
    ["signed", { submissionId: "i9", certifiedAt: "2026-12-01T10:00:00Z", startedByFirm: true }, /already signed this intake/],
    ["the client's own", { submissionId: "i9", certifiedAt: null, startedByFirm: false }, /started this intake themselves/],
  ])("sends nothing for an intake that is %s, and says why", async (_, intake, words) => {
    getOpportunityPage.mockResolvedValue(page(intake));
    open();
    expect(await screen.findByText(words)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Send invitation" })).not.toBeInTheDocument();
  });
});
