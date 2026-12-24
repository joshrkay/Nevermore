import { useEffect, useId, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Loader2, X } from "lucide-react";
import EligibilityChecks from "@/components/peo/EligibilityChecks";
import FitIcon, { FitWords } from "@/components/peo/FitIcon";
import { IndustryMatches } from "@/components/workspace/IndustryMatches";
import { NEW_QUOTE_PATH } from "@/components/workspace/menu";
import { LoadFailed } from "@/components/workspace/states";
import { useWorkspace } from "@/components/workspace/useWorkspace";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { US_STATE_CODES } from "@/data/chamberValidation";
import { contractLine, contractWith, type FirmMarketContract } from "@/data/firmContracts";
import { fitOutcome, peoFit, type PeoRecord } from "@/data/peoCatalog";
import { localToday } from "@/data/peoProfiles";
import { carryOf, EMPTY_PRE_CHECK, preCheckGroups, readPreCheck, type PreCheck, type PreCheckAnswers } from "@/data/preCheck";
import { usePeoCatalog } from "@/hooks/usePeoCatalog";
import { loadFirmMarketContracts } from "@/lib/marketApi";

const NOT_MET = "A check that isn't met is a warning. You can still quote this PEO.";

/** One PEO: where it stands across its published rules, and each rule against the answers. One with no published profile says that its rules aren't checked. */
const PeoResult = ({ peo, check, contract, today }: { peo: PeoRecord; check: PreCheck; contract: FirmMarketContract | undefined; today: string }) => {
  const id = useId();
  const checks = peo.profile ? peoFit(check.data, peo, today, { classCodes: check.classCodes }) : null;
  return (
    <li>
      <article aria-labelledby={id} className="rounded-xl border border-border bg-card p-4 space-y-3 min-w-0">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h3 id={id} className="font-semibold">{peo.name}</h3>
          {contractLine(contract) && <span className="text-xs text-muted-foreground">{contractLine(contract)}</span>}
          {checks && check.answered && <span className="ml-auto inline-flex items-center gap-1.5 text-sm"><FitIcon status={fitOutcome(checks)} /><FitWords status={fitOutcome(checks)} /></span>}
        </div>
        {!checks ? <p className="text-sm text-muted-foreground">{`${peo.name}'s rules aren't checked yet, so there is nothing to check against.`}</p>
          : check.answered && <EligibilityChecks peo={peo.name} checks={checks} note={NOT_MET} />}
      </article>
    </li>
  );
};

const Group = ({ title, peos, ...rest }: { title: string; peos: PeoRecord[]; check: PreCheck; contracts: readonly FirmMarketContract[]; today: string }) => {
  const id = useId();
  if (peos.length === 0) return null;
  return (
    <section aria-labelledby={id} className="space-y-3">
      <h2 id={id} className="font-display text-xl font-bold">{title}</h2>
      <ul className="space-y-3">
        {peos.map((p) => <PeoResult key={p.id ?? p.name} peo={p} check={rest.check} contract={contractWith(rest.contracts, p)} today={rest.today} />)}
      </ul>
    </section>
  );
};

/**
 * The two-minute pre-check (L-2.4, D-2536 to D-2541): a business's headcount, states, industry, class codes and mod against each listed PEO's published rules, as
 * they are typed. Any may be left empty. Nothing is stored or sent, nothing is ranked, and it never says a PEO will quote. Start a quote takes the answers along.
 */
