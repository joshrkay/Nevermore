import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { email: "admin@example.com" }, signOut: vi.fn() }) }));
const advisor = { fetchIsAdmin: vi.fn() };
vi.mock("@/lib/advisorApi", () => advisor);
// The header reads the person's firms and the firm address; neither is this page's business, so here they read nothing.
vi.mock("@/lib/firmApi", () => ({ fetchFirmName: () => Promise.resolve(null) }));
vi.mock("@/lib/supportApi", () => ({ fetchMySupportSession: () => Promise.resolve(null) }));
const api = { fetchPeoRequests: vi.fn() };
vi.mock("@/lib/peoRequestsAdminApi", () => api);

const { default: AdvisorPeoRequestsPage } = await import("./AdvisorPeoRequestsPage");

const renderPage = () => render(<MemoryRouter><AdvisorPeoRequestsPage /></MemoryRouter>);
const request = (over: Record<string, unknown> = {}) => ({
  id: 7, name: "Dana Cole", email: "dana@peo.example", peoName: "Acme PEO", role: "Underwriting lead", message: "Email packets to uw@peo.example",
  referralCode: null, utmSource: null, utmMedium: null, utmCampaign: null, createdAt: "2026-12-03T10:00:00Z", ...over,
});

// A platform admin reads what people at PEOs asked on the /peos page (docs/SIGNUP_FLOWS_SPEC.md, W-6). Nothing else is done with a request here.
describe("AdvisorPeoRequestsPage", () => {
  beforeEach(() => {
    advisor.fetchIsAdmin.mockReset().mockResolvedValue(true);
    api.fetchPeoRequests.mockReset().mockResolvedValue([request(), request({ id: 6, name: "Lee Park", email: "lee@other.example", peoName: "Other PEO", role: null, message: null })]);
  });

  // Catches: a request is listed without who to write to, which PEO they are at, or what they asked.
  it("lists each request with who asked, their PEO, how to reach them and what they said", async () => {
    renderPage();
    const items = within(await screen.findByRole("list", { name: "PEO requests" })).getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent("Dana Cole");
    expect(items[0]).toHaveTextContent("Acme PEO");
    expect(items[0]).toHaveTextContent("Underwriting lead");
    expect(items[0]).toHaveTextContent("Email packets to uw@peo.example");
    expect(within(items[0]).getByRole("link", { name: "dana@peo.example" })).toHaveAttribute("href", "mailto:dana@peo.example");
    expect(items[1]).toHaveTextContent("Lee Park");
    expect(items[1]).not.toHaveTextContent("Underwriting lead");
  });

  // Catches: a request that came from a referral link loses where it came from.
  it("shows where a request came from when it carries a source", async () => {
    api.fetchPeoRequests.mockResolvedValue([request({ referralCode: "ref1", utmSource: "linkedin", utmCampaign: "peos-dec" })]);
    renderPage();
    const item = within(await screen.findByRole("list", { name: "PEO requests" })).getAllByRole("listitem")[0];
    expect(item).toHaveTextContent("ref1");
    expect(item).toHaveTextContent("linkedin");
    expect(item).toHaveTextContent("peos-dec");
  });

  // Catches: a message typed as markup runs in the admin's browser. React text must show it as typed.
  it("shows a message as typed, never as markup", async () => {
    api.fetchPeoRequests.mockResolvedValue([request({ message: "<img src=x onerror=alert(1)>" })]);
    renderPage();
    const item = within(await screen.findByRole("list", { name: "PEO requests" })).getAllByRole("listitem")[0];
    expect(item).toHaveTextContent("<img src=x onerror=alert(1)>");
    expect(item.querySelector("img")).toBeNull();
  });

  it("says plainly when nobody has asked yet", async () => {
    api.fetchPeoRequests.mockResolvedValue([]);
    renderPage();
    expect(await screen.findByText("No PEO has asked yet.")).toBeInTheDocument();
  });

  // Catches: a person who is not an admin triggers the read, or sees the list's words.
  it("is for admins, and loads nothing for anyone else", async () => {
    advisor.fetchIsAdmin.mockResolvedValue(false);
    renderPage();
    expect(await screen.findByText("Only an admin can read the PEO requests.")).toBeInTheDocument();
    expect(api.fetchPeoRequests).not.toHaveBeenCalled();
  });

  it("offers a retry when the list cannot be loaded", async () => {
    api.fetchPeoRequests.mockRejectedValue(new Error("Couldn't load the PEO requests."));
    renderPage();
    expect(await screen.findByRole("button", { name: "Try again" })).toBeInTheDocument();
    expect(screen.getByText(/the PEO requests/)).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "PEO requests" })).not.toBeInTheDocument();
  });
});
