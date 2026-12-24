import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import userEvent from "@testing-library/user-event";
import type { ComparisonBasis } from "@/lib/annualTotal";
import type { ComparedQuote, ComparisonNote, NewComparisonNote, QuoteComparison as Comparison } from "@/lib/quoteComparisonApi";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

const { QuoteComparison } = await import("./QuoteComparison");

// The broker's comparison of an opportunity's quotes (N-3.1, slice 7.7, D-770 to D-779): one column for each PEO, one row for each cost area, the same rows for every
// PEO. The database decides which quote is current and what is left out; this holds how it is drawn.

const quote = (over: Partial<ComparedQuote> = {}): ComparedQuote => ({
  id: 1, kind: "firm_offer", receivedOn: "2026-11-10", expiresOn: "2099-12-10", proposedStartOn: "2027-01-01", adminFee: 40, adminFeeBasis: "per_employee_per_month",
  oneOffFees: null, workersComp: null, unemployment: null, medical: null, note: null, annualPremium: null, experienceMod: null, minimumPremium: null, ...over,
});
const comparison = (over: Partial<Comparison> = {}): Comparison => ({
  line: "peo",
  canAdd: true,
  basis: null,
  columns: [
    { quoteRequestId: 1, peoName: "Insperity", status: "quoted", quote: quote() },
    { quoteRequestId: 2, peoName: "TriNet", status: "sent", quote: null },
  ],
  notes: [],
  ...over,
});
/** The cells of one row of the table, by its row header. */
const cells = (row: string) => {
  const th = within(screen.getByRole("table", { name: "Quotes side by side" })).getByRole("rowheader", { name: row });
  return within(th.closest("tr") as HTMLElement).getAllByRole("cell");
};
const draw = (c: Comparison = comparison(), onAddNote: (n: NewComparisonNote) => Promise<void> = vi.fn().mockResolvedValue(undefined)) =>
  render(<QuoteComparison comparison={c} onAddNote={onAddNote} />);

describe("what a quote leaves out (D-721)", () => {
  // Catches: a cost area a quote leaves out drawn as blank, 0 or "$0.00", which reads as free; and a PEO that has not quoted drawn as an empty column.
  it("reads Not quoted for each left-out area, and for every area of a PEO with no quote yet", () => {
    draw();
    expect(cells("One-off fees").map((c) => c.textContent)).toEqual(["Not quoted", "Not quoted"]);
    expect(cells("Workers' comp").map((c) => c.textContent)).toEqual(["Not quoted", "Not quoted"]);
    expect(cells("Unemployment tax").map((c) => c.textContent)).toEqual(["Not quoted", "Not quoted"]);
    expect(cells("Medical").map((c) => c.textContent)).toEqual(["Not quoted", "Not quoted"]);
    expect(cells("Administrative fee")[1].textContent).toBe("Not quoted");
  });
});

describe("what each column is (D-722)", () => {
  // Catches: an estimate drawn as a firm offer (the broker compares a guess with a commitment), or a PEO that has not quoted drawn with no word on where it stands.
  it("labels a quote Estimate or Firm offer, and a PEO with no quote by its status", () => {
    draw(comparison({
      columns: [
        { quoteRequestId: 1, peoName: "Insperity", status: "quoted", quote: quote({ kind: "firm_offer" }) },
        { quoteRequestId: 2, peoName: "Justworks", status: "quoted", quote: quote({ id: 2, kind: "estimate" }) },
        { quoteRequestId: 3, peoName: "TriNet", status: "sent", quote: null },
      ],
    }));
    expect(cells("Status").map((c) => c.textContent)).toEqual(["Firm offer", "Estimate", "Sent"]);
  });
});

