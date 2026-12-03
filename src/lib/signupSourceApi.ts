import { supabase } from "@/integrations/supabase/client";
import { classifyApiError } from "@/lib/advisorApi";
import type { IntakeSource } from "@/data/intakeSource";

// Where a firm's sign-up came from (docs/SIGNUP_FLOWS_SPEC.md, W-7). The codes are the four an intake keeps (src/data/intakeSource.ts); the database tidies them again.

// The generated database types are made from the schema at the last regeneration and do not know these functions yet.
type Rpc = (fn: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string; code?: string } | null }>;
const rpc = (fn: string, args?: Record<string, unknown>) => (supabase.rpc as unknown as Rpc)(fn, args);

/**
 * Keeps the codes of the link the person came by on the firm they have just signed up, once. Best effort: it never throws, because the firm exists whatever happens here, and
 * a missing source costs nothing else. Asks nothing when there is no source. Answers whether the database kept one.
 */
export async function recordFirmSource(firmId: string, source: IntakeSource | null): Promise<boolean> {
  if (!source) return false;
  try {
    const { data, error } = await rpc("record_firm_source", {
      p_firm_id: firmId, p_referral_code: source.referral_code, p_utm_source: source.utm_source, p_utm_medium: source.utm_medium, p_utm_campaign: source.utm_campaign,
    });
    return !error && data === true;
  } catch {
    return false;
  }
}

/** How many firms signed up and how many PEOs asked, by the codes they carried. Counts only. */
export interface SignupSourceCount {
  door: "firm" | "peo";
  referralCode: string | null;
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  count: number;
}

type Row = { door: "firm" | "peo"; referral_code: string | null; utm_source: string | null; utm_medium: string | null; utm_campaign: string | null; count: number };

/** The counts of the last 90 days, most first. A platform admin's alone; the database refuses anyone else. */
export async function fetchSignupSources(): Promise<SignupSourceCount[]> {
  const { data, error } = await rpc("admin_signup_sources");
  if (error) throw classifyApiError(error, error.code === "42501" ? "You don't have admin access." : "Couldn't load where sign-ups came from.");
  return ((data as Row[] | null) ?? []).map((r) => ({
    door: r.door, referralCode: r.referral_code, utmSource: r.utm_source, utmMedium: r.utm_medium, utmCampaign: r.utm_campaign, count: r.count,
  }));
}
