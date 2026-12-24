import { describe, expect, it } from "vitest";
import { EMPTY_CHAMBER_DATA } from "./chamberTypes";
import { cleanPeoName, findPeo, groupPeosByFit, listedPeos, PEO_NAME_MAX, peoFit, type PeoRecord } from "./peoCatalog";
import { parsePeoCatalog, RULE_KEYS, type EligibilityRules, type ProfileSource, type RequirementProfile } from "./peoProfiles";

const TODAY = "2026-11-11";
const guide = (checkedOn = "2026-11-02"): ProfileSource => ({ kind: "document", name: "Broker guide", checkedOn });

const peo = (overrides: Partial<PeoRecord> = {}): PeoRecord => ({
  name: "Example PEO",
  listed: true,
  lastVerified: null,
  ...overrides,
});

const NO_RULES: EligibilityRules = { minHeadcount: null, statesServed: null, excludedIndustries: null, excludedClassCodes: null, minEnrolmentPercent: null, maxExperienceMod: null, excludedNaics: null };
// Each rule's part, by its key: the profile's own table, turned round.
const RULE_PART = Object.fromEntries(Object.entries(RULE_KEYS).map(([part, key]) => [key, part])) as { [K in (typeof RULE_KEYS)[keyof typeof RULE_KEYS]]: keyof typeof RULE_KEYS };

/** A PEO whose profile in use holds these rules, each sourced on `checkedOn` unless `unsourced` names it. */
const withRules = (name: string, rules: Partial<EligibilityRules>, opts: { checkedOn?: string; unsourced?: (keyof typeof RULE_PART)[] } = {}): PeoRecord => {
  const all = { ...NO_RULES, ...rules };
  const sources = Object.fromEntries((Object.keys(RULE_PART) as (keyof typeof RULE_PART)[])
    .filter((k) => all[k] !== null && !opts.unsourced?.includes(k))
    .map((k) => [RULE_PART[k], guide(opts.checkedOn)]));
  const profile: RequirementProfile = { version: 1, neededToQuote: [], neededBeforeSigning: [], censusLayout: null, documents: [], rules: all, extraQuestions: [], sources, publishedAt: null };
  return peo({ name, profile, lastVerified: opts.checkedOn ?? "2026-11-02" });
};

const withCount = (employee_count: number | null) => ({ ...EMPTY_CHAMBER_DATA, employee_count });
const census = (...codes: (string | undefined)[]) =>
  codes.map((class_code, i) => ({ id: String(i), first_name: "A", last_name: "B", work_state: "CA", class_code, compensation_type: "salary" as const, employment_type: "full_time" as const, classification: "w2" as const }));
const fit = (data: Parameters<typeof peoFit>[0], p: PeoRecord) => peoFit(data, p, TODAY);
const check = (data: Parameters<typeof peoFit>[0], p: PeoRecord, rule: string) => fit(data, p).find((c) => c.rule === rule)!;
const brief = (c: ReturnType<typeof check>) => [c.status, c.sentence];

