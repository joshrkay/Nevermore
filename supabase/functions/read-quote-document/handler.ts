// The request handler for read-quote-document (story N-2.3), with everything it touches passed in. index.ts wires in Deno, the real Supabase client and the file reader
// (document-extract/read.ts, which needs Deno-only imports); the tests wire in fakes. No remote imports, so it runs under Deno and Vitest alike.
//
// Reads the document a quote names (the mail attachment of quotes.document_attachment_id, D-730), or several files of one quote request's mail read together as one quote
// (ADR 0030), and proposes its figures in the shape record_quote takes. It is only a
// proposal: nothing is stored here, and nothing becomes the quote until the broker confirms through record_quote. Everything runs as the calling agent, so row security
// decides whether they may see the quote and the stored file.
//
// It also reads one file sent with the request itself (ADR 0037): a quote the broker already has, for an opportunity that may have no intake and no quote request. That file
// is read in memory and dropped, never stored; the answer adds what the file is and the PEO it names, and the browser puts the files of one PEO together.

import { refusalError, retryLater } from "../document-extract/ask.ts";
import { buildPromptText, MAX_EXTRACT_BYTES, type TextSection } from "../document-extract/parse.ts";
import type { AskModel, Outcome } from "../document-extract/read.ts";
import { checkAiBudget } from "../_shared/ai/budget.ts";
import { readBodyCapped, readJsonCapped } from "../_shared/body.ts";
import { cleanFileName, SNIFF_BYTES, sniffUpload } from "../_shared/fileSignature.ts";
import { UUID } from "../_shared/uuid.ts";
import { aiError, type AiErrorReply } from "../_shared/ai/errors.ts";
import { callModel, failureLogLine, failureResponse, unexpectedErrorLine, type ModelDeps, type ModelFailureKind } from "../_shared/ai/model.ts";
import { selectAdapter } from "../_shared/ai/providers.ts";
import { PROPOSE_TOOL, SYSTEM_PROMPT } from "./prompt.ts";
import { mergeQuoteProposals, type FileReading } from "./merge.ts";
import { namesSamePeo } from "./peoName.ts";
import { shapeAbout, shapeQuoteProposal, type DocumentAbout, type QuoteProposal } from "./proposal.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
  "Access-Control-Expose-Headers": "X-Request-Id",
};

/** The body is `{ "quote_id": 7 }`; it is read no further than this. */
const MAX_REQUEST_BYTES = 4 * 1024;

/** A file sent with the request: the file, and room for the form around it. */
const MAX_UPLOAD_REQUEST_BYTES = MAX_EXTRACT_BYTES + 16 * 1024;

type Adapter = Extract<ReturnType<typeof selectAdapter>, { ok: true }>["adapter"];
type DbError = { message?: string; code?: string } | null;
type Row = Record<string, unknown>;

/** The parts of the Supabase client this function uses. */
export interface QuoteReadClient {
  auth: { getUser: () => PromiseLike<{ data: { user: { id: string } | null } }> };
  rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: DbError }>;
  from: (table: string) => {
    select: (columns: string) => { eq: (column: string, value: number) => { maybeSingle: () => PromiseLike<{ data: Row | null; error: DbError }> } };
  };
  storage: { from: (bucket: string) => { download: (path: string) => PromiseLike<{ data: Blob | null; error: unknown }> } };
}

export interface QuoteReadDeps extends Pick<ModelDeps, "fetch" | "sleep" | "now"> {
  env: (name: string) => string | undefined;
  createClient: (url: string, key: string, options?: { global?: { headers: Record<string, string> } }) => QuoteReadClient;
  /** document-extract's readDocument: turns a stored file into text sections, asking the model about the text. */
  readDocument: (bytes: Uint8Array, fileName: string, ask: AskModel) => Promise<Outcome>;
  logError: (line: string) => void;
  newRequestId: () => string;
}

/** The fence's own tag, in any spacing or case, with or without its closing bracket: removed from the document so it can never close the fence and speak. */
const FENCE_TAG = /<\s*\/?\s*quote_document[^>]*>?/gi;

