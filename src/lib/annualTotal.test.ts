import { describe, expect, it } from "vitest";
import { annualTotal, currentCosts, type ComparisonBasis } from "./annualTotal";
import type { ComparedQuote } from "@/lib/quoteComparisonApi";

// The annual total of a quote and the current costs (N-3.1, D-778 built). Each figure is worked out from the certified intake's sums and the quote, shown with its
// arithmetic, and an area that cannot be worked out is named and left out, never counted as 0.

const basis = (over: Partial<ComparisonBasis> = {}): ComparisonBasis => ({
  certifiedAt: "2026-11-20T10:00:00Z",
  employees: 40,
  contractors: 2,
  payroll: 2_000_000,
  withoutSalary: 0,
  byClass: [{ state: "OR", classCode: "8810", employees: 30, payroll: 1_500_000 }, { state: "WA", classCode: "8742", employees: 10, payroll: 500_000 }],
  tiers: { EE: 20, "EE+SP": 5, "EE+CH": 5, FAM: 2, WAIVE: 8, unknown: 0 },
  current: { carrier: null, medicalPlans: [], wcCarrier: null, wcAnnualPremium: null },
  ...over,
});
const quote = (over: Partial<ComparedQuote> = {}): ComparedQuote => ({
  id: 1, kind: "firm_offer", receivedOn: null, expiresOn: null, proposedStartOn: null, adminFee: null, adminFeeBasis: null, oneOffFees: null, workersComp: null,
  unemployment: null, medical: null, note: null, annualPremium: null, experienceMod: null, minimumPremium: null, ...over,
});
const areas = (r: { counted: { area: string }[] }) => r.counted.map((p) => p.area);

describe("the administrative fee", () => {
  // Catches: a percentage taken of the wrong base, or a per-employee fee charged for 11 months or on contractors.
  it("is a percentage of the certified payroll, or a fee per W-2 employee for twelve months", () => {
    const pct = annualTotal(quote({ adminFee: 1.5, adminFeeBasis: "percent_of_payroll" }), "peo", basis());
    expect(pct.total).toBe(30_000);
    expect(pct.counted[0].working).toBe("1.5% of $2,000,000.00 payroll = $30,000.00");
    const per = annualTotal(quote({ adminFee: 85, adminFeeBasis: "per_employee_per_month" }), "peo", basis());
    expect(per.total).toBe(40_800);
    expect(per.counted[0].working).toBe("$85.00 × 40 employees × 12 months = $40,800.00");
  });

  // Catches: a waived fee (a real 0) read as left out, so a free fee is missing from the total.
  it("counts a waived fee as 0 dollars, because the quote says so", () => {
    const r = annualTotal(quote({ adminFee: 0, adminFeeBasis: "per_employee_per_month" }), "peo", basis());
    expect(r.total).toBe(0);
    expect(areas(r)).toEqual(["admin_fee"]);
  });

  // Catches: a percentage worked out on a payroll that is short by the people with no salary, which understates the cost.
  it("is not counted when the payroll is not complete, and says why", () => {
    const r = annualTotal(quote({ adminFee: 1.5, adminFeeBasis: "percent_of_payroll" }), "peo", basis({ withoutSalary: 3 }));
    expect(r.total).toBeNull();
    expect(r.uncounted).toEqual([{ area: "admin_fee", why: "3 employees in the census have no salary, so the payroll is not complete" }]);
  });

  it("is not counted when the census gives no payroll or no employees", () => {
    expect(annualTotal(quote({ adminFee: 1, adminFeeBasis: "percent_of_payroll" }), "peo", basis({ payroll: 0 })).uncounted[0].why).toBe("the census gives no payroll");
    expect(annualTotal(quote({ adminFee: 85, adminFeeBasis: "per_employee_per_month" }), "peo", basis({ employees: 0 })).uncounted[0].why).toBe("the census has no W-2 employees to charge it on");
  });
});

