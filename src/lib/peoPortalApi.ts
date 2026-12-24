// The PEO portal (joshrkay/Nevermore#87; 20261226100000_peo_portal.sql; the peo-portal edge function): who a firm lets in for a PEO, and what an underwriter reads.
// The database decides every rule and words every refusal; it is off until counsel's wording is on file, and then the firm's list says so.
import { supabase } from "@/integrations/supabase/client";
import { PEO_PORTAL_TERMS, PEO_PORTAL_TERMS_VERSION } from "@/data/legalWording";
import { functionErrorReply } from "@/lib/functionError";

type DbError = { code?: string; message?: string };
/** The codes whose message is a sentence written for the person. */
const IN_WORDS = new Set(["22023", "42501", "PT404", "PT423", "55000", "EA005"]);
const said = (error: DbError, fallback: string) => new Error(error.code && IN_WORDS.has(error.code) && error.message ? error.message : fallback);

// ---------- The firm's side ----------

export interface PortalPerson {
  id: number;
  email: string;
  name: string | null;
  invited_at: string;
  invited_by: string | null;
  expires_at: string;
  joined_at: string | null;
  removed_at: string | null;
  removed_by: string | null;
}

/** Whether the firm can let people in, and everyone it has let in for a PEO, those removed too, newest first. */
export async function loadPortalPeople(firmId: string, peoId: number): Promise<{ on: boolean; people: PortalPerson[] }> {
  const { data, error } = await supabase.rpc("peo_underwriters_list", { p_firm_id: firmId, p_peo_id: peoId });
  if (error) throw said(error, "Couldn't load who can sign in. Try again.");
  return data as unknown as { on: boolean; people: PortalPerson[] };
}

/** Lets someone in and emails them. Resolves with how the email fared: the invitation is kept either way. */
export async function invitePortalPerson(firmId: string, peoId: number, email: string, name: string): Promise<"sent" | "failed" | "unknown"> {
  const { data, error } = await supabase.functions.invoke("peo-portal", { body: { action: "invite", firm_id: firmId, peo_id: peoId, email: email.trim(), name: name.trim() || null } });
  if (error) throw new Error((await functionErrorReply(error as { context?: unknown })).reason ?? "Couldn't send the invitation. Try again.");
  const delivery = (data as { delivery?: string } | null)?.delivery;
  // An answer that does not say it went is not a success.
  return delivery === "sent" || delivery === "failed" ? delivery : "unknown";
}

export async function removePortalPerson(firmId: string, id: number): Promise<void> {
  const { error } = await supabase.rpc("remove_peo_underwriter", { p_firm_id: firmId, p_id: id });
  if (error) throw said(error, "That person wasn't removed. Try again.");
}

// ---------- The underwriter's side ----------

export interface PortalSubmission { quote_request_id: number; company_name: string; file_id: string; version: number; peo_name: string; firm_name: string; sent_on: string | null }
export interface PortalHome { terms_version: string; invitations: { firm_name: string; peo_name: string }[]; submissions: PortalSubmission[] }
export interface OpenSubmission extends Omit<PortalSubmission, "sent_on"> { files: { n: number; name: string; what: string }[]; open_items: string[] }

export async function loadPortalHome(): Promise<PortalHome> {
  const { data, error } = await supabase.rpc("peo_portal_home");
  if (error) throw said(error, "Couldn't load your submissions. Try again.");
  return data as unknown as PortalHome;
}

/** Records the words shown, under their version, as the underwriter's yes. */
export async function joinPortal(): Promise<void> {
  const { error } = await supabase.rpc("peo_portal_join", { p_version: PEO_PORTAL_TERMS_VERSION, p_text: PEO_PORTAL_TERMS.join("\n") });
  if (error) throw said(error, "Your answer wasn't saved. Try again.");
}

/** Opens one submission, which records that they did. */
export async function openPortalSubmission(quoteRequestId: number): Promise<OpenSubmission> {
  const { data, error } = await supabase.rpc("peo_portal_open", { p_quote_request_id: quoteRequestId });
  if (error) throw said(error, "Couldn't open this submission. Try again.");
  return data as unknown as OpenSubmission;
}

/** One file's bytes, which records the download. */
export async function downloadPortalFile(quoteRequestId: number, n: number): Promise<Blob> {
  const { data, error } = await supabase.functions.invoke("peo-portal", { body: { action: "file", quote_request_id: quoteRequestId, n } });
  if (error) throw new Error((await functionErrorReply(error as { context?: unknown })).reason ?? "We couldn't download that file. Try again.");
  return data as Blob;
}
