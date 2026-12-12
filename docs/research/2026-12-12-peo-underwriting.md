# How a PEO underwrites and prices a prospect (behind the sales rep)

Research date: 2026-12-12. Each claim is marked **Observed** (with URL) or **Inference**. "Unverified" means the claim comes only from a search-engine summary; I did not open the primary text.

## 0. The model in one paragraph (Inference, built from the sources below)

A PEO quote has two parts that are priced differently.

- **Pass-through risk components.** These are health benefits, workers' comp (WC) and state unemployment (SUTA). The PEO carries real insurance risk on all three, through deductible layers it retains on master policies. The PEO forecasts the prospect's expected cost for each one and adds a load.
- **The service fee.** This is the "admin fee" or professional service fee, as a percentage of payroll or as a dollar amount per employee per month (PEPM).

The PEO's gross profit is the service fee plus the spread on each risk component. That spread is often the larger part, which is why the risk components are underwritten. Two separate decisions are made:

1. A **client-risk accept or decline** on the whole company: industry (NAICS), WC class and loss history, unemployment history, financial stability, HR practices.
2. A **health-pool accept, decline or rate-up**: census demographics plus a predictive morbidity score built from prescription and claims data, plus any incumbent renewal or claims.

Health is the volatile one. WC is a smaller cost but a frequent reason a prospect is declined or carved out. SUTA is mostly a mechanical rate that is set by each state's rules.

---

## 1. Health

### 1.1 Plan structures used by PEOs

- **Insperity: partially self-funded inside a fully insured contract (Observed).** About 87% of participants are on a UnitedHealthcare contract. Insperity "retain[s] an obligation to United to fund the cost of the plan." It accounts for the plan under a "partially self-funded insurance accounting model": plan costs (claims, taxes, admin fees) are set against premiums, producing a surplus asset or a deficit liability. From 2020 to 2025 its responsibility was capped at the first **$1M of paid claims per claimant per year**. From 2026 it may elect a **$500k, $750k or $1M** cap each year. The contract requires a **$9.0M** accumulated cash surplus, and plan costs exceeded net premiums by **$23.5M** at the end of 2023.
  - FY2023 10-K: https://www.sec.gov/Archives/edgar/data/1000753/000100075324000012/nsp-20231231.htm
  - FY2025 10-K: https://www.sec.gov/Archives/edgar/data/1000753/000100075326000011/nsp-20251231.htm
- **TriNet: mostly risk-based policies (Observed).** It uses both "fully insured risk-based" and "fully insured guaranteed-cost" policies. Risk-based policies were the majority of plans and claims paid in 2024. Under them TriNet reimburses carriers for claims inside a **per-person deductible layer**, up to an aggregate limit. Under guaranteed-cost policies the carrier sets the premium and TriNet carries no deductible, but carrier pricing "may lead to uncompetitive fees."
  - https://www.sec.gov/Archives/edgar/data/937098/000093709825000016/tnet-20241231.htm
- **ADP TotalSource: benefits passed through at zero margin (Observed).** ADP reports benefits as "**PEO zero-margin benefits pass-throughs**": **$4.29B** in FY2025, out of $6.69B of PEO revenue. ADP says it does "retain risk and acts as a principal" on benefits, WC and SUTA fees. Its PEO margin therefore comes from the admin fee, which "includes ... fees for workers' compensation and state unemployment taxes."
  - https://s205.q4cdn.com/887941133/files/doc_financials/2025/q4/ADP-FY25-10-K.pdf
- **Justworks (S-1, 2021) (Observed).** It offered "national health insurance from three major carriers." From November 2021 it took "risk-based dental, vision, and short-term disability" policies, assuming the risk of variability in claims.
  - https://www.sec.gov/Archives/edgar/data/1623414/000162828021025176/justworkss-1.htm
- **FrankCrum: four benefit routes (Observed).** The FrankCrum intake form offers: its master health program, client-sponsored open-market plans, self-funded or level-funded plans, and ICHRA.
  - https://www.frankcrum.com/hubfs/2023%20RESOURCES%20FOLDER/Benefits/Forms/PEO_Health_Underwriting_Checklist.pdf
