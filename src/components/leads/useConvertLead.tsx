import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { oneClickConvertChoice } from "@/data/leadPage";
import { ContactError } from "@/lib/contactApi";
import { convertLead, getConvertMatches, type ConvertMatch, type Converted } from "@/lib/leadConvertApi";
import type { LeadFields } from "@/lib/leadPageApi";
import { ConvertLeadDialog } from "./ConvertLeadDialog";

/**
 * Convert in one click (story CRM-L2.2; the founder's direction that Convert should not be a form to fill in). Pressing Convert asks the database which accounts the
 * lead may be, and when none is and the lead holds what a contact needs, converts at once with the defaults the dialog would have opened with (`oneClickConvertChoice`):
 * a new account from the business, the lead's person, a "PEO search" opportunity. When an account may be the same business, or the lead's person can't be made a contact,
 * the Convert dialog opens instead, because that is a choice only a person can make; the dialog is unchanged and still offers "Convert and start a quote".
 * A failure of the check opens the dialog too (it says so itself and lets the person create the account). A refusal of the convert itself is said in a toast and nothing opens.
 */
export function useConvertLead(firmId: string | undefined, onConverted: (made: Converted, startQuote: boolean) => void): {
  /** Converts the lead, or opens the dialog when a person has to decide. Does nothing while one is already running. */
  convert: (lead: Pick<LeadFields, "id" | "name" | "business" | "email" | "phone">) => Promise<void>;
  /** A convert is running: the button that started it is disabled. */
  converting: boolean;
  /** The dialog, when it is open; draw it once on the page. */
  dialog: ReactNode;
} {
  const [asking, setAsking] = useState<Pick<LeadFields, "id" | "name" | "business" | "email" | "phone"> | null>(null);
  const [converting, setConverting] = useState(false);

  const convert = async (lead: Pick<LeadFields, "id" | "name" | "business" | "email" | "phone">) => {
    if (!firmId || converting) return;
    setConverting(true);
    try {
      let matches: ConvertMatch[] | null;
      try {
        matches = await getConvertMatches(firmId, lead.id);
      } catch {
        matches = null;
      }
      const choice = matches ? oneClickConvertChoice(lead, matches.length) : null;
      if (!choice) {
        setAsking(lead);
        return;
      }
      onConverted(await convertLead(firmId, lead.id, choice), false);
    } catch (err) {
      toast.error(err instanceof ContactError && err.kind !== "failed" ? err.message : "Couldn't convert the lead. Check your connection and try again.");
    } finally {
      setConverting(false);
    }
  };

  const dialog = asking && firmId ? (
    <ConvertLeadDialog
      firmId={firmId}
      lead={asking}
      onClose={() => setAsking(null)}
      onConverted={(made, startQuote) => {
        setAsking(null);
        onConverted(made, startQuote);
      }}
    />
  ) : null;
  return { convert, converting, dialog };
}
