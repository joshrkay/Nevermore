# Nevermore from first principles: how PEOs really decide, and what we can know before they do

| | |
|---|---|
| **Date** | 2026-12-12 |
| **Question** | Starting from scratch: how do PEOs underwrite and price, what information can we get (from the employer, from public data, from the market), and how should the product's flows change to use it? |
| **Status** | Research and recommendations for the founder to challenge. Nothing here is decided |
| **Builds on** | `2026-11-10-peo-quoting-platform.md` (what PEOs ask brokers for, how submissions travel), `2026-11-10-peo-data-sources.md`, `../PEOLENS_GAP_ANALYSIS.md`, `../GO_TO_MARKET.md` |
| **Source notes** | `2026-12-12-peo-underwriting.md`, `2026-12-12-peo-public-data.md`, `2026-12-12-peo-landscape.md` (this folder), each with a URL and an Observed or Inference mark per claim |

**How far to trust this.**

- **Sources.** The three source notes were gathered by web research on 2026-12-12. Unlike November's research, most
  pages could be opened this time.
- **Checked a second time.** I re-checked the claims this document leans on hardest:
  - The Form 5500 client lists: the DOL files were downloaded and joined. The PEO plan-type code was confirmed by
    which sponsors file under it, and the top ones are ADP TotalSource, TriNet, Justworks, Oasis and Vensure.
  - PrestigePEO's underwriting rules: read in the deck itself.
  - Paychex's submission minimums: read in its Channel Partner Agreement.
  - Entravia's pricing: read on its pricing page.
  - Insperity's "favorable employer risk evaluation" before a bid: read in its FY2025 10-K.
- **Not re-checked.** Insperity's gross profit per worksite employee ($285 to $242) was not found in the part of
  the 10-K that was read. Treat it as unverified.
- **Labels.** **Fact** means it was read in a cited source or in the repo. **Inference** means reasoning from facts.
  **Recommendation** means a choice we would make.

---

## 1. The short version

1. **A PEO's price is mostly a bet on risk, not a fee for service.**
   - The administrative fee is the visible part. The margin is in the spread on health, workers' comp and
     unemployment tax.
   - The PEO carries real risk on those components:
     - Insperity pays the first $1M per health claimant and the first $1.5M per workers' comp occurrence.
     - TriNet's insurance costs reached about 90% of its insurance revenue in 2025.
   - So the decision that matters is whether the PEO will take this group, and into which pool or programme. The
     admin fee is mostly what it charges once it has said yes.
2. **Underwriting is two gates, then a price.**
   - **Gate 1, the company.** Insperity runs an "employer risk analysis" before any bid: industry (it avoids certain
     NAICS codes), safety and comp, unemployment history, stability, group medical, HR practices.
   - **Gate 2, the pools.** Health places the group in or out of the master plan. Workers' comp places it in a
     programme: large-deductible, guaranteed cost, or carved out.
   - Much of both gates is rules written down:
     - Paychex: 10+ full-time employees, workers' comp manual rate ≤ $4.50, experience mod ≤ 1.2, 55% health
       participation.
     - PrestigePEO: mod < 1.10 for large-deductible, < 1.25 for guaranteed cost, carve-out above that.
3. **The single biggest hidden decider is a few expensive people.**
   - In one 26,000-member PEO plan, the top 2% of members drove nearly 50% of claims.
   - PEOs score each group with census plus prescription and claims data (Milliman's Curv, Gradient AI's SAIL). A
     specialty drug user needs roughly 11 eligible employees per $25,000 of forecast cost to absorb, against a
     typical PEO client of 25 to 35. Their guidance: "we shouldn't override declines."
   - **We should not try to replicate this.** It is health data about individuals. We can capture the legal
     proxies: the incumbent renewal increase, whether the plan is experience rated, participation, tier mix.
4. **Public data is far richer than we assumed.** The free DOL Form 5500 files show, by name and EIN:
   - Which small employers are in which PEO: 47,000+ employers across 412 PEO 401(k) plans in the 2024 files.
   - Each large PEO's health carrier, covered lives and premium.
   - Workers' comp loss costs by class code are public in many states, so a comp premium can be estimated.
   - Free sources also exist for unemployment wage bases and new-employer rates, injury rates and premium
     benchmarks.
