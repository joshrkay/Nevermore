import { describe, expect, it } from "vitest";
import { peoNameFor, quotesFromFiles, type ReadFile } from "./broughtQuotes";

const file = (id: number, peo: string, draft: ReadFile["proposal"]["draft"], sources: ReadFile["proposal"]["sources"] = {}): ReadFile => ({ id, name: `${id}.pdf`, peo, proposal: { draft, sources } });

describe("peoNameFor", () => {
  // Catches: a legal name starting a second column beside the listed PEO, or a guess between two listed PEOs.
  it("takes the listed PEO a document's name is, the name as given when none or several match, and nothing for nothing", () => {
    expect(peoNameFor("TriNet HR III, Inc.", ["Insperity", "TriNet"])).toBe("TriNet");
    expect(peoNameFor("  Harbor   PEO ", ["Insperity"])).toBe("Harbor PEO");
    expect(peoNameFor("Vensure", ["Vensure East", "Vensure West"])).toBe("Vensure");
    expect(peoNameFor(null, ["TriNet"])).toBe("");
  });
});

describe("quotesFromFiles", () => {
  // Catches: one PEO's figures in another's quote, a disagreement settled silently, or a file nobody has named counted.
  it("puts each PEO's files together whatever the letter case, says where they disagree, and leaves out a file with no name", () => {
    const quotes = quotesFromFiles([
      file(1, "TriNet", { adminFee: 95, adminFeeBasis: "per_employee_per_month", expiresOn: "2027-01-31" }, { adminFee: "Page 1" }),
      file(2, "Insperity", { adminFee: 110, adminFeeBasis: "per_employee_per_month" }),
      file(3, "trinet ", { expiresOn: "2027-02-28", medical: [{ plan: "Gold", tier: "family", monthly: 1500 }] }),
      file(4, " ", { adminFee: 1, adminFeeBasis: "per_employee_per_month" }),
    ]);
    expect(quotes.map((q) => [q.peo, q.files.map((f) => f.id)])).toEqual([["TriNet", [1, 3]], ["Insperity", [2]]]);
    expect(quotes[0].merged.draft).toEqual({ adminFee: 95, adminFeeBasis: "per_employee_per_month", medical: [{ plan: "Gold", tier: "family", monthly: 1500 }] });
    expect(quotes[0].merged.sources.adminFee).toBe("1.pdf, Page 1");
    expect(quotes[0].merged.conflicts.map((c) => c.figure)).toEqual(["expiresOn"]);
  });
});