describe("when a quote expires", () => {
  // Catches: a lapsed quote compared as if it still stood (the broker recommends a price the PEO no longer honours), or a live one marked expired.
  it("marks an expired quote Expired with its date, shows a live one's date and says when none was given", () => {
    draw(comparison({
      columns: [
        { quoteRequestId: 1, peoName: "Insperity", status: "quoted", quote: quote({ expiresOn: "2020-01-15" }) },
        { quoteRequestId: 2, peoName: "Justworks", status: "quoted", quote: quote({ id: 2, expiresOn: "2099-12-10" }) },
        { quoteRequestId: 3, peoName: "Paychex", status: "quoted", quote: quote({ id: 3, expiresOn: null }) },
        { quoteRequestId: 4, peoName: "TriNet", status: "sent", quote: null },
      ],
    }));
    expect(cells("Expires").map((c) => c.textContent)).toEqual(["Expired Jan 15, 2020", "Dec 10, 2099", "Not given", "Not yet quoted"]);
  });
});

describe("the cost areas that are lists", () => {
  const lines = (row: string, column = 0) => within(cells(row)[column]).getAllByRole("listitem").map((l) => l.textContent);

  // Catches: several one-off fees run together into one figure, or a waived one (0) left out of the list.
  it("lists each one-off fee with its amount, a waived one as $0.00", () => {
    draw(comparison({ columns: [{ quoteRequestId: 1, peoName: "Insperity", status: "quoted", quote: quote({ oneOffFees: [{ name: "Setup", amount: 500 }, { name: "Onboarding", amount: 0 }] }) }] }));
    expect(lines("One-off fees")).toEqual(["Setup: $500.00", "Onboarding: $0.00"]);
  });

  // Catches: workers' comp rates shown without the state and class code they apply to, or without what the rate is a rate of.
  it("lists each workers' comp rate by state and class code, per $100 of payroll", () => {
    draw(comparison({ columns: [{ quoteRequestId: 1, peoName: "Insperity", status: "quoted", quote: quote({ workersComp: [{ state: "CA", classCode: "8810", rate: 0.42 }, { state: "TX", classCode: "5183", rate: 1.1 }] }) }] }));
    expect(lines("Workers' comp")).toEqual(["CA 8810: $0.42 per $100 of payroll", "TX 5183: $1.10 per $100 of payroll"]);
  });

  // Catches: the employer's own unemployment rate drawn as 0%, or the PEO's rate drawn without its percent.
  it("lists each state's unemployment tax as the employer's own rate or the PEO's rate with its percent", () => {
    draw(comparison({ columns: [{ quoteRequestId: 1, peoName: "Insperity", status: "quoted", quote: quote({ unemployment: [{ state: "CA", charge: "employer_rate" }, { state: "TX", charge: "peo_rate", rate: 2.7 }] }) }] }));
    expect(lines("Unemployment tax")).toEqual(["CA: the employer's own rate", "TX: the PEO's rate, 2.7% of taxable wages"]);
  });

  // Catches: a medical rate drawn without its plan or tier (a family rate read as an employee-only one), or per year instead of per month.
  it("lists each medical rate by plan and tier, a month for each employee", () => {
    draw(comparison({ columns: [{ quoteRequestId: 1, peoName: "Insperity", status: "quoted", quote: quote({ medical: [{ plan: "Gold PPO", tier: "employee_only", monthly: 612 }, { plan: "Gold PPO", tier: "family", monthly: 1704.5 }] }) }] }));
    expect(lines("Medical")).toEqual(["Gold PPO, employee only: $612.00 a month", "Gold PPO, family: $1,704.50 a month"]);
  });
});