5. **Competition has arrived at our exact position.** Entravia (broker-facing, $2.6M seed, claims 50+ PEOs live)
   does messy-file intake, one submission to many PEOs and side-by-side comparison. Brokers place free through its
   general agency, or pay $500/month and keep their own commission.
   - Our defensible ground is not "send to many PEOs and compare". It is:
     - certified, provenance-tracked data;
     - a conversational intake;
     - comparison line by line, including several files per quote;
     - and, from this research, **knowing before the PEO does** what it will say.
6. **The market is moving our way.**
   - 2026 small-group renewals are the worst in 15 years. PEOs are declining more groups, and renewal increases of
     30%+ are reported.
   - PEO medical now has real alternatives: ICHRA adoption roughly doubled to about 12,700 employers. Level-funded
     plans have instant-quote APIs (Angle Health, via Ideon).
   - Employers re-shop, and they need a neutral view across PEO and non-PEO options.

---

## 2. How a PEO actually decides (fact, from `2026-12-12-peo-underwriting.md`)

| Component | What drives the decision and the price | Who carries the risk | What we hold today |
|---|---|---|---|
| **Company review** | NAICS and operations, safety, unemployment history, financial stability, HR practices, group medical summary | The PEO, which refuses whole industries | Industry as free text, a description of operations |
| **Health** | Member census (date of birth, gender, home ZIP, tier, **waiver codes**), current plan and rates, **incumbent renewal** (40%+ is a red flag), loss ratio if known (125%+ is a red flag), employee-level invoice, a morbidity score from Rx and claims vendors, participation (≥ 50–55%) | The PEO, up to its stop-loss attachment ($500k–$1M per claimant) | Census with date of birth, ZIP, tier; carrier, renewal date; a free-text rate history |
| **Workers' comp** | Class code per person (from title, location, remote status), payroll by class and state, **experience mod**, **3 years of currently valued loss runs** (without them the quote is "illustrative"), hazard group | The PEO, up to its deductible ($1M–$1.5M per occurrence) | One carrier, one premium, one mod, a class code per person |
| **Unemployment tax** | The state rate notice; whether the state lets the PEO report under its own account | The PEO, where it reports under its own account, which can mean margin or loss. Justworks says its charges "can be higher or lower than a customer could obtain alone" | Nothing per state |
| **Admin fee** | Headcount, services, competition | No risk | Recorded on the quote |

Two more facts change how we should treat a quote:

- **Most first quotes are not firm.**
  - FrankCrum's quotes without full data are "preliminary … not fully underwritten" and expire in 15 days.
  - A comp quote without loss runs is illustrative.
  - A Paychex group under 10 eligibles gets extra underwriting.
- **Renewals reprice hard.**
  - TriNet's renewals needed "trend-plus" increases, with some clients above 30%. Its retention fell to about 80%,
    and price is the top reason clients leave. Insperity's retention is 81–84%.
  - Reviews describe a low first year and a large second.

**Inference.** A comparison of first-year quotes alone is the comparison PEOs want brokers to make. The one that
protects the employer is first year plus how firm the quote is, plus how that PEO's pool is likely to renew.

---

## 3. What we can know, and from where (fact, from `2026-12-12-peo-public-data.md`)

