import { supabase } from "@/integrations/supabase/client";
import { answeredBy, type InformationRequest } from "@/data/informationRequest";
import { parseChamberData } from "@/data/chamberValidation";
import { entrySummary } from "@/data/intakeEntries";
import { certificationFromRow } from "@/data/manuscript";
import { parseProvenance } from "@/data/provenance";
import { readInformationRequest } from "@/lib/informationRequest";
import { listMyIntakeFirms, loadPeoAuthorizations } from "@/lib/peoAuthorizationsApi";

/** What an employer has to do next on one of their intakes, most pressing first (D-2674). */
export type NextStep =
  | { step: "finish"; answered: number; stillNeeded: string[] }
  | { step: "sign" }
  | { step: "sign_again" }
  | { step: "answer_request"; message: string }
  | { step: "choose_peos" }
  | { step: "none" }
  | { step: "expired" };

export interface MyIntake {
  id: string;
  company: string;
  fileId: string | null;
  /** The firm working it with them and who invited them; null for Nevermore's own team. */
  firm: { name: string; invitedBy: string | null } | null;
  /** Whether a certification stands, so there is a packet to open and PEOs to choose. */
  certified: boolean;
  next: NextStep;
}

interface Row {
  id: string;
  file_id: string | null;
  status: string;
  chamber_data: unknown;
  field_provenance: unknown;
  submission: unknown;
}

async function nextStep(row: Row): Promise<NextStep> {
  if (row.status === "expired") return { step: "expired" };
  const certification = certificationFromRow(row.status, row.submission);
  if (certification.status === "none") {
    const { answered, stillNeeded } = entrySummary(parseChamberData(row.chamber_data), parseProvenance(row.field_provenance));
    return stillNeeded.length > 0 ? { step: "finish", answered, stillNeeded } : { step: "sign" };
  }
  const request: InformationRequest | null = await readInformationRequest(row.id);
  if (request && !answeredBy(request, certification)) return { step: "answer_request", message: request.message };
  if (certification.status === "stale") return { step: "sign_again" };
  // When the choices can't be read nothing is claimed about them; the boxes below say so themselves.
  const chosen = await loadPeoAuthorizations(row.id).then((states) => states.some((s) => s.state === "authorized"), () => true);
  return { step: chosen ? "none" : "choose_peos" };
}

/** The signed-in person's own intakes, newest first: their own only, because row security also shows a member of a firm their firm's. */
export async function listMyIntakes(userId: string): Promise<MyIntake[]> {
  const [{ data, error }, firms] = await Promise.all([
    supabase
      .from("chamber_sessions")
      .select("id, file_id, status, chamber_data, field_provenance, submission")
      .eq("user_id", userId)
      .in("status", ["in_progress", "submitted", "expired"])
      .order("created_at", { ascending: false }),
    // Which firm sees each is information beside the intake: without it the intakes still show.
    listMyIntakeFirms().catch(() => []),
  ]);
  if (error) throw error;
  return Promise.all((data as Row[]).map(async (row) => {
    const company = (row.chamber_data as { company_name?: unknown } | null)?.company_name;
    const firm = firms.find((f) => f.id === row.id);
    return {
      id: row.id,
      company: typeof company === "string" && company.trim() !== "" ? company : "Your company",
      fileId: row.file_id,
      firm: firm ? { name: firm.firm, invitedBy: firm.invitedBy } : null,
      certified: certificationFromRow(row.status, row.submission).status === "certified",
      next: await nextStep(row),
    };
  }));
}
