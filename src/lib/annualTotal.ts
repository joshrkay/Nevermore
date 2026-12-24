import type { QuoteArea, QuoteLine } from "@/data/lines";
import { CENSUS_TIER, QUOTE_TIERS, QUOTE_TIER_WORDS, type QuoteTier } from "@/data/quoteRequests";
import type { ComparedQuote } from "@/lib/quoteComparisonApi";

// The annual total of a quote and the current costs (N-3.1's second and third criteria, D-778 built; docs/BROKER_CRM_BUILD.md "The annual total"). Every figure is
// worked out from what the intake's current certification says (its census and its payroll, summed by the database in `basis`) and what the quote says, and each comes
// with its arithmetic in words, so a broker can check it and a client can follow it. Nothing here guesses: an area that cannot be worked out is named with its reason
// and left out of the total, never counted as 0 (D-721), and the total says what it counts.

/** The certified intake, summed by the database (public.quote_comparison_basis): no name, no date of birth, nobody's pay on its own. */
export interface ComparisonBasis {
  /** The broker typed these beside the comparison, for want of a certified intake (src/lib/typedBasis.ts): what is missing is said of the boxes, not of a census. */
  typed?: true;
  /** When the certification was signed. */
  certifiedAt: string;
  /** The W-2 employees: what a fee per employee is charged on. A 1099 contractor is not one. */
  employees: number;
  contractors: number;
  /** What the W-2 employees are paid in a year, whole dollars. */
  payroll: number;
  /** The W-2 employees whose pay the census does not give: the payroll is short by theirs, so nothing worked out from it is shown. */
  withoutSalary: number;
  /** The payroll by state and class code. A state or code the census leaves blank is "". */
  byClass: { state: string; classCode: string; employees: number; payroll: number }[];
  /** The W-2 employees by coverage tier. `unknown` is those the census gives none for. */
  tiers: { EE: number; "EE+SP": number; "EE+CH": number; FAM: number; WAIVE: number; unknown: number };
  current: {
    carrier: string | null;
    medicalPlans: CurrentPlan[];
    wcCarrier: string | null;
    wcAnnualPremium: number | null;
  };
}

/** A medical plan the employer has now, with its rates in dollars a month (null when the intake does not give one). */
export interface CurrentPlan {
  name: string;
  carrier: string | null;
  rateEe: number | null;
  rateEeSp: number | null;
  rateEeCh: number | null;
  rateFam: number | null;
}

/** One cost area counted in a total: what it comes to and the arithmetic behind it. Named by its area, never by words: a screen finds it by area and labels it with AREA_LABELS. */
export interface CountedPart { area: QuoteArea; amount: number; working: string }
/** One cost area not counted in a total, and why. */
export interface UncountedPart { area: QuoteArea; why: string }

export interface AnnualTotal {
  /** null when nothing could be counted: it reads "Not worked out", never 0. */
  total: number | null;
  counted: CountedPart[];
  uncounted: UncountedPart[];
}

const cents = (n: number) => Math.round(n * 100) / 100;
/** Dollars to the cent, as every figure of a comparison is written: in a cell and in the arithmetic alike. */
export const dollars = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
/**
 * A rate per $100 of payroll: to the cent, and further when the rate goes further ("$0.165"). Rates are often quoted to a thousandth, and one rounded on screen would neither
 * match the quote nor give the amount worked out from it.
 */
