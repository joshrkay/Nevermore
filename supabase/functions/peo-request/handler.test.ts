// The peo-request function through its request and response (D-13 seam 4), Turnstile and the database faked (docs/SIGNUP_FLOWS_SPEC.md, W-6).
import { describe, expect, it, vi } from "vitest";
import { handlePeoRequest, NOT_AVAILABLE, type PeoRequestClient, type PeoRequestDeps } from "./handler";

const ENV: Record<string, string> = { SUPABASE_URL: "https://p.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "service-key", TURNSTILE_SECRET_KEY: "turnstile-secret" };

interface Options {
  env?: Record<string, string | undefined>;
  rpc?: { data?: unknown; error?: { code?: string; message?: string } | null };
  /** What Turnstile's siteverify answers; a function to throw (the provider unreachable). */
  siteverify?: () => Promise<Response>;
}

function setup(o: Options = {}) {
  const logs: string[] = [];
  const env = { ...ENV, ...o.env };
  const rpc = vi.fn(async (_fn: string, _args: Record<string, unknown>) => ({ data: o.rpc?.data ?? "taken", error: o.rpc?.error ?? null }));
  const db: PeoRequestClient = { rpc };
  const createClient = vi.fn((_url: string, _key: string) => db);
  const fetch = vi.fn(async (_url: string, _init: RequestInit) => (o.siteverify ? o.siteverify() : new Response(JSON.stringify({ success: true }), { status: 200 })));
  const deps: PeoRequestDeps = { env: (n) => env[n], createClient, fetch, log: (l) => logs.push(l) };
  return { deps, rpc, createClient, fetch, logs };
}

const FORM = {
  name: "Dana Reyes", email: "dana@peo.example", peo: "Example PEO", role: "Channel manager", message: "We take groups of 10 to 75.",
  referral_code: "partner-1", utm_source: "newsletter", utm_medium: "email", utm_campaign: "dec.launch", token: "turnstile-token-from-the-widget",
};

const post = (body: unknown, headers: Record<string, string> = {}) =>
  new Request("https://p.supabase.co/functions/v1/peo-request", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Forwarded-For": "203.0.113.7, 10.0.0.1", ...headers },
    body: JSON.stringify(body),
  });

describe("peo-request: never open without the check", () => {
  // Break caught: with no Turnstile secret the function skips the check and takes the request (the captcha would be a switch anyone can find off).
  it("refuses, and calls neither Turnstile nor the database, when no secret is configured", async () => {
    for (const secret of [undefined, "", "   "]) {
      const t = setup({ env: { TURNSTILE_SECRET_KEY: secret } });
      const res = await handlePeoRequest(post(FORM), t.deps);
      expect(res.status).toBe(503);
      expect(await res.json()).toEqual({ error: NOT_AVAILABLE });
      expect(t.fetch).not.toHaveBeenCalled();
      expect(t.rpc).not.toHaveBeenCalled();
    }
  });

  // Break caught: a function that cannot reach its database still answers as if it had kept the request.
  it("refuses when the database is not configured", async () => {
    for (const name of ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"]) {
      const t = setup({ env: { [name]: undefined } });
      const res = await handlePeoRequest(post(FORM), t.deps);
      expect(res.status).toBe(503);
      expect(t.rpc).not.toHaveBeenCalled();
    }
  });
});

describe("peo-request: a visitor who passes the check", () => {
  // Break caught: the token is not checked with Turnstile's own address and secret, the visitor's address is not passed on as remoteip, or the request is kept some other way than
  // as the service role through request_peo_listing.
  it("checks the token with Turnstile, with the visitor's address, and only then asks the database as the service role", async () => {
    const t = setup();
    const res = await handlePeoRequest(post(FORM), t.deps);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ answer: "taken" });
    expect(t.fetch).toHaveBeenCalledTimes(1);
    const [url, init] = t.fetch.mock.calls[0];
    expect(url).toBe("https://challenges.cloudflare.com/turnstile/v0/siteverify");
    expect(Object.fromEntries(new URLSearchParams(String(init.body)))).toEqual({ secret: "turnstile-secret", response: FORM.token, remoteip: "203.0.113.7" });
    expect(t.createClient).toHaveBeenCalledWith("https://p.supabase.co", "service-key");
    expect(t.rpc).toHaveBeenCalledWith("request_peo_listing", {
      p_name: "Dana Reyes", p_email: "dana@peo.example", p_peo_name: "Example PEO", p_role: "Channel manager", p_message: "We take groups of 10 to 75.",
      p_referral_code: "partner-1", p_utm_source: "newsletter", p_utm_medium: "email", p_utm_campaign: "dec.launch",
    });
  });

  // Break caught: a field that is not text (a number, an object) reaches the database as something it did not expect.
  it("passes a field that is not text as nothing", async () => {
    const t = setup();
    await handlePeoRequest(post({ ...FORM, role: 7, message: { a: 1 }, utm_source: ["x"] }), t.deps);
    expect(t.rpc.mock.calls[0][1]).toMatchObject({ p_role: null, p_message: null, p_utm_source: null });
  });

  // Break caught: the function invents an answer, or shows the visitor something the database did not say.
  it("passes on taken and busy as they are, and nothing else", async () => {
    for (const answer of ["taken", "busy"]) {
      const res = await handlePeoRequest(post(FORM), setup({ rpc: { data: answer } }).deps);
      expect(await res.json()).toEqual({ answer });
    }
    const odd = await handlePeoRequest(post(FORM), setup({ rpc: { data: "something else" } }).deps);
    expect(odd.status).toBe(500);
    expect(await odd.json()).toEqual({ error: "Couldn't send your request. Try again." });
  });
});

