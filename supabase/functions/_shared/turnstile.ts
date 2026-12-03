// Cloudflare Turnstile's check of a visitor's token, shared by the functions that take a form from someone who is not signed in (contact-request, peo-request).
// Never open without it: anything but a plain success is never a pass, so a provider that is down closes the form rather than opening it.

export const SITEVERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

/** The visitor's address as the platform's proxy passes it: the first of X-Forwarded-For. Turnstile weighs it as remoteip. */
export const callerAddress = (req: Request): string => req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "";

export interface TurnstileDeps {
  fetch: (url: string, init: RequestInit) => Promise<Response>;
}

/** Turnstile's verdict on a token: `passed`, `failed` (it says no), or `unavailable` (it could not be asked, or its answer is no verdict at all). */
export async function checkToken(deps: TurnstileDeps, secret: string, token: string, remoteip: string): Promise<"passed" | "failed" | "unavailable"> {
  try {
    const res = await deps.fetch(SITEVERIFY, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ secret, response: token, remoteip }).toString(),
    });
    if (!res.ok) return "unavailable";
    const verdict = (await res.json()) as { success?: unknown } | null;
    if (verdict?.success === true) return "passed";
    return verdict?.success === false ? "failed" : "unavailable";
  } catch {
    return "unavailable";
  }
}
