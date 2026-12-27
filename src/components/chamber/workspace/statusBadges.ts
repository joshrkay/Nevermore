// How a field's status and source read to the prospect, wherever an answer is shown: the workspace's fields and a
// PEO's extra questions alike.
import type { FieldProvenance, FieldSource } from "@/data/provenance";

export const BADGES: Record<FieldProvenance["status"], { text: string; color: string }> = {
  confirmed: { text: "Confirmed", color: "bg-success/15 text-success" },
  inferred: { text: "Lenore captured this — please confirm", color: "border border-warning/50 text-warning" },
  incomplete: { text: "Incomplete", color: "bg-warning/15 text-warning" },
  conflicting: { text: "Conflicting answers", color: "bg-destructive/15 text-destructive" },
  unknown: { text: "Not known yet", color: "border border-warning/50 text-warning" },
  not_applicable: { text: "Doesn't apply", color: "bg-muted text-muted-foreground" },
};

// Worded for the employer or, with `toFirm`, for the firm working in its client's intake (D-2675); the Manuscript uses describeSource() for advisors.
export function sourceLine(source: FieldSource, toFirm = false): string {
  switch (source.kind) {
    case "transcript":
      return source.quote ? `From your message: “${source.quote}”` : "From your conversation with Lenore";
    case "document":
      return `From ${source.document_name ?? "an uploaded document"}${source.location ? ` (${source.location})` : ""}`;
    case "prospect_edit":
      return toFirm ? "Your client confirmed this" : "You confirmed this";
    case "broker_entry":
      // Told to Lenore by the broker, or typed on a tab (D-1710): the employer sees it was their broker's, never that Lenore heard it from them.
      // Words with no message are a correction to the census (K-2.4).
      if (toFirm) return source.quote ? `Your firm ${source.message_id ? "told Lenore:" : "corrected"} ${source.message_id ? `“${source.quote}”` : source.quote}` : "Your firm entered this";
      if (source.quote && !source.message_id) return `Your broker corrected ${source.quote}`;
      return source.quote ? `Your broker told Lenore: “${source.quote}”` : "Your broker entered this";
  }
}

/** The badge on an answer someone gave, saying whose it is to whoever is reading. */
export const confirmedBadge = (toFirm: boolean) => ({ ...BADGES.confirmed, text: toFirm ? "Confirmed by your client" : "Confirmed by you" });
export const brokerEntryBadge = (toFirm: boolean) => ({ ...BADGES.inferred, text: toFirm ? "Your firm entered this" : "Your broker entered this" });
