import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { email: "admin@example.com" }, signOut: vi.fn() }) }));
const api = { fetchSignupSources: vi.fn() };
vi.mock("@/lib/signupSourceApi", () => api);

const { default: SignupSources } = await import("./SignupSources");

const count = (over: Record<string, unknown> = {}) => ({ door: "firm", referralCode: null, utmSource: null, utmMedium: null, utmCampaign: null, count: 1, ...over });

// A platform admin sees where firm sign-ups and PEO requests came from, as counts (docs/SIGNUP_FLOWS_SPEC.md, W-7). Nothing here names a person.
describe("SignupSources", () => {
  beforeEach(() => api.fetchSignupSources.mockReset());

  // Catches: the counts are mixed across the two doors, so a partner's firms and a partner's PEOs cannot be told apart.
  it("lists each count with its door and the codes it carried", async () => {
    api.fetchSignupSources.mockResolvedValue([
      count({ referralCode: "partner-one", count: 3 }),
      count({ door: "peo", utmSource: "newsletter", utmMedium: "email", utmCampaign: "dec-launch", count: 2 }),
    ]);
    render(<SignupSources />);
    const rows = within(await screen.findByRole("list", { name: "Where sign-ups came from" })).getAllByRole("listitem");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent("3");
    expect(rows[0]).toHaveTextContent("Firms");
    expect(rows[0]).toHaveTextContent("Referral partner-one");
    expect(rows[1]).toHaveTextContent("2");
    expect(rows[1]).toHaveTextContent("PEO requests");
    expect(rows[1]).toHaveTextContent("Source newsletter");
    expect(rows[1]).toHaveTextContent("Medium email");
    expect(rows[1]).toHaveTextContent("Campaign dec-launch");
  });

  // Catches: a sign-up with no code is dropped from the list, so the counts add up to fewer than the firms there are.
  it("says a count with no codes came direct", async () => {
    api.fetchSignupSources.mockResolvedValue([count({ count: 4 })]);
    render(<SignupSources />);
    const row = within(await screen.findByRole("list", { name: "Where sign-ups came from" })).getAllByRole("listitem")[0];
    expect(row).toHaveTextContent("4");
    expect(row).toHaveTextContent("No code (direct, or a link with none)");
  });

  it("says so when nothing has signed up in the period", async () => {
    api.fetchSignupSources.mockResolvedValue([]);
    render(<SignupSources />);
    expect(await screen.findByText("No firm has signed up and no PEO has asked in the last 90 days.")).toBeInTheDocument();
  });

  // Catches: a failed read takes the whole firms page down, or fails without a word.
  it("says the counts could not be loaded, and offers a retry, without taking the page down", async () => {
    api.fetchSignupSources.mockRejectedValueOnce(new Error("Couldn't load where sign-ups came from."));
    render(<SignupSources />);
    expect(await screen.findByRole("button", { name: "Try again" })).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Where sign-ups came from" })).not.toBeInTheDocument();
  });
});
