# Legal review of public copy

Counsel completes this record before launch (US-6.2, plan H-2.1 to H-2.3, decisions D3, D4 and D10). Until it is
complete, every page that shows this copy says it is a draft pending legal review, and nothing here is approved.

**Status:** not started. No reviewer has been named (D10).

## What is reviewed

| Item | Where it lives | Version | What to check |
|---|---|---|---|
| Privacy Policy (`/privacy`) | `src/pages/PrivacyPage.tsx`. Its data classes and retention table are rendered from `src/data/dataPolicy.ts`, its service providers from `src/data/legal.ts` | `PRIVACY_POLICY_VERSION` `2026-11-draft-2` | Accuracy against the product, every commitment it makes, the retention windows, the provider list |
| Terms of Use (`/terms`) | `src/pages/TermsPage.tsx` | `TERMS_VERSION` `2026-11-draft-2` | Role and what we don't do, eligibility, accuracy, acceptable use, ownership of the packet; write the four bracketed sections (below) |
| Intake consent (shown before the Chamber opens) | `src/data/intakeConsent.ts`, rendered by `src/components/chamber/IntakeConsentGate.tsx` | `INTAKE_CONSENT_VERSION` `2026-11-draft-2`, also `public.intake_consent_version()` in `supabase/migrations/20261107090000_intake_consent_v2.sql` | Who we are, what is shared, how it's used, how long it's kept, and the agreement line (authority to share employee data). The exact text is stored with every agreement (`intake_consents`) |
| Certification consent (The Reckoning, then printed on the Manuscript page and its PDF) | `src/data/certification.ts`, the only definition | `CONSENT_TEXT_VERSION` `2026-10-draft-1` | The three statements and the signing statement (D3), and the draft mark's wording, `CONSENT_DRAFT_LABEL` |
| Notice on the client's copy of a quote comparison (printed under its figures) | `CLIENT_COMPARISON_NOTICE` in `src/data/legalWording.ts` | Draft | Whether a firm may hand an employer several PEOs' or carriers' prices side by side, and in which states that needs a licence (QP-D2); what the notice must say, including how the firm is paid. Until answered, `client_comparison_allowed()` lets only Nevermore's own firm make one |
| Retention windows | `src/data/dataPolicy.ts` (`RETENTION`), enforced by the database functions it names | D4 | Draft 30 days after last change; closed drafts deleted 30 days after closing; submitted records reviewed for deletion 3 years after the latest certification; email delivery events 365 days; monitoring events 90 days; rate-limit records 1 day; browser backup 7 days |
| Role disclosure across the site | Landing page, intake consent, Privacy Policy, Terms of Use, The Reckoning, the notification emails, the Manuscript | n/a | Nothing implies we are a PEO, carrier or agency, that we act or submit for the prospect, or that a listed PEO endorses or works with us. `src/copy.guard.test.ts` bans the phrases we know of |

### Other copy to look at

These make claims that only counsel can stand behind. They are not part of the pages above, and none has been changed:

- **The Manuscript's data note.** Both the page (`src/pages/ManuscriptPage.tsx`) and the PDF (`src/lib/manuscriptPdf.ts`) print: "Information collected here constitutes employer HR records, not Protected Health Information under HIPAA. PHI protections apply upon enrollment submission to a health plan carrier." That is a legal characterization of the data. The landing page made a similar claim ("It's not health data until it goes to a carrier"), which has been removed.
- **The Manuscript's "Prepared by" line** now names the production domain, `nevermorepeo.com` (`SITE_DOMAIN` in `src/data/site.ts`), where it named a `lovable.app` preview domain (QA F12, plan J-1.2). Nothing else on it changed.
- **"For PEO Partners"**, the label of a landing-page section and of a navigation link (`src/pages/LandingPage.tsx`, `src/components/Navbar.tsx`). It addresses PEO underwriters who receive packets. Confirm it doesn't read as a claim of partnership.
- **"We don't sell your information"** appears in the intake consent, the Privacy Policy and the landing page.

## Placeholders to fill before launch

