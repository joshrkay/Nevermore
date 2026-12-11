# PEOLens against the backlog: a gap analysis

| | |
|---|---|
| **Date** | 2026-12-02 |
| **Status** | Draft for the founder to challenge. It decides nothing |
| **What it covers** | What PEOLens (peolens.com) offers that Nevermore does not yet, mapped onto the stories in `docs/QUOTING_PLATFORM_STORIES.md` and the build log in `docs/BROKER_CRM_BUILD.md`, with the new stories the gaps would need |
| **Depends on** | `docs/QUOTING_PLATFORM_STORIES.md` (epics K to R), `docs/BROKER_CRM_BUILD.md` (slices and decisions), `docs/GO_TO_MARKET.md`, ADR 0029 |

**How far to trust this.**

- **PEOLens** is read from its public homepage only (2026-12-02). Nothing was run, nothing was bought, and no
  one has used it. Every statement about it is a claim the site makes. Its pricing, depth and customers are unknown.
- **Nevermore** is read from the specs, the build log and the file tree, not by running the app. "Built" means the
  build log says so and the migration, function or component exists. It does not mean tested in a browser today.
- An earlier informal comparison in this session said Nevermore had no extraction of returned PEO proposals. That was
  wrong: N-2.3 is built (`supabase/functions/read-quote-document`, slice 7.6, wired into Record a quote in slice 7.9).
  This document replaces that comparison.
- A second error was found while drafting N-3.6 and is fixed here (the total is built since: D-2450 to D-2458): the comparison did **not** yet compute an annual
  total or show current costs. N-3.1's second and third criteria were deferred (D-778 in `docs/BROKER_CRM_BUILD.md`);
  the built comparison shows each quote's figures by cost area only.

---

## 1. The short version

1. **Nevermore is closer to PEOLens than it looks.** The parts of PEOLens a broker would call its core (read the
   quote documents PEOs return, put their figures on common lines, keep notes) are built here as Epic 7, and the
   CRM around it (renewals, commission, pipeline) is built as Epics 3, 4 and 10.
2. **The biggest gap is the finished deliverable, not the engine.** PEOLens ends in a client-ready comparison on the
   broker's letterhead. Nevermore has the comparison on screen for the broker (N-3.1, N-3.2) but not the client's
   copy (N-3.3), a PDF of it, or the firm's branding on it (P-3.1). All three are already in the backlog, in slices 6
   and 7, and N-3.3 waits on counsel (QP-D2).
3. **Two gaps are not in the backlog at all:** multi-year projections, and a front door that starts from a
   proposal the employer already holds ("Analyze my PEO quote"). Both need a decision before a story.
4. **Three things PEOLens offers should stay out** unless the broker interviews say otherwise: a lead-generation
   add-on, benchmark data, and vendor types beyond PEOs and workers' comp carriers.
5. **Where we are ahead, protect it:** the AI intake, the employer's certification, per-PEO bundles and the
   registration record. PEOLens's page mentions none of them.

---

## 2. Feature by feature

Status values: **Built** (the log says so and the code exists), **Specced** (a story exists, nothing built),
**Not in the backlog**.

