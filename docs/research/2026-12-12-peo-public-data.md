# Public and purchasable data for Nevermore (PEO broker tool)

Research date: 2026-12-12. Each claim is marked **[Obs]** (observed at the URL given, or in a file downloaded from it) or **[Inf]** (inference, or a secondary source I could not confirm at the primary page). Where an official page blocked fetching (WCIRB returned HTTP 403), the claim rests on search-result excerpts of that page and is marked "[Obs-snippet]".

Purposes: (a) pre-fill and verify intake, (b) predict PEO underwriting and pricing, (c) map the PEO market, (d) find prospects for brokers.

---

## 1. DOL Form 5500 (EFAST2 datasets), Schedule A, Schedule MEP, Form M-1

### Access
- Bulk datasets: one ZIP (CSV plus a layout file) per form year and schedule, in "Latest" and "All" versions. 2009+ datasets are refreshed about the first of each month. The page lists Form 5500, 5500-SF, Schedule A, Schedule A Part 1, Schedule C, D, G, H, I, R, MB, SB and MEP. Free. **[Obs]** https://www.dol.gov/agencies/ebsa/about-ebsa/our-activities/public-disclosure/foia/form-5500-datasets
- Example file URLs: https://askebsa.dol.gov/FOIA%20Files/2024/Latest/F_5500_2024_Latest.zip (28.8 MB zipped, 137 MB CSV, 227,233 filings for form year 2024; the files in the ZIP are dated 2026-11-25). **[Obs]** (downloaded)
- Per-filing lookup: search by plan name, sponsor name, EIN or ACK_ID. It shows the filed forms, schedules and PDF attachments, for plan years 2009 onward. **[Obs]** https://www.efast.dol.gov/5500Search/help/help.html
- Form M-1 (MEWAs): it is "open to public inspection" and filings are posted online. Filing system for 2012+ is at askebsa.dol.gov/mewa. There were 939 M-1s in 2023, mostly from plan MEWAs. M-1 is **not** in the bulk dataset list. **[Obs]** https://www.dol.gov/sites/dolgov/files/ebsa/researchers/statistics/health-and-welfare-bulletins/m-1/2023.pdf ; https://www.askebsa.dol.gov/mewa/Home/FAQ ; datasets page above.

### What is in it (fields verified in the 2024 layout files)
- **Form 5500 main**: TYPE_PLAN_ENTITY_CD (1 single, 2 multiple-employer, ...), SPONSOR_DFE_NAME, SPONS_DFE_EIN, state, BUSINESS_CODE (NAICS), TOT_PARTCP_BOY_CNT, TOT_ACTIVE_PARTCP_CNT, TYPE_WELFARE_BNFT_CODE, funding and benefit-arrangement indicators. **[Obs]** https://askebsa.dol.gov/FOIA%20Files/2024/Latest/F_5500_2024_Latest_layout.txt
- **Schedule A** (one per insurance contract): INS_CARRIER_NAME, INS_CARRIER_EIN, NAIC code, contract number, INS_PRSN_COVERED_EOY_CNT, policy dates, INS_BROKER_COMM_TOT_AMT, INS_BROKER_FEES_TOT_AMT, welfare benefit-type flags (health, dental, vision, life, STD, LTD, Rx, stop-loss, HMO, PPO), WLFR_TOT_CHARGES_PAID_AMT (premium), and for experience-rated contracts the premium, claims paid, incurred claims, retention, commissions and taxes. **[Obs]** https://askebsa.dol.gov/FOIA%20Files/2024/Latest/F_SCH_A_2024_Latest_layout.txt
- **Schedule A Part 1** (one row per broker): INS_BROKER_NAME, its address, INS_BROKER_COMM_PD_AMT, INS_BROKER_FEES_PD_AMT, fee-purpose text, INS_BROKER_CODE. There is no broker EIN or NPN field. **[Obs]** https://askebsa.dol.gov/FOIA%20Files/2024/Latest/F_SCH_A_PART1_2024_Latest_layout.txt
- **Schedule MEP** (pension multiple-employer plans only). Line 1 type (b) is "professional employer organization plan (PEO Plan)". Part II lists **each participating employer's name, EIN, % of total contributions and aggregate account balance**. **[Obs]** https://www.dol.gov/sites/dolgov/files/ebsa/employers-and-advisers/plan-administration-and-compliance/reporting-and-filing/form-5500/2025-schedule-mep.pdf ; layouts at https://askebsa.dol.gov/FOIA%20Files/2024/Latest/F_SCH_MEP_PART2_2024_Latest_layout.txt (fields MEP_PARTICIPATING_EMPLR_NAME, MEP_PARTICIPATING_EMPLR_EIN).