describe("peoFit: one check per rule of the profile in use, in a fixed order", () => {
  it("can't tell anything for a PEO with no published profile, and says so for each rule", () => {
    const checks = fit({ ...withCount(8), states: ["CA"] }, peo({ name: "ADP TotalSource" }));
    expect(checks.map((c) => [c.rule, c.label, c.status, c.checkedOn])).toEqual([
      ["min_headcount", "Minimum headcount", "unknown", null],
      ["states_served", "States served", "unknown", null],
      ["excluded_industries", "Excluded industries", "unknown", null],
      ["excluded_class_codes", "Excluded class codes", "unknown", null],
      ["min_enrolment_percent", "Minimum participation", "unknown", null],
      ["max_experience_mod", "Maximum experience mod", "unknown", null],
      ["excluded_naics", "Excluded NAICS codes", "unknown", null],
    ]);
    expect(checks[0].sentence).toBe("ADP TotalSource's minimum headcount isn't checked yet.");
    expect(checks[4].sentence).toBe("ADP TotalSource's minimum participation isn't checked yet.");
  });

  it("can't tell from a rule that isn't sourced, whatever it holds", () => {
    expect(brief(check(withCount(3), withRules("TriNet", { minHeadcount: 10 }, { unsourced: ["minHeadcount"] }), "min_headcount")))
      .toEqual(["unknown", "TriNet's minimum headcount isn't checked yet."]);
  });

  it("gives each check the date its rule was checked, and says when that is more than 180 days ago", () => {
    const fresh = check(withCount(12), withRules("TriNet", { minHeadcount: 10 }, { checkedOn: "2026-05-15" }), "min_headcount");
    expect([fresh.checkedOn, fresh.stale]).toEqual(["2026-05-15", false]);
    const stale = check(withCount(12), withRules("TriNet", { minHeadcount: 10 }, { checkedOn: "2026-05-14" }), "min_headcount");
    expect([stale.checkedOn, stale.stale]).toEqual(["2026-05-14", true]);
  });

  it("reads the catalog the database returns", () => {
    const [trinet] = parsePeoCatalog([{ id: 5, name: "TriNet", profile: {
      version: 1, min_headcount: 10, states_served: ["CA"], excluded_class_codes: null,
      needed_to_quote: [], needed_before_signing: [], census_layout: null, documents: [], excluded_industries: null,
      min_enrolment_percent: null, extra_questions: [], published_at: null,
      sources: { min_headcount: { kind: "document", name: "Broker guide", checked_on: "2026-11-02" }, states_served: { kind: "document", name: "Broker guide", checked_on: "2026-10-01" } },
    } }]);
    expect(fit({ ...EMPTY_CHAMBER_DATA, employee_count: 8, states: ["CA", "TX"] }, trinet).map((c) => [c.status, c.checkedOn])).toEqual([
      ["does_not_meet", "2026-11-02"], ["does_not_meet", "2026-10-01"], ["unknown", null], ["unknown", null], ["unknown", null], ["unknown", null], ["unknown", null],
    ]);
  });
});

describe("peoFit: minimum headcount", () => {
  const trinet = withRules("TriNet", { minHeadcount: 10 });
  it("compares the employer's headcount with the PEO's minimum", () => {
    expect(brief(check(withCount(12), trinet, "min_headcount"))).toEqual(["meets", "TriNet takes groups of 10 or more employees; this employer has 12."]);
    expect(check(withCount(10), trinet, "min_headcount").status).toBe("meets");
    expect(brief(check(withCount(8), trinet, "min_headcount"))).toEqual(["does_not_meet", "TriNet takes groups of 10 or more employees; this employer has 8."]);
  });
  it("can't tell before the headcount is given", () => {
    expect(brief(check(withCount(null), trinet, "min_headcount"))).toEqual(["unknown", "TriNet takes groups of 10 or more employees; this employer's headcount isn't given yet."]);
  });
});

describe("peoFit: states served", () => {
  const withStates = (states: string[]) => ({ ...EMPTY_CHAMBER_DATA, states });
  const trinet = withRules("TriNet", { statesServed: ["CA", "NY", "TX"] });
  it("meets when every state the employer operates in is served", () => {
    expect(brief(check(withStates(["TX", "CA"]), trinet, "states_served"))).toEqual(["meets", "TriNet serves CA, NY, TX; this employer operates in TX, CA."]);
  });
  it("names the states that aren't served", () => {
    expect(brief(check(withStates(["TX", "WA", "OR"]), trinet, "states_served"))).toEqual(["does_not_meet", "TriNet doesn't serve WA, OR; this employer operates in TX, WA, OR."]);
  });
  it("can't tell before the employer says where it operates", () => {
    expect(brief(check(withStates([]), trinet, "states_served"))).toEqual(["unknown", "TriNet serves CA, NY, TX; the states this employer operates in aren't given yet."]);
  });
});

