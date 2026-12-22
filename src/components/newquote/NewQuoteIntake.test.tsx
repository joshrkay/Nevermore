import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

// New quote step 2, the intake with Lenore (CRM-Q2.2, slice 5.5; D-1870..D-1879), and step 3's waiting line (CRM-Q2.4's first AC). The chamber and the submission page are tested on their own;
// here they are stand-ins that show what New quote gave them. The database is faked at its API modules.
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const getOpportunityPage = vi.fn();
vi.mock("@/lib/opportunityPageApi", async () => ({ ...(await vi.importActual<object>("@/lib/opportunityPageApi")), getOpportunityPage: (...a: unknown[]) => getOpportunityPage(...a) }));
const brokerIntake = {
  startBrokerIntake: vi.fn(), inviteClient: vi.fn(), remindClient: vi.fn(), fetchIntakeInviteStatus: vi.fn(), fetchAccountCertifiedAnswers: vi.fn(), startBrokerIntakeFromCertified: vi.fn(),
};
vi.mock("@/lib/brokerIntake", async () => ({ ...(await vi.importActual<object>("@/lib/brokerIntake")), ...brokerIntake }));
vi.mock("@/pages/ChamberPage", () => ({
  default: ({ intakeId, embedded }: { intakeId?: string; embedded?: boolean }) => <div data-testid="chamber">{`${intakeId ?? "none"}|${embedded ? "embedded" : "page"}`}</div>,
}));
vi.mock("@/pages/advisor/AdvisorSubmissionPage", () => ({ default: () => <div data-testid="submission-page" /> }));

const { NewQuoteDialog } = await import("./NewQuoteDialog");

const onClose = vi.fn();
const page = (over: Record<string, unknown> = {}) => ({
  opportunity: { id: "o1", name: "January 2028 PEO search", stage: "qualifying", submissionId: null },
  account: { id: "a1", name: "Harborview Dental Group", archived: false },
  owner: null,
  mainContact: { id: "c1", name: "Lucia Torres" },
  canChange: true,
  canAdd: true,
  quotes: [],
  intake: null,
  contacts: [{ id: "c1", name: "Lucia Torres", title: null, email: "lucia@harborview.example", phone: null, main: true, fillsInIntake: false }],
  ...over,
});
const draftIntake = (over: Record<string, unknown> = {}) => ({
  submissionId: "i1", fileId: null, pipelineStatus: "draft", certifiedBy: null, certifiedAt: null, version: null, censusSize: null, answered: 3, prospectName: null,
  openItems: { count: 2, firstLabel: null, firstField: null }, ...over,
});

const open = async () => {
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <NewQuoteDialog firmId="f1" person="Dana Reyes" opportunityId="o1" onClose={onClose} onContinue={vi.fn()} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  const dialog = await screen.findByRole("dialog", { name: "New quote" });
  return { user, dialog };
};

beforeEach(() => {
  for (const m of [getOpportunityPage, onClose, ...Object.values(brokerIntake)]) m.mockReset();
  brokerIntake.fetchIntakeInviteStatus.mockResolvedValue({ state: "none" });
  brokerIntake.fetchAccountCertifiedAnswers.mockResolvedValue([]);
});