| Placeholder | Where | What it needs |
|---|---|---|
| Privacy contact | `PRIVACY_CONTACT` in `src/data/legal.ts` (null). The pages say the address "will be published here before launch" | A monitored role address for privacy questions and deletion requests, never a person's own inbox |
| AI model provider | `SERVICE_PROVIDERS` in `src/data/legal.ts` ("An AI model provider") | Decided under D11 (2026-11-05): Anthropic, the only provider for Lenore and document reading; voice uses ElevenLabs, whose agent's replies come from Claude Haiku 4.5 through ElevenLabs (D42, 2026-11-06), so what a prospect says in a call also reaches Anthropic under ElevenLabs' terms. The pages stay generic until counsel names them, with their data terms reviewed |
| Malware scanner | `SERVICE_PROVIDERS` in `src/data/legal.ts` ("A malware-scanning service") | Decided under D13 (2026-11-05): Scanii, processing in its US region (Virginia) and deleting file contents after the scan; it offers a DPA, and a BAA as an add-on. To name, with its data terms reviewed: it receives every uploaded file in full |
| Disclaimers | `src/pages/TermsPage.tsx` (`COUNSEL_PLACEHOLDER`) | Counsel's text |
| Limitation of liability | `src/pages/TermsPage.tsx` (`COUNSEL_PLACEHOLDER`) | Counsel's text |
| Governing law | `src/pages/TermsPage.tsx` (`COUNSEL_PLACEHOLDER`) | Counsel's text |
| Disputes and arbitration | `src/pages/TermsPage.tsx` (`COUNSEL_PLACEHOLDER`) | Counsel's text: whether disputes go to arbitration and on what terms (forum, rules, class-action waiver, opt-out), or, if not, how they are resolved. If counsel decides against arbitration, rename the section and its test (`TermsPage.test.tsx`) to match |
| Approval record | `LEGAL_APPROVAL` in `src/data/legal.ts` (all null) | Filled in when approved (below) |

## Questions for counsel

**Answered 2026-11-11 (QP-D1), as the founder reported it:** the product may send a prospect's submission to the PEOs the prospect authorizes, with no conditions beyond counsel supplying the wording. Counsel's written answer is not on file here; add it, with what it says on questions 1 and 2, before the release that carries the first send. Still owed by counsel: the market authorization statement (covering the packet and supporting documents, and how each PEO pays us), the new intake consent and Terms, the line every message to a PEO carries, and a Privacy Policy line saying we keep correspondence with PEOs about a submission. Not yet put to counsel: the product storing PEO mail (`docs/adr/0004-peo-mail-is-received-before-the-product-sends.md`).

**Proposed wording for counsel, for receiving PEO mail (story M-3.2; not published).** The public Privacy Policy and the service provider list (`src/data/legal.ts`) are unchanged until counsel approves a line, because they are counsel's to word. The receiving function is built and ships switched off (`PEO_MAIL_RECEIVING`), so nothing is stored until then. The same switch covers what a PEO types or attaches on its bundle link's page (R-1.1).
- *Privacy Policy:* "When an advisor corresponds with a PEO about your submission, we keep that correspondence with your submission: the messages, their senders and times, and any files the PEO attaches, such as a proposal. Only our advisory team can read it, and it is deleted with your submission."
- *Service providers, Resend:* add "receives the PEO's replies to your submission and the files attached to them" to what it handles.

**Proposed wording for counsel, for the employer's side of their quotes (joshrkay/Nevermore#85; built, switched off).** Nothing here is shown until a migration turns on `client_quotes_on()`. Before it does, put counsel's written answer to questions 1 and 2 and to QP-D2 on file here, replace the drafts below, bump `QUOTE_CHOICE_VERSION` with `quote_choice_version()`, and check the intake consent, the Terms and `src/copy.guard.test.ts` still say what is true.
- *How the advisor is paid*, beside the quotes: `QUOTE_PAY_DISCLOSURE`.
- *Choosing a quote*, recorded with the choice: `quoteChoiceText` and `quoteChoiceWithdrawnText`.
- *Under the figures*: `CLIENT_COMPARISON_NOTICE`, as on the client's PDF.
- *The two emails*: `renderClientPacketSent` and `renderClientQuotesReady` in `supabase/functions/dispatch-outbox/messages.ts`.
- *Where each PEO stands*: `STATE_WORDS` in `src/components/MyQuotes.tsx`.

