import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { fetchSignupSources, type SignupSourceCount } from "@/lib/signupSourceApi";
import { LoadFailed } from "@/components/workspace/states";

type Load = { kind: "loading" } | { kind: "error"; error: Error } | { kind: "ready"; counts: SignupSourceCount[] };

const DOOR_LABELS: Record<SignupSourceCount["door"], string> = { firm: "Firms", peo: "PEO requests" };

/** The codes a count carried as "Label value" pairs, or the words for none. */
const codesOf = (c: SignupSourceCount): string => {
  const pairs = [["Referral", c.referralCode], ["Source", c.utmSource], ["Medium", c.utmMedium], ["Campaign", c.utmCampaign]]
    .filter((pair): pair is [string, string] => pair[1] !== null)
    .map(([label, value]) => `${label} ${value}`);
  return pairs.length > 0 ? pairs.join(" · ") : "No code (direct, or a link with none)";
};

/**
 * Where firm sign-ups and PEO requests came from, for a platform admin (docs/SIGNUP_FLOWS_SPEC.md, W-7): counts by door and by the four codes a link can carry, for the last 90
 * days. Counts only; a code identifies nobody. It loads on its own, so a failure here never takes the page it sits on down. The page puts it only where an admin is, and the
 * database refuses anyone else.
 */
const SignupSources = () => {
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoad({ kind: "loading" });
    fetchSignupSources().then(
      (counts) => !cancelled && setLoad({ kind: "ready", counts }),
      (error: Error) => !cancelled && setLoad({ kind: "error", error }),
    );
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  return (
    <section aria-label="Sign-up sources" className="space-y-3">
      <div>
        <h2 className="font-semibold">Where sign-ups came from</h2>
        <p className="text-sm text-muted-foreground">The last 90 days, by the link that brought them. Counts only.</p>
      </div>
      {load.kind === "loading" && (
        <div className="flex items-center text-muted-foreground" role="status">
          <Loader2 className="w-4 h-4 animate-spin mr-2" aria-hidden="true" /> Loading…
        </div>
      )}
      {load.kind === "error" && <LoadFailed error={load.error} what="where sign-ups came from" onRetry={() => setAttempt((n) => n + 1)} />}
      {load.kind === "ready" &&
        (load.counts.length === 0 ? (
          <p role="status" className="text-sm text-muted-foreground">No firm has signed up and no PEO has asked in the last 90 days.</p>
        ) : (
          <ul aria-label="Where sign-ups came from" className="divide-y divide-border border border-border rounded-xl">
            {load.counts.map((c, i) => (
              <li key={i} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 p-3 text-sm">
                <span className="font-display text-xl font-bold w-10">{c.count}</span>
                <span className="font-medium">{DOOR_LABELS[c.door]}</span>
                <span className="text-muted-foreground break-all">{codesOf(c)}</span>
              </li>
            ))}
          </ul>
        ))}
    </section>
  );
};

export default SignupSources;