const isObject = (v: unknown): v is Row => typeof v === "object" && v !== null && !Array.isArray(v);

const replyWith = (requestId: string) => (body: Record<string, unknown>, status: number) =>
  new Response(JSON.stringify({ ...body, request_id: requestId }), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json", "X-Request-Id": requestId },
  });

export async function handleReadQuoteDocument(req: Request, deps: QuoteReadDeps): Promise<Response> {
  const requestId = deps.newRequestId();
  try {
    return await handle(req, deps, requestId);
  } catch (e) {
    // The class only: an error's message can quote the document.
    deps.logError(unexpectedErrorLine(requestId, e));
    const internal = aiError("internal");
    return replyWith(requestId)({ error: internal.message, code: internal.code }, internal.status);
  }
}

async function handle(req: Request, deps: QuoteReadDeps, requestId: string): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  const reply = replyWith(requestId);

  const refuse = (e: AiErrorReply) => reply({ error: e.message, code: e.code }, e.status);

  if (req.method !== "POST") return refuse(aiError("bad_request", { status: 405, message: "Method not allowed" }));

  const supabaseUrl = deps.env("SUPABASE_URL")!;
  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return refuse(aiError("unauthorized"));
  const supabase = deps.createClient(supabaseUrl, deps.env("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: authHeader } } });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return refuse(aiError("unauthorized"));
  /** Reads one file's bytes with the model: how the reading went, the figures it proposes and what the file is, or why it couldn't be read just now. */
  const readBytes = async (bytes: Uint8Array, name: string, adapter: Adapter): Promise<{ outcome: Outcome; proposal: QuoteProposal; about: DocumentAbout } | { refusal: AiErrorReply }> => {
    let proposal: QuoteProposal = { draft: {}, sources: {} };
    let about: DocumentAbout = { isQuote: null, peoName: null };
    let failed: ModelFailureKind | null = null;
    const ask: AskModel = async (sections: TextSection[]) => {
      // The one budget every AI call shares: the caller's quota, their address's, and the daily ceiling for everyone. Each file read is one call.
      const budget = await checkAiBudget({ headers: req.headers, env: deps.env, user: supabase, createAdmin: (key) => deps.createClient(supabaseUrl, key), log: deps.logError });
      if (!budget.allowed) throw refusalError(budget);
      const result = await callModel(adapter, { system: SYSTEM_PROMPT, user: `<quote_document>\n${buildPromptText(sections.map((x) => ({ ...x, text: x.text.replace(FENCE_TAG, "[tag removed]") })))}\n</quote_document>` }, { fetch: deps.fetch, sleep: deps.sleep, now: deps.now, timeoutMs: 30_000 });
      if (result.ok) {
        proposal = shapeQuoteProposal(result.args, sections.map((s) => s.label));
        about = shapeAbout(result.args);
      } else {
        // Fixed fields only: a provider's response can echo the document's text.
        deps.logError(failureLogLine({ requestId, provider: adapter.name, result }));
        failed = result.kind;
      }
      return [];
    };
    let outcome: Outcome;
    try {
      outcome = await deps.readDocument(bytes, name, ask);
    } catch (e) {
      // A budget refusal is not the document's fault: say when to come back.
      const later = retryLater(e);
      if (later) return { refusal: aiError(later.code, { status: later.status, message: later.message }) };
      throw e;
    }
    if (failed) {
      const f = failureResponse(failed);
      return { refusal: aiError(f.code, { status: f.status, message: f.message }) };
    }
    return { outcome, proposal, about };
  };

  const sent = (req.headers.get("Content-Type") ?? "").toLowerCase().startsWith("multipart/form-data") ? await sentFile(req, supabase) : null;
  if (sent && !sent.ok) return reply(sent.body, sent.status);
  if (sent?.ok) {
    const chosen = selectAdapter(deps.env, PROPOSE_TOOL, { maxTokens: 4096 });
    if (!chosen.ok) {
      deps.logError(`AI_CONFIG_MISSING: ${chosen.problem}`);
      return reply({ status: "unavailable", proposal: emptyProposal(false), about: { is_quote: null, peo_name: null } }, 200);
    }
    const read = await readBytes(sent.bytes, sent.name, chosen.adapter);
    if ("refusal" in read) return refuse(read.refusal);
    const { outcome, proposal, about } = read;
    const status = outcome.status !== "extracted" ? outcome.status : about.isQuote === false ? "not_a_quote" : Object.keys(proposal.draft).length > 0 ? "proposed" : "nothing_found";
    return reply({
      status, ...(outcome.message ? { message: outcome.message } : {}),
      // Of a file that is no quote nothing is proposed, as when several are read together (ADR 0030).
      proposal: status === "proposed" ? proposal : emptyProposal(false),
      about: { is_quote: about.isQuote, peo_name: about.peoName },
    }, 200);
  }

  const body = await readJsonCapped(req, MAX_REQUEST_BYTES);
  if (!body.ok) {
    return refuse(body.reason === "too_large"
      ? aiError("bad_request", { status: 413, message: `The request body must be at most ${MAX_REQUEST_BYTES} bytes.` })
      : aiError("bad_request", { message: "The request body must be JSON." }));
  }
  // Which files: the one document a quote names (`quote_id`), or up to five files of one quote request's own mail read together as one quote (`quote_request_id` and
  // `attachment_ids`, ADR 0030).
  const which = await chooseFiles(body.value, supabase);
  if (!which.ok) return reply(which.body, which.status);
  const files = which.files;

  // With no model set up nothing is proposed, and nothing else changes: no file is even fetched.
  const chosen = selectAdapter(deps.env, PROPOSE_TOOL, { maxTokens: 4096 });
  if (!chosen.ok) {
    deps.logError(`AI_CONFIG_MISSING: ${chosen.problem}`);
    return reply({ status: "unavailable", proposal: emptyProposal(which.several), ...(which.several ? { files: [] } : {}) }, 200);
  }

  /** What reading one file came to: its outcome for the answer, its figures when it is this quote's, or why it couldn't be read just now. */
  type FileRead = { outcome: FileOutcome; reading?: FileReading; refusal?: AiErrorReply };
  const readOne = async (file: Row): Promise<FileRead> => {
    const name = String(file.file_name);
    const said = (status: string, more: Partial<FileOutcome> = {}): FileOutcome => ({ attachment_id: Number(file.id), file_name: name, status, ...more });
    const couldNot = (refusal: AiErrorReply): FileRead => ({ outcome: said("failed"), refusal });
    if (Number(file.size_bytes ?? 0) > MAX_EXTRACT_BYTES) return { outcome: said("too_large") };
    const { data: blob } = await supabase.storage.from(String(file.storage_bucket)).download(String(file.storage_path));
    if (!blob) {
      deps.logError(`QUOTE_FILE_DOWNLOAD_FAILED request=${requestId} attachment=${Number(file.id)}`);
      return couldNot(aiError("internal", { message: "The file couldn't be opened just now. Try again." }));
    }
    const read = await readBytes(new Uint8Array(await blob.arrayBuffer()), name, chosen.adapter);
    if ("refusal" in read) return couldNot(read.refusal);
    const { outcome, proposal, about } = read;
    // Of several files, one that is not a quote, or is another PEO's, is said and kept out of this quote: its figures are not this PEO's (ADR 0030).
    if (which.several && outcome.status === "extracted" && about.isQuote === false) return { outcome: said("not_a_quote") };
    if (which.several && outcome.status === "extracted" && about.peoName !== null && !namesSamePeo(about.peoName, which.peoName)) {
      return { outcome: said("another_peo", { peo_named: about.peoName }) };
    }
    return {
      outcome: said(outcome.status, outcome.message ? { message: outcome.message } : {}),
      ...(outcome.status === "extracted" ? { reading: { file: name, proposal } } : {}),
    };
  };

  const reads = await inOrder(files, FILES_AT_ONCE, readOne);
  // A file that couldn't be read just now doesn't throw away what the others gave: their share of the day's budget is spent. It is said as "failed" beside them. Only when
  // the model answered for no file at all is the whole request refused, with the reason and when to come back.
  const refusal = reads.find((r) => r.refusal)?.refusal;
  if (refusal && !reads.some((r) => r.reading || ANSWERED.has(r.outcome.status))) return refuse(refusal);
  const readings = reads.flatMap((r) => (r.reading ? [r.reading] : []));
  const outcomes = reads.map((r) => r.outcome);

  const merged = mergeQuoteProposals(readings, { nameFiles: which.several });
  const found = Object.keys(merged.draft).length > 0 || merged.conflicts.length > 0;
  if (!which.several) {
    // One document, answered as it always was: its proposal, or why it could not be read.
    const only = outcomes[0];
    const proposal = { draft: merged.draft, sources: merged.sources };
    if (only.status === "extracted") return reply({ status: found ? "proposed" : "nothing_found", proposal }, 200);
    return reply({ status: only.status, ...(only.message ? { message: only.message } : {}), proposal }, 200);
  }
  return reply({ status: found ? "proposed" : "nothing_found", proposal: merged, files: outcomes }, 200);
}

type Sent = { ok: true; name: string; bytes: Uint8Array } | { ok: false; status: number; body: Record<string, unknown> };

/**
 * The file sent with the request (`file`, with the `firm_id` and `opportunity_id` it is for). The database says first whether the caller may put quotes on that opportunity
 * (brought_quotes_list), so nobody else spends a reading here; and the bytes must be what the file's name says, as every other upload's must (E-4.1).
 */
async function sentFile(req: Request, supabase: QuoteReadClient): Promise<Sent> {
  const no = (e: AiErrorReply, code: string = e.code): Sent => ({ ok: false, status: e.status, body: { error: e.message, code } });
  const contentType = req.headers.get("Content-Type")!;
  const raw = await readBodyCapped(req, MAX_UPLOAD_REQUEST_BYTES);
  if (raw === null) return no(aiError("bad_request", { status: 413, message: "The file is over 10 MB." }), "too_large");
  const form = await new Response(raw, { headers: { "Content-Type": contentType } }).formData().catch(() => null);
  const file = form?.get("file");
  const firmId = form?.get("firm_id");
  const opportunityId = form?.get("opportunity_id");
  if (!file || typeof file === "string" || typeof firmId !== "string" || !UUID.test(firmId) || typeof opportunityId !== "string" || !UUID.test(opportunityId)) {
    return no(aiError("bad_request", { message: "file, firm_id and opportunity_id are required" }));
  }
  const { data, error } = await supabase.rpc("brought_quotes_list", { p_firm_id: firmId, p_opportunity_id: opportunityId });
  if (error || !isObject(data)) return no(aiError("not_found"));
  if (data.can_change !== true) return no(aiError("bad_request", { status: 409, message: "This opportunity takes no more quotes." }), "closed");
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.length > MAX_EXTRACT_BYTES) return no(aiError("bad_request", { status: 413, message: "The file is over 10 MB." }), "too_large");
  const name = cleanFileName(file.name);
  if (!sniffUpload(bytes.subarray(0, SNIFF_BYTES), name).ok) return no(aiError("bad_request", { status: 415, message: "Only a PDF, Word, Excel or CSV file can be read." }), "unsupported");
  return { ok: true, name, bytes };
}