describe("one-off fees", () => {
  // Catches: the fees dropped from the total, or an empty list counted as a 0 line.
  it("are added as quoted, and an empty list is a quote that leaves them out", () => {
    const r = annualTotal(quote({ oneOffFees: [{ name: "Setup", amount: 500 }, { name: "Onboarding", amount: 250.5 }] }), "peo", basis());
    expect(r.total).toBe(750.5);
    expect(r.counted[0].working).toBe("Setup $500.00 + Onboarding $250.50 = $750.50");
    expect(annualTotal(quote({ oneOffFees: [] }), "peo", basis()).total).toBeNull();
  });
});

describe("workers' comp worked out from the quote's rates", () => {
  const rates = [{ state: "OR", classCode: "8810", rate: 0.25 }, { state: "WA", classCode: "8742", rate: 0.4 }];

  // Catches: the rate applied per dollar instead of per $100, or one state's payroll charged at another state's rate.
  it("charges each state and class code's payroll at its own rate per $100", () => {
    const r = annualTotal(quote({ workersComp: rates }), "peo", basis());
    expect(r.total).toBe(5_750);
    expect(r.counted[0].working).toBe("OR 8810: $1,500,000.00 ÷ 100 × $0.25 = $3,750.00; WA 8742: $500,000.00 ÷ 100 × $0.40 = $2,000.00; together $5,750.00");
  });

  // Catches: a class the quote has no rate for counted as free, which makes the quote look cheaper than it is.
  it("is not counted at all when any class has no rate, naming it", () => {
    const r = annualTotal(quote({ workersComp: [rates[0]] }), "peo", basis());
    expect(r.total).toBeNull();
    expect(r.uncounted).toEqual([{ area: "workers_comp", why: "the quote has no rate for WA 8742" }]);
  });

  // Catches: pay with no class code quietly left out of the base.
  it("is not counted when people in the census have no state or class code", () => {
    const r = annualTotal(quote({ workersComp: rates }), "peo", basis({ byClass: [{ state: "OR", classCode: "", employees: 4, payroll: 200_000 }] }));
    expect(r.uncounted[0].why).toBe("4 employees in the census have no state or class code");
  });
});

describe("unemployment tax", () => {
  // Catches: the PEO's own-rate tax silently missing from a total that looks complete, or counted with an invented wage base.
  it("charged at the PEO's rate is named as not counted, and at the employer's own rate is not a cost of the quote", () => {
    const own = annualTotal(quote({ adminFee: 85, adminFeeBasis: "per_employee_per_month", unemployment: [{ state: "OR", charge: "employer_rate" }] }), "peo", basis());
    expect(own.uncounted).toEqual([]);
    const peo = annualTotal(quote({ adminFee: 85, adminFeeBasis: "per_employee_per_month", unemployment: [{ state: "OR", charge: "peo_rate", rate: 2.4 }] }), "peo", basis());
    expect(peo.total).toBe(40_800);
    expect(peo.uncounted).toEqual([{ area: "unemployment", why: "the PEO charges it at its own rate, on the state's taxable wage base, which the intake does not hold" }]);
  });
});

