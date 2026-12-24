// A PEO's answer from its bundle link (R-1.1, R-1.2) through the function's request and response, the database, the storage and the scanner faked.
import { describe, expect, it, vi } from "vitest";
import { handleBundleLinkRequest, type BundleLinkClient, type BundleLinkDeps } from "./handler";
import { offerOf, offerWords } from "./answer";

const TOKEN = "Abc123_-Abc123_-Abc123_-Abc123_-Abc123_-xyz";
const ANSWER = "3f0f5a2e-7a5e-4c1b-9d43-0a1b2c3d4e5f";
const SESSION = "7b1f0c52-3c43-4d5e-9a58-0e6a2b9f4c11";
const PDF = "%PDF-1.7 a quote";
const VIRUS = "%PDF-1.7 VIRUS";

function setup(o: { env?: Record<string, string | undefined>; can?: string; answer?: unknown; attachment?: string; storeFails?: boolean; scannerDown?: boolean } = {}) {
  const env: Record<string, string | undefined> = {
    SUPABASE_URL: "https://p.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "service-key", PEO_MAIL_RECEIVING: "on",
    MALWARE_SCANNER: "http", MALWARE_SCANNER_URL: "https://scan.example/scan", MALWARE_SCANNER_TOKEN: "token", ...o.env,
  };
  const logs: string[] = [];
  let attachment = 0;
  const rpc = vi.fn(async (fn: string, _args: Record<string, unknown>) => {
    const data = fn === "bundle_link_can_answer" ? o.can ?? "open"
      : fn === "bundle_link_answer" ? o.answer ?? { state: "recorded", duplicate: false, message_id: 17, session_id: SESSION }
        : fn === "record_inbound_attachment" ? { id: ++attachment, status: o.attachment ?? "pending" } : null;
    return { data, error: null };
  });
  const upload = vi.fn(async (_path: string, _body: Uint8Array, _options: unknown) => ({ error: o.storeFails ? { code: "500" } : null }));
  const db = { rpc, storage: { from: vi.fn(() => ({ createSignedUrl: vi.fn(), upload })) } } as unknown as BundleLinkClient;
  const scan = vi.fn(async (_url: unknown, init?: RequestInit) => {
    if (o.scannerDown) return new Response("busy", { status: 503 });
    const sent = new TextDecoder().decode(init?.body as Uint8Array);
    return Response.json(sent.includes("VIRUS") ? { verdict: "infected", signature: "Test-Signature" } : { verdict: "clean" });
  });
  const deps: BundleLinkDeps = {
    env: (n) => env[n], createClient: () => db, fetch: vi.fn(async () => new Response("{}")) as unknown as typeof fetch,
    scanner: { fetch: scan as unknown as typeof fetch, connect: vi.fn() } as unknown as BundleLinkDeps["scanner"], log: (l) => logs.push(l),
  };
  const calls = (fn: string) => rpc.mock.calls.filter(([f]) => f === fn).map(([, a]) => a);
  return { deps, calls, upload, scan, logs };
}

// A multipart body as a browser sends it, built by hand so it is the same bytes in any test environment.
const BOUNDARY = "----test-boundary-7MA4YWxkTrZu0gW";
function answer(fields: Record<string, string> = {}, files: [string, string][] = []) {
  const all = { token: TOKEN, answer_id: ANSWER, name: "Rae Rep", email: "Rae@Insperity.example", message: "What is the renewal date?", offer: "", ...fields };
  const part = (disposition: string, type: string, value: string) => `--${BOUNDARY}\r\nContent-Disposition: form-data; ${disposition}\r\n${type}\r\n${value}\r\n`;
  const body = [
    ...Object.entries(all).map(([k, v]) => part(`name="${k}"`, "", v)),
    ...files.map(([name, text]) => part(`name="file"; filename="${name}"`, "Content-Type: application/pdf\r\n", text)),
    `--${BOUNDARY}--\r\n`,
  ].join("");
  return new Request("https://p.supabase.co/functions/v1/bundle-link", {
    method: "POST", headers: { "X-Forwarded-For": "203.0.113.7", "Content-Type": `multipart/form-data; boundary=${BOUNDARY}` }, body: new TextEncoder().encode(body),
  });
}
const send = async (t: ReturnType<typeof setup>, ...a: Parameters<typeof answer>) => {
  const res = await handleBundleLinkRequest(answer(...a), t.deps);
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
};

