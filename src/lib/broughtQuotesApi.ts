import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import type { QuoteDraft, QuoteProposal } from "../../supabase/functions/read-quote-document/proposal.ts";
import { feeAndRateFacts, type QuoteOffer } from "@/lib/advisorApi";
import { functionErrorReply } from "@/lib/functionError";
import { OPPORTUNITY_WORDS } from "@/lib/opportunityPageApi";
import { comparedQuote, quoteShape, type ComparedQuote, type ComparisonColumn } from "@/lib/quoteComparisonApi";
import { Refusal, refusalOf, type DbError } from "@/lib/refusal";

// Quotes a broker already has, kept on an opportunity to compare (docs/adr/0037; 20261224120000_brought_quotes.sql). None of them was sent for through Nevermore, so the
// opportunity needs no intake. A file is read by read-quote-document in the request that carries it and is not kept.

export interface BroughtQuote {
  id: number;
  peoName: string;
  quote: ComparedQuote;
  fileNames: string[];
  savedBy: string | null;
  savedAt: string;
}
export interface BroughtQuotes {
  /** Whether quotes can be added and changed: not on an archived account, nor once the opportunity is won or lost. */
  canChange: boolean;
  quotes: BroughtQuote[];
}

const shape = z.object({
  can_change: z.boolean(),
  quotes: z.array(quoteShape.extend({ peo_name: z.string(), file_names: z.array(z.string()), saved_by: z.string().nullable(), saved_at: z.string() })),
});

const refusal = (error: DbError, fallback: string): Refusal => refusalOf(error, { ...OPPORTUNITY_WORDS, fallback, also: { "55000": { kind: "readOnly", words: "This can't be changed right now." } } });

const LOAD_FAILED = "Couldn't load these quotes. Try again.";

export async function getBroughtQuotes(firmId: string, opportunityId: string): Promise<BroughtQuotes> {
  const { data, error } = await supabase.rpc("brought_quotes_list", { p_firm_id: firmId, p_opportunity_id: opportunityId });
  if (error) throw refusal(error, LOAD_FAILED);
  const parsed = shape.safeParse(data);
  if (!parsed.success) throw new Refusal("failed", LOAD_FAILED);
  return {
    canChange: parsed.data.can_change,
    quotes: parsed.data.quotes.map((q) => ({ id: q.id as number, peoName: q.peo_name as string, quote: comparedQuote(q), fileNames: q.file_names as string[], savedBy: q.saved_by, savedAt: q.saved_at as string })),
  };
}

/** These quotes as columns of the comparison. */
export const broughtColumns = (quotes: readonly BroughtQuote[]): ComparisonColumn[] =>
  quotes.map((q) => ({ quoteRequestId: null, broughtId: q.id, peoName: q.peoName, status: "quoted", quote: q.quote }));

/** A saved quote as the form starts from it. An area the quote leaves out stays left out. */
export const offerOf = (q: ComparedQuote): Partial<QuoteOffer> => ({
  kind: q.kind, receivedOn: q.receivedOn, expiresOn: q.expiresOn, startOn: q.proposedStartOn, adminFee: q.adminFee, adminFeeBasis: q.adminFeeBasis, oneOffFees: q.oneOffFees,
  workersComp: q.workersComp && q.workersComp.map((w) => ({ state: w.state, class_code: w.classCode, rate: w.rate })),
  unemployment: q.unemployment as QuoteOffer["unemployment"], medical: q.medical as QuoteOffer["medical"], note: q.note,
  annualPremium: q.annualPremium, experienceMod: q.experienceMod, minimumPremium: q.minimumPremium,
  feeIncludes: q.feeIncludes, medicalRatesAre: q.medicalRatesAre,
});

/** Keeps a quote on the opportunity, in place of the one from the same PEO if there is one. */
export async function saveBroughtQuote(firmId: string, opportunityId: string, peoName: string, offer: QuoteOffer, fileNames: readonly string[] = []): Promise<void> {
  const { error } = await supabase.rpc("save_brought_quote", {
    p_firm_id: firmId, p_opportunity_id: opportunityId, p_peo_name: peoName, p_kind: offer.kind,
    p_received_on: offer.receivedOn ?? null, p_expires_on: offer.expiresOn ?? null, p_start_on: offer.startOn ?? null,
    p_admin_fee: offer.adminFee ?? null, p_admin_fee_basis: offer.adminFeeBasis ?? null, p_one_off_fees: offer.oneOffFees ?? null, p_workers_comp: offer.workersComp ?? null,
    p_unemployment: offer.unemployment ?? null, p_medical: offer.medical ?? null, p_note: offer.note ?? null,
    p_annual_premium: offer.annualPremium ?? null, p_experience_mod: offer.experienceMod ?? null, p_minimum_premium: offer.minimumPremium ?? null, p_file_names: [...fileNames],
    ...feeAndRateFacts(offer),
  });
  if (error) throw refusal(error, "The quote wasn't saved. Try again.");
}

export async function removeBroughtQuote(firmId: string, opportunityId: string, id: number): Promise<void> {
  const { error } = await supabase.rpc("remove_brought_quote", { p_firm_id: firmId, p_opportunity_id: opportunityId, p_id: id });
  if (error) throw refusal(error, "The quote wasn't removed. Try again.");
}

/** What reading one file came to. Only `proposed` has figures. */
export interface QuoteFileReading {
  status: "proposed" | "nothing_found" | "not_a_quote" | "unavailable" | "too_large" | "encrypted" | "unreadable" | "unsupported" | "failed" | "no_data";
  proposal: QuoteProposal;
  /** The PEO the document names, as it names it. */
  peoNamed: string | null;
}

/** Reads one file of a quote the broker already has. It spends one of the day's document readings; the file is not kept. */
export async function readQuoteFile(firmId: string, opportunityId: string, file: File): Promise<QuoteFileReading> {
  const form = new FormData();
  form.append("firm_id", firmId);
  form.append("opportunity_id", opportunityId);
  form.append("file", file, file.name);
  const { data, error } = await supabase.functions.invoke("read-quote-document", { body: form });
  if (error) {
    const { reason } = await functionErrorReply(error as { context?: unknown });
    throw new Refusal("failed", reason ?? "Couldn't read the file. Try again.");
  }
  const d = data as { status: QuoteFileReading["status"]; proposal: { draft: QuoteDraft; sources: QuoteProposal["sources"] }; about?: { peo_name: string | null } };
  return { status: d.status, proposal: d.proposal, peoNamed: d.about?.peo_name ?? null };
}
