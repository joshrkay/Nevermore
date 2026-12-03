import { supabase } from "@/integrations/supabase/client";
import { classifyApiError } from "@/lib/advisorApi";

// What a platform admin reads of the /peos page's requests (docs/SIGNUP_FLOWS_SPEC.md, W-6). Only peo_requests_list reads them, and it checks
// has_role('admin') itself; the page's own check only chooses what to show.

export type PeoRequest = {
  id: number;
  name: string;
  email: string;
  peoName: string;
  role: string | null;
  message: string | null;
  referralCode: string | null;
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  createdAt: string;
};

type Row = {
  id: number; name: string; email: string; peo_name: string; role: string | null; message: string | null;
  referral_code: string | null; utm_source: string | null; utm_medium: string | null; utm_campaign: string | null; created_at: string;
};

// The generated database types are made from the schema at the last regeneration and do not know this function yet.
type Rpc = (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string; code?: string } | null }>;

/** The newest 100 requests, newest first. */
export async function fetchPeoRequests(): Promise<PeoRequest[]> {
  const { data, error } = await (supabase.rpc as unknown as Rpc)("peo_requests_list", { p_limit: 100 });
  if (error) throw classifyApiError(error, error.code === "42501" ? "You don't have admin access." : "Couldn't load the PEO requests.");
  return ((data as Row[] | null) ?? []).map((r) => ({
    id: r.id, name: r.name, email: r.email, peoName: r.peo_name, role: r.role, message: r.message,
    referralCode: r.referral_code, utmSource: r.utm_source, utmMedium: r.utm_medium, utmCampaign: r.utm_campaign, createdAt: r.created_at,
  }));
}
