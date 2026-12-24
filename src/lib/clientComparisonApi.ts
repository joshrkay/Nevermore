// Whether the firm may make a client's copy of a comparison, and the logo printed on it (BR-4.2, BR-4.3; 20261224090000_client_comparison.sql). Every member reads it; an owner sets the logo.
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { AdvisorApiError } from "@/lib/advisorApi";

export interface FirmClientComparison {
  /** False until counsel has answered whether an outside firm may (QP-D2); the database decides. */
  allowed: boolean;
  /** A PNG as a data URL, or null when the firm has set none. */
  logo: string | null;
}

export const clientComparisonKey = (firmId: string) => ["firm-client-comparison", firmId];

const shape = z.object({ allowed: z.boolean(), logo: z.string().nullable() });

export async function getFirmClientComparison(firmId: string): Promise<FirmClientComparison> {
  const { data, error } = await supabase.rpc("firm_client_comparison", { p_firm_id: firmId });
  const parsed = shape.safeParse(data);
  if (error || !parsed.success) throw new AdvisorApiError("Couldn't load your firm's logo. Try again.", error?.code);
  return { allowed: parsed.data.allowed, logo: parsed.data.logo };
}

/** Sets the firm's logo; null takes it away. A refusal the database put into words is shown in them. */
export async function saveFirmLogo(firmId: string, logo: string | null): Promise<void> {
  const { error } = await supabase.rpc("set_firm_logo", { p_firm_id: firmId, p_logo: logo });
  if (error) {
    const inWords = ["22023", "42501", "PT423"].includes(error.code ?? "") && error.message;
    throw new AdvisorApiError(inWords ? error.message : "The logo wasn't saved. Try again.", error.code);
  }
}
