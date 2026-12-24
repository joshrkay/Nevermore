// A PEO's answer from its bundle link's page (R-1.1, R-1.2; migration 20261225100000_bundle_link_answers.sql): a question, a quote's files, or the quote's figures, recorded
// as a received message on the quote request's thread, as receive-mail records an email, and kept by the same rules (the size cap, the file types, the scan, the bucket).
//
// It answers only while PEO_MAIL_RECEIVING is "on", the setting receive-mail obeys: both keep what a PEO wrote. Everything that can refuse an answer is asked before
// anything is recorded, because no provider will deliver this one again: the link, the text, each file's type, a scanner that answers. Logs carry ids, counts and codes only.

import { readBodyCapped } from "../_shared/body.ts";
import { readBudgetLimits } from "../_shared/ai/budget.ts";
import { cleanFileName, MAX_UPLOAD_BYTES, sha256Hex as fileSha256, SNIFF_BYTES, sniffUpload, storageKeyName, STORED_CONTENT_TYPE } from "../_shared/fileSignature.ts";
import { malwareAlert, postScanAlert, selectScanner, type ScanResult } from "../_shared/malwareScan.ts";
import { shapeQuoteProposal, type QuoteDraft } from "../read-quote-document/proposal.ts";
import { parseAddress } from "../receive-mail/inbound.ts";
import { suggestMeaning } from "../receive-mail/suggest.ts";
import { gone, json, linkHashes, TOKEN_SHAPE, type BundleLinkClient, type BundleLinkDeps } from "./handler.ts";

export const MAX_ANSWER_FILES = 5;
export const MAX_ANSWER_TEXT = 20_000;
const FORM_OVERHEAD_BYTES = 256 * 1024;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const answersOn = (deps: BundleLinkDeps) => deps.env("PEO_MAIL_RECEIVING") === "on";

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** The figures as the page's form names them, each with the words to say when it can't be taken. */
const FIGURES = [
  ["kind", "kind", "whether it is an estimate or a firm offer"],
  ["expiresOn", "expires_on", "the day the quote expires"],
  ["startOn", "start_on", "the proposed start"],
  ["oneOffFees", "one_off_fees", "the one-off fees"],
  ["workersComp", "workers_comp", "the workers' comp rates"],
  ["unemployment", "unemployment", "the unemployment tax"],
  ["medical", "medical", "the medical rates"],
] as const;

/**
 * The figures given, held to the rules a reading of a quote document is held to (shapeQuoteProposal) and so to the database's. Unlike a reading, nothing is dropped
 * without a word: a person typed these, so a figure that can't be taken is named and the answer is not recorded.
 */
export function offerOf(given: unknown): { draft: QuoteDraft } | { problem: string } {
  if (!isObject(given)) return { problem: "the figures" };
  const args: Record<string, unknown> = {};
  for (const [key, name] of FIGURES) if (given[key] !== undefined && given[key] !== null) args[name] = { value: given[key] };
  const fee = given.adminFee ?? null;
  const basis = given.adminFeeBasis ?? null;
  if (fee !== null || basis !== null) args.admin_fee = { value: { amount: fee, basis } };
  const { draft } = shapeQuoteProposal(args, []);
  for (const [key, , words] of FIGURES) {
    const sent = given[key];
    if (sent === undefined || sent === null) continue;
    const kept = draft[key];
    if (kept === undefined || (Array.isArray(sent) && (!Array.isArray(kept) || kept.length !== sent.length))) return { problem: words };
  }
  if ((fee !== null || basis !== null) && draft.adminFee === undefined) return { problem: "the admin fee and what it is charged on" };
  if (draft.kind === undefined) return { problem: "whether it is an estimate or a firm offer" };
  return { draft };
}

const TIER_WORDS = { employee_only: "employee only", employee_spouse: "employee and spouse", employee_children: "employee and children", family: "family" } as const;

