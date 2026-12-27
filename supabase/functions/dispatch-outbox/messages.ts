// Builds the outbox's emails from a row's payload: the two submission emails, an advisor's request for
// information, and the reminder before an idle draft closes. No imports, so it runs under Deno (the edge
// function) and under Vitest alike.
//
// Payloads are read through the parsers below, which keep only the named fields: anything else a
// row carries is never rendered, so these emails cannot pick up census, payroll or document
// content by accident. Every value is prospect-entered text (or, for a request, an advisor's): it is
// flattened to one line (a request's message keeps its line breaks), capped, and HTML-escaped before it
// reaches a message.

export type OutboxKind = "advisor_notification" | "prospect_confirmation" | "information_request" | "draft_expiry_reminder" | "peo_mail_arrived" | "member_left" | "firm_closing" | "export_alert" | "lead_from_link" | "firm_waiting" | "firm_decision" | "market_request" | "market_answer" | "daily_summary" | "mailbox_reminder" | "peo_request" | "client_packet_sent" | "client_quotes_ready";

export interface AdvisorNotification {
  /** The intake's File ID. Named `reference` in the queued payload, which rows already queued keep. */
  reference: string;
  companyName: string | null;
  /** The profile's contact name; only the fallback for the signer on alerts queued before `signer_name` existed. */
  contactName: string | null;
  /** The signed-in account's own address. */
  contactEmail: string | null;
  contactPhone: string | null;
  /** Who certified, and in what role. */
  signerName: string | null;
  signerTitle: string | null;
  /** A whole number, or null when the intake did not state one. */
  employeeCount: number | null;
  /** A two-letter state code. */
  hqState: string | null;
  /** When the database recorded the certification, as `YYYY-MM-DDTHH:MM:SSZ` (UTC). */
  certifiedAt: string | null;
  /** The intake was certified again after its answers changed. */
  resubmission: boolean;
}

/** The notice that a person at a PEO wrote on a quote request's thread (public.queue_peo_mail_alert). Nothing of the message. */
export interface PeoMailArrived {
  /** The intake's File ID. */
  reference: string;
  companyName: string | null;
  /** The PEO the quote request is with. */
  peoName: string;
}

/** The notice to a firm's owners that a member left (public.leave_firm): who, from which firm, and when. Nothing else is read. */
export interface MemberLeft {
  /** The address of the person who left. */
  memberEmail: string;
  firmName: string;
  /** When their membership ended, as `YYYY-MM-DDTHH:MM:SSZ` (UTC). */
  leftAt: string;
}

/** The notice to a firm's owners that an owner asked to close the firm, or withdrew the request (public.request_firm_closure, withdraw_firm_closure). */
export interface FirmClosing {
  event: "asked" | "withdrawn" | "stopped";
  /** The address of the owner who asked or withdrew; empty when Nevermore stopped it (the firm never learns who at Nevermore, D-33). */
  byEmail: string;
  firmName: string;
  /** When the firm closes, as `YYYY-MM-DDTHH:MM:SSZ` (UTC); only for a request just made. */
  closesAt: string | null;
}

/** The notice to a firm's owners of a large export, or of the third by one member within an hour (public.export_rows): who, which table, how many, when. Never a row. */
export interface ExportAlert {
  /** The address of the member who exported; null for a member whose account has none (the email then says "A member"). */
  memberEmail: string | null;
  firmName: string;
  /** The table in words ("Referral partners"). */
  tableLabel: string;
  rowCount: number;
  /** More than 500 rows. */
  large: boolean;
  /** This member's exports in the last hour, this one included. */
  exportsInHour: number;
  /** When the database took the rows, as `YYYY-MM-DDTHH:MM:SSZ` (UTC). */
  exportedAt: string;
}

/** The notice to a firm's owners that a visitor on the firm's link asked to be contacted (public.request_contact): who, which firm, which lead and when. Never the visitor's email, phone or message. */
export interface LeadFromLink {
  visitorName: string;
  /** The visitor's business, when they gave one. */
  business: string | null;
  firmName: string;
  /** The lead's id, for the link to /leads/<id>. */
  leadId: string;
  /** When the lead was made, as `YYYY-MM-DDTHH:MM:SSZ` (UTC). */
  requestedAt: string;
}

/** The notice to the platform admins that a firm signed up and waits for a decision (public.queue_firm_signup_emails): which firm, at which address, signed up by whom. */
export interface FirmWaiting {
  firmName: string;
  /** The address the firm asked for, as the database holds it (lower case). */
  address: string;
  signedUpByEmail: string;
}

/** A PEO asked to be listed on the public /peos page (public.queue_peo_request_email). It names no firm and no recipient: the platform admins are looked up when it is sent. */
export interface PeoRequestNotice {
  name: string;
  /** Where the person is reached, as the form took it. An admin's reply goes here. */
  email: string;
  peoName: string;
  role: string | null;
  /** What they wrote, on one line and at most 500 characters. */
  message: string | null;
}

/** The notice to the person who signed a firm up that an admin approved or refused it (public.queue_firm_decision_email). */
export interface FirmDecision {
  /** Who signed the firm up, fixed when the decision was made: the only address it goes to. */
  recipientEmail: string;
  firmName: string;
  /** The firm's address, as the database holds it (lower case). */
  address: string;
  approved: boolean;
  /** The admin's note, as one line, when they gave one. */
  note: string | null;
}

export interface ProspectConfirmation {
  /** The intake's File ID (see AdvisorNotification.reference). */
  reference: string;
  companyName: string | null;
  recipientName: string | null;
  recipientEmail: string;
}

/** An advisor's request for more information (public.advisor_request_information). */
export interface InformationRequest {
  /** The intake's File ID. */
  reference: string;
  companyName: string | null;
  recipientName: string | null;
  recipientEmail: string;
  /** What the advisor wrote, line by line: each line flattened and capped, no blank runs. */
  message: string[];
  /** The intake fields the request is about, by key; the email names them by label. */
  fields: string[];
}

/** The reminder before an idle draft closes (public.queue_draft_expiry_reminders). */
export interface DraftExpiryReminder {
  companyName: string | null;
  recipientName: string | null;
  recipientEmail: string;
  /** When the draft closes, as `YYYY-MM-DDTHH:MM:SSZ` (UTC). */
  expiresAt: string;
}

/** What an employer is told about their quotes (public.queue_client_quote_email): that the packet went out, or that there are quotes to read. No price, no PEO's name. */
export interface ClientQuoteNotice {
  companyName: string | null;
  recipientName: string | null;
  recipientEmail: string;
  /** Whom the packet goes to, in one word: a workers' comp search goes to carriers (ADR 0029). */
  market: "PEO" | "carrier";
  /** The day the first shared quote expires, as `YYYY-MM-DD`, when that is why it is sent. */
  expiresOn: string | null;
}

export interface RenderedEmail {
  subject: string;
  text: string;
  html: string;
}

