import { describe, expect, it } from "vitest";
import { EMPTY_CHAMBER_DATA } from "./chamberTypes";
import type { PeoRecord } from "./peoCatalog";
import type { FieldKey } from "./provenance";
import { candidatePeos, neededFirst } from "./relevance";

const TODAY = "2026-12-24";
const peo = (name: string, neededToQuote: FieldKey[], minHeadcount: number | null = null, listed = true): PeoRecord => ({
  name, listed, lastVerified: "2026-12-01",
  profile: {
    version: 1, neededToQuote, neededBeforeSigning: ["website"], censusLayout: null, documents: [], extraQuestions: [], publishedAt: null,
    rules: { minHeadcount, statesServed: null, excludedIndustries: null, excludedClassCodes: null, minEnrolmentPercent: null, maxExperienceMod: null, excludedNaics: null },
    sources: minHeadcount === null ? {} : { min_headcount: { kind: "document", name: "Guide", checkedOn: "2026-12-01" } },
  },
});
const twenty = { ...EMPTY_CHAMBER_DATA, employee_count: 20 };
const names = (peos: PeoRecord[]) => peos.map((p) => p.name);

describe("neededFirst (K-5.2)", () => {
  // Break caught: ordering by the catalog's order rather than by how many PEOs need the answer.
  it("puts what most PEOs need first, a tie in the intake's own order, and nothing needed only before signing", () => {
    const catalog = [peo("A", ["wc_carrier", "renewal_date"]), peo("B", ["renewal_date", "current_carrier"])];
    expect(neededFirst(twenty, catalog, null, TODAY)).toEqual(["renewal_date", "current_carrier", "wc_carrier"]);
  });

  // Break caught: a PEO that won't take the employer still deciding what it is asked.
  it("leaves out a PEO whose check the employer fails, one not listed and one with no profile, and keeps one it can't tell yet", () => {
    const catalog = [peo("Big only", ["wc_carrier"], 50), peo("Unlisted", ["wc_carrier"], null, false), { ...peo("Bare", []), profile: null }, peo("Fits", ["renewal_date"], 5)];
    expect(names(candidatePeos(twenty, catalog, null, TODAY))).toEqual(["Fits"]);
    expect(names(candidatePeos(EMPTY_CHAMBER_DATA, catalog, null, TODAY))).toEqual(["Big only", "Fits"]);
  });

  it("goes by the chosen PEO alone once it has a profile, even one that isn't met", () => {
    const catalog = [peo("Big only", ["wc_carrier"], 50), peo("Fits", ["renewal_date"])];
    expect(neededFirst(twenty, catalog, "big only", TODAY)).toEqual(["wc_carrier"]);
    expect(neededFirst(twenty, catalog, "Someone else", TODAY)).toEqual(["renewal_date"]);
  });

  it("asks for nothing first while no profile is published", () => {
    expect(neededFirst(twenty, [{ ...peo("A", ["wc_carrier"]), profile: null }], null, TODAY)).toEqual([]);
  });
});
