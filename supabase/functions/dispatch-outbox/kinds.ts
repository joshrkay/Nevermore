// The one table of outbox kinds. Each entry says which settings the kind needs, who it goes to, and
// how its payload becomes an email. Everything else that has to know a kind reads it here: which
// kinds can be sent and which are blocked (config.ts), whose addresses to look up and how to build
// the message (dispatch.ts). Adding a kind is one entry here, beside its parser and renderer in
// messages.ts and its name in the database. Imports sibling modules only, so it runs under Deno
// and Vitest alike.

import type { DispatchConfig } from "./config.ts";
import { fieldLabels } from "./fieldLabels.ts";
import {
  firmAddressUrl,
  parseAdvisorNotification,
  parseClientQuoteNotice,
  parseDailySummary,
  parseDraftExpiryReminder,
  parseExportAlert,
  parseFirmClosing,
  parseFirmDecision,
  parseFirmWaiting,
  parseInformationRequest,
  parseLeadFromLink,
  parseMailboxReminder,
  parseMarketAnswer,
  parseMarketRequest,
  parseMemberLeft,
  parsePeoMailArrived,
  parsePeoRequest,
  parseProspectConfirmation,
  renderAdvisorNotification,
  renderClientPacketSent,
  renderClientQuotesReady,
  renderDailySummary,
  renderDraftExpiryReminder,
  renderExportAlert,
  renderFirmClosing,
  renderFirmDecision,
  renderFirmWaiting,
  renderInformationRequest,
  renderLeadFromLink,
  renderMailboxReminder,
  renderMarketAnswer,
  renderMarketRequest,
  renderMemberLeft,
  renderPeoMailArrived,
  renderPeoRequest,
  renderProspectConfirmation,
  type OutboxKind,
  type RenderedEmail,
} from "./messages.ts";
import type { EmailMessage } from "./providers.ts";

/**
 * Who a kind goes to.
 *
 * Looked up at each send, and fixed at the first preparation (D-35, D-102):
 * - `admins`: the platform admins, whoever they are now.
 * - `owners`: the owners of the firm the event belongs to.
 * - `members`: the members of the firm the event's intake belongs to.
 *
 * Named by the payload, with replies going to the support address:
 * - `prospect`: the person filling in the intake the event is about. The database's
 *   public.outbox_kind_reaches_prospect names the same kinds (schemaSync.test.ts holds the two together).
 * - `person`: one person of a firm.
 */
export type Audience = "admins" | "owners" | "members" | "prospect" | "person";

type LookedUp = "admins" | "owners" | "members";
type AboutIntake = "members" | "prospect";

/** Whether the audience's addresses are asked of the database, not read from the payload. */
export const isLookedUp = (to: Audience): to is LookedUp => to === "admins" || to === "owners" || to === "members";

/** Whether a kind for this audience is about an intake, so its event must name one. */
export const isAboutIntake = (to: Audience): to is AboutIntake => to === "members" || to === "prospect";

/** A group of settings, once complete. */
type Ready<K extends keyof DispatchConfig> = Extract<DispatchConfig[K], { ok: true }>;

/** What `build` is given besides the payload. */
export interface BuildContext {
  /** The kind's own settings group (`config[needs]`), complete. */
  settings: Ready<keyof DispatchConfig>;
  /** The intake the event is about. Never null for a kind about an intake. */
  sessionId: string | null;
  /** The addresses looked up for the event; empty for a kind whose payload names its recipient. */
  recipients: string[];
}

export interface KindSpec {
  /** The settings group the kind cannot be sent without. */
  needs: keyof DispatchConfig;
  to: Audience;
  /** The email for a payload, or null when the payload is not a usable one of this kind. */
  build: (payload: unknown, context: BuildContext) => EmailMessage | null;
}

/** The intake's id as a kind's writer sees it: a string for a kind about an intake, null otherwise. */
type SessionOf<A extends Audience> = A extends AboutIntake ? string : null;