describe("the administrative fee", () => {
  // Catches: a fee drawn with no basis ($40 a month and 4% of payroll look alike), or a percent drawn as dollars.
  it("says the amount with the basis it is charged on", () => {
    draw(comparison({
      columns: [
        { quoteRequestId: 1, peoName: "Insperity", status: "quoted", quote: quote({ adminFee: 40, adminFeeBasis: "per_employee_per_month" }) },
        { quoteRequestId: 2, peoName: "TriNet", status: "quoted", quote: quote({ id: 2, adminFee: 3.5, adminFeeBasis: "percent_of_payroll" }) },
      ],
    }));
    expect(cells("Administrative fee").map((c) => c.textContent)).toEqual(["$40.00 per employee per month", "3.5% of payroll"]);
  });

  // Catches: a waived fee (a real 0) drawn as Not quoted, or a blank.
  it("reads a waived fee as $0.00, not as Not quoted", () => {
    draw(comparison({ columns: [{ quoteRequestId: 1, peoName: "Insperity", status: "quoted", quote: quote({ adminFee: 0, adminFeeBasis: "per_employee_per_month" }) }] }));
    expect(cells("Administrative fee")[0].textContent).toBe("$0.00 per employee per month");
  });

  // Catches: a quote that leaves the fee out (null) drawn as a fee of 0.
  it("reads Not quoted when the quote leaves the fee out", () => {
    draw(comparison({ columns: [{ quoteRequestId: 1, peoName: "Insperity", status: "quoted", quote: quote({ adminFee: null, adminFeeBasis: null }) }] }));
    expect(cells("Administrative fee")[0].textContent).toBe("Not quoted");
  });
});

describe("the broker's notes (N-3.2)", () => {
  const note = (over: Partial<ComparisonNote> = {}): ComparisonNote => ({ id: 1, quoteRequestId: 1, area: "admin_fee", visibility: "internal", body: "Waived the first year", author: "dana@acme.example", createdAt: "2026-11-11T10:00:00+00:00", ...over });

  // Catches: a note that does not say whom it is about or who may read it: an internal remark that could be taken for one for the client.
  it("lists each note with its words, who wrote it, what it is about and whether it is internal or for the client", () => {
    draw(comparison({ notes: [note(), note({ id: 2, quoteRequestId: null, area: null, visibility: "client", body: "Insperity is our pick", author: null })] }));
    const list = within(screen.getByRole("region", { name: "Notes" })).getAllByRole("listitem");
    expect(list[0]).toHaveTextContent("Waived the first year");
    expect(list[0]).toHaveTextContent("Internal");
    expect(list[0]).toHaveTextContent("Insperity, administrative fee");
    expect(list[0]).toHaveTextContent("dana@acme.example");
    expect(list[1]).toHaveTextContent("For the client");
    expect(list[1]).toHaveTextContent("The comparison");
    expect(list[1]).not.toHaveTextContent("Internal");
  });
});

describe("adding a note", () => {
  // Catches: a note saved for the client without the broker choosing that (the safe default is internal), or sent with a target nobody picked.
  it("sends the words as an internal note about the whole comparison unless told otherwise", async () => {
    const onAddNote = vi.fn().mockResolvedValue(undefined);
    draw(comparison(), onAddNote);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText("Note"), "  Ask about the first-year waiver  ");
    await user.click(screen.getByRole("button", { name: "Add note" }));
    expect(onAddNote).toHaveBeenCalledWith({ quoteRequestId: null, area: null, visibility: "internal", body: "Ask about the first-year waiver" });
  });
});

describe("an opportunity sent to no PEO", () => {
  // Catches: an empty table (headings and no columns) where the broker needs to be told why there is nothing to compare.
  it("says there is nothing to compare yet instead of drawing a table", () => {
    draw(comparison({ columns: [] }));
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.getByText("No quotes to compare yet. Quotes appear here once the opportunity is sent to a PEO.")).toBeInTheDocument();
  });
});

describe("how many quotes are back (CRM-Q4.2's states)", () => {
  // Catches: a table of "Not quoted" cells with no word that nothing has come back, so the broker reads the PEOs as having quoted nothing instead of not having answered.
  it("says no quotes are back yet while every PEO is still waiting, with each PEO's status still in its column", () => {
    draw(comparison({ columns: [{ quoteRequestId: 1, peoName: "Insperity", status: "sent", quote: null }, { quoteRequestId: 2, peoName: "TriNet", status: "acknowledged", quote: null }] }));
    expect(screen.getByText("No quotes are back yet.")).toBeInTheDocument();
    expect(cells("Status").map((c) => c.textContent)).toEqual(["Sent", "Acknowledged"]);
  });
  // Catches: one filled column drawn with no word that there is nothing to compare it with, and the same word drawn once two quotes are back.
  it("says there is nothing to compare a lone quote with yet, and not when two are back", () => {
    const { unmount } = draw(comparison({ columns: [{ quoteRequestId: 1, peoName: "Insperity", status: "quoted", quote: quote() }, { quoteRequestId: 2, peoName: "TriNet", status: "sent", quote: null }] }));
    expect(screen.getByText("Only one quote is back, so there is nothing to compare it with yet.")).toBeInTheDocument();
    expect(screen.queryByText("No quotes are back yet.")).not.toBeInTheDocument();
    unmount();
    draw(comparison({ columns: [{ quoteRequestId: 1, peoName: "Insperity", status: "quoted", quote: quote() }, { quoteRequestId: 2, peoName: "TriNet", status: "quoted", quote: quote({ id: 2 }) }] }));
    expect(screen.queryByText(/nothing to compare it with yet/)).not.toBeInTheDocument();
  });
  // END back
});