describe("peoFit: excluded industries, through the class codes an admin mapped", () => {
  const trinet = (codes: Record<string, string[]>, industries = ["Roofing", "Cannabis dispensaries"]) =>
    withRules("TriNet", { excludedIndustries: industries, excludedIndustryCodes: codes });
  const withCensus = (...codes: string[]) => ({ ...EMPTY_CHAMBER_DATA, industry: "Roofing contractor", census: census(...codes) });

  it("doesn't meet when the census holds a class code mapped to an excluded industry", () => {
    expect(brief(check(withCensus("8810", "5551"), trinet({ Roofing: ["5551", "5645"] }), "excluded_industries")))
      .toEqual(["does_not_meet", "TriNet won't take Roofing (class codes 5551, 5645); this employer's census has 5551."]);
  });
  it("can't tell, showing the PEO's wording, while an industry has no codes mapped", () => {
    expect(brief(check(withCensus("8810"), trinet({ Roofing: ["5551"] }), "excluded_industries")))
      .toEqual(["unknown", "TriNet won't take Cannabis dispensaries; no class codes are mapped to it yet, so it can't be checked."]);
    expect(brief(check(withCensus("8810"), trinet({}), "excluded_industries")))
      .toEqual(["unknown", "TriNet won't take Roofing, Cannabis dispensaries; no class codes are mapped to them yet, so they can't be checked."]);
  });
  it("never matches the employer's own words for its industry", () => {
    // The intake says "Roofing contractor"; with no codes mapped, that settles nothing.
    expect(check(withCensus(), trinet({}, ["Roofing"]), "excluded_industries").status).toBe("unknown");
  });
  it("meets when every industry is mapped and none of the census's class codes is among them", () => {
    expect(brief(check(withCensus("8810", "8742"), trinet({ Roofing: ["5551"], "Cannabis dispensaries": ["8017"] }), "excluded_industries")))
      .toEqual(["meets", "None of this employer's class codes (8810, 8742) is in an industry TriNet won't take."]);
  });
  it("can't tell before the census has class codes", () => {
    expect(brief(check(withCensus(), trinet({ Roofing: ["5551"], "Cannabis dispensaries": ["8017"] }), "excluded_industries")))
      .toEqual(["unknown", "TriNet won't take Roofing, Cannabis dispensaries; this employer's census has no class codes yet."]);
  });
  it("meets when the PEO excludes no industries", () => {
    expect(brief(check(withCensus(), withRules("TriNet", { excludedIndustries: [] }), "excluded_industries"))).toEqual(["meets", "TriNet excludes no industries."]);
  });
});

describe("peoFit: excluded class codes", () => {
  const withCensus = (...codes: (string | undefined)[]) => ({ ...EMPTY_CHAMBER_DATA, census: census(...codes) });
  const trinet = withRules("TriNet", { excludedClassCodes: ["5551", "7380"] });
  it("names each excluded class code the census holds, once", () => {
    expect(brief(check(withCensus("8810", "5551", "5551"), trinet, "excluded_class_codes"))).toEqual(["does_not_meet", "TriNet excludes class code 5551, which is on this employer's census."]);
  });
  it("meets when none of the census's class codes is excluded", () => {
    expect(brief(check(withCensus("8810", "8742"), trinet, "excluded_class_codes"))).toEqual(["meets", "TriNet excludes class codes 5551, 7380; none is on this employer's census (8810, 8742)."]);
  });
  it("can't tell when no one in the census has a class code", () => {
    expect(brief(check(withCensus(undefined), trinet, "excluded_class_codes"))).toEqual(["unknown", "TriNet excludes class codes 5551, 7380; this employer's census has no class codes yet."]);
  });
  it("meets when the PEO excludes no class codes", () => {
    expect(brief(check(withCensus(), withRules("TriNet", { excludedClassCodes: [] }), "excluded_class_codes"))).toEqual(["meets", "TriNet excludes no class codes."]);
  });
});

describe("peoFit: minimum participation", () => {
  it("can't tell until the intake holds how many employees are eligible and how many enrol, and says so", () => {
    // Coverage tiers, waivers and headcount are on the census, but never stand in for the two numbers.
    const data = { ...withCount(14), census: census("8810", "8810") };
    expect(brief(check(data, withRules("TriNet", { minEnrolmentPercent: 75 }), "min_enrolment_percent"))).toEqual([
      "unknown",
      "TriNet needs 75% of employees eligible for the health plan to enrol; the intake doesn't hold how many are eligible or how many will enrol yet.",
    ]);
  });
});

