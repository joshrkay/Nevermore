import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Email settings (CRM-X2.1, screen 20): a person's own mailbox and signature, and an owner's view of who has connected a mailbox, with a reminder.
// The database is faked at src/lib/emailSettingsApi.
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
const api = { loadMyMailbox: vi.fn(), loadMySignature: vi.fn(), saveMySignature: vi.fn(), loadTeamMailboxes: vi.fn(), remindTeamMailboxes: vi.fn() };
vi.mock("@/lib/emailSettingsApi", () => api);

const { EmailSettings } = await import("./EmailSettings");
const { toast } = await import("sonner");

const SIGNATURE = "Ada Park\nAcme Brokers\n(503) 555-0100";
const team = (over: Partial<{ members: number; connected: number; notConnected: unknown[] }> = {}) => ({
  members: 4,
  connected: 2,
  notConnected: [
    { userId: "u-lin", name: "Lin Zhao", isYou: false, remindedAt: null },
    { userId: "u-marcus", name: "Marcus Hale", isYou: false, remindedAt: null },
  ],
  ...over,
});

const renderSection = (props: Partial<{ own: boolean; team: boolean; canRemind: boolean }> = {}) =>
  render(
    <MemoryRouter>
      <EmailSettings firmId="firm-1" own={props.own ?? true} team={props.team ?? false} canRemind={props.canRemind ?? false} />
    </MemoryRouter>,
  );

beforeEach(() => {
  Object.values(api).forEach((f) => f.mockReset());
  api.loadMyMailbox.mockResolvedValue({ connected: true, provider: "google", address: "ada@acme.example" });
  api.loadMySignature.mockResolvedValue(SIGNATURE);
  api.loadTeamMailboxes.mockResolvedValue(team());
  vi.mocked(toast.success).mockReset();
});

describe("the person's own email settings", () => {
  // Break caught: a member who can't see whether Nevermore sends as them, or where to change it.
  it("shows the mailbox they write from and links to where it is connected", async () => {
    renderSection();
    expect(await screen.findByText("ada@acme.example")).toBeInTheDocument();
    expect(screen.getByText(/Google · sends as you/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Manage" })).toHaveAttribute("href", "/advisor/mailbox");
  });

  it("says when no mailbox is connected, with the way to connect one", async () => {
    api.loadMyMailbox.mockResolvedValue({ connected: false });
    renderSection();
    expect(await screen.findByText("Not connected")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Connect your email" })).toHaveAttribute("href", "/advisor/mailbox");
  });

  // Break caught: the saved signature not shown, or a changed one never saved.
  it("shows the saved signature and saves a changed one", async () => {
    api.saveMySignature.mockImplementation(async (s: string) => s.trim());
    renderSection();
    const box = await screen.findByLabelText("Signature");
    expect(box).toHaveValue(SIGNATURE);
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    fireEvent.change(box, { target: { value: "Ada Park\nAcme Brokers  " } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(api.saveMySignature).toHaveBeenCalledWith("Ada Park\nAcme Brokers  "));
    await waitFor(() => expect(screen.getByRole("button", { name: "Save" })).toBeDisabled());
    expect(screen.getByLabelText("Signature")).toHaveValue("Ada Park\nAcme Brokers");
    expect(toast.success).toHaveBeenCalledWith("Your signature is saved. It goes under everything you send from Nevermore.");
  });

  // Break caught: a signature the database will refuse sent anyway, with no word of the limit.
  it("says what is too long before sending it", async () => {
    renderSection();
    const box = await screen.findByLabelText("Signature");
    fireEvent.change(box, { target: { value: Array.from({ length: 11 }, (_, i) => `line ${i}`).join("\n") } });
    expect(screen.getByText("A signature can be at most 10 lines")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    expect(api.saveMySignature).not.toHaveBeenCalled();
  });

  it("says why a save was refused, in the database's words", async () => {
    api.saveMySignature.mockRejectedValue(new Error("A signature can be at most 1,000 characters"));
    renderSection();
    fireEvent.change(await screen.findByLabelText("Signature"), { target: { value: "Ada" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText(/at most 1,000 characters|wasn't saved/)).toBeInTheDocument();
  });

  it("shows a member no count of the team's mailboxes", async () => {
    renderSection({ own: true, team: false });
    await screen.findByLabelText("Signature");
    expect(screen.queryByText("Team mailboxes")).not.toBeInTheDocument();
    expect(api.loadTeamMailboxes).not.toHaveBeenCalled();
  });
});

describe("the team's mailboxes", () => {
  // Break caught: an owner who can't see who hasn't connected, or can't remind them.
  it("tells an owner how many members have connected, names who hasn't, and reminds them", async () => {
    api.remindTeamMailboxes.mockResolvedValue({ reminded: 2, alreadyReminded: 0 });
    renderSection({ team: true, canRemind: true });
    expect(await screen.findByText(/2 of 4 members connected\./)).toBeInTheDocument();
    expect(screen.getByText(/Not yet: Lin Zhao, Marcus Hale\./)).toBeInTheDocument();
    const today = new Date().toISOString();
    api.loadTeamMailboxes.mockResolvedValue(team({ notConnected: [
      { userId: "u-lin", name: "Lin Zhao", isYou: false, remindedAt: today },
      { userId: "u-marcus", name: "Marcus Hale", isYou: false, remindedAt: today },
    ] }));
    fireEvent.click(screen.getByRole("button", { name: "Remind Lin Zhao and Marcus Hale" }));
    await waitFor(() => expect(api.remindTeamMailboxes).toHaveBeenCalledWith("firm-1"));
    expect(await screen.findByText(/Lin Zhao \(reminded today\), Marcus Hale \(reminded today\)/)).toBeInTheDocument();
    expect(toast.success).toHaveBeenCalledWith("Reminded 2 members to connect their email.");
    // Everyone is reminded for today: no button to remind them twice.
    expect(screen.queryByRole("button", { name: /^Remind/ })).not.toBeInTheDocument();
  });

  // Break caught: the owner offered a reminder to themselves, or to someone already reminded today.
  it("reminds only the others not yet reminded today, never the owner asking", async () => {
    api.loadTeamMailboxes.mockResolvedValue(team({ members: 3, connected: 0, notConnected: [
      { userId: "u-ada", name: "Ada Park", isYou: true, remindedAt: null },
      { userId: "u-lin", name: "Lin Zhao", isYou: false, remindedAt: new Date().toISOString() },
      { userId: "u-marcus", name: "Marcus Hale", isYou: false, remindedAt: null },
    ] }));
    renderSection({ team: true, canRemind: true });
    expect(await screen.findByText(/0 of 3 members connected\./)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Remind Marcus Hale" })).toBeInTheDocument();
  });

  it("says so when every member has connected, and offers no reminder", async () => {
    api.loadTeamMailboxes.mockResolvedValue(team({ members: 4, connected: 4, notConnected: [] }));
    renderSection({ team: true, canRemind: true });
    expect(await screen.findByText("All 4 members have connected.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Remind/ })).not.toBeInTheDocument();
  });

  // A support session only looks (CRM-P2.4): the count, and nothing of its own to set or send.
  it("shows a support session the count but no signature and no reminder", async () => {
    renderSection({ own: false, team: true, canRemind: false });
    expect(await screen.findByText(/2 of 4 members connected\./)).toBeInTheDocument();
    expect(screen.queryByLabelText("Signature")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Remind/ })).not.toBeInTheDocument();
    expect(api.loadMySignature).not.toHaveBeenCalled();
  });
});