| PEOLens claims | Nevermore today | Story | Status |
|---|---|---|---|
| One intake, including a branded link the client completes | Firm link that starts an intake the firm can see; a broker starts an intake and invites the employer to finish and certify | P-2.1, P-2.2 | Built |
| Send one deal to a panel of vendors | Send to several PEOs, each its own request, link and message | M-2.1, M-2.2 | Built |
| Statuses, with declines and their reasons | Acknowledged, question open, quoted, declined; a decline keeps a reason from a list | N-1.2, N-1.4 | Built |
| Reads replies | A reply is read and a meaning suggested; a question becomes an information request | N-1.1, N-1.3 | Built |
| Extracts documents: censuses, invoices, loss runs | Census, loss runs and invoices or renewal letters are read into proposals the prospect confirms; a returned quote document is read too | K-2.x, K-3.3, K-4.1, N-2.3 | Built (K-4.1 is read from the intake's Benefits tab and its tests; I did not open the extraction itself) |
| Normalized comparison | One column per PEO, rows per cost area, "Not quoted" never zero, estimate and firm offer kept apart. An annual total with its arithmetic, and a current-cost column when the intake holds one (D-2450 to D-2458; unemployment tax at the PEO's own rate is named as not counted) | N-2.1, N-3.1 | Built |
| Notes on the comparison | Internal or for-the-client notes on a figure or a PEO | N-3.2 | Built |
| **Multi-year projections** | Not even a one-year total yet (see the row above) | none | **Not in the backlog** |
| **Client-ready comparison PDF** | The comparison is on screen for the broker only. N-3.3 specifies a PDF for the prospect | N-3.3 | Specced |
| **The comparison on the firm's letterhead** | Firm name, logo and contact on the packet cover, comparison and emails | P-3.1 | Specced (no code found) |
| **Board summary** | Not in any story | none | **Not in the backlog** |
| White-label client portal | Employer sees their intake and, after N-3.3, the broker's checked comparison; the employer controls the firm's access | P-2.3, N-3.3, P-3.1 | Partly built, rest specced |
| Pipeline and renewal tracking | Leads, accounts, opportunities, placements, renewals, and starting the renewal | Epics 3, 4, 8 | Built |
| Commission tracking | Expected and received commission on a won placement | Q-4.1 | Built (with CRM-O1.3, D-404) |
| Vendor scorecards | Per-firm counts: median days to first quote per PEO, quotes back out of sent. No per-PEO scorecard screen found | Q-3.2 | Specced |
| **Other vendor types: ASO, payroll-only, open-market benefits** | Two lines only: PEO and workers' comp carrier (`QUOTE_LINES`, ADR 0029) | none | **Not in the backlog** |
| **"Analyze my PEO quote" front door** | A quote document is read only after the prospect completes an intake and an opportunity exists | none | **Not in the backlog** |
| **Lead-generation add-on** | No equivalent | none | Not in the backlog, and shouldn't be (section 4) |
| Benchmarks and industry data | No equivalent; PEOLens itself labels this "in development" | none | Skip |

What PEOLens does not claim and Nevermore has: an AI intake with a status per answer, the employer's signed
certification with versioning, per-PEO bundles and update-since-last-version sends, the registration record
(Q-2.1), the warning about a second firm's submission (Q-2.2), and PEO neutrality as a product rule.

---

## 3. Gaps worth closing, in order

### 3.1 Finish "show the client" (already in the backlog)

**Why first:** it is the last mile of work the product already does. A broker who can compare quotes on screen but
cannot hand the client a branded document still builds that document by hand.

| Story | What it adds | Needs | Open decision |
|---|---|---|---|
| N-3.3 | Prospect sees the checked comparison and notes, in the intake and as a PDF | N-3.1 (built) | QP-D2: may the product show quotes side by side to an employer, and does that need a license in any state? |
| N-3.4 | Prospect marks the quote they want; broker is told | N-3.3 | none |
| N-3.5 | Winning PEO is handed the final certified export | N-3.4 | none |
| P-3.1 | Firm name, logo and contact on the packet cover, the comparison and sent emails; "Prepared with Nevermore" stays | P-1.1 (built) | none |

**Suggested change to the plan:** P-3.1 sits in slice 7 and N-3.3 in slice 6. Brokers can use a branded PDF
of the comparison before the employer sees anything: build P-3.1 and the PDF half of N-3.3 as a broker-only export
first, which needs no answer to QP-D2 (the broker, not the product, hands it to the client). The employer's own view
in the intake waits for counsel. This is a proposal to cut N-3.3 in two; the founder decides.

### 3.2 Projections (new)

PEOLens shows multi-year projections. The backlog stops at one annual total computed from the certified census and
payroll (N-3.1), with the arithmetic shown, and that total is specified but not built (D-778). A projection starts
from it, so the total comes first. The full draft is in `docs/N-3.6_PROJECTIONS_DRAFT.md`.

**Proposed story N-3.6: Project the comparison forward.** M · FE · needs N-3.1 *and* its deferred annual total (D-778)
As a broker, I want each quote's cost carried forward a few years under assumptions I set, so that the client
sees what a low first-year fee costs by year three.
- AC: the broker sets headcount growth, wage growth and renewal-rate change per year (defaults shown, none hidden);
  every projected figure is labelled a projection and shows its assumptions; a projection never replaces the quoted
  annual total.
- AC: what a quote leaves out stays "Not quoted" in every year, never zero.

**Decision needed first (call it QP-D10):** the plan says "It is not a rater. Nothing here computes a price."
Projecting a PEO's own quoted figures under the broker's stated assumptions is arithmetic on the PEO's price, not a
price. It still moves toward predicting what PEOs will charge. Counsel should say whether a projection needs a
disclaimer, or whether it changes the "no promised quote" rule the copy guard enforces. Recommended: allow it, label
it as the broker's assumptions, and put no PEO-specific renewal prediction in it.

### 3.3 A front door from an existing proposal (new)

PEOLens leads with "Analyze my PEO quote": an employer or broker uploads a proposal and sees it normalized, with no
intake first. Nevermore's front door is the intake, which is the right start when the goal is a certified packet
and the wrong one for someone who already has quotes and wants them compared.

**Proposed story N-2.5: Compare quotes I already hold.** M · FS · needs N-2.3 (built), N-3.1 (the per-area rows are built)
As a broker, I want to drop in the quote documents a client already has and see them on the same lines, without
an intake.
- AC: creates an account, an opportunity and a comparison with quotes marked as entered by the broker from documents
  the broker holds; each figure is proposed from the document with its page, and the broker checks it as in N-2.3.
- AC: the comparison says it covers only the documents supplied; it never implies those are the only options on the
  market.
- AC: a broker can later start the intake from the same opportunity, so the quotes and the packet end on one record.

**Constraints to settle first:**

- **Copy guard.** Today's public site must not name PEOs or promise quotes (`src/copy.guard.test.ts`). A public
  "upload a quote" page needs copy that says nothing about any PEO. Signed-in broker screens may name PEOs (QP-D8).
- **Data handling.** A PEO proposal holds employee and pricing detail. `docs/DATA_HANDLING.md` and the data policy
  decide retention and what goes to the model; an upload with no intake has no prospect to consent. Start with
  brokers only, behind sign-in, and treat an anonymous page as a separate decision.
- **Is it wanted?** Do not build it on PEOLens's example. Ask in the broker interviews the go-to-market plan
  already schedules whether brokers start from proposals they hold or from a blank intake.

### 3.4 Per-PEO scorecards (small)

Q-3.2 gives per-firm numbers, including median days to first quote per PEO. Nothing found shows that per PEO as a
scorecard. It is specced and small (S). Keep it in slice 7. Do not add any figure that compares PEOs' prices to one
another across firms: that would break the neutrality rule and R-3.2's "no data about other PEOs' prices, ever".

---

## 4. What to leave out, and why

| PEOLens offers | Leave out because | Revisit if |
|---|---|---|
| Lead-generation add-on | It is a revenue line for the advisory side, and brokers' relationships come first. It sits badly with "No PEO pays to be listed, ranked or recommended" and with the rule that nothing is ordered by what a PEO pays | The broker interviews ask for it, and counsel clears it |
| Benchmarks and industry data | PEOLens itself labels it in development. Without data we hold, it would be someone else's figures with our name on them | The product holds enough quotes to publish counts only, as Q-3.2 and R-3.2 already limit themselves to |
| ASO, payroll-only, open-market benefits | Each is a different market with its own requirement profile. ADR 0029 shows a new line is an added "line" value and its own markets, and a market keeps one line for life, so adding one later is possible and costs a story | Brokers say a quote is split across these vendor types often enough to matter. Ask before building |

PEOLens says it will not publish unearned customer counts or logos, and labels its demo figures illustrative. That
is already our posture (every target in the go-to-market plan is "a guess to replace with pilot data"), so it needs
no work, only keeping.

---

## 5. Proposed changes to the backlog

| Change | Where | Size |
|---|---|---|
| Split N-3.3 into a broker-only comparison PDF and the employer's view; build the PDF with P-3.1 first | Slice 5 or 6 | no new size |
| Move P-3.1 from slice 7 to just after the comparison PDF | Slice 6 | none |
| Build the rest of N-3.1 first: the annual total and the current-cost column (D-778, K-4.1) | Done (D-2450 to D-2458); N-3.6 is next | M |
| Add N-3.6, projections (gated on QP-D10; draft in `docs/N-3.6_PROJECTIONS_DRAFT.md`) | After N-3.1's total | M |
| Add N-2.5, compare quotes I already hold (gated on the broker interviews) | After N-3.1 | M |
| Add "board summary" to the comparison PDF's scope, if brokers ask for it | N-3.3 | S |
| Add QP-D10 to the decisions table | `QUOTING_PLATFORM_STORIES.md` section 2 | none |

Nothing here edits `QUOTING_PLATFORM_STORIES.md`. The file's own rule is that it is the spec and the founder cuts and
reorders it, so these are proposals until decided.

## 6. What would change this analysis

- **PEOLens turns out to be thin behind the homepage.** Then it is a positioning and packaging lesson, not a feature
  gap, and sections 3.2 and 3.3 shrink to "wait for the interviews."
- **Counsel says no to showing employers side-by-side quotes (QP-D2).** The broker-only PDF in 3.1 becomes the
  whole deliverable, and PEOLens's employer-facing flow is one we cannot match.
- **The broker interviews say they start from proposals they hold.** Then N-2.5 moves ahead of projections.
- **Anyone can try PEOLens.** Everything about it above should be checked against the product, not the page.
