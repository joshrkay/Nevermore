import { describe, expect, it } from "vitest";
import { isRefused, Refusal, refusalOf, refusedWords, SESSION_ENDED } from "./refusal";

const FALLBACK = "Couldn't save. Try again.";

describe("refusalOf", () => {
  it.each([
    ["PT404", "no such row", "notFound", "That isn't available any more. Reload the page."],
    ["PT423", "This firm is closing.", "readOnly", "This firm is closing."],
    ["PT423", "", "readOnly", "This can't be changed right now."],
    ["22023", "Give a name.", "invalid", "Give a name."],
    ["22023", "", "invalid", FALLBACK],
    ["42501", "Only an owner can do that.", "notAllowed", "Only an owner can do that."],
    ["42501", "", "notAllowed", "You can't change this."],
    ["57014", "canceling statement due to statement timeout", "failed", FALLBACK],
    [undefined, "TypeError: Failed to fetch", "failed", FALLBACK],
  ])("reads %s (%s) as %s", (code, message, kind, shown) => {
    const refusal = refusalOf({ code, message }, { fallback: FALLBACK });
    expect(refusal).toBeInstanceOf(Refusal);
    expect(refusal).toMatchObject({ kind, message: shown, code, unauthenticated: false });
  });

  it("says not found and not allowed in the call's words when it gives them", () => {
    const words = { fallback: FALLBACK, notFound: "This account isn't available.", notAllowed: "You can't change this account." };
    expect(refusalOf({ code: "PT404", message: "x" }, words).message).toBe("This account isn't available.");
    expect(refusalOf({ code: "42501" }, words).message).toBe("You can't change this account.");
    expect(refusalOf({ code: "42501", message: "Only its owner." }, words).message).toBe("Only its owner.");
  });

  it.each([
    [{ code: "PGRST301", message: "JWT expired" }],
    [{ code: "PGRST303", message: "" }],
    [{ message: "invalid JWT" }],
    [{ code: "400", message: "exp claim timestamp check failed" }],
  ])("reads an ended session in its own words, whatever the call: %o", (error) => {
    const refusal = refusalOf(error, { fallback: FALLBACK, also: { PGRST301: "invalid" } });
    expect(refusal).toMatchObject({ kind: "ended", message: SESSION_ENDED, unauthenticated: true });
  });

  it("does not take a refused role for an ended session, though its sentence names the token", () => {
    expect(refusalOf({ code: "42501", message: "jwt has no role" }, { fallback: FALLBACK })).toMatchObject({ kind: "notAllowed", unauthenticated: false, forbidden: true });
  });

  it("marks only 42501 as forbidden", () => {
    expect(refusalOf({ code: "42501" }, { fallback: FALLBACK }).forbidden).toBe(true);
    expect(refusalOf({ code: "PT404" }, { fallback: FALLBACK }).forbidden).toBe(false);
  });

  describe("a code the call reads its own way", () => {
    it("takes the kind, and shows the database's sentence or the fallback", () => {
      const words = { fallback: FALLBACK, also: { PT409: "hasOpportunities" } };
      expect(refusalOf({ code: "PT409", message: "Archive it instead." }, words)).toMatchObject({ kind: "hasOpportunities", message: "Archive it instead.", code: "PT409" });
      expect(refusalOf({ code: "PT409" }, words)).toMatchObject({ kind: "hasOpportunities", message: FALLBACK });
    });

    it("uses the call's words when the database gives none", () => {
      const words = { fallback: FALLBACK, also: { "55000": { kind: "archived", words: "This account is archived." } } };
      expect(refusalOf({ code: "55000" }, words).message).toBe("This account is archived.");
      expect(refusalOf({ code: "55000", message: "Archived on 3 May." }, words).message).toBe("Archived on 3 May.");
    });

    it("lets the call decide the words from the database's sentence", () => {
      const words = { fallback: FALLBACK, also: { "22003": { kind: "invalid", words: () => "That number is too big." }, "23503": { kind: "invalid", words: (said: string) => `moved: ${said}` } } };
      expect(refusalOf({ code: "22003", message: "integer out of range" }, words).message).toBe("That number is too big.");
      expect(refusalOf({ code: "23503", message: "fkey" }, words).message).toBe("moved: fkey");
    });

    it("is read before the shared codes", () => {
      expect(refusalOf({ code: "PT404", message: "Gone since Tuesday." }, { fallback: FALLBACK, also: { PT404: "notFound" } }).message).toBe("Gone since Tuesday.");
      expect(refusalOf({ code: "42501", message: "x" }, { fallback: FALLBACK, also: { "42501": { kind: "notAllowed", words: () => "Only an owner of the firm can do that." } } }).message)
        .toBe("Only an owner of the firm can do that.");
    });
  });
});

describe("refusedWords", () => {
  it("gives a refusal's words", () => {
    expect(refusedWords(new Refusal("invalid", "Give a name."))).toBe("Give a name.");
    expect(refusedWords(new Refusal("hasOpportunities", "Archive it instead."))).toBe("Archive it instead.");
  });

  it("gives nothing for a plain failure, unless asked for failures too", () => {
    expect(refusedWords(new Refusal("failed", FALLBACK))).toBeUndefined();
    expect(refusedWords(new Refusal("failed", FALLBACK), true)).toBe(FALLBACK);
  });

  it("gives nothing for an ended session, so the screen's own words show", () => {
    expect(refusedWords(new Refusal("ended", SESSION_ENDED))).toBeUndefined();
    expect(refusedWords(new Refusal("ended", SESSION_ENDED), true)).toBeUndefined();
  });

  it("gives nothing for anything that is not a refusal", () => {
    expect(refusedWords(new Error("TypeError: Failed to fetch"), true)).toBeUndefined();
    expect(refusedWords(undefined)).toBeUndefined();
  });
});

describe("isRefused", () => {
  it("is true only for a refusal with words of its own", () => {
    expect(isRefused(new Refusal("confirm", "Move anyway?"))).toBe(true);
    expect(isRefused(new Refusal("failed", FALLBACK))).toBe(false);
    expect(isRefused(new Refusal("ended", SESSION_ENDED))).toBe(false);
    expect(isRefused(new Error("x"))).toBe(false);
  });
});
