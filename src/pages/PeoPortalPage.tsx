// The PEO portal, /portal (joshrkay/Nevermore#87, D-2640 on): an underwriter signs in with an emailed code, agrees to the terms once, and reads what advisors sent their PEO.
// Read only. The database decides what is here (20261226100000_peo_portal.sql); each opening and each download goes on the quote request's history.
import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Download, Loader2 } from "lucide-react";
import LegalLinks from "@/components/LegalLinks";
import RecoverIntake from "@/components/chamber/RecoverIntake";
import { DRAFT_WORDING_NOTICE, PEO_PORTAL_TERMS } from "@/data/legalWording";
import { useAuth } from "@/hooks/useAuth";
import { downloadBlob } from "@/lib/downloadFile";
import { downloadPortalFile, joinPortal, loadPortalHome, openPortalSubmission, type OpenSubmission, type PortalHome } from "@/lib/peoPortalApi";

const button = "inline-flex items-center justify-center gap-2 min-h-11 rounded-lg border border-border px-4 text-sm font-medium hover:bg-muted disabled:opacity-50";
const words = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong. Try again.");
const dayOf = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
const names = (list: string[]) => [...new Set(list)].join(" and ");

const Loading = () => <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" aria-label="Loading" />;
const Failed = ({ message, onRetry }: { message: string; onRetry: () => void }) => (
  <div className="space-y-3">
    <p role="alert" className="text-sm">{message}</p>
    <button type="button" onClick={onRetry} className={button}>Try again</button>
  </div>
);

/** The terms, for the invitations that wait for a yes. */
const Terms = ({ invitations, onJoined }: { invitations: PortalHome["invitations"]; onJoined: () => void }) => {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const agree = async () => {
    setBusy(true);
    setProblem(null);
    try {
      await joinPortal();
      onJoined();
    } catch (e) {
      setProblem(words(e));
      setBusy(false);
    }
  };
  return (
    <section aria-labelledby="portal-terms" className="rounded-xl border border-border bg-card p-4 sm:p-6 space-y-4">
      <h2 id="portal-terms" className="text-xl font-semibold">Before you read</h2>
      <p className="text-sm">{`${names(invitations.map((i) => i.firm_name))} invited you to read what ${invitations.length === 1 ? "it sends" : "they send"} to ${names(invitations.map((i) => i.peo_name))}.`}</p>
      <ul className="list-disc pl-5 space-y-2 text-sm">{PEO_PORTAL_TERMS.map((t) => <li key={t}>{t}</li>)}</ul>
      <p className="text-xs text-muted-foreground">{DRAFT_WORDING_NOTICE}</p>
      {problem && <p role="alert" className="text-sm text-warning">{problem}</p>}
      <button type="button" onClick={() => void agree()} disabled={busy} className="min-h-11 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-50">I agree</button>
    </section>
  );
};

