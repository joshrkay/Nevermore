// Whether the PEO a document names is the one a quote request went to (ADR 0030). A PEO's legal name on its paperwork is rarely the short name a firm lists it under
// ("TriNet HR III, Inc." for TriNet), so the names are compared by their distinctive words: one name's words all among the other's. No imports, so it runs under Deno and
// Vitest alike.

/** Words that say what kind of company it is and nothing about which: never enough to match on. */
const COMMON = new Set([
  "the", "a", "an", "of", "and", "inc", "incorporated", "llc", "llp", "lp", "ltd", "co", "corp", "corporation", "company", "group", "holdings",
  "peo", "hr", "services", "solutions", "employer", "employment", "ii", "iii", "iv",
]);

const words = (name: string) => name.toLowerCase().replace(/&/g, " and ").split(/[^a-z0-9]+/).filter((w) => w !== "" && !COMMON.has(w));

export function namesSamePeo(stated: string, peoName: string): boolean {
  const a = words(stated);
  const b = words(peoName);
  if (a.length === 0 || b.length === 0) return false;
  const [shorter, longer] = a.length <= b.length ? [a, new Set(b)] : [b, new Set(a)];
  return shorter.every((w) => longer.has(w));
}
