import { describe, expect, it, vi } from "vitest";
import { handlePeoPortalRequest, type PeoPortalClient, type PeoPortalDeps } from "./handler";

const FIRM = "33333333-3333-4333-8333-333333333333";
const ENV: Record<string, string> = {
  SUPABASE_URL: "https://p.supabase.co", SUPABASE_ANON_KEY: "anon", SUPABASE_SERVICE_ROLE_KEY: "service", RESEND_API_KEY: "re_key",
  EMAIL_FROM: "Nevermore <hello@mail.nevermorepeo.com>", APP_BASE_URL: "https://nevermorepeo.com",
};
const MADE = { id: 7, email: "dana@peo.test", name: "Dana", peo_name: "Insperity", firm_name: "Acme <Brokers>", expires_at: "2027-01-07T10:00:00Z" };
const FILE = { bucket: "bundle-links", path: "11/folder/1-packet.pdf", name: "packet.pdf" };

interface Options {
  env?: Record<string, string | undefined>;
  user?: { id: string } | null;
  rpc?: { data?: unknown; error?: { code?: string; message?: string } };
  account?: { code?: string } | null;
  provider?: number;
  storage?: number;
}

// The seams are the request in; the database, sign-in service and storage; and the mail provider: all faked. `steps` is the order things happened in, and as whom.
function setup(o: Options = {}) {
  const steps: string[] = [];
  const args: Record<string, unknown>[] = [];
  const logs: string[] = [];
  const mail: { to: string[]; subject: string; text: string; html: string }[] = [];
  const createClient = (_url: string, key: string): PeoPortalClient => {
    const as = key === "service" ? "service" : "caller";
    return {
      auth: {
        getUser: async () => ({ data: { user: o.user === undefined ? { id: "u-dana" } : o.user } }),
        admin: { createUser: async (input) => { steps.push(`${as}:account:${input.email}`); return { error: o.account ?? null }; } },
      },
      rpc: async (fn, a) => { steps.push(`${as}:${fn}`); args.push(a); return { data: o.rpc?.data ?? null, error: o.rpc?.error ?? null }; },
      storage: { from: (bucket) => ({ createSignedUrl: async (path, seconds) => { steps.push(`${as}:sign:${bucket}/${path}:${seconds}`); return { data: { signedUrl: "https://p.supabase.co/signed" }, error: null }; } }) },
    };
  };
  const deps: PeoPortalDeps = {
    env: (n) => ({ ...ENV, ...o.env })[n],
    createClient,
    fetch: vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "https://p.supabase.co/signed") return new Response("bytes", { status: o.storage ?? 200 });
      steps.push("email");
      mail.push(JSON.parse(String(init?.body)));
      return new Response(JSON.stringify({ id: "msg_1" }), { status: o.provider ?? 200 });
    }) as unknown as typeof fetch,
    log: (l) => logs.push(l),
  };
  return { deps, steps, args, logs, mail };
}

const post = (body: unknown, auth: string | null = "Bearer jwt") =>
  new Request("https://f.example/peo-portal", { method: "POST", headers: { "Content-Type": "application/json", ...(auth ? { Authorization: auth } : {}) }, body: JSON.stringify(body) });
const INVITE = { action: "invite", firm_id: FIRM, peo_id: 3, email: " Dana@PEO.test ", name: "Dana" };