- **NAPEO's position (Observed).** NAPEO told Maryland regulators that "most PEOs do not sponsor self-funded group plans." It said most sponsor "fully insured group health plans ... underwritten and guaranteed by licensed and regulated health carriers." **Inference:** in practice the large PEOs hold "fully insured" contracts with large per-claimant deductibles, so economically they are partly self-funded.
  - Maryland Insurance Administration PEO Study (Jan 2025): https://insurance.maryland.gov/Consumer/Appeals%20and%20Grievances%20Reports/Professional-Employer-Organizations-Study.pdf
- **MEWA status (Observed).** DOL treats a PEO plan covering employees of two or more client employers as a **MEWA** under ERISA §3(40). Consequences:
  - State insurance law can apply to it: reserve and contribution standards if fully insured, broader rules if not.
  - The PEO must file Form M-1.
  - The ERISA plan usually sits at the client-employer level.
  - Source: Brown & Brown, citing the DOL MEWA guide (2022): https://www.bbrown.com/wp-content/uploads/2024/01/PEOs-and-Benefit-Plan-Compliance-Brown-Brown_WEB.pdf
  - NAPEO argues a single fully insured PEO plan is *not* a MEWA (MIA study, above).
- **State treatment varies (Observed).**
  - Texas treats PEO plans as single-employer plans and has rules for self-funded PEO plans.
  - Virginia requires PEO MEWAs to register if fully insured and to be licensed if self-funded.
  - Maryland applies small-group rules to any plan covering a Maryland small employer, including PEO plans (SB 387, 2018).
  - Source: MIA study, pp. 18–19.

### 1.2 Why PEOs can underwrite small groups at all: the rating regime

- **Small group vs large group (Observed).** ACA small-group plans (50 or fewer employees in most states) are guaranteed issue and renewal, and may rate only on age, tobacco, family size and geography. Large-group plans are "generally experience rated." Source: MIA study, pp. 7–8.
- **Why the PEO master contract matters (Inference).** The PEO's master contract is a large-group contract covering the PEO's whole block. That lets the PEO choose which clients it lets into the pool and charge different rates by client risk. This is the "cherry-picking" or adverse-selection concern that led Maryland to bar it (MIA study, pp. 9, 25–28).
- **What Maryland's PEO survey found (Observed).** PEO minimums for health-plan participation were:
  - "between two and ten full-time employees,"
  - "enrollment of at least **50%**,"
  - with some PEOs requiring the employer to pay a set percentage of the lowest-cost employee-only premium.
  - Source: MIA study, p. 17.

### 1.3 Rating inputs and process

**What goes in the census (Observed, FrankCrum checklist):**

- Census at the member level, including enrolling dependents: name, date of birth, gender, home zip, and coverage tier (EE, EE+Spouse, EE+Child(ren), Family).
- Waiver codes: "WO" waiving, "WP" in waiting period, "NE" not eligible, "RC" refusing.
- Current plan designs and rates.
- Renewal date, rates and plan designs. A renewal is required to firm a quote if the effective date is within 60 days of renewal.
- A detailed invoice at employee level, or a benefits register if the group is currently with a PEO.
- For open-market quotes: a Group Health Questionnaire (GHQ), FEIN and SIC code.

**How FrankCrum treats incomplete data (Observed, same source):**

- Without all of the above, a quote is "**preliminary ... not fully underwritten, and expires after 15 days**."
- Groups of **200+** employees need leadership review.
- FrankCrum may "amend or rescind the proposal" if the data proves inaccurate or changes before enrollment.

**What modifies the demographic rate (Observed, PrestigePEO VP of Underwriting webinar, June 2025):** https://prestigepeo.com/wp-content/uploads/2025/06/PrestigePEO-Presents-PEO-Underwriting-and-Risks.pdf

- "Forecasted morbidity scores (**SAIL/Curv**) (e.g. 1.25)."
- Underlying conditions and Rx, from SAIL, Curv, personal health questionnaires (PHQs) or GHQs.
- High incumbent renewals, if the group is experience rated (e.g. 40%).
- High loss ratios, if claims are available (e.g. 125%).
- Region-specific per-member-per-month (PMPM) cost.