**Proposed wording for counsel, for the PEO portal (joshrkay/Nevermore#87; built, switched off).** Nobody can be invited until a migration turns on `peo_portal_on()`. Before it does, put counsel's written answer to questions 1 and 2 on file here, replace the drafts below, and bump `PEO_PORTAL_TERMS_VERSION` with `peo_portal_terms_version()`.

- *The invitation email*: `invitationEmail` in `supabase/functions/peo-portal/handler.ts`.
- *The portal's terms*, agreed to before anything is shown and recorded word for word: `PEO_PORTAL_TERMS` in `src/data/legalWording.ts`.
- *To settle with counsel*: whether these terms are enough between the firm and the PEO, or a signed agreement comes first; and how long a PEO may keep what it downloaded.

1. **Compensation and affiliation.** Does Edgar Allan Advisory receive, or expect to receive, referral fees,
   commissions or any other payment from a PEO or carrier, including one listed in the PEO comparison? If so, what
   must be disclosed, where (intake consent, PEO Match, Privacy Policy, Terms), and does it change the statement
   that naming a PEO doesn't mean it works with us?
2. **Licensing.** Does preparing an underwriting packet, or anything the advisory team does with it, need a
   producer or broker license in any state the product serves? The copy says we are not an insurance agency.
3. **"We don't sell."** Is that commitment accurate and complete under the privacy laws that apply (for example,
   "sharing" for advertising under California law)? The product has no advertising or analytics trackers today.
4. **Retention (D4).** Are the windows above right, and long enough for any record-keeping obligation that applies
   to the advisory business? Should submitted records ever be deleted automatically, or always after review as now?
5. **Applicable privacy and breach-notification law.** Which state privacy laws apply to a business-to-business
   intake that holds employee personal data, and what must the Privacy Policy say to meet them? Which
   breach-notification laws apply, and to whom (the prospect company, its employees, regulators)? The incident
   runbook needs the answer.
6. **Employee data.** The prospect shares its employees' personal information. Is the agreement line ("I'm
   authorized by my company to share this information, including my employees' personal information") enough, or
   does the employer need to have given its employees notice, and should we say so?
7. **Health information.** Benefits invoices, dependents and workers' compensation loss runs can describe health
   and injuries. Is the Manuscript's HIPAA data note correct, and does any of this data need more than our
   "restricted" handling?
8. **Processors.** Are the service providers' data terms (Supabase, Vercel, Resend, the AI provider under D11,
   ElevenLabs, Cloudflare, and the malware scanner under D13, which is sent every uploaded file) adequate, and
   must the Privacy Policy say more about them (location, sub-processors, whether the AI provider keeps or trains
   on what it reads, whether the scanner keeps the files it checks)? Since 2026-11-06 (D42) ElevenLabs passes a
   voice call's transcript to Anthropic as its own sub-processor: does the Privacy Policy's ElevenLabs entry ("What
   you say and hear") need to say so, and do ElevenLabs' terms with Anthropic match ours (D11)?
9. **Terms.** Write the disclaimers, limitation of liability, governing law, and disputes and arbitration;
   confirm the rest (acceptable use, suspension, ownership of the packet, the change clause).
10. **Contact address** for privacy and deletion requests (see placeholders).
11. **Emails beyond the receipt (2026-11-05).** Two new emails go to the prospect's own address
    (`docs/NOTIFICATIONS.md`, "Consent and preferences"). An *information request* carries an advisor's own message
    about the submission the prospect certified: is it a transactional or relationship message that needs no
    opt-in, as built? A *draft reminder* goes a week before an unfinished intake closes, only to an account that
    ticked "Email me before an unfinished intake closes" (the time is recorded); it says why it was sent and how to
    stop (untick on the profile page, which needs sign-in, or reply). Is that consent and that way to stop enough,
    or does it need a one-click unsubscribe? Review the wording of both in
    `supabase/functions/dispatch-outbox/messages.ts`.
12. **The pilot funnel (2026-11-05).** The database records which steps each intake reached and when
    (`intake_milestones`): no answers, names or addresses, kept a year, and kept unattached after the intake is
    deleted. It is first-party and uses no cookie or tracker. Does the Privacy Policy's new line about it (rendered
    from `src/data/dataPolicy.ts`) say enough, and does keeping unattached rows after a deletion request fit the
    deletion commitment?
    Since 2026-11-06 (D43) each intake also keeps its *intake source*: the referral code and campaign tags of the
    link the visitor arrived by (`?ref=`, `utm_source`, `utm_medium`, `utm_campaign`), short codes kept for 30 days
    in the visitor's own browser (local storage, not a cookie) and then with the intake and its milestones. The
    codes are the same for everyone who follows a link and name no person. Does keeping them in the browser need
    consent or a notice beyond the Privacy Policy's new line? *Referral partners* (`referral_partners`: a partner's
    name, kind and code) are the advisory team's business contacts: may we tell a partner how many intakes their
    link started and certified, as the go-to-market plan proposes, and does any referral arrangement with them
    raise question 1?

