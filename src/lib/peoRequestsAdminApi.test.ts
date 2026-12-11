import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: (...args: unknown[]) => rpc(...args) } }));

const { fetchPeoRequests } = await import("./peoRequestsAdminApi");

const row = (over: Record<string, unknown> = {}) => ({
  id: 7, name: "Dana Cole", email: "dana@peo.example", peo_name: "Acme PEO", role: "Underwriting lead", message: "Email packets to uw@peo.example",
  referral_code: "ref1", utm_source: null, utm_medium: null, utm_campaign: null, created_at: "2026-12-03T10:00:00Z", ...over,
});

describe("fetchPeoRequests", () => {
  beforeEach(() => rpc.mockReset());

  // Catches: the list asks for the wrong function or a limit the database would clamp differently from what the page shows.
  it("asks the database for the newest requests and reads each one into the page's words", async () => {
    rpc.mockResolvedValue({ data: [row(), row({ id: 6, role: null, message: null, referral_code: null })], error: null });
    const list = await fetchPeoRequests();
    expect(rpc).toHaveBeenCalledWith("peo_requests_list", { p_limit: 100 });
    expect(list).toHaveLength(2);
    expect(list[0]).toEqual({
      id: 7, name: "Dana Cole", email: "dana@peo.example", peoName: "Acme PEO", role: "Underwriting lead", message: "Email packets to uw@peo.example",
      referralCode: "ref1", utmSource: null, utmMedium: null, utmCampaign: null, createdAt: "2026-12-03T10:00:00Z",
    });
    expect(list[1]).toMatchObject({ role: null, message: null, referralCode: null });
  });

  // Catches: a database that answers nothing shows an error instead of an empty list.
  it("reads no data as no requests", async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    expect(await fetchPeoRequests()).toEqual([]);
  });

  // Catches: a person who lost the admin role sees "Couldn't load" and keeps retrying, instead of being told why.
  it("says so when the database refuses a person who is not an admin", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "Admin access required", code: "42501" } });
    await expect(fetchPeoRequests()).rejects.toThrow("You don't have admin access.");
  });

  it("says the list could not be loaded for any other failure", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "boom", code: "XX000" } });
    await expect(fetchPeoRequests()).rejects.toThrow("Couldn't load the PEO requests.");
  });
});