**Concentration of cost (Observed, same webinar):**

- In a 26,000-member PEO plan, the top 2% of members drove about 50% of claims.
- Large claims occur in about 1 in 40 members.
- Specialty Rx (autoimmune drugs such as Humira, Skyrizi, Stelara) runs **$100k+ per member per year**.

**The group-size rule of thumb (Observed, same webinar):**

- "We need roughly **11 eligible ee's for every $25,000** in forecasted expense."
- So a $75k drug requires about 33 eligibles, and a $150k drug about 66.
- "Average PEO client size is **25-35 eligibles**."
- **Inference:** this is the core reason a 10-person group carrying one specialty-drug user is declined or rated up.

**Results by client group (Observed, same webinar):**

- Target medical loss ratio (MLR) is 75% or better.
- 15% of groups ran at **125%+ MLR** and made up 50% of claims.
- The webinar's guidance was "we shouldn't override declines."

**Results by client size, premium PMPM and MLR (Observed, same webinar):**

| Employees | Premium PMPM | MLR |
|---|---|---|
| 1–9 | $1,017 | 81% |
| 10–24 | $957 | 88% |
| 25–49 | $924 | 93% |
| 50–99 | $918 | 91% |
| 100+ | $901 | 97% |

"Smaller groups were willing to pay a higher premium."

**Predictive-model vendors (Observed):**

- **Milliman IntelliScript** sells Rx-history underwriting and **Curv**. Curv gives a group a relative risk score from deidentified Rx and medical data, and is run on census data instead of questionnaires.
  - https://www.milliman.com/en/products/milliman-medical-underwriting-suite
  - https://www.celent.com/vendormatch/discovery/solutions/664260798
- Milliman's Small Group Medical Underwriting Guidelines assign **debit points** per person, which roll up into a group morbidity and rating factor (search summary of the Milliman SGMUG page). https://www.milliman.com/en/products/Small-Group-Medical-Underwriting-Guidelines
- A Milliman article says PEOs struggle because "PHQs can take days or weeks to gather." https://www.milliman.com/nl-BE/insight/safe-prediction-predictive-model-group-health-sales
- **Gradient AI SAIL** is a census-based new-business group-health underwriting tool with a "Renewal Analytics" companion product. https://www.gradientai.com/lines-of-business/group-health-peos
  - Use by Questco and PrestigePEO is unverified (search summary only).

**Paychex PEO 2027 carrier rules (Observed):** https://download.paychex.com/pas_pbs/formfiles/phb388.pdf

- "Groups with **under 10 eligible employees** at initial UW must meet additional underwriting criteria."
- At most 4 plans per group.
- Waiting period of 60 days or less.
- Employees working 30+ hours a week are eligible.
- Contributions are changeable only at the initial offering or annual enrollment.
- A **50% of the lowest employee-only rate** minimum employer contribution was reported for Paychex PEO (unverified, search summary).

**Carrier participation minimums cited by Justworks** range from 25% to 70% (unverified, search summary): https://help.justworks.com/hc/en-us/articles/360046094251-Carrier-Eligibility-Requirements. The page returned HTTP 403 to my fetcher.

**Justworks large-group plans (unverified, search summary; page returned 403).** Rates are set by "an underwriting evaluation" of "demographics as well as past health insurance utilization." Carrier minimums are reviewed at enrollment *and at renewal*: https://help.justworks.com/hc/en-us/articles/16971298765467

### 1.4 Renewal repricing

- **Insperity (Observed).** Pricing is "typically renewed annually." Most HR360 clients have one-year fixed pricing and middle-market clients two years.
  - Benefits cost per covered employee rose **9.2%** in 2025, against only **3%** pricing.
  - Gross profit per WSEE per month fell from **$285 to $242** (−15%).
  - Health plan participation was 63% of WSEEs.
  - Source: FY2025 10-K.
