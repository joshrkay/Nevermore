# What a PEO quote needs and looks like, and what our sign-up can learn from it

| | |
|---|---|
| **Date** | 2026-12-11 |
| **Question** | What is the quoting process for, what is necessary and unnecessary to get a PEO quote, how do people talk about quotes and what do they look like side by side, and what does that mean for how we sign people up, for the employer (the PEO's client) as well as for the broker |
| **Status** | Research and recommendations to challenge. Nothing here is decided. It builds on `2026-11-10-peo-quoting-platform.md` and `2026-11-10-peo-data-sources.md`, and does not repeat them |

**Evidence labels.** *Read* = I opened the document or the code. *Search* = a web-search extract of a page I did not open; most are vendor blogs with a reason to favour their own pricing model. *Repo* = read in this repository. *Inference* = my reasoning.

**What is new in this note.** The earlier notes could not open PEO pages. This session could fetch two FrankCrum sample proposals and EPIC's one-page broker checklist, so the "what does a quote look like" part rests on a few real documents. The earlier notes' "open this" documents may be reachable the same way.

---

## 1. What the quoting process is for

It does two jobs, for two different people, and the product has built mostly one.

1. **The PEO's job: underwrite.** Price four things for this employer: the administrative fee, workers' comp, state unemployment tax, and health benefits. (Search: StaffMarket, ADP.) The intake and the packet serve this job.
2. **The employer's job: decide.** Is a PEO worth it, which one, and what will it cost compared with what I pay now? Nothing in the product serves this yet. The packet ends with "send it to the PEO you choose".

*Inference.* The employer will spend twenty minutes only if the end of it is an answer to their question, not a file for someone else. Everything below follows from that.

## 2. What it takes to get a price

By cost area. "To quote" means what the sources say a PEO needs before it will price; "later" means what they ask for before binding or at onboarding.

| Priced | Needed to quote | Needed later, or not found asked for at quote |
|---|---|---|
| **Admin fee** | Headcount, gross payroll, states, services wanted (Search) | Pay frequency, payroll vendor, funding lead time |
| **Workers' comp** | Class codes with payroll per code per state (derivable from a census with titles, pay and state), description of operations, experience mod, current carrier and dates, owners and officers in or out. Loss runs: **3 years to quote** a guaranteed-cost programme at PrestigePEO; 3 to 5 at ExtensisHR (Search) | PrestigePEO quotes its large-deductible programme **without** loss runs and needs them before binding, "illustrative only" until then (Search). The 24 ACORD 130 yes/no questions are the comp application's shape; whether a given PEO needs them to quote is not verified |
| **State unemployment (SUTA)** | States, and each state's rate notice (PEOs ask the client to forward it, they do not get it automatically) (Search) | |
| **Health** | Census (date of birth, home ZIP, gender, coverage tier; dependents one by one at some PEOs; names at some), current invoice, plan summaries, current and renewal rates, employer contribution (Search) | A signed health questionnaire at some PEOs only, and none at others (Search). Sensitive; counsel's question 7 |

EPIC's one-page checklist for a broker moving a client into a PEO (Read) lists exactly the short set: **monthly invoice, plan summaries, benefit rates (current and renewal), benefits register, employee census, employer contributions.** It also lists things to settle: timing and tax effects, the term a PEO requires, ACA compliance, who takes COBRA, number of W-2s, FSA and transit transition, and for some carriers a broker-of-record letter, or an invoice in place of a state payroll report for groups under 100 lives.

**What the intake asks beyond that (Repo, `docs/intake-schema.md`).** About 100 keys: the 24 ACORD yes/no questions with explanations, handbook and when it was updated, PTO types, accrual method, timekeeping tools, funding lead time, payroll vendor, nonexempt and exempt counts. *Inference:* I found no PEO that asks for the handbook, PTO or timekeeping facts in order to quote. They look like onboarding data. They are not wrong to collect, but they are not what stands between an employer and a price, and each one is a question the employer answers before getting anything back.

## 3. How people talk about it

Terms that appear in the broker and buyer guides (Search), and why each matters for a side-by-side:

| They say | It means | Why it breaks comparison |
|---|---|---|
| **Admin fee**, **PEPM** | A fee per employee per month | Two PEOs can both say "full service" and differ by five or more service lines |
| **% of payroll** | A fee as a share of payroll | Cannot be set beside PEPM without converting. Advice: convert both to an effective cost per employee per month or an effective % of payroll, including one-time fees |
| **Bundled** | One rate per $100 of payroll covering everything. StaffMarket's example: a quote of $22 means $122 for every $100 paid | Hides what is in it; a "5% of payroll" can contain admin, benefits admin, technology, compliance and estimated pass-throughs |
| **Unbundled / itemized** | Statutory costs, workers' comp by class code and the admin fee, line by line | The form buyers are told to ask for. "If the provider can't or won't itemize, that's a red flag" |
| **Pass-through**, **cost-plus**, **markup** | The underlying cost (taxes, premiums) charged at cost, or with a margin | "Pass-through" does not guarantee no markup |
| **Risk fee** | An add-on some PEOs charge on top of admin fee and comp | Easy to miss |
| **Rate per $100** | How comp is quoted by class code. Illustrative range from one source: clerical about $0.26, roofing about $18.62 | The same $100 of payroll costs very different amounts by class |
| **SUTA before and after the wage base** | Some quotes show the unemployment rate before and after the cap, some do not | Totals differ for the same employer |
| **Fully loaded**, **first-year comparable cost** | Annual admin fee + benefits + comp + other recurring + net one-time charges | The number buyers are told to compare |
| **Apples to apples** | Same headcount, payroll, benefits and service needs in every quote | Quotes differ mostly because the *inputs* differ: GNA's example is two 75-person firms getting different quotes from one PEO because one is part-time and lower paid |
| **Illustrative**, **subject to underwriting** | Not a firm offer | The sample proposals use both phrases |
| **BOR** | Broker of record letter | ExtensisHR and PrestigePEO do not accept them (earlier note) |
| **Renewal** | The next year's price | Where PEO health costs move; buyers are told to ask about it and the exit terms before price |

Not found: any first-hand broker or buyer discussion (a search for Reddit threads returned none). Everything above is guides and vendor blogs.

## 4. What the quotes look like

**FrankCrum's two sample proposals (Read).** Both are templates: "Proposal For: <<Client Name>>", landscape, a form field for the client name.

- The **Mini Proposal** is a capabilities brochure: what a PEO is, what employees get, HR, payroll and tax, workers' comp and risk, benefits and customer support in a grid, EPLI, then a **fee schedule for optional services** (background check $25, stop payment $35, benefits deduction management $50 a month, 1094/1095 processing $2,000 a year for the first FEIN, a loss run free once a year then $30, waiver of subrogation $300, and so on), then a contact page.
- The **Full Proposal** is the same, longer: company history, workers' comp ("no down payment, pay-as-you-go, no year-end audit"), HR, technology, benefits carriers, payroll, cyber, time and attendance, staffing, onboarding. Its health page says "All groups are subject to underwriting" and "Minimum participation and employer contribution requirements apply."
- **Neither has an employer-specific price in its text.** No admin fee for this employer, no comp rate by class code, no SUTA, no health rates. The text I extracted holds none, but the Full Proposal is 9 MB of mostly images, so a priced page may exist that text extraction did not see. *Inference:* the priced part of a PEO proposal probably travels separately from the brochure, which would be one more reason brokers rebuild comparison sheets by hand.

**One 2017 sample layout (Search extract, not opened):** state, class code, employee payroll, rate, total program cost, then "Sales Proposal Expires: 30 Days" and the total number of employees. That is the only validity period any source gave.

**Four shapes, then,** that a comparison has to take in:

| Shape | Looks like | Comparable only after |
|---|---|---|
| Bundled | One rate per $100 of payroll | Asking what it includes |
| Unbundled PEPM | Per-employee fee, plus comp by class code, plus tax, plus health rates by tier | Converting the fee to an effective % of payroll; adding comp and benefits |
| Unbundled % of payroll | Percentage fee, plus the same | Converting to PEPM |
| Brochure plus fee schedule | Capabilities, optional fees, pricing elsewhere | Getting the price page |

## 5. What this means for the quote record and the comparison (Epic 5)

The stories today record **one figure**: "admin fee and its basis, one-off fees, proposed start, expiry and a note" (CRM-Q3.3), and the comparison is one column per PEO with the same rows and "Not quoted, never zero" (CRM-Q4.2). That is the right shape and too few rows. *Recommendation:* the quote holds the lines the buyer guides say to compare, each with how it is charged:

1. **Admin fee:** amount, basis (per employee per month, % of payroll, or bundled per $100), minimums, tiers.
2. **Workers' comp:** rate per $100 by class code and state, mod applied, how it is billed (pay-as-you-go, deposit, year-end audit).
3. **Unemployment tax:** whether the PEO's rate or the client's, and whether it stops at the wage base.
4. **Health:** plans, rate by tier, employer contribution assumed, participation and enrolment minimums, funding type, renewal terms.
5. **One-off and optional fees:** setup, termination, the à la carte schedule.
6. **Terms:** valid until, contract term, exit, what is excluded, "subject to underwriting".
7. **Two computed rows, shown for every quote:** effective cost per employee per month, and effective % of payroll, plus a first-year comparable cost. This is what makes PEPM and % of payroll comparable.
8. **A label that is never blurred:** estimate, proposal or declined (earlier note, 5.4).

**The neutral packet is what makes the comparison honest.** GNA's point is that quotes differ because the inputs differ. When every PEO prices the same certified packet, differences between them are the PEOs', not the inputs'. The comparison should say so ("all quotes priced on packet version 3, certified 12 Dec").

**The baseline is already half in the intake.** The employer's real question is "versus what I pay now". The intake holds current WC premium (`wc_annual_premium`), health rates and rate history, renewal rates, and payroll from the census. A "what you pay today" column, computed from the intake and shown before any quote returns, gives every PEO column something to be read against. *Inference.*

## 6. The sign-up today, from the code (Repo)

1. Landing page promises "About 15–20 minutes · Start as a guest · PEO-neutral · You approve every answer". Both calls to action say "Start chatting →" (`LandingPage.tsx`).
2. `/start` opens an anonymous guest session, with a Turnstile challenge when configured (`RequireAuth.tsx`).
3. A full-page **"Before you start"** consent screen with several sections and a checkbox, before anything else can be typed (`IntakeConsentGate.tsx`). The database also refuses a new intake or document without the agreement.
4. The workspace: Lenore's chat and voice on one side and **ten numbered tabs** on the other: Upload, Company, Payroll, Benefits, Workers' comp, Your Team, Dependents, Review, PEO Match, Certify & sign (`LiveWorkspace.tsx`).
5. Email verification only at certification; the employer then names the PEOs and takes the packet to send themselves.

`docs/GO_TO_MARKET.md` already expects the largest drop-off where the employer is asked for the census and does not have it to hand. The landing page leads with chatting; the file the employer needs is behind a tab.

## 7. What the PEO view suggests we change

*All inference, from sections 2 to 4. Each is a choice to make, not a finding.*

1. **Ask in three tiers, the way PEOs quote.** PrestigePEO quotes a programme without loss runs and says so ("illustrative"). Do the same:
   - **Ballpark** (a minute): name, states, headcount, industry, rough payroll, in a PEO now. This is the set the schema already ranks first (company name, states, pay frequency).
   - **Quotable:** census, health invoice and plan summaries, comp declarations page, loss runs, SUTA notices.
   - **Bindable:** the ACORD questions, owners, handbook, PTO and the rest. Ask these after a quote is wanted, or let the PEO's own gaps (requirement profiles) ask them.
2. **Lead with the five or six documents, and chat for the gaps.** EPIC's checklist is that list. Tell people on the first screen what to bring, then offer "drop them here". Chat then fills what the documents did not. This attacks the census drop-off directly.
3. **Move the consent wall to where it matters.** A legal screen before the first keystroke is the single largest ask before any value. A short plain notice up front, the full agreement when the first employee data or document is added, is the same protection. It needs counsel and a database change (the refusal rule), so it is a decision, not a tweak.
4. **Collapse ten tabs into what the employer would call them:** your company, your people, what you have today, what you'd like, then review and sign. The ten tabs mirror the underwriter's packet. Keep them as the packet's layout and the broker's view.
5. **Give the reward early.** "These PEOs would look at you, these would not, and why" (the earlier note's appetite-before-price) can appear after the ballpark, before the long part. Today "PEO Match" is tab nine.
6. **Say it in their words.** The workspace labels include "Funding Lead Time", "Accrual Method", "Experience mod", "NAICS Code", "Nonexempt / Exempt". Owners do not know these; the PEO desk does. Plain labels, and "find this on your workers' comp declarations page", cost nothing.
7. **Show the baseline.** The "what you pay today" panel in section 5, filling in as answers arrive, is a reason to keep going.

## 8. Two audiences, one intake

| | Employer (the PEO's client) | Broker or agent |
|---|---|---|
| **Does this** | Once, rarely, with high stakes and low familiarity | Weekly, many employers, wants speed and reuse |
| **Wants to know** | Is a PEO worth it? What will it cost against today? Who will take me? | Which of my employers is ready, which PEOs fit, who has answered |
| **What hurts** | Jargon, documents they cannot find, a legal wall, no visible reward | Retyping, chasing the employer, comparing by hand |
| **Front door** | Guest intake, ballpark first (above) | New quote: the broker enters or uploads what they hold, invites the employer to finish and certify (CRM-Q2.2, Q2.3 already say this) |
| **Their answer** | The comparison against today, and the certification that is theirs | The comparison, the pipeline, the registration record |

The simplification belongs in the shared core (the three tiers, documents first, plain labels). The two front doors differ only in who types. The certification stays the employer's in both (CRM-Q2.3).

**One open decision decides how much the employer sees.** The stories leave "Email it to the contact" on the comparison to QP-D2, and the earlier note lists D9 and D44 ("the prospect never sees a quote") and licensing as counsel's questions. If the employer never sees a comparison, the employer's reward in section 7 is limited to appetite and a baseline. If they can, the product answers the question they came with.

## 9. What this does not establish

- No real priced PEO proposal was read. FrankCrum's templates carry no employer-specific price in their extracted text. A priced proposal from a broker would change section 4 more than anything else.
- The EPIC checklist is one page for a broker moving a client into a PEO; it is not a quoting standard.
- The buyer-side language comes from guides and vendor blogs. Brokers' own words (interview, forum) are not in this note. The three planned broker interviews should ask: "show me the last two proposals you compared, and the sheet you built."
- TriNet's pricing page is titled "Get Your Pricing in 3 Easy Steps"; I have not read what the steps ask. It is the nearest thing to a PEO's own sign-up and worth reading, as are Justworks' published price list and instant health quote.
- Nothing here tests the tiers with employers. Section 7 is a hypothesis for the five underwriter and three broker conversations, plus a few employers who have just been through a PEO search.

## Sources

- FrankCrum sample proposals (Read): [Mini Proposal](https://blog.frankcrum.com/hubfs/2023%20RESOURCES%20FOLDER/PEO/Just%20for%20Full%20Proposal%20and%20Training%20Guides/Mini%20Proposal_PDF.pdf), [Full Proposal](https://blog.frankcrum.com/hubfs/2023%20RESOURCES%20FOLDER/PEO/Just%20for%20Full%20Proposal%20and%20Training%20Guides/Full%20Proposal_PDF.pdf)
- EPIC PEO checklist (Read): [EPIC PEO Checklist](https://www.epicbrokers.com/wp-content/uploads/2022/06/EPIC-PEO-Checklist-20210223.pdf)
- Search extracts: [StaffMarket, quote types](https://www.staffmarket.com/peo-pricing/types), [StaffMarket, workers' comp](https://www.staffmarket.com/peo-pricing/work-comp), [GNA Partners, why quotes vary](https://www.gnapartners.com/resources/articles/why-peo-quotes-vary), [Connecteam, comparing quotes](https://connecteam.com/peo/e-compare-peo-quotes/), [Connecteam, cost](https://connecteam.com/peo/e-peo-cost-pricing/), [ADP, cost of a PEO](https://www.adp.com/resources/articles-and-insights/articles/p/peo-what-is-the-cost-of-a-peo), [PEOcompare, 5 things in a quote](https://www.peocompare.com/5-things-to-look-for-in-a-peo-quote/), [TriNet pricing](https://www.trinet.com/peo/pricing)
