import { describe, expect, it } from "vitest";
import { mergeQuoteProposals } from "./merge";
import type { QuoteProposal } from "./proposal";

const reading = (file: string, proposal: QuoteProposal) => ({ file, proposal });

describe("mergeQuoteProposals: one file", () => {
  it("is the file's own proposal, its pages named as before and no conflicts", () => {
    const one = reading("quote.pdf", { draft: { adminFee: 40, adminFeeBasis: "per_employee_per_month" }, sources: { adminFee: "Page 1" } });
    expect(mergeQuoteProposals([one])).toEqual({ draft: { adminFee: 40, adminFeeBasis: "per_employee_per_month" }, sources: { adminFee: "Page 1" }, conflicts: [] });
  });

  it("is an empty proposal for no files", () => {
    expect(mergeQuoteProposals([])).toEqual({ draft: {}, sources: {}, conflicts: [] });
  });
});

describe("mergeQuoteProposals: figures split across files", () => {
  it("takes each figure from the file that gives it, naming the file and the page", () => {
    const merged = mergeQuoteProposals([
      reading("proposal.pdf", { draft: { adminFee: 85, adminFeeBasis: "per_employee_per_month", startOn: "2027-01-01" }, sources: { adminFee: "Page 1", startOn: "Page 2" } }),
      reading("medical rates.pdf", { draft: { medical: [{ plan: "Gold PPO", tier: "family", monthly: 1800 }] }, sources: { medical: "Page 3" } }),
    ]);
    expect(merged.draft).toEqual({
      adminFee: 85, adminFeeBasis: "per_employee_per_month", startOn: "2027-01-01",
      medical: [{ plan: "Gold PPO", tier: "family", monthly: 1800 }],
    });
    expect(merged.sources).toEqual({ adminFee: "proposal.pdf, Page 1", startOn: "proposal.pdf, Page 2", medical: "medical rates.pdf, Page 3" });
    expect(merged.conflicts).toEqual([]);
  });

  it("names a file with no page when the file's reading gave none", () => {
    const merged = mergeQuoteProposals([
      reading("a.pdf", { draft: { startOn: "2027-01-01" }, sources: {} }),
      reading("b.pdf", { draft: {}, sources: {} }),
    ]);
    expect(merged.sources).toEqual({ startOn: "a.pdf" });
  });

  it("joins one cost area's lines from several files, a line two files both give kept once, and names every file it came from", () => {
    const merged = mergeQuoteProposals([
      reading("a.pdf", { draft: { workersComp: [{ state: "CA", class_code: "8810", rate: 0.31 }, { state: "TX", class_code: "8810", rate: 0.2 }] }, sources: { workersComp: "Page 4" } }),
      reading("b.pdf", { draft: { workersComp: [{ state: "TX", class_code: "8810", rate: 0.2 }, { state: "NV", class_code: "8742", rate: 0.5 }] }, sources: { workersComp: "Page 1" } }),
    ]);
    expect(merged.draft.workersComp).toEqual([
      { state: "CA", class_code: "8810", rate: 0.31 },
      { state: "TX", class_code: "8810", rate: 0.2 },
      { state: "NV", class_code: "8742", rate: 0.5 },
    ]);
    expect(merged.sources.workersComp).toBe("a.pdf, Page 4; b.pdf, Page 1");
    expect(merged.conflicts).toEqual([]);
  });

  it("keeps a figure two files agree on, from the first file", () => {
    const merged = mergeQuoteProposals([
      reading("a.pdf", { draft: { expiresOn: "2027-02-01", kind: "estimate" }, sources: { expiresOn: "Page 1", kind: "Page 1" } }),
      reading("b.pdf", { draft: { expiresOn: "2027-02-01", kind: "estimate" }, sources: { expiresOn: "Page 2", kind: "Page 2" } }),
    ]);
    expect(merged.draft).toEqual({ expiresOn: "2027-02-01", kind: "estimate" });
    expect(merged.sources).toEqual({ expiresOn: "a.pdf, Page 1", kind: "a.pdf, Page 1" });
    expect(merged.conflicts).toEqual([]);
  });
});

