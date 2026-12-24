import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatDay, quoteStatusLabel, today } from "@/data/accountPage";
import { DRAFT_WORDING_NOTICE, WORDING_IS_DRAFT } from "@/data/legalWording";
import { MARKET_WORDS } from "@/data/lines";
import { quoteKindLabel } from "@/data/quoteRequests";
import { recordActivity } from "@/lib/advisorApi";
import { clientComparisonKey, getFirmClientComparison } from "@/lib/clientComparisonApi";
import { downloadBlob } from "@/lib/downloadFile";
import { columnKey, type ColumnKey } from "@/lib/comparisonWords";
import type { ComparisonColumn, QuoteComparison } from "@/lib/quoteComparisonApi";

const expired = (c: ComparisonColumn) => !!c.quote?.expiresOn && c.quote.expiresOn < today();
/** The quotes a client's copy starts with: those that still stand. */
const standing = (columns: ComparisonColumn[]) => columns.filter((c) => c.quote && c.status === "quoted" && !expired(c)).map(columnKey);

/**
 * The client's copy of the comparison (BR-4.2): the broker picks which quotes go in and downloads a PDF with the firm's name and logo. Drawn only for a firm the
 * database says may make one (QP-D2); a read that fails draws nothing, since the comparison itself is unharmed.
 */
export function ClientComparison({ firmId, firmName, employer, submissionId, comparison }: {
  firmId: string; firmName: string; employer: string; submissionId: string | null; comparison: QuoteComparison;
}) {
  const firm = useQuery({ queryKey: clientComparisonKey(firmId), queryFn: () => getFirmClientComparison(firmId) });
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState<ColumnKey[]>([]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(false);
  const quoted = comparison.columns.filter((c) => c.quote !== null);
  if (!firm.data?.allowed || quoted.length === 0) return null;
  const logo = firm.data.logo;
  const notes = comparison.notes.filter((n) => n.visibility === "client" && (n.quoteRequestId === null || chosen.includes(n.quoteRequestId)));

  const download = async () => {
    setBusy(true);
    setProblem(false);
    try {
      const { buildClientComparisonPdf } = await import("@/lib/clientComparisonPdf");
      const pdf = buildClientComparisonPdf({ comparison, chosen, firmName, logo, employer });
      downloadBlob(pdf.blob, pdf.filename);
      if (submissionId) void recordActivity("document_downloaded", "submission", submissionId);
      setOpen(false);
    } catch {
      setProblem(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-4">
      <Button type="button" variant="outline" onClick={() => { setChosen(standing(comparison.columns)); setProblem(false); setOpen(true); }}>Make the client's copy</Button>
      <Dialog open={open} onOpenChange={(o) => !busy && setOpen(o)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>The client's copy</DialogTitle>
            <DialogDescription>A PDF for {employer} with {logo ? "your firm's logo" : "your firm's name"} and the quotes you choose. Nothing is sent: you download it and share it yourself.</DialogDescription>
          </DialogHeader>
          <fieldset className="space-y-2 text-sm">
            <legend className="mb-1 font-medium">Quotes to include</legend>
            {quoted.map((c) => (
              <label key={columnKey(c)} className="flex min-h-11 items-center gap-3 rounded-md border border-border px-3 py-2">
                <input type="checkbox" className="h-4 w-4" checked={chosen.includes(columnKey(c))}
                  onChange={(e) => setChosen((now) => (e.target.checked ? [...now, columnKey(c)] : now.filter((key) => key !== columnKey(c))))} />
                <span>
                  <span className="block font-medium">{c.peoName}</span>
                  <span className="block text-xs text-muted-foreground">
                    {quoteKindLabel(c.quote!.kind)}{c.status === "quoted" ? "" : ` · ${quoteStatusLabel(c.status)}`}
                    {expired(c) && <span className="text-destructive"> · Expired {formatDay(c.quote!.expiresOn!)}</span>}
                  </span>
                </span>
              </label>
            ))}
          </fieldset>
          <div className="space-y-1 text-sm text-muted-foreground">
            <p>{notes.length === 0 ? "No notes are marked for the client." : `${notes.length} ${notes.length === 1 ? "note" : "notes"} marked for the client will be printed.`} Internal notes are never included.</p>
            {!comparison.basis && <p>The intake isn't certified, so the copy has no annual totals.</p>}
            {WORDING_IS_DRAFT && <p>{DRAFT_WORDING_NOTICE}. The PDF says so too.</p>}
          </div>
          {problem && <p role="alert" className="text-sm text-destructive">The PDF couldn't be made. Try again.</p>}
          <DialogFooter>
            <Button type="button" disabled={busy || chosen.length === 0} onClick={() => void download()}>{busy ? "Making the PDF…" : "Download PDF"}</Button>
          </DialogFooter>
          {chosen.length === 0 && <p className="text-sm text-muted-foreground">Choose at least one {MARKET_WORDS[comparison.line].one}'s quote.</p>}
        </DialogContent>
      </Dialog>
    </div>
  );
}
