import { searchNaics } from "../../../supabase/functions/_shared/naics2022.ts";

/**
 * The official industries (2022 NAICS) matching what is typed in an industry box, each as its code and title (ADR 0032). Picking one gives both, so an
 * industry and its code never disagree; nothing is shown until something is typed, and nothing when nothing matches (the words can still be kept as typed).
 */
export function IndustryMatches({ typed, onPick, limit = 8 }: {
  typed: string;
  onPick: (code: string, title: string) => void;
  limit?: number;
}) {
  const matches = typed.trim().length >= 2 ? searchNaics(typed, limit) : [];
  if (matches.length === 0) return null;
  return (
    <ul aria-label="Matching industries" className="w-full max-h-48 overflow-y-auto border border-border rounded-md divide-y divide-border/50 bg-background">
      {matches.map(([code, title]) => (
        <li key={code}>
          <button type="button" onClick={() => onPick(code, title)} className="w-full min-h-9 text-left text-sm px-2 py-1.5 hover:bg-muted focus-visible:bg-muted">
            <span className="font-mono">{code}</span> {title}
          </button>
        </li>
      ))}
    </ul>
  );
}
