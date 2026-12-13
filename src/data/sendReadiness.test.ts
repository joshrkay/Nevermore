import { describe, expect, it } from "vitest";
import { EMPTY_CHAMBER_DATA, type ChamberData } from "./chamberTypes";
import type { CertifiedIntake } from "./peoCompleteness";
import type { RequirementProfile } from "./peoProfiles";
import { readinessLine, sendReadiness, staleItems } from "./sendReadiness";

const TODAY = "2026-12-12";
const data = (over: Partial<ChamberData> = {}): ChamberData => ({ ...EMPTY_CHAMBER_DATA, company_name: "Acme", pay_frequency: "weekly", states: ["OR"], ...over });
const intake = (d: ChamberData): CertifiedIntake => ({ data: d, provenance: {}, verified: new Set(), extraAnswers: {} });
const profile = (over: Partial<RequirementProfile> = {}): RequirementProfile => ({
  version: 1, neededToQuote: [], neededBeforeSigning: [], censusLayout: null, documents: [], extraQuestions: [], sources: {}, publishedAt: null,
  rules: { minHeadcount: null, statesServed: null, excludedIndustries: null, excludedClassCodes: null, minEnrolmentPercent: null, maxExperienceMod: null, excludedNaics: null },
  ...over,
});

describe("staleItems: paperwork too old to underwrite from", () => {
  it("flags loss runs whose newest valuation is more than 90 days old, and not ones valued within 90 days", () => {
    const old = data({ loss_history: [{ policy_year: 2025, valuation_date: "2026-08-31" }, { policy_year: 2024, valuation_date: "2025-08-31" }] });
    expect(staleItems(old, TODAY)).toEqual([
      { key: "stale.loss_runs", label: "Loss runs", detail: "Valued Aug 31, 2026, more than 90 days ago. PEOs want loss runs valued within the last 90 days." },
    ]);
    expect(staleItems(data({ loss_history: [{ policy_year: 2025, valuation_date: "2026-09-13" }] }), TODAY)).toEqual([]);
    // A valuation date written some other way can't be dated, so it isn't called old.
    expect(staleItems(data({ loss_history: [{ policy_year: 2025, valuation_date: "as of last month" }] }), TODAY)).toEqual([]);
  });

  it("flags an unemployment tax rate for a year before this one, once per state", () => {
    const d = data({ states: ["OR", "WA"], suta_rates: [{ state: "OR", rate: 2.1, year: 2025 }, { state: "WA", rate: 1.2, year: 2026 }, { state: "CA", rate: 3.4 }] });
    expect(staleItems(d, TODAY)).toEqual([
      { key: "stale.suta.OR", label: "Unemployment tax rate, OR", detail: "The rate on file is for 2025; send the 2026 rate notice." },
    ]);
  });

  it("flags a certification more than 90 days old", () => {
    expect(staleItems(data(), TODAY, "2026-08-02T15:00:00Z")).toEqual([
      { key: "stale.certified", label: "Certification", detail: "Certified Aug 2, 2026, more than 90 days ago. PEOs may ask for a current census and answers." },
    ]);
    expect(staleItems(data(), TODAY, "2026-11-01T15:00:00Z")).toEqual([]);
  });
});

describe("sendReadiness: one verdict per PEO", () => {
  it("is ready when the PEO has everything it needs, no answers disagree and nothing is out of date", () => {
    const r = sendReadiness(intake(data()), [], profile(), 1, TODAY, "2026-12-01T00:00:00Z");
    expect(r.ready).toBe(true);
    expect(readinessLine(r)).toBe("Nothing to fix before sending");
  });

  it("counts what the PEO still needs to quote, the answers that disagree and what is out of date, and says so in one line", () => {
    const d = data({ hq_state: "CA", employee_count: 40, exempt_count: 10, nonexempt_count: 20, loss_history: [{ policy_year: 2025, valuation_date: "2026-01-31" }] });
    const r = sendReadiness(intake(d), [], profile({ neededToQuote: ["fein"], documents: [{ category: "workers_comp_loss_runs", description: "Three years" }] }), 1, TODAY);
    expect(r.ready).toBe(false);
    expect(r.toQuote.map((i) => i.label)).toEqual(["FEIN", "Workers' comp loss runs"]);
    expect(r.disagree.map((c) => c.key)).toEqual(["cross.exempt", "cross.hq_state"]);
    expect(r.stale.map((s) => s.key)).toEqual(["stale.loss_runs"]);
    expect(readinessLine(r)).toBe("Before sending: 1 answer and 1 document missing · 2 answers that don't agree · 1 out of date");
  });

  it("is not ready when the PEO has everything it needs but answers disagree, or paperwork is out of date", () => {
    expect(sendReadiness(intake(data({ hq_state: "CA" })), [], profile(), 1, TODAY).ready).toBe(false);
    expect(sendReadiness(intake(data()), [], profile(), 1, TODAY, "2026-01-01T00:00:00Z").ready).toBe(false);
  });

  it("never counts what is needed only before signing against sending", () => {
    const r = sendReadiness(intake(data()), [], profile({ neededBeforeSigning: ["fein"] }), 1, TODAY);
    expect(r.ready).toBe(true);
  });
});
