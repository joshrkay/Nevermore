// The two-minute pre-check (L-2.4, docs/adr/0035, D-2536 to D-2541): a few answers about a business, run through the same eligibility checks as an intake
// (peoFit), before there is an account or an intake. Nothing here is kept or sent, and nothing is worked out about price.
import { EXPERIENCE_MOD_MAX, US_STATE_CODES } from "@/data/chamberValidation";
import { EMPTY_CHAMBER_DATA, type ChamberData } from "@/data/chamberTypes";
import { contractedFirst, contractWith, type FirmMarketContract } from "@/data/firmContracts";
import type { PeoRecord } from "@/data/peoCatalog";
import { wholeNumberRule } from "@/components/workspace/form/fieldRules";

/** The answers as typed. Each may be left empty: a check that needs it then says it can't tell yet. */
export interface PreCheckAnswers {
  employees: string;
  states: string[];
  /** The picked industry's NAICS code and title; both empty until one is picked. */
  naicsCode: string;
  industry: string;
  classCodes: string;
  mod: string;
}
export const EMPTY_PRE_CHECK: PreCheckAnswers = { employees: "", states: [], naicsCode: "", industry: "", classCodes: "", mod: "" };

export interface PreCheck {
  data: ChamberData;
  classCodes: string[];
  problems: Partial<Record<"employees" | "classCodes" | "mod", string>>;
  /** Whether there is any usable answer to check. */
  answered: boolean;
}

/** The answers as the checks read them. One that isn't understood is left out and said beside its field, never guessed at. */
export function readPreCheck(a: PreCheckAnswers): PreCheck {
  const problems: PreCheck["problems"] = {};
  const typed = a.employees.trim();
  const rule = wholeNumberRule().safeParse(typed);
  let employees: number | null = null;
  if (!rule.success) problems.employees = rule.error.issues[0].message;
  else if (typed !== "" && Number(typed) === 0) problems.employees = "Enter at least 1 employee, or leave it empty.";
  else if (typed !== "") employees = Number(typed);

  const codes = [...new Set(a.classCodes.split(/[\s,;]+/).filter(Boolean))];
  const understood = codes.every((c) => /^\d{4}$/.test(c));
  // One wrong code would make "none is excluded" untrue of what was meant, so none is used until all are right.
  if (!understood) problems.classCodes = "Enter four-digit class codes with a comma between them, like 8810, 5403.";
  const classCodes = understood ? codes : [];

  const modText = a.mod.trim();
  const mod = /^(\d+(\.\d{1,2})?|\.\d{1,2})$/.test(modText) ? Number(modText) : null;
  const goodMod = mod !== null && mod > 0 && mod <= EXPERIENCE_MOD_MAX;
  if (modText !== "" && !goodMod) problems.mod = `Enter the mod as a number up to ${EXPERIENCE_MOD_MAX}, like 0.95.`;

  const data: ChamberData = {
    ...EMPTY_CHAMBER_DATA,
    employee_count: employees,
    states: a.states,
    naics_code: a.naicsCode,
    industry: a.industry,
    wc_experience_mod: goodMod ? mod : null,
  };
  return { data, classCodes, problems, answered: employees !== null || a.states.length > 0 || a.naicsCode !== "" || classCodes.length > 0 || goodMod };
}

/** The listed PEOs in the two groups the page shows: the firm's contracted ones, then every other. Alphabetical in each; how a check comes out moves nothing. */
export function preCheckGroups(peos: readonly PeoRecord[], contracts: readonly FirmMarketContract[]): { contracted: PeoRecord[]; others: PeoRecord[] } {
  const sorted = contractedFirst(peos.filter((p) => p.listed), (p) => p, contracts);
  const mine = (p: PeoRecord) => contractWith(contracts, p)?.contracted === true;
  return { contracted: sorted.filter(mine), others: sorted.filter((p) => !mine(p)) };
}

/** What Start a quote takes into New quote. Class codes and the mod have no place on an account, so the intake asks for them. */
export interface PreCheckCarry { employees: string; states: string[]; naicsCode: string; industry: string }

export function carryOf(a: PreCheckAnswers): PreCheckCarry {
  const { data } = readPreCheck(a);
  return { employees: data.employee_count === null || data.employee_count === undefined ? "" : String(data.employee_count), states: a.states, naicsCode: a.naicsCode, industry: a.industry };
}

/** The carried answers out of a page's navigation state, which can hold anything: null unless they are exactly that and hold an answer. */
export function carriedIn(state: unknown): PreCheckCarry | null {
  const c = (state as { preCheck?: Partial<PreCheckCarry> } | null)?.preCheck;
  if (!c || typeof c.employees !== "string" || typeof c.naicsCode !== "string" || typeof c.industry !== "string" || !Array.isArray(c.states)) return null;
  const states = c.states.filter((s) => US_STATE_CODES.includes(s));
  if (c.employees === "" && states.length === 0 && c.naicsCode === "") return null;
  return { employees: c.employees, states, naicsCode: c.naicsCode, industry: c.industry };
}

/** The carried answers in a line: "45 employees · CA, NV · 722511 Full-Service Restaurants". */
export const carryLine = (c: PreCheckCarry): string =>
  [c.employees && `${c.employees} ${c.employees === "1" ? "employee" : "employees"}`, c.states.join(", "), c.naicsCode && `${c.naicsCode} ${c.industry}`].filter(Boolean).join(" · ");