describe("peoFit: maximum experience mod", () => {
  const withMod = (wc_experience_mod: number | null) => ({ ...EMPTY_CHAMBER_DATA, wc_experience_mod });
  const paychex = withRules("Paychex", { maxExperienceMod: 1.2 });
  it("meets when the employer's workers' comp experience mod is at or below the PEO's maximum", () => {
    expect(brief(check(withMod(0.92), paychex, "max_experience_mod"))).toEqual(["meets", "Paychex takes groups with a workers' comp experience mod of 1.20 or lower; this employer's is 0.92."]);
    expect(check(withMod(1.2), paychex, "max_experience_mod").status).toBe("meets");
  });
  it("doesn't meet when the mod is above it", () => {
    expect(brief(check(withMod(1.31), paychex, "max_experience_mod"))).toEqual(["does_not_meet", "Paychex takes groups with a workers' comp experience mod of 1.20 or lower; this employer's is 1.31."]);
  });
  it("can't tell until the employer gives a mod, and never reads a loss history year's mod in its place", () => {
    const data = { ...withMod(null), loss_history: [{ policy_year: 2025, carrier: "Pinnacle", premium: 1, experience_mod: 1.5, claims: 0, paid: 0, reserved: 0, valuation_date: "2026-01-01" }] };
    expect(brief(check(data as never, paychex, "max_experience_mod"))).toEqual(["unknown", "Paychex takes groups with a workers' comp experience mod of 1.20 or lower; this employer's mod isn't given yet."]);
  });
  it("can't tell from an intake saved before it held a mod at all, and never throws on one", () => {
    const { wc_experience_mod: _gone, ...older } = EMPTY_CHAMBER_DATA;
    expect(check(older as never, paychex, "max_experience_mod").status).toBe("unknown");
  });
});

describe("peoFit: excluded NAICS codes", () => {
  const withNaics = (naics_code: string | null) => ({ ...EMPTY_CHAMBER_DATA, naics_code });
  const insperity = withRules("Insperity", { excludedNaics: ["2381", "484121", "11"] });
  it("doesn't meet when the employer's NAICS code starts with an excluded code, and names the one it falls under", () => {
    expect(brief(check(withNaics("238160"), insperity, "excluded_naics"))).toEqual(["does_not_meet", "Insperity won't take NAICS 2381; this employer's NAICS code is 238160."]);
    expect(check(withNaics("484121"), insperity, "excluded_naics").status).toBe("does_not_meet");
    expect(check(withNaics("111110"), insperity, "excluded_naics").status).toBe("does_not_meet");
  });
  it("meets when no excluded code is the start of the employer's", () => {
    expect(brief(check(withNaics("541211"), insperity, "excluded_naics"))).toEqual(["meets", "Insperity won't take NAICS 2381, 484121, 11; this employer's NAICS code is 541211."]);
    // A longer excluded code never matches a shorter one it starts with: 484121 excludes nothing but 484121.
    expect(check(withNaics("484110"), insperity, "excluded_naics").status).toBe("meets");
  });
  it("can't tell until the employer's NAICS code is given, and never reads the free-text industry in its place", () => {
    expect(brief(check({ ...withNaics(null), industry: "Roofing contractor" }, insperity, "excluded_naics"))).toEqual(["unknown", "Insperity won't take NAICS 2381, 484121, 11; this employer's NAICS code isn't given yet."]);
  });
  it("meets when the PEO excludes no NAICS codes", () => {
    expect(brief(check(withNaics("238160"), withRules("Insperity", { excludedNaics: [] }), "excluded_naics"))).toEqual(["meets", "Insperity excludes no NAICS codes."]);
  });
});

describe("groupPeosByFit: nothing is ranked", () => {
  const fails = (name: string) => withRules(name, { minHeadcount: 50 });
  const unsure = (name: string) => peo({ name });
  const data = { ...withCount(8), states: ["CA"] };

  it("puts the PEOs alphabetically within each outcome, the outcomes in a fixed order", () => {
    const groups = groupPeosByFit(data, [fails("trinet"), unsure("Insperity"), fails("ADP TotalSource"), unsure("justworks"), fails("Rippling")], TODAY);
    expect(groups.map((g) => [g.outcome, g.peos.map((p) => p.name)])).toEqual([
      ["unknown", ["Insperity", "justworks"]],
      ["does_not_meet", ["ADP TotalSource", "Rippling", "trinet"]],
    ]);
  });

  it("keeps the same order of outcomes whichever holds more PEOs", () => {
    const few = groupPeosByFit(data, [fails("A"), unsure("B"), unsure("C"), unsure("D")], TODAY).map((g) => g.outcome);
    const many = groupPeosByFit(data, [fails("A"), fails("B"), fails("C"), unsure("D")], TODAY).map((g) => g.outcome);
    expect(few).toEqual(["unknown", "does_not_meet"]);
    expect(many).toEqual(few);
  });
});



