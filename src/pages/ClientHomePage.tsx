import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, Navigate } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { BrandMark, Wordmark } from "@/components/BrandMark";
import LegalLinks from "@/components/LegalLinks";
import MyQuotes from "@/components/MyQuotes";
import PacketRecipients from "@/components/PacketRecipients";
import ProspectStatusNote from "@/components/ProspectStatusNote";
import SignOutButton from "@/components/SignOutButton";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { listMyIntakes, type MyIntake, type NextStep } from "@/lib/clientHomeApi";
import { CLIENT_HOME_PATH, START_INTAKE_PATH } from "@/lib/firmHost";

const intakePath = (id: string) => `${START_INTAKE_PATH}?session=${encodeURIComponent(id)}`;

/** The most labels named under "Still needed": the intake itself lists them all. */
const NAMED = 4;
const listed = (labels: string[]) => (labels.length > NAMED ? `${labels.slice(0, NAMED).join(", ")} and ${labels.length - NAMED} more` : labels.join(", "));

const STEPS = ["Answer the questions", "Review and sign", "Choose who gets your packet"] as const;
/** The step an intake is on, or past the last. */
const placeOf = (next: NextStep): number => {
  switch (next.step) {
    case "finish": return 0;
    case "sign":
    case "sign_again":
    case "answer_request": return 1;
    case "choose_peos": return 2;
    default: return STEPS.length;
  }
};

const Steps = ({ at }: { at: number }) => (
  <ol aria-label="Progress" className="grid gap-1 text-sm sm:grid-cols-3">
    {STEPS.map((label, i) => (
      <li key={label} aria-current={i === at ? "step" : undefined}
        className={`rounded-md px-3 py-2 ${i === at ? "bg-primary font-medium text-primary-foreground" : i < at ? "bg-primary/10 text-foreground" : "bg-muted text-muted-foreground"}`}>
        {label}
        {i < at && <span className="sr-only"> (done)</span>}
      </li>
    ))}
  </ol>
);

/** What is next, in words, with the one way to do it. */
const WhatIsNext = ({ intake }: { intake: MyIntake }) => {
  const { next } = intake;
  const go = (label: string) => <Button asChild><Link to={intakePath(intake.id)}>{label}</Link></Button>;
  switch (next.step) {
    case "finish":
      return (
        <div className="space-y-3 text-sm">
          <p className="font-medium">{next.answered === 0 ? "Start with Lenore, or upload your census." : "Finish your intake."}</p>
          <p className="text-muted-foreground">Still needed: {listed(next.stillNeeded)}</p>
          {go(next.answered === 0 ? "Start your intake" : "Continue your intake")}
        </div>
      );
    case "sign":
      return <div className="space-y-3 text-sm"><p className="font-medium">Everything needed is in. Check your answers and sign.</p>{go("Review and sign")}</div>;
    case "sign_again":
      return <div className="space-y-3 text-sm"><p className="font-medium">Your answers changed after you signed. Check them and sign again.</p>{go("Review and sign again")}</div>;
    case "answer_request":
      return (
        <div className="space-y-3 text-sm">
          <p className="font-medium">Your advisor needs a little more information.</p>
          <p className="whitespace-pre-wrap text-muted-foreground">{next.message}</p>
          {go("Answer in your intake")}
        </div>
      );
    case "choose_peos":
      return <p className="text-sm font-medium">Choose below who may receive your packet. Nothing is sent to anyone you haven't chosen.</p>;
    default:
      return null;
  }
};