export const rateDollars = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 6 })}`;
/** Two class codes or plan names are the same whatever their letter case, as the database holds each once (quote_workers_comp_valid, quote_medical_valid). */
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
const sumOf = (parts: CountedPart[]) => (parts.length === 0 ? null : cents(parts.reduce((s, p) => s + p.amount, 0)));

const count = (counted: CountedPart[], uncounted: UncountedPart[]): AnnualTotal => ({ total: sumOf(counted), counted, uncounted });

/** What the census's payroll is worth to a figure: its payroll, or why there is none to use. */
function payrollOrWhy(basis: ComparisonBasis): { payroll: number } | { why: string } {
  if (basis.withoutSalary > 0) return { why: `${plural(basis.withoutSalary, "employee")} in the census ${basis.withoutSalary === 1 ? "has" : "have"} no salary, so the payroll is not complete` };
  if (!(basis.payroll > 0)) return { why: basis.typed ? "the payroll isn't filled in" : "the census gives no payroll" };
  return { payroll: basis.payroll };
}

function adminFee(quote: ComparedQuote, basis: ComparisonBasis): CountedPart | UncountedPart | null {
  if (quote.adminFee == null) return null;
  const area = "admin_fee" as const;
  if (quote.adminFeeBasis === "percent_of_payroll") {
    const p = payrollOrWhy(basis);
    if ("why" in p) return { area, why: p.why };
    return { area, amount: cents((quote.adminFee / 100) * p.payroll), working: `${quote.adminFee}% of ${dollars(p.payroll)} payroll = ${dollars(cents((quote.adminFee / 100) * p.payroll))}` };
  }
  if (basis.employees === 0) return { area, why: basis.typed ? "the number of employees isn't filled in" : "the census has no W-2 employees to charge it on" };
  const amount = cents(quote.adminFee * basis.employees * 12);
  return { area, amount, working: `${dollars(quote.adminFee)} × ${plural(basis.employees, "employee")} × 12 months = ${dollars(amount)}` };
}

function oneOffFees(quote: ComparedQuote): CountedPart | null {
  if (!quote.oneOffFees) return null;
  if (quote.oneOffFees.length === 0) return null;
  const amount = cents(quote.oneOffFees.reduce((s, f) => s + f.amount, 0));
  return { area: "one_off_fees", amount, working: `${quote.oneOffFees.map((f) => `${f.name} ${dollars(f.amount)}`).join(" + ")} = ${dollars(amount)}` };
}

/** Workers' comp from the quote's rates (each is dollars per $100 of payroll for a state and class code) and the census's payroll for each. All of it or none: a class with no rate is named. */
function workersCompFromRates(quote: ComparedQuote, basis: ComparisonBasis): CountedPart | UncountedPart | null {
  if (!quote.workersComp) return null;
  const area = "workers_comp" as const;
  if (basis.typed) {
    // A typed payroll is by the codes the quotes price: one this quote prices and nobody filled in would leave its cost out unsaid.
    const empty = quote.workersComp.filter((r) => !basis.byClass.some((c) => same(c.state, r.state) && same(c.classCode, r.classCode)));
    if (empty.length > 0) return { area, why: `the payroll for ${empty.map((r) => `${r.state} ${r.classCode}`).join(", ")} isn't filled in` };
  }
  const p = payrollOrWhy(basis);
  if ("why" in p) return { area, why: p.why };
  const blank = basis.byClass.filter((c) => (c.state === "" || c.classCode === "") && c.payroll > 0);
  if (blank.length > 0) return { area, why: `${plural(blank.reduce((s, c) => s + c.employees, 0), "employee")} in the census ${blank.reduce((s, c) => s + c.employees, 0) === 1 ? "has" : "have"} no state or class code` };
  const lines: string[] = [];
  const missing: string[] = [];
  let amount = 0;
  for (const c of basis.byClass.filter((x) => x.payroll > 0)) {
    const rate = quote.workersComp.find((r) => same(r.state, c.state) && same(r.classCode, c.classCode));
    if (!rate) { missing.push(`${c.state} ${c.classCode}`); continue; }
    const part = cents((c.payroll / 100) * rate.rate);
    amount += part;
    lines.push(`${c.state} ${c.classCode}: ${dollars(c.payroll)} ÷ 100 × ${rateDollars(rate.rate)} = ${dollars(part)}`);
  }
  if (missing.length > 0) return { area, why: `the quote has no rate for ${missing.join(", ")}` };
  amount = cents(amount);
  return { area, amount, working: lines.length === 1 ? lines[0] : `${lines.join("; ")}; together ${dollars(amount)}` };
}

/** What one plan costs in a year for the census's tiers, or why it can't be worked out. `rates` are dollars a month for each tier (null when not given). */
function planYear(name: string, rates: Record<QuoteTier, number | null>, basis: ComparisonBasis): { amount: number; working: string } | { why: string } {
  if (basis.tiers.unknown > 0) return { why: `${plural(basis.tiers.unknown, "employee")} in the census ${basis.tiers.unknown === 1 ? "has" : "have"} no coverage tier` };
  const on = (t: QuoteTier) => basis.tiers[CENSUS_TIER[t]];
  const used = QUOTE_TIERS.filter((t) => on(t) > 0);
  if (used.length === 0) return { why: basis.typed ? "how many are on each tier isn't filled in" : "nobody in the census is enrolled" };
  const gone = used.filter((t) => rates[t] == null);
  if (gone.length > 0) return { why: `${name} has no rate for ${gone.map((t) => QUOTE_TIER_WORDS[t]).join(" or ")}` };
  const monthly = cents(used.reduce((s, t) => s + on(t) * (rates[t] as number), 0));
  const amount = cents(monthly * 12);
  const terms = used.map((t) => `${on(t)} × ${dollars(rates[t] as number)} ${QUOTE_TIER_WORDS[t]}`).join(" + ");
  return { amount, working: `${name}: 12 months × (${terms}) = ${dollars(amount)}` };
}