describe("bundle-link: a PEO answers from the page", () => {
  // Catches: the token sent to the database as it is, or the question lost between the page and the thread.
  it("records a question on the link's quote request, asking with hashes only", async () => {
    const t = setup();
    expect(await send(t)).toEqual({ status: 200, body: { state: "received", blocked: 0 } });
    expect(t.calls("bundle_link_can_answer")).toEqual([expect.objectContaining({ p_answer_id: ANSWER })]);
    expect(t.calls("bundle_link_answer")).toEqual([expect.objectContaining({ p_answer_id: ANSWER, p_from_address: "rae@insperity.example", p_from_name: "Rae Rep", p_body: "What is the renewal date?", p_quote_draft: null })]);
    expect(JSON.stringify([t.calls("bundle_link_answer"), t.calls("bundle_link_can_answer")])).not.toContain(TOKEN);
  });

  // Catches: a page that stores what a PEO wrote while receiving it is switched off (counsel has not reviewed that).
  it("takes nothing while receiving PEO mail is off, and the page isn't told it can", async () => {
    const t = setup({ env: { PEO_MAIL_RECEIVING: undefined } });
    expect((await send(t)).status).toBe(503);
    expect(t.calls("bundle_link_can_answer")).toEqual([]);
    const opened = { state: "open", company_name: "Reyes Bakery LLC" };
    const open = async (receiving: string | undefined) => {
      const s = setup({ env: { PEO_MAIL_RECEIVING: receiving } });
      s.deps.createClient = () => ({ rpc: async () => ({ data: opened, error: null }), storage: { from: vi.fn() } }) as unknown as BundleLinkClient;
      return (await handleBundleLinkRequest(new Request("https://p.supabase.co/f", { method: "POST", body: JSON.stringify({ token: TOKEN }) }), s.deps)).json();
    };
    expect(await open(undefined)).toEqual({ ...opened, answers: false });
    expect(await open("on")).toEqual({ ...opened, answers: true });
  });

  it("answers a dead link as gone and a link over its day's answers in words, before scanning or recording anything", async () => {
    const dead = setup({ can: "gone" });
    expect(await send(dead, {}, [["quote.pdf", PDF]])).toEqual({ status: 410, body: { state: "gone" } });
    const busy = setup({ can: "too_many" });
    expect((await send(busy, {}, [["quote.pdf", PDF]])).status).toBe(429);
    for (const t of [dead, busy]) {
      expect(t.scan).not.toHaveBeenCalled();
      expect(t.calls("bundle_link_answer")).toEqual([]);
    }
  });

  it.each([
    ["no address to answer", { email: "rae" }, 422],
    ["nothing said", { message: " " }, 422],
    ["no answer id", { answer_id: "1" }, 400],
    ["figures that aren't JSON", { offer: "{" }, 422],
  ])("refuses %s and records nothing", async (_why, fields, status) => {
    const t = setup();
    expect((await send(t, fields)).status).toBe(status);
    expect(t.calls("bundle_link_answer")).toEqual([]);
  });

  // Catches: a PEO's file stored without a scan, under another intake, or served as a type a browser would run.
  it("scans each file, then keeps it as an email's attachment is kept", async () => {
    const t = setup();
    expect((await send(t, { message: "" }, [["quote.pdf", PDF]])).status).toBe(200);
    expect(t.calls("record_inbound_attachment")).toEqual([expect.objectContaining({ p_message_id: 17, p_provider_attachment_id: "link-1", p_file_name: "quote.pdf" })]);
    expect(t.upload).toHaveBeenCalledWith(`${SESSION}/17/1-quote.pdf`, expect.anything(), { contentType: "application/octet-stream", upsert: true });
    expect(t.calls("finish_inbound_attachment")).toEqual([expect.objectContaining({ p_attachment_id: 1, p_verdict: "clean", p_bucket: "peo-mail", p_path: `${SESSION}/17/1-quote.pdf` })]);
  });

  it("drops an infected file's bytes, records it as blocked, and says how many were stopped", async () => {
    const t = setup();
    expect((await send(t, {}, [["bad.pdf", VIRUS], ["quote.pdf", PDF]])).body).toEqual({ state: "received", blocked: 1 });
    expect(t.calls("finish_inbound_attachment")[0]).toEqual({ p_attachment_id: 1, p_verdict: "infected", p_signature: "Test-Signature" });
    expect(t.upload).toHaveBeenCalledTimes(1);
  });

  // Catches: a message recorded without the file it speaks of, because the file was only checked afterwards.
  it("records nothing when a file is of a type not taken, or can't be scanned", async () => {
    const wrongType = setup();
    expect((await send(wrongType, {}, [["quote.exe", "MZ"]])).status).toBe(415);
    const down = setup({ scannerDown: true });
    expect((await send(down, {}, [["quote.pdf", PDF]])).status).toBe(503);
    const none = setup({ env: { MALWARE_SCANNER: undefined } });
    expect((await send(none, {}, [["quote.pdf", PDF]])).status).toBe(503);
    for (const t of [wrongType, down, none]) expect(t.calls("bundle_link_answer")).toEqual([]);
  });

  // Catches: an answer sent again after a failed store read twice by the AI or never read, or its kept files stored twice.
  it("finishes an answer sent again without repeating what was done", async () => {
    const first = setup({ storeFails: true });
    expect((await send(first, { offer: JSON.stringify({ kind: "estimate" }) }, [["quote.pdf", PDF]])).status).toBe(500);
    expect(first.calls("record_reply_suggestion")).toEqual([{ p_message_id: 17, p_status: "quoted" }]);
    const again = setup({ answer: { state: "recorded", duplicate: true, message_id: 17, session_id: SESSION }, attachment: "stored" });
    expect((await send(again, { offer: JSON.stringify({ kind: "estimate" }) }, [["quote.pdf", PDF]])).status).toBe(200);
    expect(again.upload).not.toHaveBeenCalled();
    expect(again.calls("record_reply_suggestion")).toEqual([]);
  });

  // Catches: figures that count as a quote before the broker has checked them, or that aren't there to read on the thread.
  it("keeps the figures as a draft, writes them out in the message, and suggests Quoted", async () => {
    const t = setup();
    await send(t, { offer: JSON.stringify({ kind: "firm_offer", adminFee: 95, adminFeeBasis: "per_employee_per_month", expiresOn: "2027-01-31", oneOffFees: null }) });
    expect(t.calls("bundle_link_answer")[0]).toMatchObject({
      p_body: "What is the renewal date?\n\nQuote: firm offer\nAdmin fee: $95 per employee per month\nExpires on: 2027-01-31",
      p_quote_draft: { kind: "firm_offer", adminFee: 95, adminFeeBasis: "per_employee_per_month", expiresOn: "2027-01-31" },
    });
    expect(t.calls("record_reply_suggestion")).toEqual([{ p_message_id: 17, p_status: "quoted" }]);
  });

  it("logs no name, address, message or file name", async () => {
    const t = setup({ storeFails: true });
    await send(t, {}, [["secret-name.pdf", PDF]]);
    expect(t.logs.length).toBeGreaterThan(0);
    expect(t.logs.join("\n")).not.toMatch(/rae|insperity|renewal|secret-name|Abc123/i);
  });
});

