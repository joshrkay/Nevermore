import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import AdvisorHeader from "@/components/advisor/AdvisorHeader";
import { formatDateTime } from "@/components/advisor/format";
import { fetchIsAdmin } from "@/lib/advisorApi";
import { fetchPeoRequests, type PeoRequest } from "@/lib/peoRequestsAdminApi";
import { LoadFailed } from "@/components/workspace/states";

type Load =
  | { kind: "loading" }
  | { kind: "error"; error: Error }
  | { kind: "not_admin" }
  | { kind: "ready"; requests: PeoRequest[] };

/** The tracking codes a request arrived with, in the order the intake keeps them, as "label value" pairs. */
const sourceOf = (r: PeoRequest): string[] =>
  [["Referral", r.referralCode], ["Source", r.utmSource], ["Medium", r.utmMedium], ["Campaign", r.utmCampaign]]
    .filter((pair): pair is [string, string] => pair[1] !== null)
    .map(([label, value]) => `${label} ${value}`);

/**
 * What people at PEOs asked on the public /peos page (docs/SIGNUP_FLOWS_SPEC.md, W-6). A request is a note, not an account, a listing or
 * an agreement, and it belongs to no firm: only a platform admin reads it, here. Nothing is done to a request from this page; the admin
 * writes to the person, so the page offers the email and nothing that acts for them.
 */
const AdvisorPeoRequestsPage = () => {
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoad({ kind: "loading" });
    fetchIsAdmin()
      .then((admin) => (admin ? fetchPeoRequests().then((requests): Load => ({ kind: "ready", requests })) : ({ kind: "not_admin" } as Load)))
      .then((next) => !cancelled && setLoad(next))
      .catch((error: Error) => !cancelled && setLoad({ kind: "error", error }));
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  return (
    <div className="min-h-screen bg-background">
      <AdvisorHeader />
      <main className="container mx-auto px-6 py-8 max-w-4xl space-y-6">
        <div>
          <h1 className="font-display text-3xl font-bold mb-1">PEO requests</h1>
          <p className="text-sm text-muted-foreground">
            People at PEOs who asked, on the public PEOs page, to say how they want to be sent submissions. A request is not an account, a listing or an
            agreement. Write to the person; nothing is sent from here.
          </p>
        </div>
        {load.kind === "loading" && (
          <div className="flex items-center justify-center py-12 text-muted-foreground" role="status">
            <Loader2 className="w-5 h-5 animate-spin mr-2" aria-hidden="true" /> Loading…
          </div>
        )}
        {load.kind === "error" && <LoadFailed error={load.error} what="the PEO requests" onRetry={() => setAttempt((n) => n + 1)} />}
        {load.kind === "not_admin" && <p role="status" className="text-sm">Only an admin can read the PEO requests.</p>}
        {load.kind === "ready" &&
          (load.requests.length === 0 ? (
            <p role="status" className="text-sm text-muted-foreground">No PEO has asked yet.</p>
          ) : (
            <ul aria-label="PEO requests" className="space-y-3">
              {load.requests.map((r) => {
                const source = sourceOf(r);
                return (
                  <li key={r.id} className="border border-border rounded-xl p-4 space-y-2">
                    <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                      <span className="font-semibold">{r.name}</span>
                      <span className="text-sm">{r.peoName}</span>
                      {r.role && <span className="text-sm text-muted-foreground">{r.role}</span>}
                      <span className="text-xs text-muted-foreground ml-auto">{formatDateTime(r.createdAt)}</span>
                    </div>
                    <a href={`mailto:${r.email}`} className="text-sm underline break-all">{r.email}</a>
                    {r.message && <p className="text-sm whitespace-pre-wrap break-words">{r.message}</p>}
                    {source.length > 0 && <p className="text-xs text-muted-foreground">{source.join(" · ")}</p>}
                  </li>
                );
              })}
            </ul>
          ))}
      </main>
    </div>
  );
};

export default AdvisorPeoRequestsPage;