### Does a small employer in a PEO appear? Which employers are in which PEO?
- **Yes, through the PEO 401(k).** I tested the 2024 "Latest" files. Schedule MEP rows with MEP_TYPE_MULTIPLE_EMPLR_PLAN = "2" (the 2nd option, PEO plan; mapping the code to the option is **[Inf]** from the order of the options) number 412 plans. Joined to Schedule MEP Part 2, they list **49,323 participating-employer rows with 47,207 distinct EINs**. **[Obs]** (computed from the downloaded files). Largest lists of client employers:
  - ADP TotalSource Retirement Savings Plan: 7,634 employers (299,514 active participants)
  - TriNet 401(k) Plan: 6,928 (209,337)
  - Justworks Retirement Savings Plan: 5,846 (147,007)
  - Oasis Retirement Savings Plan: 3,097
  - TriNet Select 401(k): 1,941
  - Vensure: 1,706
  - G&A Partners: 1,582
  - CoAdvantage: 1,539
  - Engage PEO: 963
  - Sequoia One: 819
  - and so on. **[Obs]**
  - This is a named list, with EINs, of employers that were PEO clients and used the PEO's 401(k). Clients that do not join the PEO's 401(k) do not appear. **[Inf]**
- **Health and welfare plans**: a PEO's health plan files as a multiple-employer welfare plan. ERISA 103(g) requires an attachment listing participating employers. **[Obs-secondary]** https://tax.thomsonreuters.com/blog/dol-field-assistance-bulletin-offers-multiple-employer-plans-limited-relief-from-form-5500-participating-employer-information-requirement/ . That list is a PDF attachment, not a structured field. It can be viewed per filing on EFAST2 but is not in the CSVs. **[Inf]**
- **A PEO's covered lives and carriers (observed)**: I joined 2024 Form 5500 welfare filings by big PEOs to Schedule A. Results **[Obs]** (computed):
  - ADP TotalSource health plan, UnitedHealthcare contract: 256,988 persons covered, $2.05B premium, $6.7M broker commission. Also Aetna ($1.13B), Anthem, Kaiser, BCBS and regional carriers.
  - Justworks, Aetna: 179,301 covered, $1.43B, $2.27M commission.
  - Insperity Group Health Plan (211,533 participants), UnitedHealthcare: 386,748 covered.
  - Paychex Business Solutions, Aetna: 111,658 covered, $249M.
  - CoAdvantage, Aetna: $174M.
  - Vensure, Aetna: $112M.
  - TriNet HR III, Blue Shield of CA: $62M, $4.46M commission.
  - This maps PEO to carrier to lives to premium per covered person, by state carrier. **[Obs]**
- **Small employers' own health plans mostly do not file.** Unfunded or fully insured welfare plans with fewer than 100 participants at the start of the plan year are exempt (29 CFR 2520.104-20). Plans that must file Form M-1 (MEWAs) are not exempt. **[Obs]** https://www.ecfr.gov/current/title-29/subtitle-B/chapter-XXV/subchapter-C/part-2520/section-2520.104-20 ; https://www.dol.gov/sites/dolgov/files/EBSA/employers-and-advisers/plan-administration-and-compliance/reporting-and-filing/form-5500/2025-instructions.pdf . So Schedule A shows the incumbent carrier, premium and broker for employers with roughly 100+ enrollees (or self-funded or trust-funded plans). Under that, the 5500 is usually silent on health, but a 401(k) 5500-SF still files and gives participant counts. **[Inf]**
- Lag: form year 2024 data is still filling in during late 2026, because filings are due 7 months after plan year end plus a 2.5-month extension. **[Inf]**

