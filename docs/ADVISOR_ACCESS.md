# Advisor access

Advisor pages live under `/advisor`: the Advisor Console, which is the team's operating workflow
(no CRM; its field mapping and ownership rules are in `docs/ADVISOR_CONSOLE.md`). The UI guard
(`RequireFirm`, and `RequirePlatformAdmin` for the platform's own pages) only decides what to render; the database enforces
access (`supabase/migrations/20261022090000_advisor_operations.sql`, and since story P-1.4
`20261116210000_console_per_firm.sql`, docs/adr/0014). The console asks for a current membership of a firm (`my_firms()`), not
for a platform role; a platform admin who belongs to no firm gets the platform's pages only (D-16).

One firm at a time (story CRM-S1.1b, D-40, docs/adr/0016). At a firm's address the browser sends that address with every
request to the database (the `x-firm-address` header, `src/integrations/supabase/client.ts`), and the membership helpers then
answer for that firm only (`20261117090000_one_firm_at_a_time.sql`). The address only narrows; membership is still the lock. So a
member of several firms is let into the console at the address of any firm they belong to, and sees that firm's records alone.
On the bare domain such a person is sent to `/choose-firm`, a list linking to each of their firms' addresses, where they sign in.

Every route of the app, with the guards in front of it, is in `docs/ROUTE_ACCESS.md`; this table is the advisor routes' summary.

| Route | Audience | Enforced by |
|---|---|---|
| `/advisor`, `/advisor/submissions/:id`, `/advisor/outbox`, `/advisor/funnel`, `/advisor/partners`, `/advisor/peos`, `/advisor/mailbox` | A current member of a firm (at a firm's address, of that firm) | `require_advisor()` (a platform role or a current membership), then each function's firm filter; row security on every table it reads |
| `/advisor/activity` | A firm's owner, or a platform admin's support session (reads only) | `firm_activity_list()` (`can_read_firm_activity()`) refuses everyone else |
| `/firm/invitations` (invitations, the firm's listed organisations, and who asked to join) | A firm's owner, for the lists; a member sees only that it is for owners | `firm_organisations()`, `firm_join_requests()` and the functions that change them refuse everyone but a current owner of the firm |
| `/choose-firm` | A current member of a firm (the bare domain sends a member of several firms here) | `my_firms()`, the person's own firms, not narrowed by the address |
| `/advisor/firms`, `/advisor/held`, `/advisor/peo-requests` | A platform admin | `has_role('admin')` in each function and policy |

## Roles

Roles are `advisor` and `admin` (admin includes advisor access), stored in `public.user_roles`.
Nobody can grant themselves a role: the table has no write policy or grant for app users.

Grant a role from the Supabase SQL editor (service role):

```sql
INSERT INTO public.user_roles (user_id, role)
SELECT id, 'advisor' FROM auth.users WHERE email = 'advisor@example.com';
```

Or, once the account has signed up and confirmed its email:
`npm run setup:supabase -- --project-ref <ref> --grant-advisor advisor@example.com`
(`docs/SUPABASE_SETUP.md`). Revoke it with the matching `DELETE`. Guest (anonymous) sessions never count as advisors.

## Sign-in, sign-out and session states

Every way into an advisor page ends somewhere that says what happened:

| Situation | What the advisor sees |
|---|---|
| Signed out, or only a guest session | Redirect to the advisor sign-in, which returns them to the page they asked for |
| Signed out on purpose | Sign-in page with "You've been signed out." The page is *not* remembered: the next person to sign in may be someone else, and lands on the queue |
| Session ended on its own (refresh token expired, or sign-out in another tab) | Sign-in page with "Your session expired. Sign in again to continue." and a return to the same page |
| The server rejects the token mid-use (`PGRST301`-`303`, "JWT expired") | "Your session has expired." The app ends the session and takes them to sign-in as above |
| Signed in with a password as an advisor or admin, with no second factor this sign-in | "Add a second step to your sign-in" (an authenticator app, the first time) or "Enter your code" (at later sign-ins) at `/advisor/second-factor`, then back to the page asked for. Nothing of the console opens until then |
| Signed in but not an advisor (a new broker, say) | "Waiting for access": the account is created and an administrator has to grant the role; nothing is shared until then. A way home or to another account |
| Role revoked while signed in (database refuses with `42501`) | "You no longer have advisor access.", no retry offered |
| Anything else (network, timeout) | "We couldn't load …" with the reason and Try again |

`useAuth().sessionEnded` is `"signed_out"` or `"expired"`; Supabase reports both as `SIGNED_OUT`, so
a sign-out the app asked for is remembered until the event arrives.

### Forgotten passwords

An advisor or broker with a password resets it themselves: **Forgot your password?** on `/login` goes to `/forgot-password`, which emails a link
to `/reset-password` on the site (or the firm's address) they asked from. Employers with a password use the same pages. It is Supabase Auth's own
recovery flow; nothing here stores a password or a token.

- **The page says the same for every address.** It never reveals whether one has an account. A Google or Microsoft account has no password; the page
  points it at that button.
- **The link works on a click, not on a GET.** The email (`RECOVERY_TEMPLATE` in `scripts/supabase-setup-lib.mjs`; the setup script installs it and
  `--check` fails without it) links to `/reset-password#token_hash=…&type=recovery`, and the page verifies the token only when **Continue** is clicked,
  so a mail scanner that opens the link first can't use it up. A reset link that lands elsewhere (the Site URL fallback) is brought to the reset page
  by `AuthRedirectGate`. The sign-up callback never acts on a recovery token (`parseAuthRedirect` ignores it).
- **A reset link alone can't take over an account with an authenticator app.** Supabase refuses a password change from a session that has not entered
  the authenticator's code (`insufficient_aal`); the page then asks for the code, checks it, and changes the password. An account with no
  authenticator changes it straight away.
- **Every session ends.** Once the password is set, the page signs the person out on every device (global scope, also at a firm's address), so whoever
  held the old password is out too, and sends them to `/login` to sign in with the new one. That sign-in is a password sign-in, so it owes the second
  factor as in D-19 below; the reset's own session is never used to open the console.
- **Rate limits** are Supabase's (one email per address a minute, the hourly project quota); the page words them with `authErrorMessage`.
- **If the email can't be sent** (the Resend key is wrong, the quota is spent), no one can reset: fix the sender first
  (`docs/SUPABASE_SETUP.md`, "The Resend key"). There is no admin screen in the app that sets someone's password.

### A second factor for password sign-ins (story CRM-P1.3b)

Decision D-19: a second factor is asked for when *this sign-in* used a password, not whenever the account has one. A Google or
Microsoft sign-in relies on that provider's and is never asked; prospects and guests are never asked.

- **In the database** (`20261116150000_second_factor_for_password_sign_ins.sql`): `second_factor_rule_met()` reads the token's own
  claims: it is false only when `amr` lists `password` and `aal` is not `aal2`. `has_role()` asks it, so `is_advisor()`,
  `require_advisor()`, every advisor policy and every admin-only function refuse such a sign-in. The rule holds without the screen.
  The `held-mail` and `mailbox` functions run as the service role and take the caller's id from their login, so before any work
  they ask `is_advisor()` (or `has_role('admin')` to assign or discard held mail) with the caller's own login, and answer 403 to a
  password sign-in with no second factor. Their own role checks in the database stay as a second line.
  `advisor_needs_second_factor()` tells the screens that a person with a role is held back by this alone.
- **On screen**: `RequireFirm` (and `RequirePlatformAdmin`) sends such a person to `/advisor/second-factor` instead of showing that they belong to no firm. The
  page sets up an authenticator app (Supabase Auth's TOTP calls) the first time and asks for its code at later sign-ins. After a
  Google or Microsoft sign-in, or for someone with no role, it shows nothing and goes straight on.
- **Setting it up on a project**: turn on TOTP multi-factor in the Supabase project's Authentication settings (enrol and verify).
  Nothing else changes in the project.
- **Firms**: until firm tables exist, "a firm's data" is what an advisor can open. The firm-scoping story (CRM-P2.1a) must carry the
  same check into its membership helper, so a password sign-in without a second factor is not a member of any firm.

### Signing in with Google or Microsoft (story M-4.1)

`/broker/sign-in` is a sign-in page for advisors and brokers, separate from the prospect's: "Sign in with Google" and "Sign in
with Microsoft" ask for the send-only permission with the sign-in (`src/data/mailboxScopes.ts`), and the page says what that
lets the product do and that it never reads a mailbox. The prospect's sign-in page never offers it. The advisor sign-in at
`/login` links to it, and it links back to the password sign-in, which keeps working.

- It uses its own PKCE client (`src/lib/brokerAuth.ts`): the app's main client never reads a session out of the address, so a
  link someone sends can't sign a browser in as them. The provider returns to `/broker/callback` with a code, which is
  redeemed once; the page then reloads so the whole app sees the session. A refusal at the provider, or a code that no longer
  works, shows "We couldn't sign you in" in our own words.
- A broker who unticks the send permission still gets an account and the console, and sends by hand with the thread's address
  in CC.
- The same verified email as an existing advisor links to that account (Supabase's default for a provider-verified email):
  same role and history. A new account that belongs to no firm sees "You aren't a member of any firm" until an owner invites it or, from a
  listed organisation, approves its request to join (story CRM-P1.4).
- **Join by organisation (story CRM-P1.4; replaces M-4.2's platform list).** A firm's owner lists the firm's Google domain or Microsoft
  tenant on the Invitations page (`add_firm_organisation`, `remove_firm_organisation`). A person who signs in at the firm's address
  from a listed organisation and is not a member is told they have asked to join, and is listed for the owners under **Asked to join**
  (`ask_to_join_firm`, called by the firm address screen). Nobody becomes a member until an owner approves them with a role
  (`approve_join_request`; the membership's team stays empty until teams have a screen, CRM-X1.1) or declines them
  (`decline_join_request`). The match is on what the provider vouches for, never on the email text: for Google the verified hosted
  domain (`hd`, with the email verified), for Microsoft the tenant ID the token was issued by (`tid`, or the one in its issuer),
  read by `identity_organisation()` from the caller's own sign-in claims in `auth.identities`, never from anything the browser
  sends. A sign-in that carries no such claim matches nothing. A free-mail domain (gmail.com, outlook.com and the like) and
  Microsoft's personal-account tenants can't be listed. The firm is the one that holds the address, resolved by the database. A
  person who is not from a listed organisation is answered exactly as before, so nothing is learned about what a firm lists. One
  organisation may be listed by two firms: a listing grants nothing by itself. A person has at most one open request per firm and
  an organisation is listed once per firm (constraints). A declined person is not listed again by signing in again; an owner who
  changes their mind invites them by email. A refused firm lists and approves nothing; a firm waiting for approval does. Each step is
  in the firm's record (`organisation_listed`, `organisation_removed`, `join_asked`, `join_declined`; an approval is the
  membership's own `member_added` or `owner_added`). The platform admin's list, its page `/advisor/organisations` and
  `claim_advisor_role_by_organisation()` are retired: nobody is given the platform-wide advisor role by organisation any more, and
  a person who already has it keeps it. The two old tables stay as history. **Not yet confirmed against a real sign-in:** the exact
  claim names Supabase keeps in `auth.identities` for Google and Azure; if they differ the rule fails closed (nobody is matched) and
  the first real sign-in will show it.
- The refresh token the provider returns is handed once to the `mailbox` function (story M-4.3), which tests it, refuses it
  unless it grants sending and nothing more, encrypts it and stores the ciphertext in `broker_mailboxes`. No API role reads
  that table, admins included: a broker learns only whether a mailbox is connected, through `my_mailbox()`. It is connected,
  checked and disconnected at `/advisor/mailbox`, and deleted on disconnect, when the provider revokes it, when the account
  is deleted and when the broker loses the advisor role. `mailbox_store`, `mailbox_secret` and `mailbox_delete` are for the
  service role only.

## What advisors can and can't do

- Read every intake, certification, profile and uploaded document. They cannot change a
  prospect's answers; corrections are stored in `advisor_field_reviews` beside them, and every
  review change is appended to `advisor_review_events`.
- A review belongs to the answer it was made on. `review_submission_field()` takes the answer the
  advisor's page shows and refuses (`PT409`, HTTP 409) if the intake now says something else; the page then
  reloads. When the prospect changes a reviewed answer (editing after certifying, or certifying
  different answers), a trigger resets that field's review to unreviewed, keeps any correction as an
  unapproved proposal, marks the field "the prospect changed this answer (it was …)" until an advisor
  reviews it again, and appends an `answer_changed` event naming the prospect and both answers. Reviews
  of unchanged answers are kept. Reviews recorded before migration `20261104110000` weren't checked
  against the answer they were made on.
- Change the pipeline status only through `set_submission_status()`, which appends to
  `submission_status_history` (who, when, from, to, note). An intake the prospect has never certified
  can only be archived. What the prospect does is in the history whatever status an advisor set:
  every certification and every withdrawn certification is a row (a re-certification sent as one
  update too). A prospect who certifies while the status is `information_requested` has answered it,
  so it returns to `submitted`; a first certification enters as `submitted` even from `archived`. Any
  other advisor-set status stays as it is (migration `20261104111000`).
- The pipeline moves one step at a time (migration `20261104122000`). `set_submission_status()` refuses
  (22023, naming the stages it can move to) any move that `pipeline_next_statuses()` doesn't list for the
  current stage, and the Status panel offers only those:

  | From | An advisor can move it to |
  |---|---|
  | `draft` | `archived` (until the prospect certifies) |
  | `submitted` | `under_review`, `information_requested`, `lost`, `archived` |
  | `under_review` | `information_requested`, `ready_for_market`, `lost`, `archived` |
  | `information_requested` | `under_review`, `lost`, `archived` |
  | `ready_for_market` | `under_review`, `information_requested`, `sent_to_carrier`, `lost`, `archived` |
  | `sent_to_carrier` | `information_requested`, `quoted`, `lost`, `archived` |
  | `quoted` | `sent_to_carrier`, `won`, `lost`, `archived` |
  | `won`, `lost` | `archived` |
  | `archived` | `submitted` (reopen; not for an intake the prospect never certified) |

  So an archived file is reopened as `submitted` and reviewed again, never sent straight back to
  `under_review`, and information that arrives after a request is reviewed again before the file goes
  to market. The prospect's own moves above (certifying, withdrawing) are not limited by this list.
  `ready_for_market` is internal, like every stage after it: the prospect keeps the last status we share.
- Record **quote requests** (migration `20261110090000`): which PEOs a submission was sent to and what each
  answered, one per PEO (compared ignoring case). Advisors send the packet outside the product and record it
  afterwards; the product sends nothing to a PEO, and prospects read neither table, even for their own
  submission. All through advisor-only functions:
  - `advisor_record_quote_send(session, peo, sent_on)` records a send, only while the stage is
    `ready_for_market`, `sent_to_carrier` or `quoted` (22023 otherwise; PT404 for no such submission). It
    notes the submission's latest certified version. A second send to the same PEO continues its quote
    request with the new version and date, and reopens it (`closed` → `sent`) if it was closed. The PEO's name
    is trimmed and at most 80 characters.
  - `advisor_update_quote_request(id, status, received_on, expires_on, start_on, admin_fee_pepm, note)` records
    the PEO's answer: `quoted`, `declined` or `closed`. Only a quote has dates and a fee (22023 otherwise); a
    closed request is answered again only after a send reopens it. The note is at most 2000 characters, and the
    fee 0 to 100000.
  - `advisor_add_quote_request_note(id, kind, noted_on, body, fields)` adds a **quote request note** (GLOSSARY.md) for
    something that happened outside the product: a `call`, a `portal_entry`, an `email_elsewhere`, an
    `underwriter_question` or `other`, with the day it happened and at most 2000 characters (22023 otherwise, and
    for a date more than a day ahead; PT404 for no such quote request). A note changes nothing else: it never
    records a send or changes the status, and a closed quote request takes one and stays closed. Notes are kept
    in `quote_request_notes`, which advisors read and prospects don't (migration `20261111090000`). `fields`,
    optional, names the answers an underwriter's question is about, by the rule a request for information follows
    (22023 for one a prospect can't be asked about, or for any on another kind of note; migration `20261223100000`).
  - `advisor_correct_quote_request_note(note, kind, noted_on, body, fields)` corrects a note. Each value changed is
    appended to `quote_request_events` with the old one (`note_kind`, `note_noted_on`, `note_body`, `note_fields`,
    and the note's id in `note_id`). `fields` left out keeps the ones it has. Who wrote the note and when never change.
  - Each quote request has one live **reply address** (GLOSSARY.md, Thread), kept in `quote_request_addresses` as
    the part before the @: the File ID, the PEO's name reduced to letters and digits, and 16 random hex characters
    (migration `20261111100000`). `advisor_record_quote_send` issues it and keeps the one a quote request already
    has; closing a quote request doesn't revoke it. `advisor_reissue_quote_request_address(id)` revokes the live
    one and issues another (PT404 for no such quote request); the revoked row stays. Both are logged in
    `quote_request_events` (`reply_address`). Advisors read the addresses and prospects don't. The console shows
    an address only while `VITE_QUOTE_REPLY_DOMAIN` names the subdomain that receives mail.
  - PEO mail (story M-3.2) is kept in `quote_request_messages` and `quote_request_message_attachments`, written only
    by the `receive-mail` function as the service role (`record_inbound_mail`, `record_inbound_attachment`,
    `finish_inbound_attachment`). Advisors read the mail on a quote request and the attachments of it; admins also
    read held mail, which belongs to no quote request. A clean attachment's file is in the `peo-mail` bucket,
    readable by an advisor through a signed link only while its row says `stored`. Prospects read none of it.
  - The holding list (story M-3.3) is worked through the `held-mail` function, never the tables: it moves or removes a
    message's files in storage and calls the service-role-only `plan_mail_move`, `apply_mail_move`,
    `plan_held_mail_discard` and `finish_held_mail_discard`, passing the signed-in person, and each checks their role
    again. An advisor (or admin) moves a message off a thread; only an admin assigns a held message or discards it.
    The daily schedule discards what has been held 30 days, with no person named. An assignment and a move off are
    logged on the quote request (`mail_assigned`, `mail_moved_off`: the message's id and nothing of its content).
  - `advisor_open_quote_request_thread(id, seen_through)` (story M-3.4) marks a quote request's thread opened, for
    the whole team, in `quote_request_thread_reads`: through `seen_through`, the time of the latest message the page
    showed (without one, now; never in the future, never backwards). A quote request has **new PEO mail** while a
    message a person at the PEO wrote (received, not automatic) was recorded after that; the queue counts those in
    `new_peo_mail_requests`. An advisor's own copied-in message, an automatic reply and held mail never count.
  - `advisor_note_underwriter_question(id, question)` is kept for the front end deployed before notes: it adds a
    note of kind `underwriter_question` dated today. Questions recorded before the migration were copied to
    notes; their log rows stay, and the console no longer shows them.
  - Every change to a quote request is appended to `quote_request_events` (who, when, the field, the old and new
    value) by a trigger, so nothing changes one unlogged; nobody can change or delete that history.
  - `set_submission_status(session, status, note, won_quote_request_id)`: moving to `won` names one of the
    submission's `quoted` requests (22023 otherwise), kept in `submission_workflow.won_quote_request_id`. `won`,
    `lost` and `archived` close every request still `sent` or `quoted` (except the winner), logged like any
    change; a decline stays a decline. Two moves of the stage are made by recording something (ADR 0026,
    `20261120090000`): a send recorded at `ready_for_market` moves the submission to `sent_to_carrier`, and a quote
    recorded at `sent_to_carrier` moves it to `quoted`, in the same transaction, by the person who recorded it, written
    to `submission_status_history` with its `cause` (`quote_send` or `quote_recorded`) and `cause_quote_request_id`.
    A send or a quote recorded at any other stage moves nothing; every other move is still made by hand, and the
    Quote requests panel no longer offers a one-click step.
- Review the evidence as certified. Certifying stamps a copy of the transcript and of the document
  list (name, category, size, storage path, SHA-256) into the submission; the detail page shows that
  transcript (and says if the prospect's conversation changed since) and marks documents removed,
  added, renamed or re-categorised after certification. Every document change is appended to
  `document_events` (who, when; advisors only, nobody can change it). While an intake is certified,
  a certified document's stored file stays when the prospect removes the document, so it can still
  be opened; the prospect's screen still shows it removed (migration `20261104112000`). A document
  counts as the certified one only while it has the certified file: a row re-created under the same id
  with another file shows as the certified one removed and a new one added. Once the certification
  moves on (the prospect withdraws or certifies again), a kept file is no longer listed in the app;
  its `removed` event records its path, and purging such files is retention's job (H-1.2).
- "Certified at least once" (which unlocks every move but archiving, and decides whether a certification is the
  intake's first) means a certification row or a history row that reached `submitted`, so intakes
  certified before certification rows existed count (migration `20261104115000`).
- Mark a submission as **Needs advisor action**, with an optional note (500 characters), and clear it
  again, only through `set_submission_needs_action()` (migration `20261104132000`). Each change is a
  row in `submission_status_history` at the current stage, with who and the note. It stays through
  stage changes, and the prospect never sees it.
- Add internal notes (`advisor_notes`); notes can't be edited or deleted and prospects can't read them.
- Read the funnel (`advisor_intake_funnel()`) the funnel by source (`advisor_intake_sources()`) and
  which answers underwriters asked about (`advisor_question_fields()`), counts only.
  Read the referral partners (`referral_partners`, advisors and admins only) and add or rename one only through
  `advisor_add_referral_partner()` (a code already taken is refused, `23505`) and `advisor_update_referral_partner()`.
  A partner's code never changes, and advisors can't remove a partner (`docs/DATA_HANDLING.md`). Nobody, advisors
  included, can change an intake's source: it is set when the prospect's browser creates the intake (migration
  `20261106100000`).
- Read `intake_lifecycle_events`: every draft that expired, was archived by its prospect ("Start
  over") or was revoked, with who and why. The queue lists those intakes with their intake status
  (`expired`, `archived`, `revoked`).
- Admins only: revoke a draft that was never certified with
  `select public.revoke_chamber_session('<session id>', '<reason>');` run as the admin (an admin's
  JWT through the API; there is no screen yet). The prospect loses all access to it and its
  documents, and the revocation is recorded with the reason. See `docs/intake-schema.md` →
  "Session lifecycle".
- Read every intake consent record (`intake_consents`) and every deletion record (`intake_deletions`), and list
  submitted records past their retention window (`retention_review_due()`).
- Admins only: ask for an intake to be deleted, rows and stored files
  (`request_intake_deletion('<session id>', '<reason>')`), put a failed deletion back in the queue
  (`retry_intake_deletion('<deletion id>')`), and read operational monitoring (`ops_events`, `ops_alerts`,
  `admin_ops_summary(hours)`). No screen yet; `docs/DATA_HANDLING.md` and `docs/RUNBOOK.md` have the recipes.
  Advisors can't read monitoring data or the AI rate-limit tables.
- Generate Manuscript versions into the private `manuscripts` bucket. A version is recorded only
  for a certified intake, against the latest review state and the certification it was built from:
  `record_manuscript_version()` requires the certification's `data_sha256` and `certified_at` as the
  page loaded them, and refuses (`PT409`) if the prospect has certified again since, so a version never
  claims a certification its PDF doesn't show. Recorded files can't be overwritten or deleted.
  The latest version, while it was built from the prospect's current certification, is their **final
  Manuscript**: `prospect_final_manuscript()` offers it to them (their own intake only) and a storage
  policy lets them read that one file. Correction reasons are printed in it, so they're
  prospect-visible. The panel marks the shared version and any built from an earlier certification
  (migration `20261104113000`).

## The submission queue (`/advisor`)

One row per intake, from `advisor_list_submissions()`: company, contact, state footprint (operating
states plus census work states), employee count, File ID, certification date, pipeline
status and completeness. The list carries no census, payroll, DOB, EIN, phone, email or transcript
content; those are on the detail page, behind the same checks.

Empty guest drafts are left out (migration `20261104133000`): a guest's intake, never certified, with
nothing the prospect did in it (no answer, provenance, PEO choice, document, or transcript message but
Lenore's). Since A-1 no new intake is created that way, so these are rows from before then. They are
still stored and open by their link; a verified prospect's empty draft is still listed.

- **Order**: certified submissions first, newest certification first; intakes not (or no longer)
  certified follow, most recently active first; session id breaks ties so the order never shuffles.
- **Status filter**, **Needs advisor action only**, **search** (company, contact, File ID; every word
  must match, any case) and **paging** (25 a page, with the total) all run in the database; the
  function reads as its owner after its advisor check, so a large table doesn't run the row-security
  check per row. Search starts once typing pauses and at least 3 characters other than spaces are
  typed; below that the box says so and the queue lists every submission, as it does for a link with a
  shorter search. All four live in the URL (`?status=`, `?action=1`, `?q=`, `?page=`); changing a
  filter or the search returns to the first page.
- A submission marked **Needs advisor action** carries that badge and the advisor's note under its
  status.
- **Quotes** (migration `20261110090000`): quotes received out of the quote requests not closed ("1 / 3
  quoted"), how many days the longest-waiting request has waited, the earliest expiry among the quotes held,
  "A PEO has an older version" when an open request was sent an older version than the latest certified, and the
  prospect's target start as they wrote it. **Waiting on a PEO only** (`?waiting=1`) lists the submissions with a
  request sent and unanswered, and **Sort** (`?sort=oldest_waiting` or `?sort=earliest_expiry`) puts the
  longest wait or the soonest expiry first; both run in the database. The target start is free text, so the
  queue shows it but doesn't sort by it. There is no "overdue" threshold yet.
- The queue reloads itself every minute and when its tab is back in focus, keeping the rows on screen while it
  does.
- **Completeness** describes what the advisor reviews: a certified intake is described from its
  certified copy, a required item supplied by a verified advisor correction isn't missing, and only
  fields an advisor can review count as unconfirmed (migration `20261104114000`).
- A click anywhere on a row opens that submission; the company link works for keyboard and new tabs.
- Loading, empty (none yet / none with this status / no search match / past the last page) and error
  states are all shown.

## PEO underwriters (`/portal`, switched off)

A PEO underwriter is a person at one PEO whom a firm lets read what it sends that PEO (joshrkay/Nevermore#87). They hold no role and
belong to no firm: the invitation is the whole of their access. The portal stays off until counsel's wording is on file.

- **Letting someone in.** Any member opens the PEO's page and invites a work email under "Who can sign in". The invitation lasts 14 days.
  The list keeps every invitation and removal, with who did it and when.
- **Signing in.** With a code sent to that address, each time. There is no password and no sign-up. They agree to the portal's terms first.
- **What they read.** The files made for the version last sent to their PEO, by the firms that invited them: the reviewed packet, the census in
  the PEO's layout and the documents. Never a note, a review, a message, another PEO's submission or the employer's account.
- **When it ends.** At once, when the quote request is closed or declined, the employer withdraws the PEO, the search is lost, archived or won
  with another PEO, the files are revoked, the firm removes them, or the firm is suspended or closes.
- **What you see.** Each submission they open and each file they download is on that PEO's timeline.

## What prospects see

`prospect_submission_status()` returns the latest status we chose to share, for the caller's own
certified intake only: `submitted`, `under_review`, `information_requested`. Carrier routing,
quotes, outcomes and archiving stay internal (the product tells prospects they send the packet
themselves). `information_requested` is shown only while it is the status: once the advisor moves
on, the prospect is told an advisor is reviewing their submission, never left being asked to act.

Once an advisor has generated a version from the prospect's current certification, the Manuscript
page offers it as the final Manuscript to send. Their own copy, built in the browser, is labelled
"As certified, before advisor review" on screen and in its PDF.

## Tests

`supabase/tests/advisor_operations.sql` runs against a scratch Postgres (it drops `public`,
`auth` and `storage`). `supabase/tests/run.sh` gives every SQL test its own throwaway database and
is what CI runs (the `sql-tests` check):

```sh
PGHOST=localhost PGUSER=postgres PGPASSWORD=postgres supabase/tests/run.sh advisor_operations
```

The first part walks the advisor workflow (roles, status, notes, reviews, versions); later blocks
cover the pipeline following the prospect, the certified evidence, the final Manuscript, and queue
completeness, search and paging. One part is an **access matrix**: every protected data type read as each kind of caller
(signed out, guest, prospect A, prospect B, advisor, admin, and an advisor presenting a guest
token), with the exact row count each should see.

| Data type | Prospect | Advisor / admin |
|---|---|---|
| `chamber_sessions`, `chamber_certifications`, `profiles`, `documents`, `documents` bucket | own rows only; and the files their broker added to their own intake (`documents.from_firm`), which they can read, file and remove | all rows, read-only; and on an intake the firm started, while `broker_may_enter_intake()` allows it, a member can add files, and file or remove the ones the firm added, never the prospect's (migration `20261223090000`) |
| `user_roles` | own roles | own roles (nobody can grant, change or revoke through the API) |
| `submission_workflow`, `submission_status_history`, `advisor_notes`, `advisor_field_reviews`, `advisor_review_events`, `document_events`, `manuscript_versions` | nothing | all rows; changed only through the advisor functions and triggers |
| `manuscripts` bucket | their final Manuscript's file only | all files; added only by advisors, never changed |

It also checks that every advisor function refuses non-advisors and is not executable by
signed-out callers, that direct writes to advisor tables are refused for everyone, that nobody
(advisors included) can edit or delete a prospect's own records, and, as a catalogue check, that
**every table in `public` has row security on**, so a new table can't ship unprotected.

When you add a table or storage bucket that holds submission data, add a row to `specs` in the
matrix; when you add an advisor function, add it to the catalogue check.

The browser side (guard, sign-in notices, session states, queue) is covered by `npm test`.
