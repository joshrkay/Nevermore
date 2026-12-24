import { describe, expect, it } from "vitest";
import { carriedIn, carryLine, carryOf, EMPTY_PRE_CHECK, preCheckGroups, readPreCheck } from "./preCheck";

const typed = (over: Partial<typeof EMPTY_PRE_CHECK>) => ({ ...EMPTY_PRE_CHECK, ...over });

describe("reading the pre-check's answers (L-2.4)", () => {
  // Catches: an empty box read as nought, which would fail every minimum instead of "can't tell yet".
  it("reads empty answers as not given", () => {
    const r = readPreCheck(EMPTY_PRE_CHECK);
    expect(r).toMatchObject({ classCodes: [], problems: {}, answered: false });
    expect(r.data).toMatchObject({ employee_count: null, states: [], wc_experience_mod: null });
  });

  it("reads each answer as the checks take it", () => {
    const r = readPreCheck(typed({ employees: " 45 ", states: ["CA"], naicsCode: "722511", industry: "Full-Service Restaurants", classCodes: "9083, 8810 9083", mod: ".95" }));
    expect(r.problems).toEqual({});
    expect(r.answered).toBe(true);
    expect(r.classCodes).toEqual(["9083", "8810"]);
    expect(r.data).toMatchObject({ employee_count: 45, states: ["CA"], naics_code: "722511", wc_experience_mod: 0.95 });
  });

  // Catches: "about 50" or a five-digit code quietly dropped, so a check says "meets" of something the agent never meant.
  it.each([
    ["employees", "about 50", "Enter a whole number, like 45."],
    ["employees", "0", "Enter at least 1 employee, or leave it empty."],
    ["classCodes", "8810, 54031", "Enter four-digit class codes with a comma between them, like 8810, 5403."],
    ["mod", "0", "Enter the mod as a number up to 10, like 0.95."],
    ["mod", "11", "Enter the mod as a number up to 10, like 0.95."],
    ["mod", "0.955", "Enter the mod as a number up to 10, like 0.95."],
  ] as const)("leaves %s %s out and says why", (key, value, message) => {
    const r = readPreCheck(typed({ [key]: value }));
    expect(r.problems[key]).toBe(message);
    expect(r.answered).toBe(false);
    expect(r.classCodes).toEqual([]);
  });
});

describe("the two groups", () => {
  const peo = (id: number, name: string, listed = true) => ({ id, name, listed, lastVerified: null, profile: null });
  // Catches: a PEO taken off the list offered, or the groups ordered by anything but the contract and the name.
  it("are the firm's contracted PEOs, then every other listed one, alphabetical in each", () => {
    const say = (peoId: number, contracted: boolean) => ({ peoId, peoName: "", contracted, partnerCode: null, referralTool: null });
    const g = preCheckGroups([peo(1, "TriNet"), peo(2, "Oasis"), peo(3, "Harbor PEO"), peo(4, "Gone PEO", false), peo(5, "Alpha PEO")], [say(1, true), say(3, true), say(4, true), say(5, false)]);
    expect(g.contracted.map((p) => p.name)).toEqual(["Harbor PEO", "TriNet"]);
    expect(g.others.map((p) => p.name)).toEqual(["Alpha PEO", "Oasis"]);
  });
});

describe("what Start a quote carries", () => {
  // Catches: an answer that wasn't understood carried into the new account as if it were.
  it("carries only what was understood", () => {
    const c = carryOf(typed({ employees: "lots", states: ["CA", "NV"], naicsCode: "722511", industry: "Full-Service Restaurants" }));
    expect(c).toEqual({ employees: "", states: ["CA", "NV"], naicsCode: "722511", industry: "Full-Service Restaurants" });
    expect(carryLine({ ...c, employees: "45" })).toBe("45 employees · CA, NV · 722511 Full-Service Restaurants");
    expect(carryLine({ employees: "1", states: [], naicsCode: "", industry: "" })).toBe("1 employee");
  });

  // Catches: a navigation state from somewhere else breaking New quote, or an empty pre-check announced as answers.
  it.each([[null], [{}], [{ preCheck: "x" }], [{ preCheck: { employees: 4 } }], [{ preCheck: carryOf(EMPTY_PRE_CHECK) }]])("reads nothing from %j", (state) => {
    expect(carriedIn(state)).toBeNull();
  });
  it("reads back what was carried, dropping a state that isn't one", () => {
    expect(carriedIn({ preCheck: { employees: "45", states: ["CA", "ZZ"], naicsCode: "", industry: "" } })).toEqual({ employees: "45", states: ["CA"], naicsCode: "", industry: "" });
  });
});
