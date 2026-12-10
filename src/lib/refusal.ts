// What the database's refusals mean, in one place. A function of the database refuses with a code and, often, a sentence of its own; every
// call the app makes reads that the same way:
//
// * a session the server no longer accepts is "ended", said in its own words (the flag `unauthenticated` signs the person out where a page reads it);
// * PT404 is "notFound", in our words (the database answers the same for "not there" and "not yours to see");
// * PT423 is "readOnly" (a closing firm, Nevermore support: ADR 0023, ADR 0024), in the database's words;
// * 22023 is "invalid", in the database's words, which say what to change;
// * 42501 is "notAllowed", in the database's words;
// * anything else is "failed": the caller's fallback, never the database's or the network's text, which is not for a person.
//
// A call that gives a code a meaning of its own (PT409 is "this account has opportunities" on one call and "move anyway?" on another) says so
// in `also`, and that is all it says.

/** The kinds every call shares. A call adds its own in `also` ("archived", "confirm", "hasOpportunities"). */
export type CommonRefusal = "ended" | "notFound" | "readOnly" | "invalid" | "notAllowed" | "failed";
export type RefusalKind = CommonRefusal | (string & {});

/** A call that did not give an answer: why (`kind`), in words a person can read (`message`), with the database's code when it gave one. */
export class Refusal extends Error {
  /** The session has ended: a page that reads this signs the person out rather than retrying. */
  readonly unauthenticated: boolean;
  /** The database refused the caller's role (42501). */
  readonly forbidden: boolean;
  constructor(readonly kind: RefusalKind, message: string, readonly code?: string) {
    super(message);
    this.name = "Refusal";
    this.unauthenticated = kind === "ended";
    this.forbidden = code === "42501";
  }
}

export type DbError = { code?: string | null; message?: string | null };

/** A string is used when the database gives no sentence of its own; a function always decides, and is given the database's sentence ("" when none). */
type Words = string | ((said: string) => string);

export interface RefusalWords {
  /** What a person is told when nothing below explains the failure, and for "invalid" when the database gives no sentence. */
  fallback: string;
  /** Our words for PT404. */
  notFound?: string;
  /** For 42501 when the database gives no sentence. */
  notAllowed?: string;
  /** Codes this call reads its own way, by code: a kind (the database's sentence shows, or the fallback), or a kind with its words. Read before the shared codes. */
  also?: Record<string, RefusalKind | { kind: RefusalKind; words?: Words }>;
}

export const SESSION_ENDED = "Your session has expired. Sign in again to continue.";

// The API reports a lapsed or unusable token as PostgREST's PGRST301-303; storage words it differently.
export const isEndedSession = (error: DbError): boolean =>
  error.code !== "42501" && (["PGRST301", "PGRST302", "PGRST303"].includes(error.code ?? "") || /\bjwt\b|exp claim/i.test(error.message ?? ""));

const NOT_FOUND = "That isn't available any more. Reload the page.";
const READ_ONLY = "This can't be changed right now.";
const NOT_ALLOWED = "You can't change this.";

/** The refusal to throw for a call the database did not answer. */
export function refusalOf(error: DbError, words: RefusalWords): Refusal {
  const code = error.code ?? undefined;
  const said = error.message ?? "";
  if (isEndedSession(error)) return new Refusal("ended", SESSION_ENDED, code);
  const own = code ? words.also?.[code] : undefined;
  if (own !== undefined) {
    const { kind, words: w } = typeof own === "string" ? { kind: own, words: undefined } : own;
    return new Refusal(kind, typeof w === "function" ? w(said) : said || w || words.fallback, code);
  }
  switch (code) {
    case "PT404": return new Refusal("notFound", words.notFound ?? NOT_FOUND, code);
    case "PT423": return new Refusal("readOnly", said || READ_ONLY, code);
    case "22023": return new Refusal("invalid", said || words.fallback, code);
    case "42501": return new Refusal("notAllowed", said || words.notAllowed || NOT_ALLOWED, code);
    default: return new Refusal("failed", words.fallback, code);
  }
}

/**
 * The words to show a person for a call that was refused, or undefined when there is nothing to say but the screen's own "couldn't do that":
 * the error is not a refusal, the session ended (the screen's words show, as they did), or it is a plain failure. With `failures`, a plain
 * failure's words (the call's own fallback) are given too.
 */
export function refusedWords(e: unknown, failures = false): string | undefined {
  if (!(e instanceof Refusal) || e.kind === "ended") return undefined;
  return e.kind === "failed" && !failures ? undefined : e.message;
}

/** True for a refusal that has words of its own to show: not a plain failure, and not an ended session. */
export const isRefused = (e: unknown): e is Refusal => refusedWords(e) !== undefined;
