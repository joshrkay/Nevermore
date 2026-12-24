// Which answers the PEOs in play need (K-5.2): what Lenore asks about right after the required answers, so an employer is
// asked first for what the PEOs it could go to will quote on. Field names only, read from the published requirement
// profiles; nothing here ranks a PEO, and nothing here is asked that wasn't before: only the order changes.
import type { ChamberData } from "./chamberTypes";
import { findPeo, fitOutcome, listedPeos, peoFit, type PeoRecord } from "./peoCatalog";
import type { FieldKey } from "./provenance";
import { INTAKE_FIELDS } from "../../supabase/functions/_shared/intakeSchema.ts";

const RANK = new Map(INTAKE_FIELDS.map((f) => [f.key, f.rank]));

/**
 * The PEOs whose needs decide the order: the one the employer chose, when its profile is published, else every listed
 * PEO with a published profile whose checks the employer doesn't already fail. A check that can't be told yet keeps
 * the PEO in.
 */
export function candidatePeos(data: ChamberData, catalog: readonly PeoRecord[], chosenPeo: string | null, today: string): PeoRecord[] {
  const chosen = chosenPeo ? findPeo(catalog, chosenPeo) : undefined;
  if (chosen?.profile) return [chosen];
  return listedPeos(catalog).filter((p) => p.profile && fitOutcome(peoFit(data, p, today)) !== "does_not_meet");
}

/** The answers the candidates need to quote, the one most of them need first; a tie keeps the intake's own order. */
export function neededFirst(data: ChamberData, catalog: readonly PeoRecord[], chosenPeo: string | null, today: string): FieldKey[] {
  const count = new Map<FieldKey, number>();
  for (const peo of candidatePeos(data, catalog, chosenPeo, today)) {
    for (const field of new Set(peo.profile!.neededToQuote)) if (RANK.has(field)) count.set(field, (count.get(field) ?? 0) + 1);
  }
  return [...count.keys()].sort((a, b) => count.get(b)! - count.get(a)! || RANK.get(a)! - RANK.get(b)!);
}