- **TriNet (Observed).** "We set our insurance service fees ... in advance for fixed benefit periods."
  - Insurance cost ratio (ICR, insurance costs ÷ insurance revenue) was **84% (2023) → 90% (2024)**, and about **90.8%** in 2025.
  - Management said the repricing "required trend-plus increases." The share of clients with health fee increases **above 30%** "declined by more than half" at the April renewals versus January.
  - Retention fell to about **80%**, with pricing the top reason clients left.
  - 2026 guidance assumes medical trend in the "high single and low double-digit" range.
  - Sources: FY2024 10-K (above); Q4 2025 call: https://www.fool.com/earnings/call-transcripts/2026/02/12/trinet-tnet-q4-2025-earnings-call-transcript/
  - TriNet is now presenting "streamlined geographic and risk-adjusted bundles" (same call).
- **Year-to-year volatility (Observed, PrestigePEO).** Of 165 groups, 25 did much better than forecast and 25 much worse. This is why a PEO reprices each group at renewal on its own experience.

---

## 2. Workers' compensation

- **Large-deductible master policies are standard (Observed).** The PEO buys a fully insured policy but retains the first layer of every claim:

  | PEO | Insurer | Retained layer | Notes |
  |---|---|---|---|
  | Insperity | Chubb | **$1.5M per occurrence** (from Oct 2019) | Fully insured; Chubb pays claims regardless (FY2025 10-K) |
  | TriNet | Not named | **$1M** per claim occurrence | Gross WC obligations **$158M** (FY2024 10-K) |
  | ADP | Chubb | **$1M** per occurrence via captive ADP Indemnity | Captive paid Chubb **$276M** (FY25) and **$278M** (FY26) to reinsure that layer; aggregate stop-loss also bought (FY25 10-K) |
  | Justworks | Not named | **$1M** per occurrence | Capped at **$16.3M** a year (S-1) |

- **Three-tier program design (Observed, PrestigePEO WC webinar, July 2025):** https://www.prestigepeo.com/wp-content/uploads/2025/07/PrestigePEO-Presents-PEO-WC-Underwriting-and-Risks.pdf
  1. **Large deductible** (Sunz): hazard groups **A–D and some E**, experience mod **< 1.10**. Target industries are professional services (8810, 8859, 8820, 8832, 8601), light manufacturing and retail.
  2. **Guaranteed cost** (SAIC, KeyRisk, AmWINS, Normandy): hazard groups **E–G**, mod **< 1.25**. Target industries are construction (5645, 6217, 5190), heavy manufacturing and warehousing (8018).
  3. **Carve-out / "BYO"**: hazard groups E–G with mod **> 1.25**, or a favorable hazard group but mod > 1.25. The client keeps its own WC policy. Scaffolding and long-haul trucking are excluded from both master programs.

- **What the WC underwriter needs (Observed, same webinar):**
  - A census with job titles, remote designation, worksite location and travel status. These drive class assignment.
  - A description of operations, FEIN, website, and the current declarations page or PEO invoice.
  - **3 years of currently valued loss runs.** These are optional for the large-deductible quote but required before binding, and required to quote guaranteed cost. Quotes without loss runs are "illustrative," and poor loss runs move a group to guaranteed cost or carve-out.

- **Carrier view of the PEO (Observed).** KeyRisk's PEO supplemental application asks for:
  - 5 years of premium, payroll and mod with NCCI worksheets;
  - the PEO's client evaluation process and when exposures are re-evaluated;
  - USL&H, maritime, FELA and foreign exposure;
  - whether temp staffing agencies are accepted;
  - work above 25 feet, driver class codes and MVR rules;
  - new-hire screening, safety and claims programs.
  - https://c-8149-20170310-www-keyrisk-com.i.icims.com/sites/g/files/xkzibx186/files/2023-12/KRISK_PEOSupplemental_UND.10.19.225.pdf