interface FileOutcome {
  attachment_id: number;
  file_name: string;
  status: string;
  message?: string;
  peo_named?: string;
}

/** The outcomes that only an answer from the model gives a file whose figures are left out. */
const ANSWERED = new Set(["not_a_quote", "another_peo"]);

/** Runs `work` over every item, at most `atOnce` at a time, answering in the items' own order whichever finishes first. */
async function inOrder<T, R>(items: readonly T[], atOnce: number, work: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await work(items[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(atOnce, items.length) }, worker));
  return results;
}

const emptyProposal = (several: boolean) => (several ? { draft: {}, sources: {}, conflicts: [] } : { draft: {}, sources: {} });

/** At most this many files are read together: each is one call of the AI budget and up to 30 seconds of the model's time. */
export const MAX_FILES = 5;

/**
 * Files read at the same time. One after another, five slow files could outlast the function's own time limit and answer nothing; all five at once could hold five 10 MB
 * files in its memory.
 */
const FILES_AT_ONCE = 3;

const FILE_COLUMNS = "id, message_id, file_name, status, storage_bucket, storage_path, size_bytes";

const positiveId = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 1;

type Chosen = { ok: true; files: Row[]; several: boolean; peoName: string } | { ok: false; status: number; body: Record<string, unknown> };

