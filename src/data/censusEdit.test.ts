import { describe, expect, it } from "vitest";
import type { CensusEmployee } from "./census";
import { censusCorrections, censusDraft, censusRowFrom, withCensusRow } from "./censusEdit";

const NOW = new Date("2026-12-24T12:00:00Z");
const ada: CensusEmployee = {
  id: "e1", first_name: "Ada", last_name: "Lee", work_state: "NY", compensation_type: "salary", employment_type: "full_time", classification: "w2",
  annual_salary: 85000, dob: "1980-02-03", remote: false,
  dependents: [{ first_name: "Cy", last_name: "Lee", dob: "2015-01-01", relationship: "child" }],
  assumed: ["employment_type", "classification"],
};
const edit = (changes: Partial<ReturnType<typeof censusDraft>>, row = ada) => censusRowFrom(row, { ...censusDraft(row), ...changes }, NOW);

describe("correcting one person on the census (K-2.4)", () => {
  // Break caught: opening and saving a row changes it, or loses the dependents the form doesn't show.
  it("changes nothing when nothing is typed", () => {
    expect(edit({})).toEqual({ row: ada });
  });

  // Break caught: a value put right by hand still reads as a default the file left out.
  it("takes the typed value, keeps the id, and stops calling a changed default assumed", () => {
    const read = edit({ annual_salary: "$95,000", employment_type: "part_time" });
    expect(read).toEqual({ row: { ...ada, annual_salary: 95000, employment_type: "part_time", assumed: ["classification"] } });
  });

  it("clears a cell left empty", () => {
    const read = edit({ dob: "" });
    expect("row" in read && read.row.dob).toBeUndefined();
  });

  // Break caught: a mistyped cell is dropped without a word, so the correction loses what was there.
  it.each([
    ["dob", "1980-13-40", "Date of birth"],
    ["work_state", "Narnia", "Work state"],
    ["annual_salary", "lots", "Annual pay"],
    ["zip_code", "12", "Work ZIP"],
  ] as const)("names a cell it can't read: %s", (key, value, label) => {
    const read = edit({ [key]: value });
    expect("problem" in read && read.problem).toContain(label);
  });

  it("needs a first name", () => {
    expect(edit({ first_name: " " })).toEqual({ problem: "A first name is needed." });
  });

  // Break caught: the values themselves (pay, a date of birth) are copied into the source shown beside the census.
  it("says who was corrected and what about them, never the values", () => {
    const bo = { ...ada, id: "e2", first_name: "Bo" };
    const after = withCensusRow([ada, bo], { ...bo, annual_salary: 91234, work_state: "NJ" });
    expect(after[0]).toBe(ada);
    expect(censusCorrections([ada, bo], after)).toBe("Bo Lee (work state, annual salary)");
    expect(censusCorrections([ada, bo], [bo])).toBeNull();
    expect(censusCorrections([ada], [ada])).toBeNull();
  });
});
