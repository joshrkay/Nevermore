# Data handling: classification, retention and deletion

How Edgar Allan Advisory classifies the prospect data it holds, how long it keeps each kind, how it deletes
it, and who on the advisory team is responsible for what (US-6.1, plan H-1.1 to H-1.3).

> **Draft (decision D4).** The windows below are recommended defaults. LEGAL confirms them before launch
> (`docs/LEGAL_REVIEW.md`). Until then they are what the product enforces and what the Privacy Policy states.

One policy, kept in step in three places:

| Where | What it is | Kept in step by |
|---|---|---|
| `src/data/dataPolicy.ts` | The policy as the product states it: levels, data classes, retention rules | `src/data/dataPolicy.test.ts` (every table and bucket the migrations create is classified) |
| `/privacy` (`src/pages/PrivacyPage.tsx`) | The policy as prospects read it, rendered from `dataPolicy.ts` | It is rendered from the same module |
| The database | The windows it enforces: `intake_draft_retention()`, `closed_draft_retention()`, `submitted_record_retention()`, `ops_event_retention()`, `firm_activity_retention()`, `email_event_retention()` | `src/data/schemaSync.test.ts` (each function's `sync:` block equals `RETENTION`) |

This document is the same policy written for the advisory team. When they disagree, `dataPolicy.ts` and the
database are what runs. Fix this document to match, or change all three (see "Changing the policy").

## Sensitivity levels

| Level | What belongs here | How it is handled |
|---|---|---|
| **Restricted** | Personal information about the prospect's employees: who they are, dates of birth, pay, benefits, dependents and injuries, and anything that holds it (uploaded files, the conversation with Lenore, the Manuscript). | Only the prospect who provided it and our advisors can open it, and the database enforces that. Never put it in email, chat, tickets, alerts, logs, analytics or a link. Stored only in the private database and private buckets; files open through links that expire after 60 seconds. Dates of birth are masked on the Manuscript unless an advisor reveals them for the task at hand, and a version generated with them revealed is recorded as such. Don't keep downloaded copies; delete a download once the task is done. |
| **Confidential** | Business and contact information about the prospect's company and the people who represent it, and the advisory team's own working records about a submission. | Prospect and advisory team only. Internal notification emails may carry the named contact fields (company, signer, title, work email, phone, headcount, state, reference) and nothing more. Shared outside Edgar Allan Advisory only by the prospect, or with the prospect's permission. |
| **Internal** | Operational records with no intake content: ids, counts, failure codes, timestamps. | Engineering and admins. Safe in a shared engineering channel: it never names a person or quotes an intake. |
| **Public** | Marketing copy and the sample Manuscript (invented data). | Anyone. Keep it accurate and free of anything above this level. |

## What we hold

Every table in `public` and every storage bucket belongs to at least one class; the test fails when a new one
doesn't.

| Class | Level | Examples | Stored in | Kept | Deleted by |
|---|---|---|---|---|---|
| Contact details | Confidential | Names, titles, work emails and phones of the people who complete and sign | `chamber_sessions`, `profiles`, `chamber_certifications`, `outbox_events`; Supabase Auth (email); Resend (sent emails) | With the intake; account details until the account is deleted | The deletion process; the account separately, on request |
| Company profile | Confidential | Legal and trade names, industry, addresses, states, headcount, current PEO or benefits arrangement | `chamber_sessions`, `chamber_certifications` (the answers as each certification signed them) | With the intake | The deletion process |
| Employee census | Restricted | Each employee's name, date of birth, job title, pay, employment type, work state, coverage tier, dependents | `chamber_sessions`, `chamber_certifications` (`chamber_data.census`), `documents`, `documents` and `quarantine` buckets | With the intake | The deletion process |
| Payroll | Restricted | Pay frequency, payroll provider, annual payroll, payroll reports | `chamber_sessions`, `chamber_certifications`, `documents`, `documents` and `quarantine` buckets | With the intake | The deletion process |
| Benefits | Restricted | Plans, carriers, contributions, renewal dates, summaries and invoices (which can list employees and premiums) | `chamber_sessions`, `chamber_certifications`, `documents`, `documents` and `quarantine` buckets | With the intake | The deletion process |
| Workers' compensation records | Restricted | Class codes, experience modifier, loss runs, claims history (can describe injuries to named employees) | `chamber_sessions`, `chamber_certifications`, `documents`, `documents` and `quarantine` buckets | With the intake | The deletion process |
| Answers to a PEO's own questions | Restricted | The prospect's answers to the questions one PEO asks beyond the intake's own (its extra questions), each with the question as it was asked; they can be about anything, employees included. They go only to that PEO, in its own supplement, never in the packet, an email or another PEO's files | `chamber_sessions` (`extra_answers`), `chamber_certifications` (`extra_answers`, as each certification covered them, and their hash, `extra_answers_sha256`); the AI provider per message while Lenore asks them (D11) | With the intake | The deletion process |
| Uploaded documents | Restricted | Every uploaded file and the values read from it, whether the prospect uploaded it or, on an intake their broker started, the broker did (which can be before the prospect has accepted the invitation) | `documents`, `documents` and `quarantine` buckets; the AI provider while a file is read (D11); the malware scanner while a file is checked (D13) | With the intake; the prospect, or the broker for a file the firm added, can remove one while the intake is open (while it is certified, the file it was certified with stays for the advisor until the intake is deleted). A file waiting for, or failing, its malware scan is kept in `quarantine`, which only the service reaches; once its document is removed, `document-scan` deletes it within five minutes | The deletion process, file before row (both buckets) |
| Conversation transcripts | Restricted | Everything typed or said to Lenore, her replies, and the evidence quotes behind captured answers | `chamber_sessions` (`transcript`, `field_provenance`), `chamber_certifications` (`field_provenance`); the AI provider per message (D11); ElevenLabs for voice (opt-in beta), which passes a call's transcript to Anthropic for Lenore's spoken replies (D42) | With the intake | The deletion process |
| Generated Manuscript PDFs | Restricted | The packet, which carries the census. The prospect's own copy is made in their browser and never stored by us; the advisor-reviewed final version is stored, and the prospect can download it | `manuscript_versions`, `manuscripts` bucket (advisor versions); the prospect's device | Advisor versions with the submitted record | The deletion process |
| Certification and consent records | Confidential | Who certified, their role, when, the wording agreed to, a fingerprint and a copy of the answers as signed; each agreement to the intake consent; each PEO the employer authorized to receive their packet or withdrew, with the wording, its version, who and when (M-1.1) | `chamber_certifications`, `intake_consents`, `peo_authorizations` | Certifications and PEO authorizations with the submitted record (an authorization is only ever added to); consent records until the account is deleted | The deletion process; consent records with the account |
| Advisor review and notes | Confidential | Field reviews and corrections, internal notes, pipeline status and history, the requests for information sent to the prospect (the advisor's message and the answers it names), the quote requests (the PEOs each submission went to, what each quoted or declined, the advisors' dated notes on calls, portal entries and questions, with the names of the answers a question is about, each quote request's reply address, when an advisor last opened each PEO thread, and every change to those), and who changed each uploaded document and when | `advisor_field_reviews`, `advisor_review_events`, `information_requests`, `quote_requests`, `quote_request_events`, `quote_request_notes`, `quote_request_addresses`, `quote_request_thread_reads`, `advisor_notes`, `submission_workflow`, `submission_status_history`, `document_events` | With the intake | The deletion process (the only way the append-only history can be removed) |
| PEO correspondence | Restricted | Mail a PEO sent to a quote request's reply address and the advisor's own messages copied to it (sender, time, plain text, a few headers), and its attachments, which can carry an employer's details and a PEO's pricing. Mail that matched no quote request is held for an admin | `quote_request_messages`, `quote_request_message_attachments`, `peo-mail` bucket; Resend, which receives it and keeps it under its own terms | With the intake; held mail nobody assigns, 30 days after it was held (story M-3.3) | The deletion process, file before row. An attachment is stored only once scanned clean (ADR 0002's scanner); a flagged one is never stored |
| Advisor mailbox connection | Restricted | The permission an advisor or broker gave to send email from their own address: the refresh token that lets Nevermore send (encrypted with a key only the `mailbox` function holds, bound to the advisor's id), and the address and provider. It can only send; it never reads a mailbox. No prospect's data is in it. Not on the public Privacy page until counsel has worded how the access is used | `broker_mailboxes` (readable by no API role; the advisor sees only whether it is connected, through `my_mailbox()`); Google or Microsoft hold the permission itself | Until the advisor disconnects, the provider revokes it, the account is deleted or loses the advisor role, or it is found to carry more than sending | Deleted at once on any of those, and Google is asked to revoke it (Microsoft has no per-app revoke: the advisor removes the app from their account page) |
| Email notifications | Confidential | Queued advisor alert, prospect confirmation, information requests and draft reminders, delivery and bounce events, the do-not-send list | `outbox_events`, `email_delivery_events`, `email_suppressions`; Resend | Queued emails with the intake; delivery events 365 days; suppressions until removed | The deletion process; the retention job; suppressions by hand |
| Accounts and access | Confidential | Accounts (guests included), profiles (including whether, and since when, the account asked for draft reminders), advisor and admin roles, and, as history only, the retired platform list of organisations whose members got the advisor role without an admin and the log of who was granted it (nothing writes either any more) | `profiles`, `user_roles`, `allowed_organisations`, `advisor_role_events` (admins read the last two; the log is append-only); Supabase Auth | Until the account is deleted; roles reviewed quarterly (`docs/RUNBOOK.md`) | An admin, on request ("Deleting an account") |
| Lifecycle and deletion records | Internal | When a draft expired, was started over or revoked; every deletion with who asked and how much was removed | `intake_lifecycle_events`, `intake_deletions` | Lifecycle records with the intake; deletion records for good (ids and counts only) | Lifecycle records by the deletion process; deletion records are never deleted |
| Operational monitoring and abuse limits | Internal | Failure counts and codes, alerts raised, a record of each AI call (ids, codes and field names, never values), AI rate-limit counters (a one-way hash of the network address, never the address), the per-year counter that numbers File IDs | `ops_events`, `ops_alerts`, `ai_extraction_events`, `ai_request_log`, `ai_ip_log`, `ai_global_usage`, `submission_reference_counters`; Supabase and Vercel logs | Events, AI call records and daily AI totals 90 days; rate-limit records 1 day; alerts for incident review | The retention jobs; AI call records for an intake also with the intake |
| A firm's record of who did what | Internal | For each firm, who did what and when: a sign-in to its console, a submission opened, a file downloaded, a send recorded, an export, an invitation, a removal, support access, and every membership, role and ownership change. The kind and the id of the record only, never an answer, a name, an email's text or a file's contents | `firm_activity` (append-only; a firm's owners read their own firm's, no one else, platform admins included; an entry made by a platform admin from outside the firm is shown to the firm as "Nevermore", never the person, D-33) | 90 days, as operational events (D4; counsel may ask for longer) | The daily retention job `prune_firm_activity()`, nothing else |
| Nevermore's record of firms it suspended | Internal | For each time a platform admin suspended a firm: which firm, who suspended it and why (a short reason typed by the admin), when, and when and by whom the suspension was lifted. The firm never reads it: its own record of who did what shows only that Nevermore suspended or lifted (D-33). Nothing about an intake | `firm_suspensions` | Kept with the firm, as the record of why its members were shut out and when they were let back in; a lifted suspension is closed, never deleted. A rule to clear old ones is not built yet | An admin's account deleted at their request clears who suspended or lifted from the rows that name them; the reason and dates stay |
| Intake progress (the pilot funnel) | Internal | Which steps each intake reached (started, first answer, a document, a census, ready to certify, a verified email, certified, The Manuscript downloaded, a first send to a PEO, a first quote, won), when, and when it started; and the referral code and campaign tags of the link it was started from, as short codes (its intake source); never an answer, a name, an address or a document | `intake_milestones`; the source codes also in `chamber_sessions` | 365 days from the intake's start, a whole start date at once; the codes on the intake itself, with the intake | `run_retention()`; deleting an intake removes its link to these rows, which stay unattached (source codes included) so the funnel still counts it |
| Referral partners | Confidential | The people and firms who refer employers: name, kind of partner, the code in their link, and which advisor added or last changed them | `referral_partners` | While we work with the partner, so past intakes' codes still name them | An admin, on the partner's request or when we stop working with them (below) |
| PEOs and their requirement profiles | Confidential | The PEOs we prepare packets for and what each asks for, version by version (answers, documents, census columns, eligibility rules, its own questions, where and when it was checked), and the PEO contacts each version names: name, role, work email and phone. Advisors read it all; prospects read only the profiles in use, through `peo_catalog()`, with a person at the PEO named by their role alone, never a contact or an admin's id. Signed out, nothing. Never anything about an intake | `peos`, `peo_profile_versions`, `peo_contacts` | For good: a published version never changes (docs/adr/0010) | Deleting an intake leaves them. A PEO contact, on their request (below) |
| PEO template workbooks | Confidential | The blank census spreadsheet a PEO asks to have filled, uploaded by an admin, with its file name, size, hash and virus-check result. Scanned before anyone can use it (docs/adr/0002); only a clean one is read, by anyone signed in, and the census is written into a copy in the reader's browser. Never anything about an intake | `peo_census_templates`; the `peo-templates` bucket (clean), `quarantine` (blocked or not checked); the malware scanner while it checks one | For good, as the profile versions that name them | Deleting an intake leaves them. By hand, if a PEO asks |
| Firms, teams and who belongs to them | Confidential | A brokerage's name and address in the web address, who sees its records, its teams, and which accounts are members of it, in what role and from and until when, and which members are suspended and since when. Nothing about an intake's answers | `firms`, `firm_teams`, `firm_memberships`, `firm_member_suspensions` | For good: a membership is never changed, only ended | A member's account deleted at their request removes their memberships; a firm's last current owner can't be removed. A closed firm (CRM-P1.7): its working data is deleted 30 days after an owner asked, every membership is ended, not deleted, and the platform keeps a record of the closing (when asked, by whom, when closed, a count per table, no content); its intakes are never deleted by it |
| Invitations to join a firm | Confidential | The email address an owner invited, the role offered, when it was made, resent, accepted or withdrawn and by whom, and whether the email went out. The link's token is never kept, only a hash of it. Nothing about an intake | `firm_invitations`; Resend, which sends the invitation email (the address and the link, once) | Kept with the firm, as the record of how a person joined; one never used stays until an owner withdraws it. A rule to clear old ones is not built yet | A member's account deleted at their request clears who invited or accepted from the invitations that name it; the invited email stays until a later story clears expired invitations |
| Organisations a firm lists, and requests to join it | Confidential | The Google domains and Microsoft tenant IDs a firm's owners listed with the name they gave each, and each request to join: which account asked, when, which listed organisation vouched, and whether an owner approved it (with the role) or declined it, and who decided. Nothing about an intake | `firm_organisations`, `join_requests` (closed to the API; owners reach them through functions) | Kept with the firm, as the record of how a person joined or was turned away; a declined request stays so the person is not listed again. A rule to clear old ones is not built yet | A person's account deleted at their request removes their requests; a listing is removed by an owner |
| A firm's contacts at PEOs and carriers, its requests for one, and its licences on record | Confidential | The people a firm deals with at a listed PEO or carrier (name, role, email, phone, who added them), offered first when that firm sends. Which PEOs and carriers the firm says it has a contract with, the code each gave it, and the referral tool it asks for. A firm's requests for a PEO or carrier that isn't listed (its name, what it quotes, a contact there, a note) and the platform admin's answer. The firm's National Producer Number, each state and line it says it is licensed in, the licence number and expiry where given, and when a platform admin last recorded that they checked them. The people at a PEO the firm lets into the PEO portal (email, name, who invited and removed them, the terms they agreed to; #87, switched off). Nothing about an intake | `firm_market_contacts`, `firm_market_contracts`, `peo_underwriters`, `market_requests`, `firm_licences`, `firm_licence_records` (closed to the API; members reach them through functions, and platform admins read every firm's requests and licences) | Kept by the firm until a member removes the contact or an owner removes the licence; a request is kept with its answer, and an invitation to the portal with its removal | A member removes a contact, or ends someone's sign-in; an owner removes a licence, clears the number or takes back what was said about a contract. Closing a firm deletes all six with its other data |
| A firm's message templates | Confidential | What a firm's messages to a PEO or carrier open with, by kind (a first send, a follow-up, a withdrawal), and who last changed each. The words are the firm's own and may name its people | `firm_message_templates` (closed to the API; members read them and an owner sets them through functions) | Kept until an owner clears one | An owner clears a template in Settings, which puts the product's own text back. Closing a firm deletes them with its other data |
| Quotes a firm already had, put on an opportunity to compare | Confidential | Who each is from, its figures, dates and note, the names of the files it was read from, and who saved it. A chosen file is sent to the AI provider's model to be read, as any quote document is, and is not stored. Nothing about an employee is asked for | `brought_quotes` (closed to the API; members reach them through functions) | Kept until a member removes one | A member who may see the account removes it. Closing a firm deletes them with its other data |
| A firm's logo | Internal | The picture a firm prints on the quote comparison it makes for a client, and who last changed it. The comparison itself is made in the broker's browser and is not stored | `firm_logos` (closed to the API; members read it and an owner sets it through functions) | Kept until an owner replaces or removes it | An owner removes it in Settings. Closing a firm deletes it with its other data |
| Column choices and saved views | Internal | Which columns a member shows on a table and in what order, and the views a member saved (a name, filters, a sort and columns), with who saved and who shared each. A filter can hold a value a member typed to filter by. Nothing else about an intake | `saved_views`, `table_preferences` | Kept with the firm until the member changes or deletes them. A member who leaves keeps their rows, read by nobody, and finds them again if they rejoin; a view they shared stays with the firm until an owner unshares it | A member's account deleted at their request removes their views and column choices. Closing a firm (CRM-P1.7) deletes its saved views and column choices with its other working data |

Who reads a firm's data (story CRM-P2.1a, decisions D-15, D-16 and D-18). Every table and storage rule that holds a firm's
intakes, files or advisor work lets a person read a row only if they are a current member of that row's firm, whatever
roles they hold in `user_roles`; the firm is the intake's own and never comes from the browser. A password sign-in without a
second factor is not a member of any firm either (D-19). A platform admin is not
thereby a member of any firm. The tables that hold nothing of any firm's stay platform-wide: the PEO list with its profiles,
contacts and template workbooks (every firm reads the same, a platform admin keeps them), `ops_events` and `ops_alerts`,
`allowed_organisations` and `advisor_role_events` (the retired platform list and its log of grants, kept as history). Mail that arrived for no quote request is held for platform admins until
one is assigned. A record of a deletion (`intake_deletions`) carries its firm, so it stays readable by that firm after the
intake it names is gone. `supabase/tests/data_isolation.sql` proves it with two firms and fails a table that holds firm data
with no firm rule.

The prospect's browser also keeps a copy of answers whose save hasn't been confirmed, for at most 7 days, in
that browser only (`src/data/intakeBackup.ts`). It also keeps the referral code and campaign tags of the last
tagged link the visitor followed, for at most 30 days, and sends them with the intake when one is started
(`src/data/intakeSource.ts`). Those codes are the same for everyone who follows the same link, so they identify
nobody.

## Retention windows

| Record | Window | Then | Enforced by |
|---|---|---|---|
| Draft (never certified) | 30 days after the last change | Expires: the prospect can no longer open it | `expire_idle_intakes()`, hourly (`expire-idle-intakes` job) |
| Closed draft (expired, "Start over", revoked) | 30 days after it closed | Deleted, rows and files | `run_retention()` daily at 03:41 UTC queues it; `purge-intakes` hourly deletes it |
| Submitted record (certified at least once) | 3 years after the latest certification | Listed for an admin to review, then deleted by request unless a legal obligation requires keeping it | `retention_review_due()`; deletion by request |
| Documents, transcripts, advisor Manuscript versions | As long as their intake | Deleted with the intake | The deletion process |
| Operational events | 90 days | Pruned | `run_retention()` |
| A firm's record of who did what (`firm_activity`) | 90 days | Pruned; the only deletion the append-only table allows | `prune_firm_activity()`, daily (`prune-firm-activity` job) |
| A firm's own working data, once an owner has asked to close it (CRM-P1.7) | 30 days after the request, unless an owner withdraws it | Deleted, and every membership ended; the platform keeps a record without content | `close_due_firms()`, daily, a step of the same `prune-firm-activity` job |
| AI call records (`ai_extraction_events`) | 90 days | Pruned | `prune_ai_extraction_events()`, daily (`prune-ai-extraction-events` job) |
| Email delivery events | 365 days | Pruned; a suppression keeps its address | `run_retention()` |
| Intake milestones (`intake_milestones`), with their source codes | 365 days from the intake's start | Pruned, a whole start date at once | `run_retention()` |
| The last tagged link's codes, in the visitor's browser | 30 days, or until a later tagged link replaces them | Removed from the browser | `recalledSource()` in `src/data/intakeSource.ts` |
| AI rate-limit records | 1 day | Pruned | `run_retention()` (and the limiter itself, per caller) |
| Deletion records | For good | Never deleted (no intake content) | — |

A submitted record is never touched by the draft rule: `queue_retention_deletions()` only queues intakes that
were never certified. Deleted data can stay in database backups until those backups expire
(`docs/RUNBOOK.md`, "Backup and recovery").

## The deletion process

Deleting an intake removes its stored files and every row that belongs to it, files first. Files can only be
removed through the Storage API (deleting `storage.objects` rows in SQL would leave the file in the bucket),
so a deletion is a request that the `purge-intakes` edge function carries out
(`supabase/migrations/20261104092000_data_retention_and_deletion.sql`):

```
request_intake_deletion (an admin)     ─┐
queue_retention_deletions (daily job)  ─┴─► intake_deletions row, pending
purge-intakes (hourly, service role):
  claim_intake_deletions ─► intake_deletion_files ─► Storage API remove ─► list again: none left? ─► complete_intake_deletion
                                                                                └─ otherwise: fail_intake_deletion (retry with backoff; after 5 attempts: failed + alert)
```

What it guarantees:

- **Files before rows.** `complete_intake_deletion` refuses (`EA006`) while any of the intake's files is still
  stored, so no row is deleted while its file remains.
- **Only that intake's files.** It removes everything under `{owner}/{session}/`, and what the firm uploaded
  under `firm/{session}/`, in `documents` and
  `{session}/` in `manuscripts`, nothing else. A document row that points outside its own folder (possible
  only for rows from before `20261103110001_document_storage_path`) is not followed, because that file may be
  someone else's.
- **Every row.** The intake, its documents, certifications, queued emails, pipeline status and history,
  notes, field reviews and review events, Manuscript versions, lifecycle events and AI call records, in one
  transaction.
  Monitoring events stay but no longer point at the intake. The append-only tables refuse every change except
  this function deleting the one intake it names.
- **Nothing new arrives meanwhile.** From the moment a deletion is asked for, the intake takes no new files
  or document rows (`EA007`). `document-upload` and `document-scan` store files with the service role, then
  ask `intake_accepts_files`, which waits for a deletion that is checking the intake's files: if the intake is
  gone or being deleted, the file is taken back; otherwise the deletion sees it and removes it on its next
  attempt. Either way nothing is left behind.
- **A record that it happened.** The `intake_deletions` row is kept: who asked, why, when, and how many files
  and rows of each kind were removed. Never what they contained.
- **Retries, then a person.** A failed attempt is retried after 5 minutes, 30 minutes, 2 hours and 6 hours.
  The fifth failure marks it `failed`, records a `deletion_failed` monitoring event and alerts engineering
  (`docs/RUNBOOK.md`, "Deletion failed"). A worker that is killed or times out on its last attempt is caught
  the same way on the next run (`worker_lost`), so a deletion is never retried for ever.

Not deleted with an intake: the account (Supabase Auth, `profiles`, `intake_consents`) and email delivery
events (they age out). See "Deleting an account".

### Asking for a deletion

1. **Verify the request.** It must come from the account's own email address, or be confirmed from it. Note
   how it was verified; don't record what the intake contained.
2. **Find the intakes.** In the SQL editor:
   ```sql
   select s.id, s.status, s.chamber_data ->> 'company_name' as company, s.last_activity_at
   from public.chamber_sessions s join auth.users u on u.id = s.user_id
   where lower(u.email) = lower('person@example.com')
   order by s.last_activity_at desc;
   ```
3. **Ask for each one to be deleted.** As an admin through the API (an admin's access token; there is no
   screen yet):
   ```sh
   curl -X POST "$SUPABASE_URL/rest/v1/rpc/request_intake_deletion" \
     -H "apikey: $SUPABASE_ANON_KEY" -H "Authorization: Bearer $ADMIN_ACCESS_TOKEN" -H "Content-Type: application/json" \
     -d '{"p_session_id": "<intake id>", "p_reason": "Owner asked by email on 2026-11-04; confirmed from the account address"}'
   ```
   Or from the SQL editor, which runs as `postgres` (`request_intake_deletion` needs an admin's token, so
   insert the request directly):
   ```sql
   insert into public.intake_deletions (session_id, user_id, trigger, reason, requested_by_email)
   select id, user_id, 'request', 'Owner asked by email on 2026-11-04; confirmed from the account address', 'you@edgarallan.example'
   from public.chamber_sessions where id = '<intake id>'
   on conflict (session_id) where status <> 'done' do nothing;
   ```
   Asking again while a deletion is open returns the one already under way.
4. **Check it finished.** Within the hour:
   ```sql
   select status, attempts, last_error, files_deleted, rows_deleted, completed_at
   from public.intake_deletions where session_id = '<intake id>' order by requested_at desc;
   ```
   `done` with `rows_deleted` is finished. `failed` needs a person: fix the cause (`last_error`), then
   `select public.retry_intake_deletion('<deletion id>');` as an admin, or
   `update public.intake_deletions set status = 'pending', attempts = 0, next_attempt_at = now() where id = '<deletion id>';`
   from the SQL editor.
5. **Reply to the person** once every intake is done, and delete the account if they asked for that too.

### Deleting an account

After the account's intakes are deleted (above):

1. Supabase dashboard → Authentication → Users → the account → Delete user. This removes the profile, roles,
   consent records and AI rate-limit rows with it (foreign keys cascade).
2. Storage → `documents` → the folder named with the account's id: delete anything left in it (only files
   from before intakes existed sit directly under it).
3. If they asked, `delete from public.email_suppressions where address = lower('person@example.com');`.
   Delivery events with their address age out within 365 days.

### Removing a referral partner

Advisors can add and rename partners but not remove one, because past intakes carry the partner's code. When a
partner asks to be removed, or the team stops working with them, an admin runs, from the SQL editor:

```sql
delete from public.referral_partners where code = '<code>';
```

Intakes and milestones keep the code, which then shows as unlisted; nothing else names the partner. Tell the
partner their link no longer counts for them.

### Removing a PEO contact

A published requirement profile version never changes, and neither do the PEO contacts it names: a trigger refuses it
(docs/adr/0010). A person at a PEO can be named in two places: as a PEO contact, and as the source a part of a profile
was checked with (`sources`, a person's name and role). When they ask to be removed, an admin first publishes a new
version of that PEO's profile without them (as a contact, and as a source: re-check those parts with someone else or a
document), then removes them from the older versions, from the SQL editor, in one transaction. The source keeps its
role and date, so the version still says when each part was checked, and their name becomes "Removed on request":

```sql
begin;
alter table public.peo_contacts disable trigger peo_contacts_frozen_once_published;
delete from public.peo_contacts where email = '<their email>';
alter table public.peo_contacts enable trigger peo_contacts_frozen_once_published;
alter table public.peo_profile_versions disable trigger peo_profile_versions_frozen_once_published;
update public.peo_profile_versions v
set sources = (
  select jsonb_object_agg(s.key, case when s.value ->> 'kind' = 'person' and s.value ->> 'name' = '<their name>'
    then jsonb_set(s.value, '{name}', '"Removed on request"') else s.value end)
  from jsonb_each(v.sources) s)
where exists (select 1 from jsonb_each(v.sources) s where s.value ->> 'kind' = 'person' and s.value ->> 'name' = '<their name>');
alter table public.peo_profile_versions enable trigger peo_profile_versions_frozen_once_published;
commit;
```

Record who asked and when in the team's deletion log. Nothing else about the version changes.

### Reviewing submitted records

Every quarter, with the access review (`docs/RUNBOOK.md`), an admin lists submitted records past their
window:

```sql
select * from public.retention_review_due();      -- as an advisor or admin through the API
-- or from the SQL editor:
select session_id, max(recorded_at) as last_certified_at, max(recorded_at) + public.submitted_record_retention() as review_due_at
from public.chamber_certifications group by session_id
having max(recorded_at) + public.submitted_record_retention() <= now();
```

For each: keep it (note why, for example an active client relationship or a legal hold, and review it again
next quarter) or ask for it to be deleted as above.

### Other copies

- **Backups.** A database backup holds data that was deleted after it was taken, until the backup expires.
  A restore can bring deleted data back; `docs/RUNBOOK.md` ("After a restore") says how to delete it again.
- **Service providers.** The AI provider (Anthropic, D11), ElevenLabs and Resend keep what they receive under
  their own terms. ElevenLabs passes a voice call's transcript to Anthropic for Lenore's replies (D42), under
  ElevenLabs' terms with Anthropic rather than ours. Their retention is part of the legal review.
- **Downloads.** A prospect's own Manuscript PDF is theirs. An advisor's download is deleted once the task is
  done (below).

## Responsibilities

| Who | Responsible for |
|---|---|
| **Data owner** (the Edgar Allan Advisory principal) | This policy and its windows; approving changes with LEGAL; deciding on submitted-record reviews and deletion requests |
| **Admins** | Carrying out deletion requests and reviews; granting and revoking advisor roles; the quarterly access review |
| **Advisors** | Handling intake data by its level (below); reporting a suspected exposure at once |
| **Engineering on call** | The jobs and functions that enforce retention and deletion; answering `deletion_failed` and other alerts (`docs/RUNBOOK.md`) |
| **LEGAL** | Confirming the windows (D4), the privacy and consent copy, the deletion-request response time and any notification duties |

Every advisor:

- Opens intake data only in the product, only for the submission they are working on. No exports, screenshots
  or copies into email, chat, tickets, spreadsheets or AI tools outside the product.
- Refers to a submission by its File ID (`EAA-…`) or intake id, never by an employee's name, in any channel.
- Reveals dates of birth only when the task needs them, and deletes any downloaded file when the task is done.
  Doesn't download to a personal device.
- Never forwards a prospect's documents to a PEO or carrier. The prospect sends the packet themselves
  (decision D9).
- Signs out on shared machines, and never shares an account.
- Reports a suspected exposure (a file sent to the wrong person, a lost device, a link where it shouldn't be)
  to the incident lead immediately: `docs/RUNBOOK.md`, SEV-1.
- Passes deletion and access requests to an admin the same working day. LEGAL sets the response time; until
  it does, answer within 30 days.

When someone leaves the advisory team, an admin revokes their role the same working day:
`delete from public.user_roles where user_id = (select id from auth.users where email = 'them@example.com');`

## Changing the policy

1. Change `src/data/dataPolicy.ts` and the database function in a new migration (keep the `sync:` block),
   together. `npm test` fails while they differ.
2. Update this document and, if the window appears in the intake consent wording (`src/data/intakeConsent.ts`),
   bump the consent version in both places so everyone is asked again.
3. Get LEGAL's approval and record it in `docs/LEGAL_REVIEW.md`.

A new table or bucket that holds anything about an intake or a person needs a class in `dataPolicy.ts`
(the test says so) and, if it belongs to an intake, a line in `complete_intake_deletion`.
