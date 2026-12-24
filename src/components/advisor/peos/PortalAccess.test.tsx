import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PortalPerson } from "@/lib/peoPortalApi";

const api = vi.hoisted(() => ({ loadPortalPeople: vi.fn(), invitePortalPerson: vi.fn(), removePortalPerson: vi.fn() }));
vi.mock("@/lib/peoPortalApi", () => api);
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
import PortalAccess from "./PortalAccess";

const person = (over: Partial<PortalPerson> = {}): PortalPerson => ({
  id: 1, email: "dana@peo.test", name: "Dana", invited_at: "2026-12-20T12:00:00Z", invited_by: "Sam", expires_at: "2999-01-01T12:00:00Z", joined_at: null, removed_at: null, removed_by: null, ...over,
});
const show = () => render(<PortalAccess firmId="f" peoId={3} peoName="Insperity" />);

beforeEach(() => vi.resetAllMocks());

describe("who can sign in at a PEO", () => {
  // Catches: brokers offered a portal that is switched off.
  it("draws nothing while the portal is off", async () => {
    api.loadPortalPeople.mockResolvedValue({ on: false, people: [] });
    const { container } = show();
    await waitFor(() => expect(api.loadPortalPeople).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it("still lets a firm remove someone while it is off, but not invite", async () => {
    api.loadPortalPeople.mockResolvedValue({ on: false, people: [person({ joined_at: "2026-12-21T12:00:00Z" })] });
    api.removePortalPerson.mockResolvedValue(undefined);
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Remove dana@peo.test" }));
    await waitFor(() => expect(api.removePortalPerson).toHaveBeenCalledWith("f", 1));
    expect(screen.queryByRole("button", { name: "Invite" })).toBeNull();
  });

  // Catches: a broker told the person was invited when the email never went.
  it("invites by email, and says when the email didn't go", async () => {
    api.loadPortalPeople.mockResolvedValue({ on: true, people: [] });
    api.invitePortalPerson.mockResolvedValue("failed");
    show();
    fireEvent.change(await screen.findByLabelText("Work email (required)"), { target: { value: "dana@peo.test" } });
    fireEvent.click(screen.getByRole("button", { name: "Invite" }));
    expect(await screen.findByText(/The email to dana@peo.test wasn't sent/)).toBeInTheDocument();
    expect(api.invitePortalPerson).toHaveBeenCalledWith("f", 3, "dana@peo.test", "");
  });

  it("keeps who was removed, when and by whom", async () => {
    api.loadPortalPeople.mockResolvedValue({ on: true, people: [person({ removed_at: "2026-12-22T12:00:00Z", removed_by: "Alex" })] });
    show();
    expect(await screen.findByText(/Invited Dec 20, 2026 by Sam\. Removed Dec 22, 2026 by Alex\./)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Remove/ })).toBeNull();
  });
});