describe("peo-request: a visitor who does not pass the check", () => {
  // Break caught: a request whose token Turnstile rejects (a bot, a replayed or expired token) is still kept.
  it("is refused, and the database is never asked, when Turnstile says the token is no good", async () => {
    const t = setup({ siteverify: async () => new Response(JSON.stringify({ success: false }), { status: 200 }) });
    const res = await handlePeoRequest(post(FORM), t.deps);
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "The check didn't pass. Try again." });
    expect(t.rpc).not.toHaveBeenCalled();
  });

  // Break caught: a provider that is down, slow or answers nonsense lets the request through (the form must close, not open).
  it.each([
    ["unreachable", async () => { throw new Error("offline"); }],
    ["an error status", async () => new Response("no", { status: 500 })],
    ["no verdict", async () => new Response(JSON.stringify({}), { status: 200 })],
    ["not JSON", async () => new Response("<html>", { status: 200 })],
  ])("is never kept when Turnstile is %s", async (_name, siteverify) => {
    const t = setup({ siteverify });
    const res = await handlePeoRequest(post(FORM), t.deps);
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: NOT_AVAILABLE });
    expect(t.rpc).not.toHaveBeenCalled();
  });

  // Break caught: a request with no token, or one that cannot be a token, is sent on to Turnstile or the database.
  it.each([[undefined], [""], ["   "], ["x".repeat(2049)], [42]])("never sends on a token of %j", async (token) => {
    const t = setup();
    const res = await handlePeoRequest(post({ ...FORM, token }), t.deps);
    expect(res.status).toBe(400);
    expect(t.fetch).not.toHaveBeenCalled();
    expect(t.rpc).not.toHaveBeenCalled();
  });

  it("is refused when the body is not JSON", async () => {
    const t = setup();
    const res = await handlePeoRequest(new Request("https://p.supabase.co/functions/v1/peo-request", { method: "POST", body: "{not json" }), t.deps);
    expect(res.status).toBe(400);
    expect(t.rpc).not.toHaveBeenCalled();
  });
});

describe("peo-request: what the database refuses", () => {
  // Break caught: the database's words for a refused field (22023) are hidden from the visitor, so they cannot fix it.
  it("shows a refused field's words as the database wrote them", async () => {
    const t = setup({ rpc: { error: { code: "22023", message: "Enter your name." } } });
    const res = await handlePeoRequest(post(FORM), t.deps);
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ error: "Enter your name." });
  });

  // Break caught: any other failure leaks a database message (which can hold what the visitor typed) or logs the visitor's words or token.
  it("shows nothing of any other failure but a plain sentence, and logs only the code", async () => {
    const t = setup({ rpc: { error: { code: "XX000", message: "relation foo failed for dana@peo.example" } } });
    const res = await handlePeoRequest(post(FORM), t.deps);
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "Couldn't send your request. Try again." });
    expect(t.logs).toEqual(["PEO_REQUEST_FAILED step=request code=XX000"]);
  });

  // Break caught: the token reaches the database or the log.
  it("sends the token to Turnstile only, and logs nothing of it", async () => {
    const t = setup({ rpc: { error: { code: "XX000", message: "x" } } });
    await handlePeoRequest(post(FORM), t.deps);
    expect(JSON.stringify(t.rpc.mock.calls)).not.toContain(FORM.token);
    expect(t.logs.join("\n")).not.toContain(FORM.token);
  });
});

describe("peo-request: the request itself", () => {
  // Break caught: a preflight is refused (the page's own browser cannot call it), or a GET carries a token in a URL that the platform logs.
  it("answers a preflight, and nothing but a POST", async () => {
    const t = setup();
    const pre = await handlePeoRequest(new Request("https://p.supabase.co/functions/v1/peo-request", { method: "OPTIONS" }), t.deps);
    expect(pre.status).toBe(200);
    const get = await handlePeoRequest(new Request("https://p.supabase.co/functions/v1/peo-request?token=abc", { method: "GET" }), t.deps);
    expect(get.status).toBe(405);
    expect(t.fetch).not.toHaveBeenCalled();
  });
});
