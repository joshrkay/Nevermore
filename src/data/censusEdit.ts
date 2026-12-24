// Fixing one person on the census by hand (K-2.4), so a typo in the file doesn't mean uploading it again. A row is typed as text and read by the same rules a
// file's row is (normalizeCensusRow): a cell those rules would drop is named and nothing is saved. Dependents aren't edited here; the file lists them.
import { CENSUS_FACT_LABELS, COVERAGE_TIER_LABELS, COVERAGE_TIERS, type CensusEmployee, type CensusFact } from "./census";
import { normalizeCensusRow } from "../../supabase/functions/_shared/census.ts";

export type CensusCellKey = "first_name" | "last_name" | Exclude<CensusFact, "dependents">;
export type CensusDraft = Record<CensusCellKey, string>;

interface CensusCell {
  key: CensusCellKey;
  label: string;
  placeholder?: string;
  /** A choice: its values and their words. `blank` offers "Not given" too. */
  choices?: readonly (readonly [value: string, label: string])[];
  blank?: boolean;
}

const YES_NO = [["yes", "Yes"], ["no", "No"]] as const;

/** The form's cells, in the order the census table reads. */
export const CENSUS_CELLS: readonly CensusCell[] = [
  { key: "first_name", label: "First name" },
  { key: "last_name", label: "Last name" },
  { key: "dob", label: "Date of birth", placeholder: "YYYY-MM-DD" },
  { key: "age", label: "Age, if there's no date of birth" },
  { key: "gender", label: "Gender", choices: [["F", "F"], ["M", "M"], ["X", "X"]], blank: true },
  { key: "hire_date", label: "Hire date", placeholder: "YYYY-MM-DD" },
  { key: "work_state", label: "Work state", placeholder: "CA" },
  { key: "home_state", label: "Home state", placeholder: "CA" },
  { key: "zip_code", label: "Work ZIP" },
  { key: "worksite", label: "Worksite" },
  { key: "remote", label: "Works remotely", choices: YES_NO, blank: true },
  { key: "travels", label: "Travels for work", choices: YES_NO, blank: true },
  { key: "job_title", label: "Job title" },
  { key: "annual_salary", label: "Annual pay", placeholder: "85000" },
  { key: "compensation_type", label: "Pay type", choices: [["salary", "Salaried"], ["hourly", "Hourly"]] },
  { key: "employment_type", label: "Full or part time", choices: [["full_time", "Full time"], ["part_time", "Part time"]] },
  { key: "classification", label: "W-2 or 1099", choices: [["w2", "W-2"], ["1099", "1099"]] },
  { key: "coverage_tier", label: "Coverage tier", choices: COVERAGE_TIERS.map((t) => [t, COVERAGE_TIER_LABELS[t]] as const), blank: true },
  { key: "cobra", label: "On COBRA", choices: YES_NO, blank: true },
  { key: "class_code", label: "Workers' comp class code", placeholder: "8810" },
];

/** A row as the form starts. */
export const censusDraft = (row: CensusEmployee): CensusDraft =>
  Object.fromEntries(CENSUS_CELLS.map(({ key }) => {
    const v = row[key];
    return [key, v === undefined || v === null ? "" : typeof v === "boolean" ? (v ? "yes" : "no") : String(v)];
  })) as CensusDraft;

/** The row as typed, or the first cell that can't be read. What wasn't on the form (its id, its dependents) is kept. */
export function censusRowFrom(row: CensusEmployee, draft: CensusDraft, now: Date = new Date()): { row: CensusEmployee } | { problem: string } {
  const typed = Object.fromEntries(CENSUS_CELLS.map(({ key }) => [key, draft[key].trim()]).filter(([, v]) => v !== ""));
  if (!typed.first_name) return { problem: "A first name is needed." };
  const started = censusDraft(row);
  // A value that was a default stops being one once it is changed by hand.
  const assumed = row.assumed?.filter((fact) => draft[fact].trim() === started[fact]);
  const read = normalizeCensusRow({ ...typed, id: row.id, dependents: row.dependents, assumed }, now);
  const kept = (read ?? {}) as Record<string, unknown>;
  const dropped = CENSUS_CELLS.find(({ key }) => key in typed && (kept[key] === undefined || kept[key] === ""));
  if (!read || dropped) return { problem: `${dropped?.label ?? "This row"} doesn't look right. Please check it or clear it.` };
  // The normaliser marks pay type and hours a file leaves out as defaults; the form always holds both, so only a default it started with is one.
  const { assumed: _marked, ...rest } = read;
  return { row: { ...rest, id: row.id, ...(assumed?.length ? { assumed } : {}) } };
}

/** The census with one person replaced, everyone in the order they were. */
export const withCensusRow = (census: readonly CensusEmployee[], row: CensusEmployee): CensusEmployee[] => census.map((e) => (e.id === row.id ? row : e));

const LABELS: Record<string, string> = { first_name: "first name", last_name: "last name", ...CENSUS_FACT_LABELS };

/**
 * Who was corrected and what about them, "Ada Lee (annual salary, work state)", never the values. Null when the two aren't the same people in the same order:
 * that is another census, not a correction.
 */
export function censusCorrections(before: readonly CensusEmployee[], after: readonly CensusEmployee[]): string | null {
  if (before.length !== after.length || before.some((e, i) => e.id !== after[i].id)) return null;
  const said = after.flatMap((e, i) => {
    const changed = Object.keys(LABELS).filter((k) => JSON.stringify(before[i][k as CensusCellKey]) !== JSON.stringify(e[k as CensusCellKey]));
    return changed.length > 0 ? [`${`${e.first_name} ${e.last_name}`.trim()} (${changed.map((k) => LABELS[k]).join(", ")})`] : [];
  });
  return said.length > 0 ? said.join("; ") : null;
}