/** The figures in words, under the message on the thread, so what the PEO gave is there to read whatever becomes of the draft. */
export function offerWords(d: QuoteDraft): string {
  const said = [`Quote: ${d.kind === "firm_offer" ? "firm offer" : "estimate"}`];
  if (d.adminFee !== undefined) said.push(`Admin fee: ${d.adminFeeBasis === "percent_of_payroll" ? `${d.adminFee}% of payroll` : `$${d.adminFee} per employee per month`}`);
  for (const f of d.oneOffFees ?? []) said.push(`One-off fee: ${f.name}, $${f.amount}`);
  for (const w of d.workersComp ?? []) said.push(`Workers' comp: ${w.state} ${w.class_code}, $${w.rate} per $100 of payroll`);
  for (const u of d.unemployment ?? []) said.push(`Unemployment tax: ${u.state}, ${u.charge === "peo_rate" ? `${u.rate}% of taxable wages` : "the employer's own rate"}`);
  for (const m of d.medical ?? []) said.push(`Medical: ${m.plan}, ${TIER_WORDS[m.tier]}, $${m.monthly} a month`);
  if (d.expiresOn) said.push(`Expires on: ${d.expiresOn}`);
  if (d.startOn) said.push(`Proposed start: ${d.startOn}`);
  return said.join("\n");
}

/** The code of a database or storage error, safe to log. */
const codeOf = (error: unknown): string => {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === "string" ? code.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40) || "unknown" : "unknown";
};

