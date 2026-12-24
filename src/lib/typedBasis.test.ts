import { describe, expect, it } from "vitest";
import { annualTotal } from "./annualTotal";
import type { ComparedQuote } from "./quoteComparisonApi";
import { NO_FACTS, notANumber, pricedClasses, typedBasis } from "./typedBasis";

const quote = (over: Partial<ComparedQuote> = {}): ComparedQuote => ({
  id: 1, kind: "estimate", receivedOn: null, expiresOn: null, proposedStartOn: null, adminFee: 100, adminFeeBasis: "per_employee_per_month", oneOffFees: null, workersComp: null, unemployment: null,
  medical: null, note: null, annualPremium: null, experienceMod: null, minimumPremium: null, ...over,
});
const comp = [{ state: "OR", classCode: "8832", rate: 0.5 }, { state: "OR", classCode: "8810", rate: 0.1 }];
const medical = [{ plan: "Gold", tier: "employee_only", monthly: 600 }, { plan: "Gold", tier: "family", monthly: 1500 }];

describe("typedBasis", () => {
  it("is nothing until something usable is typed", () => {
    expect(typedBasis(NO_FACTS, [])).toBeNull();
    expect(typedBasis({ ...NO_FACTS, employees: "lots" }, [])).toBeNull();
  });

  // Catches: a typed number not reaching the total, or a comma or dollar sign refused.
  it("gives the total every area of a quote, from numbers typed as people type them", () => {
    const q = quote({ workersComp: comp, medical });
    const basis = typedBasis({ employees: "12", payroll: "", byClass: { "OR 8832": "$400,000", "OR 8810": "200,000" }, tiers: { EE: "8", "EE+SP": "0", "EE+CH": "0", FAM: "2" } }, pricedClasses([q, null]));
    const total = annualTotal(q, "peo", basis!);
    expect(total.counted.map((c) => [c.area, c.amount])).toEqual([["admin_fee", 14400], ["workers_comp", 2200], ["medical", 93600]]);
    expect(total.uncounted).toEqual([]);
  });

  // Catches: a box left empty counted as 0, so a quote looks cheaper than it is, or blamed on a census that isn't there.
  it("names what isn't filled in and counts none of it", () => {
    const q = quote({ adminFee: 2, adminFeeBasis: "percent_of_payroll", workersComp: comp, medical });
    const total = annualTotal(q, "peo", typedBasis({ ...NO_FACTS, employees: "12", byClass: { "OR 8832": "400000" } }, pricedClasses([q]))!);
    expect(total.total).toBeNull();
    expect(total.uncounted).toEqual([
      { area: "admin_fee", why: "the payroll isn't filled in" },
      { area: "workers_comp", why: "the payroll for OR 8810 isn't filled in" },
      { area: "medical", why: "how many are on each tier isn't filled in" },
    ]);
    expect(annualTotal(quote(), "peo", typedBasis({ ...NO_FACTS, payroll: "5" }, [])!).uncounted).toEqual([{ area: "admin_fee", why: "the number of employees isn't filled in" }]);
  });

  // Catches: a tier left empty, or holding no number, taken for nobody on it, so medical looks cheaper than it is.
  it("counts no medical until every tier is filled in, 0 among them", () => {
    const q = quote({ medical });
    const areas = (over: object) => annualTotal(q, "peo", typedBasis({ ...NO_FACTS, employees: "12", tiers: { EE: "5", "EE+SP": "0", "EE+CH": "0", FAM: "0", ...over } }, [])!);
    expect(areas({}).counted.map((c) => [c.area, c.amount])).toEqual([["admin_fee", 14400], ["medical", 36000]]);
    for (const FAM of ["", "two"]) expect(areas({ FAM }).uncounted).toEqual([{ area: "medical", why: "how many are on each tier isn't filled in" }]);
  });

  it("says when a box holds no number", () => {
    expect([notANumber(""), notANumber("$1,200.50"), notANumber("1.5", true), notANumber("-3"), notANumber("ten")]).toEqual([false, false, true, true, true]);
  });
});