describe("offerOf", () => {
  // Catches: a figure a person typed dropped without a word, as a reading of a document may drop one.
  it.each([
    [{}, "estimate or a firm offer"],
    [{ kind: "estimate", adminFee: 95 }, "admin fee"],
    [{ kind: "estimate", adminFee: 0, adminFeeBasis: "percent_of_payroll", workersComp: [{ state: "ZZ", class_code: "8810", rate: 1 }] }, "workers' comp"],
    [{ kind: "estimate", medical: [{ plan: "A", tier: "family", monthly: 900 }, { plan: "a", tier: "family", monthly: 950 }] }, "medical"],
    [{ kind: "estimate", expiresOn: "2027-02-30" }, "expires"],
  ])("names what it can't take: %j", (given, words) => {
    const o = offerOf(given);
    expect("problem" in o && o.problem).toContain(words);
  });

  it("writes out every area given", () => {
    const o = offerOf({
      kind: "estimate", oneOffFees: [{ name: "Setup", amount: 500 }], workersComp: [{ state: "ny", class_code: "8810", rate: 0.2 }],
      unemployment: [{ state: "NY", charge: "peo_rate", rate: 2.5 }, { state: "NJ", charge: "employer_rate" }], medical: [{ plan: "Gold", tier: "family", monthly: 1900 }], startOn: "2027-02-01",
    });
    expect("draft" in o && offerWords(o.draft)).toBe([
      "Quote: estimate", "One-off fee: Setup, $500", "Workers' comp: NY 8810, $0.2 per $100 of payroll", "Unemployment tax: NY, 2.5% of taxable wages",
      "Unemployment tax: NJ, the employer's own rate", "Medical: Gold, family, $1900 a month", "Proposed start: 2027-02-01",
    ].join("\n"));
  });
});
