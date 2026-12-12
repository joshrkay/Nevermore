import { describe, expect, it } from "vitest";
import { EMPTY_CHAMBER_DATA, type ChamberData } from "./chamberTypes";
import { crossChecks } from "./crossChecks";

const data = (over: Partial<ChamberData>): ChamberData => ({ ...EMPTY_CHAMBER_DATA, ...over });
const person = (over: Record<string, unknown> = {}) =>
  ({ id: String(Math.random()), first_name: "A", last_name: "B", work_state: "OR", compensation_type: "salary", employment_type: "full_time", classification: "w2", ...over }) as ChamberData["census"][number];
const people = (n: number, over: Record<string, unknown> = {}) => Array.from({ length: n }, () => person(over));
const keys = (d: ChamberData) => crossChecks(d).map((c) => c.key);
const detail = (d: ChamberData, key: string) => crossChecks(d).find((c) => c.key === key)?.detail;

describe("crossChecks: nothing to compare", () => {
  it("finds nothing in an empty intake, and nothing where only one side of a comparison is given", () => {
    expect(crossChecks(EMPTY_CHAMBER_DATA)).toEqual([]);
    expect(crossChecks(data({ employee_count: 45 }))).toEqual([]);
    expect(crossChecks(data({ census: people(3) }))).toEqual([]);
    expect(crossChecks(data({ wc_experience_mod: 0.92 }))).toEqual([]);
  });
});

describe("crossChecks: employee count and the census", () => {
  it("flags a stated count the census's active W-2 employees differ from by 2 or more and by at least 10%", () => {
    expect(detail(data({ employee_count: 45, census: people(38) }), "cross.headcount")).toBe("You said 45 employees; the census lists 38 W-2 employees.");
  });
  it("lets a small difference pass: a census is a snapshot, and people come and go", () => {
    expect(keys(data({ employee_count: 40, census: people(39) }))).toEqual([]);
    expect(keys(data({ employee_count: 40, census: people(37) }))).toEqual([]);
    expect(keys(data({ employee_count: 5, census: people(4) }))).toEqual([]);
    expect(keys(data({ employee_count: 5, census: people(3) }))).toEqual(["cross.headcount"]);
  });
  it("counts neither 1099 contractors nor people on COBRA as employees", () => {
    const census = [...people(10), ...people(5, { classification: "1099" }), ...people(4, { cobra: true })];
    expect(keys(data({ employee_count: 10, census }))).toEqual([]);
  });
});

describe("crossChecks: exempt and non-exempt counts", () => {
  it("flags counts that don't add up to the employee count", () => {
    expect(detail(data({ employee_count: 45, exempt_count: 10, nonexempt_count: 30 }), "cross.exempt"))
      .toBe("Exempt (10) and non-exempt (30) employees add up to 40, but you said 45 employees.");
    expect(keys(data({ employee_count: 40, exempt_count: 10, nonexempt_count: 30 }))).toEqual([]);
    expect(keys(data({ employee_count: 45, exempt_count: 10 }))).toEqual([]);
  });
});

describe("crossChecks: experience mod and loss history", () => {
  const year = (policy_year: number, experience_mod?: number) => ({ policy_year, experience_mod });
  it("compares the current mod with the newest loss history year that gives one", () => {
    const d = data({ wc_experience_mod: 0.92, loss_history: [year(2024, 0.95), year(2025, 0.97), year(2026)] });
    expect(detail(d, "cross.experience_mod")).toBe("Your experience mod is 0.92, but your 2025 loss history shows 0.97.");
    expect(keys(data({ wc_experience_mod: 0.97, loss_history: [year(2025, 0.97), year(2024, 1.1)] }))).toEqual([]);
    expect(keys(data({ wc_experience_mod: 0.97, loss_history: [year(2025)] }))).toEqual([]);
  });
});

describe("crossChecks: states", () => {
  it("names each census work state that isn't a state of operation", () => {
    const d = data({ states: ["OR"], census: [...people(3), ...people(2, { work_state: "WA" }), person({ work_state: "ID" }), person({ work_state: "" })] });
    expect(detail(d, "cross.census_states")).toBe("The census has people working in WA, ID, which aren't among your states of operation (OR).");
    expect(detail(data({ states: ["OR"], census: people(1, { work_state: "WA" }) }), "cross.census_states"))
      .toBe("The census has people working in WA, which isn't among your states of operation (OR).");
    expect(keys(data({ states: [], census: people(1, { work_state: "WA" }) }))).toEqual([]);
  });
  it("flags a headquarters state that isn't a state of operation", () => {
    expect(detail(data({ hq_state: "CA", states: ["OR", "WA"] }), "cross.hq_state")).toBe("Your headquarters is in CA, which isn't among your states of operation (OR, WA).");
    expect(keys(data({ hq_state: "OR", states: ["OR", "WA"] }))).toEqual([]);
  });
});

describe("crossChecks: first-time medical coverage", () => {
  it("flags first-time coverage beside a current plan or carrier", () => {
    expect(detail(data({ virgin_medical: true, medical_plans: [{ name: "Cascade Silver" }] }), "cross.first_medical"))
      .toBe("You said this would be your first medical plan, but you listed a current plan (Cascade Silver).");
    expect(detail(data({ virgin_medical: true, current_carrier: "Regence" }), "cross.first_medical"))
      .toBe("You said this would be your first medical plan, but you named a current carrier (Regence).");
    expect(keys(data({ virgin_medical: false, current_carrier: "Regence" }))).toEqual([]);
  });
});

describe("crossChecks: FEINs and legal entities", () => {
  it("flags a FEIN count that differs from the legal entities listed", () => {
    expect(detail(data({ fein_count: 3, entities: [{ legal_name: "A" }, { legal_name: "B" }] }), "cross.entities")).toBe("You said 3 FEINs, but listed 2 legal entities.");
    expect(keys(data({ fein_count: 2, entities: [{ legal_name: "A" }, { legal_name: "B" }] }))).toEqual([]);
    expect(keys(data({ fein_count: 3, entities: [] }))).toEqual([]);
  });
});

describe("crossChecks: each names the answer to fix", () => {
  it("points each disagreement at a field of the intake, in a fixed order", () => {
    const all = data({
      employee_count: 45, census: [...people(30), person({ work_state: "WA" })], exempt_count: 1, nonexempt_count: 1, wc_experience_mod: 1, loss_history: [{ policy_year: 2025, experience_mod: 1.2 }],
      states: ["OR"], hq_state: "CA", virgin_medical: true, current_carrier: "Regence", fein_count: 2, entities: [{ legal_name: "A" }],
    });
    expect(crossChecks(all).map((c) => [c.key, c.about])).toEqual([
      ["cross.headcount", "employee_count"],
      ["cross.exempt", "exempt_count"],
      ["cross.census_states", "states"],
      ["cross.hq_state", "hq_state"],
      ["cross.experience_mod", "wc_experience_mod"],
      ["cross.first_medical", "virgin_medical"],
      ["cross.entities", "fein_count"],
    ]);
  });
});