/** A kind whose recipients are looked up. It may say where a reply goes; by default that is the sender. */
function alert<K extends keyof DispatchConfig, A extends LookedUp, N>(
  needs: K,
  to: A,
  parse: (payload: unknown) => N | null,
  write: (notice: N, settings: Ready<K>, sessionId: SessionOf<A>) => RenderedEmail & { replyTo?: string },
): KindSpec {
  return {
    needs,
    to,
    build: (payload, { settings, sessionId, recipients }) => {
      const notice = parse(payload);
      if (!notice) return null;
      // The dispatcher hands over `config[needs]` and, for a kind about an intake, a session id that is not null.
      const ready = settings as Ready<K>;
      return { from: ready.from, to: recipients, ...write(notice, ready, sessionId as SessionOf<A>) };
    },
  };
}

/** A kind sent to the one address its payload names. A reply goes to the support address. */
function letter<K extends "prospect" | "prospectLink", A extends "prospect" | "person", N extends { recipientEmail: string }>(
  needs: K,
  to: A,
  parse: (payload: unknown) => N | null,
  write: (notice: N, settings: Ready<K>, sessionId: SessionOf<A>) => RenderedEmail,
): KindSpec {
  return {
    needs,
    to,
    build: (payload, { settings, sessionId }) => {
      const notice = parse(payload);
      if (!notice) return null;
      // As in `alert`: the dispatcher's guarantee, not something the types can show.
      const ready = settings as Ready<K>;
      return { from: ready.from, to: [notice.recipientEmail], replyTo: ready.supportEmail, ...write(notice, ready, sessionId as SessionOf<A>) };
    },
  };
}

/** The submission page, behind advisor sign-in. */
const reviewUrl = (appBaseUrl: string, sessionId: string) => `${appBaseUrl}/advisor/submissions/${encodeURIComponent(sessionId)}`;

/** The intake itself, as the person filling it in opens it. */
const intakeUrl = (appBaseUrl: string, sessionId: string) => `${appBaseUrl}/start?session=${encodeURIComponent(sessionId)}`;

/** The employer's packet, with their quotes on it. */
const quotesUrl = (appBaseUrl: string, sessionId: string) => `${appBaseUrl}/manuscript?session=${encodeURIComponent(sessionId)}`;

/**
 * Every kind, in the order kinds are claimed and reported in.
 *
 * A kind that links into the app needs the app's address as well as the sender: `advisor` for an
 * alert, `prospectLink` for a letter. A firm's own notice with no link needs `firmNotice` only, so
 * it still goes out when the app's address is not set.
 */
