import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { formatDay } from "@/data/accountPage";
import { fetchAccountCertifiedAnswers, startBrokerIntake, startBrokerIntakeFromCertified } from "@/lib/brokerIntake";

/**
 * New quote's step 2 for an opportunity with no intake yet (CRM-Q2.2, D-1872): "Start the intake", and, where another opportunity on the account holds answers
 * certified for the same line, "Start from last year's certified answers" (D-441, #242). Every way into New quote lands here, so the choice is offered once, here,
 * whichever page the agent came from. The answers copied are the agent's entries, each for the employer to confirm again; the FEIN, the census and the owners
 * and officers are never copied (ADR 0006). A refusal is said in words; nothing is started twice.
 */
export function StartTheIntake({ firmId, opportunityId, accountId, line, onStarted }: {
  firmId: string;
  opportunityId: string;
  accountId: string;
  /** The opportunity's line: only answers certified for the same line are offered (ADR 0029). */
  line: string;
  /** The intake exists: the step reads the opportunity again and draws the chamber. */
  onStarted: () => Promise<unknown>;
}) {
  // Asked once: a failure offers only the plain start, so no button leads to a refusal nobody could explain.
  const offer = useQuery({ queryKey: ["new-quote", firmId, accountId, "certified-answers"], queryFn: () => fetchAccountCertifiedAnswers(firmId, accountId), retry: false, gcTime: 0 });
  const from = offer.data?.find((c) => c.line === line) ?? null;
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const start = async (fromCertified: boolean) => {
    setBusy(true);
    setProblem(null);
    try {
      if (fromCertified) {
        const { answers } = await startBrokerIntakeFromCertified(opportunityId, firmId);
        toast.success(answers === 1 ? "Started with 1 certified answer, to be confirmed again." : `Started with ${answers} certified answers, to be confirmed again.`);
      } else {
        await startBrokerIntake(opportunityId, firmId);
      }
      await onStarted();
    } catch (err) {
      setProblem(err instanceof Error && err.message ? err.message : "Couldn't start the intake. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <Button type="button" disabled={busy} onClick={() => void start(false)}>Start the intake</Button>
        {from && <Button type="button" variant="outline" disabled={busy} onClick={() => void start(true)}>Start from last year's certified answers</Button>}
      </div>
      {from && (
        <p className="text-xs text-muted-foreground">
          {`The answers certified for ${from.opportunityName || "an earlier opportunity"} (${from.fileId ?? "its intake"}, version ${from.version}, ${formatDay(from.certifiedAt)}), `}
          each marked as yours for the employer to confirm again. Never the FEIN, the census or the owners.
        </p>
      )}
      {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
    </div>
  );
}
