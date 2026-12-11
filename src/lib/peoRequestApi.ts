// What the request form on the public /peos page asks (docs/SIGNUP_FLOWS_SPEC.md, W-6; supabase/functions/peo-request): one call to the peo-request function, which checks the
// visitor with Cloudflare Turnstile and then keeps the request for a platform admin. The page never asks the database itself: its function is the service role's alone, so the
// check cannot be skipped. The database decides every rule (the fields, how many an hour); this only puts the answer into the page's shape. It is not an account, a listing or an
// agreement, and no firm sees it.

import type { IntakeSource } from "@/data/intakeSource";

/** What the visitor typed (every text as typed, a blank is nothing), the source codes of the link they followed, and the token Turnstile's widget gave. */
export interface PeoRequest {
  name: string;
  email: string;
  /** The PEO's name, in free text: never checked against the list of PEOs. */
  peo: string;
  role: string;
  message: string;
  /** The codes of the link that brought them (the four an intake keeps), or none. */
  source: IntakeSource | null;
  /** Turnstile's one-time token for this request. */
  token: string;
}

/** "taken": kept (a repeat of the same email counts as taken). "busy": the door has had its share for this hour, try later. */
export type PeoRequestAnswer = "taken" | "busy";

const FAILED = "Couldn't send your request. Try again.";

/** What the form and the function both say when sending a request is not set up: no site key, or no secret. */
export const NOT_AVAILABLE = "Sending a request isn't available right now";

/** Whether the form can be offered: it needs Turnstile's site key, and is never open without the check. */
export const peoRequestAvailable = (): boolean => Boolean((import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined)?.trim());

/** A refusal in words: `invalid` (the database says what is wrong with a field) or `failed`. */
export class PeoRequestError extends Error {
  constructor(readonly kind: "invalid" | "failed", message: string) {
    super(message);
  }
}

/** The words the function writes for a visitor; any other answer is shown as the plain sentence. */
const VISITOR_WORDS = new Set([NOT_AVAILABLE, "The check didn't pass. Try again.", "Confirm you are not a robot, then try again."]);

function fail(): never {
  throw new PeoRequestError("failed", FAILED);
}

export async function requestPeoListing(request: PeoRequest): Promise<PeoRequestAnswer> {
  const { source, ...typed } = request;
  let res: Response;
  try {
    res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/peo-request`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string },
      body: JSON.stringify({
        ...typed,
        referral_code: source?.referral_code ?? null,
        utm_source: source?.utm_source ?? null,
        utm_medium: source?.utm_medium ?? null,
        utm_campaign: source?.utm_campaign ?? null,
      }),
    });
  } catch {
    return fail();
  }
  const body = (await res.json().catch(() => null)) as { answer?: unknown; error?: unknown } | null;
  if (res.ok) return body?.answer === "busy" ? "busy" : body?.answer === "taken" ? "taken" : fail();
  // The database wrote the words of a refused field (22023, 422) for a visitor; the function wrote the others'. Nothing else is shown.
  if (res.status === 422 && typeof body?.error === "string") throw new PeoRequestError("invalid", body.error);
  if (typeof body?.error === "string" && VISITOR_WORDS.has(body.error)) throw new PeoRequestError("failed", body.error);
  return fail();
}
