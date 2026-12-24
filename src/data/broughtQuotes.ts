// Quotes a broker already has, put together to compare (docs/adr/0037, D-2580 on). Each file is read on its own; which files are one PEO's quote is worked out here, so a
// broker who corrects a name sees the files regrouped at once and nothing is read twice. Joining one PEO's files is read-quote-document's own rule (ADR 0030): a figure
// two files give differently is left out and both are said.

import { mergeQuoteProposals, type MergedProposal } from "../../supabase/functions/read-quote-document/merge.ts";
import type { QuoteProposal } from "../../supabase/functions/read-quote-document/proposal.ts";
import { namesSamePeo } from "../../supabase/functions/read-quote-document/peoName.ts";

/** The most files chosen at once. The database keeps the names of up to ten for a quote. */
export const MAX_BROUGHT_FILES = 10;
export const MAX_BROUGHT_FILE_BYTES = 10 * 1024 * 1024;
export const BROUGHT_FILE_TYPES = ".pdf,.docx,.xlsx,.xls,.csv";

/** A file whose figures were read, and who its quote is from, as the broker has it now. */
export interface ReadFile {
  id: number;
  name: string;
  peo: string;
  proposal: QuoteProposal;
}

/** One PEO's quote, put together from its files. */
export interface QuoteFromFiles {
  peo: string;
  files: ReadFile[];
  merged: MergedProposal;
}

const tidy = (name: string) => name.trim().replace(/\s+/g, " ");

/** The name to start a file with: a PEO on the list when the name the document gives is that PEO's ("TriNet HR III, Inc." is TriNet), else the name as given. */
export function peoNameFor(stated: string | null, listed: readonly string[]): string {
  const name = tidy(stated ?? "");
  if (name === "") return "";
  const matches = listed.filter((l) => namesSamePeo(name, l));
  return matches.length === 1 ? matches[0] : name.slice(0, 80);
}

/** The files put together by who they are from, in the order first seen. The names must be the same but for letter case: a likeness is the broker's to say. */
export function quotesFromFiles(files: readonly ReadFile[]): QuoteFromFiles[] {
  const groups = new Map<string, { peo: string; files: ReadFile[] }>();
  for (const f of files) {
    const peo = tidy(f.peo);
    if (peo === "") continue;
    const group = groups.get(peo.toLowerCase()) ?? { peo, files: [] };
    group.files.push(f);
    groups.set(peo.toLowerCase(), group);
  }
  return [...groups.values()].map((g) => ({ ...g, merged: mergeQuoteProposals(g.files.map((f) => ({ file: f.name, proposal: f.proposal })), { nameFiles: true }) }));
}
