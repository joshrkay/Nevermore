// Legal wording the product shows and records, in one place (D-12), so counsel's text is one change. Today it holds the employer's authorization of
// each PEO (M-1.1, slice 6.6a). The database records an authorization with this wording and its version (public.set_peo_authorization) and refuses
// any other version (EA005); src/data/schemaSync.test.ts keeps the version equal to public.peo_authorization_version().
//
// Bump the version, here and in a migration, whenever the wording changes. Authorizations already signed stay in place; a PEO added later is
// authorized under the new wording (M-1.1).
//
// DRAFT: NOT LEGALLY REVIEWED. Every screen that shows this wording says so (WORDING_IS_DRAFT, DRAFT_WORDING_NOTICE) until counsel approves it
// (docs/LEGAL_REVIEW.md).

import type { QuoteLine } from "@/data/lines";

export const PEO_AUTHORIZATION_VERSION = "2026-11-draft-1";

/** True until counsel has approved the wording in this module. */
export const WORDING_IS_DRAFT = true;

/** Shown beside the wording on every screen that shows it while it is a draft (D-12). */
export const DRAFT_WORDING_NOTICE = "Draft wording, not yet reviewed by counsel";

/** The exact words recorded when the employer ticks a PEO's box. */
export function peoAuthorizationText(peo: string): string {
  return `I authorize ${peo} to receive my company's packet, including my employees' personal information, so that it can consider my company for a quote. I can withdraw this at any time.`;
}

/** The exact words recorded when the employer unticks a PEO's box. */
export function peoWithdrawalText(peo: string): string {
  return `I withdraw my authorization for ${peo} to receive my company's packet. Nothing more is to be sent to ${peo}.`;
}

/** The question on Certify & sign, after the certification (D-608). */
export const PEO_AUTHORIZATION_QUESTION = "Which PEOs may receive your packet?";

/** What the employer reads above the boxes. */
export const PEO_AUTHORIZATION_EXPLAINER =
  "Tick each PEO your advisor may send your packet to. Your packet includes your employees' personal information. You don't have to tick any: with none ticked, nothing is sent. You can add or withdraw a PEO at any time from your profile.";

/**
 * The same question and explainer for each line (ADR 0029): on a workers' comp intake the employer chooses among carriers, and is never asked about a PEO.
 * The words recorded with a tick (peoAuthorizationText, peoWithdrawalText) name the market itself and say neither word, so they are the same for every
 * line, under the one version. DRAFT: NOT LEGALLY REVIEWED, as the rest of this module.
 */
export const AUTHORIZATION_WORDING: Record<QuoteLine, { question: string; explainer: string; theOneYouTick: string; couldNotLoad: string }> = {
  peo: {
    question: PEO_AUTHORIZATION_QUESTION,
    explainer: PEO_AUTHORIZATION_EXPLAINER,
    theOneYouTick: "the PEO you tick",
    couldNotLoad: "We couldn't load the PEOs. Check your connection and try again.",
  },
  workers_comp: {
    question: "Which workers' comp carriers may receive your packet?",
    explainer:
      "Tick each carrier your advisor may send your packet to. Your packet includes your employees' personal information. You don't have to tick any: with none ticked, nothing is sent. You can add or withdraw a carrier at any time from your profile.",
    theOneYouTick: "the carrier you tick",
    couldNotLoad: "We couldn't load the carriers. Check your connection and try again.",
  },
};

/**
 * The line every message to a PEO carries, last in the fixed block under the advisor's note (M-2.1, D-12): the "line counsel requires", in draft. The
 * database writes it into the message (public.peo_send_notice, kept equal by schemaSync.test.ts), so the advisor can't edit it. No apostrophes: the
 * sync test reads the database's copy as one quoted string.
 */
export const PEO_SEND_NOTICE =
  "Draft wording: sent with the authorization of the employer, for this PEO alone to consider them for a quote. Please do not pass the link on.";

/**
 * The same line on a message to a carrier, on a workers' comp search (ADR 0029): the database writes it in place of the PEO's (public.carrier_send_notice,
 * kept equal by schemaSync.test.ts), so a carrier is never told the message was for a PEO. DRAFT: NOT LEGALLY REVIEWED. No apostrophes, as above.
 */
export const CARRIER_SEND_NOTICE =
  "Draft wording: sent with the authorization of the employer, for this carrier alone to consider them for a quote. Please do not pass the link on.";

