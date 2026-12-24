# Route access

Every route in `src/App.tsx`: who can open it, what stands in front of it, and what decides what it shows (story F-0.3).

A guard in the browser only decides what to render. The database refuses the data to everyone else anyway, through row
security, a check inside each function, or an edge function's own check (D-18). So a row below names both: the guard, and
what the database checks.

`src/routeAccess.guard.test.ts` holds this file to the route table. It fails when a route is added, removed, or put behind
other guards without this file saying so. Update the table in the same change.

The advisor side has more detail in `docs/ADVISOR_ACCESS.md` (roles, sign-in, the second factor, what advisors can and can't
do) and `docs/ADVISOR_CONSOLE.md` (what each console page shows).

## How a request reaches a page

Every route passes these layers, in this order:

1. **`AuthRedirectGate`** (`src/components/AuthRedirectGate.tsx`). A page load whose address carries an email link's result
   goes to `/auth/callback` first, so the person is told what happened.
2. **`FirmAddressGate`** (`src/components/FirmAddressGate.tsx`). On the bare domain it changes nothing. At a firm's own
   address it decides who gets past at all: see [At a firm's address](#at-a-firms-address).
3. **The route's guard**, in the Guard column below.
4. **The page and the database**, in the last column.

## Guards

- **None.** The page renders for anyone. It may still ask for a sign-in itself, and the database still decides what it returns.
- **`RequireAuth`** (`src/components/RequireAuth.tsx`). Any session, an anonymous guest included. A signed-out visitor is
  given a guest session, after a Turnstile challenge when `VITE_TURNSTILE_SITE_KEY` is set. If no guest session can be
  made, they are sent to `/login`.
- **`RequireFirm`** (`src/components/RequireFirm.tsx`, through `RequireAccess`).
  - Who: a signed-in account (not a guest) that is a current member of a firm; at a firm's address, of that firm. It asks
    `my_firms()`.
  - A password sign-in must have its second factor first, so it is sent to `/advisor/second-factor` until it does.
  - On the bare domain, a member of several firms is sent to `/choose-firm`.
  - Everyone else is told they aren't a member.
  - A platform admin with an open support session at a firm's address counts as a member with the role `support`. Support
    reads only: `assert_firm_writable()` refuses every change it tries, and downloads are off.
- **`RequireFirm as="owner"`.** A firm's owner. With `allowSupport`, a support session too. Others are told the page is for
  owners.
- **`RequirePlatformAdmin`** (`src/components/RequireFirm.tsx`). A platform admin (`has_role('admin')`), after the second
  factor. An admin belongs to no firm (D-16), so this never opens a firm's pages, and a firm's pages never open these.
- **The workspace.** One layout route puts `RequireFirm` and the workspace's menu around every member page. A page that needs
  more than membership asks for it itself. In the table these rows read "`RequireFirm` (workspace)".

`IntakeConsentGate` (`/start`) is not an access guard. It holds the Chamber back until the account has agreed to how intake
information is used, so the table describes it with the page.

## Rules the workspace's database functions share

- **Roles.** A member of a firm is an owner, a lead or an agent. A support session has the role `support`.
- **The level rule** (`can_see_firm_record()`, `20261118120500_help_from_nevermore_fixes.sql`):
  - Owners and support see every record.
  - When the firm's visibility is `everyone`, every member sees every record.
  - Otherwise each person sees their own records, and a lead also sees those of their team and its sub-teams.
  - An owner sets the visibility on the Members page.
- **The change rule** (`can_change_firm_record()`, `20261119140000_account_page.sql`). An owner may change every record, a
  lead their own and their team's, an agent their own, and support none.

## Routes

### Public pages and sign-in

| Route | Who can open it | Guard | What else decides |
|---|---|---|---|
| `/` | Anyone. At a firm's address, a signed-in member is sent on to `/home`. | None | The landing page. At a firm's address, its quote link asks `firm_takes_intakes()`, and its contact form posts to the `contact-request` edge function, which checks Turnstile and then calls `request_contact()` as the service role. |
| `/login` | Signed-out visitors, and guests making an account. A signed-in account is sent on to where it was going: `/home` for an advisor, otherwise `/client`, or `/start` for a new account. | None | Supabase Auth only. |
| `/auth/callback` | Anyone opening an emailed confirmation link. `AuthRedirectGate` sends any email link's result here. | None | Supabase Auth (`verifyOtp`, `resend`). A link that carries session tokens is always refused. |
| `/forgot-password` | Anyone who can't remember a password: an advisor or broker, or an employer, since both sign in with an email and a password at `/login`. | None | Supabase Auth (`resetPasswordForEmail`). It answers the same whether or not the address has an account. |
| `/reset-password` | Anyone opening the link in a password-reset email. `AuthRedirectGate` brings such a link here when it lands elsewhere. At a firm's address it always renders, like the callback pages. | None | Supabase Auth: `verifyOtp` (type `recovery`, on a click), then `updateUser` for the password, which Supabase refuses to an account with an authenticator app until the session has entered its code, then a sign-out of every session. |
| `/broker/sign-in` | Advisors signing in with Google or Microsoft. A signed-in account is sent on, by default to `/home`. | None | Supabase Auth OAuth, with PKCE. |
| `/broker/callback` | Where Google or Microsoft returns. | None | Redeems `?code=` once with Supabase Auth. For a member, it may connect the mailbox through the `mailbox` edge function, which refuses anyone with no membership (`my_firms()`). |
| `/advisor/second-factor` | A password sign-in that a firm or platform role makes owe a second factor. Anyone else is sent on, or to `/login`. | None | `advisor_needs_second_factor()`, then Supabase Auth's second factor. The database enforces the rule itself, through `second_factor_rule_met()` inside `firm_role()` and `has_role()`. |
| `/brokers` | Anyone. | None | What a broker or advisor does here, a sample packet, and one way in: `/firms/new`. Nothing is asked or kept. A partner's `?ref=` is kept in the browser like any other source code. |
| `/peos` | Anyone. | None | What a PEO receives, and a request form. The form posts to the `peo-request` edge function, which checks a Cloudflare Turnstile token and then asks the database as the service role (`request_peo_listing`); nothing is read from the database. It makes no account and no firm's lead. |
| `/standard` | Anyone. | None | The intake schema, the census template and a sample submission, as static files under `public/standard/`. Nothing is read from the database. |
| `/privacy` | Anyone. | None | A static page. |
| `/terms` | Anyone. | None | A static page. |
| `*` | Anyone: an address the app doesn't route. | None | The not-found page. |

### Firms

| Route | Who can open it | Guard | What else decides |
|---|---|---|---|
| `/firms/new` | A signed-in account with a confirmed email. Signed-out visitors and guests see the account step on the page itself: Google or Microsoft (which return here, `brokerNext` keeps this path) or an email, which goes to `/login` and back. | None | `sign_up_firm()` refuses guests and unconfirmed emails, and allows one waiting firm per person. `record_firm_source()` then keeps the link's codes on the firm once, for its signer alone, within an hour. |
| `/join` | A person invited to a firm, at that firm's address. Accepting needs a signed-in account. | None | The token after `#`. `accept_invitation()` checks the token, the address, the firm's state, the invitation's expiry, and that the invited email is the caller's. |
| `/choose-firm` | A signed-in member of several firms, on the bare domain (`RequireFirm` sends them here). | None | The page wraps itself in `RequireAccess`. `my_firms()` returns the person's own current memberships of firms that aren't suspended. With one firm, it goes straight to that firm's address. |

### Employers and prospects

| Route | Who can open it | Guard | What else decides |
|---|---|---|---|
| `/start` | An employer or prospect: any session, a guest included (`RequireAuth` makes one). | `RequireAuth` | `IntakeConsentGate` first: consent is recorded by `record_intake_consent()`, and a trigger refuses an intake without it. At a firm's address, it also asks `firm_takes_intakes()`. Then `chamber_sessions` under owner row security (`auth.uid() = user_id`). The page also checks that the row is the caller's own, since firm members can read it too. |
| `/client` | An employer or prospect: any session, a guest included. A signed-out visitor is sent to `/login` and back; no guest session is made. | The page's own sign-in | `chamber_sessions`, the caller's own rows only (`user_id`). Also `my_intake_firms()`, `prospect_information_request()`, `prospect_submission_status()`, `peo_authorization_states()` and `my_quotes()`, each of which answers for the caller's own intake alone. Quotes show nothing while `client_quotes_on()` says no. |
| `/profile` | The person signed in, a guest included. | `RequireAuth` | `profiles`, the caller's own row only. Also `my_intake_firms()`, `employer_end_firm_access()`, and the PEO authorisations of the caller's own intakes. |
| `/intake-invite` | An employer a broker firm invited, at the firm's address. The preview needs no sign-in; opening the intake needs a signed-in account. | None | The token after `#`. `peek_intake_invite()`, open to anyone, names the firm and who invited them. `accept_intake_invite()` checks a confirmed email, the address and the expiry. It also checks that the invited email is the caller's and that they aren't a member of the firm. It then hands the intake to them and opens `/start`. |
| `/manuscript` | Anyone. Without `?session=`, it says the packet opens from the Certify & sign tab. | None | With `?session=<intake id>`, it works as `/manuscript/:reference` does. |
| `/manuscript/:reference` | The intake's owner (a guest included), and members of the intake's firm. A signed-out visitor is asked to sign in. | None | A reference that isn't a File ID never reaches the database. `chamber_sessions` by File ID under row security: the owner, or a member of the intake's firm ("Firm members can view their firm's intakes"). It renders the certified snapshot, never the live answers. |
| `/manuscript/demo` | Anyone. | None | A fictional sample. It makes no data calls. |
| `/client-intake/:intakeId` | A member of the firm that started the intake, entering answers for the employer. | `RequireFirm` | No consent gate: the agreement is the employer's. `chamber_sessions` under "Firm members can view their firm's intakes", plus `broker_may_enter_intake()`, which needs the intake in progress, the caller a member, the firm not read-only, and no support session. Writes go through the firm's update policy. |

### Links sent to people outside a firm

| Route | Who can open it | Guard | What else decides |
|---|---|---|---|
| `/b/:token` | A PEO opening a firm's send. No sign-in. | None | The `bundle-link` edge function (no JWT) hashes the token. It then calls `bundle_link_open()` and `bundle_link_file()` as the service role, and `bundle_link_can_answer()` and `bundle_link_answer()` for a PEO's answer (only while `PEO_MAIL_RECEIVING` is on, 20 a day for each quote request). The link must be live, and misses are capped at 20 an hour per address. |
| `/f` | A contact downloading a file a broker sent. No sign-in. | None | The token after `#`, sent only when Download is pressed. The `message-file` edge function calls `conversation_file_open()`, with the same live-link rule and miss cap. |
| `/portal` | A PEO underwriter a firm invited (#87). Anyone can open the page; it asks for the invited address and a code sent to it. | The page's own sign-in | `peo_portal_home()`, `peo_portal_join()` and `peo_portal_open()` answer for the signed-in account alone, by the one rule in `peo_portal_open_links()`; files come through the `peo-portal` edge function. Empty while `peo_portal_on()` says no. |

### The firm's workspace

| Route | Who can open it | Guard | What else decides |
|---|---|---|---|
| `/home` | Any member. | `RequireFirm` (workspace) | `home_page()`: the level rule. "Whose work" offers each role its own choices: an owner mine or everyone, a lead mine or team, an agent mine, support everyone. |
| `/import` | Owners and leads. Others are told only an owner or a lead imports. | `RequireFirm` (workspace) | The import functions refuse anyone else (`firm_to_import_into()`). A lead sees and undoes only their own imports. |
| `/reports` | Any member. CSV exports are hidden from support. | `RequireFirm` (workspace) | `firm_reports()`: the level rule. Commission goes to owners and support only. |
| `/advisor` | Any member. | `RequireFirm` (workspace) | `queue_list_submissions()`: every submission of the firm (the level rule doesn't apply). See `docs/ADVISOR_ACCESS.md`, "The submission queue". |
| `/advisor/submissions/:id` | Any member. Support reads only. | `RequireFirm` (workspace) | `open_submission()` returns nothing for another firm's intake. Changes need `require_intake_in_my_firm()` and `assert_firm_writable()`. The linked account shows only if the level rule allows it. |
| `/inbox` | Any member. | `RequireFirm` (workspace) | `inbox_list()`. A contact's or a lead's conversations follow the level rule on its owner. PEO threads go to every member. |
| `/quotes` | Any member. New quote and bulk changes aren't offered to support. | `RequireFirm` (workspace) | `quotes_list()`: the level rule, on the account's owner. Bulk changes follow the change rule. |
| `/quotes/:quoteRequestId` | A member who may see the account behind the quote. | `RequireFirm` (workspace) | `quote_requests` under the firm's row security, and the opportunity under the level rule, so unlike the submission page the level rule applies. Actions follow the change rule. |
| `/leads` | Any member. The bin of deleted leads is offered to owners only. | `RequireFirm` (workspace) | `leads_list()`: the level rule. `leads_bin()` lets in owners and support; `restore_leads()` owners only. |
| `/leads/:id` | A member the level rule lets see the lead. | `RequireFirm` (workspace) | `lead_page()` returns nothing to anyone else. Changes follow the change rule. |
| `/accounts` | Any member. | `RequireFirm` (workspace) | `accounts_list()`: the level rule. |
| `/accounts/:id` | A member the level rule lets see the account. | `RequireFirm` (workspace) | `account_page()` returns nothing to anyone else. Changes follow the change rule. |
| `/contacts/:id` | A member who may see the contact's account. | `RequireFirm` (workspace) | `contact_page()`: the level rule, on the account. |
| `/opportunities/:id` | A member who may see the opportunity's account. | `RequireFirm` (workspace) | `opportunity_page()` refuses anyone else. `brought_quotes_list()` and its two writers ask the same, and `read-quote-document` asks it before reading a file. Won or lost follows the change rule. Reopening is for a firm owner or the opportunity's own owner. |
| `/pre-check` | Any member. A support session can check, but reads no contracts and can't start a quote. | `RequireFirm` (workspace) | `peo_catalog()` gives each listed PEO's rules. `firm_market_contracts_list()` answers only a member of the firm. Nothing typed is stored. |
| `/new-quote` | Any member. The workspace draws New quote over the page beneath; the route itself draws nothing. | `RequireFirm` (workspace) | Each step's change checks for itself: `create_account()`, `opportunity_create()` and `start_broker_intake()` apply the level and change rules. A support session can open it but is refused every change. |
| `/new-quote/:opportunityId` | The same, for an opportunity the member may see. | `RequireFirm` (workspace) | `opportunity_page()` refuses an opportunity they may not see. |
| `/advisor/outbox` | Any member. | `RequireFirm` (workspace) | `advisor_list_outbox_events()`: the firm's own email. A retry needs `assert_firm_writable()`. |
| `/advisor/funnel` | Any member. | `RequireFirm` (workspace) | `advisor_intake_funnel()` and `advisor_intake_sources()`: counts for the caller's firm only. |
| `/advisor/partners` | Any member. | `RequireFirm` (workspace) | `referral_partners` under the firm's row security. Adding or renaming one needs `assert_firm_writable()`, so support can't. |
| `/advisor/peos` | Any member. A platform admin also gets the editing controls. | `RequireFirm` (workspace) | Advisors (`is_advisor()`) read the full directory; others read `peo_catalog()`, which leaves out people's names. The `admin_*` functions check `has_role('admin')`. |
| `/advisor/mailbox` | Any member. | `RequireFirm` (workspace) | `my_mailbox()`. The `mailbox` edge function refuses to connect anyone with no membership (`my_firms()`). |
| `/advisor/activity` | A firm's owner, or a support session (reads only). | `RequireFirm` (workspace), then `RequireFirm as="owner"` with `allowSupport` | `can_read_firm_activity()` inside `firm_activity_list()` and the rest: owners and support. Export is for owners only. |
| `/advisor/members` | A firm's owner, or a support session (reads only). | `RequireFirm` (workspace), then `RequireFirm as="owner"` with `allowSupport` | `firm_members()` and `firm_teams_page()` let in owners and support. Every change (removing, suspending, roles, teams, the firm's visibility) is for owners only. |
| `/firm/invitations` | Any member reaches it, but only an owner gets the lists and can invite. Everyone else, support included, is told it is for owners. | `RequireFirm` (workspace) | `firm_pending_invitations()`, `invite_member()` (through the `invite-member` edge function), and the firm's organisations and join requests: owners only. |
| `/settings` | Any member. Its links and sections depend on the role: Members and Activity for owners and support, Import for owners and leads, message templates and closing the firm for owners. In Email, each person sets their own signature, and owners (and support, to read) see who has connected a mailbox. | `RequireFirm` (workspace) | Each section's functions check the role. For example, `set_firm_message_template()`, asking to close the firm and `remind_to_connect_mailbox()` are for owners only; `firm_mailbox_status()` is for owners and support; `set_my_email_signature()` changes only the caller's own. |

### The platform's own pages

| Route | Who can open it | Guard | What else decides |
|---|---|---|---|
| `/advisor/held` | A platform admin. | `RequirePlatformAdmin` | The page checks `has_role('admin')` again. Actions go through the `held-mail` edge function. **Open issue:** the list reads `quote_request_messages` directly. Row security lets only the members of a message's firm read held mail, and the admin reader `admin_held_mail()` isn't called. So an admin who belongs to no firm likely sees an empty list. |
| `/advisor/firms` | A platform admin. | `RequirePlatformAdmin` | `admin_waiting_firms()`, `admin_decide_firm()`, `admin_suspend_firm()` and `start_support_session()` each check `has_role('admin')`. The support sessions started here are the `support` role above. |
| `/advisor/peo-requests` | A platform admin. | `RequirePlatformAdmin` | `peo_requests_list()` checks `has_role('admin')`. The table `peo_requests` is closed to every API role; the one writer is `request_peo_listing()`, called only by the `peo-request` edge function. |

## At a firm's address

`FirmAddressGate` runs before any route's guard.

- **The bare domain, and `www`:** it changes nothing.
- **An address no firm holds, or a refused firm's:** a plain not-found page for everyone, with a sign-out if a session exists
  there anyway.
- **A firm's own address**, depending on who arrives:
  - **Signed out, or a guest:** every route renders, and its own guard decides. A guest session is an employer's intake, not a
    sign-in to the firm.
  - **Anyone opening `/auth/callback`, `/broker/callback` or `/reset-password`:** these always render. They hold no data and finish a sign-in.
  - **Anyone opening `/join`:** it always renders, since an invited person isn't a member yet.
  - **A signed-in current member:** every route renders. If Nevermore has suspended the firm, every route says so instead.
  - **A platform admin with an open support session for the firm:** every route renders, read-only. Once the hour is over,
    every route says the support hour has ended.
  - **A signed-in person who has asked to join** (signed in from an organisation the firm lists): every route says an owner
    must approve them first.
  - **Any other signed-in person**, such as an employer, who is never a member of the firm whose address they use (D-1907):
    only the employer pages open. Those are `/start`, `/client`, `/profile`, `/intake-invite`, `/login`, `/privacy`, `/terms` and `/f`,
    plus every route under `/manuscript` and `/b/`. Every other route says "You aren't a member of this firm". The database,
    not this list, decides whose intake and packet they may read.

The list of employer pages lives in `FirmAddressGate.tsx` (`EMPLOYER_PAGES` and `EMPLOYER_PAGE_PREFIXES`).
`src/routeAccess.guard.test.ts` checks that this section names each one.
