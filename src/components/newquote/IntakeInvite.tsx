import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatWhen } from "@/data/accountPage";
import { fetchIntakeInviteStatus, inviteClient, makeClientLink, remindClient } from "@/lib/brokerIntake";
import { CLIENT_HOME_PATH } from "@/lib/firmHost";
import { LinkToCopy } from "./LinkToCopy";

// New quote step 2's hand-over to the contact (CRM-Q2.2, D-1873) and step 3's waiting line (CRM-Q2.4, D-1874): the invitation to finish and certify, to the contact's own email by default, and once it is
// sent who the quote waits for. The database and the server function decide every rule (D-1755, D-1756); a refusal is shown in the words it was given.
//
// The same invitation can be a link the agent sends themselves, in a text or from their own mailbox (D-2670): it is made for the same address, works once and for 14 days, and
// opens only for someone signed in with that address, so passing it on gives nobody else the answers.

const statusKey = (intakeId: string | null) => ["new-quote", intakeId, "invite"];

/**
 * `intakeId` is null where no intake is started yet (Send to client, D-2671): `startIntake` then makes it when the agent first sends or asks for a link, never before.
 * `openForm` shows the address at once, for a place that was opened to send.
 */
export function IntakeInvite({ intakeId: given, contact, openForm = false, startIntake, onSent }: {
  intakeId: string | null;
  contact: { name: string; email: string | null } | null;
  openForm?: boolean;
  startIntake?: () => Promise<string>;
  /** An invitation was made or replaced: the page around it can ask for its records again. */
  onSent?: () => void;
}) {
  const [asking, setAsking] = useState(openForm);
  const [email, setEmail] = useState(contact?.email ?? "");
  const [reminded, setReminded] = useState(false);
  const [link, setLink] = useState<{ url: string; email: string; expiresAt: Date; replaced: boolean } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  // One send at a time: a second click would email the contact again, and the newer link stops the first one working.
  const [sending, setSending] = useState(false);
  // The intake this started, kept so that a send that fails after it doesn't start another.
  const [started, setStarted] = useState<string | null>(null);
  const intakeId = given ?? started;
  const queryClient = useQueryClient();
  // For an intake just started here, asked only once the send is over: asked beside it, the answer can be from before the invitation was made, and the link would never show.
  const status = useQuery({ queryKey: statusKey(intakeId), queryFn: () => fetchIntakeInviteStatus(intakeId!), enabled: given !== null || (started !== null && !sending), retry: false });
  const s = status.data;
  const theIntake = async (): Promise<string> => {
    if (intakeId) return intakeId;
    const made = await startIntake!();
    setStarted(made);
    return made;
  };
  // Runs a send, then reads the invitation's state again; a refusal is shown, never lost.
  const run = (action: (id: string) => Promise<unknown>, done?: () => void) => {
    if (sending) return;
    setProblem(null);
    setReminded(false);
    setLink(null);
    setSending(true);
    void theIntake()
      .then(async (id) => {
        await action(id);
        done?.();
        await queryClient.invalidateQueries({ queryKey: statusKey(id) });
        onSent?.();
      })
      .catch((e: unknown) => setProblem(e instanceof Error ? e.message : "Couldn't send the invitation. Try again."))
      .finally(() => setSending(false));
  };
  const send = () => run((id) => inviteClient({ intakeId: id, email, name: contact?.name }));
  const getLink = (replace: boolean) => run(async (id) => setLink({ ...(await makeClientLink({ intakeId: id, replace, email, name: contact?.name })), replaced: replace }));
  const alert = problem && <p role="alert" className="text-sm text-destructive">{problem}</p>;
  const shared = link && (
    <LinkToCopy url={link.url} label="Link to send your client">
      {`It works once, until ${formatWhen(link.expiresAt.toISOString())}, for someone signed in as ${link.email}.${link.replaced ? " Any link sent before has stopped working." : ""}`}
    </LinkToCopy>
  );
  if (intakeId !== null && status.isPending && !sending) return null;
  if (s && s.state === "accepted") {
    const who = (s.contactName ?? s.email).split(/\s+/)[0];
    return (
      <div className="space-y-2 text-sm">
        <p className="font-medium">{`Waiting for ${who} to certify`}</p>
        <p className="text-muted-foreground">{`${who} opened the intake${s.acceptedAt ? ` ${formatWhen(s.acceptedAt.toISOString())}` : ""} and can come back to it at any time, signed in as ${s.email}.`}</p>
        <LinkToCopy url={`${window.location.origin}${CLIENT_HOME_PATH}`} label="Their client portal" />
      </div>
    );
  }
  if (s && s.state !== "none") {
    const who = (s.contactName ?? s.email).split(/\s+/)[0];
    return (
      <div className="space-y-2 text-sm">
        <p className="font-medium">{`Waiting for ${who} to certify`}</p>
        <p className="text-muted-foreground">{`Invited ${formatWhen(s.invitedAt.toISOString())} · ${s.lastOpenedAt ? `Last opened ${formatWhen(s.lastOpenedAt.toISOString())}` : "Not opened yet"}`}</p>
        {s.state === "expired" && <p className="text-destructive">{`The link expired ${formatWhen(s.expiresAt.toISOString())}. Remind sends a new one.`}</p>}
        {s.delivery === "failed" && <p className="text-destructive">The email didn't go out. Remind sends it again.</p>}
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" disabled={sending} onClick={() => run(remindClient, () => setReminded(true))}>Remind</Button>
          <Button type="button" variant="outline" size="sm" disabled={sending} onClick={() => getLink(true)}>Get a new link to share</Button>
        </div>
        {!link && <p className="text-xs text-muted-foreground">Either one makes a new link, and the one sent before stops working.</p>}
        {reminded && <p role="status">{`Reminder sent to ${who}.`}</p>}
        {shared}
        {alert}
      </div>
    );
  }
  if (!asking) {
    // One button (D-1909), named for the person it invites. There were two, "Invite the contact to finish and certify" and "The contact does it all", and both sent the same link: the second only skipped
    // the form. Either way the contact finishes and signs, whatever the firm has entered, so the button says who and shows where the invitation goes before anything is sent.
    const first = contact?.name.trim().split(/\s+/)[0];
    return (
      <div className="space-y-1">
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={() => setAsking(true)}>{first ? `Invite ${first}` : "Invite the contact"}</Button>
        </div>
        {alert}
      </div>
    );
  }
  return (
    <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); send(); }}>
      <div className="flex flex-wrap items-end gap-2">
        <div className="space-y-1">
          <Label htmlFor="invite-email">Contact's email</Label>
          <Input id="invite-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <Button type="submit" disabled={sending}>Send invitation</Button>
        <Button type="button" variant="outline" disabled={sending} onClick={() => getLink(false)}>Get a link to share</Button>
      </div>
      <p className="text-xs text-muted-foreground">Send invitation emails them the link. Get a link to share gives you the link to send yourself. Either way they sign in with this email.</p>
      {shared}
      {alert}
    </form>
  );
}