/**
 * The files to read, every one checked before any is downloaded: shown to the caller (row security), on the named quote request's own mail (never another PEO's or held
 * mail), and stored, which is scanned clean.
 */
async function chooseFiles(body: unknown, supabase: QuoteReadClient): Promise<Chosen> {
  const bad = (message: string): Chosen => {
    const e = aiError("bad_request", { message });
    return { ok: false, status: e.status, body: { error: e.message, code: e.code } };
  };
  const notReadable: Chosen = { ok: false, status: 409, body: { error: "A file can't be read: it was not kept, or is still being checked.", code: "not_readable" } };
  const isReadable = (file: Row | null) => !!file && file.status === "stored" && typeof file.storage_bucket === "string" && typeof file.storage_path === "string";
  if (!isObject(body)) return bad("quote_id is required");

  if (body.quote_request_id !== undefined || body.attachment_ids !== undefined) {
    const quoteRequestId = body.quote_request_id;
    const ids = body.attachment_ids;
    if (!positiveId(quoteRequestId)) return bad("quote_request_id must be a positive whole number");
    if (!Array.isArray(ids) || ids.length < 1 || ids.length > MAX_FILES || !ids.every(positiveId) || new Set(ids).size !== ids.length) {
      return bad(`attachment_ids must name between 1 and ${MAX_FILES} different files`);
    }
    const { data: request } = await supabase.from("quote_requests").select("id, peo_name").eq("id", quoteRequestId).maybeSingle();
    if (!request) {
      const e = aiError("not_found");
      return { ok: false, status: e.status, body: { error: e.message, code: e.code } };
    }
    const files: Row[] = [];
    for (const id of ids) {
      const { data: file } = await supabase.from("quote_request_message_attachments").select(FILE_COLUMNS).eq("id", id).maybeSingle();
      const { data: message } = file ? await supabase.from("quote_request_messages").select("id, quote_request_id").eq("id", Number(file.message_id)).maybeSingle() : { data: null };
      if (!file || !message || Number(message.quote_request_id) !== quoteRequestId) {
        return { ok: false, status: 422, body: { error: "A file isn't on this quote request's own emails.", code: "not_on_this_quote_request" } };
      }
      files.push(file);
    }
    if (!files.every(isReadable)) return notReadable;
    return { ok: true, files, several: true, peoName: String(request.peo_name ?? "") };
  }

  const quoteId = body.quote_id;
  if (!positiveId(quoteId)) return bad("quote_id is required");
  const { data: quote } = await supabase.from("quotes").select("id, document_attachment_id").eq("id", quoteId).maybeSingle();
  if (!quote) {
    const e = aiError("not_found");
    return { ok: false, status: e.status, body: { error: e.message, code: e.code } };
  }
  if (quote.document_attachment_id === null) return { ok: false, status: 422, body: { error: "This quote has no document to read.", code: "no_document" } };
  const { data: file } = await supabase.from("quote_request_message_attachments").select(FILE_COLUMNS).eq("id", Number(quote.document_attachment_id)).maybeSingle();
  if (!isReadable(file)) return { ok: false, status: 409, body: { error: "The quote's document can't be read: it was not kept, or is still being checked.", code: "not_readable" } };
  return { ok: true, files: [file!], several: false, peoName: "" };
}
