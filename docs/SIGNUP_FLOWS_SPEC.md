# Sign-up flows: three doors (employer, broker, PEO)

| | |
|---|---|
| **Date** | 2026-12-02 |
| **Status** | W-1 to W-7 are built on branch `claude/keen-lovelace-gn5j9a` (draft PR), each test-first. Decisions W-D1 to W-D5 were taken as recommended, without the founder's word, except W-D2 (answered: live now as a request). W-D6 is open and gates merge. See section 10 |
| **What it covers** | How a visitor to the bare domain (nevermorepeo.com) chooses who they are and gets started, for the three audiences the product serves |
| **Depends on** | `docs/QUOTING_PLATFORM_STORIES.md` (QP-D3, QP-D8, Epic P, Epic R), `docs/GO_TO_MARKET.md` (sections 1.3, 6, 7.1), `GLOSSARY.md`, `docs/ROUTE_ACCESS.md`, `docs/adr/0015`, `0016`, `0005` |
| **Prompted by** | `docs/PEOLENS_GAP_ANALYSIS.md`: PEOLens gives each audience its own call to action; we give one |

**How far to trust this.** "Today" below was read from `src/App.tsx`, `LandingPage.tsx`, `Navbar.tsx`, `AuthPage.tsx`,
`SignUpFirmPage.tsx`, `BrokerSignInPage.tsx`, `brokerAuth.ts` and the build log, not by clicking through the site. No
visitor, broker or PEO has been watched using these flows. I also corrected myself while writing this: an earlier
message in this session said a broker could reach firm sign-up only through the footer and a small link on the employer
sign-in page. That was wrong. The top nav has "Sign up your firm" (`Navbar.tsx` lines 77 and 126), and `/login` relabels
itself "Sign up your firm" when it is opened from `/firms/new` (`AuthPage.tsx` lines 39 and 124). The real friction is
elsewhere (section 1).

---

## 1. Today

| | Employer (prospect) | Broker or advisor | PEO |
|---|---|---|---|
| **Where they find it** | Landing hero: "Start chatting →" (twice more further down) | Top nav and footer "Sign up your firm", bare domain only; "Advisor or broker?" line on the advisor sign-in | A "For PEO Partners" section and nav anchor. No button |
| **What they do** | `/start` as a guest, consent, then Lenore (`IntakeConsentGate`). Email verified only when certifying | `/firms/new` redirects to `/login` (email account, relabelled for a firm), back to `/firms/new`, firm name and address, done page | Nothing. A PEO meets the product only through a bundle link, `/b/:token` |
| **What waits for them** | Their intake | The firm can work at once but cannot send to a PEO until a platform admin approves it (`/advisor/firms`) | Nothing. PEO accounts are Epic R, later |
| **Invited paths** | A broker's `/intake-invite` | `/join` and `/firm/invitations` for a member joining an existing firm | A bundle link, no sign-in |

What looks wrong, each tied to the code:

1. **The page speaks to one audience.** The hero, the three facts under it and every button are the employer's. A broker
   or PEO has to scroll to a section or find a nav item to learn the product is for them.
2. **The Google or Microsoft route cannot reach firm sign-up.** `BrokerSignInPage` returns the broker to a page named by
   `brokerNext`, whose allow-list (`brokerAuth.ts`, `NEXT_PATTERN`) has no `/firms/new`. A broker who signs in that way
   lands on Home, not on the firm form. The firm form is reachable only through the email route, which does not connect a
   mailbox.
3. **A broker signs in twice.** The done page says "Sign in there" and links to the firm's own address
   (`<name>.nevermorepeo.com`). Sessions are per address on purpose (ADR 0015, ADR 0016,
   `sessionPerFirmAddress.guard.test.ts`), so the second sign-in is expected. It is not explained as a step.
4. **The PEO section is a brochure.** It has no action, and `docs/QUOTING_PLATFORM_STORIES.md` says PEOs are recruited
   "by the email", not by a sales call, so today there is no way for a PEO that wants to shape what it receives to say so.
5. **Nothing says which door someone came through.** Intakes record a referral code and campaign tags
   (`src/data/intakeSource.ts`, plan J-2.3, D43). Firm sign-ups and PEO enquiries record nothing.

---

## 2. Principles

1. **Three doors, one visible choice.** A visitor says who they are once, in the first screen and the nav. No audience
   has to scroll to find itself.
2. **The employer stays the primary door on `/`.** That is the product's funnel and what the go-to-market plan measures.
   Brokers and PEOs are always visible, never the hero.
