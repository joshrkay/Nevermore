import { describe, expect, it } from "vitest";
import { describeQuoteConflict, notReadWords } from "./quoteConflicts";

describe("describeQuoteConflict", () => {
  it("words a date the files give two ways, with where each was read", () => {
    expect(describeQuoteConflict({ figure: "startOn", line: null, values: [{ value: { startOn: "2027-01-01" }, source: "a.pdf, Page 1" }, { value: { startOn: "2027-02-01" }, source: "b.pdf, Page 2" }] }))
      .toBe("Proposed start: Jan 1, 2027 (a.pdf, Page 1) or Feb 1, 2027 (b.pdf, Page 2)");
  });

  it("words the administrative fee with its basis", () => {
    expect(describeQuoteConflict({
      figure: "adminFee", line: null,
      values: [{ value: { adminFee: 85, adminFeeBasis: "per_employee_per_month" }, source: "a.pdf" }, { value: { adminFee: 3.1, adminFeeBasis: "percent_of_payroll" }, source: "b.pdf" }],
    })).toBe("Admin fee: $85.00 per employee per month (a.pdf) or 3.1% of payroll (b.pdf)");
  });

  it("words estimate or firm offer", () => {
    expect(describeQuoteConflict({ figure: "kind", line: null, values: [{ value: { kind: "estimate" }, source: "a.pdf" }, { value: { kind: "firm_offer" }, source: "b.pdf" }] }))
      .toBe("Estimate or firm offer: Estimate (a.pdf) or Firm offer (b.pdf)");
  });

  it("words a line of each cost area, naming the line", () => {
    expect(describeQuoteConflict({ figure: "medical", line: "Gold PPO, family", values: [{ value: { plan: "Gold PPO", tier: "family", monthly: 1800 }, source: "a.pdf" }, { value: { plan: "Gold PPO", tier: "family", monthly: 1850 }, source: "b.pdf" }] }))
      .toBe("Medical, Gold PPO, family: $1,800.00 a month (a.pdf) or $1,850.00 a month (b.pdf)");
    expect(describeQuoteConflict({ figure: "workersComp", line: "CA 8810", values: [{ value: { state: "CA", class_code: "8810", rate: 0.31 }, source: "a.pdf" }, { value: { state: "CA", class_code: "8810", rate: 0.35 }, source: "b.pdf" }] }))
      .toBe("Workers' comp, CA 8810: 0.31 per $100 of payroll (a.pdf) or 0.35 per $100 of payroll (b.pdf)");
    expect(describeQuoteConflict({ figure: "unemployment", line: "CA", values: [{ value: { state: "CA", charge: "employer_rate" }, source: "a.pdf" }, { value: { state: "CA", charge: "peo_rate", rate: 3.4 }, source: "b.pdf" }] }))
      .toBe("Unemployment tax, CA: the employer's own rate (a.pdf) or the PEO's rate of 3.4% (b.pdf)");
    expect(describeQuoteConflict({ figure: "oneOffFees", line: "Setup", values: [{ value: { name: "Setup", amount: 500 }, source: "a.pdf" }, { value: { name: "setup", amount: 0 }, source: "b.pdf" }] }))
      .toBe("One-off fees, Setup: $500.00 (a.pdf) or $0.00 (b.pdf)");
  });

  it("leaves out the brackets for a value read from no named place", () => {
    expect(describeQuoteConflict({ figure: "expiresOn", line: null, values: [{ value: { expiresOn: "2027-01-01" }, source: "" }, { value: { expiresOn: "2027-01-31" }, source: "b.pdf" }] }))
      .toBe("Expires on: Jan 1, 2027 or Jan 31, 2027 (b.pdf)");
  });
});

describe("notReadWords", () => {
  it("says why a file was left out of the quote", () => {
    expect(notReadWords({ fileName: "locked.pdf", status: "encrypted" })).toBe("locked.pdf: it is password protected");
    expect(notReadWords({ fileName: "w9.pdf", status: "not_a_quote" })).toBe("w9.pdf: it doesn't look like a quote");
    expect(notReadWords({ fileName: "other.pdf", status: "another_peo", peoNamed: "Insperity" })).toBe("other.pdf: it is a quote from Insperity");
    expect(notReadWords({ fileName: "big.pdf", status: "too_large" })).toBe("big.pdf: it is over 10 MB");
  });
});
