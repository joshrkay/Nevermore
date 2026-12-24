// A PEO's answer from its bundle link (R-1.1, R-1.2), as the page gives it to supabase/functions/bundle-link/answer.ts.

/** What a PEO gives on the page: a message, files, a quote's figures, or any of them together. */
export interface LinkAnswer {
  /** The page's own id for this answer: sending it again records nothing twice. */
  id: string;
  name: string;
  email: string;
  message: string;
  offer: unknown | null;
  files: readonly File[];
}

/** A refusal in the function's own words. */
export class AnswerRefused extends Error {}
