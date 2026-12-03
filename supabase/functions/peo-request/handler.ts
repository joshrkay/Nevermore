// peo-request takes the request on the public /peos page (docs/SIGNUP_FLOWS_SPEC.md, W-6): a person at a PEO says how they want to be sent submissions. Nobody signs in: the page
// posts the visitor's words and the token Cloudflare Turnstile's widget gave, this function checks the token with Turnstile (siteverify, with the visitor's address) and only
// then asks the database, as the service role, to keep the request (public.request_peo_listing). The database does not answer a browser, so the check cannot be skipped. With no
// secret configured it refuses: it is never open without the check. It makes no account, no listing and no firm's lead. index.ts wires in Deno and the real client; the tests wire in fakes.

import { callerAddress, checkToken } from "../_shared/turnstile.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
  "Cache-Control": "no-store",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex",
};

type RpcResult = { data: unknown; error: { code?: string; message?: string } | null };

export interface PeoRequestClient {
  rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<RpcResult>;
}

export interface PeoRequestDeps {
  env: (name: string) => string | undefined;
  createClient: (url: string, key: string) => PeoRequestClient;
  fetch: (url: string, init: RequestInit) => Promise<Response>;
  log: (line: string) => void;
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

/** The words for a function that is not set up, or whose check cannot be made: the form shows them as they are. */
export const NOT_AVAILABLE = "Sending a request isn't available right now";

const NO_TOKEN = "Confirm you are not a robot, then try again.";

/** Something on our side failed: try again. The log names the step's code, never a message (it can hold what the visitor typed) and never the token. */
function failed(deps: PeoRequestDeps, code: string | undefined): Response {
  deps.log(`PEO_REQUEST_FAILED step=request code=${code ?? "unknown"}`);
  return json({ error: "Couldn't send your request. Try again." }, 500);
}

/** A field as the database takes it: text, or nothing. */
const text = (value: unknown) => (typeof value === "string" ? value : null);

export async function handlePeoRequest(req: Request, deps: PeoRequestDeps): Promise<Response> {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  // A POST only: a token in a URL would be in the platform's request log.
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  // Never open without the check: with no secret, or no database to write to, nothing is asked of anyone.
  const secret = deps.env("TURNSTILE_SECRET_KEY")?.trim();
  const url = deps.env("SUPABASE_URL")?.trim();
  const key = deps.env("SUPABASE_SERVICE_ROLE_KEY")?.trim();
  if (!secret || !url || !key) return json({ error: NOT_AVAILABLE }, 503);
  let body: Record<string, unknown>;
  try {
    body = ((await req.json()) ?? {}) as Record<string, unknown>;
  } catch {
    return json({ error: NO_TOKEN }, 400);
  }
  // Turnstile's tokens are at most 2,048 characters. A request with none, or with one that cannot be a token, is never sent on.
  const token = typeof body.token === "string" ? body.token.trim() : "";
  if (!token || token.length > 2048) return json({ error: NO_TOKEN }, 400);
  const verdict = await checkToken(deps, secret, token, callerAddress(req));
  if (verdict === "unavailable") {
    deps.log("PEO_REQUEST_FAILED step=turnstile");
    return json({ error: NOT_AVAILABLE }, 503);
  }
  if (verdict === "failed") return json({ error: "The check didn't pass. Try again." }, 403);
  const db = deps.createClient(url, key);
  const made = await db.rpc("request_peo_listing", {
    p_name: text(body.name),
    p_email: text(body.email),
    p_peo_name: text(body.peo),
    p_role: text(body.role),
    p_message: text(body.message),
    p_referral_code: text(body.referral_code),
    p_utm_source: text(body.utm_source),
    p_utm_medium: text(body.utm_medium),
    p_utm_campaign: text(body.utm_campaign),
  });
  if (made.error) {
    // The database wrote the words of a refused field (22023) for a visitor; nothing else is shown.
    if (made.error.code === "22023" && made.error.message) return json({ error: made.error.message }, 422);
    return failed(deps, made.error.code);
  }
  if (made.data !== "taken" && made.data !== "busy") return failed(deps, "answer");
  return json({ answer: made.data });
}