export const KINDS: Record<OutboxKind, KindSpec> = {
  advisor_notification: alert("advisor", "members", parseAdvisorNotification, (n, s, sessionId) =>
    renderAdvisorNotification(n, { reviewUrl: reviewUrl(s.appBaseUrl, sessionId) }),
  ),
  // The thread is on the submission page.
  peo_mail_arrived: alert("advisor", "members", parsePeoMailArrived, (n, s, sessionId) =>
    renderPeoMailArrived(n, { reviewUrl: reviewUrl(s.appBaseUrl, sessionId) }),
  ),
  // A visitor asking to be contacted. It links to the lead, so it is not one of the firm notices.
  lead_from_link: alert("advisor", "owners", parseLeadFromLink, (n, s) =>
    renderLeadFromLink(n, { leadUrl: `${s.appBaseUrl}/leads/${encodeURIComponent(n.leadId)}` }),
  ),
  // Links to the admin Firms page. The event names a firm only for its own sake.
  firm_waiting: alert("advisor", "admins", parseFirmWaiting, (n, s) =>
    renderFirmWaiting(n, { firmsUrl: `${s.appBaseUrl}/advisor/firms` }),
  ),
  // Links to the PEOs page, where a platform admin answers it (BR-3.6).
  market_request: alert("advisor", "admins", parseMarketRequest, (n, s) =>
    renderMarketRequest(n, { peosUrl: `${s.appBaseUrl}/advisor/peos` }),
  ),
  // Links to the admin list of requests. A reply goes to the PEO who asked.
  peo_request: alert("advisor", "admins", parsePeoRequest, (n, s) => ({
    replyTo: n.email,
    ...renderPeoRequest(n, { requestsUrl: `${s.appBaseUrl}/advisor/peo-requests` }),
  })),
  member_left: alert("firmNotice", "owners", parseMemberLeft, (n) => renderMemberLeft(n)),
  firm_closing: alert("firmNotice", "owners", parseFirmClosing, (n) => renderFirmClosing(n)),
  export_alert: alert("firmNotice", "owners", parseExportAlert, (n) => renderExportAlert(n)),
  prospect_confirmation: letter("prospect", "prospect", parseProspectConfirmation, (c, s) =>
    renderProspectConfirmation(c, { supportEmail: s.supportEmail, responseTime: s.responseTime }),
  ),
  information_request: letter("prospectLink", "prospect", parseInformationRequest, (r, s, sessionId) =>
    renderInformationRequest(r, { supportEmail: s.supportEmail, intakeUrl: intakeUrl(s.appBaseUrl, sessionId), fieldLabels: fieldLabels(r.fields) }),
  ),
  draft_expiry_reminder: letter("prospectLink", "prospect", parseDraftExpiryReminder, (d, s, sessionId) =>
    renderDraftExpiryReminder(d, { supportEmail: s.supportEmail, intakeUrl: intakeUrl(s.appBaseUrl, sessionId), profileUrl: `${s.appBaseUrl}/profile` }),
  ),
  // The employer's side of their quotes (#85).
  client_packet_sent: letter("prospectLink", "prospect", parseClientQuoteNotice, (n, s, sessionId) =>
    renderClientPacketSent(n, { supportEmail: s.supportEmail, quotesUrl: quotesUrl(s.appBaseUrl, sessionId) }),
  ),
  client_quotes_ready: letter("prospectLink", "prospect", parseClientQuoteNotice, (n, s, sessionId) =>
    renderClientQuotesReady(n, { supportEmail: s.supportEmail, quotesUrl: quotesUrl(s.appBaseUrl, sessionId) }),
  ),
  // Links to the firm's own address on the app's domain, and names the support address.
  firm_decision: letter("prospectLink", "person", parseFirmDecision, (n, s) =>
    renderFirmDecision(n, { supportEmail: s.supportEmail, firmUrl: firmAddressUrl(s.appBaseUrl, n.address) }),
  ),
  // To the person who asked, with a link to their firm's own address.
  market_answer: letter("prospectLink", "person", parseMarketAnswer, (n, s) =>
    renderMarketAnswer(n, { supportEmail: s.supportEmail, peosUrl: `${firmAddressUrl(s.appBaseUrl, n.address)}/advisor/peos` }),
  ),
  // To one member, with links to Home and Settings at their firm's own address (BR-3.3).
  daily_summary: letter("prospectLink", "person", parseDailySummary, (n, s) => {
    const firmUrl = firmAddressUrl(s.appBaseUrl, n.address);
    return renderDailySummary(n, { homeUrl: `${firmUrl}/home`, settingsUrl: `${firmUrl}/settings` });
  }),
  // To one member with no mailbox, on an owner's press, with a link to their mailbox page (CRM-X2.1).
  mailbox_reminder: letter("prospectLink", "person", parseMailboxReminder, (n, s) =>
    renderMailboxReminder(n, { mailboxUrl: `${firmAddressUrl(s.appBaseUrl, n.address)}/advisor/mailbox` }),
  ),
};

/** Every kind, in table order. */
export const OUTBOX_KINDS = Object.keys(KINDS) as OutboxKind[];

const SPECS = new Map<string, KindSpec>(Object.entries(KINDS));

/** A kind's entry, or undefined for a name that is not a kind (a row can carry any string). */
export const kindSpec = (kind: string): KindSpec | undefined => SPECS.get(kind);