describe("medical", () => {
  const one = [
    { plan: "Gold", tier: "employee_only", monthly: 600 }, { plan: "Gold", tier: "employee_spouse", monthly: 1200 },
    { plan: "Gold", tier: "employee_children", monthly: 1000 }, { plan: "Gold", tier: "family", monthly: 1800 },
  ];

  // Catches: waived people charged, or a tier's count multiplied by another tier's rate.
  it("charges each tier's people at its monthly rate for twelve months, and nothing for people who waived", () => {
    const r = annualTotal(quote({ medical: one }), "peo", basis());
    // 20 × 600 + 5 × 1200 + 5 × 1000 + 2 × 1800 = 12000 + 6000 + 5000 + 3600 = 26600 a month
    expect(r.total).toBe(319_200);
    expect(r.counted[0].working).toBe("Gold: 12 months × (20 × $600.00 employee only + 5 × $1,200.00 employee and spouse + 5 × $1,000.00 employee and children + 2 × $1,800.00 family) = $319,200.00");
  });

  // Catches: people with no tier counted as employee-only (the cheapest guess), which understates the cost.
  it("is not counted when the census gives some people no coverage tier", () => {
    const r = annualTotal(quote({ medical: one }), "peo", basis({ tiers: { EE: 20, "EE+SP": 5, "EE+CH": 5, FAM: 2, WAIVE: 8, unknown: 1 } }));
    expect(r.uncounted).toEqual([{ area: "medical", why: "1 employee in the census has no coverage tier" }]);
  });

  // Catches: a plan with no rate for a tier somebody is on counted at 0 for that tier.
  it("does not count a plan that has no rate for a tier somebody is on", () => {
    const r = annualTotal(quote({ medical: one.filter((m) => m.tier !== "family") }), "peo", basis());
    expect(r.uncounted[0].why).toBe("Gold has no rate for family");
  });

  // Catches: the dearest plan, or an average of plans, standing for the quote; and the choice made without saying so.
  it("uses the lowest of several plans and says so", () => {
    const silver = one.map((m) => ({ ...m, plan: "Silver", monthly: m.monthly / 2 }));
    const r = annualTotal(quote({ medical: [...one, ...silver] }), "peo", basis());
    expect(r.total).toBe(159_600);
    expect(r.counted[0].working).toMatch(/^Silver: 12 months/);
    expect(r.counted[0].working).toMatch(/the lowest of the 2 plans quoted \(each worked out\)$/);
  });
});

describe("what a total counts", () => {
  // Catches: a quote that leaves a cost area out given a 0 line in the sum, or a total with nothing in it drawn as $0.
  it("is null when nothing could be worked out, and counts only the areas a quote gives", () => {
    expect(annualTotal(quote(), "peo", basis()).total).toBeNull();
    const r = annualTotal(quote({ adminFee: 85, adminFeeBasis: "per_employee_per_month", oneOffFees: [{ name: "Setup", amount: 500 }] }), "peo", basis());
    expect(areas(r)).toEqual(["admin_fee", "one_off_fees"]);
    expect(r.total).toBe(41_300);
  });

  // Catches: floating point sums that show $0.30000000000000004.
  it("is rounded to the cent", () => {
    const r = annualTotal(quote({ oneOffFees: [{ name: "a", amount: 0.1 }, { name: "b", amount: 0.2 }] }), "peo", basis());
    expect(r.total).toBe(0.3);
  });
});

describe("a workers' comp quote's total", () => {
  // Catches: the minimum premium ignored when it is more than the estimate, or the estimate charged twice with the rates.
  it("is the estimated annual premium, never less than the minimum premium, and the one-off fees", () => {
    expect(annualTotal(quote({ annualPremium: 52_000, minimumPremium: 10_000 }), "workers_comp", basis()).total).toBe(52_000);
    const floor = annualTotal(quote({ annualPremium: 8_000, minimumPremium: 10_000, oneOffFees: [{ name: "Audit", amount: 300 }] }), "workers_comp", basis());
    expect(floor.total).toBe(10_300);
    expect(floor.counted[0].working).toBe("The minimum premium, $10,000.00, is more than the estimated premium, $8,000.00");
  });

  // Catches: a quote that gives rates and no premium shown as Not worked out when the rates can be worked out.
  it("falls back to its rates when it gives no premium", () => {
    const r = annualTotal(quote({ workersComp: [{ state: "OR", classCode: "8810", rate: 1 }, { state: "WA", classCode: "8742", rate: 1 }] }), "workers_comp", basis());
    expect(r.total).toBe(20_000);
  });

  // Catches: admin fee and medical of a PEO quote leaking into a carrier's total.
  it("holds no administrative fee or medical", () => {
    const r = annualTotal(quote({ annualPremium: 5_000, adminFee: 99, adminFeeBasis: "percent_of_payroll", medical: [] }), "workers_comp", basis());
    expect(areas(r)).toEqual(["annual_premium"]);
  });
});

