// What a firm says about its own contracts with PEOs and carriers (Q-1.3, docs/adr/0035, D-2530 to D-2535): the words, and the order they put a list in. It is
// the firm's word, unchecked. It orders and warns; it never hides a PEO, stops a send, or says one is better than another.

export interface FirmMarketContract {
  peoId: number;
  peoName: string;
  contracted: boolean;
  /** The code the PEO gave the firm; only with a contract. */
  partnerCode: string | null;
  /** The PEO's own tool a referral goes in first, in the firm's words. */
  referralTool: string | null;
}

/** What the firm said about one market, by its id (or its name, any case, for a record without one); undefined when it said nothing. */
export const contractWith = (contracts: readonly FirmMarketContract[], peo: { id?: number; name: string }): FirmMarketContract | undefined =>
  contracts.find((c) => (peo.id !== undefined ? c.peoId === peo.id : c.peoName.toLowerCase() === peo.name.toLowerCase()));

/** The line under a market's name; null when the firm said nothing, so a firm that never used this sees no change. */
export const contractLine = (c: FirmMarketContract | undefined): string | null =>
  !c ? null : c.contracted ? `Contracted${c.partnerCode ? ` · your code ${c.partnerCode}` : ""}` : "Not contracted";

/** Before a send to a market the firm said it has no contract with; null otherwise. A warning, never a stop. */
export const notContractedWords = (c: FirmMarketContract | undefined, name: string): string | null =>
  c && !c.contracted ? `Your firm says it has no contract with ${name}, so the firm may not be paid for it. You can still send.` : null;

/** Before a send to a market that wants the referral in its own tool; null when the firm named none. */
export const referralToolWords = (c: FirmMarketContract | undefined, name: string): string | null =>
  c?.referralTool ? `Register the referral with ${name} first: ${c.referralTool}.` : null;

/** Contracted first, then the rest, alphabetical within each. With nothing said it is plain alphabetical. */
export function contractedFirst<T>(items: readonly T[], peoOf: (item: T) => { id?: number; name: string }, contracts: readonly FirmMarketContract[]): T[] {
  const rank = (item: T) => (contractWith(contracts, peoOf(item))?.contracted ? 0 : 1);
  return [...items].sort((a, b) => rank(a) - rank(b) || peoOf(a).name.localeCompare(peoOf(b).name));
}

/**
 * The names a send starts ticked with, out of those it would tick anyway: only contracted ones once the firm has said it is contracted with any market offered
 * here, else all but those it said it isn't contracted with.
 */
export function startTicked(ticked: readonly string[], offered: readonly { id?: number; name: string }[], contracts: readonly FirmMarketContract[]): string[] {
  const said = new Map(offered.map((o) => [o.name, contractWith(contracts, o)?.contracted]));
  const any = [...said.values()].includes(true);
  return ticked.filter((name) => (any ? said.get(name) === true : said.get(name) !== false));
}
