import type { CensusEmployee, ChamberData } from "./chamberTypes";
import type { ChatMessage } from "./chat";
import { dedupeGreetings } from "./chat";
import type { ExtraAnswers } from "./extraAnswers";
import { employerHolds, FIELD_LABELS, type FieldKey, type FieldProvenance, type ProvenanceMap } from "./provenance";

// Two people in one intake (D-2675): an agent and their client, or two agents, each with the whole intake on screen. When the saved intake has moved on, what was saved is merged with what is on
// screen, answer by answer, against the intake both started from. Only an answer both changed, differently, needs a rule: between the client and the firm the client's stands (D-1710), and
// between two people on the same side it is a clash that somebody has to choose.

/** Everything of an intake that is saved together. */
export interface IntakeContent {
  data: ChamberData;
  provenance: ProvenanceMap;
  messages: ChatMessage[];
  chosenPeo: string | null;
  extraAnswers: ExtraAnswers;
}

export interface MergedIntake extends IntakeContent {
  /** The answers on screen that the merge changed. */
  changed: FieldKey[];
  /** What both changed differently and no rule settles, by label. `prefer` decided them here. */
  clashes: string[];
}

/** Whether two values hold the same, whatever order their keys are in (jsonb keeps none). A key that is undefined is one that isn't there. */
export function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  return [...new Set([...Object.keys(left), ...Object.keys(right)])].every((key) => sameValue(left[key], right[key]));
}

/** The census of both: rows either added, changed or removed. Null when both did something different to the same person. */
function mergeCensus(base: CensusEmployee[], mine: CensusEmployee[], theirs: CensusEmployee[]): CensusEmployee[] | null {
  const byId = (rows: CensusEmployee[]) => new Map(rows.map((row) => [row.id, row]));
  const [was, my, their] = [byId(base), byId(mine), byId(theirs)];
  const out: CensusEmployee[] = [];
  for (const id of new Set([...their.keys(), ...my.keys()])) {
    const [b, m, t] = [was.get(id), my.get(id), their.get(id)];
    if (!sameValue(m, b) && !sameValue(t, b) && !sameValue(m, t)) return null;
    const row = sameValue(m, b) ? t : m;
    if (row) out.push(row);
  }
  return out;
}

export function mergeIntake({ base, mine, theirs, asBroker, prefer = "mine" }: {
  /** The intake as saved when `mine` was last level with it. */
  base: IntakeContent;
  /** What is on screen. */
  mine: IntakeContent;
  /** The intake as saved now. */
  theirs: IntakeContent;
  /** Whether the person at this screen works the intake for the firm. */
  asBroker: boolean;
  /** Whose value a clash takes. */
  prefer?: "mine" | "theirs";
}): MergedIntake {
  const data = { ...mine.data } as Record<string, unknown>;
  const provenance: ProvenanceMap = {};
  const changed: FieldKey[] = [];
  const clashes: string[] = [];
  const value = (content: IntakeContent, key: FieldKey) => (content.data as unknown as Record<string, unknown>)[key];

  for (const key of Object.keys(FIELD_LABELS) as FieldKey[]) {
    const [b, m, t] = [value(base, key), value(mine, key), value(theirs, key)];
    const iChanged = !sameValue(m, b);
    const theyChanged = !sameValue(t, b);
    let result = m;
    let entry: FieldProvenance | undefined = mine.provenance[key];
    if (asBroker && employerHolds(theirs, key)) {
      // The database keeps the client's answer whatever the firm saves over it, so that is what the screen shows.
      result = t;
      entry = theirs.provenance[key];
    } else if (!iChanged && !theyChanged) {
      // The same answer on both: only what is known about it can differ.
      if (sameValue(entry, base.provenance[key])) entry = theirs.provenance[key];
    } else if (!iChanged || sameValue(m, t)) {
      result = t;
      // Both gave the same answer: it is the client's, who gave it too, or the firm could change it afterwards.
      const clientGaveIt = iChanged && !asBroker && entry && entry.source.kind !== "broker_entry" && theirs.provenance[key]?.source.kind === "broker_entry";
      if (!clientGaveIt) entry = theirs.provenance[key];
    } else if (theyChanged) {
      const rows = key === "census" ? mergeCensus(b as CensusEmployee[], m as CensusEmployee[], t as CensusEmployee[]) : null;
      const clientsOwn = !asBroker && theirs.provenance[key]?.source.kind === "broker_entry";
      if (rows) result = rows;
      else if (!clientsOwn) {
        clashes.push(FIELD_LABELS[key]);
        if (prefer === "theirs") {
          result = t;
          entry = theirs.provenance[key];
        }
      }
    }
    data[key] = result;
    if (entry) provenance[key] = entry;
    if (!sameValue(result, m)) changed.push(key);
  }

  const known = new Set([...base.messages, ...theirs.messages].map((message) => message.id));
  const messages = dedupeGreetings([...theirs.messages, ...mine.messages.filter((message) => !known.has(message.id))]);

  let chosenPeo = mine.chosenPeo;
  if (mine.chosenPeo === base.chosenPeo) chosenPeo = theirs.chosenPeo;
  else if (theirs.chosenPeo !== base.chosenPeo && theirs.chosenPeo !== mine.chosenPeo) {
    clashes.push("The PEO you chose");
    if (prefer === "theirs") chosenPeo = theirs.chosenPeo;
  }

  const extraAnswers: ExtraAnswers = {};
  for (const peo of new Set([...Object.keys(theirs.extraAnswers), ...Object.keys(mine.extraAnswers)])) {
    const answers: ExtraAnswers[string] = {};
    for (const key of new Set([...Object.keys(theirs.extraAnswers[peo] ?? {}), ...Object.keys(mine.extraAnswers[peo] ?? {})])) {
      const [b, m, t] = [base, mine, theirs].map((content) => content.extraAnswers[peo]?.[key]);
      let answer = sameValue(m, b) ? t : m;
      if (!sameValue(m, b) && !sameValue(t, b) && !sameValue(m, t)) {
        clashes.push((m ?? t)!.question);
        if (prefer === "theirs") answer = t;
      }
      if (answer) answers[key] = answer;
    }
    if (Object.keys(answers).length > 0) extraAnswers[peo] = answers;
  }

  return { data: data as unknown as ChamberData, provenance, messages, chosenPeo, extraAnswers, changed, clashes };
}
