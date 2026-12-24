// Whose packet it is (P-3.1; packet_firm in 20261225090000_packet_firm.sql): the firm an intake is with, printed on the packet's cover.
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import type { PacketFirm } from "@/lib/manuscriptPdf";

const shape = z.object({ name: z.string().min(1), logo: z.string().nullable() }).nullable();

/**
 * The firm to print, or null for an intake Nevermore's own firm works. Null too when it can't be read: the packet is then made as it always was, because an employer or a
 * broker needs the file more than the logo on it.
 */
export async function packetFirm(sessionId: string): Promise<PacketFirm | null> {
  try {
    const { data, error } = await supabase.rpc("packet_firm", { p_session_id: sessionId });
    if (error) throw error;
    const { name, logo } = shape.parse(data) ?? {};
    return name ? { name, logo: logo ?? null } : null;
  } catch (err) {
    console.error("Couldn't read the firm to print on the packet:", err);
    return null;
  }
}