describe("mergeQuoteProposals: files that disagree", () => {
  it("leaves out a figure two files give differently and says what each said and where, never choosing one", () => {
    const merged = mergeQuoteProposals([
      reading("a.pdf", { draft: { adminFee: 85, adminFeeBasis: "per_employee_per_month", startOn: "2027-01-01" }, sources: { adminFee: "Page 1", startOn: "Page 1" } }),
      reading("b.pdf", { draft: { adminFee: 3.1, adminFeeBasis: "percent_of_payroll" }, sources: { adminFee: "Page 2" } }),
    ]);
    expect(merged.draft).toEqual({ startOn: "2027-01-01" });
    expect(merged.sources).toEqual({ startOn: "a.pdf, Page 1" });
    expect(merged.conflicts).toEqual([
      {
        figure: "adminFee",
        line: null,
        values: [
          { value: { adminFee: 85, adminFeeBasis: "per_employee_per_month" }, source: "a.pdf, Page 1" },
          { value: { adminFee: 3.1, adminFeeBasis: "percent_of_payroll" }, source: "b.pdf, Page 2" },
        ],
      },
    ]);
  });

  it("treats the same fee on a different basis as a disagreement", () => {
    const merged = mergeQuoteProposals([
      reading("a.pdf", { draft: { adminFee: 3, adminFeeBasis: "per_employee_per_month" }, sources: {} }),
      reading("b.pdf", { draft: { adminFee: 3, adminFeeBasis: "percent_of_payroll" }, sources: {} }),
    ]);
    expect(merged.draft).toEqual({});
    expect(merged.conflicts.map((c) => c.figure)).toEqual(["adminFee"]);
  });

  it("leaves out only the line two files give differently, keeps the area's other lines, and names the line", () => {
    const merged = mergeQuoteProposals([
      reading("a.pdf", { draft: { medical: [{ plan: "Gold PPO", tier: "family", monthly: 1800 }, { plan: "Gold PPO", tier: "employee_only", monthly: 620 }] }, sources: { medical: "Page 3" } }),
      reading("b.pdf", { draft: { medical: [{ plan: "gold ppo", tier: "family", monthly: 1850 }] }, sources: { medical: "Page 1" } }),
    ]);
    expect(merged.draft.medical).toEqual([{ plan: "Gold PPO", tier: "employee_only", monthly: 620 }]);
    expect(merged.conflicts).toEqual([
      {
        figure: "medical",
        line: "Gold PPO, family",
        values: [
          { value: { plan: "Gold PPO", tier: "family", monthly: 1800 }, source: "a.pdf, Page 3" },
          { value: { plan: "gold ppo", tier: "family", monthly: 1850 }, source: "b.pdf, Page 1" },
        ],
      },
    ]);
  });

  it("leaves an area out, never as an empty list, when every one of its lines disagrees", () => {
    const merged = mergeQuoteProposals([
      reading("a.pdf", { draft: { unemployment: [{ state: "CA", charge: "employer_rate" }] }, sources: { unemployment: "Page 1" } }),
      reading("b.pdf", { draft: { unemployment: [{ state: "CA", charge: "peo_rate", rate: 3.4 }] }, sources: { unemployment: "Page 1" } }),
    ]);
    expect("unemployment" in merged.draft).toBe(false);
    expect("unemployment" in merged.sources).toBe(false);
    expect(merged.conflicts).toEqual([
      {
        figure: "unemployment",
        line: "CA",
        values: [
          { value: { state: "CA", charge: "employer_rate" }, source: "a.pdf, Page 1" },
          { value: { state: "CA", charge: "peo_rate", rate: 3.4 }, source: "b.pdf, Page 1" },
        ],
      },
    ]);
  });

  it("lists each distinct value once when three files give a figure two ways", () => {
    const merged = mergeQuoteProposals([
      reading("a.pdf", { draft: { startOn: "2027-01-01" }, sources: {} }),
      reading("b.pdf", { draft: { startOn: "2027-02-01" }, sources: {} }),
      reading("c.pdf", { draft: { startOn: "2027-01-01" }, sources: {} }),
    ]);
    expect(merged.conflicts).toEqual([
      { figure: "startOn", line: null, values: [{ value: { startOn: "2027-01-01" }, source: "a.pdf" }, { value: { startOn: "2027-02-01" }, source: "b.pdf" }] },
    ]);
  });
});

describe("mergeQuoteProposals: naming the file", () => {
  it("names the file of a lone reading when asked (several files were read and only one could be)", () => {
    const merged = mergeQuoteProposals([reading("a.pdf", { draft: { startOn: "2027-01-01" }, sources: { startOn: "Page 1" } })], { nameFiles: true });
    expect(merged.sources).toEqual({ startOn: "a.pdf, Page 1" });
  });
});

describe("mergeQuoteProposals: what a fee includes (ADR 0038)", () => {
  it("is taken from the file that says it, and left out with both said when two files differ", () => {
    const fee = reading("fee.pdf", { draft: { adminFee: 24, adminFeeBasis: "percent_of_payroll" }, sources: { adminFee: "Page 1" } });
    const terms = reading("terms.pdf", { draft: { feeIncludes: ["payroll_taxes", "medical"] }, sources: { feeIncludes: "Page 4" } });
    const other = reading("letter.pdf", { draft: { feeIncludes: ["payroll_taxes"] }, sources: {} });
    expect(mergeQuoteProposals([fee, terms])).toMatchObject({ draft: { adminFee: 24, feeIncludes: ["payroll_taxes", "medical"] }, sources: { feeIncludes: "terms.pdf, Page 4" }, conflicts: [] });
    const differ = mergeQuoteProposals([fee, terms, other]);
    expect(differ.draft).not.toHaveProperty("feeIncludes");
    expect(differ.conflicts).toEqual([{ figure: "feeIncludes", line: null, values: [{ value: { feeIncludes: ["payroll_taxes", "medical"] }, source: "terms.pdf, Page 4" }, { value: { feeIncludes: ["payroll_taxes"] }, source: "letter.pdf" }] }]);
  });
});