describe("New quote step 2 starts the intake (CRM-Q2.2, D-1872)", () => {
  // Break caught: an opportunity with no intake shows only its saved summary, so the agent has no way to begin the intake from New quote and must leave for /start.
  it("starts the opportunity's intake from Start the intake", async () => {
    getOpportunityPage.mockResolvedValue(page());
    brokerIntake.startBrokerIntake.mockResolvedValue({ intakeId: "i1" });
    const { user, dialog } = await open();
    await user.click(await within(dialog).findByRole("button", { name: "Start the intake" }));
    expect(brokerIntake.startBrokerIntake).toHaveBeenCalledWith("o1", "f1");
  });

  // Break caught: a refused start (a lost opportunity, an archived account, a closing firm) did nothing on screen: the promise had no catch, so the agent pressed
  // again and again with no word of why (#242).
  it("says why a start was refused, and starts nothing twice while one is on its way", async () => {
    getOpportunityPage.mockResolvedValue(page());
    brokerIntake.startBrokerIntake.mockRejectedValue(new Error("This opportunity was marked lost. Reopen it before starting a quote."));
    const { user, dialog } = await open();
    await user.click(await within(dialog).findByRole("button", { name: "Start the intake" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("This opportunity was marked lost. Reopen it before starting a quote.");
    expect(within(dialog).getByRole("button", { name: "Start the intake" })).toBeEnabled();
    expect(within(dialog).queryByTestId("chamber")).not.toBeInTheDocument();
  });

  // Break caught: after the intake is made the dialog still shows "Start the intake" (the opportunity is not read again), or opens nothing, so the agent sees no Lenore and no tabs.
  it("then opens the chamber for that intake, inside the dialog", async () => {
    getOpportunityPage.mockResolvedValueOnce(page()).mockResolvedValue(page({ intake: draftIntake() }));
    brokerIntake.startBrokerIntake.mockResolvedValue({ intakeId: "i1" });
    const { user, dialog } = await open();
    await user.click(await within(dialog).findByRole("button", { name: "Start the intake" }));
    expect(await within(dialog).findByTestId("chamber")).toHaveTextContent("i1|embedded");
    expect(within(dialog).queryByRole("button", { name: "Start the intake" })).not.toBeInTheDocument();
  });
});

describe("Start from last year's certified answers (D-441, #242)", () => {
  const certified = (over: Record<string, unknown> = {}) => ({ line: "peo", fileId: "EAA-2026-0301", version: 2, certifiedAt: "2026-03-01T10:00:00Z", opportunityName: "2026 PEO search", ...over });

  // Break caught: the agent re-enters a whole intake the employer certified last year, or is offered a start that can only be refused.
  it("is offered where the account holds answers certified for the same line, naming which, and starts from them", async () => {
    getOpportunityPage.mockResolvedValueOnce(page()).mockResolvedValue(page({ intake: draftIntake() }));
    brokerIntake.fetchAccountCertifiedAnswers.mockResolvedValue([certified(), certified({ line: "workers_comp", fileId: "EAA-2026-0400" })]);
    brokerIntake.startBrokerIntakeFromCertified.mockResolvedValue({ intakeId: "i1", answers: 12 });
    const { user, dialog } = await open();
    const start = await within(dialog).findByRole("button", { name: "Start from last year's certified answers" });
    expect(brokerIntake.fetchAccountCertifiedAnswers).toHaveBeenCalledWith("f1", "a1");
    expect(within(dialog).getByText(/The answers certified for 2026 PEO search \(EAA-2026-0301, version 2, Mar 1, 2026\)/)).toBeInTheDocument();
    expect(within(dialog).getByText(/Never the FEIN, the census or the owners\./)).toBeInTheDocument();
    await user.click(start);
    expect(brokerIntake.startBrokerIntakeFromCertified).toHaveBeenCalledWith("o1", "f1");
    expect(brokerIntake.startBrokerIntake).not.toHaveBeenCalled();
    expect(await within(dialog).findByTestId("chamber")).toHaveTextContent("i1|embedded");
  });

  // Break caught: a workers' comp search offered a PEO search's answers (a different intake, ADR 0029), or the offer shown where nothing was certified.
  it("is not offered for answers certified for another line, or where nothing is certified", async () => {
    getOpportunityPage.mockResolvedValue(page({ opportunity: { id: "o1", name: "2027 workers' comp search", stage: "qualifying", submissionId: null, line: "workers_comp" } }));
    brokerIntake.fetchAccountCertifiedAnswers.mockResolvedValue([certified()]);
    const { dialog } = await open();
    await within(dialog).findByRole("button", { name: "Start the intake" });
    await waitFor(() => expect(brokerIntake.fetchAccountCertifiedAnswers).toHaveBeenCalled());
    expect(within(dialog).queryByRole("button", { name: /certified answers/ })).not.toBeInTheDocument();
  });

  // Break caught: a failed check for certified answers hides the plain start too, or shows a button whose start can only fail.
  it("offers the plain start alone when the check for certified answers fails", async () => {
    getOpportunityPage.mockResolvedValue(page());
    brokerIntake.fetchAccountCertifiedAnswers.mockRejectedValue(new Error("down"));
    const { dialog } = await open();
    expect(await within(dialog).findByRole("button", { name: "Start the intake" })).toBeEnabled();
    await waitFor(() => expect(brokerIntake.fetchAccountCertifiedAnswers).toHaveBeenCalled());
    expect(within(dialog).queryByRole("button", { name: /certified answers/ })).not.toBeInTheDocument();
  });

  // Break caught: a start refused because the certification was superseded meanwhile (P0002) reads as a failure to try again, which can never succeed.
  it("says the database's words when there is nothing to start from after all", async () => {
    getOpportunityPage.mockResolvedValue(page());
    brokerIntake.fetchAccountCertifiedAnswers.mockResolvedValue([certified()]);
    brokerIntake.startBrokerIntakeFromCertified.mockRejectedValue(new Error("No earlier opportunity on this account has certified answers to start from."));
    const { user, dialog } = await open();
    await user.click(await within(dialog).findByRole("button", { name: "Start from last year's certified answers" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("No earlier opportunity on this account has certified answers to start from.");
  });
});

describe("A certified intake is past step 2 (CRM-Q2.2, D-1872)", () => {
  // Break caught: once the employer has certified, the dialog still draws Lenore and the invitation over an intake that is finished, so the agent could invite again or edit what is certified.
  it("draws no chamber and no invitation once the intake is certified", async () => {
    getOpportunityPage.mockResolvedValue(page({ intake: draftIntake({ certifiedAt: new Date("2026-11-17T10:00:00Z"), certifiedBy: "Lucia Torres", pipelineStatus: "certified" }) }));
    const { dialog } = await open();
    await within(dialog).findByText("Harborview Dental Group");
    expect(within(dialog).queryByTestId("chamber")).not.toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: /^Invite/ })).not.toBeInTheDocument();
    expect(brokerIntake.fetchIntakeInviteStatus).not.toHaveBeenCalled();
    expect(dialog).not.toHaveClass("max-w-[95vw]");
  });
});

describe("The room the intake gets (CRM-Q2.2, D-1872)", () => {
  // Break caught: Lenore and the ten tabs are squeezed into the account step's narrow dialog (max-w-2xl), so the two sides of the intake cannot sit side by side.
  it("widens the dialog while the chamber is open, and keeps the narrow one for the summary", async () => {
    getOpportunityPage.mockResolvedValue(page());
    const { dialog } = await open();
    await within(dialog).findByRole("button", { name: "Start the intake" });
    expect(dialog).toHaveClass("max-w-2xl");
    getOpportunityPage.mockResolvedValue(page({ intake: draftIntake() }));
    brokerIntake.startBrokerIntake.mockResolvedValue({ intakeId: "i1" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Start the intake" }));
    await within(dialog).findByTestId("chamber");
    expect(dialog).toHaveClass("max-w-[95vw]", "h-[90vh]");
    expect(dialog).not.toHaveClass("max-w-2xl");
  });
});

describe("Invite the contact (CRM-Q2.2, D-1873, D-1909)", () => {
  // Break caught: the agent can type answers but has no way to hand the intake to the contact from New quote, or the invitation goes to an address typed nowhere (the contact's own is the default).
  it("sends the invitation to the contact's email, which the form offers", async () => {
    getOpportunityPage.mockResolvedValue(page({ intake: draftIntake() }));
    brokerIntake.inviteClient.mockResolvedValue({ invitationId: "inv1", delivery: "sent" });
    const { user, dialog } = await open();
    await user.click(await within(dialog).findByRole("button", { name: "Invite Lucia" }));
    expect(within(dialog).getByLabelText("Contact's email")).toHaveValue("lucia@harborview.example");
    await user.click(within(dialog).getByRole("button", { name: "Send invitation" }));
    expect(brokerIntake.inviteClient).toHaveBeenCalledWith({ intakeId: "i1", email: "lucia@harborview.example", name: "Lucia Torres" });
  });

  // Break caught: a double click sends the contact two emails, and the second link stops the first from working.
  it("sends one invitation however often Send invitation is clicked while it is on its way", async () => {
    getOpportunityPage.mockResolvedValue(page({ intake: draftIntake() }));
    brokerIntake.inviteClient.mockReturnValue(new Promise(() => undefined));
    const { user, dialog } = await open();
    await user.click(await within(dialog).findByRole("button", { name: "Invite Lucia" }));
    await user.dblClick(within(dialog).getByRole("button", { name: "Send invitation" }));
    expect(brokerIntake.inviteClient).toHaveBeenCalledTimes(1);
    expect(within(dialog).getByRole("button", { name: "Send invitation" })).toBeDisabled();
  });

  // Break caught: two buttons for one invitation (D-1909): "The contact does it all" promised a hand-over where the broker steps back, but sent the same link as the other, so the agent could not tell what
  // either would do. One button, named for the person it invites, that shows where the invitation goes and sends nothing until Send invitation.
  it("has one invitation button, named for the contact, and sends nothing until Send invitation is pressed", async () => {
    getOpportunityPage.mockResolvedValue(page({ intake: draftIntake({ answered: 0 }) }));
    brokerIntake.inviteClient.mockResolvedValue({ invitationId: "inv1", delivery: "sent" });
    const { user, dialog } = await open();
    expect(await within(dialog).findAllByRole("button", { name: /^Invite/ })).toHaveLength(1);
    expect(within(dialog).queryByRole("button", { name: "The contact does it all" })).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Invite Lucia" }));
    expect(brokerIntake.inviteClient).not.toHaveBeenCalled();
    expect(within(dialog).getByLabelText("Contact's email")).toHaveValue("lucia@harborview.example");
  });

  // Break caught: a contact with no name leaves the button reading "Invite undefined", or no button at all.
  it("is named Invite the contact when the main contact has no name to use", async () => {
    getOpportunityPage.mockResolvedValue(page({ intake: draftIntake(), mainContact: null, contacts: [] }));
    const { dialog } = await open();
    expect(await within(dialog).findByRole("button", { name: "Invite the contact" })).toBeInTheDocument();
  });

  // Break caught: an invitation for a contact with no email sends to a blank address (the database refuses it in words the agent never sees) instead of asking for the address.
  it("asks for the email first when the main contact has none", async () => {
    getOpportunityPage.mockResolvedValue(page({ intake: draftIntake(), contacts: [{ id: "c1", name: "Lucia Torres", title: null, email: null, phone: "555-0100", main: true, fillsInIntake: false }] }));
    const { user, dialog } = await open();
    await user.click(await within(dialog).findByRole("button", { name: "Invite Lucia" }));
    expect(brokerIntake.inviteClient).not.toHaveBeenCalled();
    expect(within(dialog).getByLabelText("Contact's email")).toHaveValue("");
  });
});

const waiting = (over: Record<string, unknown> = {}) => ({
  state: "waiting", email: "lucia@harborview.example", contactName: "Lucia Torres", invitedAt: new Date("2026-11-14T12:00:00Z"), lastOpenedAt: null,
  expiresAt: new Date("2026-11-28T12:00:00Z"), sendCount: 1, acceptedAt: null, delivery: "sent", ...over,
});

describe("Step 3 before the employer certifies: waiting (CRM-Q2.4, D-1771, D-1874)", () => {
  // Break caught: an invited intake shows the invite buttons again, or says nothing of who the quote waits for and since when, so the agent cannot tell whether to chase.
  it("reads Waiting for the contact to certify, with when they were invited and that they have not opened it", async () => {
    getOpportunityPage.mockResolvedValue(page({ intake: draftIntake() }));
    brokerIntake.fetchIntakeInviteStatus.mockResolvedValue(waiting());
    const { dialog } = await open();
    expect(await within(dialog).findByText("Waiting for Lucia to certify")).toBeInTheDocument();
    expect(within(dialog).getByText(/Invited Nov 1[34], 2026/)).toBeInTheDocument();
    expect(within(dialog).getByText(/Not opened yet/)).toBeInTheDocument();
    expect(brokerIntake.fetchIntakeInviteStatus).toHaveBeenCalledWith("i1");
    expect(within(dialog).queryByRole("button", { name: /^Invite/ })).not.toBeInTheDocument();
  });

  // Break caught: the line always says "Not opened yet", so an agent chases a contact who has already opened the link.
  it("says when the contact last opened it", async () => {
    getOpportunityPage.mockResolvedValue(page({ intake: draftIntake() }));
    brokerIntake.fetchIntakeInviteStatus.mockResolvedValue(waiting({ lastOpenedAt: new Date("2026-11-16T12:00:00Z") }));
    const { dialog } = await open();
    expect(await within(dialog).findByText(/Last opened Nov 1[67], 2026/)).toBeInTheDocument();
    expect(within(dialog).queryByText(/Not opened yet/)).not.toBeInTheDocument();
  });

  // Break caught: the invite buttons show for a moment before the invitation's state is read, so an agent clicks an invitation again for an intake already invited (the database refuses it, but the agent is left confused).
  it("offers no invitation until it has read whether one was sent", async () => {
    getOpportunityPage.mockResolvedValue(page({ intake: draftIntake() }));
    brokerIntake.fetchIntakeInviteStatus.mockReturnValue(new Promise(() => undefined));
    const { dialog } = await open();
    await within(dialog).findByTestId("chamber");
    expect(within(dialog).queryByRole("button", { name: /^Invite/ })).not.toBeInTheDocument();
  });
});

describe("After the invitation is sent (CRM-Q2.2, CRM-Q2.4, D-1874)", () => {
  // Break caught: after inviting, the dialog keeps offering to invite (the state is not read again), so the agent can't see that the quote now waits for the contact.
  it("turns the invitation into the waiting line", async () => {
    getOpportunityPage.mockResolvedValue(page({ intake: draftIntake() }));
    brokerIntake.fetchIntakeInviteStatus.mockResolvedValueOnce({ state: "none" }).mockResolvedValue(waiting());
    brokerIntake.inviteClient.mockResolvedValue({ invitationId: "inv1", delivery: "sent" });
    const { user, dialog } = await open();
    await user.click(await within(dialog).findByRole("button", { name: "Invite Lucia" }));
    await user.click(within(dialog).getByRole("button", { name: "Send invitation" }));
    expect(await within(dialog).findByText("Waiting for Lucia to certify")).toBeInTheDocument();
  });
});

describe("When the invitation is refused (CRM-Q2.2, D-1874)", () => {
  // Break caught: a refused invitation (a bad address, a closing firm) does nothing the agent can see: the database's words are lost and the button seems dead.
  it("shows the reason in the words it was given, and keeps the form", async () => {
    getOpportunityPage.mockResolvedValue(page({ intake: draftIntake() }));
    brokerIntake.inviteClient.mockRejectedValue(new Error("Check the email address"));
    const { user, dialog } = await open();
    await user.click(await within(dialog).findByRole("button", { name: "Invite Lucia" }));
    await user.click(within(dialog).getByRole("button", { name: "Send invitation" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Check the email address");
    expect(within(dialog).getByLabelText("Contact's email")).toBeInTheDocument();
  });
});

describe("The waiting line when the link did not reach or has lapsed (CRM-Q2.4, D-1874)", () => {
  // Break caught: an invitation whose email failed to send reads as a normal wait, so the agent waits for a contact who never got the link.
  it("says the email did not go out, so Remind is the next step", async () => {
    getOpportunityPage.mockResolvedValue(page({ intake: draftIntake() }));
    brokerIntake.fetchIntakeInviteStatus.mockResolvedValue(waiting({ delivery: "failed" }));
    const { dialog } = await open();
    expect(await within(dialog).findByText("The email didn't go out. Remind sends it again.")).toBeInTheDocument();
  });
});

describe("The waiting line when the link has lapsed (CRM-Q2.4, D-1874)", () => {
  // Break caught: a link past its 14 days reads as a live wait, so the agent waits on a link that no longer opens instead of pressing Remind.
  it("says the link expired, and Remind sends a new one", async () => {
    getOpportunityPage.mockResolvedValue(page({ intake: draftIntake() }));
    brokerIntake.fetchIntakeInviteStatus.mockResolvedValue(waiting({ state: "expired" }));
    const { dialog } = await open();
    expect(await within(dialog).findByText(/The link expired Nov 2[78], 2026, .*\. Remind sends a new one\./)).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Remind" })).toBeInTheDocument();
  });
});

describe("Remind (CRM-Q2.4, D-1711, D-1874)", () => {
  // Break caught: the waiting line has no way to chase the contact from New quote, or Remind sends a first invitation (to a typed address) instead of the fresh link that replaces the old one.
  it("sends a fresh link for the intake and says so, then reads the state again", async () => {
    getOpportunityPage.mockResolvedValue(page({ intake: draftIntake() }));
    brokerIntake.fetchIntakeInviteStatus.mockResolvedValueOnce(waiting()).mockResolvedValue(waiting({ sendCount: 2 }));
    brokerIntake.remindClient.mockResolvedValue({ invitationId: "inv2", delivery: "sent" });
    const { user, dialog } = await open();
    await user.click(await within(dialog).findByRole("button", { name: "Remind" }));
    expect(brokerIntake.remindClient).toHaveBeenCalledWith("i1");
    expect(await within(dialog).findByText("Reminder sent to Lucia.")).toBeInTheDocument();
    expect(brokerIntake.fetchIntakeInviteStatus).toHaveBeenCalledTimes(2);
  });
});