| Source | What it gives | Access | How Nevermore could use it |
|---|---|---|---|
| **Form 5500 Schedule MEP, Part II** | Every employer in a PEO's 401(k) plan, by name and EIN, with its share of contributions. 2024 client counts by sponsor: ADP TotalSource 7,634, TriNet 6,928 (plus 1,941 in a second plan), Justworks 5,846, Oasis 3,097, Vensure 1,706, G&A 1,582, CoAdvantage 1,539 | Free bulk CSV, refreshed monthly | Pre-fill "current PEO" from the EIN. Count each PEO's clients by state and industry. Find employers likely to re-shop (see 4.6) |
| **Form 5500 Schedule A** | For each insurance contract: carrier, persons covered, premium, broker commissions; claims and retention when experience rated. A PEO's master health plan shows here (e.g. Justworks with Aetna, about 179k covered, $1.43B premium) | Free bulk CSV | Which carrier backs each PEO's plan, premium per covered life and its trend by year. That is a public renewal-pressure signal per PEO. For employers with about 100+ enrollees, the incumbent carrier, premium and broker |
| **State workers' comp loss costs** | Advisory loss cost per class code, in public rate filings | Free in many states | Estimate a comp premium (payroll ÷ 100 × loss cost × multiplier × mod) before any PEO answers. Check a PEO's comp rates against the market |
| **Workers' comp coverage lookups** | Current carrier and policy (NCCI's coverage check, NY, PA, IL, ID). Florida flags PEO policies | Free lookups, with terms of use | Verify the intake's carrier. Detect an existing PEO |
| **Experience mods** | California (WCIRB Connect, for licensed agents; bulk files $2.5k–$12.5k a year), Pennsylvania (with written authorization). No public lookup in NCCI states | Licensed or with consent | Ask for the employer's mod worksheet with consent. In CA, verify as a licensed agent |
| **OSHA injury data (ITA 300A)** | Per establishment: EIN, NAICS, headcount, hours, injury counts. Mostly sites with 250+ employees, or 20–249 in high-hazard industries | Free CSV | Verify headcount and NAICS. Show injury rates against the industry's (BLS), as context, never as a "dangerous" label (OSHA's own warning) |
| **Unemployment tax tables** | New-employer rates and wage bases by state (DOL report, state notices) | Free; 2027 figures land November 2026 to January 2027 | Price the unemployment line ourselves and check a PEO's |
| **Benchmarks** | MEPS-IC premiums by state and firm size, KFF survey, BLS wages by county and industry, BLS injury rates | Free | Is this employer's current cost high or low, before any quote |
| **PEO registries** | IRS CPEO list (about 120 entities), Texas and Florida licence CSVs, other state lists, ESAC | Free | Flag a quoting PEO not licensed in the employer's state. Build the PEO catalog |
| **Identity** | Secretary of State registries, OpenCorporates (licence terms), SAM.gov (federal contractors only), PPP data (2020–21) | Free or licensed | Check the legal name and entity type. **Do not scrape LinkedIn** (hiQ v. LinkedIn) |

**Limits that matter:**

- Fully insured health plans under 100 participants don't file a 5500, so for most of our employers it shows only
  the 401(k).
- Employers in a PEO but not in its 401(k) don't appear in the MEP data.
- The 2024 files keep filling in through late 2026.
- Census data is health-sensitive: never enrich it with outside data about individual employees.

---

## 4. The flows, rethought

Today's flow is: intake → certify → send → quotes → compare. It treats the PEO as the first place anyone learns
anything. From first principles, the employer's real questions come in this order:

1. Who will take me?
2. Roughly what will it cost?
3. What is the firm price?
4. What will it cost next year?

Each step below answers one of them, cheapest first.

### 4.1 Know them before they type (new)

- **From the legal name or EIN**, before the intake starts:
  - Look up the current PEO (Schedule MEP).
  - Look up the incumbent carrier and broker if the plan is large enough (Schedule A).
  - Confirm the comp carrier (coverage lookup), NAICS and headcount (OSHA where filed), and entity status (state
    registry).
- **Lenore then confirms instead of asking:** "It looks like you're with TriNet today, is that right?"
- Every answer filled this way keeps a provenance source of its own ("public record: Form 5500, 2024"), and the
  prospect still confirms it.

### 4.2 Who will take you, in minutes (the appetite check, a sharper version of what is specced)

- The requirement profiles (built, ADR 0010) gain **appetite rules** in the form PEOs actually publish:
  - minimum full-time employees;
  - maximum workers' comp manual rate, from the class codes and state loss costs;
  - maximum experience mod;
  - minimum participation;
  - refused NAICS codes;
  - states.
