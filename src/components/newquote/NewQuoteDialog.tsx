import { useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import type { PreCheckCarry } from "@/data/preCheck";
import { AccountStep } from "./AccountStep";
import { OpportunitySaved } from "./OpportunitySaved";

// New quote (story CRM-Q2.1, screen 4; D-1709, D-1763): a dialog (as wide as the app's other forms, as tall as its content, scrolling past 90% of the window) drawn over the page it was opened from. Without an opportunity it is step 1, the account;
// with one (its own address names it) step 1 is done. The intake that follows is the existing /start chamber, not a screen of this dialog.

/** What New quote closes with: the opportunity it was working on, when there is one. */
export interface NewQuoteClosed {
  opportunityId?: string;
}

export function NewQuoteDialog({ firmId, opportunityId, preCheck, onClose, onContinue }: {
  firmId: string;
  person: string;
  opportunityId?: string;
  /** The pre-check's answers when Start a quote was chosen there (L-2.4): step 1 puts them on a new account. */
  preCheck?: PreCheckCarry | null;
  onClose: (closed?: NewQuoteClosed) => void;
  /** Step 1 is saved and the agent chose Start the quote: the dialog goes on to step 2 on this opportunity (the host moves the address to it). */
  onContinue: (opportunityId: string) => void;
}) {
  // The intake (step 2) needs the room for Lenore and the tabs side by side; the other views keep the narrow dialog.
  const [wide, setWide] = useState(false);
  return (
    <Dialog open onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogContent className={wide ? "h-[90vh] max-w-[95vw] overflow-y-auto" : "max-h-[90vh] max-w-2xl overflow-y-auto"}>
        <DialogTitle className="font-display text-xl font-bold">New quote</DialogTitle>
        <DialogDescription className="sr-only">Start a quote for a business.</DialogDescription>
        {opportunityId ? (
          <OpportunitySaved firmId={firmId} opportunityId={opportunityId} onClose={() => onClose({ opportunityId })} onWide={setWide} />
        ) : (
          <AccountStep firmId={firmId} preCheck={preCheck ?? null} onSaved={(done) => onClose(done)} onContinue={onContinue} />
        )}
      </DialogContent>
    </Dialog>
  );
}