export async function answerLink(req: Request, db: BundleLinkClient, deps: BundleLinkDeps): Promise<Response> {
  const refuse = (status: number, error: string) => json({ error }, status);
  const wentWrong = (step: string, code: string) => {
    deps.log(`BUNDLE_LINK_FAILED step=${step} code=${code}`);
    return refuse(500, "Something went wrong and your answer may not have arrived whole. Send it again.");
  };
  if (!answersOn(deps)) return refuse(503, "Answers aren't taken on this page right now. Reply to the email the link came in.");

  const body = await readBodyCapped(req, MAX_UPLOAD_BYTES + FORM_OVERHEAD_BYTES);
  if (!body) return refuse(413, "The files are more than 20 MB together. Send fewer at a time.");
  let form: FormData;
  try {
    form = await new Response(body as Uint8Array<ArrayBuffer>, { headers: { "Content-Type": req.headers.get("Content-Type") ?? "" } }).formData();
  } catch {
    return refuse(400, "The answer couldn't be read. Try again.");
  }
  const field = (name: string) => {
    const v = form.get(name);
    return typeof v === "string" ? v.trim() : "";
  };
  const token = field("token");
  if (!TOKEN_SHAPE.test(token)) return gone();
  const answerId = field("answer_id");
  if (!UUID.test(answerId)) return refuse(400, "The answer couldn't be read. Try again.");
  const hashes = await linkHashes(token, req);
  const state = await db.rpc("bundle_link_can_answer", { ...hashes, p_answer_id: answerId });
  if (state.error) return wentWrong("can_answer", codeOf(state.error));
  const tooMany = () => refuse(429, "This link has taken many answers today. Reply to the email the link came in.");
  if (state.data === "too_many") return tooMany();
  if (state.data !== "open") return gone();

  // What was given, all of it checked before any of it is kept.
  const from = parseAddress(field("email"));
  if (!from) return refuse(422, "Give the email address the broker can answer.");
  const text = field("message");
  if (text.length > MAX_ANSWER_TEXT) return refuse(422, "That message is too long. Shorten it, or attach it as a file.");
  let draft: QuoteDraft | null = null;
  if (field("offer") !== "") {
    let given: unknown = null;
    try {
      given = JSON.parse(field("offer"));
    } catch { /* said below */ }
    const offer = offerOf(given);
    if ("problem" in offer) return refuse(422, `Check ${offer.problem}. Nothing was sent.`);
    draft = offer.draft;
  }
  const uploads = form.getAll("file").filter((f): f is File => typeof f !== "string" && f.size > 0);
  if (uploads.length > MAX_ANSWER_FILES) return refuse(422, `Attach up to ${MAX_ANSWER_FILES} files at a time.`);
  if (text === "" && draft === null && uploads.length === 0) return refuse(422, "Write a question, attach a quote or fill in its figures.");

  const files: { name: string; type: string; bytes: Uint8Array; scan: Exclude<ScanResult, { verdict: "unavailable" }> }[] = [];
  if (uploads.length > 0) {
    const choice = selectScanner(deps.env, deps.scanner);
    if (!choice.ok) {
      deps.log(`SCAN_CONFIG_MISSING: ${choice.problem}; files from bundle links are refused until it is fixed (docs/SUPABASE_SETUP.md, "Malware scanning")`);
      return refuse(503, "Files can't be taken right now. Send your answer without them, or reply to the email with them attached.");
    }
    for (const upload of uploads) {
      const name = cleanFileName(upload.name || "attachment");
      const bytes = new Uint8Array(await upload.arrayBuffer());
      if (!sniffUpload(bytes.subarray(0, SNIFF_BYTES), name).ok) return refuse(415, `${name} can't be taken: send a PDF, Word, Excel or CSV file.`);
      const scan = await choice.scanner.scan(bytes);
      if (scan.verdict === "unavailable") {
        deps.log(`BUNDLE_LINK_SCAN_UNAVAILABLE engine=${scan.engine}`);
        return refuse(503, "The files couldn't be checked for viruses just now. Try again in a minute.");
      }
      files.push({ name, type: upload.type, bytes, scan });
    }
  }

  const recorded = await db.rpc("bundle_link_answer", {
    ...hashes, p_answer_id: answerId, p_from_address: from.address, p_from_name: field("name"),
    p_body: [text, draft ? offerWords(draft) : ""].filter(Boolean).join("\n\n"), p_quote_draft: draft,
  });
  if (recorded.error) return wentWrong("answer", codeOf(recorded.error));
  const answer = recorded.data as { state?: string; duplicate?: boolean; message_id?: number; session_id?: string } | null;
  if (answer?.state === "too_many") return tooMany();
  if (answer?.state !== "recorded" || typeof answer.message_id !== "number") return gone();
  const messageId = answer.message_id;

  // What it means, for the broker to accept or dismiss: figures are a quote; anything else is read as an email's text is. An answer without a suggestion is still an answer.
  // Asked before the files are kept: a file that fails sends the PEO back to try again, and that attempt is a duplicate, which is not read.
  if (answer.duplicate !== true) {
    const read = draft
      ? { meaning: "quoted" as const }
      : text === "" ? { meaning: null } : await suggestMeaning({
        env: deps.env, fetch: deps.fetch, now: () => Date.now(), sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
        spend: async () => (await db.rpc("consume_global_ai_budget", { max_calls: readBudgetLimits(deps.env).globalPerDay })).data === true,
      }, text).catch(() => ({ meaning: null }));
    if (read.meaning) await db.rpc("record_reply_suggestion", { p_message_id: messageId, p_status: read.meaning });
  }

  // The files, as an email's are recorded and kept. Sent again under the same answer, one already settled is left as it is.
  let blocked = 0;
  for (const [i, file] of files.entries()) {
    const row = await db.rpc("record_inbound_attachment", {
      p_message_id: messageId, p_provider_attachment_id: `link-${i + 1}`, p_file_name: file.name, p_content_type: file.type, p_size_bytes: file.bytes.length, p_not_kept_reason: null,
    });
    const att = row.data as { id?: number; status?: string } | null;
    if (row.error || typeof att?.id !== "number") return wentWrong("attachment", codeOf(row.error));
    if (file.scan.verdict === "infected") blocked++;
    if (att.status !== "pending") continue;
    if (file.scan.verdict === "infected") {
      const settled = await db.rpc("finish_inbound_attachment", { p_attachment_id: att.id, p_verdict: "infected", p_signature: file.scan.signature });
      if (settled.error) return wentWrong("settle", codeOf(settled.error));
      deps.log(`MALWARE_DETECTED source=bundle-link attachment=${att.id} engine=${file.scan.engine} signature=${file.scan.signature}`);
      await postScanAlert(
        { fetch: deps.fetch, env: deps.env, log: deps.log },
        malwareAlert({ document: `mail-attachment-${att.id}`, intake: answer.session_id ?? null, signature: file.scan.signature, engine: file.scan.engine, source: "bundle-link" }),
      );
      continue;
    }
    const path = `${answer.session_id}/${messageId}/${att.id}-${storageKeyName(file.name)}`;
    const stored = await db.storage.from("peo-mail").upload(path, file.bytes, { contentType: STORED_CONTENT_TYPE, upsert: true });
    if (stored.error) return wentWrong("store", codeOf(stored.error));
    const settled = await db.rpc("finish_inbound_attachment", { p_attachment_id: att.id, p_verdict: file.scan.verdict, p_bucket: "peo-mail", p_path: path, p_sha256: await fileSha256(file.bytes) });
    if (settled.error) return wentWrong("settle", codeOf(settled.error));
  }
  return json({ state: "received", blocked });
}