function medicalFromQuote(quote: ComparedQuote, basis: ComparisonBasis): CountedPart | UncountedPart | null {
  if (!quote.medical) return null;
  const area = "medical" as const;
  // "Gold PPO" on one line and "gold ppo" on the next are one plan, named as it was written first: taken as two, neither would have every tier's rate.
  const plans = quote.medical.map((m) => m.plan).filter((plan, i, all) => all.findIndex((other) => same(other, plan)) === i);
  const worked = plans.map((plan) => {
    const rate = (tier: QuoteTier) => quote.medical!.find((m) => same(m.plan, plan) && m.tier === tier)?.monthly ?? null;
    return { plan, result: planYear(plan, { employee_only: rate("employee_only"), employee_spouse: rate("employee_spouse"), employee_children: rate("employee_children"), family: rate("family") }, basis) };
  });
  const ok = worked.flatMap((w) => ("amount" in w.result ? [{ plan: w.plan, ...w.result }] : []));
  if (ok.length === 0) return { area, why: (worked[0].result as { why: string }).why };
  const cheapest = ok.reduce((a, b) => (b.amount < a.amount ? b : a));
  const several = plans.length > 1;
  return {
    area, amount: cheapest.amount,
    working: several ? `${cheapest.working}, the lowest of the ${plans.length} plans quoted (${ok.length === plans.length ? "each worked out" : `${ok.length} of ${plans.length} could be worked out`})` : cheapest.working,
  };
}

/**
 * A quote's annual total on its line: PEO quotes add the administrative fee, the one-off fees, workers' comp worked out from the rates, and medical; the unemployment
 * tax at the PEO's own rate is named as not counted, because it needs the state's taxable wage base, which the intake does not hold. A workers' comp quote's total is its
 * annual premium (never less than the minimum premium), or its rates worked out when it gives no premium, and its one-off fees. A cost area the quote leaves out is not
 * in the list at all (Not quoted); an area it gives that cannot be worked out is in `uncounted` with the reason.
 */
export function annualTotal(quote: ComparedQuote, line: QuoteLine, basis: ComparisonBasis): AnnualTotal {
  const counted: CountedPart[] = [];
  const uncounted: UncountedPart[] = [];
  const take = (part: CountedPart | UncountedPart | null) => {
    if (part === null) return;
    if ("amount" in part) counted.push(part); else uncounted.push(part);
  };
  if (line === "workers_comp") {
    if (quote.annualPremium != null) {
      const floor = quote.minimumPremium != null && quote.minimumPremium > quote.annualPremium;
      const amount = floor ? (quote.minimumPremium as number) : quote.annualPremium;
      counted.push({ area: "annual_premium", amount, working: floor ? `The minimum premium, ${dollars(amount)}, is more than the estimated premium, ${dollars(quote.annualPremium)}` : `The quote's estimated annual premium, ${dollars(amount)}` });
    } else {
      take(workersCompFromRates(quote, basis));
    }
    take(oneOffFees(quote));
    return count(counted, uncounted);
  }
  take(adminFee(quote, basis));
  take(oneOffFees(quote));
  take(workersCompFromRates(quote, basis));
  if (quote.unemployment?.some((u) => u.charge === "peo_rate")) {
    uncounted.push({ area: "unemployment", why: "the PEO charges it at its own rate, on the state's taxable wage base, which the intake does not hold" });
  }
  take(medicalFromQuote(quote, basis));
  return count(counted, uncounted);
}

/**
 * What the employer pays now, from the certified intake, on the rows of the line being compared. A PEO search: the workers' comp annual premium the intake gives, and
 * the medical plan's rates for the census's tiers (with more than one plan nothing says who is on which, so medical is not counted and says so). A workers' comp search:
 * the premium alone, on the Annual premium row a carrier's quote is compared on; no carrier quotes medical. null when the intake holds nothing for the line: there is no
 * current column.
 */
export function currentCosts(basis: ComparisonBasis, line: QuoteLine): AnnualTotal | null {
  const counted: CountedPart[] = [];
  const uncounted: UncountedPart[] = [];
  const { wcAnnualPremium } = basis.current;
  const medicalPlans = line === "peo" ? basis.current.medicalPlans : [];
  if (wcAnnualPremium == null && medicalPlans.length === 0) return null;
  if (wcAnnualPremium != null) {
    counted.push({
      area: line === "workers_comp" ? "annual_premium" : "workers_comp", amount: cents(wcAnnualPremium),
      working: `The annual premium the intake gives${basis.current.wcCarrier ? ` for ${basis.current.wcCarrier}` : ""}, ${dollars(wcAnnualPremium)}`,
    });
  }
  if (medicalPlans.length === 1) {
    const p = medicalPlans[0];
    const r = planYear(p.name, { employee_only: p.rateEe, employee_spouse: p.rateEeSp, employee_children: p.rateEeCh, family: p.rateFam }, basis);
    if ("amount" in r) counted.push({ area: "medical", amount: r.amount, working: r.working }); else uncounted.push({ area: "medical", why: r.why });
  } else if (medicalPlans.length > 1) {
    uncounted.push({ area: "medical", why: `the intake lists ${medicalPlans.length} plans and does not say who is on which` });
  }
  return count(counted, uncounted);
}
