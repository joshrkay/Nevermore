// Email settings (story CRM-X2.1; 20261208090000_email_settings.sql): a person's own signature, which the database adds under everything they send from
// the product, and an owner's view of who in the firm has connected a mailbox, with a reminder for the rest.
import { supabase } from "@/integrations/supabase/client";
import { AdvisorApiError, fetchMyMailbox, type MyMailbox } from "@/lib/advisorApi";

/** The database's own words for a refusal the person can act on (a signature too long, a firm that is closing or only being looked at). */
const ownWords = (error: { code?: string; message?: string }, fallback: string) =>
  (error.code === "22023" || error.code === "PT423") && error.message ? error.message : fallback;

/** The caller's own mailbox: whether one is connected, and its address. Read here so the Email section has one module to load from. */
export const loadMyMailbox = (): Promise<MyMailbox> => fetchMyMailbox();

/** The caller's own signature; empty when they have none. */
export async function loadMySignature(): Promise<string> {
  const { data, error } = await supabase.rpc("my_email_signature");
  if (error) throw new AdvisorApiError("Couldn't load your signature. Try again.", error.code);
  return typeof data === "string" ? data : "";
}

/** Saves it, trimmed by the database; empty clears it. Answers what was saved. */
export async function saveMySignature(signature: string): Promise<string> {
  const { data, error } = await supabase.rpc("set_my_email_signature", { p_signature: signature });
  if (error) throw new AdvisorApiError(ownWords(error, "Your signature wasn't saved. Try again."), error.code);
  return typeof data === "string" ? data : "";
}

export interface MemberWithoutMailbox {
  userId: string;
  name: string;
  isYou: boolean;
  /** When an owner last reminded them, or null. */
  remindedAt: string | null;
}

export interface TeamMailboxes {
  members: number;
  connected: number;
  notConnected: MemberWithoutMailbox[];
}

const readTeam = (data: unknown): TeamMailboxes | null => {
  const d = data as { members?: unknown; connected?: unknown; not_connected?: unknown } | null;
  if (!d || typeof d.members !== "number" || typeof d.connected !== "number" || !Array.isArray(d.not_connected)) return null;
  const notConnected = d.not_connected.flatMap((m: { user_id?: unknown; name?: unknown; is_you?: unknown; reminded_at?: unknown }) =>
    typeof m?.user_id === "string" && typeof m.name === "string"
      ? [{ userId: m.user_id, name: m.name, isYou: m.is_you === true, remindedAt: typeof m.reminded_at === "string" ? m.reminded_at : null }]
      : []);
  return { members: d.members, connected: d.connected, notConnected };
};

/** How many of the firm's members have connected a mailbox, and who hasn't. An owner's, or a support session's to read. */
export async function loadTeamMailboxes(firmId: string): Promise<TeamMailboxes> {
  const { data, error } = await supabase.rpc("firm_mailbox_status", { p_firm_id: firmId });
  const team = error ? null : readTeam(data);
  if (!team) throw new AdvisorApiError("Couldn't load who has connected a mailbox. Try again.", error?.code);
  return team;
}

/** Emails each member with no mailbox, once a day each; never the owner asking. Answers how many were reminded now, and how many already today. */
export async function remindTeamMailboxes(firmId: string): Promise<{ reminded: number; alreadyReminded: number }> {
  const { data, error } = await supabase.rpc("remind_to_connect_mailbox", { p_firm_id: firmId });
  if (error) throw new AdvisorApiError(ownWords(error, "The reminder wasn't sent. Try again."), error.code);
  const d = data as { reminded?: unknown; already_reminded?: unknown } | null;
  return { reminded: typeof d?.reminded === "number" ? d.reminded : 0, alreadyReminded: typeof d?.already_reminded === "number" ? d.already_reminded : 0 };
}