- With 6 or 7 answers (headcount, states, NAICS, class codes, mod, participation, incumbent renewal), the product
  says, per PEO, before any submission:
  - **likely to quote**;
  - **likely to quote with conditions** (for example, a carve-out of comp);
  - **likely to decline, and why**.
- This is the step P&C platforms put first, and it needs no PEO's cooperation.
- It also spares the employer and the PEO a decline that costs everyone a week.

### 4.3 Collect what drives the price, documents first

- Ask for the documents that answer many questions at once, and read them with the extraction already built:
  - the incumbent renewal;
  - the employee-level invoice;
  - 3 years of currently valued loss runs;
  - the mod worksheet;
  - each state's unemployment rate notice;
  - the payroll register.
- Add the fields the research shows decide the price and we don't hold:
  - waiver codes and reasons;
  - the incumbent renewal increase as a number;
  - whether the plan is experience rated;
  - payroll by class code by state (computable from the census);
  - remote and travel status per person;
  - unemployment rate per state.
- **Do not collect individual health conditions or prescriptions.** Where a PEO requires a group health
  questionnaire, it goes from the employer to that PEO under its own terms, not through our data store.

### 4.4 An indicative range before the PEOs answer (new)

- Two of the four cost areas can be estimated from public tables:
  - **Workers' comp:** loss cost × multiplier × mod.
  - **Unemployment tax:** the state rate and wage base.
- The admin fee has known ranges. Health cannot be estimated responsibly; show the current cost and the benchmark
  instead.
- Every figure is labelled **estimate**, never a quote. This gives the broker a reasonableness check on every
  proposal that comes back: "This PEO's comp rates are 40% above the state loss costs for your classes."

### 4.5 Quotes: say how firm they are

