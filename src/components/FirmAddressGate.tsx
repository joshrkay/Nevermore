import { useEffect, useState, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { Loader2, ShieldAlert } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { useFirmAddress } from "@/hooks/useFirmAddress";
import { fetchIsMemberOfFirmAddress, fetchIsMySuspendedFirmAtAddress, recordFirmSignIn } from "@/lib/firmApi";
import NotFound from "@/pages/NotFound";
import { AUTH_CALLBACK_PATH, RESET_PASSWORD_PATH } from "@/lib/authRedirect";
import { BROKER_CALLBACK_PATH } from "@/lib/brokerAuth";
import { JOIN_PATH } from "@/lib/invitationLink";
import { onMembershipChanged } from "@/lib/membershipChanged";
import { askToJoinFirm } from "@/lib/joinByOrganisationApi";
import { fetchMySupportSessionHere } from "@/lib/supportApi";
import { CLIENT_HOME_PATH, platformFirmsUrl } from "@/lib/firmHost";

// The pages a sign-in lands on hold no data and finish by redirecting. At an existing firm's address they are left
// alone: hiding one while the new session is checked would unmount it half-way, and its one-time code would be spent
// twice. At an address no firm holds they are not mounted at all (D-27). The password-reset page is one: its link signs
// the person in to set the new password, and the page ends that session itself once it is set.
const SIGN_IN_LANDING_PATHS: readonly string[] = [AUTH_CALLBACK_PATH, BROKER_CALLBACK_PATH, RESET_PASSWORD_PATH];

// An employer is never a member of the firm whose address they work at (D-1907). The firm's own "Get a quote" link, an invitation's link (`/intake-invite`) and a sign-in
// at the address all make one a signed-in person who is not a member, and they still have to finish: verify their email, accept the invitation, sign. These are the pages
// that are theirs, or that hold nothing of the firm. Only the person who would otherwise see "You aren't a member of this firm" reaches them this way: a member, a
// suspended firm's member, a person whose request to join waits and a support session are answered as before, and every page of the firm's console stays shut. The database,
// not this list, decides whose intake and packet they may read.
const EMPLOYER_PAGES: readonly string[] = ["/start", "/client", "/profile", "/intake-invite", "/login", "/privacy", "/terms", "/f"];
const EMPLOYER_PAGE_PREFIXES: readonly string[] = ["/manuscript", "/b/"];
const isEmployerPage = (pathname: string): boolean =>
  EMPLOYER_PAGES.includes(pathname) || EMPLOYER_PAGE_PREFIXES.some((p) => pathname === p || (p.endsWith("/") ? pathname.startsWith(p) : pathname.startsWith(`${p}/`)));

// "suspended": a current member of a firm that Nevermore has suspended (story CRM-P1.8). "asked": not a member, but signed in from an
// organisation the firm lists, so an owner now has their request to join (story CRM-P1.4). "support": a platform admin with an open support
// session for this firm, let in to read it (CRM-P2.4); "support_ended": the same admin once the hour is over.
type Membership = "checking" | "member" | "suspended" | "asked" | "support" | "support_ended" | "not_member" | "error";

// Which sign-ins have been written to the firm's record (CRM-P2.3), so a person is recorded once for each sign-in and not
// once for each page they open. A convenience only: where the browser keeps nothing, the answer lasts until the page is
// reloaded, and the database collapses a repeat within half a minute either way.
const reportedHere = new Set<string>();
const SIGN_IN_REPORTED_PREFIX = "firm-sign-in-reported:";
function signInReported(key: string): boolean {
  if (reportedHere.has(key)) return true;
  try {
    return window.localStorage.getItem(SIGN_IN_REPORTED_PREFIX + key) !== null;
  } catch {
    return false;
  }
}
function markSignInReported(key: string): void {
  reportedHere.add(key);
  try {
    window.localStorage.setItem(SIGN_IN_REPORTED_PREFIX + key, "1");
  } catch {
    // Not remembered beyond this page.
  }
}

/**
 * What a firm's address shows (story CRM-P1.3a, D-17, D-18, D-27). On the bare domain it changes nothing. At an address
 * no firm holds: a plain not-found page for everyone, with a sign-out when a session exists there anyway; no sign-in
 * screen and no callback page. At a firm that exists and is not refused (approved or still waiting; a refused firm is treated as an address no firm holds, D-31): a signed-out visitor reaches the
 * sign-in screens, which name the firm; a signed-in current member reaches the console, unless Nevermore has suspended the firm, when they are told so and can sign out (CRM-P1.8); a signed-in person who is not a
 * current member sees "You aren't a member of this firm" and a sign-out, and nothing else, whichever firm they do
 * belong to, unless they are signed in from an organisation the firm lists: then they are told they have asked to join and that an owner
 * must approve them (CRM-P1.4). This decides only what to render: the database refuses the data to a non-member anyway, and no firm is
 * put in the token.
 */
const FirmAddressGate = ({ children }: { children: ReactNode }) => {
  const firm = useFirmAddress();
  const { user, loading, isAnonymous, signOut } = useAuth();
  const { pathname } = useLocation();
  const userId = user?.id;
  // Membership is asked only at an address a firm holds.
  const address = firm.status === "known" ? firm.address : null;
  // The answer belongs to one person at one address: another person's, or another address's, is no answer.
  const asked = `${address}|${userId}`;
  const [answer, setAnswer] = useState<{ asked: string; result: Exclude<Membership, "checking"> } | null>(null);
  const membership: Membership = answer && answer.asked === asked ? answer.result : "checking";
  const [attempt, setAttempt] = useState(0);
  // A guest session is an employer's intake, not a sign-in to a firm.
  const signedIn = Boolean(userId) && !isAnonymous;

  // Joining a firm changes the answer: ask again, or the answer kept from before would refuse them until a reload.
  useEffect(() => onMembershipChanged(() => setAttempt((n) => n + 1)), []);

  useEffect(() => {
    if (!address || !signedIn) return;
    let cancelled = false;
    setAnswer(null);
    // Whether the firm is suspended is asked only of a member: the database tells no one else.
    fetchIsMemberOfFirmAddress(address)
      .then(async (ok): Promise<Exclude<Membership, "checking">> => {
        // Someone who is not a member is asked about once: the database answers "asked" only for a person whose own sign-in comes from an
        // organisation this firm lists, and "none" for everyone else, so what the rest see is what they saw before.
        if (!ok) {
          // A platform admin is no member; the database tells only them whether they hold a support session here, open or just over.
          const support = await fetchMySupportSessionHere();
          if (support) return support.isOpen ? "support" : "support_ended";
          return (await askToJoinFirm(address)) === "asked" ? "asked" : "not_member";
        }
        // The database answers "member" for a support session too (the role is `support`), so a person who holds an open one here is
        // asked first: they are let in to read, and no sign-in is written for them (it would fail every time, and is never theirs).
        const holding = await fetchMySupportSessionHere();
        if (holding?.isOpen) return "support";
        return (await fetchIsMySuspendedFirmAtAddress(address)) ? "suspended" : "member";
      })
      .then(
        (result) => !cancelled && setAnswer({ asked, result }),
        () => !cancelled && setAnswer({ asked, result: "error" }),
      );
    return () => { cancelled = true; };
  }, [address, userId, signedIn, asked, attempt]);

  // One sign-in is one entry: the key is the address, the person and the moment of their sign-in (it doesn't change when
  // the session is refreshed or the page reloaded).
  const signInKey = `${address}|${userId}|${user?.last_sign_in_at ?? ""}`;
  useEffect(() => {
    if (!address || !signedIn || membership !== "member" || signInReported(signInKey)) return;
    // A write that fails is not marked, so the next page tries again (a password sign-in is held back until its second
    // factor is done, for one).
    void recordFirmSignIn(address).then((ok) => {
      if (ok) markSignInReported(signInKey);
    });
  }, [address, signedIn, membership, signInKey, pathname]);

  if (firm.status === "none") return <>{children}</>;
  if (firm.status === "error") {
    return (
      <Message title="We couldn't load this page">
        <button onClick={firm.retry} className="text-primary underline hover:text-primary/90">Try again</button>
      </Message>
    );
  }
  if (firm.status === "checking") return <Checking />;
  if (firm.status === "unknown") {
    if (loading) return <Checking />;
    // A plain not-found page for everyone. A session that exists here anyway can be ended from it.
    return (
      <>
        <NotFound />
        {user && (
          <div className="fixed inset-x-0 bottom-6 text-center">
            <button onClick={() => void signOut()} className="text-primary underline hover:text-primary/90">Sign out</button>
          </div>
        )}
      </>
    );
  }
  if (SIGN_IN_LANDING_PATHS.includes(pathname)) return <>{children}</>;
  // An invitation's link is opened by someone who is not a member yet, to become one. The page holds no firm data and the
  // database decides who may accept (CRM-P1.2); every other page still refuses a person who is not a member.
  if (pathname === JOIN_PATH) return <>{children}</>;
  if (loading) return <Checking />;
  if (!signedIn) return <>{children}</>;
  // An employer's page holds nothing of the firm's console, so it stays up while the person is checked: taken down and put back, the intake returned to its first tab and the
  // statements an employer had ticked were gone, at the moment they verified their email.
  if (membership === "checking") return isEmployerPage(pathname) ? <>{children}</> : <Checking />;
  if (membership === "error") {
    return (
      <Message title="We couldn't check your access">
        <button onClick={() => setAttempt((n) => n + 1)} className="text-primary underline hover:text-primary/90">Try again</button>
      </Message>
    );
  }
  if (membership === "not_member") {
    if (isEmployerPage(pathname)) return <>{children}</>;
    return (
      <Message title="You aren't a member of this firm">
        <p className="text-muted-foreground mb-4">If this firm is helping you find a PEO, your intake is in your <a href={CLIENT_HOME_PATH} className="text-primary underline hover:text-primary/90">client portal</a>.</p>
        <button onClick={() => void signOut()} className="text-primary underline hover:text-primary/90">Sign out</button>
      </Message>
    );
  }
  if (membership === "support_ended") {
    return (
      <Message title="The support hour has ended">
        <p className="text-muted-foreground mb-4">Nevermore support access to {firm.name} has ended, so there is nothing more to see here. Start another from the firms page if you need to.</p>
        <a href={platformFirmsUrl()} className="text-primary underline hover:text-primary/90">Back to the firms page</a>
      </Message>
    );
  }
  if (membership === "asked") {
    return (
      <Message title={`You've asked to join ${firm.name}`}>
        <p className="text-muted-foreground mb-4">
          An owner of {firm.name} has to approve you before you can use it. There is nothing more for you to do now. Once they have, check again.
        </p>
        <div className="flex gap-4 justify-center">
          <button onClick={() => setAttempt((n) => n + 1)} className="text-primary underline hover:text-primary/90">Check again</button>
          <button onClick={() => void signOut()} className="text-primary underline hover:text-primary/90">Sign out</button>
        </div>
      </Message>
    );
  }
  if (membership === "suspended") {
    return (
      <Message title={`${firm.name} is suspended`}>
        <p className="text-muted-foreground mb-4">Nobody can use this firm until Nevermore lifts the suspension. Contact Nevermore to ask why and what to do next. Nothing has been deleted.</p>
        <button onClick={() => void signOut()} className="text-primary underline hover:text-primary/90">Sign out</button>
      </Message>
    );
  }
  return <>{children}</>;
};

const Checking = () => (
  <div className="min-h-screen bg-background flex items-center justify-center" role="status">
    <Loader2 className="w-6 h-6 text-primary animate-spin" aria-hidden="true" />
    <span className="sr-only">Checking access…</span>
  </div>
);

const Message = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className="min-h-screen bg-background flex items-center justify-center px-6">
    <div className="text-center max-w-md">
      <ShieldAlert className="w-8 h-8 text-primary mx-auto mb-4" aria-hidden="true" />
      <h1 className="font-display text-2xl font-bold mb-3">{title}</h1>
      {children}
    </div>
  </div>
);

export default FirmAddressGate;
