import { describe, expect, it } from "vitest";
import { cleanSignature, EMAIL_SIGNATURE_MAX_CHARS, namesInWords, signatureProblem } from "./emailSettings";

// CRM-X2.1. The limits themselves are held to the database's by src/data/schemaSync.test.ts.
describe("a signature's limits", () => {
  it("trims it and makes Windows line ends plain, as the database does", () => {
    expect(cleanSignature("  Ada Park\r\nAcme Brokers \n\n")).toBe("Ada Park\nAcme Brokers");
  });

  it("allows up to the limits and says what is past them, in the database's words", () => {
    expect(signatureProblem("a".repeat(EMAIL_SIGNATURE_MAX_CHARS))).toBeNull();
    expect(signatureProblem("a".repeat(EMAIL_SIGNATURE_MAX_CHARS + 1))).toBe("A signature can be at most 1,000 characters");
    expect(signatureProblem(Array(10).fill("a").join("\n"))).toBeNull();
    expect(signatureProblem(Array(11).fill("a").join("\n"))).toBe("A signature can be at most 10 lines");
    // Blank lines at the ends are trimmed before counting, as the database trims them.
    expect(signatureProblem(`\n\n${Array(10).fill("a").join("\n")}\n\n`)).toBeNull();
  });

  // Postgres counts characters, not UTF-16 units: an emoji is one.
  it("counts characters as the database does", () => {
    expect(signatureProblem("😀".repeat(EMAIL_SIGNATURE_MAX_CHARS))).toBeNull();
  });
});

describe("naming who a reminder goes to", () => {
  it("lists up to three by name, and counts the rest", () => {
    expect(namesInWords(["Marcus"])).toBe("Marcus");
    expect(namesInWords(["Marcus", "Lin"])).toBe("Marcus and Lin");
    expect(namesInWords(["Marcus", "Lin", "Priya"])).toBe("Marcus, Lin and Priya");
    expect(namesInWords(["Marcus", "Lin", "Priya", "Joel", "Dana"])).toBe("all 5");
  });
});