3. **One primary action per door.** Employer: start the intake. Broker: set up your firm. PEO: tell us how you want
   submissions.
4. **No account is created for a PEO.** PEO accounts are Epic R and wait until PEOs already receive submissions. The PEO
   door captures a request; an admin reads it.
5. **Nothing here weakens a rule the copy guard or the ADRs set.** No PEO is named, none is claimed as a partner, no
   quote is promised, no PEO pays to be listed or ranked, and sessions stay per firm address.
6. **First-party attribution only.** No third-party trackers (GTM 1.3).

---

## 3. The doors

Doors appear on the bare domain and `www`. At a firm's own address (`firm.status === "known"`) nothing changes: the visitor
is at one firm's intake page, and a signed-in member goes straight to Home (`HomeRoute`).

### 3.0 The landing page and nav

- **Hero:** unchanged headline and primary button ("Start chatting →"). Under the facts line, two quiet links: "I'm a
  broker or advisor" (to `/brokers`) and "I'm a PEO" (to `/peos`).
- **Nav:** "How It Works", "For brokers", "For PEOs", "Sample packet", then Sign in. "For PEO Partners" is renamed "For
  PEOs": the guard test says the bare word "PEO" is an audience label, not a claim, and "Partners" invites the claim the
  guard forbids. "Sign up your firm" moves off the nav and becomes the button on `/brokers`.
- **The landing page's "For PEO Partners" section** stays as a short teaser with a "See what PEOs receive" link to `/peos`.

### 3.1 Door 1: the employer (changes small)

Route `/start` as today. Changes:

- A one-line "Invited by your broker? Open your invitation" for someone who arrived without the email link (the link
  already works at `/intake-invite`).
- No new fields before the intake. The consent screen is unchanged.
- The source codes (`ref`, `utm_*`) keep working exactly as today.

Done when: the employer flow behaves as before, and a visitor sees two other doors without scrolling past the fold on a
laptop-width screen.

### 3.2 Door 2: the broker (`/brokers`)

**The page** says, in this order: what a broker does here (one intake, send to a panel of PEOs, compare what comes back,
a CRM around it); the sample packet link; what is free in the pilot (QP-D7: free for the pilot, price after the numbers
exist) only if the founder confirms it; one button, "Set up your firm". It names no PEO and promises no quote.

**The flow**, from the button:

