// Ready to send (ADR 0034): one verdict per PEO, before a submission goes to it. It puts together what the last certified version already shows in
// pieces: what the PEO's profile needs to quote and isn't on file (Complete for a PEO), answers that disagree with each other (cross-checks, ADR 0033),
// and paperwork too old to underwrite from. Each is something an underwriter would send back; none of them stops a send (the advisor decides), and an
// eligibility check that isn't met stays a warning apart, as everywhere.
import type { ReviewedDocument } from "./advisor";
import type { ChamberData } from "./chamberTypes";
import { crossChecks, type CrossCheck } from "./crossChecks";
import { counted, peoCompleteness, type CertifiedIntake, type NeededItem } from "./peoCompleteness";
import type { RequirementProfile } from "./peoProfiles";
import { formatDay } from "./quoteRequests";

/** How old paperwork may be: underwriters want loss runs valued, and a submission certified, within the last 90 days. */
export const FRESH_DAYS = 90;

/** Paperwork too old to underwrite from: what it is, and why, in words. */
export interface StaleItem {
  key: string;
  label: string;
  detail: string;
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
/** Whole days from `from` to `to`, both YYYY-MM-DD. */
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
const realDay = (s: unknown): s is string => typeof s === "string" && ISO_DAY.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));

/**
 * What is too old on the certified version, as of `today` (YYYY-MM-DD): loss runs whose newest valuation is more than 90 days old (a valuation date
 * written some other way can't be dated and is never called old), an unemployment tax rate for a year before this one, and a certification
 * (`certifiedAt`, an ISO timestamp) more than 90 days old.
 */
export function staleItems(data: ChamberData, today: string, certifiedAt?: string | null): StaleItem[] {
  const items: StaleItem[] = [];
  const valued = (data.loss_history ?? []).map((y) => y.valuation_date).filter(realDay).sort().at(-1);
  if (valued && daysBetween(valued, today) > FRESH_DAYS) {
    items.push({ key: "stale.loss_runs", label: "Loss runs", detail: `Valued ${formatDay(valued)}, more than ${FRESH_DAYS} days ago. PEOs want loss runs valued within the last ${FRESH_DAYS} days.` });
  }
  const year = Number(today.slice(0, 4));
  for (const r of data.suta_rates ?? []) {
    if (r.state && typeof r.year === "number" && r.year < year) {
      items.push({ key: `stale.suta.${r.state}`, label: `Unemployment tax rate, ${r.state}`, detail: `The rate on file is for ${r.year}; send the ${year} rate notice.` });
    }
  }
  const certifiedOn = certifiedAt?.slice(0, 10);
  if (realDay(certifiedOn) && daysBetween(certifiedOn, today) > FRESH_DAYS) {
    items.push({ key: "stale.certified", label: "Certification", detail: `Certified ${formatDay(certifiedOn)}, more than ${FRESH_DAYS} days ago. PEOs may ask for a current census and answers.` });
  }
  return items;
}

export interface SendReadiness {
  /** Nothing below: the PEO has what it needs to quote, no answers disagree and nothing is out of date. */
  ready: boolean;
  /** What the PEO's profile needs to quote and the certified version doesn't hold (Complete for a PEO). */
  toQuote: NeededItem[];
  disagree: CrossCheck[];
  stale: StaleItem[];
}

/** Whether the certified version is ready to send to one PEO. What it needs only before signing never counts against sending. */
export function sendReadiness(
  intake: CertifiedIntake, documents: readonly ReviewedDocument[], profile: RequirementProfile, peoId: number | undefined, today: string, certifiedAt?: string | null,
): SendReadiness {
  const toQuote = peoCompleteness(intake, documents, profile, peoId).toQuote;
  const disagree = crossChecks(intake.data);
  const stale = staleItems(intake.data, today, certifiedAt);
  return { ready: toQuote.length + disagree.length + stale.length === 0, toQuote, disagree, stale };
}

/**
 * "Nothing to fix before sending", or "Before sending: 2 answers missing · 1 answer that doesn't agree · 1 out of date". Never "ready": the advisor
 * decides what goes, and no PEO is ranked above another.
 */
export function readinessLine(r: SendReadiness): string {
  if (r.ready) return "Nothing to fix before sending";
  const parts = [
    r.toQuote.length ? `${counted(r.toQuote)} missing` : "",
    r.disagree.length ? `${r.disagree.length} ${r.disagree.length === 1 ? "answer that doesn't agree" : "answers that don't agree"}` : "",
    r.stale.length ? `${r.stale.length} out of date` : "",
  ].filter(Boolean);
  return `Before sending: ${parts.join(" · ")}`;
}
