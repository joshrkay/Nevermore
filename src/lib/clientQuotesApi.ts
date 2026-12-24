import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { QUOTE_CHOICE_VERSION, quoteChoiceText, quoteChoiceWithdrawnText } from "@/data/legalWording";
import { lineOf, QUOTE_LINE_AREAS, type QuoteArea, type QuoteLine } from "@/data/lines";
import { comparedQuote, quoteShape, readBasis, type ComparedQuote } from "@/lib/quoteComparisonApi";
import type { ComparisonBasis } from "@/lib/annualTotal";

// The employer's side of their quotes (#85; 20261226090000_client_quotes.sql): where each PEO stands, the comparison the broker shared, and the quote they want. The
// database decides all of it, and answers nothing while the switch is off (client_quotes_on), so a screen that asks draws nothing.

/** A refusal, with the database's own words and code (failureWords decides what a person is shown). */
export class ClientQuotesError extends Error {
  constructor(message: string, readonly code: string | undefined) {
    super(message);
    this.name = "ClientQuotesError";
  }
}
const refused = (error: { message: string; code?: string }) => new ClientQuotesError(error.message, error.code);

const STATES = ["not_sent", "waiting", "quoted", "declined", "closed", "withdrawn"] as const;
export type MyPeoState = (typeof STATES)[number];

export interface SharedQuote { quoteRequestId: number; peoName: string; status: string; quote: ComparedQuote }
export interface SharedNote { quoteRequestId: number | null; area: QuoteArea | null; body: string }

export interface MyQuotes {
  line: QuoteLine;
  outcome: "open" | "won" | "closed";
  wonWith: string | null;
  peos: { name: string; state: MyPeoState }[];
  choice: { quoteId: number; peoName: string } | null;
  /** `payrollTaxes`: the broker's own comparison shows the payroll taxes on every total, whether or not the quote that calls for them was shared. */
  comparison: { sharedAt: string; basis: ComparisonBasis | null; payrollTaxes: boolean; columns: SharedQuote[]; notes: SharedNote[] } | null;
}

const EVERY_AREA = [...new Set(Object.values(QUOTE_LINE_AREAS).flat())] as [QuoteArea, ...QuoteArea[]];
const mineShape = z.object({
  line: z.string().nullish(),
  outcome: z.enum(["open", "won", "closed"]),
  won_with: z.string().nullable(),
  peos: z.array(z.object({ name: z.string(), state: z.enum(STATES) })),
  choice: z.object({ quote_id: z.number().int(), peo_name: z.string() }).nullable(),
  comparison: z.object({
    shared_at: z.string(),
    basis: z.unknown(),
    payroll_taxes: z.boolean().nullish(),
    columns: z.array(z.object({ quote_request_id: z.number().int(), peo_name: z.string(), status: z.string(), quote: quoteShape })),
    notes: z.array(z.object({ quote_request_id: z.number().int().nullable(), area: z.enum(EVERY_AREA).nullable(), body: z.string() })),
  }).nullable(),
});

/** What the signed-in employer may see of their own intake's quotes, or null when that is nothing. */
export async function getMyQuotes(sessionId: string): Promise<MyQuotes | null> {
  const { data, error } = await supabase.rpc("my_quotes", { p_session_id: sessionId });
  // A database without the function yet (PGRST202) has nothing for them either.
  if (error?.code === "PGRST202") return null;
  if (error) throw refused(error);
  if (data === null) return null;
  const a = mineShape.parse(data);
  return {
    line: lineOf(a.line),
    outcome: a.outcome,
    wonWith: a.won_with,
    peos: a.peos.map((p) => ({ name: p.name as string, state: p.state as MyPeoState })),
    choice: a.choice && { quoteId: a.choice.quote_id as number, peoName: a.choice.peo_name as string },
    comparison: a.comparison && {
      sharedAt: a.comparison.shared_at,
      basis: readBasis(a.comparison.basis),
      payrollTaxes: a.comparison.payroll_taxes ?? false,
      columns: a.comparison.columns.map((c) => ({ quoteRequestId: c.quote_request_id, peoName: c.peo_name, status: c.status, quote: comparedQuote(c.quote) })),
      notes: a.comparison.notes.map((n) => ({ quoteRequestId: n.quote_request_id, area: n.area, body: n.body })),
    },
  };
}

/** The employer says which quote they want, or (`want` false) takes it back, in the words they were shown. */
export async function chooseQuote(sessionId: string, quote: { id: number; peoName: string }, want: boolean): Promise<void> {
  const { error } = await supabase.rpc("choose_quote", {
    p_session_id: sessionId,
    p_quote_id: want ? quote.id : null,
    p_version: QUOTE_CHOICE_VERSION,
    p_text: want ? quoteChoiceText(quote.peoName) : quoteChoiceWithdrawnText(quote.peoName),
  });
  if (error) throw refused(error);
}

/** What the broker sees of it, on the opportunity. */
export interface ClientQuotesState {
  on: boolean;
  hasClient: boolean;
  sharedAt: string | null;
  sharedQuoteIds: number[];
  choice: { quoteRequestId: number; peoName: string; chosenAt: string } | null;
}

const stateShape = z.object({
  on: z.boolean(), has_client: z.boolean(), shared_at: z.string().nullable(), shared_quote_ids: z.array(z.number().int()),
  choice: z.object({ quote_request_id: z.number().int(), peo_name: z.string(), chosen_at: z.string() }).nullable(),
});

export async function getClientQuotesState(firmId: string, opportunityId: string): Promise<ClientQuotesState> {
  const { data, error } = await supabase.rpc("client_quotes_state", { p_firm_id: firmId, p_opportunity_id: opportunityId });
  if (error) throw refused(error);
  const a = stateShape.parse(data);
  return {
    on: a.on, hasClient: a.has_client, sharedAt: a.shared_at, sharedQuoteIds: a.shared_quote_ids,
    choice: a.choice && { quoteRequestId: a.choice.quote_request_id, peoName: a.choice.peo_name, chosenAt: a.choice.chosen_at },
  };
}

/** Shares exactly these quotes with the client, in place of what was shared before; none stops sharing. */
export async function shareQuotesWithClient(firmId: string, opportunityId: string, quoteIds: number[]): Promise<void> {
  const { error } = await supabase.rpc("share_quotes_with_client", { p_firm_id: firmId, p_opportunity_id: opportunityId, p_quote_ids: quoteIds });
  if (error) throw refused(error);
}
