// Reads and validates the dispatcher's function secrets, per kind of email. A kind whose
// configuration is incomplete is simply not sent (its events stay queued and no attempts are
// spent), so finishing setup later releases them. No imports, so it runs under Deno and Vitest
// alike.

import { EMAIL_PATTERN, oneLine, type OutboxKind } from "./messages.ts";

export type Readiness<T> = ({ ok: true } & T) | { ok: false; problems: string[] };

export interface DispatchConfig {
  /** Who an advisor alert goes to is not a setting: it is the intake's firm's current members, asked of the database per event. */
  advisor: Readiness<{ from: string; appBaseUrl: string }>;
  /** The firm's own notices to its owners (a member left, a request to close, an export): they carry no link into the app, so they need a sender and nothing else. */
  firmNotice: Readiness<{ from: string }>;
  prospect: Readiness<{ from: string; supportEmail: string; responseTime: string }>;
  /** The prospect emails that link to the intake: an advisor's request for information, and the draft reminder. */
  prospectLink: Readiness<{ from: string; supportEmail: string; appBaseUrl: string }>;
}

type Env = (name: string) => string | undefined;

/** `Name <address>` or a bare address. A display name cannot carry line breaks or brackets. */
export function parseFrom(value: string | undefined): string | null {
  const v = value?.trim();
  if (!v) return null;
  const named = v.match(/^([^<>\r\n]{1,100})<([^<>\s]+)>$/);
  if (named) return EMAIL_PATTERN.test(named[2]) ? `${named[1].trim()} <${named[2]}>` : null;
  return EMAIL_PATTERN.test(v) ? v : null;
}

/** An https origin (plain http only for localhost), without a trailing slash. */
export function parseBaseUrl(value: string | undefined): string | null {
  try {
    const url = new URL((value ?? "").trim());
    const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
    if (url.protocol !== "https:" && !(url.protocol === "http:" && local)) return null;
    if (url.username || url.password) return null;
    return `${url.origin}${url.pathname.replace(/\/+$/, "")}`;
  } catch {
    return null;
  }
}

export function readDispatchConfig(env: Env): DispatchConfig {
  const from = parseFrom(env("EMAIL_FROM"));
  const appBaseUrl = parseBaseUrl(env("APP_BASE_URL"));
  const supportEmail = oneLine(env("SUPPORT_EMAIL"), 254);
  const responseTime = oneLine(env("PROSPECT_RESPONSE_TIME"), 80);

  const fromProblem = from ? [] : ["EMAIL_FROM is not set to a valid sender address"];
  const supportProblem = supportEmail && EMAIL_PATTERN.test(supportEmail) ? [] : ["SUPPORT_EMAIL is not set to a valid address"];
  const baseUrlProblem = appBaseUrl ? [] : ["APP_BASE_URL is not set to an https URL"];
  const advisorProblems = [...fromProblem, ...baseUrlProblem];
  const prospectProblems = [
    ...fromProblem,
    ...supportProblem,
    ...(responseTime ? [] : ["PROSPECT_RESPONSE_TIME is not set"]),
  ];
  const prospectLinkProblems = [...fromProblem, ...supportProblem, ...baseUrlProblem];

  return {
    advisor:
      advisorProblems.length === 0
        ? { ok: true, from: from!, appBaseUrl: appBaseUrl! }
        : { ok: false, problems: advisorProblems },
    firmNotice: fromProblem.length === 0 ? { ok: true, from: from! } : { ok: false, problems: fromProblem },
    prospect:
      prospectProblems.length === 0
        ? { ok: true, from: from!, supportEmail: supportEmail!, responseTime: responseTime! }
        : { ok: false, problems: prospectProblems },
    prospectLink:
      prospectLinkProblems.length === 0
        ? { ok: true, from: from!, supportEmail: supportEmail!, appBaseUrl: appBaseUrl! }
        : { ok: false, problems: prospectLinkProblems },
  };
}

/** Each kind's readiness. */
export function kindReadiness(config: DispatchConfig): [OutboxKind, Readiness<object>][] {
  return [
    ["advisor_notification", config.advisor],
    ["peo_mail_arrived", config.advisor],
    ["lead_from_link", config.advisor],
    ["firm_waiting", config.advisor],
    ["market_request", config.advisor],
    ["peo_request", config.advisor],
    ["member_left", config.firmNotice],
    ["firm_closing", config.firmNotice],
    ["export_alert", config.firmNotice],
    ["prospect_confirmation", config.prospect],
    ["information_request", config.prospectLink],
    ["draft_expiry_reminder", config.prospectLink],
    ["firm_decision", config.prospectLink],
    ["market_answer", config.prospectLink],
    ["daily_summary", config.prospectLink],
    ["mailbox_reminder", config.prospectLink],
  ];
}

export interface BlockedKind {
  kind: OutboxKind;
  /** The settings in the way, by name and never by value: safe to store on an event and show an advisor. */
  problem: string;
}

/**
 * The kinds that cannot be sent right now, each with why. `providerProblem` (no usable email
 * provider) blocks every kind. Their events stay queued and go out once it is fixed, and each says why in
 * the meantime.
 */
export function blockedKinds(config: DispatchConfig, providerProblem: string | null): BlockedKind[] {
  const out: BlockedKind[] = [];
  for (const [kind, readiness] of kindReadiness(config)) {
    const problems = [...(providerProblem ? [providerProblem] : []), ...(readiness.ok ? [] : readiness.problems)];
    if (problems.length > 0) out.push({ kind, problem: problems.join("; ") });
  }
  return out;
}