- **Master policy vs multiple coordinated policy (Observed).**
  - Under a **master policy** the PEO reports combined payroll and claims, and the rating organization can compute a mod for the master policy and for each client.
  - Under **multiple coordinated policies (MCP)** each client has its own policy, and its mod uses only that client's experience.
  - Ohio: the PEO's mod includes all client experience. North Carolina requires a separate policy per client under MCP.
  - The client's mod follows it when it leaves (Nevada filing).
  - Sources: https://dir.nv.gov/uploadedFiles/dirnvgov/content/WCS/EmployersDocs/PEOCircNV-2012-01.pdf ; https://bwc.ohio.gov/employer/services/peo/policies.asp ; https://www.ncleg.gov/EnactedLegislation/Statutes/PDF/BySection/Chapter_58/GS_58-89A-110.pdf (summaries via search; I did not open the full texts).
  - California's WCIRB Experience Rating Plan, Section V Rule 4, covers leasing arrangements. I did not read the rule text. https://www.wcirb.com/sites/default/files/2024-06/2024-09_erp-final.pdf

- **How the mod works (Observed, NCCI "ABCs of Experience Rating").**
  - Losses are split into a primary and an excess portion at a split point (the PDF shows **$18,000**, an older value that has since been indexed upward) and are capped per accident.
  - Primary losses carry more weight, so **frequency is penalized more than severity**.
  - Rating is mandatory above a state premium threshold.
  - https://www.ceiwc.com/PDFs/ABCs-of-Experience-Rating-NCCI.pdf
- **Pricing formula (Inference, standard practice).** WC price = Σ(class rate per $100 of payroll × payroll by class) × experience mod × PEO load.

- **The WC spread is real and profitable (Observed).**
  - Insperity WC cost was only **0.23–0.26% of non-bonus payroll** (2023–2025). It released **$29–32M** a year of prior-year reserves, crediting "discipline around our client selection, workplace safety and claims management."
  - Justworks' WC revenue minus expenses rose **$8.1M** in FY2021 on "lower than anticipated ... claims."
  - TriNet's 2024 ICR was partly offset by favorable WC development.
  - **Inference:** PEOs bill WC near filed manual rates times the mod, but their actual cost under a large deductible is lower for low-hazard clients. That gap is the margin, and it is why the PEO wants clean office and professional risks.

---

## 3. State unemployment (SUTA/SUI)

- **Three reporting regimes (Observed, ADP).**
  - **PEO-reporting:** the PEO files under its own EIN and SUI account.
  - **Client-reporting:** the client stays employer of record; the PEO files under the client's account.
  - **Mixed:** a PEO reference ID is linked to the client's SUI ID.
  - https://www.adp.com/resources/articles-and-insights/articles/p/peo-how-does-tax-reporting-work-with-a-peo.aspx
- **How many states (Observed, DOL 2008).** "Thirty-six states permit the PEO to be the employer and report a client's payroll under a PEO account. However, 17 states are now requiring the PEO to report the payroll under the client account." These counts are dated.
  - https://dol.gov/sites/dolgov/files/ETA/advisories/TEN/2008/TEN43-07a1.pdf
- **Justworks' classification (unverified, search summary; help page returned 403).** Justworks sorts states into PEO-reporting, client-reporting and hybrid. Its hybrid list: AR, KS, ME, MO, TN, WY. https://help.justworks.com/hc/en-us/articles/10868185054747
- **Indiana (Observed).** The PEO chooses PEO-level or client-level reporting.
  - Joining a PEO-level PEO: the client's experience balance transfers to the PEO.
  - Leaving one: the client "will inherit the merit rate of the PEO" for that year.
  - https://www.in.gov/dwd/indiana-unemployment/employers/professional-employer-organizations-faq/