/** One submission: its files and what is still open on it. */
const Submission = ({ id, onBack }: { id: number; onBack: () => void }) => {
  const [open, setOpen] = useState<OpenSubmission | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const load = useCallback(() => {
    setFailed(null);
    openPortalSubmission(id).then(setOpen, (e) => setFailed(words(e)));
  }, [id]);
  useEffect(load, [load]);

  const save = async (f: OpenSubmission["files"][number]) => {
    setBusy(f.n);
    setProblem(null);
    try {
      downloadBlob(await downloadPortalFile(id, f.n), f.name);
    } catch (e) {
      setProblem(words(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-6">
      <button type="button" onClick={onBack} className={button}>All submissions</button>
      {failed ? <Failed message={failed} onRetry={load} /> : !open ? <Loading /> : (
        <>
          <div>
            <h2 className="text-xl font-semibold break-words">{open.company_name}</h2>
            <p className="text-sm text-muted-foreground">{`File ID ${open.file_id}, version ${open.version}. Sent to ${open.peo_name} by ${open.firm_name}.`}</p>
          </div>
          <ul aria-label="Files" className="divide-y divide-border rounded-md border border-border">
            {open.files.map((f) => (
              <li key={f.n} className="flex flex-wrap items-center justify-between gap-3 p-3">
                <div className="min-w-0 flex-1 basis-48">
                  <p className="text-sm font-medium break-all">{f.name}</p>
                  <p className="text-xs text-muted-foreground">{f.what}</p>
                </div>
                <button type="button" onClick={() => void save(f)} disabled={busy !== null} aria-label={`Download ${f.name}`} className={button}>
                  {busy === f.n ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Download className="w-4 h-4" aria-hidden="true" />} Download
                </button>
              </li>
            ))}
          </ul>
          {problem && <p role="alert" className="text-sm text-warning">{problem}</p>}
          {open.open_items.length > 0 && (
            <section aria-labelledby="portal-open-items" className="space-y-2">
              <h3 id="portal-open-items" className="font-semibold">Still open</h3>
              <ul className="list-disc pl-5 space-y-1 text-sm">{open.open_items.map((item) => <li key={item}>{item}</li>)}</ul>
            </section>
          )}
          <p className="text-sm text-muted-foreground">{`To ask a question or send a quote, reply to the email from ${open.firm_name}.`}</p>
        </>
      )}
    </div>
  );
};

const PeoPortalPage = () => {
  const { user, loading, isAnonymous, signOut } = useAuth();
  const [params, setParams] = useSearchParams();
  const [home, setHome] = useState<PortalHome | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const reader = user && !isAnonymous ? user.id : null;
  const chosen = /^[1-9]\d{0,14}$/.test(params.get("submission") ?? "") ? Number(params.get("submission")) : null;

  const load = useCallback(() => {
    setFailed(null);
    loadPortalHome().then(setHome, (e) => setFailed(words(e)));
  }, []);
  useEffect(() => {
    setHome(null);
    if (reader) load();
  }, [reader, load]);

  return (
    <main className="min-h-screen bg-background px-4 py-8 sm:px-6">
      <div className="mx-auto max-w-2xl space-y-6">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold">PEO portal</h1>
            <p className="text-sm text-muted-foreground">{reader ? `Signed in as ${user?.email ?? ""}` : "For underwriters an advisor has invited."}</p>
          </div>
          {reader && <button type="button" onClick={() => void signOut()} className={button}>Sign out</button>}
        </header>
        {loading ? <Loading /> : !reader ? (
          <section aria-label="Sign in" className="rounded-xl border border-border bg-card p-4 sm:p-6"><RecoverIntake idPrefix="portal" emailLabel="The email address you were invited at" /></section>
        ) : failed ? <Failed message={failed} onRetry={load} /> : !home ? <Loading /> : chosen !== null ? (
          <Submission key={chosen} id={chosen} onBack={() => { setParams({}); load(); }} />
        ) : (
          <>
            {home.invitations.length > 0 && <Terms invitations={home.invitations} onJoined={load} />}
            {home.submissions.length > 0 ? (
              <ul aria-label="Submissions" className="divide-y divide-border rounded-xl border border-border bg-card">
                {home.submissions.map((s) => (
                  <li key={s.quote_request_id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                    <div className="min-w-0 flex-1 basis-56">
                      <p className="font-medium break-words">{s.company_name}</p>
                      <p className="text-sm text-muted-foreground">{`${s.file_id}, version ${s.version}. ${s.firm_name}, for ${s.peo_name}${s.sent_on ? `, ${dayOf(s.sent_on)}` : ""}.`}</p>
                    </div>
                    <button type="button" onClick={() => setParams({ submission: String(s.quote_request_id) })} aria-label={`Open ${s.company_name}`} className={button}>Open</button>
                  </li>
                ))}
              </ul>
            ) : home.invitations.length === 0 && (
              <p className="text-sm text-muted-foreground">Nothing is open to you now. A submission is listed here while its quote request is open. If you expected one, ask the advisor who invited you.</p>
            )}
          </>
        )}
        <LegalLinks className="pt-4" />
      </div>
    </main>
  );
};

export default PeoPortalPage;
