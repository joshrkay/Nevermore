import { describe, expect, it } from "vitest";
import { contractedFirst, contractLine, contractWith, notContractedWords, referralToolWords, startTicked, type FirmMarketContract } from "./firmContracts";

const said = (peoId: number, peoName: string, contracted: boolean, over: Partial<FirmMarketContract> = {}): FirmMarketContract => ({ peoId, peoName, contracted, partnerCode: null, referralTool: null, ...over });
const harbor = { id: 1, name: "Harbor PEO" };
const oasis = { id: 2, name: "Oasis" };
const trinet = { id: 3, name: "TriNet" };
const all = [harbor, oasis, trinet];
const names = (peos: { name: string }[]) => peos.map((p) => p.name);

describe("a firm's contracts (Q-1.3)", () => {
  // Catches: a firm that never used this seeing its lists, ticks or words change.
  it("changes nothing for a firm that has said nothing", () => {
    expect(names(contractedFirst([trinet, harbor, oasis], (p) => p, []))).toEqual(["Harbor PEO", "Oasis", "TriNet"]);
    expect(startTicked(["Harbor PEO", "TriNet"], all, [])).toEqual(["Harbor PEO", "TriNet"]);
    expect(contractLine(undefined)).toBeNull();
    expect(notContractedWords(undefined, "TriNet")).toBeNull();
    expect(referralToolWords(undefined, "TriNet")).toBeNull();
  });

  // Catches: anything but contract and name ordering the list, which would read as a recommendation.
  it("puts the contracted first and keeps each part alphabetical", () => {
    expect(names(contractedFirst(all, (p) => p, [said(3, "TriNet", true), said(1, "Harbor PEO", false), said(2, "Oasis", true)]))).toEqual(["Oasis", "TriNet", "Harbor PEO"]);
  });

  // Catches: a PEO that wasn't ready being ticked because it is contracted, or one the firm said nothing of still ticked beside a contracted one.
  it("starts with only the contracted ticked, of those it would tick anyway", () => {
    expect(startTicked(["Harbor PEO", "Oasis"], all, [said(2, "Oasis", true), said(3, "TriNet", true)])).toEqual(["Oasis"]);
    expect(startTicked(["Harbor PEO", "Oasis"], all, [said(2, "Oasis", false)])).toEqual(["Harbor PEO"]);
  });

  // Catches: a contract with a carrier on another line unticking every PEO offered here.
  it("counts only contracts with what is offered here", () => {
    expect(startTicked(["Harbor PEO", "Oasis"], all, [said(9, "Granite Ridge Mutual", true)])).toEqual(["Harbor PEO", "Oasis"]);
  });

  it("matches by id, and by name in any case where there is no id", () => {
    expect(contractWith([said(3, "TriNet", true)], { id: 3, name: "TriNet HR" })?.peoId).toBe(3);
    expect(contractWith([said(3, "TriNet", true)], { name: "trinet" })?.peoId).toBe(3);
    expect(contractWith([said(3, "TriNet", true)], { id: 4, name: "TriNet" })).toBeUndefined();
  });

  it("says each in words, and that a send is still allowed", () => {
    expect(contractLine(said(3, "TriNet", true, { partnerCode: "V-1" }))).toBe("Contracted · your code V-1");
    expect(contractLine(said(3, "TriNet", false))).toBe("Not contracted");
    expect(notContractedWords(said(3, "TriNet", false), "TriNet")).toBe("Your firm says it has no contract with TriNet, so the firm may not be paid for it. You can still send.");
    expect(notContractedWords(said(3, "TriNet", true), "TriNet")).toBeNull();
    expect(referralToolWords(said(3, "TriNet", true, { referralTool: "Partner portal" }), "TriNet")).toBe("Register the referral with TriNet first: Partner portal.");
  });
});