- **Washington (search summary).** Before 2008, workers were moved between PEO and client accounts to get a better rate. Since 2008 each client keeps its own rate whether it joins or leaves a PEO. https://esd.wa.gov/media/2201
- **Federal anti-dumping law (Observed).** The SUTA Dumping Prevention Act of 2004 (Pub. L. 108-295) requires states to transfer experience when there is common ownership or control. https://www.dol.gov/node/160119
- **Wage bases vary widely.** FUTA's base is $7,000. Washington's 2026 SUTA base is **$78,200** (Experian summary, unverified against the state). EY's 2026 list: https://taxnews.ey.com/news/2026-0124-2026-state-unemployment-insurance-taxable-wage-bases
- **How PEOs make or lose money on SUTA (Observed and Inference).**
  - Justworks: "the fees we charge for unemployment taxes can be higher or lower than a customer could obtain alone," and rates "can also be retroactively increased" (S-1).
  - Insperity estimates SUI rates before rate notices arrive, "for purposes of forecasting and pricing." Contracts let it pass statutory increases through, but collecting them over the remaining contract term can be limited (10-Ks).
  - Insperity credited 2024 gross-profit gains partly to "more favorable results from ... payroll taxes" (2024 results, search summary).
  - ADP cited higher "workers' compensation and state unemployment" costs as a reason for its FY2025 PEO margin decline.
  - **Inference:** in PEO-reporting states the PEO pays its own blended experience rate and bills each client a quoted SUTA rate, often close to the client's own or the new-employer rate. The difference is margin, or a loss if the PEO's rate rises. In client-reporting states the client's own rate passes through, so SUTA there is mostly a pass-through. A client with a poor UI history matters most in client-reporting states, or where it would raise the PEO's rate.

---

## 4. Admin fee and overall economics

### 4.1 Pricing form

- **Insperity: gross billing with a markup (Observed).** Insperity bills a "comprehensive service fee" with every payroll: payroll plus a markup that "includes pricing components associated with our estimates of payroll taxes, benefits and workers' compensation costs, plus a separate component related to our HR services."
  - The bid comes from a "customized bid system, which applies Insperity's proprietary pricing model to the census data." The census includes compensation, benefits level, coverage options, job class, state and WC class.
  - The bid is presented only "upon completion of a favorable employer risk evaluation."
  - The pricing objective is "revenue per WSEE that matches or exceeds changes in primary direct costs and operating expenses."
  - Source: FY2025 10-K.
- **TriNet: two revenue lines (Observed).** TriNet reports professional service revenues (PSR) and insurance service revenues (ISR) separately (FY2024 10-K).
- **ADP: admin fee carries WC and SUTA (Observed).** Benefits are zero-margin; the admin fee includes WC and SUTA (FY25 10-K).
- **Justworks: published PEPM tiers (Observed).** "transparent pricing ... charged on a per employee basis" (S-1). The pricing page returned 403, so I could not confirm current prices.
- **NAPEO on bundling (Observed).** NAPEO told Maryland that "all-in-one" bundled quoting "is far less prevalent today," and that PEOs now break out health costs (MIA study, p. 27).
- **Market ranges (Observed, vendor marketing, low reliability).** ADP: **2–12% of payroll** or **$40–$160 PEPM**. https://www.adp.com/resources/articles-and-insights/articles/p/peo-what-is-the-cost-of-a-peo

### 4.2 Public numbers per worksite employee (WSE)

| | Revenue (net of payroll) / WSE / month | Gross profit / WSE / month | Insurance cost ratio | Avg WSEs | Retention |
|---|---|---|---|---|---|
| Insperity 2023 | $1,732 | $277 | — | 312,102 | ~83% |
| Insperity 2024 | $1,785 | $285 | — | 307,261 | ~81% |
| Insperity 2025 | $1,831 | **$242** | — | 310,089 | ~83% (5-yr avg ~84%) |
| TriNet 2024 | ISR $4,224M + PSR $765M | — | **90%** (84% in 2023) | 352,681 | ~80% after 2025 repricing |
| ADP PEO FY25 | $2,401M excl. pass-throughs | segment EBIT $950.5M, margin 14.2% | — | ~748,000 | — |
| Justworks FY21 | — | $85 PEPM | — | ~140k WSEs / 8,000 customers | — |

Sources: Insperity FY2023 and FY2025 10-Ks; TriNet FY2024 10-K and Q4 2025 call; ADP FY25 10-K; Justworks S-1.

**Derived figures (Inference, my arithmetic):**

- TriNet: PSR $765M ÷ 352,681 ÷ 12 ≈ **$181 PEPM**. Insurance spread (ISR − insurance costs) = $427M ≈ **$101 PEPM**.
- ADP: non-pass-through revenue ≈ **$267 PEPM**; segment pretax ≈ **$106 PEPM**.
- Insperity's gross profit per WSE fell $43 a month in 2025, almost entirely from benefits.
- **So at TriNet roughly a third of gross margin before operating costs comes from the insurance spread. In a bad health year that spread can disappear.**