- A quote gets a **firmness**:
  - **indication** (no census or loss runs);
  - **preliminary** (FrankCrum's word, with its expiry);
  - **fully underwritten**.
- It also gets the **comp programme** (large-deductible, guaranteed cost, carve-out) and the **health route** (PEO
  master plan, open market, level-funded, ICHRA).
- "What would firm this up" is the list of items that PEO's profile still needs.
- The comparison already marks estimate against firm offer. This deepens it.

### 4.6 Compare the next three years, not the first (extends the projections in the gap analysis)

- The comparison (built, with annual totals) gains a renewal view per PEO, from public data:
  - premium per covered life in that PEO's master plan, year over year (Schedule A);
  - the PEO's own disclosed renewal pressure (10-Ks);
  - its retention.
- Shown as context, never as a prediction of this employer's renewal.
- It also shows **non-PEO alternatives** on the same lines: payroll or ASO plus level-funded medical or ICHRA, where
  an instant-quote API exists.

### 4.7 After the placement: the renewal loop (new emphasis)

- Retention is about 80% and renewals reprice hard, so an employer placed this year is a re-shop in one or two
  years.
- The CRM's renewals (built) become a trigger. Sixty to ninety days before the PEO renewal, the product asks for the
  renewal notice, reads it and runs the comparison again from the certified data already held.
- This is where the certified, versioned intake pays back: the second shopping takes minutes.

---

## 5. Where this leaves us against the market (fact, from `2026-12-12-peo-landscape.md`, and inference)

| Who | What they do | How they get PEO prices | Model |
|---|---|---|---|
| **Entravia** | Broker-facing. Messy-file intake that flags census and payroll mismatches; one submission to 50+ PEOs; side-by-side with the current plan; Excel export; flows into onboarding | Through its own PEO general agency, or the broker's appointments | Free via the agency, or $500/month (3 seats) and the broker keeps 100% |
| **Zeyrax** (Broker Quoter) | AI intake and proposal generation for brokers, GAs and PEOs | Not shown | Not shown |
| **Vyral** | Employer-facing. "Instant" quotes are AI estimates; firm rates need a call | Claims 40+ PEOs | Presumably commission |
| **PEO Marketplace** | Employer-facing, pre-launch: standardised proposals, contract review, e-sign | Claims 40+ PEOs | Paid by the chosen PEO |
| **GA PEO desks** (Word & Brown, Warner Pacific, NFP) | The same work by hand | Appointments | Commission. **A channel as much as a rival** |

- **No PEO publishes a submission API.** Every "40–50 PEOs live" claim is a general agency or partner relationship
  plus a manual handoff.
- Broker pay is typically a lifetime share of the admin fee (one source says 15–20%).
- Registration rules vary. Paychex is first-in with a 6-month lock. Justworks credits only through its own partner
  tool. Extensis and PrestigePEO refuse broker-of-record letters. The registration record (built) matters for that.

**Inference: the moat is knowledge, not plumbing.** Sending and comparing are being commoditised. What nobody shown
here does:

- certify the data with provenance;
- tell the employer who will decline before submitting;
- check each PEO's figures against public tables;
- show renewal risk by PEO.

All four come from the data in section 3 and the rules in section 2.

**The general agency question.** Entravia's model shows a broker without appointments still needs a way to place
business. Nevermore either:

- becomes, or partners with, a PEO general agency so a small broker can place through us; or
- serves only brokers with their own appointments.

This is a business decision with licensing consequences. It belongs with `LEGAL_REVIEW.md` questions 1 and 2.

---

## 6. What to do, in order (recommendation)

| # | What | Why first | Size |
|---|---|---|---|
| 1 | **Appetite rules in the requirement profiles**, and a per-PEO "likely to quote / conditions / decline, and why" from 6 or 7 answers | Highest value for the least data. Paychex and PrestigePEO publish rules of exactly this shape | Medium: profile schema, a pure evaluator, one screen |
| 2 | **The price-driver fields and documents** (4.3): waiver codes, renewal increase, experience-rated flag, payroll by class by state, unemployment rate per state, loss runs as structured years | Every PEO's underwriter asks for these; without them quotes stay preliminary | Medium: intake schema v4, extraction, Lenore prompts |
| 3 | **Form 5500 lookup by EIN** (current PEO, 401(k) participants) and **PEO market map** (clients by PEO, state, industry) | Free data nobody in section 5 uses. Pre-fills the intake and gives brokers a prospect view | Small to medium: monthly import job, two tables, one lookup |
| 4 | **Quote firmness, comp programme and health route** on the quote (4.5) | Makes the comparison honest about what is and isn't a price | Small: columns, form, comparison rows |
| 5 | **Workers' comp and unemployment estimates from public tables** (4.4) | A reasonableness check on every proposal | Medium: loss-cost tables for the first states, wage-base table, refreshed yearly |
| 6 | **The renewal loop** (4.7) | Turns one placement into repeat business; uses what is built | Small: a trigger on the existing renewal dates |
| 7 | **Renewal view and non-PEO alternatives** in the comparison (4.6) | Differentiates against Entravia; needs 3 and a level-funded or ICHRA partner | Large |

**Decisions needed before building:**

- **Data from public records.**
  - Is the founder comfortable pre-filling the intake from them?
  - Is the founder comfortable showing a broker which employers are in which PEO, for prospecting?
  - The data is public under ERISA. Outreach still has to follow do-not-call, anti-spam and producer rules.
  - The data-handling commitments (`DATA_HANDLING.md`) and the privacy policy need a line about public-record
    sources.
- **The general agency question** in section 5.
- **Health-sensitive data.** Confirm the line in 4.3: no individual health conditions or prescriptions held by
  Nevermore.

---

## 7. What would change this

- **A PEO that publishes an API or a rule-based price.** Then 4.4 becomes a real quote for that PEO.
- **The verification step not yet done for health.** We have no data on how often an appetite prediction matches a
  PEO's actual answer. The first 20 submissions should record both, to measure it.
- **Broker interviews.** Everything about Entravia is from its own site; one conversation with a broker who has used
  it would sharpen section 5.
- **State rules on unemployment tax for PEOs.** The 36/17 split of states is from a 2008 DOL report and needs
  refreshing before 4.4 is built for that line.
