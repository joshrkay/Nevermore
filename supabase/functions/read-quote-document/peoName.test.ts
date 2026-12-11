import { describe, expect, it } from "vitest";
import { namesSamePeo } from "./peoName";

describe("namesSamePeo", () => {
  it("matches the name a document states to the PEO the quote request went to, however its legal name is written", () => {
    expect(namesSamePeo("TriNet HR III, Inc.", "TriNet")).toBe(true);
    expect(namesSamePeo("TRINET", "TriNet")).toBe(true);
    expect(namesSamePeo("Justworks Employment Group LLC", "Justworks")).toBe(true);
    expect(namesSamePeo("ADP", "ADP TotalSource")).toBe(true);
    expect(namesSamePeo("Paychex PEO", "Paychex")).toBe(true);
  });

  it("does not match another PEO's name", () => {
    expect(namesSamePeo("Insperity", "TriNet")).toBe(false);
    expect(namesSamePeo("Oasis, a Paychex company", "Insperity")).toBe(false);
  });

  it("never matches on words every company has, or on nothing", () => {
    expect(namesSamePeo("The PEO Group, Inc.", "TriNet")).toBe(false);
    expect(namesSamePeo("", "TriNet")).toBe(false);
    expect(namesSamePeo("Inc.", "Inc.")).toBe(false);
  });
});
