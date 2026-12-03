import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: (...args: unknown[]) => rpc(...args) } }));

const { recordFirmSource, fetchSignupSources } = await import("./signupSourceApi");

const source = { referral_code: "partner-one", utm_source: "newsletter", utm_medium: null, utm_campaign: "dec-launch" };

describe("recordFirmSource", () => {
  beforeEach(() => rpc.mockReset());

  // Catches: the codes are sent under other names, or sent for the wrong firm.
  it("sends the firm and the four codes as the database names them", async () => {
    rpc.mockResolvedValue({ data: true, error: null });
    expect(await recordFirmSource("firm-1", source)).toBe(true);
    expect(rpc).toHaveBeenCalledWith("record_firm_source", {
      p_firm_id: "firm-1", p_referral_code: "partner-one", p_utm_source: "newsletter", p_utm_medium: null, p_utm_campaign: "dec-launch",
    });
  });

  // Catches: a visitor who came by no tagged link makes a call that can only do nothing.
  it("asks nothing of the database when there is no source", async () => {
    expect(await recordFirmSource("firm-1", null)).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });

  // Catches: a failed record breaks the sign-up it comes after. The firm exists; a missing source costs nothing else.
  it("never throws when the database refuses", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "boom", code: "XX000" } });
    expect(await recordFirmSource("firm-1", source)).toBe(false);
  });

  it("never throws when the call itself fails", async () => {
    rpc.mockRejectedValueOnce(new Error("offline"));
    expect(await recordFirmSource("firm-1", source)).toBe(false);
  });
});

describe("fetchSignupSources", () => {
  beforeEach(() => rpc.mockReset());

  it("reads each count into the page's words", async () => {
    rpc.mockResolvedValue({
      data: [
        { door: "firm", referral_code: "partner-one", utm_source: null, utm_medium: null, utm_campaign: null, count: 3 },
        { door: "peo", referral_code: null, utm_source: "newsletter", utm_medium: "email", utm_campaign: null, count: 1 },
      ],
      error: null,
    });
    expect(await fetchSignupSources()).toEqual([
      { door: "firm", referralCode: "partner-one", utmSource: null, utmMedium: null, utmCampaign: null, count: 3 },
      { door: "peo", referralCode: null, utmSource: "newsletter", utmMedium: "email", utmCampaign: null, count: 1 },
    ]);
    expect(rpc).toHaveBeenCalledWith("admin_signup_sources", undefined);
  });

  it("reads no data as no counts", async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    expect(await fetchSignupSources()).toEqual([]);
  });

  it("says so when the database refuses a person who is not an admin", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "Admin access required", code: "42501" } });
    await expect(fetchSignupSources()).rejects.toThrow("You don't have admin access.");
  });

  it("says the counts could not be loaded for any other failure", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "boom", code: "XX000" } });
    await expect(fetchSignupSources()).rejects.toThrow("Couldn't load where sign-ups came from.");
  });
});
