import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

const { requestPeoListing, peoRequestAvailable, NOT_AVAILABLE, PeoRequestError } = await import("./peoRequestApi");

// The /peos page posts to the peo-request function (W-6), which checks the Turnstile token and then asks the database; the page never asks the database itself.
const input = {
  name: "Dana Reyes", email: "dana@peo.example", peo: "Example PEO", role: "Channel manager", message: "We take groups of 10 to 75.",
  source: { referral_code: "partner-1", utm_source: "newsletter", utm_medium: "email", utm_campaign: null }, token: "turnstile-token",
};

const answer = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("VITE_SUPABASE_URL", "https://p.supabase.co");
  vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "publishable-key");
  vi.stubEnv("VITE_TURNSTILE_SITE_KEY", "site-key-123");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("requestPeoListing", () => {
  // Break caught: the form posts to the database (skipping the captcha), sends the wrong field names, forgets the Turnstile token, or drops the source codes.
  it("posts the visitor's words, the source codes and the Turnstile token to the peo-request function", async () => {
    fetchMock.mockResolvedValue(answer(200, { answer: "taken" }));
    expect(await requestPeoListing(input)).toBe("taken");
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://p.supabase.co/functions/v1/peo-request");
    expect(init.method).toBe("POST");
    expect(init.headers).toMatchObject({ "Content-Type": "application/json", apikey: "publishable-key" });
    expect(JSON.parse(init.body)).toEqual({
      name: "Dana Reyes", email: "dana@peo.example", peo: "Example PEO", role: "Channel manager", message: "We take groups of 10 to 75.",
      referral_code: "partner-1", utm_source: "newsletter", utm_medium: "email", utm_campaign: null, token: "turnstile-token",
    });
  });

  // Break caught: a visit that carried no source codes breaks the request, or sends the word "undefined".
  it("sends no source codes as nothing when there is no source", async () => {
    fetchMock.mockResolvedValue(answer(200, { answer: "taken" }));
    await requestPeoListing({ ...input, source: null });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({ referral_code: null, utm_source: null, utm_medium: null, utm_campaign: null });
  });

  // Break caught: a request the door had no room for is read as taken, so the visitor is thanked for a request nobody will see.
  it("answers busy when the door has had its share for the hour", async () => {
    fetchMock.mockResolvedValue(answer(200, { answer: "busy" }));
    expect(await requestPeoListing(input)).toBe("busy");
  });

  // Break caught: a visitor who left out a field sees "Couldn't send" and retypes the same thing, or a raw database error.
  it("says what is wrong in the database's own words when it refuses a field", async () => {
    fetchMock.mockResolvedValue(answer(422, { error: "Enter the name of your PEO." }));
    await expect(requestPeoListing(input)).rejects.toMatchObject({ kind: "invalid", message: "Enter the name of your PEO." });
  });

  // Break caught: the function's own sentences (check failed, not set up) are swallowed into the generic one.
  it.each([[NOT_AVAILABLE], ["The check didn't pass. Try again."], ["Confirm you are not a robot, then try again."]])("shows the function's sentence %j", async (words) => {
    fetchMock.mockResolvedValue(answer(503, { error: words }));
    await expect(requestPeoListing(input)).rejects.toMatchObject({ kind: "failed", message: words });
  });

  // Break caught: a database message, a stack or an unexpected body is shown to a visitor.
  it("shows nothing but a plain sentence for any other failure", async () => {
    fetchMock.mockResolvedValue(answer(500, { error: "relation peo_requests does not exist" }));
    await expect(requestPeoListing(input)).rejects.toMatchObject({ kind: "failed", message: "Couldn't send your request. Try again." });
    fetchMock.mockResolvedValue(new Response("<html>", { status: 502 }));
    await expect(requestPeoListing(input)).rejects.toBeInstanceOf(PeoRequestError);
    fetchMock.mockRejectedValue(new Error("offline"));
    await expect(requestPeoListing(input)).rejects.toMatchObject({ kind: "failed", message: "Couldn't send your request. Try again." });
  });

  // Break caught: an answer that is neither taken nor busy is treated as kept.
  it("does not take an answer it does not know", async () => {
    fetchMock.mockResolvedValue(answer(200, { answer: "maybe" }));
    await expect(requestPeoListing(input)).rejects.toMatchObject({ kind: "failed" });
  });
});

describe("peoRequestAvailable", () => {
  // Break caught: the form offered with no site key, so nobody can pass the check and the page looks broken.
  it("needs Turnstile's site key", () => {
    expect(peoRequestAvailable()).toBe(true);
    vi.stubEnv("VITE_TURNSTILE_SITE_KEY", "  ");
    expect(peoRequestAvailable()).toBe(false);
    vi.stubEnv("VITE_TURNSTILE_SITE_KEY", "");
    expect(peoRequestAvailable()).toBe(false);
  });
});
