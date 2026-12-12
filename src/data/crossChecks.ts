// Cross-checks (ADR 0033): answers of one intake that disagree with each other, found before a PEO's underwriter finds them. Each one is a fact two
// answers can't both be right about, said in a sentence with both values, and the answer to look at first. None blocks certification: either answer
// may be the right one, and only the employer knows which. Only answers that are given are compared: a side not given yet is never a disagreement.
import type { ChamberData } from "./chamberTypes";
import { isW2 } from "./census";
import type { FieldKey } from "./provenance";

export interface CrossCheck {
  /** Stable, for lists and the packet: `cross.<name>`. */
  key: string;
  /** What is compared, as Review lists it. */
  label: string;
  /** Both answers, in a sentence the employer can act on. */
  detail: string;
  /** The answer to look at first. */
  about: FieldKey;
}

const list = (items: readonly string[]) => items.join(", ");
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** A census is a snapshot and people come and go: a count is off only when it differs by 2 or more and by at least 10% of the stated count. */
const countsDisagree = (stated: number, counted: number) => {
  const gap = Math.abs(stated - counted);
  return gap >= 2 && gap >= stated * 0.1;
};

/** Every disagreement between the intake's answers, always in this order. */
export function crossChecks(data: ChamberData): CrossCheck[] {
  const found: CrossCheck[] = [];
  const add = (key: string, label: string, about: FieldKey, detail: string) => found.push({ key: `cross.${key}`, label, about, detail });

  // The employee count against the census's active W-2 employees: a contractor is no employee, and someone on COBRA no longer works there.
  const employees = data.census.filter((e) => isW2(e) && !e.cobra).length;
  if (data.employee_count !== null && data.census.length > 0 && countsDisagree(data.employee_count, employees)) {
    add("headcount", "Employee count and census", "employee_count",
      `You said ${plural(data.employee_count, "employee", "employees")}; the census lists ${plural(employees, "W-2 employee", "W-2 employees")}.`);
  }

  // Exempt and non-exempt employees are all the employees, so they add up to the count exactly.
  if (data.employee_count !== null && data.exempt_count !== null && data.nonexempt_count !== null && data.exempt_count + data.nonexempt_count !== data.employee_count) {
    add("exempt", "Exempt and non-exempt counts", "exempt_count",
      `Exempt (${data.exempt_count}) and non-exempt (${data.nonexempt_count}) employees add up to ${data.exempt_count + data.nonexempt_count}, but you said ${plural(data.employee_count, "employee", "employees")}.`);
  }

  // Where people work against where the employer says it operates: a PEO quotes and registers only the states it is told of.
  if (data.states.length > 0) {
    const outside = [...new Set(data.census.map((e) => e.work_state).filter((s) => s && !data.states.includes(s)))];
    if (outside.length > 0) {
      add("census_states", "States of operation and census", "states",
        `The census has people working in ${list(outside)}, which ${outside.length === 1 ? "isn't" : "aren't"} among your states of operation (${list(data.states)}).`);
    }
    if (data.hq_state && !data.states.includes(data.hq_state)) {
      add("hq_state", "Headquarters state", "hq_state", `Your headquarters is in ${data.hq_state}, which isn't among your states of operation (${list(data.states)}).`);
    }
  }

  // The current mod against the newest policy year that gives one: they are the same mod read from two places.
  const newest = [...(data.loss_history ?? [])].filter((y) => typeof y.experience_mod === "number" && typeof y.policy_year === "number")
    .sort((a, b) => b.policy_year! - a.policy_year!)[0];
  if (typeof data.wc_experience_mod === "number" && newest && Math.abs(newest.experience_mod! - data.wc_experience_mod) > 0.005) {
    add("experience_mod", "Experience mod and loss history", "wc_experience_mod",
      `Your experience mod is ${data.wc_experience_mod.toFixed(2)}, but your ${newest.policy_year} loss history shows ${newest.experience_mod!.toFixed(2)}.`);
  }

  // First-time medical coverage beside a plan or a carrier the employer has now.
  if (data.virgin_medical === true) {
    const plan = (data.medical_plans ?? []).find((p) => p.name?.trim() || p.carrier?.trim());
    if (plan) {
      add("first_medical", "First-time medical coverage", "virgin_medical",
        `You said this would be your first medical plan, but you listed a current plan (${(plan.name ?? plan.carrier)!.trim()}).`);
    } else if (data.current_carrier?.trim()) {
      add("first_medical", "First-time medical coverage", "virgin_medical",
        `You said this would be your first medical plan, but you named a current carrier (${data.current_carrier.trim()}).`);
    }
  }

  // One FEIN per legal entity, once entities are listed.
  const entities = data.entities ?? [];
  if (data.fein_count !== null && entities.length > 0 && data.fein_count !== entities.length) {
    add("entities", "FEINs and legal entities", "fein_count", `You said ${plural(data.fein_count, "FEIN", "FEINs")}, but listed ${plural(entities.length, "legal entity", "legal entities")}.`);
  }
  return found;
}