const IntakeCard = ({ intake }: { intake: MyIntake }) => {
  const heading = `intake-${intake.id}`;
  if (intake.next.step === "expired") {
    return (
      <section aria-labelledby={heading} className="rounded-xl border border-border bg-card p-6">
        <h2 id={heading} className="text-lg font-medium">{intake.company}</h2>
        <p className="mt-1 text-sm text-muted-foreground">This intake expired before it was signed, so it can't be opened.</p>
      </section>
    );
  }
  return (
    <section aria-labelledby={heading} className="space-y-5 rounded-xl border border-border bg-card p-6">
      <div>
        <h2 id={heading} className="font-display text-2xl font-bold break-words">{intake.company}</h2>
        {intake.firm && (
          <p className="mt-1 text-sm text-muted-foreground">
            {intake.firm.invitedBy ? `You're working on this with ${intake.firm.invitedBy} of ${intake.firm.name}.` : `You're working on this with ${intake.firm.name}.`}
          </p>
        )}
      </div>
      <Steps at={placeOf(intake.next)} />
      <WhatIsNext intake={intake} />
      {intake.certified && (
        <>
          <ProspectStatusNote sessionId={intake.id} />
          <MyQuotes sessionId={intake.id} />
          <div className="rounded-xl border border-border p-4"><PacketRecipients sessionId={intake.id} /></div>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline"><Link to={intake.fileId ? `/manuscript/${encodeURIComponent(intake.fileId)}` : `/manuscript?session=${encodeURIComponent(intake.id)}`}>View your packet</Link></Button>
            {intake.next.step !== "answer_request" && <Button asChild variant="outline"><Link to={intakePath(intake.id)}>Open your answers</Link></Button>}
          </div>
        </>
      )}
    </section>
  );
};

/**
 * The client portal (D-2673): an employer's own home, whether they came on their own or from an agent's link. Each of their intakes with where it stands and the one thing to do next, and
 * once it is signed what their advisor has said, their quotes (nothing while `client_quotes_on()` says no), who may receive the packet, and the packet. It holds no rule of its
 * own: every part is the one the intake, the packet's page and the profile already draw, and the database answers for the caller's own intakes alone.
 */
const ClientHomePage = () => {
  const { user, loading, isAnonymous } = useAuth();
  const userId = user?.id ?? null;
  const queryClient = useQueryClient();
  const key = ["my-intakes", userId];
  const query = useQuery({ queryKey: key, queryFn: () => listMyIntakes(userId!), enabled: userId !== null, retry: false, staleTime: 0, gcTime: 0 });

  if (!loading && !user) return <Navigate to="/login" replace state={{ from: { pathname: CLIENT_HOME_PATH } }} />;
  const intakes = query.data;
  // An expired intake is said, not counted: with only those, there is still one to start.
  const open = intakes?.some((i) => i.next.step !== "expired");
  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border bg-card/50">
        <div className="container mx-auto flex min-h-16 max-w-4xl flex-wrap items-center justify-between gap-x-4 gap-y-1 px-6 py-2">
          <Link to="/" className="flex items-center gap-2"><BrandMark className="h-7 w-7 text-primary" /><Wordmark className="text-xl" /></Link>
          <div className="flex items-center gap-4 text-sm">
            <Link to="/profile" className="text-muted-foreground hover:text-foreground">Profile</Link>
            <SignOutButton />
          </div>
        </div>
      </header>
      <main className="container mx-auto max-w-4xl space-y-6 px-6 py-10">
        <h1 className="font-display text-3xl font-bold">Your client portal</h1>
        {isAnonymous && intakes && open && (
          <p role="note" className="rounded-xl border border-warning/40 bg-warning/10 p-4 text-sm">You haven't added your email yet, so this opens only in this browser. Choose Save your progress in your intake to keep it.</p>
        )}
        {query.isError ? (
          <div role="alert" className="space-y-3 rounded-xl border border-border p-6 text-sm">
            <p>We couldn't load your intakes. Nothing has been changed.</p>
            <Button type="button" variant="outline" onClick={() => void queryClient.resetQueries({ queryKey: key })}>Try again</Button>
          </div>
        ) : !intakes ? (
          <div role="status" className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-primary" aria-hidden="true" /><span className="sr-only">Loading your intakes…</span></div>
        ) : (
          <>
            {!open && (
              <section aria-labelledby="no-intake" className="space-y-3 rounded-xl border border-border bg-card p-6 text-sm">
                <h2 id="no-intake" className="text-lg font-medium">You have no intake yet</h2>
                <p className="text-muted-foreground">Answer the questions PEOs ask once, sign, and choose who gets your packet. If an advisor invited you, open the link they sent you instead.</p>
                <Button asChild><Link to={START_INTAKE_PATH}>Start your intake</Link></Button>
              </section>
            )}
            {intakes.map((i) => <IntakeCard key={i.id} intake={i} />)}
          </>
        )}
      </main>
      <footer className="pb-10"><LegalLinks className="text-center" /></footer>
    </div>
  );
};

export default ClientHomePage;
