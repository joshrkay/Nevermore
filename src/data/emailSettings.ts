// Email settings (story CRM-X2.1): the limits on a person's signature, which the database keeps too (20261208090000_email_settings.sql, the sync block
// email_signature_limits, compared by src/data/schemaSync.test.ts), and how the owner's reminder names the people it goes to.

export const EMAIL_SIGNATURE_MAX_CHARS = 1000;
export const EMAIL_SIGNATURE_MAX_LINES = 10;

/** A signature as the database keeps it: trimmed, with plain line ends. Empty is none. */
export const cleanSignature = (text: string): string => text.replace(/\r\n/g, "\n").trim();

/** What the database would refuse a signature for, in its own words, so the form can say so before it is sent; null when it can be saved. */
export function signatureProblem(text: string): string | null {
  const sig = cleanSignature(text);
  // Characters as Postgres counts them (code points), not UTF-16 units.
  if ([...sig].length > EMAIL_SIGNATURE_MAX_CHARS) return `A signature can be at most ${EMAIL_SIGNATURE_MAX_CHARS.toLocaleString("en-US")} characters`;
  if (sig.split("\n").length > EMAIL_SIGNATURE_MAX_LINES) return `A signature can be at most ${EMAIL_SIGNATURE_MAX_LINES} lines`;
  return null;
}

/** "Marcus", "Marcus and Lin", "Marcus, Lin and Priya"; past three, "all 5". */
export function namesInWords(names: readonly string[]): string {
  if (names.length > 3) return `all ${names.length}`;
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}