**Other Insperity figures (Observed):**

- Payroll taxes are about **6.5–7% of payroll**.
- Gross billings per WSEE per month were **$12,245** in 2025, of which payroll was $10,414.
- Insperity targets clients of about **10–5,000 employees**.

---

## 5. Quotable vs declined: what the underwriter checks first

**Observed screening criteria:**

- **Insperity's employer risk analysis (FY2025 10-K)** covers, where permitted: "industry and operations, workplace safety and workers' compensation, unemployment history, operating stability, group medical information, human resources practices." Insperity also tries to avoid "certain specified **NAICS** codes" that present higher risk from "employee injury, high turnover or litigation." It can require prepayment, letters of credit or collateral (FY2023 10-K).
- **TriNet** manages its deductible risk "by being selective in the types of businesses that we take on" (FY2024 10-K).
- **PrestigePEO health underwriting:** morbidity score well above 1.0; specialty-Rx claimants in a group too small to fund them (fewer than about 11 eligibles per $25k of forecast cost); incumbent renewal of 40% or more; loss ratio of 125% or more. "We shouldn't override declines."
- **PrestigePEO WC underwriting:**
  - mod above 1.10, which takes the group off the large-deductible program;
  - mod above 1.25, which means carve-out only;
  - hazard groups F and G;
  - excluded classes such as scaffolding and long-haul trucking;
  - missing loss runs, which make the quote only illustrative.
- **Size and participation:**
  - Paychex adds extra underwriting below 10 eligibles.
  - Maryland's survey found minimums of 2–10 full-time employees and 50% enrollment.
  - FrankCrum sends groups of 200+ to leadership review.
- **Data quality:** quotes without full member-level census, a renewal and an employee-level invoice are preliminary and expire after 15 days (FrankCrum).

**Red-flag order (Inference, synthesized):**

1. Industry or NAICS and WC classes, including hazard group and excluded classes.
2. Experience mod and 3-year loss runs, especially claim frequency.
3. Health risk: morbidity score, specialty Rx and large claimants relative to group size, incumbent renewal percentage, and claims or loss ratio if the group is 50+ and experience-rated.
4. Census quality and plan participation (eligibles, waivers, tier mix, ages, home zips).
5. State footprint, including client-reporting SUTA states and California WC.
6. Financial stability and payment risk.
7. HR, turnover and litigation history (EPLI).

### Implications for Nevermore (Inference)

- **Data to capture and certify.** Member-level census (DOB, gender, home zip, tier, waiver reason), job title, work location and remote status per employee; payroll by WC class code; experience-mod worksheet; 3 years of currently valued loss runs; current health invoice at employee level plus the renewal; SUTA rate notices per state; FEIN, NAICS/SIC and a description of operations.
- **Optional health data.** An Rx/claims consent or GHQ flow, or a large-claimant disclosure, would speed "firm" quotes, subject to state law and HIPAA.
- **Quote status.** Model each quote as preliminary/illustrative or firm, with an expiry date (for example 15 days). Model WC program type (large deductible, guaranteed cost or carve-out) and health route (master plan, open market, level-funded, ICHRA).
- **Comparing quotes.** Compare all-in cost per WSE per month, split into admin fee, health premium, WC (rate per $100 × payroll), SUTA (rate × wage base), and one-off fees. A low admin fee can be offset by WC or SUTA loads.
- **Renewal risk.** Flag the risk of next year's health increase. TriNet had increases above 30% for some clients; Insperity's cost per covered employee rose 9.2%.

### Pages that could not be opened or read

- Justworks help-center pages and the pricing page: HTTP 403.
- NCCI and WCIRB manual rule texts: not opened.
- The DOL 2007 Section 303(k) evaluation full report: not opened; the 36/17 split came from the TEN 43-07 summary.
- Blue KC Curv page: returned an image.
- The Texas Mutual PEO exclusions PDF and the Artex PEO WC article: download failed.