describe("an account that takes no notes", () => {
  // Catches: an Add note form offered on an archived account that the database would refuse (D-432), so the broker types a note and loses it.
  it("shows the notes but no form, and says why", () => {
    draw(comparison({ canAdd: false, notes: [{ id: 1, quoteRequestId: null, area: null, visibility: "internal", body: "Kept", author: null, createdAt: "2026-11-11T10:00:00+00:00" }] }));
    expect(screen.queryByRole("button", { name: "Add note" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Note")).not.toBeInTheDocument();
    expect(screen.getByText("Kept")).toBeInTheDocument();
    expect(screen.getByText("This account is archived, so notes can't be added.")).toBeInTheDocument();
  });
});

describe("a note the database refuses", () => {
  // Catches: a refused note (a closing firm, an archived account) lost without a word, with the broker's text gone or an unhandled error in the console.
  it("says why and keeps the words", async () => {
    draw(comparison(), vi.fn().mockRejectedValue(new Error("This account is archived. Nothing on its opportunities can be changed.")));
    const user = userEvent.setup();
    await user.type(screen.getByLabelText("Note"), "Waived the first year");
    await user.click(screen.getByRole("button", { name: "Add note" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("This account is archived. Nothing on its opportunities can be changed.");
    expect(screen.getByLabelText("Note")).toHaveValue("Waived the first year");
    expect(screen.getByRole("button", { name: "Add note" })).toBeEnabled();
  });
});

describe("after a note is sent", () => {
  // Catches: the words left in the box after a save (a second click adds the same note twice).
  it("empties the box once the note is saved", async () => {
    draw();
    const user = userEvent.setup();
    await user.type(screen.getByLabelText("Note"), "Waived the first year");
    await user.click(screen.getByRole("button", { name: "Add note" }));
    await waitFor(() => expect(screen.getByLabelText("Note")).toHaveValue(""));
  });
});

describe("a note with nothing in it", () => {
  // Catches: a blank note sent to the database (an empty line on the client's page) or a button that looks live with nothing to add.
  it("can't be added until it has words", async () => {
    const onAddNote = vi.fn().mockResolvedValue(undefined);
    draw(comparison(), onAddNote);
    const user = userEvent.setup();
    expect(screen.getByRole("button", { name: "Add note" })).toBeDisabled();
    await user.type(screen.getByLabelText("Note"), "   ");
    expect(screen.getByRole("button", { name: "Add note" })).toBeDisabled();
    await user.type(screen.getByLabelText("Note"), "x");
    expect(screen.getByRole("button", { name: "Add note" })).toBeEnabled();
    expect(onAddNote).not.toHaveBeenCalled();
  });
});

describe("choosing what a note is about and who may read it", () => {
  // Catches: the PEO, the cost area or the mark chosen on the form dropped on the way to the writer, so every note lands on the whole comparison as internal.
  it("sends the PEO, the cost area and the mark the broker chose", async () => {
    const onAddNote = vi.fn().mockResolvedValue(undefined);
    draw(comparison(), onAddNote);
    const user = userEvent.setup();
    await user.selectOptions(screen.getByLabelText("About"), "Insperity");
    await user.selectOptions(screen.getByLabelText("Cost area"), "Administrative fee");
    await user.click(screen.getByLabelText("For the client"));
    await user.type(screen.getByLabelText("Note"), "Waived the first year");
    await user.click(screen.getByRole("button", { name: "Add note" }));
    expect(onAddNote).toHaveBeenCalledWith({ quoteRequestId: 1, area: "admin_fee", visibility: "client", body: "Waived the first year" });
  });
});

describe("the comparison's frame", () => {
  // Catches: PEOs in the order they were sent instead of the database's alphabetical order, or a row missing for one cost area so two PEOs are not compared on the same lines.
  it("has a column for each PEO in the order given and a row for each cost area", () => {
    draw();
    const table = screen.getByRole("table", { name: "Quotes side by side" });
    expect(within(table).getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Cost area", "Insperity", "TriNet"]);
    expect(within(table).getAllByRole("rowheader").map((h) => h.textContent)).toEqual([
      "Status", "Expires", "Administrative fee", "One-off fees", "Workers' comp", "Unemployment tax", "Medical", "Annual total", "How it is worked out",
    ]);
  });
});

describe("a workers' comp search's comparison (ADR 0029)", () => {
  /** Two carriers on a workers' comp search: one that quoted, with a minimum premium of 0, and one still out. */
  const carriers = (): Comparison => comparison({
    line: "workers_comp",
    columns: [
      { quoteRequestId: 5, peoName: "Granite Ridge Mutual", status: "quoted", quote: quote({
        id: 9, adminFee: null, adminFeeBasis: null, annualPremium: 18450, experienceMod: 0.92, minimumPremium: 0, workersComp: [{ state: "OR", classCode: "2003", rate: 4.12 }],
      }) },
      { quoteRequestId: 6, peoName: "Tidewater Casualty", status: "sent", quote: null },
    ],
  });
  const rowHeaders = () => within(screen.getByRole("table", { name: "Quotes side by side" })).getAllByRole("rowheader").map((th) => th.textContent);

  // Catches: carriers compared on a PEO's rows (an administrative fee, unemployment and medical nobody quoted, all "Not quoted") with the premium shown nowhere.
  it("has the rows of a workers' comp quote, in its own order, and none a PEO alone quotes", () => {
    draw(carriers());
    expect(rowHeaders()).toEqual(["Status", "Expires", "Annual premium", "Workers' comp", "Experience modification", "Minimum premium", "One-off fees", "Annual total", "How it is worked out"]);
  });

  // Catches: a premium drawn without dollars, a 0 minimum premium drawn as Not quoted (D-721), or a carrier that has not quoted drawn blank.
  it("draws each figure in words, a minimum premium of 0 as $0.00, and Not quoted for a carrier with no quote yet", () => {
    draw(carriers());
    expect(cells("Annual premium").map((c) => c.textContent)).toEqual(["$18,450.00 a year", "Not quoted"]);
    expect(cells("Experience modification").map((c) => c.textContent)).toEqual(["0.92", "Not quoted"]);
    expect(cells("Minimum premium").map((c) => c.textContent)).toEqual(["$0.00", "Not quoted"]);
    expect(cells("Workers' comp")[0].textContent).toBe("OR 2003: $4.12 per $100 of payroll");
  });

  // Catches: a note offered an area the comparison has no row for (the database refuses it), or no way to note the premium.
  it("offers a note the areas of a workers' comp quote, and sends the one chosen", async () => {
    const onAddNote = vi.fn().mockResolvedValue(undefined);
    draw(carriers(), onAddNote);
    const area = screen.getByLabelText("Cost area");
    expect(within(area).getAllByRole("option").map((o) => o.textContent)).toEqual(
      ["No particular area", "Annual premium", "Workers' comp", "Experience modification", "Minimum premium", "One-off fees"]);
    await userEvent.selectOptions(area, "annual_premium");
    await userEvent.type(screen.getByLabelText("Note"), "Includes the audit");
    await userEvent.click(screen.getByRole("button", { name: "Add note" }));
    await waitFor(() => expect(onAddNote).toHaveBeenCalledWith({ quoteRequestId: null, area: "annual_premium", visibility: "internal", body: "Includes the audit" }));
  });

  // Catches: the empty comparison of a workers' comp search telling the broker to send to a PEO.
  it("says quotes appear once the opportunity is sent to a carrier", () => {
    draw(comparison({ line: "workers_comp", columns: [] }));
    expect(screen.getByText("No quotes to compare yet. Quotes appear here once the opportunity is sent to a carrier.")).toBeInTheDocument();
  });
});

// The annual total and the current costs (N-3.1's second and third criteria, D-778 built). The arithmetic is annualTotal.test.ts's; this holds how it is drawn.
const basis = (over: Partial<ComparisonBasis> = {}): ComparisonBasis => ({
  certifiedAt: "2026-11-20T10:00:00Z", employees: 40, contractors: 0, payroll: 2_000_000, withoutSalary: 0,
  byClass: [{ state: "OR", classCode: "8810", employees: 40, payroll: 2_000_000 }],
  tiers: { EE: 20, "EE+SP": 5, "EE+CH": 5, FAM: 2, WAIVE: 8, unknown: 0 },
  current: { carrier: null, medicalPlans: [], wcCarrier: "Hartford", wcAnnualPremium: 61_000 },
  ...over,
});

const NO_CURRENT = { carrier: null, medicalPlans: [], wcCarrier: null, wcAnnualPremium: null };

describe("the annual total", () => {
  // Catches: a total drawn as $0 for a quote with nothing to work out, or no row for it at all.
  it("is a row of its own: each quote's total, Not worked out when nothing can be, and No quote yet for a PEO that has not quoted", () => {
    draw(comparison({ basis: basis({ current: NO_CURRENT }), columns: [
      { quoteRequestId: 1, peoName: "Insperity", status: "quoted", quote: quote({ adminFee: 85, adminFeeBasis: "per_employee_per_month" }) },
      { quoteRequestId: 2, peoName: "Justworks", status: "quoted", quote: quote({ adminFee: null, adminFeeBasis: null }) },
      { quoteRequestId: 3, peoName: "TriNet", status: "sent", quote: null },
    ] }));
    const row = cells("Annual total").map((c) => c.textContent);
    expect(row[0]).toBe("$40,800.00Counts: Administrative fee");
    expect(row[1]).toBe("Not worked out");
    expect(row[2]).toBe("No quote yet");
  });

  // Catches: a total read as complete when an area the quote gives could not be counted.
  it("says in its own cell what it counts and what it does not", () => {
    draw(comparison({ basis: basis({ current: NO_CURRENT }), columns: [{ quoteRequestId: 1, peoName: "Insperity", status: "quoted",
      quote: quote({ adminFee: 85, adminFeeBasis: "per_employee_per_month", unemployment: [{ state: "OR", charge: "peo_rate", rate: 2.4 }] }) }] }));
    const cell = cells("Annual total")[0];
    expect(cell.textContent).toContain("Counts: Administrative fee");
    expect(cell.textContent).toContain("Not counted: Unemployment tax");
  });

  // Catches: a total worked out from answers the prospect has not certified.
  it("waits for the intake to be certified", () => {
    draw(comparison({ basis: null }));
    expect(cells("Annual total").map((c) => c.textContent)).toEqual(["Waiting for the intake to be certified", "No quote yet"]);
  });

  // Catches: a total with no way to check it.
  it("shows the arithmetic behind each figure", async () => {
    draw(comparison({ basis: basis({ current: NO_CURRENT }), columns: [{ quoteRequestId: 1, peoName: "Insperity", status: "quoted", quote: quote({ adminFee: 85, adminFeeBasis: "per_employee_per_month" }) }] }));
    await userEvent.click(within(cells("How it is worked out")[0]).getByText("Show the arithmetic"));
    expect(screen.getByText(/\$85.00 × 40 employees × 12 months = \$40,800.00/)).toBeInTheDocument();
  });
});

describe("the current costs column", () => {
  // Catches: a current column that is first in name only, or shown when the intake gives no current cost.
  it("is the first column, with the premium the intake gives and a dash where it gives nothing", () => {
    draw(comparison({ basis: basis() }));
    const table = screen.getByRole("table", { name: "Quotes side by side" });
    expect(within(table).getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Cost area", "Current costsFrom the certified intake", "Insperity", "TriNet"]);
    expect(cells("Workers' comp").map((c) => c.textContent)).toEqual(["$61,000.00 a year", "Not quoted", "Not quoted"]);
    expect(cells("Administrative fee")[0].textContent).toBe("—");
    expect(cells("Annual total")[0].textContent).toContain("$61,000.00");
  });

  it("is not there when the intake holds no current cost, or before it is certified", () => {
    draw(comparison({ basis: basis({ current: { carrier: null, medicalPlans: [], wcCarrier: null, wcAnnualPremium: null } }) }));
    expect(within(screen.getByRole("table", { name: "Quotes side by side" })).getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Cost area", "Insperity", "TriNet"]);
  });
});

describe("Mark the one chosen (CRM-Q4.2, D-2472)", () => {
  // Catches: the story's way from the comparison to Mark won missing, offered on a PEO with no quote (the database's Won needs a quoted one, D-463), or offered where
  // the opportunity can't be closed (no handler given).
  it("offers Mark the one chosen under each quoted PEO, and says which was picked", async () => {
    const onChoose = vi.fn();
    render(<QuoteComparison comparison={comparison()} onAddNote={vi.fn()} onChoose={onChoose} />);
    const row = cells("Chosen");
    expect(within(row[0]).getByRole("button", { name: "Mark Insperity as the one chosen" })).toBeInTheDocument();
    expect(within(row[1]).queryByRole("button")).toBeNull();
    await userEvent.click(within(row[0]).getByRole("button", { name: "Mark Insperity as the one chosen" }));
    expect(onChoose).toHaveBeenCalledWith(1);
  });

  it("has no Chosen row where the opportunity can't be closed", () => {
    draw();
    expect(within(screen.getByRole("table", { name: "Quotes side by side" })).queryByRole("rowheader", { name: "Chosen" })).toBeNull();
  });

  it("leaves the current costs' cell empty on the Chosen row", () => {
    render(<QuoteComparison comparison={comparison({ basis: basis() })} onAddNote={vi.fn()} onChoose={vi.fn()} />);
    const row = cells("Chosen");
    expect(row).toHaveLength(3);
    expect(within(row[0]).queryByRole("button")).toBeNull();
    expect(within(row[1]).getByRole("button", { name: "Mark Insperity as the one chosen" })).toBeInTheDocument();
  });
});

describe("the current costs column on a workers' comp search", () => {
  // Catches: the employer's current premium put on the rates row (where a PEO search has it) instead of beside the carriers' premiums, or current medical counted
  // in a comparison no carrier quotes medical on.
  it("puts the current premium on the Annual premium row and counts nothing else", () => {
    const plan = { name: "BlueCross PPO", carrier: "BlueCross", rateEe: 500, rateEeSp: 1000, rateEeCh: 900, rateFam: 1500 };
    draw(comparison({
      line: "workers_comp",
      basis: basis({ current: { carrier: "BlueCross", medicalPlans: [plan], wcCarrier: "Hartford", wcAnnualPremium: 61_000 } }),
      columns: [{ quoteRequestId: 5, peoName: "Granite Ridge Mutual", status: "quoted", quote: quote({ adminFee: null, adminFeeBasis: null, annualPremium: 18_450 }) }],
    }));
    expect(cells("Annual premium").map((c) => c.textContent)).toEqual(["$61,000.00 a year", "$18,450.00 a year"]);
    expect(cells("Workers' comp")[0].textContent).toBe("—");
    expect(cells("Annual total").map((c) => c.textContent)).toEqual(["$61,000.00Counts: Annual premium", "$18,450.00Counts: Annual premium"]);
  });
});

describe("quotes the broker already had (ADR 0037)", () => {
  const brought = (broughtId: number, peoName: string, over: Partial<ComparedQuote> = {}) => ({ quoteRequestId: null, broughtId, peoName, status: "quoted", quote: quote({ id: broughtId, ...over }) });
  const note: ComparisonNote = { id: 1, quoteRequestId: null, area: null, visibility: "internal", body: "Ask both again", author: null, createdAt: "2026-12-24T00:00:00Z" };

  // Catches: one of these taken for a quote request: marked as chosen, noted on, or a note on the whole comparison put under its name.
  it("marks each as added by the broker, and offers it neither a note of its own nor Mark the one chosen", () => {
    render(<QuoteComparison comparison={comparison({ columns: [brought(5, "Alder"), { quoteRequestId: 1, peoName: "Insperity", status: "quoted", quote: quote() }], notes: [note] })} onAddNote={vi.fn()} onChoose={vi.fn()} />);
    expect(screen.getByRole("columnheader", { name: /Alder.*Added by you/ })).toBeInTheDocument();
    expect(within(screen.getByLabelText("About")).getAllByRole("option").map((o) => o.textContent)).toEqual(["The whole comparison", "Insperity"]);
    expect(screen.getAllByRole("button", { name: /as the one chosen/ }).map((b) => b.getAttribute("aria-label"))).toEqual(["Mark Insperity as the one chosen"]);
    expect(screen.getByText("Internal · The comparison")).toBeInTheDocument();
  });

  // Catches: numbers typed over a certified intake's, or asked for where every quote waits for one.
  it("asks for the company's numbers only when there is no certified intake to take them from", () => {
    draw(comparison({ columns: [brought(5, "Alder")] }));
    expect(screen.getByRole("group", { name: "Work out annual totals" })).toBeInTheDocument();
    cleanup();
    draw(comparison({ basis: basis(), columns: [brought(5, "Alder")] }));
    expect(screen.queryByRole("group", { name: "Work out annual totals" })).toBeNull();
    cleanup();
    draw();
    expect(screen.queryByRole("group", { name: "Work out annual totals" })).toBeNull();
  });

  // Catches: a fee alone standing beside a fee and one-off costs as if it were the cheaper quote.
  it("says when two totals don't count the same costs, and says nothing when they do", async () => {
    draw(comparison({ columns: [brought(5, "Alder", { oneOffFees: [{ name: "Setup", amount: 500 }] }), brought(6, "Birch")] }));
    await userEvent.type(screen.getByLabelText("Employees"), "10");
    expect(screen.getByRole("note")).toHaveTextContent("These totals don't count the same costs");
    cleanup();
    draw(comparison({ columns: [brought(5, "Alder"), brought(6, "Birch")] }));
    await userEvent.type(screen.getByLabelText("Employees"), "10");
    expect(screen.queryByRole("note")).toBeNull();
  });
  // Catches: a bundled quote drawn as if it left out what its fee holds, and beside it a total that is lower only by the payroll taxes (ADR 0038).
  it("says what a bundled fee holds, adds payroll taxes to the others, and names what still differs", async () => {
    draw(comparison({ columns: [
      brought(5, "Alder", { adminFee: 20, adminFeeBasis: "percent_of_payroll", feeIncludes: ["payroll_taxes", "workers_comp"] }),
      brought(6, "Birch", { adminFee: 5, adminFeeBasis: "percent_of_payroll" }),
    ] }));
    await userEvent.type(screen.getByLabelText("Employees"), "10");
    await userEvent.type(screen.getByLabelText("Yearly payroll ($)"), "400000");
    expect(cells("Administrative fee")[0]).toHaveTextContent("20% of payroll, which includes payroll taxes and workers' comp");
    expect(cells("Workers' comp").map((c) => c.textContent)).toEqual(["In the administrative fee", "Not quoted"]);
    // Birch: 5% of 400,000, then 7.65% of it and 10 × 42.
    expect(cells("Annual total").map((c) => c.textContent)).toEqual([
      "$80,000.00Counts: Administrative feeIn the fee: Employer payroll taxes, Workers' comp", "$51,020.00Counts: Administrative fee, Employer payroll taxes",
    ]);
    expect(screen.getByRole("note")).toHaveTextContent("Not in every total: workers' comp.");
  });
});
