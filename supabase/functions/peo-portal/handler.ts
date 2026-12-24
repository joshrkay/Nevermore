// peo-portal does the two things of the PEO portal a browser can't (joshrkay/Nevermore#87, D-2640 on; migration 20261226100000_peo_portal.sql):
//
//   invite  a member of a firm lets a person at a PEO in. The database records it as the member (invite_peo_underwriter), an account is made for the address when it has none,
//           because nobody signs up to the portal by themselves, and an email says where to sign in. The email carries no secret: the sign-in code goes to that address each time.
//   file    an underwriter downloads file n of a submission. Who they are is read from their own sign-in; the database applies the portal's rule and logs the download
//           (peo_portal_file, the service role), then the file is signed for 60 seconds and its bytes passed on. The browser never gets the bucket, the path or the link.
//
// Logs carry ids and codes only, never an address, a file name or the provider's reply.

import { bearerToken } from "../_shared/serviceAuth.ts";
import { parseBaseUrl, parseFrom } from "../dispatch-outbox/config.ts";
import { EMAIL_PATTERN, escapeHtml, oneLine } from "../dispatch-outbox/messages.ts";
import { selectEmailAdapter, sendEmail } from "../dispatch-outbox/providers.ts";
import { UUID } from "../_shared/uuid.ts";

type DbError = { code?: string; message?: string } | null;

/** The parts of the Supabase client this function uses, as the caller and as the service role. */
export interface PeoPortalClient {
  auth: {
    getUser: () => PromiseLike<{ data: { user: { id: string } | null } }>;
    admin: { createUser: (input: { email: string; email_confirm: boolean }) => PromiseLike<{ error: DbError }> };
  };
  rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: DbError }>;
  storage: { from: (bucket: string) => { createSignedUrl: (path: string, seconds: number) => PromiseLike<{ data: { signedUrl: string } | null; error: unknown }> } };
}

export interface PeoPortalDeps {
  env: (name: string) => string | undefined;
  createClient: (url: string, key: string, options?: { global?: { headers?: Record<string, string> } }) => PeoPortalClient;
  fetch: typeof fetch;
  log: (line: string) => void;
}

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

/** The database's refusals that are sentences for the person, and the status each answers with. */
const IN_WORDS: Record<string, number> = { "22023": 400, "42501": 403, PT404: 404, "55000": 409, PT423: 423 };

const positive = (v: unknown, max: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= max;

interface Invited { id?: number; email?: string; name?: string | null; peo_name?: string; firm_name?: string; expires_at?: string }

/** What the person at the PEO reads. DRAFT: NOT LEGALLY REVIEWED (docs/LEGAL_REVIEW.md); the portal stays off until counsel words it. */
export function invitationEmail(row: Required<Omit<Invited, "id" | "name">> & { name?: string | null }, link: string) {
  const firm = oneLine(row.firm_name, 80) ?? "";
  const peo = oneLine(row.peo_name, 80) ?? "";
  const lines = [
    row.name ? `Hello ${oneLine(row.name, 100)},` : "Hello,",
    `${firm} would like you to read the submissions it sends to ${peo} in Nevermore, instead of in email attachments.`,
    `Sign in with this email address, ${row.email}. We email you a code each time; there is no password.`,
    `Submissions hold employees' personal information. Only you may use this sign-in, and only to consider a quote from ${peo}.`,
    `This invitation works until ${row.expires_at.slice(0, 10)}. If you weren't expecting it, ignore this email.`,
  ];
  return {
    subject: `${firm} invited you to read its submissions to ${peo}`,
    text: [...lines.slice(0, 2), link, ...lines.slice(2)].join("\n\n"),
    html: `${lines.slice(0, 2).map((l) => `<p>${escapeHtml(l)}</p>`).join("")}<p><a href="${escapeHtml(link)}">Open the PEO portal</a></p>${lines.slice(2).map((l) => `<p>${escapeHtml(l)}</p>`).join("")}`,
  };
}

export async function handlePeoPortalRequest(req: Request, deps: PeoPortalDeps): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  if (!bearerToken(req.headers.get("Authorization"))) return json({ error: "Sign in first." }, 401);
  const url = deps.env("SUPABASE_URL");
  const anonKey = deps.env("SUPABASE_ANON_KEY");
  const serviceKey = deps.env("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anonKey || !serviceKey) {
    deps.log("PEO_PORTAL_CONFIG_MISSING: SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY must be set");
    return json({ error: "The portal isn't available right now." }, 503);
  }
  const body = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  const asCaller = deps.createClient(url, anonKey, { global: { headers: { Authorization: req.headers.get("Authorization")! } } });
  const asService = () => deps.createClient(url, serviceKey);
  if (body.action === "invite") return invite(body, deps, asCaller, asService);
  if (body.action === "file") return file(body, deps, asCaller, asService);
  return json({ error: "That request is not valid." }, 400);
}