describe("findPeo", () => {
  const catalog = [peo({ name: "Justworks" }), peo({ name: "TriNet", listed: false })];

  it("finds a PEO the catalog holds by name regardless of case, and nothing for a name it doesn't hold", () => {
    expect(findPeo(catalog, " justworks ")?.name).toBe("Justworks");
    expect(findPeo(catalog, "Acme PEO")).toBeUndefined();
    expect(findPeo([], "Justworks")).toBeUndefined();
  });

  it("still finds a PEO taken off the list, so what was sent to it reads against its profile", () => {
    expect(findPeo(catalog, "trinet")?.name).toBe("TriNet");
  });
});

describe("listedPeos", () => {
  it("keeps only the PEOs an admin lists, in the catalog's order", () => {
    const catalog = [peo({ name: "ADP TotalSource" }), peo({ name: "Insperity", listed: false }), peo({ name: "TriNet" })];
    expect(listedPeos(catalog).map((p) => p.name)).toEqual(["ADP TotalSource", "TriNet"]);
    expect(listedPeos([])).toEqual([]);
  });
});


describe("cleanPeoName", () => {
  it("keeps a name as typed, trimmed", () => {
    expect(cleanPeoName("  Justworks ")).toBe("Justworks");
    expect(cleanPeoName("Acme PEO, Inc.")).toBe("Acme PEO, Inc.");
  });

  it("reads anything that isn't a name as no choice", () => {
    for (const value of [null, undefined, "", "   ", 42, {}, ["Justworks"]]) expect(cleanPeoName(value)).toBeNull();
  });

  it("cuts a long name to the limit the database accepts, by character", () => {
    expect(cleanPeoName("P".repeat(PEO_NAME_MAX + 5))).toBe("P".repeat(PEO_NAME_MAX));
    // Each emoji is two UTF-16 units: cutting by unit would leave half of the last one.
    expect(cleanPeoName("🦅".repeat(PEO_NAME_MAX + 1))).toBe("🦅".repeat(PEO_NAME_MAX));
  });
});


describe("peoFit for the pre-check (L-2.4), with typed class codes in place of a census", () => {
  const p = withRules("Example PEO", { excludedClassCodes: ["5551"], excludedIndustries: ["roofing"], excludedIndustryCodes: { roofing: ["5551"] }, minEnrolmentPercent: 60 } as Partial<EligibilityRules>);
  const typed = (...classCodes: string[]) => Object.fromEntries(peoFit(withCount(null), p, TODAY, { classCodes }).map((c) => [c.rule, brief(c)]));

  // Catches: a check with no intake speaking of a census or an intake the employer doesn't have, or a typed code not compared.
  it("compares the typed codes, and speaks of the employer", () => {
    const hit = typed("5551", "8810");
    expect(hit.excluded_class_codes).toEqual(["does_not_meet", "Example PEO excludes class code 5551, which this employer has."]);
    expect(hit.excluded_industries).toEqual(["does_not_meet", "Example PEO won't take roofing (class code 5551); this employer has 5551."]);
    expect(typed("8810").excluded_class_codes).toEqual(["meets", "Example PEO excludes class code 5551; none is one of this employer's (8810)."]);
    expect(typed().excluded_class_codes).toEqual(["unknown", "Example PEO excludes class code 5551; this employer's class codes aren't given yet."]);
    expect(typed().min_enrolment_percent[1]).toContain("this check doesn't ask how many are eligible or how many will enrol.");
    expect(JSON.stringify([hit, typed("8810"), typed()])).not.toMatch(/census|intake/);
  });
});