/** An address with no spaces, quotes, commas or angle brackets: safe to put in `to` and in prose. */
export const EMAIL_PATTERN = /^[^\s@<>,;"()[\]\\]+@[^\s@<>,;"()[\]\\]+\.[^\s@<>,;"()[\]\\]+$/;

// Control characters, line/paragraph separators and invisible or bidi-override characters.
// eslint-disable-next-line no-control-regex
const INVISIBLE = /[\u0000-\u001f\u007f\u200b-\u200f\u2028\u2029\u202a-\u202e\u2066-\u2069\ufeff]+/g;

// A UTF-16 surrogate with no partner. Without the `u` flag the pattern reads code units, which is
// what makes it able to see one.
const LONE_SURROGATE = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g;

/**
 * Prospect-entered text as a single capped line, or null if nothing is left. `max` counts code
 * points, and a stray surrogate is dropped like any other invisible character: the line ends up in
 * the frozen message, and Postgres refuses jsonb text with a lone surrogate (or NUL), which would
 * leave the event impossible to freeze.
 */
export function oneLine(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const flat = value.replace(LONE_SURROGATE, " ").replace(INVISIBLE, " ").replace(/\s+/g, " ").trim();
  if (!flat) return null;
  const points = Array.from(flat);
  return points.length > max ? `${points.slice(0, max - 1).join("")}…` : flat;
}

const asObject = (raw: unknown): Record<string, unknown> | null =>
  typeof raw === "object" && raw !== null && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null;

const asEmail = (value: unknown): string | null => {
  const s = oneLine(value, 254);
  return s !== null && EMAIL_PATTERN.test(s) ? s : null;
};

const MAX_HEADCOUNT = 10_000_000;
const CERTIFIED_AT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;

/** The advisor alert's fields, or null if the payload has no usable reference. */
export function parseAdvisorNotification(raw: unknown): AdvisorNotification | null {
  const p = asObject(raw);
  const reference = p && oneLine(p.reference, 64);
  if (!p || !reference) return null;
  const count = p.employee_count;
  const state = oneLine(p.hq_state, 2);
  const certifiedAt = oneLine(p.certified_at, 20);
  return {
    reference,
    companyName: oneLine(p.company_name, 200),
    contactName: oneLine(p.contact_name, 200),
    contactEmail: asEmail(p.contact_email),
    contactPhone: oneLine(p.contact_phone, 50),
    signerName: oneLine(p.signer_name, 200),
    signerTitle: oneLine(p.signer_title, 200),
    employeeCount: typeof count === "number" && Number.isInteger(count) && count >= 0 && count <= MAX_HEADCOUNT ? count : null,
    hqState: state !== null && /^[A-Za-z]{2}$/.test(state) ? state.toUpperCase() : null,
    certifiedAt: certifiedAt !== null && CERTIFIED_AT.test(certifiedAt) && Number.isFinite(Date.parse(certifiedAt)) ? certifiedAt : null,
    resubmission: p.resubmission === true,
  };
}

/** The PEO mail notice's fields, or null without a File ID and a PEO name. Only these three are ever read. */
export function parsePeoMailArrived(raw: unknown): PeoMailArrived | null {
  const p = asObject(raw);
  const reference = p && oneLine(p.reference, 64);
  const peoName = p && oneLine(p.peo_name, 80);
  if (!p || !reference || !peoName) return null;
  return { reference, companyName: oneLine(p.company_name, 200), peoName };
}

/** The leaving notice's fields, or null without all three. Only these are ever read: no role, no reason, nothing the person made. */
export function parseMemberLeft(raw: unknown): MemberLeft | null {
  const p = asObject(raw);
  const memberEmail = p && asEmail(p.member_email);
  const firmName = p && oneLine(p.firm_name, 200);
  const leftAt = p && oneLine(p.left_at, 20);
  if (!p || !memberEmail || !firmName || leftAt === null || !CERTIFIED_AT.test(leftAt) || !Number.isFinite(Date.parse(leftAt))) return null;
  return { memberEmail, firmName, leftAt };
}

/** The closing notice's fields, or null without who, which firm and what happened (and, for a request, when it closes). Only these are ever read. */
export function parseFirmClosing(raw: unknown): FirmClosing | null {
  const p = asObject(raw);
  const event = p && p.event;
  const firmName = p && oneLine(p.firm_name, 200);
  if (!p || !firmName || (event !== "asked" && event !== "withdrawn" && event !== "stopped")) return null;
  // Nevermore's stop names no one: only the firm and what happened are read.
  if (event === "stopped") return { event, byEmail: "", firmName, closesAt: null };
  const byEmail = asEmail(p.by_email);
  const closesAt = oneLine(p.closes_at, 20);
  if (!byEmail) return null;
  if (event === "asked" && (closesAt === null || !CERTIFIED_AT.test(closesAt) || !Number.isFinite(Date.parse(closesAt)))) return null;
  return { event, byEmail, firmName, closesAt: event === "asked" ? closesAt : null };
}

/**
 * The words for each table main's export_table could name (20261118170000_export.sql), the same words 20261118180000_epic3_export_supersedes.sql
 * writes when it rewrites main's alerts and export_table_registry() gives them. Only these two tables were ever exported on main.
 */
const MAIN_EXPORT_TABLE_LABELS: ReadonlyMap<string, string> = new Map([
  ["referral_partners", "Referral partners"],
  ["firm_activity", "The firm's record"],
]);

/**
 * The table in words. Epic 3's alert carries them (`table_label`). main's carries the table's name (`table`) and no words: one queued before
 * 20261118180000 rewrote it and claimed by this dispatcher, or one still waiting when this dispatcher is deployed ahead of the migrations. A
 * payload is main's on the rule 20261118180000 uses: it has no `table_label` key. A name of any other table is no alert.
 */
function exportTableLabel(p: Record<string, unknown>): string | null {
  if (Object.prototype.hasOwnProperty.call(p, "table_label")) return oneLine(p.table_label, 80);
  return typeof p.table === "string" ? MAIN_EXPORT_TABLE_LABELS.get(p.table) ?? null : null;
}

/** The export alert's fields, or null without all of them. Only these are ever read: no row, no name of anything exported. */
export function parseExportAlert(raw: unknown): ExportAlert | null {
  const p = asObject(raw);
  // The member's email may be empty on the account: the database then writes null, and the owners are told all the same. A key that is missing, or text that is not an address, is no alert.
  const memberEmail = p && p.member_email === null ? null : p && asEmail(p.member_email);
  const firmName = p && oneLine(p.firm_name, 200);
  const tableLabel = p && exportTableLabel(p);
  const exportedAt = p && oneLine(p.exported_at, 20);
  if (!p || memberEmail === undefined || (p.member_email !== null && !memberEmail) || !firmName || !tableLabel || exportedAt === null || !CERTIFIED_AT.test(exportedAt) || !Number.isFinite(Date.parse(exportedAt))) return null;
  const { row_count: rowCount, exports_in_hour: exportsInHour, large } = p;
  if (typeof rowCount !== "number" || !Number.isInteger(rowCount) || rowCount < 0) return null;
  if (typeof exportsInHour !== "number" || !Number.isInteger(exportsInHour) || exportsInHour < 1) return null;
  if (typeof large !== "boolean") return null;
  return { memberEmail, firmName, tableLabel, rowCount, large, exportsInHour, exportedAt };
}

const LEAD_ID_SHAPE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** The lead alert's fields, or null without all of them. Only these are ever read: the visitor's email, phone and message never reach an email. */
export function parseLeadFromLink(raw: unknown): LeadFromLink | null {
  const p = asObject(raw);
  const visitorName = p && oneLine(p.visitor_name, 200);
  const firmName = p && oneLine(p.firm_name, 200);
  const requestedAt = p && oneLine(p.requested_at, 20);
  const leadId = p && typeof p.lead_id === "string" ? p.lead_id : null;
  if (!p || !visitorName || !firmName || !leadId || !LEAD_ID_SHAPE.test(leadId)) return null;
  if (requestedAt === null || !CERTIFIED_AT.test(requestedAt) || !Number.isFinite(Date.parse(requestedAt))) return null;
  return { visitorName, business: oneLine(p.business, 200), firmName, leadId, requestedAt };
}

/** The firm-waiting notice's fields, or null without the firm's name, its address and who signed it up. Only these are ever read. */
export function parseFirmWaiting(raw: unknown): FirmWaiting | null {
  const p = asObject(raw);
  const firmName = p && oneLine(p.firm_name, 200);
  const address = p && oneLine(p.address, 100);
  const signedUpByEmail = p && asEmail(p.signed_up_by_email);
  return firmName && address && signedUpByEmail ? { firmName, address, signedUpByEmail } : null;
}

/** The PEO request's fields, or null without a name, an address to answer and the PEO's name. Only these are ever read. */
export function parsePeoRequest(raw: unknown): PeoRequestNotice | null {
  const p = asObject(raw);
  const name = p && oneLine(p.name, 120);
  const email = p && asEmail(p.email);
  const peoName = p && oneLine(p.peo_name, 120);
  return name && email && peoName ? { name, email, peoName, role: oneLine(p.role, 120), message: oneLine(p.message, 500) } : null;
}

/** The decision notice's fields, or null without the address to send to, the firm's name and address, and which way it went. Only these are ever read. */
export function parseFirmDecision(raw: unknown): FirmDecision | null {
  const p = asObject(raw);
  const recipientEmail = p && asEmail(p.recipient_email);
  const firmName = p && oneLine(p.firm_name, 200);
  const address = p && oneLine(p.address, 100);
  if (!p || !recipientEmail || !firmName || !address || typeof p.approved !== "boolean") return null;
  return { recipientEmail, firmName, address, approved: p.approved, note: oneLine(p.note, 500) };
}

/** A firm asked for a PEO or carrier that isn't listed (public.queue_market_request_emails). It names no recipient: the platform admins are looked up when it is sent. */
export interface MarketRequestNotice {
  firmName: string;
  marketName: string;
  /** What it quotes: "peo", or "workers_comp" for a carrier. Anything else reads as a PEO, as the browser reads it. */
  line: "peo" | "workers_comp";
}

/** A platform admin's answer to that request, for the person who asked. */
export interface MarketAnswerNotice extends MarketRequestNotice {
  recipientEmail: string;
  /** The firm's address, as the database holds it (lower case). */
  address: string;
  listed: boolean;
  answer: string | null;
}

/** One line of a daily summary: what kind it is, the record's name, what it is about, and when. */
export interface SummaryLine {
  kind: "new_mail" | "intake_certified" | "quote_expiring" | "intake_quiet" | "task_due" | "lead_quiet";
  name: string | null;
  about: string | null;
  at: string;
}

/** What needs one member of a firm today (public.queue_daily_summaries): the first lines and how many there are in all. */
export interface DailySummary {
  recipientEmail: string;
  firmName: string;
  address: string;
  /** The member's own day, YYYY-MM-DD, and the zone it is in. */
  day: string;
  timeZone: string;
  total: number;
  lines: SummaryLine[];
}

const marketLine = (v: unknown): "peo" | "workers_comp" => (v === "workers_comp" ? "workers_comp" : "peo");

/** The request notice's fields, or null without the firm's name and the name asked for. Only these are ever read. */
export function parseMarketRequest(raw: unknown): MarketRequestNotice | null {
  const p = asObject(raw);
  const firmName = p && oneLine(p.firm_name, 200);
  const marketName = p && oneLine(p.market_name, 80);
  return p && firmName && marketName ? { firmName, marketName, line: marketLine(p.line) } : null;
}

/** The answer notice's fields, or null without the address to send to, the firm, the name asked for and which way it went. Only these are ever read. */
export function parseMarketAnswer(raw: unknown): MarketAnswerNotice | null {
  const p = asObject(raw);
  const request = parseMarketRequest(raw);
  const recipientEmail = p && asEmail(p.recipient_email);
  const address = p && oneLine(p.address, 100);
  if (!p || !request || !recipientEmail || !address || typeof p.listed !== "boolean") return null;
  return { ...request, recipientEmail, address, listed: p.listed, answer: oneLine(p.answer, 500) };
}

const SUMMARY_KINDS = ["new_mail", "intake_certified", "quote_expiring", "intake_quiet", "task_due", "lead_quiet"] as const;
const SUMMARY_DAY = /^\d{4}-\d{2}-\d{2}$/;
/** As many lines as the database puts in one summary (public.queue_daily_summaries); more than this is not read. */
export const SUMMARY_MAX_LINES = 20;

/**
 * The daily summary's fields, or null without the address to send to, the firm, the day and at least one line that can be read. A line of a kind this
 * build does not know, or with no time, is left out and the rest still go: the count of all of them is the database's.
 */
export function parseDailySummary(raw: unknown): DailySummary | null {
  const p = asObject(raw);
  const recipientEmail = p && asEmail(p.recipient_email);
  const firmName = p && oneLine(p.firm_name, 200);
  const address = p && oneLine(p.address, 100);
  const day = p && typeof p.day === "string" && SUMMARY_DAY.test(p.day) ? p.day : null;
  const timeZone = (p && oneLine(p.time_zone, 64)) || "UTC";
  if (!p || !recipientEmail || !firmName || !address || !day || !Array.isArray(p.lines)) return null;
  const lines: SummaryLine[] = [];
  for (const item of p.lines.slice(0, SUMMARY_MAX_LINES)) {
    const l = asObject(item);
    const kind = l && SUMMARY_KINDS.find((k) => k === l.kind);
    if (!l || !kind || typeof l.at !== "string" || !Number.isFinite(Date.parse(l.at))) continue;
    lines.push({ kind, name: oneLine(l.name, 200), about: oneLine(l.about, 200), at: l.at });
  }
  if (lines.length === 0) return null;
  const total = typeof p.total === "number" && Number.isInteger(p.total) && p.total >= lines.length ? p.total : lines.length;
  return { recipientEmail, firmName, address, day, timeZone, total, lines };
}

/** A reminder an owner sent to a member with no mailbox connected (public.remind_to_connect_mailbox, CRM-X2.1). */
export interface MailboxReminder {
  recipientEmail: string;
  firmName: string;
  address: string;
  /** The owner who asked: their name, else their email. */
  askedBy: string;
}

/** The reminder's fields, or null without the address to send to, the firm, its address and who asked. Only these are ever read. */
export function parseMailboxReminder(raw: unknown): MailboxReminder | null {
  const p = asObject(raw);
  const recipientEmail = p && asEmail(p.recipient_email);
  const firmName = p && oneLine(p.firm_name, 200);
  const address = p && oneLine(p.address, 100);
  const askedBy = p && oneLine(p.asked_by, 200);
  return p && recipientEmail && firmName && address && askedBy ? { recipientEmail, firmName, address, askedBy } : null;
}

/** The confirmation's fields, or null without a usable reference and recipient address. */
export function parseProspectConfirmation(raw: unknown): ProspectConfirmation | null {
  const p = asObject(raw);
  const reference = p && oneLine(p.reference, 64);
  const recipientEmail = p && asEmail(p.recipient_email);
  if (!p || !reference || !recipientEmail) return null;
  return {
    reference,
    companyName: oneLine(p.company_name, 200),
    recipientName: oneLine(p.recipient_name, 200),
    recipientEmail,
  };
}

const MESSAGE_MAX = 1000;
const MAX_FIELDS = 40;
const FIELD_KEY = /^[a-z][a-z0-9_]{0,63}$/;

/** Text that keeps its line breaks: each line as `oneLine` leaves it, no leading, trailing or repeated blank lines. */
export function lines(value: unknown, max: number): string[] {
  if (typeof value !== "string") return [];
  const out: string[] = [];
  let used = 0;
  for (const raw of value.split(/\r\n|\r|\n/)) {
    const line = oneLine(raw, max);
    if (line === null) {
      if (out.length > 0 && out[out.length - 1] !== "") out.push("");
      continue;
    }
    if (used >= max) break;
    const kept = oneLine(line, max - used)!;
    out.push(kept);
    used += Array.from(kept).length;
  }
  while (out.length > 0 && out[out.length - 1] === "") out.pop();
  return out;
}

/** A request's fields, or null without a usable File ID, recipient and message. */
export function parseInformationRequest(raw: unknown): InformationRequest | null {
  const p = asObject(raw);
  const reference = p && oneLine(p.reference, 64);
  const recipientEmail = p && asEmail(p.recipient_email);
  const message = p ? lines(p.message, MESSAGE_MAX) : [];
  if (!p || !reference || !recipientEmail || message.length === 0) return null;
  const fields = Array.isArray(p.fields)
    ? [...new Set(p.fields.filter((f): f is string => typeof f === "string" && FIELD_KEY.test(f)))].slice(0, MAX_FIELDS)
    : [];
  return {
    reference,
    companyName: oneLine(p.company_name, 200),
    recipientName: oneLine(p.recipient_name, 200),
    recipientEmail,
    message,
    fields,
  };
}

const UTC_STAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;

/** The reminder's fields, or null without a usable recipient and closing time. */
export function parseDraftExpiryReminder(raw: unknown): DraftExpiryReminder | null {
  const p = asObject(raw);
  const recipientEmail = p && asEmail(p.recipient_email);
  const expiresAt = p && oneLine(p.expires_at, 20);
  if (!p || !recipientEmail || !expiresAt || !UTC_STAMP.test(expiresAt) || !Number.isFinite(Date.parse(expiresAt))) return null;
  return {
    companyName: oneLine(p.company_name, 200),
    recipientName: oneLine(p.recipient_name, 200),
    recipientEmail,
    expiresAt,
  };
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export function parseClientQuoteNotice(raw: unknown): ClientQuoteNotice | null {
  const p = asObject(raw);
  const recipientEmail = p && asEmail(p.recipient_email);
  if (!p || !recipientEmail) return null;
  const expiresOn = oneLine(p.expires_on, 10);
  return {
    companyName: oneLine(p.company_name, 200),
    recipientName: oneLine(p.recipient_name, 200),
    recipientEmail,
    market: p.line === "workers_comp" ? "carrier" : "PEO",
    expiresOn: expiresOn && DAY.test(expiresOn) && Number.isFinite(Date.parse(expiresOn)) ? expiresOn : null,
  };
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// Nevermore's palette, from the app's theme tokens (--background, --foreground, --muted-foreground, --primary,
// --border). White on the accent, and the accent and both text colours on the page, all pass WCAG AA.
const PAGE = "#F9FAFB";
const TEXT = "#0F1729";
const MUTED = "#585E6A";
const ACCENT = "#1555E0";
const BORDER = "#E5E7EB";
// The app's typeface where the reader has it, then the system's own sans-serif: mail clients load no web fonts.
const FONT = "'Plus Jakarta Sans',-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
/** The name as every email signs off and shows it in its header. */
const BRAND = "Nevermore";
const SIGN_OFF = `The ${BRAND} team`;

/** The shared branded frame. `bodyHtml` must already be escaped; `title` is the subject, as the document's title. */
function layout(title: string, preheader: string, bodyHtml: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<title>${escapeHtml(title)}</title>
</head>
<body style="margin:0;padding:0;background:${PAGE};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(preheader)}</div>
<div style="max-width:560px;margin:0 auto;padding:24px 16px;font-family:${FONT};color:${TEXT};">
<div style="padding:4px 4px 16px;font-size:22px;font-weight:800;letter-spacing:-0.01em;color:${ACCENT};">${BRAND}</div>
<div style="background:#ffffff;border:1px solid ${BORDER};border-radius:12px;padding:24px;font-size:16px;line-height:1.55;">
${bodyHtml}
</div>
<div style="padding:16px 4px;font-size:12px;color:${MUTED};">${BRAND}</div>
</div>
</body>
</html>`;
}

// Label and value pairs are data, so the label is a row header rather than a layout cell: a screen
// reader announces "Phone: 555-0100" instead of two unrelated cells.
const row = (label: string, value: string) =>
  `<tr><th scope="row" style="padding:4px 16px 4px 0;color:${MUTED};font-size:13px;font-weight:normal;text-align:left;white-space:nowrap;vertical-align:top;">${escapeHtml(label)}</th><td style="padding:4px 0;">${escapeHtml(value)}</td></tr>`;

const button = (href: string, label: string) =>
  `<p style="margin:0 0 20px;"><a href="${escapeHtml(href)}" style="display:inline-block;background:${ACCENT};color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:8px;font-size:15px;font-weight:600;">${escapeHtml(label)}</a></p>`;

const small = (text: string) => `<p style="margin:0;font-size:13px;color:${MUTED};">${escapeHtml(text)}</p>`;

const NO_COMPANY = "Company name not provided";

export interface AdvisorContext {
  /** Where the advisor opens the submission; behind advisor sign-in. */
  reviewUrl: string;
}

const NOT_PROVIDED = "Not provided";

/** `2026-05-01T12:00:00Z` as `2026-05-01 12:00 UTC`: no locale or time zone for the reader to guess at. */
const utcStamp = (iso: string) => `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`;

/**
 * The alert for the advisory team: who certified, the headline facts, which File ID, where to
 * look. Every listed detail is always shown, "Not provided" when empty, so a blank is never
 * mistaken for an omission. Never intake contents beyond those named facts.
 */
export function renderAdvisorNotification(n: AdvisorNotification, ctx: AdvisorContext): RenderedEmail {
  const company = n.companyName ?? NO_COMPANY;
  const headline = n.resubmission ? "An intake was updated and certified again." : "A new intake was certified.";
  const subject = `${n.resubmission ? "Updated Intake" : "New Intake Certified"}: ${company} (${n.reference})`;

  const details: [string, string][] = [
    ["Company Legal Name", n.companyName ?? NOT_PROVIDED],
    ["Primary Signer", n.signerName ?? n.contactName ?? NOT_PROVIDED],
    ["Title", n.signerTitle ?? NOT_PROVIDED],
    ["Work Email", n.contactEmail ?? NOT_PROVIDED],
    ["Phone", n.contactPhone ?? NOT_PROVIDED],
    ["Employee Count", n.employeeCount === null ? NOT_PROVIDED : String(n.employeeCount)],
    ["HQ State", n.hqState ?? NOT_PROVIDED],
    ["File ID", n.reference],
    ["Certified", n.certifiedAt === null ? NOT_PROVIDED : utcStamp(n.certifiedAt)],
  ];

  const footnote = "Census, payroll and document contents are not included in this alert.";
  const text = [
    headline,
    "",
    ...details.map(([label, value]) => `${label}: ${value}`),
    "",
    "Review it securely (advisor sign-in required):",
    ctx.reviewUrl,
    "",
    footnote,
  ].join("\n");

  const html = layout(
    subject,
    `${headline} ${company}, ${n.reference}`,
    `<p style="margin:0 0 16px;">${escapeHtml(headline)}</p>
<table style="border-collapse:collapse;margin:0 0 20px;">${details.map(([l, v]) => row(l, v)).join("")}</table>
${button(ctx.reviewUrl, "Open the secure review")}
${small(`Advisor sign-in is required. ${footnote}`)}`,
  );
  return { subject, text, html };
}

/**
 * The notice to the advisory team that a person at a PEO wrote on a thread: which PEO, which employer and File ID, and
 * where the thread is (behind advisor sign-in). It carries nothing from the message, not even who sent it.
 */
export function renderPeoMailArrived(n: PeoMailArrived, ctx: AdvisorContext): RenderedEmail {
  const company = n.companyName ?? NO_COMPANY;
  const subject = `New PEO mail: ${n.peoName} on ${company} (${n.reference})`;
  const headline = `${n.peoName} wrote on the thread for ${company}.`;
  const details: [string, string][] = [
    ["PEO", n.peoName],
    ["Company Legal Name", company],
    ["File ID", n.reference],
  ];
  const footnote = "This email carries nothing from the message: read it on the thread.";
  const text = [
    headline,
    "",
    ...details.map(([label, value]) => `${label}: ${value}`),
    "",
    "Read it on the thread (advisor sign-in required):",
    ctx.reviewUrl,
    "",
    footnote,
  ].join("\n");
  const html = layout(
    subject,
    `${headline} ${n.reference}`,
    `<p style="margin:0 0 16px;">${escapeHtml(headline)}</p>
<table style="border-collapse:collapse;margin:0 0 20px;">${details.map(([l, v]) => row(l, v)).join("")}</table>
${button(ctx.reviewUrl, "Open the thread")}
${small(`Advisor sign-in is required. ${footnote}`)}`,
  );
  return { subject, text, html };
}

/** The email to a firm's owners that a member left: who and when, and nothing else (no role, no reason, no link into the firm's records). */
export function renderMemberLeft(n: MemberLeft): RenderedEmail {
  const subject = `${n.memberEmail} left ${n.firmName}`;
  const headline = `${n.memberEmail} left ${n.firmName} on ${utcStamp(n.leftAt)}.`;
  const text = [headline, "", SIGN_OFF].join("\n");
  const html = layout(subject, headline, `<p style="margin:0;">${escapeHtml(headline)}</p>`);
  return { subject, text, html };
}

/**
 * The email to a firm's owners that a request to close the firm was made or withdrawn: who, which firm, and when it closes. It says what
 * the 30 days mean and how to take the request back, and nothing of the firm's records.
 */
export function renderFirmClosing(n: FirmClosing): RenderedEmail {
  const asked = n.event === "asked";
  const stopped = n.event === "stopped";
  const subject = asked ? `${n.byEmail} asked to close ${n.firmName}`
    : stopped ? `Nevermore stopped the request to close ${n.firmName}` : `${n.byEmail} withdrew the request to close ${n.firmName}`;
  const headline = asked
    ? `${n.byEmail} asked to close ${n.firmName}. It closes on ${n.closesAt ? utcStamp(n.closesAt).slice(0, 10) : ""} unless an owner withdraws the request first.`
    : stopped
      ? `Nevermore stopped the request to close ${n.firmName}. The firm stays open and nothing was deleted.`
      : `${n.byEmail} withdrew the request to close ${n.firmName}. The firm stays open and nothing was deleted.`;
  const detail = asked
    ? "Until then the firm is read-only: everyone can read it and nothing can be changed, added, sent or deleted. An owner can withdraw the request in Settings before that day."
    : "The firm can be changed again.";
  const text = [headline, "", detail, "", SIGN_OFF].join("\n");
  const html = layout(subject, headline, `<p style="margin:0 0 16px;">${escapeHtml(headline)}</p><p style="margin:0;">${escapeHtml(detail)}</p>`);
  return { subject, text, html };
}

/**
 * The email to a firm's owners about an export: who took which table, how many rows, and why they are told (more than 500 rows, or the third
 * export by that member within an hour). It says nothing of the rows and links nowhere into the firm's records.
 */
export function renderExportAlert(n: ExportAlert): RenderedEmail {
  const rows = `${n.rowCount.toLocaleString("en-US")} ${n.rowCount === 1 ? "row" : "rows"}`;
  const who = n.memberEmail ?? "A member";
  // The reasons are the database's own rules, said as they are: more than 500 rows, or exactly the third export in an hour. Anything else is not a reason.
  const large = n.large && n.rowCount > 500;
  const third = n.exportsInHour === 3;
  const subject = large || !third ? `${who} exported ${rows} from ${n.firmName}` : `${who} has made 3 exports from ${n.firmName} in an hour`;
  const headline = `${who} exported ${n.tableLabel} (${rows}) from ${n.firmName} on ${utcStamp(n.exportedAt)}.`;
  const why = [
    large ? "You are told because it is more than 500 rows." : null,
    third ? "You are told because it is their third export in an hour." : null,
  ].filter((line): line is string => line !== null);
  const detail = "Every export is in the firm's record of who did what, which an owner can read.";
  const text = [headline, "", ...why, "", detail, "", SIGN_OFF].join("\n");
  const html = layout(subject, headline, `<p style="margin:0 0 16px;">${escapeHtml(headline)}</p>${why.map((w) => `<p style="margin:0 0 16px;">${escapeHtml(w)}</p>`).join("")}<p style="margin:0;">${escapeHtml(detail)}</p>`);
  return { subject, text, html };
}

export interface LeadContext {
  /** Where an owner opens the lead (/leads/<id>), behind sign-in. */
  leadUrl: string;
}

/**
 * The email to a firm's owners when a visitor on the firm's link asked to be contacted: who, their business if given, when, and a link to the lead. The visitor's
 * email address, phone and message stay in the product behind sign-in; none of them is in the payload or in this email.
 */
export function renderLeadFromLink(n: LeadFromLink, ctx: LeadContext): RenderedEmail {
  const headline = `${n.visitorName} asked ${n.firmName} to contact them.`;
  const subject = `${n.visitorName} asked ${n.firmName} to contact them`;
  const details: [string, string][] = [
    ...(n.business ? ([["Business", n.business]] as [string, string][]) : []),
    ["Asked", utcStamp(n.requestedAt)],
  ];
  const footnote = "Their contact details and message are on the lead, not in this email. Opening the lead needs your sign-in.";
  const text = [headline, "", ...details.map(([label, value]) => `${label}: ${value}`), "", "Open the lead:", ctx.leadUrl, "", footnote, "", SIGN_OFF].join("\n");
  const html = layout(
    subject,
    headline,
    `<p style="margin:0 0 16px;">${escapeHtml(headline)}</p>
<table style="border-collapse:collapse;margin:0 0 20px;">${details.map(([l, v]) => row(l, v)).join("")}</table>
${button(ctx.leadUrl, "Open the lead")}
${small(footnote)}`,
  );
  return { subject, text, html };
}

export interface FirmWaitingContext {
  /** Where an admin decides on the firm (/advisor/firms), behind sign-in. */
  firmsUrl: string;
}

/** The email to every platform admin when a firm signs up: which firm, at which address, who signed it up, and a link to the Firms page where it is approved or refused. */
export function renderFirmWaiting(n: FirmWaiting, ctx: FirmWaitingContext): RenderedEmail {
  const headline = `${n.firmName} signed up and is waiting for approval.`;
  const subject = `${n.firmName} is waiting for approval`;
  const details: [string, string][] = [
    ["Firm", n.firmName],
    ["Address", n.address],
    ["Signed up by", n.signedUpByEmail],
  ];
  const footnote = "Opening the page needs your admin sign-in. Until you decide, the firm cannot send anything.";
  const text = [headline, "", ...details.map(([label, value]) => `${label}: ${value}`), "", "Approve or refuse it:", ctx.firmsUrl, "", footnote, "", SIGN_OFF].join("\n");
  const html = layout(
    subject,
    headline,
    `<p style="margin:0 0 16px;">${escapeHtml(headline)}</p>
<table style="border-collapse:collapse;margin:0 0 20px;">${details.map(([l, v]) => row(l, v)).join("")}</table>
${button(ctx.firmsUrl, "Open the Firms page")}
${small(footnote)}`,
  );
  return { subject, text, html };
}

/** Where a firm is reached: its address in front of the app's own host (`https://nevermorepeo.com` makes `https://<address>.nevermorepeo.com`). */
export function firmAddressUrl(appBaseUrl: string, address: string): string {
  const base = new URL(appBaseUrl);
  return `${base.protocol}//${address}.${base.host}`;
}

export interface FirmDecisionContext {
  /** Where the firm is reached: https://<address>.<the site's domain>. */
  firmUrl: string;
  supportEmail: string;
}

/**
 * The email to the person who signed a firm up when an admin decided on it. Approved: the link to the firm's address and the next step, inviting the team.
 * Refused: the admin's note if there is one and the support address, and no link (the address is not theirs to use).
 */
export function renderFirmDecision(n: FirmDecision, ctx: FirmDecisionContext): RenderedEmail {
  const support = `Questions? Write to ${ctx.supportEmail}.`;
  if (!n.approved) {
    const subject = `Your request for ${n.firmName} on ${BRAND}`;
    const headline = `${n.firmName} was not approved.`;
    const reason = n.note ? `What we noted: ${n.note}` : null;
    const help = `If you think this is a mistake, or you would like to try again, write to ${ctx.supportEmail}.`;
    const text = [headline, "", ...(reason ? [reason, ""] : []), help, "", SIGN_OFF].join("\n");
    const html = layout(
      subject,
      headline,
      `<p style="margin:0 0 16px;">${escapeHtml(headline)}</p>${reason ? `<p style="margin:0 0 16px;">${escapeHtml(reason)}</p>` : ""}
<p style="margin:0;">${escapeHtml(help)}</p>`,
    );
    return { subject, text, html };
  }
  const subject = `${n.firmName} is approved on ${BRAND}`;
  const headline = `${n.firmName} has been approved.`;
  const next = "Sign in at your firm's address, open Invitations and invite your team. Each person you invite gets an email with a link to join.";
  const text = [headline, "", "Your firm's address:", ctx.firmUrl, "", "What happens next", next, "", support, "", SIGN_OFF].join("\n");
  const html = layout(
    subject,
    headline,
    `<p style="margin:0 0 16px;">${escapeHtml(headline)}</p>
${button(ctx.firmUrl, "Open your firm")}
<p style="margin:0 0 4px;font-weight:bold;">What happens next</p>
<p style="margin:0 0 16px;">${escapeHtml(next)}</p>
${small(support)}`,
  );
  return { subject, text, html };
}

const marketWord = (line: "peo" | "workers_comp") => (line === "workers_comp" ? "workers' comp carrier" : "PEO");

/** The email to every platform admin when a firm asks for a PEO or carrier that isn't listed: who asked, for what, and a link to the PEOs page where it is answered. */
export function renderMarketRequest(n: MarketRequestNotice, ctx: { peosUrl: string }): RenderedEmail {
  const headline = `${n.firmName} asked for a ${marketWord(n.line)} that isn't listed: ${n.marketName}.`;
  const subject = `${n.firmName} asked for ${n.marketName}`;
  const details: [string, string][] = [["Firm", n.firmName], ["Asked for", n.marketName], ["What it quotes", n.line === "workers_comp" ? "Workers' comp" : "PEO"]];
  const footnote = "Opening the page needs your admin sign-in. The firm reads your answer there, and the person who asked is emailed it.";
  const text = [headline, "", ...details.map(([label, value]) => `${label}: ${value}`), "", "Answer it:", ctx.peosUrl, "", footnote, "", SIGN_OFF].join("\n");
  const html = layout(
    subject,
    headline,
    `<p style="margin:0 0 16px;">${escapeHtml(headline)}</p>
<table style="border-collapse:collapse;margin:0 0 20px;">${details.map(([l, v]) => row(l, v)).join("")}</table>
${button(ctx.peosUrl, "Open the PEOs page")}
${small(footnote)}`,
  );
  return { subject, text, html };
}

/** The email to every platform admin when a PEO asks to be listed: who, from which PEO, what they wrote, and a link to the list of requests. Replying goes to the PEO. */
export function renderPeoRequest(n: PeoRequestNotice, ctx: { requestsUrl: string }): RenderedEmail {
  const headline = `${n.name} from ${n.peoName} asked to be listed.`;
  const subject = `${n.peoName} asked to be listed`;
  const details: [string, string][] = [["Name", n.name], ["PEO", n.peoName], ["Email", n.email]];
  if (n.role) details.push(["Role", n.role]);
  if (n.message) details.push(["Message", n.message]);
  const footnote = "Reply to this email to write to them. Opening the page needs your admin sign-in.";
  const text = [headline, "", ...details.map(([label, value]) => `${label}: ${value}`), "", "All requests:", ctx.requestsUrl, "", footnote, "", SIGN_OFF].join("\n");
  const html = layout(
    subject,
    headline,
    `<p style="margin:0 0 16px;">${escapeHtml(headline)}</p>
<table style="border-collapse:collapse;margin:0 0 20px;">${details.map(([l, v]) => row(l, v)).join("")}</table>
${button(ctx.requestsUrl, "Open the PEO requests")}
${small(footnote)}`,
  );
  return { subject, text, html };
}

/** The email to the person who asked, with the answer: listed, with a link to the firm's PEOs page, or not, with the reason given. */
export function renderMarketAnswer(n: MarketAnswerNotice, ctx: { peosUrl: string; supportEmail: string }): RenderedEmail {
  const subject = n.listed ? `${n.marketName} is now listed on ${BRAND}` : `Your request for ${n.marketName} on ${BRAND}`;
  const headline = n.listed
    ? `${n.marketName} is now listed, so ${n.firmName} can send to it once the employer authorizes it.`
    : `${n.marketName} was not added to the list.`;
  const said = n.answer ? `What we noted: ${n.answer}` : null;
  const support = `Questions? Write to ${ctx.supportEmail}.`;
  const text = [headline, "", ...(said ? [said, ""] : []), "Your firm's requests:", ctx.peosUrl, "", support, "", SIGN_OFF].join("\n");
  const html = layout(
    subject,
    headline,
    `<p style="margin:0 0 16px;">${escapeHtml(headline)}</p>${said ? `<p style="margin:0 0 16px;">${escapeHtml(said)}</p>` : ""}
${button(ctx.peosUrl, "Open the PEOs page")}
${small(support)}`,
  );
  return { subject, text, html };
}

const SUMMARY_KIND_WORDS: Record<SummaryLine["kind"], string> = {
  new_mail: "New mail", intake_certified: "Intake certified", quote_expiring: "Quote expiring", intake_quiet: "Intake quiet", task_due: "Task due", lead_quiet: "Lead quiet",
};

/** A line's day, in the member's own zone: "Dec 4". A zone the runtime does not know falls back to UTC, so a line is never dropped for its zone. */
function summaryDay(at: string, timeZone: string): string {
  const options: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" };
  try {
    return new Date(at).toLocaleDateString("en-US", { ...options, timeZone });
  } catch {
    return new Date(at).toLocaleDateString("en-US", { ...options, timeZone: "UTC" });
  }
}

/** One line as a sentence: "Quote expiring: Reyes Bakery, Harbor PEO (Dec 4)". */
export function summaryLineWords(l: SummaryLine, timeZone: string): string {
  const what = [l.name, l.about].filter((v): v is string => !!v).join(", ");
  return `${SUMMARY_KIND_WORDS[l.kind]}: ${what || "a record"} (${summaryDay(l.at, timeZone)})`;
}

/**
 * The daily summary to one member: what needs them in the firm today, each line a record's name and what it is about, how many more there are, a link to
 * Home, and where to turn the email off. It names records and never holds an intake's answers.
 */
export function renderDailySummary(n: DailySummary, ctx: { homeUrl: string; settingsUrl: string }): RenderedEmail {
  const things = n.total === 1 ? "1 thing needs you" : `${n.total} things need you`;
  const subject = `${things} at ${n.firmName}`;
  const headline = `${things} at ${n.firmName} today.`;
  const lines = n.lines.map((l) => summaryLineWords(l, n.timeZone));
  const more = n.total > n.lines.length ? `And ${n.total - n.lines.length} more on Home.` : null;
  const footnote = "You get this on weekday mornings when something needs you. Turn it off, or change your time zone, in Settings:";
  const text = [headline, "", ...lines.map((l) => `- ${l}`), ...(more ? ["", more] : []), "", "Open Home:", ctx.homeUrl, "", footnote, ctx.settingsUrl, "", SIGN_OFF].join("\n");
  const html = layout(
    subject,
    headline,
    `<p style="margin:0 0 16px;">${escapeHtml(headline)}</p>
<ul style="margin:0 0 16px;padding-left:20px;">${lines.map((l) => `<li style="margin:0 0 6px;">${escapeHtml(l)}</li>`).join("")}</ul>
${more ? `<p style="margin:0 0 16px;">${escapeHtml(more)}</p>` : ""}${button(ctx.homeUrl, "Open Home")}
${small(`${footnote} ${ctx.settingsUrl}`)}`,
  );
  return { subject, text, html };
}

/**
 * The reminder to one member: who asked them to connect their email, why (what they send from the product then goes from their own address), that
 * it only sends, and a link to their mailbox page at the firm's own address (CRM-X2.1).
 */
export function renderMailboxReminder(n: MailboxReminder, ctx: { mailboxUrl: string }): RenderedEmail {
  const subject = `Connect your email to ${BRAND} for ${n.firmName}`;
  const headline = `${n.askedBy} at ${n.firmName} asked you to connect your email to ${BRAND}, so the messages you send from it go from your own address.`;
  const how = `It takes a minute: sign in with Google or Microsoft and allow sending. ${BRAND} only sends from it; your inbox stays yours.`;
  const text = [headline, "", how, "", "Connect your email:", ctx.mailboxUrl, "", SIGN_OFF].join("\n");
  const html = layout(
    subject,
    headline,
    `<p style="margin:0 0 16px;">${escapeHtml(headline)}</p>
<p style="margin:0 0 16px;">${escapeHtml(how)}</p>
${button(ctx.mailboxUrl, "Connect your email")}`,
  );
  return { subject, text, html };
}

export interface ProspectContext {
  supportEmail: string;
  /** How long a response normally takes, as a phrase that follows "within", e.g. "2 business days". */
  responseTime: string;
}

/** The prospect's receipt: what we have, the File ID, what happens next. Never intake contents. */
export function renderProspectConfirmation(c: ProspectConfirmation, ctx: ProspectContext): RenderedEmail {
  const company = c.companyName ?? "your company";
  const subject = `Your ${BRAND} intake is in (${c.reference})`;
  const greeting = c.recipientName ? `Hi ${c.recipientName},` : "Hi there,";
  const received = `Thanks! We've got the intake you certified for ${company}.`;
  const next = `A ${BRAND} advisor will look it over and email you if we need anything else. We aim to get back to you within ${ctx.responseTime}.`;
  const support = `Questions? Just reply to this email, or write to ${ctx.supportEmail} and quote your File ID.`;
  const privacy = "For your security, this email doesn't include your census, payroll or document details.";

  const text = [
    greeting,
    "",
    received,
    "",
    `File ID: ${c.reference}`,
    "",
    "What happens next",
    next,
    "",
    support,
    "",
    privacy,
    "",
    SIGN_OFF,
  ].join("\n");

  const html = layout(
    subject,
    `We've got your intake for ${company}. File ID ${c.reference}.`,
    `<p style="margin:0 0 16px;">${escapeHtml(greeting)}</p>
<p style="margin:0 0 16px;">${escapeHtml(received)}</p>
<table style="border-collapse:collapse;margin:0 0 20px;">${row("File ID", c.reference)}</table>
<p style="margin:0 0 4px;font-weight:bold;">What happens next</p>
<p style="margin:0 0 16px;">${escapeHtml(next)}</p>
<p style="margin:0 0 16px;">${escapeHtml(support)}</p>
${small(privacy)}`,
  );
  return { subject, text, html };
}

export interface ProspectLinkContext {
  supportEmail: string;
  /** Where the prospect opens the intake. Sign-in is required: the link alone opens nothing. */
  intakeUrl: string;
}

export interface InformationRequestContext extends ProspectLinkContext {
  /** The labels of the fields the request names, in its order. */
  fieldLabels: string[];
}

const SUPPORT_LINE = (supportEmail: string, reference: string | null) =>
  `Questions? Just reply to this email, or write to ${supportEmail}${reference ? " and quote your File ID" : ""}.`;

/**
 * An advisor's request for more information: what they asked, which answers it is about (by label), the File ID,
 * and where to answer it. Never an answer, the census, payroll or document contents.
 */
export function renderInformationRequest(r: InformationRequest, ctx: InformationRequestContext): RenderedEmail {
  const company = r.companyName ?? "your company";
  const subject = `Your advisor needs a bit more info (${r.reference})`;
  const greeting = r.recipientName ? `Hi ${r.recipientName},` : "Hi there,";
  const intro = `A ${BRAND} advisor is looking over the intake you certified for ${company} and needs a bit more info.`;
  const howTo = "To answer, open your intake, update your answers and certify again on the Certify & sign tab. If nothing needs to change, just reply to this email.";
  const signIn = "You'll sign in with the email address this was sent to.";
  const privacy = "For your security, this email doesn't include your answers, census, payroll or document details.";

  const text = [
    greeting,
    "",
    intro,
    "",
    "Their request",
    ...r.message,
    ...(ctx.fieldLabels.length > 0 ? ["", "What it's about", ...ctx.fieldLabels.map((l) => `- ${l}`)] : []),
    "",
    `File ID: ${r.reference}`,
    "",
    howTo,
    ctx.intakeUrl,
    signIn,
    "",
    SUPPORT_LINE(ctx.supportEmail, r.reference),
    "",
    privacy,
    "",
    SIGN_OFF,
  ].join("\n");

  const messageHtml = r.message.map((l) => (l === "" ? "" : escapeHtml(l))).join("<br>");
  const html = layout(
    subject,
    `Your advisor needs a bit more info about ${company}. File ID ${r.reference}.`,
    `<p style="margin:0 0 16px;">${escapeHtml(greeting)}</p>
<p style="margin:0 0 16px;">${escapeHtml(intro)}</p>
<p style="margin:0 0 4px;font-weight:bold;">Their request</p>
<blockquote style="margin:0 0 16px;padding:8px 16px;border-left:3px solid ${ACCENT};background:${PAGE};">${messageHtml}</blockquote>
${ctx.fieldLabels.length > 0 ? `<p style="margin:0 0 4px;font-weight:bold;">What it's about</p>
<ul style="margin:0 0 16px;padding-left:20px;">${ctx.fieldLabels.map((l) => `<li>${escapeHtml(l)}</li>`).join("")}</ul>` : ""}
<table style="border-collapse:collapse;margin:0 0 20px;">${row("File ID", r.reference)}</table>
<p style="margin:0 0 16px;">${escapeHtml(howTo)}</p>
${button(ctx.intakeUrl, "Open your intake")}
<p style="margin:0 0 16px;font-size:14px;">${escapeHtml(signIn)}</p>
<p style="margin:0 0 16px;">${escapeHtml(SUPPORT_LINE(ctx.supportEmail, r.reference))}</p>
${small(privacy)}`,
  );
  return { subject, text, html };
}

export interface DraftReminderContext extends ProspectLinkContext {
  /** Where the prospect turns reminders off (sign-in required). */
  profileUrl: string;
}

/** What the prospect ticked to ask for reminders, and unticks to stop them (src/components/DraftReminderToggle.tsx). */
export const DRAFT_REMINDER_SETTING = "Email me before an unfinished intake closes";

/** `2026-05-01T12:00:00Z` as `1 May 2026`: the day a draft closes, in words no reader can misread. */
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const longDate = (iso: string) => `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;

/**
 * The reminder that an idle draft will close: when, where to pick it up, and how to stop these. Sent only to a
 * prospect who asked for it. Never an answer.
 */
export function renderDraftExpiryReminder(r: DraftExpiryReminder, ctx: DraftReminderContext): RenderedEmail {
  const company = r.companyName ?? "your company";
  const closes = longDate(r.expiresAt);
  const subject = `Heads up: your intake for ${company} closes on ${closes}`;
  const greeting = r.recipientName ? `Hi ${r.recipientName},` : "Hi there,";
  const saved = `Your ${BRAND} intake for ${company} is saved, but it hasn't been certified yet. Intakes close after a while with no changes, and this one will close on ${closes} (UTC).`;
  const next = "Pick up where you left off: any change keeps it open. Once it closes, its answers can't be opened again, and they're deleted later, as our Privacy Policy describes.";
  const nothing = "If you don't need it anymore, there's nothing you need to do.";
  const why = `You're getting this because you asked us to remind you. To stop these reminders, untick "${DRAFT_REMINDER_SETTING}" on your profile, or reply to this email and ask us to stop.`;
  const signIn = "You'll sign in with the email address this was sent to.";
  const privacy = "For your security, this email doesn't include your answers, census, payroll or document details.";

  const text = [
    greeting,
    "",
    saved,
    "",
    next,
    ctx.intakeUrl,
    signIn,
    "",
    nothing,
    "",
    why,
    ctx.profileUrl,
    "",
    SUPPORT_LINE(ctx.supportEmail, null),
    "",
    privacy,
    "",
    SIGN_OFF,
  ].join("\n");

  const html = layout(
    subject,
    `Your intake for ${company} closes on ${closes}. Any change keeps it open.`,
    `<p style="margin:0 0 16px;">${escapeHtml(greeting)}</p>
<p style="margin:0 0 16px;">${escapeHtml(saved)}</p>
<p style="margin:0 0 16px;">${escapeHtml(next)}</p>
${button(ctx.intakeUrl, "Continue your intake")}
<p style="margin:0 0 16px;font-size:14px;">${escapeHtml(signIn)}</p>
<p style="margin:0 0 16px;">${escapeHtml(nothing)}</p>
<p style="margin:0 0 16px;font-size:14px;">${escapeHtml(why)} <a href="${escapeHtml(ctx.profileUrl)}">Your profile</a></p>
<p style="margin:0 0 16px;">${escapeHtml(SUPPORT_LINE(ctx.supportEmail, null))}</p>
${small(privacy)}`,
  );
  return { subject, text, html };
}

export interface ClientQuotesContext {
  supportEmail: string;
  /** The employer's packet, where their quotes are (sign-in required). */
  quotesUrl: string;
}

/** Both emails about an employer's quotes: a line or two and the way back. DRAFT: counsel words these (docs/LEGAL_REVIEW.md); nothing is queued until then. */
function clientQuoteEmail(n: ClientQuoteNotice, ctx: ClientQuotesContext, subject: string, said: string[], label: string): RenderedEmail {
  const greeting = n.recipientName ? `Hi ${n.recipientName},` : "Hi there,";
  const signIn = "You'll sign in with the email address this was sent to.";
  const privacy = "For your security, this email doesn't include your answers, prices or anyone's reply.";
  const text = [greeting, "", ...said.flatMap((line) => [line, ""]), ctx.quotesUrl, signIn, "", SUPPORT_LINE(ctx.supportEmail, null), "", privacy, "", SIGN_OFF].join("\n");
  const html = layout(
    subject,
    said[0],
    `<p style="margin:0 0 16px;">${escapeHtml(greeting)}</p>
${said.map((line) => `<p style="margin:0 0 16px;">${escapeHtml(line)}</p>`).join("\n")}
${button(ctx.quotesUrl, label)}
<p style="margin:0 0 16px;font-size:14px;">${escapeHtml(signIn)}</p>
<p style="margin:0 0 16px;">${escapeHtml(SUPPORT_LINE(ctx.supportEmail, null))}</p>
${small(privacy)}`,
  );
  return { subject, text, html };
}

export function renderClientPacketSent(n: ClientQuoteNotice, ctx: ClientQuotesContext): RenderedEmail {
  const company = n.companyName ?? "your company";
  return clientQuoteEmail(n, ctx, `Your packet for ${company} is on its way`, [
    `Your advisor has sent ${company}'s packet to the first ${n.market} you authorized.`,
    `You can see where each ${n.market} stands at any time, and withdraw one from your profile.`,
  ], "See where things stand");
}

export function renderClientQuotesReady(n: ClientQuoteNotice, ctx: ClientQuotesContext): RenderedEmail {
  const company = n.companyName ?? "your company";
  if (n.expiresOn) {
    const day = longDate(n.expiresOn);
    return clientQuoteEmail(n, ctx, `A quote for ${company} expires on ${day}`, [
      `A quote your advisor shared with you expires on ${day}.`,
      "If you want it, say so on the page or tell your advisor before then.",
    ], "See your quotes");
  }
  return clientQuoteEmail(n, ctx, `Quotes for ${company} are ready to read`, [
    `Your advisor has shared quotes for ${company} with you, side by side.`,
    "When you know which one you want, say so on the page or tell your advisor.",
  ], "See your quotes");
}