async function invite(body: Record<string, unknown>, deps: PeoPortalDeps, asCaller: PeoPortalClient, asService: () => PeoPortalClient): Promise<Response> {
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  if (typeof body.firm_id !== "string" || !UUID.test(body.firm_id) || !positive(body.peo_id, Number.MAX_SAFE_INTEGER)) return json({ error: "That request is not valid." }, 400);
  if (email.length > 254 || !EMAIL_PATTERN.test(email)) return json({ error: "Check the email address." }, 400);
  // Everything the email needs, before anything is recorded.
  const adapter = selectEmailAdapter(deps.env);
  const appBase = parseBaseUrl(deps.env("APP_BASE_URL"));
  const from = parseFrom(deps.env("EMAIL_FROM"));
  if (!appBase || !from || !adapter.ok) {
    deps.log("PEO_PORTAL_CONFIG_MISSING: APP_BASE_URL, EMAIL_FROM and the mail provider's key must all be set");
    return json({ error: "Invitations can't be emailed right now." }, 503);
  }
  const made = await asCaller.rpc("invite_peo_underwriter", { p_firm_id: body.firm_id, p_peo_id: body.peo_id, p_email: email, p_name: oneLine(body.name, 200) });
  if (made.error) {
    const status = IN_WORDS[made.error.code ?? ""];
    deps.log(`PEO_PORTAL_REFUSED action=invite code=${made.error.code ?? "unknown"}`);
    return status && made.error.message ? json({ error: made.error.message }, status) : json({ error: "Something went wrong. Try again." }, 500);
  }
  const row = made.data as Invited | null;
  if (!row?.id || !row.email || !row.peo_name || !row.firm_name || !row.expires_at) {
    deps.log("PEO_PORTAL_FAILED action=invite step=read_result");
    return json({ error: "Something went wrong. Try again." }, 500);
  }
  // An account for the address, so that a code can be sent to it: with no password, it opens only to whoever reads that mailbox. One that is there already is used as it is.
  const account = await asService().auth.admin.createUser({ email: row.email, email_confirm: true });
  if (account.error && account.error.code !== "email_exists" && account.error.code !== "user_already_exists") {
    deps.log(`PEO_PORTAL_FAILED action=invite step=account code=${account.error.code ?? "unknown"}`);
    return json({ error: "The invitation was recorded, but the email wasn't sent. Invite them again." }, 500);
  }
  const message = { from, to: [row.email], ...invitationEmail({ email: row.email, name: row.name, peo_name: row.peo_name, firm_name: row.firm_name, expires_at: row.expires_at }, `${appBase}/portal`) };
  const key = `peo-portal-invitation:${row.id}`;
  let sent = await sendEmail(adapter.adapter, message, key, { fetch: deps.fetch });
  if (!sent.ok && sent.ambiguous) sent = await sendEmail(adapter.adapter, message, key, { fetch: deps.fetch });
  if (!sent.ok) deps.log(`PEO_PORTAL_FAILED action=invite step=email kind=${sent.kind}`);
  return json({ ok: true, delivery: sent.ok ? "sent" : sent.ambiguous ? "unknown" : "failed" });
}

async function file(body: Record<string, unknown>, deps: PeoPortalDeps, asCaller: PeoPortalClient, asService: () => PeoPortalClient): Promise<Response> {
  if (!positive(body.quote_request_id, Number.MAX_SAFE_INTEGER) || !positive(body.n, 1000)) return json({ error: "That request is not valid." }, 400);
  const { data: { user } } = await asCaller.auth.getUser();
  if (!user) return json({ error: "Sign in first." }, 401);
  const db = asService();
  const failed = (step: string, code: string | undefined) => {
    deps.log(`PEO_PORTAL_FAILED action=file step=${step} code=${code ?? "unknown"}`);
    return json({ error: "Something went wrong. Try again." }, 500);
  };
  const found = await db.rpc("peo_portal_file", { p_user_id: user.id, p_quote_request_id: body.quote_request_id, p_n: body.n });
  if (found.error) return failed("find", found.error.code);
  const at = found.data as { bucket?: unknown; path?: unknown; name?: unknown } | null;
  if (!at || typeof at.bucket !== "string" || typeof at.path !== "string" || typeof at.name !== "string") return json({ error: "This file isn't open to you any more." }, 410);
  const signed = await db.storage.from(at.bucket).createSignedUrl(at.path, 60);
  if (signed.error || !signed.data?.signedUrl) return failed("sign", undefined);
  const bytes = await deps.fetch(signed.data.signedUrl);
  if (!bytes.ok || !bytes.body) return failed("fetch", String(bytes.status));
  return new Response(bytes.body, {
    status: 200,
    headers: { ...corsHeaders, "Content-Type": "application/octet-stream", "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(at.name)}` },
  });
}