### Legal
These are public records under ERISA. They carry no FCRA or health data, but Schedule A shows aggregate claims for large experience-rated plans. Using broker names and commissions for competitive prospecting is common practice (commercial vendors resell it). **[Inf]**

---

## 2. CPEO list, ESAC, state PEO licensing

- **IRS CPEO list**: PDFs of certified, suspended and revoked CPEOs. The certified list is updated "by the 15th day of the first month of every calendar quarter". **[Obs]** https://www.irs.gov/node/24376
  - The active list PDF https://www.irs.gov/pub/irs-sbse/active-cpeos.pdf (dated August 2026, 7 pages) has these columns: Applicant Name, Street, Addr Line 2, City, State, Zip, Country, Effective Date, Past Certification Date, Past Revocation Date, Report Date. **No EIN.** About 120 legal entities (many affiliates per brand, e.g. 18 ADP TotalSource entities, Insperity, Justworks, TriNet, Paychex, Oasis). **[Obs]** (parsed)
  - The IRS warns that names are similar and a contract must carry the CPEO's exact name and EIN. **[Obs]** same page.
- **ESAC**: "Find an Accredited PEO" by state, plus "Verify Accreditation". Lookup only, no bulk file found. ESAC claims accredited PEOs pay about 73% of PEO industry wages (a self-reported figure). **[Obs]** https://www.esac.org/providers ; https://www.esac.org/Business/business-frequently-asked-questions
- **State licensing** (about 35 states license or register PEOs, per a third-party tracker. NAPEO's 50-state regulatory database is members-only.) **[Obs-secondary]** https://hrstacks.com/peo-statistics ; https://napeo.org/peo-resources/tools/regulatory-database
  - **Texas TDLR**: daily CSV downloads of all, regular and limited PEO licenses (ltslsrvc.csv, _reg, _lim, last updated 12/11/2026). 462 licensees in FY25. **[Obs]** https://www.tdlr.texas.gov/LicenseSearch/licfile.asp ; https://www.tdlr.texas.gov/media/pdf/PEO%20at%20a%20Glance.pdf
  - **Florida DBPR** (Board of Employee Leasing Companies): CSV https://www2.myfloridalicense.com/sto/file_download/extracts/lic63elc.csv. Fields: licensee name, DBA, class code, address, county, license number, status, original licensure date, effective and expiration dates. **[Obs]** https://www2.myfloridalicense.com/employee-leasing-companies/public-records/
  - **North Carolina DOI**: list of licensed active PEOs. **[Obs]** https://www.ncdoi.gov/licensees/professional-employer-organizations-peos/licensed-active-professional-employer-organizations
  - **South Carolina** PDF list. **[Obs]** https://consumer.sc.gov/sites/consumer/files/Documents/Business%20Resources%20Laws/Regulatory/Professional%20Employer%20Organizations/PEOsList.pdf
  - **Connecticut DOL** PDF list (2023). **[Obs]** https://portal.ct.gov/dol/-/media/dol/2022-new-design-system/divisions/wage-and-workplace-standards/peo_list_9-12-2023.pdf
  - **Oklahoma ID** list (2019). **[Obs]** https://www.oid.ok.gov/wp-content/uploads/2019/11/190619_OKLAHOMA-REGISTERED-PEOS.pdf
  - **New York DOL** PEO registration. **[Obs]** https://dol.ny.gov/professional-employer-organizations-peo
  - **Arkansas ID**. **[Obs]** https://insurance.arkansas.gov/industry-regulation/compliance/professional-employer-organizations/
  - **North Dakota SOS**. **[Obs]** https://sos.nd.gov/business/professional-employer-organizations-peo
  - CA, PA, GA and ID have no PEO-specific licensing. **[Obs-secondary]** (Oregon testimony, cited in search)
- Use: a market map of who is licensed where, plus checks on whether a quoting PEO is licensed in the employer's state and holds CPEO or ESAC status. **[Inf]**

---

## 3. OSHA data

- **ITA (Form 300A) establishment data**: 2016-2025 summary files (CSV/ZIP). 2023+ also has case-detail 300/301 files, joinable on establishment_id. **[Obs]** https://www.osha.gov/Establishment-Specific-Injury-and-Illness-Data
  - Fields include establishment_name, **ein**, company_name, street, city, state, zip, naics_code, size, annual_average_employees, total_hours_worked, deaths, DART and other case counts, days away/transferred. **[Obs]** https://osha.gov/sites/default/files/summary_data_dictionary.pdf
  - Who submits: establishments with 250+ employees (non-exempt industries), and those with 20-249 in designated high-hazard industries. Case detail comes from 100+ employee establishments in Appendix B industries. **[Obs]** same page.
  - OSHA caveats: counts are not validated, ranking "most dangerous" is inappropriate, and a recordable case is not fault. **[Obs]** same page.
- **Enforcement (inspections, violations, penalties)**: searchable on osha.gov/data, bulk CSV in the DOL data catalog, API via the DOL open data portal (free key). **[Obs]** https://www.osha.gov/data ; https://enforcedata.dol.gov/views/faq.php
- **WC risk signal**: TRC and DART rates computed from hours worked, compared against the BLS SOII rate for the NAICS, are a reasonable proxy for loss frequency in the 20-500 employee, high-hazard segment. Inspections or serious violations are a red flag. It does not give severity or dollars. **[Inf]**
- Legal: public government data. Present it as context, not as a "dangerous employer" score, per OSHA's own caveat. **[Inf]**

---

## 4. Workers' compensation

- **Experience mods are generally not public.**
  - **CA WCIRB**: X-Mods by policyholder name, FEIN or bureau number through WCIRB Connect. Registration is free, but use is by insurers, TPAs and licensed agents/brokers. **[Obs-snippet]** https://www.wcirb.com/products-and-services/products-and-services/data-products-and-publications/wcirb-connect-data-products ; https://www.wcirb.com/sites/default/files/documents/wcirb_xmod_product_comparison_chart_4.pdf
  - The **Experience Modification Subscription** (bulk X-Mods with classification, policyholder name and address) costs **$2,500/yr weekly file, $12,500/yr daily file**. **[Obs-snippet]** WCIRB experience modification services page https://www.wcirb.com/products-and-services/products-and-services/experience-modification-services
  - WCIRB terms prohibit "automated or systematic retrieval". **[Obs-snippet]** https://www.wcirb.com/node/21156
  - Free estimator: https://www.wcirb.com/sites/default/files/documents/wcirb_experience_modification_estimator_short.pdf **[Obs-snippet]**
  - So California is **broker-accessible and purchasable in bulk**, but not anonymous-public.
  - **PA PCRB**: mods via the "Rating and Underwriting Reference" (apps.pcrb.com). Worksheets and abstracts cost $15 and need a letter of authority from anyone other than the carrier of record. **[Obs]** https://pcrb.com/tools/underwriting/experience-modifications
  - **MN**: insurers must give the insured its mod. No public search found. **[Obs-secondary]** (MN rules, search excerpts)
  - **NJ CRIB**: calculates mods. No public lookup confirmed. **[Inf]**
  - **NCCI states**: no public mod lookup found. The ERM-14 ownership form is "Confidential". **[Obs]** https://tdi.texas.gov/rules/2024/documents/1411nccifiling.pdf
  - Practical route: get the employer's own mod worksheet with its authorization. **[Inf]**
- **Proof of coverage (carrier and policy number, public)**:
  - NCCI WCCV: search by employer name or FEIN. Returns carrier, policy number and dates. Click-through terms. **[Obs-secondary]** https://pinnacol.com/blog/ncci-coverage-verification-tool-for-subcontractors ; https://portal.ct.gov/wcc/online-services/coverage-verification-service
  - State tools: NY https://www.wcb.ny.gov/content/ebiz/icempcovsearch/icempcovsearch_overview.jsp , PA L&I https://pa.gov/agencies/dli/resources/for-claimants-workers/workers--compensation-insurance-search-form- , Idaho https://iic.idaho.gov/poc/ , Illinois https://iwcc.illinois.gov/coverage.html **[Obs]**
  - **Florida DFS** coverage database flags PEO policies with an "Employee Leasing Policy Identification Code" of 2, 3 or 4. **[Obs]** https://www2.myfloridalicense.com/employee-leasing-companies/hot-topics/
  - Inference: a POC hit naming a PEO entity, or a PEO-coded policy, shows the employer is already in a PEO, and with which one. Lookups are per-employer, and terms likely bar bulk harvesting. **[Inf]**
  - PEO WC structures vary (master, multiple coordinated, client policy). **[Obs-secondary]** https://www.insurancejournal.com/news/national/2016/09/27/427413.htm
- **Class code ↔ NAICS**: there is no official free NCCI-NAICS crosswalk. The mapping is many-to-many. The IRMI Classification Cross-Reference (paid) maps WC codes to NAICS/SIC/ISO. NCCI Scopes Manual is paid. Carrier appetite guides (e.g. CopperPoint) list NCCI, WCIRB and NAICS side by side. **[Obs]** https://subscribe.irmi.com/classification-cross-reference ; https://www.copperpoint.com/smallcompappetite
- **Loss costs and rates (public)**: NCCI advisory loss costs by class are posted by states.
  - Alaska 2026: https://www.commerce.alaska.gov/web/Portals/11/Pub/LossCosts_2026.pdf
  - Missouri: https://insurance.mo.gov/consumers/wc/NCCI_filings.php
  - Georgia: https://sbwc.georgia.gov/document/publication/losscostpdf/download
  - Rhode Island: https://dbr.ri.gov/media/27471/download
  - Carriers file loss cost multipliers. **[Obs]**
  - Estimated premium ≈ payroll/100 × loss cost × LCM × mod, less schedule credits. **[Inf]**
- **Commercial aggregator example**: insurancexdate.com sells WC carrier, X-date, mod and class insight from "public filings: workers' compensation policies and rate filings, OSHA inspections, DOT registrations and Form 5500". Leads start at $200. **[Obs]** https://insurancexdate.com/NJ/7qnbgG/winn-jam-inc . This shows a market exists for this data.

---

## 5. State unemployment (SUTA)

- **DOL "Significant Provisions of State UI Laws"**, January 2026 edition (PDF; per-state wage base, new-employer rate, rate ranges). Free, semiannual. **[Obs]** https://oui.doleta.gov/unemploy/content/sigpros/2020-2029/January2026.pdf ; https://catalog.data.gov/dataset/significant-provisions-report-of-state-unemployment-insurance-laws
- **Secondary tables**: EY 2026 wage bases and rates, updated July 29, 2026. https://taxnews.ey.com/news/2026-1640-state-unemployment-insurance-wage-bases-and-tax-rates-for-2026-updated-as-of-july-29-2026 **[Obs-title]**
- **Examples [Obs-secondary]**:
  - WA wage base $78,200 (2026)
  - MN $44,000 https://mn.gov/uimn/employers/employer-account/news-updates/overview-tax-rates.jsp
  - Missouri new-employer rate 2.376% https://news.bloombergtax.com/payroll/missouri-releases-2026-new-employer-unemployment-rate-wage-base
  - Sources conflict on CT and AK figures, so use the state agency notice.
- **2027**: most states publish 2027 wage bases and schedules in Nov 2026 to Jan 2027. Plan an annual refresh in January and a mid-year check. **[Inf]**
- An employer's own experience rate is on its state rate notice and is not public. Collect it in intake. In a PEO, client wages may be reported under the PEO's account or the client's, depending on the state. **[Inf]**

---

## 6. Benchmarks

- **KFF EHBS 2026** (released 2026-10-22): average family premium $28,303 (+5%). Small-firm workers contribute $9,687/yr for family coverage. Small-firm contribution rate 37% vs 25% at large firms. Sample: 1,937 employers with 10+ workers. Free. **[Obs]** https://www.kff.org/private-insurance/workers-now-pay-7471-on-average-annually-for-family-health-coverage-up-9-or-621-from-2025-benchmark-employer-health-benefits-survey-finds/
- **MEPS-IC (AHRQ/Census)**: premiums and contributions (single, +1, family), offer and take-up rates by firm size × **state**, industry and wage quartile. Excel tables, free, annual. Latest year seen: 2024. **[Obs]** https://www.meps.ahrq.gov/data_stats/summ_tables/meps-ic-table-series.shtml ; https://datatools.ahrq.gov/meps-ic
- **BLS QCEW**: county × NAICS × ownership × size-class employment, establishments and average wages, quarterly. Open CSV "slices" at data.bls.gov/cew/data/api/{yr}/{qtr}/area|industry/... for the last 5 years. Free, no key. **[Obs]** https://www.bls.gov/cew/additional-resources/open-data/csv-data-slices.htm
- **Census CBP**: establishments, employment and payroll by county × NAICS. Establishment counts by employment-size class. API needs a free key. Latest vintage seen: 2023. **[Obs]** https://www.census.gov/programs-surveys/cbp/data/api.html ; https://api.census.gov/data/2023/cbp/variables.html
- **BLS SOII**: 2024 rates were released 2026-01-22. Private TRC is 2.3 per 100 FTE. Rates by detailed NAICS. **[Obs]** https://www.bls.gov/news.release/archives/osh_01222026.htm ; https://www.bls.gov/web/osh.supp.toc.htm

---

## 7. Company identity and verification

- **EIN**: not publicly searchable from IRS. **[Inf]** But EINs do appear in public data:
  - Form 5500 (sponsor EIN, and MEP participating-employer EINs) **[Obs]**
  - OSHA ITA (ein field) **[Obs]**
  - SAM.gov records carry the UEI, and the public extract layout is documented. **[Obs]** https://open.gsa.gov/api/sam-entity-extracts-api/v1/public_extract_layout.pdf
  - These allow EIN cross-checks for some employers.
- **SAM.gov**: Entity Management API (public tier, free key from a sam.gov profile) and monthly/daily extracts. Terms prohibit scraping, so use the API or extracts. It covers only federal contractors and grantees. **[Obs]** https://open.gsa.gov/api/entity-api ; https://sam.gov/about/terms-of-use
- **Secretary of State registries / OpenCorporates**:
  - Free share-alike API keys require open-licence reciprocity (ODbL). Proprietary use needs a paid non-share-alike or Enterprise licence. **[Obs]** https://opencorporates.com/terms-of-use-2/ ; https://opencorporates.com/pricing/
  - Some SOS sites offer bulk files, but terms vary by state. **[Inf]**
- **PPP loan data (SBA)**: loan-level for all disbursed PPP loans. Fields include borrower name, address, NAICS, business type, lender, **jobs reported**, and loan amount (ranges for small loans in the original release). Latest batch 2024-09-30, page updated 2024-10-21. Free CSV. **[Obs]** https://data.sba.gov/dataset/ppp-foia ; https://www.sba.gov/article/2020/jul/06/sba-treasury-announce-release-paycheck-protection-program-loan-data
  - Headcount is stale (2020-21) and lender-reported. Treat it as a weak prior. **[Inf]**
- **LinkedIn headcount**: in hiQ v. LinkedIn (N.D. Cal., Nov 2022) the court held hiQ's scraping breached the User Agreement. A consent judgment followed in Dec 2022. **[Obs]** https://newmedialaw.proskauer.com/2022/11/11/court-finds-hiq-breached-linkedins-terms-prohibiting-scraping-but-in-mixed-ruling-declines-to-grant-summary-judgment-to-either-party-as-to-certain-key-issues/ ; https://www.zwillgen.com/alternative-data/hiq-v-linkedin-wrapped-up-web-scraping-lessons-learned/
  - Do not scrape. Use licensed firmographic vendors, or the employer's own input. **[Inf]**
- **Website / Google signals**: address, phone and hours can validate the intake. Google Places API is paid, and its terms restrict caching. **[Inf]**

---

## 8. PEO financials and scale

- **NAPEO**: 502 PEOs, 233k clients, $446B industry revenue, 7.2% CAGR since 2008. Reports listed include "PEO Industry Footprint 2026" (2026-09-17). **[Obs]** https://www.napeo.org/what-is-a-peo/about-the-peo-industry/industry-statistics
  - About 5.4M WSEs at end-2025, about 23 WSEs per average client, top 30 PEOs hold 64% of WSEs. **[Obs-secondary]** https://hrstacks.com/peo-statistics
  - NAPEO's 187 members serve 230k+ businesses and 4.5M WSEs. **[Obs-secondary]** https://napeo.org/press-releases/new-napeo-research-highlights-growth-and-diversity-of-peo-clients/
- **Public PEOs**:
  - **Insperity** FY2025: 310,089 average paid WSEs per month, revenue $6.8B, gross profit down about 14% on benefit costs, Q4 gross profit $183 per WSE per month. **[Obs-secondary]** https://www.businesswire.com/news/home/20260210510166/en/Insperity-Announces-Fourth-Quarter-and-Full-Year-2025-Results
  - **BBSI** FY2025: 138,218 average WSEs, 8,200+ PEO clients. **[Obs-secondary]** https://www.stocktitan.net/sec-filings/BBSI/10-k-barrett-business-services-inc-files-annual-report-f2543ed0630e.html
  - **TriNet**: about 323,200 WSEs at YE2025. **[Obs-secondary, unconfirmed against the 10-K]**
  - ADP and Paychex do not break out PEO WSEs cleanly. **[Inf]**
  - 10-Ks also disclose carrier contracts (e.g. Insperity's UnitedHealthcare contract) and per-WSE pricing and cost trends, which help explain renewal pricing. **[Obs]** https://www.businesswire.com/news/home/20251103020205/en/Insperity-Announces-Third-Quarter-Results-and-New-UnitedHealthcare-Contract
- **Form 5500 gives private-PEO scale**: 401(k) participants and client counts (Schedule MEP), and health covered lives and premium by carrier (Schedule A). See section 1. **[Obs]**

---

## Legal and sensitivity notes
- **FCRA**: business-to-business firmographic data about employers is generally not a "consumer report". The CFPB's proposal to treat data brokers as CRAs was **withdrawn on 2025-05-15**. **[Obs]** https://www.govinfo.gov/content/pkg/FR-2025-05-15/html/2025-08644.htm . Data about individual employees (census) used for eligibility decisions is different, so do not buy or append individual-level data about employees. **[Inf]**
- **Health data**: census age, gender and ZIP, plus any medical questionnaires, are sensitive. Brokers acting for group health plans are typically HIPAA business associates, and state privacy laws apply. Keep census data separate from any enrichment. **[Inf]**
- **Scraping and terms**: WCIRB, SAM.gov and LinkedIn terms bar automated retrieval, and NCCI WCCV has click-through terms. Prefer bulk files, APIs or licensed products. **[Obs/Inf]** (see sections above)
- **Outreach**: prospecting lists built from 5500/OSHA/PPP are lawful public records, but outreach must follow TCPA/DNC and CAN-SPAM and state producer rules. **[Inf]**
- **OpenCorporates ODbL**: free use forces share-alike. **[Obs]**

---

## Summary table

| Source | What it gives | Access | Cost | How Nevermore could use it |
|---|---|---|---|---|
| Form 5500 + Schedule MEP Part 2 | Name + EIN of every employer in each PEO 401(k) (47k EINs across 412 PEO plans, FY2024) | Bulk CSV monthly; EFAST2 lookup | Free | (c)(d) Who is in which PEO; PEO client counts; prospect lists for "switch PEO"; (a) verify an EIN or current PEO |
| Form 5500 + Schedule A / A Part 1 | Carrier, covered persons, premium, broker name and commissions per contract (100+ life plans; PEO master plans) | Bulk CSV monthly | Free | (b) PEO carrier mix and premium per covered life by carrier; (c) PEO to carrier map; (d) mid-size prospects with carrier, broker and renewal date |
| Form 5500 main | Plan type, participants, NAICS, sponsor EIN, multi-employer flag | Bulk CSV | Free | (a) headcount sanity check; (d) prospect filtering |
| Form M-1 | MEWA filers, including some PEO arrangements | Online per filing; DOL bulletins | Free | (c) identify MEWA-structured PEO health plans |
| IRS CPEO list | ~120 certified entities, address, effective date (no EIN) | PDF quarterly | Free | (c) PEO universe; trust badge on quotes |
| ESAC | Accredited PEOs by state | Lookup | Free | (c) trust badge |
| TX TDLR / FL DBPR / NC, SC, CT, OK, NY lists | Licensed PEOs, status, dates | CSV daily (TX), CSV (FL), PDFs | Free | (c) where each PEO may operate; flag unlicensed quotes |
| OSHA ITA 300A/300/301 | EIN, NAICS, avg employees, hours, injury cases | Bulk CSV annual | Free | (a) verify headcount, hours, NAICS; (b) TRC/DART vs SOII as a WC risk signal; (d) prospects by hazard |
| OSHA enforcement | Inspections, violations, penalties | Bulk CSV, API (key) | Free | (b) red flags for underwriting |
| WCIRB (CA) X-Mods | Mod, class, policyholder | Connect (broker login); bulk subscription | Free login; $2.5k-$12.5k/yr bulk | (a) pre-fill CA mod; (b) WC pricing; (d) CA prospects by mod |
| PCRB (PA) | Mods via Reference; worksheets | Online; $15 worksheets with authorization | Low | (a)(b) PA mod |
| NCCI WCCV + state POC (NY, PA, FL, ID, IL) | Current WC carrier, policy number, dates; FL flags PEO policies | Per-employer lookup | Free | (a) verify carrier; detect an existing PEO |
| State loss cost filings | Loss cost per class code | PDF per state | Free | (b) estimate WC premium from payroll × class |
| IRMI crosswalk / NCCI Scopes | WC class ↔ NAICS | Paid publication | $ | (a) suggest class codes from NAICS |
| DOL Significant Provisions / state notices | SUTA wage base, new-employer rates | PDF semiannual | Free | (b) compute SUTA load; check PEO SUTA line items |
| KFF EHBS | National premiums, contributions by firm size | PDF/Excel annual | Free | (b) benchmark health quotes |
| MEPS-IC | Premiums and contributions by state × firm size | Excel annual | Free | (b) state-level benchmark |
| BLS QCEW | Wages and employment by county × NAICS | Open CSV API | Free | (a) wage sanity check; (b) payroll-based fee estimates |
| Census CBP | Establishments by size × county × NAICS | API (free key) | Free | (d) market sizing per broker territory |
| BLS SOII | Injury rates by NAICS | Tables | Free | (b) baseline for the OSHA comparison |
| PPP FOIA | Name, address, NAICS, jobs reported (2020-21) | Bulk CSV | Free | (a) weak headcount prior; (d) small-employer universe |
| SAM.gov | UEI, legal name, address, NAICS (federal contractors) | API / extracts | Free | (a) entity verification |
| OpenCorporates / SOS | Legal entity, status, officers, formation date | API | Free share-alike or paid | (a) verify legal name, status, age |
| NAPEO / 10-Ks | Industry size; public PEO WSEs, pricing and margin trends | Web/PDF, EDGAR | Free | (c) market context; (b) renewal-trend narrative |
| LinkedIn | Headcount | Scraping prohibited | n/a | Avoid; use licensed vendors |
