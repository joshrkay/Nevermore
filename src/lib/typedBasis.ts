import type { ComparedQuote } from "@/lib/quoteComparisonApi";
import type { ComparisonBasis } from "@/lib/annualTotal";

// What an annual total is worked out from when there is no certified intake to sum (D-2586): the company's numbers as the broker types them beside the comparison. Nothing
// typed is stored. A box left empty is not known, never 0, so what needs it is named as not counted (annualTotal).

export type TypedTier = "EE" | "EE+SP" | "EE+CH" | "FAM";
export interface TypedFacts {
  employees: string;
  /** The yearly payroll, asked as one figure only when no quote prices a class code. */
  payroll: string;
  /** The yearly payroll by classKey. */
  byClass: Record<string, string>;
  tiers: Record<TypedTier, string>;
}
export const NO_FACTS: TypedFacts = { employees: "", payroll: "", byClass: {}, tiers: { EE: "", "EE+SP": "", "EE+CH": "", FAM: "" } };

export interface PricedClass { key: string; state: string; classCode: string }

/** Every state and class code a quote prices, each once: what the payroll is asked by, so a quote's rates can be worked out. */
export function pricedClasses(quotes: readonly (ComparedQuote | null)[]): PricedClass[] {
  const found = new Map<string, PricedClass>();
  for (const w of quotes.flatMap((q) => q?.workersComp ?? [])) {
    const key = `${w.state} ${w.classCode}`.toUpperCase();
    if (!found.has(key)) found.set(key, { key, state: w.state, classCode: w.classCode });
  }
  return [...found.values()].sort((a, b) => a.key.localeCompare(b.key));
}

/** A typed number: commas and a dollar sign are read past; null for a blank or anything that is no number of 0 or more. */
const typed = (v: string | undefined): number | null => {
  const clean = (v ?? "").replace(/[$,\s]/g, "");
  return /^\d+(\.\d+)?$/.test(clean) ? Number(clean) : null;
};
/** Whether something was typed that is not understood, so the box can say so. */
export const notANumber = (v: string | undefined, whole = false): boolean => {
  if ((v ?? "").trim() === "") return false;
  const n = typed(v);
  return n === null || (whole && !Number.isInteger(n));
};

/** The basis the typed facts make, or null while nothing usable is typed. */
export function typedBasis(facts: TypedFacts, classes: readonly PricedClass[]): ComparisonBasis | null {
  const whole = (v: string) => { const n = typed(v); return n !== null && Number.isInteger(n) ? n : null; };
  const employees = whole(facts.employees);
  const byClass = classes.flatMap((c) => { const pay = typed(facts.byClass[c.key]); return pay === null ? [] : [{ state: c.state, classCode: c.classCode, employees: 0, payroll: pay }]; });
  // Short by a code still empty, a sum of the codes would be a payroll nobody gave.
  const payroll = classes.length === 0 ? typed(facts.payroll) : byClass.length === classes.length ? byClass.reduce((s, c) => s + c.payroll, 0) : null;
  const tier = (t: TypedTier) => whole(facts.tiers[t]);
  const anyTier = (Object.keys(facts.tiers) as TypedTier[]).some((t) => tier(t) !== null);
  if (employees === null && payroll === null && byClass.length === 0 && !anyTier) return null;
  return {
    typed: true, certifiedAt: "", employees: employees ?? 0, contractors: 0, payroll: payroll ?? 0, withoutSalary: 0, byClass,
    tiers: { EE: tier("EE") ?? 0, "EE+SP": tier("EE+SP") ?? 0, "EE+CH": tier("EE+CH") ?? 0, FAM: tier("FAM") ?? 0, WAIVE: 0, unknown: 0 },
    current: { carrier: null, medicalPlans: [], wcCarrier: null, wcAnnualPremium: null },
  };
}