describe("the current costs", () => {
  const plan = { name: "BlueCross PPO", carrier: "BlueCross", rateEe: 500, rateEeSp: 1000, rateEeCh: 900, rateFam: 1500 };

  // Catches: a current column drawn with nothing in it when the intake gives no current cost.
  it("is null when the intake holds no workers' comp premium and no medical plan", () => {
    expect(currentCosts(basis(), "peo")).toBeNull();
  });

  // Catches: the current premium and the current plan not added as a quote's are.
  it("adds the workers' comp premium the intake gives and the one plan's cost for the census's tiers", () => {
    const r = currentCosts(basis({ current: { carrier: "BlueCross", medicalPlans: [plan], wcCarrier: "Hartford", wcAnnualPremium: 60_000 } }), "peo");
    // 20 × 500 + 5 × 1000 + 5 × 900 + 2 × 1500 = 10000 + 5000 + 4500 + 3000 = 22500 a month
    expect(r?.counted.map((p) => [p.area, p.amount])).toEqual([["workers_comp", 60_000], ["medical", 270_000]]);
    expect(r?.total).toBe(330_000);
    expect(r?.counted[0].working).toBe("The annual premium the intake gives for Hartford, $60,000.00");
  });

  // Catches: several current plans costed as if everyone were on the first, or on all of them.
  it("does not count medical when there are several plans, because nothing says who is on which", () => {
    const r = currentCosts(basis({ current: { carrier: null, medicalPlans: [plan, { ...plan, name: "Kaiser" }], wcCarrier: null, wcAnnualPremium: 60_000 } }), "peo");
    expect(r?.total).toBe(60_000);
    expect(r?.uncounted).toEqual([{ area: "medical", why: "the intake lists 2 plans and does not say who is on which" }]);
  });

  it("does not count a current plan that lacks a rate for a tier somebody is on", () => {
    const r = currentCosts(basis({ current: { carrier: null, medicalPlans: [{ ...plan, rateFam: null }], wcCarrier: null, wcAnnualPremium: null } }), "peo");
    expect(r?.total).toBeNull();
    expect(r?.uncounted[0].why).toBe("BlueCross PPO has no rate for family");
  });

  // Catches: a carrier search's current column holding medical, which no carrier quotes, or its premium put on a row the search does not have.
  it("on a workers' comp search is the premium alone, on the Annual premium row a carrier's quote is compared on", () => {
    const r = currentCosts(basis({ current: { carrier: "BlueCross", medicalPlans: [plan], wcCarrier: "Hartford", wcAnnualPremium: 60_000 } }), "workers_comp");
    expect(r?.counted.map((p) => [p.area, p.amount])).toEqual([["annual_premium", 60_000]]);
    expect(r?.uncounted).toEqual([]);
    expect(currentCosts(basis({ current: { carrier: null, medicalPlans: [plan], wcCarrier: null, wcAnnualPremium: null } }), "workers_comp")).toBeNull();
  });
});

describe("the same class code or plan in another letter case", () => {
  // Catches: a rate the quote gives named as missing, because the census writes the class code in capitals and the quote doesn't (the database holds the two as one).
  it("matches a class code whatever its case, and shows a rate finer than a cent as it was quoted", () => {
    const r = annualTotal(quote({ workersComp: [{ state: "OR", classCode: "8810a", rate: 0.165 }] }), "peo", basis({ byClass: [{ state: "OR", classCode: "8810A", employees: 30, payroll: 1_000_000 }] }));
    expect(r.total).toBe(1_650);
    expect(r.counted[0].working).toBe("OR 8810A: $1,000,000.00 ÷ 100 × $0.165 = $1,650.00");
  });

  // Catches: one plan written two ways taken as two plans, neither with every tier's rate, so medical drops out of the total.
  it("takes a plan written in two cases as one", () => {
    const r = annualTotal(quote({ medical: [{ plan: "Gold PPO", tier: "employee_only", monthly: 600 }, { plan: "gold ppo", tier: "family", monthly: 1800 }] }), "peo",
      basis({ tiers: { EE: 10, "EE+SP": 0, "EE+CH": 0, FAM: 1, WAIVE: 0, unknown: 0 } }));
    expect(r.total).toBe((10 * 600 + 1800) * 12);
    expect(r.counted[0].working).toBe("Gold PPO: 12 months × (10 × $600.00 employee only + 1 × $1,800.00 family) = $93,600.00");
  });
});