1. `/firms/new` while signed out shows one screen with the account step. Two ways in, side by side:
   **Continue with Google or Microsoft** (also lets Nevermore send submissions from the broker's own address, ADR 0005),
   and **Use an email instead** (today's route). The page says plainly that the email route can connect a mailbox later.
2. The broker returns to `/firms/new`, not Home. This needs `/firms/new` on the allow-list in `brokerAuth.ts`
   (`NEXT_PATTERN`), with the test in `brokerAuth.test.ts` that holds the allow-list.
3. Firm name and address, as today, with the address filled from the name.
4. **A "what happens next" page** replaces the current done page:
   - "Your firm can work now; it can't send to a PEO until Nevermore approves it." (today's words)
   - A checklist: sign in at your firm's address (the address is shown, with a button, because sessions are per address),
     connect your mailbox (if the broker came by email), invite a colleague, start a first quote, import contacts.
   - What approval means and who does it, with no promised time unless the founder sets one.
5. **Home shows the same state** until the firm is approved. It already says "Connect your mailbox before you send" when
   that blocks a send (`HomePage.test.tsx`); approval pending joins it.

A visitor whose firm already exists is not a new firm: below the button, "My firm is already here" goes to the firm's
address if the visitor knows it, or `/join` (`JoinFirmPage`) if they were told to ask.

Done when: a broker can go from `/brokers` to a signed-in firm, approved or pending, in one flow without finding any
link outside the page, whichever sign-in they chose; and a broker who chose Google or Microsoft lands on the firm form.

### 3.3 Door 3: the PEO (`/peos`)

**The page** says what a PEO receives: the packet layout, the bundle in the PEO's own census layout, open items listed not
hidden, a link that expires, and the sample packet (`/manuscript/demo`). It repeats the neutrality rule in plain words: no
PEO pays to be listed, ranked or recommended. It does not name or imply any PEO.

**The action** is a short request, not an account: name, work email, the PEO's name (free text, never checked against the
list), their role, and one message line ("how you want submissions sent", optional). No sign-in. The page checks a
Cloudflare Turnstile token before the request is kept, as the "contact me" form on a firm's link does
(`supabase/functions/contact-request`).

- **Where it goes.** A platform admin reads it on an admin page, and may start a PEO listing from it (`/advisor/peos`
  exists). The request is the admin's record, not a lead for any firm: it must not enter a firm's Leads.
- **What the visitor is told.** "Thanks. We read every request. We'll write to you at <email>." No promised time.
- **What it is not.** It is not listing the PEO, not agreeing to receive submissions, and not an account. The page and the
  confirmation say so.

Why not reuse `request_contact`? It takes a firm's address and makes a lead in that firm (migration
`20261122230000_request_contact.sql`). The PEO door has no firm. This needs its own function and table, with the same
checks.

Done when: a PEO visitor can send the request without signing in, an admin sees it, no firm's Leads show it, and the page
passes the copy guard.

---

## 4. What every new page must register

The repo holds these by test, so a page that skips one fails CI. This is a list of work, not a risk.

| Where | What |
|---|---|
| `src/App.tsx` | The two routes, each with guard "None" |
| `docs/ROUTE_ACCESS.md` | A row for each; `routeAccess.guard.test.ts` fails if the table and the routes differ |
| `src/data/seo.ts` | A `PUBLIC_PAGES` entry for each: unique title up to 60 characters, unique description of 50 to 210; `seo.guard.test.ts`, the sitemap and `vercel.json` follow the table |
| `src/copy.guard.test.ts` | Add `BrokersPage.tsx`, `PeosPage.tsx` and the request form to `PUBLIC_COPY_FILES`, so they stay free of named PEOs, partnership claims, "on behalf of" and over-promises |
| `src/components/Navbar.tsx` | The nav items above, hidden at a firm's address as "Sign up your firm" is now |
| Edge function and migration | PEO request: a function, a table closed to every API role, registered in the isolation and data-policy tests (`data_isolation.sql`, `dataPolicy.ts`) as every table is |

---

## 5. Attribution

Intakes already carry `ref`, `utm_source`, `utm_medium` and `utm_campaign` (`intakeSource.ts`, kept 30 days in the browser,
sent once, never changed). Extend the same codes, and nothing else, to:

- **a firm's sign-up** (a column on the firm, set once);
- **a PEO request.**

The door itself needs no new code: the route tells it. A partner's link to `/brokers?ref=<code>` is how the go-to-market
plan's referral partners reach brokers (GTM section 6). Nothing here identifies a person, and the funnel shows counts only.

---

## 6. Stories

Sizes follow the plan's rules (S 0.5 to 1.5 days, M 2 to 4). Prefix W is proposed; none is added to
`QUOTING_PLATFORM_STORIES.md`.

**W-1 Three doors on the landing page and nav.** S · FE
- AC: hero keeps its primary button and gains the two quiet links; nav as in 3.0; hidden at a firm's address.
- AC: the copy guard and SEO tests pass with the changed copy.

**W-2 The broker page.** S · FE · needs W-1
- AC: `/brokers` as in 3.2, naming no PEO, with one button to `/firms/new`.

**W-3 Google or Microsoft reaches the firm form.** S · FE
- AC: `/firms/new` is on the `brokerNext` allow-list; a broker who signs in with Google or Microsoft from the firm form
  returns to it; the allow-list's other refusals (a `//`, a `..`, a scheme) still hold.
- AC: the account step offers both routes side by side.

**W-4 What happens next.** M · FS · needs W-3
- AC: the done page and Home show the checklist and the approval state; the broker's firm address is a button; nothing
  promises an approval time unless the founder sets one.

**W-5 The PEO page.** S · FE · needs W-1
- AC: `/peos` as in 3.3 with the neutrality sentence, the sample packet link and no PEO named.

**W-6 The PEO request.** M · FS · needs W-5
- AC: a signed-out visitor sends the request after a Turnstile check; the table is closed to every API role; a platform
  admin lists and reads requests; no firm's Leads or accounts ever show one.
- AC: the confirmation says it is not a listing, an agreement or an account.

**W-7 Source on firms and PEO requests.** S · FS · needs W-4, W-6
- AC: the four codes are kept once on a firm and on a PEO request, validated by the database with `is_source_code`, with
  `schemaSync.test.ts` holding the browser and database patterns equal.

Total: 7 stories, 5 S and 2 M.

---

## 7. Decisions for the founder

| ID | Decision | Recommended |
|---|---|---|
| W-D1 | Is the employer intake still the hero's one primary button? | **Yes.** It is the funnel the plan measures, and `/brokers` is the page referral partners link to |
| W-D2 | Does the PEO door go live now, or wait for Epic R? | **Now, as a request only.** It costs M and gives the first signal of PEO interest, with no account to run |
| W-D3 | May `/brokers` say the product is free for the pilot? | Only if QP-D7 is decided as written; otherwise say nothing about price |
| W-D4 | Call the broker door "brokers" or "advisors and brokers"? | QP-D3 says Edgar Allan Advisory's own people are advisors, so the public door says "brokers and advisors" and lets the firm's own copy decide after sign-in |
| W-D5 | Can a broker's session carry from the bare domain to their firm's address, so there is one sign-in? | **No.** ADR 0015 and 0016 chose one firm per address on purpose. Make the second sign-in a stated step instead |
| W-D6 | Does counsel need to see `/brokers` and `/peos`? | Yes, before publishing. Every page says DRAFT until counsel's copy review (`docs/LEGAL_REVIEW.md`), and these pages talk about sending and neutrality |

## 8. Not in this spec

PEO accounts and the PEO inbox (Epic R). A public schema and sample bundle page (R-4.1). Pricing and billing. Changing the
intake itself. A firm's own public link page. Anything about the CRM after sign-in.

## 9. What would change this

- **The broker interviews say they arrive from a referral or an email, not the site.** Then `/brokers` matters less than the
  link a partner sends, and W-1 and W-2 shrink to a landing page for `?ref=`.
- **Counsel says no to a public PEO page.** Then W-5 and W-6 wait, and W-1 drops the PEO door.
- **PEOs mostly arrive through the bundle link.** Then the PEO door should be the bundle page's footer ("Receive submissions
  this way"), not a nav item, and W-5 moves there.

---

## 10. What was built, and where it differs from this spec

Written after the build, so it says what the code does, not what section 3 planned.

| Story | Built | Differs from the spec |
|---|---|---|
| W-1 | Nav is How It Works, For brokers, For PEOs, Sample packet, Sign in. The hero gains "I'm a broker or advisor" and "I'm a PEO" under the facts line. The PEO section is a teaser linking to `/peos`; its anchor `#peo-partners` is kept so old links work. The footer lists the same doors. All of it is bare-domain only except "For PEOs" | "Sign up your firm" is gone from the nav: "For brokers" appears under the same rule (bare domain, no firm owned yet) and the button is on `/brokers`. The footer keeps "Sign up your firm" beside "For brokers", because decision D-1848 gives a brokerage a way in from the page itself. "Invited by your broker?" is plain text, not a link: `/intake-invite` only works with the token in the email and only at the broker's address, so a link would lead to an error |
| W-2 | `/brokers`: four steps, a sample link, one button, "My firm is already here" to `/join`. No price, no PEO named | Says nothing of price (W-D3 is open) |
| W-3 | `/firms/new` signed out shows the account step itself: Continue with Google, Continue with Microsoft, Use an email instead. `brokerNext` accepts `/firms/new`, without a query | The Google or Microsoft route does not connect a mailbox at this point: the refresh token is only kept for a member of a firm (`finishBrokerSignIn`), and the broker has no firm yet. The next-steps list therefore always says to connect the mailbox after signing in at the firm's address. Not fixed here |
| W-4 | The done page: a numbered list (sign in at the firm's address with a button, connect the mailbox, invite a colleague, first quote, import), and an "About approval" box with no promised time | Home already showed "waiting for approval" and "refused" (`sendBlockWords`), so Home needed no change. The page says the person is emailed on the decision, which relies on the firm-decision email (D-1861) being switched on |
| W-5, W-6 | `/peos`, the request form, `peo-request`, `peo_requests`, `/advisor/peo-requests` | Every platform admin is emailed when a request arrives (kind `peo_request`, migration `20261210110000`, `docs/NOTIFICATIONS.md`); there is no retention window for requests; a request has no state (read, answered) |
| W-7 | `record_firm_source` (one call after `sign_up_firm`, once, within an hour, for the signer), `admin_signup_sources` (counts of firms and PEO requests, last 90 days), shown on the Firms page. PEO requests already kept the codes | The codes are not on `sign_up_firm` itself, which has been restated four times; a separate call can fail without costing the firm, and then that firm has no source |

Before publishing: counsel reads `/brokers` and `/peos` (W-D6); both are `noindex` until `LEGAL_COPY_APPROVED` is set. `TURNSTILE_SECRET_KEY` (a function secret) and `VITE_TURNSTILE_SITE_KEY` (the build) must be set or the PEO form refuses everyone. The new migrations `20261210090000` and `20261210100000` must be applied before the build is deployed.
