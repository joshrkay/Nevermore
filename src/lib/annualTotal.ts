import type { QuoteLine } from "@/data/lines";
import type { ComparedQuote } from "@/lib/quoteComparisonApi";

// The annual total of a quote and the current costs (N-3.1's second and third criteria, D-778 built; docs/BROKER_CRM_BUILD.md "The annual total"). Every figure is
// worked out from what the intake's current certification says (its census and its payroll, summed by the database in `basis`) and what the quote says, and each comes
// with its arithmetic in words, so a broker can check it and a client can follow it. Nothing here guesses: an area that cannot be worked out is named with its reason
// and left out of the total, never counted as 0 (D-721), and the total says what it counts.

/** The tiers of a census row, as the intake holds them, and the quote's name for each (a quote's medical rate is for one tier of one plan). */
const TIERS = [
  { census: "EE", quote: "employee_only", words: "employee only" },
  { census: "EE+SP", quote: "employee_spouse", words: "employee and spouse" },
  { census: "EE+CH", quote: "employee_children", words: "employee and children" },
  { census: "FAM", quote: "family", words: "family" },
] as const;

/** The certified intake, summed by the database (public.quote_comparison_basis): no name, no date of birth, nobody's pay on its own. */
export interface ComparisonBasis {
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

/** One cost area counted in a total: what it comes to and the arithmetic behind it. */
export interface CountedPart { label: string; amount: number; working: string }
/** One cost area not counted in a total, and why. */
export interface UncountedPart { label: string; why: string }

export interface AnnualTotal {
  /** null when nothing could be counted: it reads "Not worked out", never 0. */
  total: number | null;
  counted: CountedPart[];
  uncounted: UncountedPart[];
}

const cents = (n: number) => Math.round(n * 100) / 100;
const usd = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
const sumOf = (parts: CountedPart[]) => (parts.length === 0 ? null : cents(parts.reduce((s, p) => s + p.amount, 0)));

const count = (counted: CountedPart[], uncounted: UncountedPart[]): AnnualTotal => ({ total: sumOf(counted), counted, uncounted });

/** What the census's payroll is worth to a figure: its payroll, or why there is none to use. */
function payrollOrWhy(basis: ComparisonBasis): { payroll: number } | { why: string } {
  if (basis.withoutSalary > 0) return { why: `${plural(basis.withoutSalary, "employee")} in the census ${basis.withoutSalary === 1 ? "has" : "have"} no salary, so the payroll is not complete` };
  if (!(basis.payroll > 0)) return { why: "the census gives no payroll" };
  return { payroll: basis.payroll };
}

function adminFee(quote: ComparedQuote, basis: ComparisonBasis): CountedPart | UncountedPart | null {
  if (quote.adminFee == null) return null;
  const label = "Administrative fee";
  if (quote.adminFeeBasis === "percent_of_payroll") {
    const p = payrollOrWhy(basis);
    if ("why" in p) return { label, why: p.why };
    return { label, amount: cents((quote.adminFee / 100) * p.payroll), working: `${quote.adminFee}% of ${usd(p.payroll)} payroll = ${usd(cents((quote.adminFee / 100) * p.payroll))}` };
  }
  if (basis.employees === 0) return { label, why: "the census has no W-2 employees to charge it on" };
  const amount = cents(quote.adminFee * basis.employees * 12);
  return { label, amount, working: `${usd(quote.adminFee)} × ${plural(basis.employees, "employee")} × 12 months = ${usd(amount)}` };
}

function oneOffFees(quote: ComparedQuote): CountedPart | null {
  if (!quote.oneOffFees) return null;
  if (quote.oneOffFees.length === 0) return null;
  const amount = cents(quote.oneOffFees.reduce((s, f) => s + f.amount, 0));
  return { label: "One-off fees", amount, working: `${quote.oneOffFees.map((f) => `${f.name} ${usd(f.amount)}`).join(" + ")} = ${usd(amount)}` };
}

/** Workers' comp from the quote's rates (each is dollars per $100 of payroll for a state and class code) and the census's payroll for each. All of it or none: a class with no rate is named. */
function workersCompFromRates(quote: ComparedQuote, basis: ComparisonBasis): CountedPart | UncountedPart | null {
  if (!quote.workersComp) return null;
  const label = "Workers' comp";
  const p = payrollOrWhy(basis);
  if ("why" in p) return { label, why: p.why };
  const blank = basis.byClass.filter((c) => (c.state === "" || c.classCode === "") && c.payroll > 0);
  if (blank.length > 0) return { label, why: `${plural(blank.reduce((s, c) => s + c.employees, 0), "employee")} in the census ${blank.reduce((s, c) => s + c.employees, 0) === 1 ? "has" : "have"} no state or class code` };
  const lines: string[] = [];
  const missing: string[] = [];
  let amount = 0;
  for (const c of basis.byClass.filter((x) => x.payroll > 0)) {
    const rate = quote.workersComp.find((r) => r.state === c.state && r.classCode === c.classCode);
    if (!rate) { missing.push(`${c.state} ${c.classCode}`); continue; }
    const part = cents((c.payroll / 100) * rate.rate);
    amount += part;
    lines.push(`${c.state} ${c.classCode}: ${usd(c.payroll)} ÷ 100 × ${usd(rate.rate)} = ${usd(part)}`);
  }
  if (missing.length > 0) return { label, why: `the quote has no rate for ${missing.join(", ")}` };
  amount = cents(amount);
  return { label, amount, working: lines.length === 1 ? lines[0] : `${lines.join("; ")}; together ${usd(amount)}` };
}

/** What one plan costs in a year for the census's tiers, or why it can't be worked out. `rates` are dollars a month for each of the four tiers (null when not given). */
function planYear(name: string, rates: Record<(typeof TIERS)[number]["census"], number | null>, basis: ComparisonBasis): { amount: number; working: string } | { why: string } {
  if (basis.tiers.unknown > 0) return { why: `${plural(basis.tiers.unknown, "employee")} in the census ${basis.tiers.unknown === 1 ? "has" : "have"} no coverage tier` };
  const used = TIERS.filter((t) => basis.tiers[t.census] > 0);
  if (used.length === 0) return { why: "nobody in the census is enrolled" };
  const gone = used.filter((t) => rates[t.census] == null);
  if (gone.length > 0) return { why: `${name} has no rate for ${gone.map((t) => t.words).join(" or ")}` };
  const monthly = cents(used.reduce((s, t) => s + basis.tiers[t.census] * (rates[t.census] as number), 0));
  const amount = cents(monthly * 12);
  const terms = used.map((t) => `${basis.tiers[t.census]} × ${usd(rates[t.census] as number)} ${t.words}`).join(" + ");
  return { amount, working: `${name}: 12 months × (${terms}) = ${usd(amount)}` };
}

function medicalFromQuote(quote: ComparedQuote, basis: ComparisonBasis): CountedPart | UncountedPart | null {
  if (!quote.medical) return null;
  const label = "Medical";
  const plans = [...new Set(quote.medical.map((m) => m.plan))];
  const worked = plans.map((plan) => {
    const rate = (tier: string) => quote.medical!.find((m) => m.plan === plan && m.tier === tier)?.monthly ?? null;
    return { plan, result: planYear(plan, { EE: rate("employee_only"), "EE+SP": rate("employee_spouse"), "EE+CH": rate("employee_children"), FAM: rate("family") }, basis) };
  });
  const ok = worked.flatMap((w) => ("amount" in w.result ? [{ plan: w.plan, ...w.result }] : []));
  if (ok.length === 0) return { label, why: (worked[0].result as { why: string }).why };
  const cheapest = ok.reduce((a, b) => (b.amount < a.amount ? b : a));
  const several = plans.length > 1;
  return {
    label, amount: cheapest.amount,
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
      counted.push({ label: "Annual premium", amount, working: floor ? `The minimum premium, ${usd(amount)}, is more than the estimated premium, ${usd(quote.annualPremium)}` : `The quote's estimated annual premium, ${usd(amount)}` });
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
    uncounted.push({ label: "Unemployment tax", why: "the PEO charges it at its own rate, on the state's taxable wage base, which the intake does not hold" });
  }
  take(medicalFromQuote(quote, basis));
  return count(counted, uncounted);
}

/**
 * What the employer pays now, from the certified intake: the workers' comp annual premium it gives, and the medical plan's rates for the census's tiers. With more than
 * one plan there is no way to say who is on which, so medical is not counted and says so. null when the intake holds neither figure: there is no current column.
 */
export function currentCosts(basis: ComparisonBasis): AnnualTotal | null {
  const counted: CountedPart[] = [];
  const uncounted: UncountedPart[] = [];
  const { medicalPlans, wcAnnualPremium } = basis.current;
  if (wcAnnualPremium == null && medicalPlans.length === 0) return null;
  if (wcAnnualPremium != null) counted.push({ label: "Workers' comp", amount: cents(wcAnnualPremium), working: `The annual premium the intake gives${basis.current.wcCarrier ? ` for ${basis.current.wcCarrier}` : ""}, ${usd(wcAnnualPremium)}` });
  if (medicalPlans.length === 1) {
    const p = medicalPlans[0];
    const r = planYear(p.name, { EE: p.rateEe, "EE+SP": p.rateEeSp, "EE+CH": p.rateEeCh, FAM: p.rateFam }, basis);
    if ("amount" in r) counted.push({ label: "Medical", amount: r.amount, working: r.working }); else uncounted.push({ label: "Medical", why: r.why });
  } else if (medicalPlans.length > 1) {
    uncounted.push({ label: "Medical", why: `the intake lists ${medicalPlans.length} plans and does not say who is on which` });
  }
  return count(counted, uncounted);
}