describe("letting someone at a PEO in", () => {
  // Catches: an invitation recorded as the service role (past the firm check), or a code asked for by an address that has no account.
  it("records it as the member, makes the account, then emails where to sign in", async () => {
    const t = setup({ rpc: { data: MADE } });
    const res = await handlePeoPortalRequest(post(INVITE), t.deps);
    expect([res.status, await res.json()]).toEqual([200, { ok: true, delivery: "sent" }]);
    expect(t.steps).toEqual(["caller:invite_peo_underwriter", "service:account:dana@peo.test", "email"]);
    expect(t.args[0]).toEqual({ p_firm_id: FIRM, p_peo_id: 3, p_email: "dana@peo.test", p_name: "Dana" });
    expect(t.mail[0].to).toEqual(["dana@peo.test"]);
    expect(t.mail[0].text).toContain("https://nevermorepeo.com/portal");
    expect(t.mail[0].html).toContain("Acme &lt;Brokers&gt;");
  });

  it("uses the account an address already has", async () => {
    const t = setup({ rpc: { data: MADE }, account: { code: "email_exists" } });
    expect((await handlePeoPortalRequest(post(INVITE), t.deps)).status).toBe(200);
    expect(t.mail).toHaveLength(1);
  });

  // Catches: an account or an email for an invitation the database refused, the portal being off included.
  it.each([["55000", 409], ["42501", 403], ["22023", 400], ["XX000", 500]])("does nothing more when the database refuses with %s", async (code, status) => {
    const t = setup({ rpc: { error: { code, message: "In the database's words." } } });
    const res = await handlePeoPortalRequest(post(INVITE), t.deps);
    expect(res.status).toBe(status);
    expect((await res.json()).error).toBe(code === "XX000" ? "Something went wrong. Try again." : "In the database's words.");
    expect(t.steps).toEqual(["caller:invite_peo_underwriter"]);
  });

  it("says so when the account can't be made or the email doesn't go", async () => {
    const noAccount = setup({ rpc: { data: MADE }, account: { code: "over_limit" } });
    expect((await handlePeoPortalRequest(post(INVITE), noAccount.deps)).status).toBe(500);
    expect(noAccount.mail).toHaveLength(0);
    const noMail = setup({ rpc: { data: MADE }, provider: 422 });
    expect(await (await handlePeoPortalRequest(post(INVITE), noMail.deps)).json()).toEqual({ ok: true, delivery: "failed" });
    expect(noMail.logs.join()).not.toContain("dana");
  });

  it("records nothing for a request that can't be carried out", async () => {
    for (const [body, env, status] of [[{ ...INVITE, email: "nope" }, {}, 400], [{ ...INVITE, firm_id: "x" }, {}, 400], [INVITE, { APP_BASE_URL: undefined }, 503], [{ action: "other" }, {}, 400]] as const) {
      const t = setup({ env, rpc: { data: MADE } });
      expect((await handlePeoPortalRequest(post(body), t.deps)).status).toBe(status);
      expect(t.steps).toEqual([]);
    }
  });
});

describe("handing an underwriter one file", () => {
  const ASK = { action: "file", quote_request_id: 11, n: 1 };

  // Catches: the browser learning where a file is stored, or saying for itself who is asking.
  it("asks for the account that signed in, signs the file for 60 seconds and passes the bytes on", async () => {
    const t = setup({ rpc: { data: FILE } });
    const res = await handlePeoPortalRequest(post({ ...ASK, p_user_id: "someone-else" }), t.deps);
    expect([res.status, await res.text()]).toEqual([200, "bytes"]);
    expect(t.steps).toEqual(["service:peo_portal_file", "service:sign:bundle-links/11/folder/1-packet.pdf:60"]);
    expect(t.args[0]).toEqual({ p_user_id: "u-dana", p_quote_request_id: 11, p_n: 1 });
    expect(JSON.stringify([...res.headers])).not.toContain("folder");
  });

  it("hands out nothing to someone signed out, or for a file not open to them", async () => {
    const out = setup({ user: null, rpc: { data: FILE } });
    expect((await handlePeoPortalRequest(post(ASK), out.deps)).status).toBe(401);
    expect((await handlePeoPortalRequest(post(ASK, null), out.deps)).status).toBe(401);
    expect(out.steps).toEqual([]);
    const ended = setup({ rpc: { data: null } });
    expect((await handlePeoPortalRequest(post(ASK), ended.deps)).status).toBe(410);
    expect(ended.steps).toEqual(["service:peo_portal_file"]);
  });

  it("answers a failure without the path", async () => {
    const t = setup({ rpc: { data: FILE }, storage: 404 });
    const res = await handlePeoPortalRequest(post(ASK), t.deps);
    expect(res.status).toBe(500);
    expect((await res.text()) + t.logs.join()).not.toContain("folder");
  });
});
