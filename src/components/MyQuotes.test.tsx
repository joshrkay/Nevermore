import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { QUOTE_CHOICE_VERSION, QUOTE_PAY_DISCLOSURE, quoteChoiceText, quoteChoiceWithdrawnText } from "@/data/legalWording";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));
const { default: MyQuotes } = await import("./MyQuotes");

const quote = (id: number, over: object = {}) => ({
  id, kind: "firm_offer", received_on: "2026-12-01", expires_on: "2099-01-31", proposed_start_on: null, admin_fee: 40, admin_fee_basis: "per_employee_per_month",
  one_off_fees: null, workers_comp: null, unemployment: null, medical: null, note: null, ...over,
});
const answer = (over: object = {}) => ({
  line: "peo", outcome: "open", won_with: null, choice: null,
  peos: [{ name: "Insperity", state: "declined" }, { name: "Justworks", state: "quoted" }, { name: "TriNet", state: "quoted" }],
  comparison: {
    shared_at: "2026-12-20T12:00:00Z", basis: null,
    columns: [
      { quote_request_id: 1, peo_name: "Justworks", status: "quoted", quote: quote(11, { expires_on: "2020-01-01" }) },
      { quote_request_id: 2, peo_name: "TriNet", status: "quoted", quote: quote(12, { admin_fee: 0 }) },
    ],
    notes: [{ quote_request_id: 2, area: "admin_fee", body: "Waived for a year" }],
  },
  ...over,
});
let read: unknown;
beforeEach(() => {
  rpc.mockReset();
  read = answer();
  rpc.mockImplementation((fn: string) => Promise.resolve(fn === "my_quotes" ? { data: read, error: null } : { data: null, error: null }));
});

describe("the employer's quotes", () => {
  // Catches: anything of this on screen while the database says there is nothing, which is how it ships.
  it.each([[{ data: null, error: null }], [{ data: null, error: { code: "PGRST202", message: "no such function" } }]])("draws nothing when there is nothing for them: %o", async (result) => {
    rpc.mockResolvedValue(result);
    const { container } = render(<MyQuotes sessionId="s1" />);
    await waitFor(() => expect(rpc).toHaveBeenCalled());
    await Promise.resolve();
    expect(container).toBeEmptyDOMElement();
  });

  it("says where each PEO stands, and the shared quotes with what they leave out and how the advisor is paid", async () => {
    render(<MyQuotes sessionId="s1" />);
    expect(await screen.findByText("Can't offer a plan")).toBeInTheDocument();
    const table = screen.getByRole("table");
    const fee = within(table).getByRole("row", { name: /^Administrative fee/ });
    expect(fee).toHaveTextContent("$40.00 per employee per month$0.00 per employee per month");
    expect(within(table).getByRole("row", { name: /^Medical/ })).toHaveTextContent("Not quotedNot quoted");
    expect(screen.getByText(/Waived for a year/)).toHaveTextContent("TriNet, administrative fee: Waived for a year");
    expect(screen.getByText(QUOTE_PAY_DISCLOSURE)).toBeInTheDocument();
    // An expired quote is the advisor's to renew, not theirs to take.
    expect(screen.queryByRole("button", { name: "I want Justworks's quote" })).not.toBeInTheDocument();
  });

  // Catches: the employer's total differing from the broker's because the quote whose fee holds the payroll taxes wasn't shared.
  it("counts the payroll taxes when the broker's comparison does, though no shared quote's fee holds them", async () => {
    const basis = {
      certified_at: "2026-12-10T12:00:00Z", employees: 10, contractors: 0, payroll: 400_000, without_salary: 0, by_class: [],
      tiers: { EE: 10, "EE+SP": 0, "EE+CH": 0, FAM: 0, WAIVE: 0, unknown: 0 },
      current: { carrier: null, medical_plans: [], wc_carrier: null, wc_annual_premium: null },
    };
    const columns = [{ quote_request_id: 2, peo_name: "TriNet", status: "quoted", quote: quote(12, { admin_fee: 5, admin_fee_basis: "percent_of_payroll" }) }];
    read = answer({ comparison: { shared_at: "2026-12-20T12:00:00Z", basis, payroll_taxes: true, columns, notes: [] } });
    const { unmount } = render(<MyQuotes sessionId="s1" />);
    // 5% of 400,000, then 7.65% of it and 42 for each of 10.
    expect(await screen.findByRole("row", { name: /^Annual total/ })).toHaveTextContent("$51,020.00Includes your employer payroll taxes");
    unmount();
    read = answer({ comparison: { shared_at: "2026-12-20T12:00:00Z", basis, columns, notes: [] } });
    render(<MyQuotes sessionId="s1" />);
    expect(await screen.findByRole("row", { name: /^Annual total/ })).toHaveTextContent("$20,000.00");
  });

  // Catches: a choice recorded on one press, or under words other than those shown.
  it("shows the words before a choice is recorded, records exactly them, and takes it back", async () => {
    const user = userEvent.setup();
    render(<MyQuotes sessionId="s1" />);
    await user.click(await screen.findByRole("button", { name: "I want TriNet's quote" }));
    expect(screen.getByText(quoteChoiceText("TriNet"))).toBeInTheDocument();
    expect(rpc).not.toHaveBeenCalledWith("choose_quote", expect.anything());
    read = answer({ choice: { quote_id: 12, peo_name: "TriNet" } });
    await user.click(screen.getByRole("button", { name: "Tell my advisor" }));
    expect(rpc).toHaveBeenCalledWith("choose_quote", { p_session_id: "s1", p_quote_id: 12, p_version: QUOTE_CHOICE_VERSION, p_text: quoteChoiceText("TriNet") });
    expect(await screen.findByText("The one you want")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "I've changed my mind" }));
    expect(rpc).toHaveBeenCalledWith("choose_quote", { p_session_id: "s1", p_quote_id: null, p_version: QUOTE_CHOICE_VERSION, p_text: quoteChoiceWithdrawnText("TriNet") });
  });

  it("keeps the question open and says so when a choice didn't go through", async () => {
    const user = userEvent.setup();
    rpc.mockImplementation((fn: string) => Promise.resolve(fn === "my_quotes" ? { data: read, error: null } : { data: null, error: { code: "22023", message: "That quote has expired. Ask your advisor for a new one." } }));
    render(<MyQuotes sessionId="s1" />);
    await user.click(await screen.findByRole("button", { name: "I want TriNet's quote" }));
    await user.click(screen.getByRole("button", { name: "Tell my advisor" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("That quote has expired");
    expect(screen.getByRole("button", { name: "Tell my advisor" })).toBeEnabled();
  });

  it.each([
    [{ outcome: "won", won_with: "TriNet" }, "You're going with TriNet."],
    [{ outcome: "closed" }, "This search is closed. Your packet is still yours to download."],
  ])("says how it ended and offers no choice: %o", async (over, words) => {
    read = answer(over);
    render(<MyQuotes sessionId="s1" />);
    expect(await screen.findByText(words)).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("says the advisor is checking when a quote is back and none is shared", async () => {
    read = answer({ comparison: null });
    render(<MyQuotes sessionId="s1" />);
    expect(await screen.findByText("Your advisor is checking the quotes and will share them here.")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });
});
