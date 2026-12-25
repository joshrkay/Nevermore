import { useEffect, useState } from "react";
import { FIELD_LABELS } from "@/data/provenance";
import type { RemoteUpdate } from "@/hooks/useChamberSession";

const SHOWN_MS = 10_000;
const NAMED = 3;
const WHO: Record<RemoteUpdate["by"], string> = {
  broker: "Your broker just updated",
  client: "Your client just updated",
  same_side: "Just updated on another screen:",
};

/** Says for a moment which answers somebody else working in this intake just changed (D-2675). */
export const SharedUpdateNotice = ({ update }: { update: RemoteUpdate | null }) => {
  const [shown, setShown] = useState<RemoteUpdate | null>(null);
  useEffect(() => {
    setShown(update);
    if (!update) return;
    const timer = setTimeout(() => setShown(null), SHOWN_MS);
    return () => clearTimeout(timer);
  }, [update]);
  const labels = shown?.fields.map((field) => FIELD_LABELS[field]) ?? [];
  // The region stays, empty, so a screen reader hears what is put in it.
  return (
    <div role="status" aria-label="Changes by others">
      {shown && (
        <p className="border-b border-border bg-primary/5 px-4 py-2 text-xs">
          {WHO[shown.by]} {labels.slice(0, NAMED).join(", ")}{labels.length > NAMED && ` and ${labels.length - NAMED} more`}.
        </p>
      )}
    </div>
  );
};
