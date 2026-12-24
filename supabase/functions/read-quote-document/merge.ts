// One quote from several files (ADR 0030). A PEO can send its quote in more than one document: a proposal with the fee, a rate sheet with the medical plans, a workers' comp
// schedule. Each file is read on its own (shapeQuoteProposal), and this joins the readings into the one proposal the Record the quote form takes. Where two files give the same
// figure differently, nothing is chosen: the figure (or the one line) is left out and both values are said, with where each was read, so the broker decides. Pure, with no
// imports beyond types, so it runs under Deno and Vitest alike.

import type { FigureKey, QuoteDraft, QuoteProposal } from "./proposal.ts";

/** One file's reading: the file's name and what was proposed from it. */
export interface FileReading {
  file: string;
  proposal: QuoteProposal;
}

/** Two or more files that gave one figure, or one line of a cost area, differently. `line` names the line ("CA 8810", "Gold PPO, family"); null for a figure that is not a list. */
export interface QuoteConflict {
  figure: FigureKey;
  line: string | null;
  /** Each different value once, in the order the files were given, with where it was read. A single figure's value is its part of the draft (`{ startOn }`); a line's is the line. */
  values: { value: unknown; source: string }[];
}

export interface MergedProposal extends QuoteProposal {
  conflicts: QuoteConflict[];
}

type Line = Record<string, unknown>;
type LineArea = "oneOffFees" | "workersComp" | "unemployment" | "medical";

/** The single figures, each with the draft keys it is made of (the fee and its basis are one figure, D-723), in the order the form shows them. */
const SINGLE: { figure: Exclude<FigureKey, LineArea>; keys: (keyof QuoteDraft)[] }[] = [
  { figure: "kind", keys: ["kind"] },
  { figure: "receivedOn", keys: ["receivedOn"] },
  { figure: "expiresOn", keys: ["expiresOn"] },
  { figure: "startOn", keys: ["startOn"] },
  { figure: "adminFee", keys: ["adminFee", "adminFeeBasis"] },
  { figure: "feeIncludes", keys: ["feeIncludes"] },
  { figure: "medicalRatesAre", keys: ["medicalRatesAre"] },
];

/** The cost areas that are lists: what makes two lines the same line (shapeQuoteProposal's rule), how the line is named, and at most how many lines the database takes. */
const AREAS: { figure: LineArea; key: (l: Line) => string; name: (l: Line) => string; max: number }[] = [
  { figure: "oneOffFees", key: (l) => String(l.name).toLowerCase(), name: (l) => String(l.name), max: 20 },
  { figure: "workersComp", key: (l) => `${l.state}|${String(l.class_code).toLowerCase()}`, name: (l) => `${l.state} ${l.class_code}`, max: 200 },
  { figure: "unemployment", key: (l) => String(l.state), name: (l) => String(l.state), max: 51 },
  { figure: "medical", key: (l) => `${String(l.plan).toLowerCase()}|${l.tier}`, name: (l) => `${l.plan}, ${String(l.tier).replace(/_/g, " ")}`, max: 200 },
];

/** Where a figure was read: the page alone when there is one file (as before), else the file and the page. */
const sourceIn = (r: FileReading, figure: FigureKey, several: boolean) => {
  const page = r.proposal.sources[figure];
  if (!several) return page ?? null;
  return page ? `${r.file}, ${page}` : r.file;
};

/** A line's value apart from the words that name it, so "Gold PPO" and "gold ppo" at the same rate are one line, and at another rate are a disagreement. */
const valueOf = (l: Line) => JSON.stringify(Object.keys(l).filter((k) => k !== "name" && k !== "plan").sort().map((k) => [k, l[k]]));

/** `nameFiles`: say the file beside each page. By default only when there is more than one reading; a read of several files of which one could be read still names it. */
export function mergeQuoteProposals(readings: readonly FileReading[], { nameFiles = readings.length > 1 }: { nameFiles?: boolean } = {}): MergedProposal {
  const several = nameFiles;
  const draft: QuoteDraft = {};
  const sources: QuoteProposal["sources"] = {};
  const conflicts: QuoteConflict[] = [];
  const set = (part: Partial<QuoteDraft>) => Object.assign(draft, part);

  for (const { figure, keys } of SINGLE) {
    const given: { value: Partial<QuoteDraft>; source: string | null }[] = [];
    for (const r of readings) {
      if (r.proposal.draft[keys[0]] === undefined) continue;
      const value = Object.fromEntries(keys.filter((k) => r.proposal.draft[k] !== undefined).map((k) => [k, r.proposal.draft[k]])) as Partial<QuoteDraft>;
      given.push({ value, source: sourceIn(r, figure, several) });
    }
    if (given.length === 0) continue;
    const distinct = given.filter((g, i) => given.findIndex((h) => JSON.stringify(h.value) === JSON.stringify(g.value)) === i);
    if (distinct.length === 1) {
      set(given[0].value);
      if (given[0].source) sources[figure] = given[0].source;
    } else {
      conflicts.push({ figure, line: null, values: distinct.map((d) => ({ value: d.value, source: d.source ?? "" })) });
    }
  }

  for (const area of AREAS) {
    // Every line by what names it, in the order first seen, with each different version of it and where each was read. Only a file a kept line came from is named.
    const byKey = new Map<string, { versions: { line: Line; source: string }[] }>();
    for (const r of readings) {
      const lines = r.proposal.draft[area.figure] as Line[] | undefined;
      if (!lines || lines.length === 0) continue;
      const source = sourceIn(r, area.figure, several);
      for (const line of lines) {
        const entry = byKey.get(area.key(line)) ?? { versions: [] };
        byKey.set(area.key(line), entry);
        if (!entry.versions.some((v) => valueOf(v.line) === valueOf(line))) entry.versions.push({ line, source: source ?? "" });
      }
    }
    const kept: Line[] = [];
    const from: string[] = [];
    for (const { versions } of byKey.values()) {
      if (versions.length === 1) {
        if (kept.length >= area.max) continue;
        kept.push(versions[0].line);
        if (versions[0].source && !from.includes(versions[0].source)) from.push(versions[0].source);
      } else {
        conflicts.push({ figure: area.figure, line: area.name(versions[0].line), values: versions.map((v) => ({ value: v.line, source: v.source })) });
      }
    }
    // An area with no line left is left out, never an empty list (D-721).
    if (kept.length === 0) continue;
    set({ [area.figure]: kept } as Partial<QuoteDraft>);
    if (from.length > 0) sources[area.figure] = from.join("; ");
  }

  return { draft, sources, conflicts };
}