/**
 * The version of the words an employer chooses a quote under (#85, N-3.4, N-3.5). The database records them with the choice and refuses any other version (EA005);
 * src/data/schemaSync.test.ts keeps it equal to public.quote_choice_version(). DRAFT: NOT LEGALLY REVIEWED.
 */
export const QUOTE_CHOICE_VERSION = "2026-12-draft-1";

/** The exact words recorded when the employer says they want a quote: their choice, and their yes to the final packet going to that PEO. */
export function quoteChoiceText(peo: string): string {
  return `I want to go ahead with ${peo}'s quote. My advisor may send ${peo} my final certified packet and documents, including my employees' personal information, so it can set up my company. This is not an agreement with ${peo}: I will sign that separately.`;
}

/** The exact words recorded when the employer takes that back. */
export function quoteChoiceWithdrawnText(peo: string): string {
  return `I no longer want to go ahead with ${peo}'s quote.`;
}

/** How the advisor is paid, beside the quotes an employer reads (#85, decision 5). Counsel words this line. DRAFT: NOT LEGALLY REVIEWED. */
export const QUOTE_PAY_DISCLOSURE =
  "Your advisor may be paid by the company you choose, and the amount can differ between them. Ask your advisor how they are paid. The quotes are in alphabetical order, not ranked.";

/**
 * The version of the terms an underwriter agrees to before reading anything in the PEO portal (#87, D-2645). The database records them with the yes and refuses any other version
 * (EA005); src/data/schemaSync.test.ts keeps it equal to public.peo_portal_terms_version(). DRAFT: NOT LEGALLY REVIEWED.
 */
export const PEO_PORTAL_TERMS_VERSION = "2026-12-draft-1";

/** The portal's terms, a point each: shown, and recorded, word for word. Counsel's wording replaces them (D-12). DRAFT: NOT LEGALLY REVIEWED. */
export const PEO_PORTAL_TERMS = [
  "I work for the PEO I was invited for, and I am reading these submissions only to decide whether it can offer a quote.",
  "Submissions hold employees' personal information. I will keep it confidential, share it only with colleagues who need it for that quote, and delete it when the quote is no longer being considered.",
  "This sign-in is mine alone. I will not share it or its codes.",
  "Nevermore records each submission I open and each file I download, and the advisor who sent it can see that record.",
  "My access ends when the submission is closed or withdrawn, or when the advisor removes me.",
];

/** The heading on the employer's profile (D-608). */
export const PEO_AUTHORIZATION_PROFILE_HEADING = "Who can receive my packet";

/** The heading on the intake's first screen at a firm's link, above what the firm will see (P-2.1, D-1744). */
export const FIRM_SEES_ANSWERS_HEADING = "Who will see your answers";

/**
 * What the employer reads on the first screen of an intake started at a firm's link, and what is recorded with their agreement (D-1744): the firm will see
 * the answers. Counsel's wording replaces this one (D-12). DRAFT: NOT LEGALLY REVIEWED.
 */
export function firmSeesAnswersText(firm: string): string {
  return `${firm} invited you, so ${firm} will see everything you enter in this intake: your answers, your employees' personal information and the documents you upload.`;
}

/**
 * What the employer reads before ending a firm's access to their intake, and the firm's name in it (CRM-P2.5, D-1714, D-1827). Counsel's wording replaces
 * this one (D-12). DRAFT: NOT LEGALLY REVIEWED.
 */
export function endFirmAccessText(firm: string): string {
  return `${firm} will no longer see your answers, your employees' personal information or your documents, and nothing more will be sent to a PEO for this intake. ${firm} keeps its own records of your company and of what it already sent, and can't undo this. You can invite a firm again later.`;
}

/**
 * What the client's copy of a comparison says under its figures (BR-4.2, D-2546): what it is, what it is not, and that only the PEO's own agreement binds. Printed with
 * DRAFT_WORDING_NOTICE while this module is a draft. Counsel's wording replaces this one (D-12, QP-D2). DRAFT: NOT LEGALLY REVIEWED.
 */
export const CLIENT_COMPARISON_NOTICE: Record<QuoteLine, string> = {
  peo: "This comparison summarizes quotes received from the PEOs named here. It covers only those quotes and is not an offer. An estimate can change, and the terms are those in the PEO's own proposal and agreement. Annual totals are worked out from the information you certified and count only the cost areas listed with them.",
  workers_comp: "This comparison summarizes quotes received from the carriers named here. It covers only those quotes and is not an offer or insurance advice. An estimate can change, and the terms are those in the carrier's own proposal and policy. Annual totals are worked out from the information you certified and count only the cost areas listed with them.",
};