## Approval record

One row per item and version. A changed wording is a new version and needs a new row.

| Item | Version | Reviewer (name, firm) | Date | Decision (approved / changes requested) | Notes |
|---|---|---|---|---|---|
| Privacy Policy | `2026-11-draft-2` | | | | |
| Terms of Use | `2026-11-draft-2` | | | | |
| Intake consent | `2026-11-draft-2` | | | | |
| Certification consent | `2026-10-draft-1` | | | | |
| Retention windows (D4) | `src/data/dataPolicy.ts` as of approval | | | | |
| Role disclosure audit (H-2.3) | site copy as of approval | | | | |

## Making approval live

Copy counsel changed goes in first, then:

1. **Privacy Policy and Terms.** Set the approved versions in `PRIVACY_POLICY_VERSION` and `TERMS_VERSION`, update
   `LEGAL_LAST_UPDATED`, fill `PRIVACY_CONTACT` and name the AI provider and the malware scanner in
   `SERVICE_PROVIDERS`, replace each `COUNSEL_PLACEHOLDER`, then set `LEGAL_APPROVAL` (who, when, version) and
   `LEGAL_COPY_APPROVED = true` in `src/data/legal.ts`. The draft notice on both pages disappears.
2. **Intake consent.** If the wording changed, give it a new version in `INTAKE_CONSENT_VERSION` and, in a new
   migration, in `public.intake_consent_version()` (`src/data/schemaSync.test.ts` fails until the two agree).
   Every account is then asked to agree again. Set `INTAKE_CONSENT_IS_DRAFT = false`.
3. **Certification consent.** If the wording changed, give it a new `CONSENT_TEXT_VERSION`; every certification
   stores the version and text it was signed with. Add the approved version to `APPROVED_CONSENT_VERSIONS` in
   `src/data/certification.ts`. That removes the "DRAFT: NOT LEGALLY REVIEWED" mark in The Reckoning, and the mark
   and watermark on the Manuscript page and PDF of every packet signed with that version. Packets signed with a
   draft wording stay marked: the mark follows the version signed, not today's.
4. **Retention.** If a window changed, change it in `src/data/dataPolicy.ts` and in a new migration that replaces
   the matching database function; `src/data/schemaSync.test.ts` keeps the two equal. The Privacy Policy follows
   on its own.
5. Fill in the approval record above in the same pull request, and mark D3, D4 and D10 decided in
   `docs/PRODUCTION_READINESS_PLAN.md`.

## What the code already checks

- `src/copy.guard.test.ts`: no named PEO, no claim of affiliation, agency or partnership, no promise to act or
  submit for the prospect, no quote; the role disclosure appears in the intake consent, the Privacy Policy and the
  Terms; the landing page's removed data claims stay removed; every page links to the Privacy Policy and Terms of
  Use, and both are routed.
- `src/pages/PrivacyPage.test.tsx` and `src/pages/TermsPage.test.tsx`: every section, the draft notice, the role
  disclosure, every retention rule and service provider, the counsel placeholders.
- The draft notices: the Privacy Policy and Terms (`LEGAL_COPY_APPROVED`), the intake consent
  (`INTAKE_CONSENT_IS_DRAFT`) and The Reckoning (`CONSENT_IS_DRAFT`) each say the wording is a draft while it is.
  The Manuscript page and its PDF mark the certification consent by the version that was signed
  (`isDraftConsent`), with a watermark behind the certification block (`ManuscriptPage.test.tsx`,
  `manuscriptPdf.test.ts`, and the end-to-end test, which reads the downloaded PDF).
