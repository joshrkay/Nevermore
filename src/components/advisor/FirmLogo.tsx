import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { failureWords, SaveFailed } from "@/components/workspace/form";
import { clientComparisonKey, getFirmClientComparison, saveFirmLogo } from "@/lib/clientComparisonApi";
import { LOGO_TYPES, logoFromFile } from "@/lib/logoImage";

/**
 * The firm's logo (BR-4.3), printed on the comparison an agent makes for a client. An owner's to keep. The whole section is drawn only for a firm that may make a client's
 * copy: anywhere else the logo would be printed on nothing.
 */
export const FirmLogo = ({ firmId }: { firmId: string }) => {
  const client = useQueryClient();
  const query = useQuery({ queryKey: clientComparisonKey(firmId), queryFn: () => getFirmClientComparison(firmId) });
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  if (!query.data?.allowed) return null;
  const { logo } = query.data;

  const save = async (make: () => Promise<string | null>) => {
    setBusy(true);
    setProblem(null);
    try {
      const next = await make();
      await saveFirmLogo(firmId, next);
      client.setQueryData(clientComparisonKey(firmId), { allowed: true, logo: next });
      toast.success(next ? "Your logo is saved." : "Your logo is removed.");
    } catch (err) {
      setProblem(failureWords(err, "The logo wasn't saved. Check your connection and try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="logo-heading" className="mt-8 rounded-lg border border-border bg-card p-4">
      <h2 id="logo-heading" className="font-semibold mb-2">Logo</h2>
      <p className="mb-3 text-sm text-muted-foreground">Printed on the quote comparison you make for a client. With none, your firm's name is printed alone.</p>
      {logo && <img src={logo} alt="Your firm's logo" className="mb-3 max-h-20 max-w-60 rounded border border-border bg-white p-2" />}
      <SaveFailed message={problem} className="font-normal mb-3" />
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <label className="space-y-1">
          <span className="block font-medium">{logo ? "Replace it" : "Choose a PNG or JPEG"}</span>
          <input type="file" accept={LOGO_TYPES.join(",")} disabled={busy} onChange={(e) => {
            const file = e.target.files?.[0];
            // Cleared, so the same file can be chosen again after a failure.
            e.target.value = "";
            if (file) void save(() => logoFromFile(file));
          }} />
        </label>
        {logo && <button type="button" disabled={busy} onClick={() => void save(async () => null)} className="min-h-11 rounded-md border border-border px-4 disabled:opacity-60">Remove the logo</button>}
      </div>
    </section>
  );
};