const PreCheckPage = () => {
  const id = useId();
  const { firm, isSupport } = useWorkspace();
  const firmId = firm && !isSupport ? firm.id : null;
  const { peos, status, retry } = usePeoCatalog();
  const navigate = useNavigate();
  const location = useLocation();
  const today = localToday();
  const [answers, setAnswers] = useState<PreCheckAnswers>(EMPTY_PRE_CHECK);
  const [industryTyped, setIndustryTyped] = useState("");
  // The firm's contracts put its own PEOs first. When they can't be read the page says so, and lists every PEO together.
  const [contracts, setContracts] = useState<FirmMarketContract[]>([]);
  const [contractsFailed, setContractsFailed] = useState(false);
  useEffect(() => {
    if (!firmId) return;
    let cancelled = false;
    setContracts([]);
    setContractsFailed(false);
    loadFirmMarketContracts(firmId).then((r) => !cancelled && setContracts(r.contracts), () => !cancelled && setContractsFailed(true));
    return () => { cancelled = true; };
  }, [firmId]);

  const set = (next: Partial<PreCheckAnswers>) => setAnswers((now) => ({ ...now, ...next }));
  const check = readPreCheck(answers);
  const groups = preCheckGroups(peos, contracts);
  const field = (key: "employees" | "classCodes" | "mod", label: string, hint: string, inputMode: "numeric" | "decimal" | "text") => (
    <div className="space-y-1">
      <Label htmlFor={`${id}-${key}`}>{label}</Label>
      <Input id={`${id}-${key}`} inputMode={inputMode} autoComplete="off" value={answers[key]} onChange={(e) => set({ [key]: e.target.value })}
        aria-invalid={check.problems[key] ? true : undefined} aria-describedby={`${id}-${key}-hint`} />
      <p id={`${id}-${key}-hint`} className={`text-xs ${check.problems[key] ? "text-destructive" : "text-muted-foreground"}`}>{check.problems[key] ?? hint}</p>
    </div>
  );

  return (
    <main className="container mx-auto px-4 sm:px-6 py-8 max-w-6xl">
      <h1 className="font-display text-3xl font-bold mb-1">Pre-check</h1>
      <p className="text-sm text-muted-foreground mb-6 max-w-3xl">
        Check a business against each PEO's published rules before you start a quote. Leave empty what you don't know. This is a check against published rules, not an
        answer from a PEO: only the PEO decides whether it will quote. Nothing you type here is saved.
      </p>
      <div className="grid gap-6 lg:grid-cols-[22rem_1fr] items-start">
        <section aria-label="About the business" className="rounded-xl border border-border bg-card p-4 space-y-4 min-w-0">
          {field("employees", "Employees", "How many it has now.", "numeric")}
          <div className="space-y-1">
            <Label htmlFor={`${id}-state`}>States it operates in</Label>
            <select id={`${id}-state`} value="" onChange={(e) => e.target.value && set({ states: [...answers.states, e.target.value] })} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
              <option value="">Add a state</option>
              {US_STATE_CODES.filter((s) => !answers.states.includes(s)).map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            {answers.states.length > 0 && (
              <ul aria-label="States added" className="flex flex-wrap gap-2 pt-1">
                {answers.states.map((s) => (
                  <li key={s}>
                    <button type="button" aria-label={`Remove ${s}`} onClick={() => set({ states: answers.states.filter((x) => x !== s) })} className="inline-flex items-center gap-1 min-h-9 px-3 rounded-md border border-border text-sm hover:bg-muted">
                      {s} <X className="w-3 h-3" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="space-y-1">
            <Label htmlFor={`${id}-industry`}>Industry</Label>
            {answers.naicsCode ? (
              <div className="flex items-center gap-2 text-sm">
                <span className="min-w-0 flex-1"><span className="font-mono">{answers.naicsCode}</span> {answers.industry}</span>
                <Button type="button" variant="outline" size="sm" onClick={() => { set({ naicsCode: "", industry: "" }); setIndustryTyped(""); }}>Change industry</Button>
              </div>
            ) : (
              <>
                <Input id={`${id}-industry`} value={industryTyped} onChange={(e) => setIndustryTyped(e.target.value)} autoComplete="off" aria-describedby={`${id}-industry-hint`} />
                <p id={`${id}-industry-hint`} className="text-xs text-muted-foreground">Type a word or a NAICS code, then pick one from the list.</p>
                <IndustryMatches typed={industryTyped} onPick={(naicsCode, industry) => set({ naicsCode, industry })} />
              </>
            )}
          </div>
          {field("classCodes", "Workers' comp class codes", "Four digits each, with a comma between them.", "text")}
          {field("mod", "Current experience mod", "Like 0.95.", "decimal")}
          {!isSupport && (
            <div className="space-y-2 border-t border-border pt-4">
              <Button type="button" onClick={() => navigate(NEW_QUOTE_PATH, { state: { backgroundLocation: location, preCheck: carryOf(answers) } })}>Start a quote</Button>
              <p className="text-xs text-muted-foreground">Employees, states and industry go with you. The intake asks for class codes and the mod.</p>
            </div>
          )}
        </section>
        <div className="space-y-6 min-w-0">
          {status === "loading" && <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> Loading the PEOs…</p>}
          {status === "failed" && <LoadFailed error={new Error("Couldn't load the PEOs.")} what="the PEOs" onRetry={retry} />}
          {status === "ready" && groups.contracted.length + groups.others.length === 0 && <p className="text-sm text-muted-foreground">No PEOs are listed yet.</p>}
          {status === "ready" && !check.answered && groups.contracted.length + groups.others.length > 0 && <p role="status" className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">Enter anything you know about the business to see each PEO's checks.</p>}
          {contractsFailed && <p role="status" className="text-sm text-muted-foreground">We couldn't load which PEOs your firm has a contract with, so all of them are listed together.</p>}
          {status === "ready" && (
            <>
              <Group title="PEOs your firm has a contract with" peos={groups.contracted} check={check} contracts={contracts} today={today} />
              <Group title={groups.contracted.length > 0 ? "Other listed PEOs" : "Listed PEOs"} peos={groups.others} check={check} contracts={contracts} today={today} />
            </>
          )}
        </div>
      </div>
    </main>
  );
};

export default PreCheckPage;
