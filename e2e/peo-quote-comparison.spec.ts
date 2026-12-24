import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { ANON_KEY, firmUrl, GATEWAY_URL } from "./stack/config.mjs";
import { PEO_AUTHORIZATION_VERSION, peoAuthorizationText } from "../src/data/legalWording";
import { inflatedPdf } from "../src/test/blob";
import { accessToken, enterFirm, PASSWORD, signUpFirmFromNothing, withDb } from "./support/firms";

// A PEO search compared (N-3.1, N-3.2, slice 7.7; the annual total, D-2450 to D-2458), in a firm made by sign-up. The search is sent to two PEOs, each PEO's
// quote is recorded on its quote's page through the Record the quote form, and the opportunity's comparison lines them up: one column per PEO, alphabetical,
// the current costs first, "Not quoted" for what a quote leaves out, an annual total worked out from the certified census with what it counts, and a note.
// A revised quote replaces the PEO's column; another firm reads none of it.
//
// What the browser does here: the opportunity, recording both quotes and a revision, the comparison, and the note.
// What is placed for it, and why (as in workers-comp-search.spec.ts): the employer's answers and certification are written to the database (intake-to-pdf.spec.ts
// drives them through the screens); the PEOs and their profiles are the platform admin's to list; the sends are the database function the screen calls, made
// over the API as the agent, because this stack has no file store for the bundle the screen uploads first. Reading quote files (ADR 0030) needs that store and
// a model, so it is not driven here.

const stamp = Date.now();
const FIRM = `Copperline Advisors ${stamp}`;
const ADDRESS = `copperline-advisors-${stamp}`;
const FOUNDER = `copperline-${stamp}@example.test`;
const EMPLOYER = `fernwood-owner-${stamp}@example.test`;
const OUTSIDER = `outsider-peo-${stamp}@example.test`;
const ACCOUNT = `Fernwood Dental ${stamp}`;
// Named so the comparison's alphabetical order is known: Alder before Birch.
const ALDER = `Alder PEO ${stamp}`;
const BIRCH = `Birch PEO ${stamp}`;
const FILE_ID = `EAA-2026-${String(stamp).slice(-4)}`;

// Three W-2 employees and one contractor: $150,000 of W-2 payroll, two on employee-only cover and one on family. The current plan's rates give a current
// medical cost. These are what the annual total is worked out from.
const answers = {
  company_name: ACCOUNT,
  states: ["OR"],
  pay_frequency: "biweekly",
  employee_count: 3,
  census: [
    { first_name: "Ana", last_name: "Ruiz", classification: "w2", annual_salary: 60000, work_state: "OR", class_code: "8832", coverage_tier: "EE" },
    { first_name: "Ben", last_name: "Okafor", classification: "w2", annual_salary: 50000, work_state: "OR", class_code: "8832", coverage_tier: "EE" },
    { first_name: "Cleo", last_name: "Hart", classification: "w2", annual_salary: 40000, work_state: "OR", class_code: "8832", coverage_tier: "FAM" },
    { first_name: "Dev", last_name: "Lund", classification: "1099", work_state: "OR" },
  ],
  current_carrier: "Cascade Health",
  medical_plans: [{ name: "Cascade Silver", carrier: "Cascade Health", rate_ee: 500, rate_fam: 1500 }],
};

/** The cells of one row of the comparison, by its row header. */
const rowCells = (page: Page, header: string) =>
  page.getByRole("table", { name: "Quotes side by side" }).getByRole("row", { name: new RegExp(`^${header}`) }).getByRole("cell");

test("a PEO search is sent to two PEOs, both quotes are recorded and compared with their annual totals, a revision replaces one, and another firm sees none of it", async ({ browser, request }) => {
  test.setTimeout(180_000);
  const context = await browser.newContext();
  const page = await context.newPage();
  let opportunityId = "";
  let intakeId = "";
  const quoteRequests: Record<string, number> = {};
  const asFounder = async () => ({ apikey: ANON_KEY, Authorization: `Bearer ${await accessToken(page)}`, "x-firm-address": ADDRESS, "Content-Type": "application/json" });

  /** Opens a PEO's quote page from the opportunity's quotes panel and records its quote through the form. */
  const recordQuote = async (peo: string, fill: (form: ReturnType<Page["getByRole"]>) => Promise<void>) => {
    await page.goto(`${firmUrl(ADDRESS)}/opportunities/${opportunityId}`);
    await page.getByRole("region", { name: /^Quotes/ }).getByRole("link", { name: peo }).click();
    await expect(page).toHaveURL(new RegExp(`/quotes/${quoteRequests[peo]}$`));
    await page.getByRole("button", { name: "Record the quote" }).click();
    const form = page.getByRole("form", { name: `Record the quote from ${peo}` });
    await fill(form);
    await form.getByRole("button", { name: "Save the quote" }).click();
    await expect(form).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Details" }).getByText("Status").locator("xpath=following-sibling::dd")).toHaveText("Quoted");
  };

  try {
    await test.step("a broker signs their firm up, enters it, and Nevermore approves it and lists two PEOs", async () => {
      await signUpFirmFromNothing(page, FOUNDER, FIRM, ADDRESS);
      await enterFirm(page, ADDRESS, FOUNDER);
      await withDb(async (c) => {
        await c.query("UPDATE public.firms SET approved_at = now() WHERE address = $1", [ADDRESS]);
        for (const name of [ALDER, BIRCH]) {
          const peo = await c.query("INSERT INTO public.peos (name, line) VALUES ($1, 'peo') RETURNING id", [name]);
          await c.query(
            `INSERT INTO public.peo_profile_versions (peo_id, version, status, published_at, needed_to_quote, sources)
             VALUES ($1, 1, 'published', now(), ARRAY['company_name'], '{"answers": {"kind": "document", "name": "Submission checklist", "checked_on": "2026-11-01"}}'::jsonb)`,
            [peo.rows[0].id],
          );
        }
      });
    });

    await test.step("they add an account and a PEO search on it, which is what a new opportunity quotes unless told otherwise", async () => {
      await page.goto(`${firmUrl(ADDRESS)}/accounts`);
      await page.getByRole("button", { name: "New account" }).first().click();
      const newAccount = page.getByRole("dialog");
      await newAccount.getByLabel("Account name").fill(ACCOUNT);
      await newAccount.getByRole("button", { name: "Save account" }).click();
      await expect(page.getByRole("heading", { level: 1, name: ACCOUNT })).toBeVisible();

      await page.getByRole("button", { name: "New opportunity" }).first().click();
      const form = page.getByRole("dialog", { name: "New opportunity" });
      await expect(form.getByLabel("What is being quoted")).toHaveValue("peo");
      await form.getByRole("button", { name: "Save opportunity" }).click();
      await expect(page).toHaveURL(/\/opportunities\/[0-9a-f-]{36}/);
      opportunityId = /\/opportunities\/([0-9a-f-]{36})/.exec(page.url())![1];
      const stored = await withDb((c) => c.query("SELECT line FROM public.opportunities WHERE id = $1", [opportunityId]));
      expect(stored.rows).toEqual([{ line: "peo" }]);
    });

    await test.step("its intake is certified by the employer, who authorizes both PEOs", async () => {
      const started = await request.post(`${GATEWAY_URL}/rest/v1/rpc/start_broker_intake`, { headers: await asFounder(), data: { p_opportunity_id: opportunityId } });
      expect(started.status(), await started.text()).toBe(200);
      intakeId = ((await started.json()) as { intake_id: string }).intake_id;

      const signup = await request.post(`${GATEWAY_URL}/auth/v1/signup`, { headers: { apikey: ANON_KEY }, data: { email: EMPLOYER, password: PASSWORD } });
      expect(signup.status()).toBe(200);
      const { access_token: employerToken, user: employer } = (await signup.json()) as { access_token: string; user: { id: string } };
      const signedAt = new Date().toISOString();
      await withDb(async (c) => {
        await c.query("BEGIN");
        await c.query("SET LOCAL session_replication_role = replica");
        await c.query(
          "UPDATE public.chamber_sessions SET user_id = $2, status = 'submitted', file_id = $3, chamber_data = $4::jsonb, submission = $5::jsonb WHERE id = $1",
          [intakeId, employer.id, FILE_ID, JSON.stringify(answers), JSON.stringify({
            signer_name: "Mara Lin", signer_title: "Owner", signed_at: signedAt, consent_version: "2026-10-draft-1", consent_text: ["I certify."], chamber_data: answers, file_id: FILE_ID, version: 1,
            field_provenance: {}, documents: [],
          })],
        );
        await c.query(
          `INSERT INTO public.chamber_certifications (session_id, user_id, signer_name, signer_title, consent_version, consent_text, signed_at, data_sha256, file_id, version, chamber_data, field_provenance, documents)
           VALUES ($1, $2, 'Mara Lin', 'Owner', '2026-10-draft-1', 'I certify.', $3, 'e2e', $4, 1, $5::jsonb, '{}'::jsonb, '[]'::jsonb)`,
          [intakeId, employer.id, signedAt, FILE_ID, JSON.stringify(answers)],
        );
        await c.query("COMMIT");
        await c.query("UPDATE public.submission_workflow SET status = 'ready_for_market' WHERE session_id = $1", [intakeId]);
        await c.query(
          "INSERT INTO public.broker_mailboxes (user_id, provider, address, scope, token_ciphertext, token_iv) SELECT id, 'google', email, 'https://www.googleapis.com/auth/gmail.send', 'sealed', 'iv' FROM auth.users WHERE email = $1",
          [FOUNDER],
        );
      });
      for (const peo of [ALDER, BIRCH]) {
        const authorized = await request.post(`${GATEWAY_URL}/rest/v1/rpc/set_peo_authorization`, {
          headers: { apikey: ANON_KEY, Authorization: `Bearer ${employerToken}`, "Content-Type": "application/json" },
          data: { p_session_id: intakeId, p_peo: peo, p_authorized: true, p_version: PEO_AUTHORIZATION_VERSION, p_text: peoAuthorizationText(peo) },
        });
        expect(authorized.status(), `${peo} is authorized: ${await authorized.text()}`).toBe(200);
      }
    });

    await test.step("Choose PEOs offers both, and the search is sent to each", async () => {
      await page.goto(`${firmUrl(ADDRESS)}/opportunities/${opportunityId}`);
      await page.getByRole("region", { name: /^Quotes/ }).getByRole("button", { name: "Choose PEOs" }).click();
      const choosing = page.getByRole("region", { name: "Send to several PEOs" });
      for (const peo of [ALDER, BIRCH]) await expect(choosing.getByRole("checkbox", { name: peo })).toBeVisible();
      // The send as the screen makes it once the bundle is stored (send_to_peo), over the API as the agent (see the note at the top).
      for (const peo of [ALDER, BIRCH]) {
        const sent = await request.post(`${GATEWAY_URL}/rest/v1/rpc/send_to_peo`, {
          headers: await asFounder(),
          data: { p_session_id: intakeId, p_peo: peo, p_to: ["quotes@peo.example"], p_subject: `${ACCOUNT}: ${FILE_ID}`, p_note: "Here is Fernwood Dental." },
        });
        expect(sent.status(), await sent.text()).toBe(200);
        quoteRequests[peo] = ((await sent.json()) as { quote_request_id: number }).quote_request_id;
      }
    });

    await test.step("before any quote, the comparison has a column for each PEO, alphabetical, after the current costs, each saying it was sent", async () => {
      await page.reload();
      const table = page.getByRole("table", { name: "Quotes side by side" });
      await expect(table.getByRole("columnheader")).toHaveText(["Cost area", "Current costsFrom the certified intake", ALDER, BIRCH]);
      await expect(table.getByRole("rowheader")).toHaveText(["Status", "Expires", "Administrative fee", "One-off fees", "Workers' comp", "Unemployment tax", "Medical", "Annual total", "How it is worked out"]);
      await expect(rowCells(page, "Status")).toHaveText(["—", "Sent", "Sent"]);
    });

    await test.step("Alder's estimate is recorded: a per-employee fee and medical rates for both tiers on the census", async () => {
      await recordQuote(ALDER, async (form) => {
        await form.getByLabel("Estimate or firm offer").selectOption("estimate");
        await form.getByLabel("Admin fee", { exact: true }).fill("85");
        await form.getByLabel("Admin fee basis").selectOption("per_employee_per_month");
        await form.getByRole("button", { name: "Add a medical rate" }).click();
        await form.getByLabel("Medical rate 1 plan").fill("Gold PPO");
        await form.getByLabel("Medical rate 1 tier").selectOption("employee_only");
        await form.getByLabel("Medical rate 1 monthly rate per employee").fill("620");
        await form.getByRole("button", { name: "Add a medical rate" }).click();
        await form.getByLabel("Medical rate 2 plan").fill("Gold PPO");
        await form.getByLabel("Medical rate 2 tier").selectOption("family");
        await form.getByLabel("Medical rate 2 monthly rate per employee").fill("1800");
      });
    });

    await test.step("Birch's firm offer is recorded: a percent-of-payroll fee and a setup fee, and no medical", async () => {
      await recordQuote(BIRCH, async (form) => {
        await form.getByLabel("Estimate or firm offer").selectOption("firm_offer");
        await form.getByLabel("Admin fee", { exact: true }).fill("3.1");
        await form.getByLabel("Admin fee basis").selectOption("percent_of_payroll");
        await form.getByRole("button", { name: "Add a one-off fee" }).click();
        await form.getByLabel("One-off fee 1 name").fill("Setup");
        await form.getByLabel("One-off fee 1 amount").fill("500");
      });
    });

    await test.step("the comparison lines the two quotes up, says what each leaves out, and works out each annual total from the census", async () => {
      await page.goto(`${firmUrl(ADDRESS)}/opportunities/${opportunityId}`);
      await expect(rowCells(page, "Status")).toHaveText(["—", "Estimate", "Firm offer"]);
      await expect(rowCells(page, "Administrative fee")).toHaveText(["—", "$85.00 per employee per month", "3.1% of payroll"]);
      await expect(rowCells(page, "One-off fees")).toHaveText(["—", "Not quoted", "Setup: $500.00"]);
      await expect(rowCells(page, "Workers' comp")).toHaveText(["—", "Not quoted", "Not quoted"]);
      await expect(rowCells(page, "Medical").nth(2)).toHaveText("Not quoted");
      await expect(rowCells(page, "Medical").nth(1)).toContainText("Gold PPO");
      // Current medical: the plan's employee-only rate for two and family rate for one, for a year: (2 x 500 + 1500) x 12 = $30,000.
      await expect(rowCells(page, "Medical").nth(0)).toContainText("$30,000.00");
      // Alder: the fee for three W-2 employees (the contractor is not charged), 85 x 3 x 12 = $3,060; medical (2 x 620 + 1800) x 12 = $36,480. Together $39,540.
      // Birch: 3.1% of the $150,000 W-2 payroll = $4,650, and the $500 setup fee: $5,150. Medical it left out is Not quoted, so it is in neither list (D-2452).
      const totals = rowCells(page, "Annual total");
      await expect(totals.nth(1)).toHaveText("$39,540.00Counts: Administrative fee, Medical");
      await expect(totals.nth(2)).toHaveText("$5,150.00Counts: Administrative fee, One-off fees");
    });

    await test.step("a note about one PEO's cost area is added, and the comparison shows who it is about and who wrote it", async () => {
      const notes = page.getByRole("region", { name: "Notes" });
      await notes.getByLabel("About").selectOption({ label: BIRCH });
      await notes.getByLabel("Cost area").selectOption({ label: "Medical" });
      await notes.getByLabel("Note").fill("Birch will quote medical once it has the renewal.");
      await notes.getByRole("button", { name: "Add note" }).click();
      const added = notes.getByRole("listitem").filter({ hasText: "Birch will quote medical once it has the renewal." });
      await expect(added).toBeVisible();
      await expect(added).toContainText("Internal");
      await expect(added).toContainText(BIRCH);
      await page.reload();
      await expect(page.getByRole("region", { name: "Notes" }).getByText("Birch will quote medical once it has the renewal.")).toBeVisible();
    });

    await test.step("Birch's revised quote adds medical; its column shows the revision, and the first is kept as an earlier quote", async () => {
      await recordQuote(BIRCH, async (form) => {
        await form.getByLabel("Estimate or firm offer").selectOption("firm_offer");
        await form.getByLabel("Admin fee", { exact: true }).fill("2.9");
        await form.getByLabel("Admin fee basis").selectOption("percent_of_payroll");
        await form.getByRole("button", { name: "Add a medical rate" }).click();
        await form.getByLabel("Medical rate 1 plan").fill("Silver HMO");
        await form.getByLabel("Medical rate 1 tier").selectOption("employee_only");
        await form.getByLabel("Medical rate 1 monthly rate per employee").fill("540");
        await form.getByRole("button", { name: "Add a medical rate" }).click();
        await form.getByLabel("Medical rate 2 plan").fill("Silver HMO");
        await form.getByLabel("Medical rate 2 tier").selectOption("family");
        await form.getByLabel("Medical rate 2 monthly rate per employee").fill("1600");
      });
      await expect(page.getByRole("region", { name: "Earlier quotes" })).toContainText("Superseded");
      const stored = await withDb((c) => c.query("SELECT count(*)::int AS n FROM public.quotes WHERE quote_request_id = $1", [quoteRequests[BIRCH]]));
      expect(stored.rows).toEqual([{ n: 2 }]);

      await page.goto(`${firmUrl(ADDRESS)}/opportunities/${opportunityId}`);
      await expect(rowCells(page, "Administrative fee").nth(2)).toHaveText("2.9% of payroll");
      await expect(rowCells(page, "One-off fees").nth(2)).toHaveText("Not quoted");
      await expect(rowCells(page, "Medical").nth(2)).toContainText("Silver HMO");
      // 2.9% of $150,000 = $4,350; medical (2 x 540 + 1600) x 12 = $32,160. Together $36,510.
      await expect(rowCells(page, "Annual total").nth(2)).toContainText("$36,510.00");
    });

    await test.step("an outside firm is not offered the client's copy; once it may make one, its owner sets a logo and downloads the PDF of the quotes picked (BR-4.2, BR-4.3)", async () => {
      await expect(page.getByRole("button", { name: "Make the client's copy" })).toHaveCount(0);
      const allowed = (body: string) => withDb((c) => c.query(`CREATE OR REPLACE FUNCTION public.client_comparison_allowed(p_firm_id uuid) RETURNS boolean LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$ ${body} $$`));
      // What counsel's yes would change (QP-D2), put back after.
      await allowed("SELECT p_firm_id IS NOT NULL");
      try {
        await page.goto(`${firmUrl(ADDRESS)}/settings`);
        // A corner of the page stands in for a logo: any picture is drawn again as a PNG before it is kept.
        const picture = await page.screenshot({ clip: { x: 0, y: 0, width: 300, height: 100 } });
        await page.getByLabel("Choose a PNG or JPEG").setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: picture });
        await expect(page.getByRole("img", { name: "Your firm's logo" })).toBeVisible();
        await page.goto(`${firmUrl(ADDRESS)}/opportunities/${opportunityId}`);
        await page.getByRole("button", { name: "Make the client's copy" }).click();
        const dialog = page.getByRole("dialog", { name: "The client's copy" });
        // Catches: the Download button below the foot of a short screen, with no way to scroll to it.
        const size = page.viewportSize()!;
        await page.setViewportSize({ width: 390, height: 320 });
        await dialog.getByRole("button", { name: "Download PDF" }).scrollIntoViewIfNeeded();
        await expect(dialog.getByRole("button", { name: "Download PDF" })).toBeInViewport({ ratio: 1 });
        await page.setViewportSize(size);
        await expect(dialog).toContainText("your firm's logo");
        await dialog.getByRole("checkbox", { name: new RegExp(ALDER) }).setChecked(false);
        await dialog.getByRole("checkbox", { name: new RegExp(BIRCH) }).setChecked(true);
        const downloading = page.waitForEvent("download");
        await dialog.getByRole("button", { name: "Download PDF" }).click();
        const file = await downloading;
        expect(file.suggestedFilename()).toMatch(/^fernwood-dental-\d+-quote-comparison-\d{4}-\d{2}-\d{2}\.pdf$/);
        const text = inflatedPdf(readFileSync(await file.path()));
        expect(text).toContain("Birch PEO");
        expect(text).toContain("$36,510.00");
        expect(text).toContain("/Subtype /Image");
        expect(text).not.toContain("Alder PEO");
        // The note added above is internal.
        expect(text).not.toContain("Birch will quote medical");
      } finally {
        await allowed("SELECT COALESCE(p_firm_id = public.default_firm_id(), false)");
      }
    });

    await test.step("nothing is shared with the client as shipped; once it may be, the broker shares Birch, and the employer reads it and says they want it (#85)", async () => {
      await expect(page.getByRole("button", { name: "Share with the client" })).toHaveCount(0);
      const on = (body: string) => withDb((c) => c.query(`CREATE OR REPLACE FUNCTION public.client_quotes_on(p_firm_id uuid) RETURNS boolean LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$ ${body} $$`));
      // What recording counsel's wording would change, put back after.
      await on("SELECT p_firm_id IS NOT NULL");
      const theirs = await browser.newContext({ viewport: { width: 390, height: 844 } });
      try {
        await page.reload();
        await page.getByRole("button", { name: "Share with the client" }).click();
        const dialog = page.getByRole("dialog", { name: "Share with the client" });
        await dialog.getByRole("checkbox", { name: ALDER }).setChecked(false);
        await dialog.getByRole("checkbox", { name: BIRCH }).setChecked(true);
        await dialog.getByRole("button", { name: "Share", exact: true }).click();
        await expect(page.getByText(`The client sees ${BIRCH}`)).toBeVisible();

        const client = await theirs.newPage();
        await client.goto("/login");
        await client.getByLabel("Email").fill(EMPLOYER);
        await client.getByLabel("Password").fill(PASSWORD);
        await client.getByRole("button", { name: "Sign In", exact: true }).click();
        await expect(client).not.toHaveURL(/\/login/);
        await client.goto(`/manuscript?session=${intakeId}`);
        const quotes = client.getByRole("region", { name: "Your quotes", exact: true });
        await expect(quotes.getByRole("columnheader")).toHaveText([BIRCH]);
        await expect(quotes.getByRole("row", { name: /^Annual total/ })).toContainText("$36,510.00");
        await expect(quotes).not.toContainText("Birch will quote medical");
        await client.screenshot({ path: "e2e/.output/my-quotes.png", fullPage: false });
        await quotes.getByRole("button", { name: `I want ${BIRCH}'s quote` }).click();
        await quotes.getByRole("button", { name: "Tell my advisor" }).click();
        await expect(quotes.getByText(`You told your advisor you want ${BIRCH}'s quote.`)).toBeVisible();

        await page.reload();
        await expect(page.getByText(`The client wants ${BIRCH}'s quote`)).toBeVisible();
      } finally {
        await theirs.close();
        await on("SELECT false");
      }
      await page.reload();
      await expect(page.getByRole("button", { name: `Mark ${BIRCH} as the one chosen` })).toBeVisible();
      await expect(page.getByRole("button", { name: /Share/ })).toHaveCount(0);
    });

    await test.step("an underwriter Birch's broker let in reads what was sent to Birch and nothing of Alder's, and the broker sees that they opened it (#87)", async () => {
      const on = (body: string) => withDb((c) => c.query(`CREATE OR REPLACE FUNCTION public.peo_portal_on(p_firm_id uuid) RETURNS boolean LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$ ${body} $$`));
      const underwriter = `underwriter-${stamp}@example.test`;
      const signup = await request.post(`${GATEWAY_URL}/auth/v1/signup`, { headers: { apikey: ANON_KEY }, data: { email: underwriter, password: PASSWORD } });
      expect(signup.status()).toBe(200);
      // The files the screen makes and stores with each send: their list, which is what the portal reads (this stack has no file store).
      for (const peo of [ALDER, BIRCH]) {
        const issued = await request.post(`${GATEWAY_URL}/rest/v1/rpc/issue_bundle_link`, { headers: await asFounder(), data: {
          p_quote_request_id: quoteRequests[peo], p_version: 1, p_folder: crypto.randomUUID(), p_open_items: ["Loss runs for 2024"],
          p_files: [{ name: `${FILE_ID}-packet-v1.pdf`, what: "The packet" }, { name: `${FILE_ID}-census-v1.xlsx`, what: "The census" }],
        } });
        expect(issued.status(), await issued.text()).toBe(200);
      }
      // The invitation the peo-portal function records and emails: this stack has no mail, and signs people in by password.
      await withDb((c) => c.query("INSERT INTO public.peo_underwriters (firm_id, peo_id, email) SELECT f.id, p.id, $3 FROM public.firms f, public.peos p WHERE f.address = $1 AND p.name = $2", [ADDRESS, BIRCH, underwriter]));
      const theirs = await browser.newContext({ viewport: { width: 390, height: 844 } });
      try {
        const portal = await theirs.newPage();
        await portal.goto("/portal");
        await expect(portal.getByLabel("The email address you were invited at")).toBeVisible();
        await portal.goto("/login");
        await portal.getByLabel("Email").fill(underwriter);
        await portal.getByLabel("Password").fill(PASSWORD);
        await portal.getByRole("button", { name: "Sign In", exact: true }).click();
        await expect(portal).not.toHaveURL(/\/login/);
        await portal.goto("/portal");
        await expect(portal.getByText("Nothing is open to you now.")).toBeVisible();

        await on("SELECT p_firm_id IS NOT NULL");
        await portal.reload();
        await portal.screenshot({ path: "e2e/.output/portal-terms.png", fullPage: true });
        await portal.getByRole("button", { name: "I agree" }).click();
        const list = portal.getByRole("list", { name: "Submissions" });
        await expect(list.getByRole("listitem")).toHaveCount(1);
        await expect(list).toContainText(`for ${BIRCH}`);
        await list.getByRole("button", { name: `Open ${ACCOUNT}` }).click();
        await expect(portal.getByRole("list", { name: "Files" }).getByRole("listitem").first()).toBeVisible();
        await portal.screenshot({ path: "e2e/.output/portal-submission.png", fullPage: true });
        // Alder's, by its number.
        await portal.goto(`/portal?submission=${quoteRequests[ALDER]}`);
        await expect(portal.getByRole("alert")).toContainText("This submission isn't open to you.");

        const logged = await withDb((c) => c.query("SELECT quote_request_id::int AS id, new_value, changed_by_email FROM public.quote_request_events WHERE field LIKE 'portal%'"));
        expect(logged.rows).toEqual([{ id: quoteRequests[BIRCH], new_value: "Version 1", changed_by_email: underwriter }]);

        await page.goto(`${firmUrl(ADDRESS)}/advisor/peos`);
        await page.getByRole("navigation", { name: "Choose a PEO" }).getByRole("link", { name: BIRCH }).click();
        const access = page.getByRole("region", { name: `Who can sign in at ${BIRCH}` });
        await expect(access.getByText(/Signed in and agreed to the terms/)).toBeVisible();
        await access.screenshot({ path: "e2e/.output/portal-access.png" });
        await access.getByRole("button", { name: `Remove ${underwriter}` }).click();
        await expect(access.getByText(`Nobody at ${BIRCH} can sign in yet.`)).toBeVisible();
        await portal.goto("/portal");
        await expect(portal.getByText("Nothing is open to you now.")).toBeVisible();
      } finally {
        await theirs.close();
        await on("SELECT false");
      }
      await page.goto(`${firmUrl(ADDRESS)}/opportunities/${opportunityId}`);
    });

    await test.step("Mark the one chosen under Birch opens Mark won with Birch's quote picked (D-2472); closing it marks nothing", async () => {
      await page.getByRole("button", { name: `Mark ${BIRCH} as the one chosen` }).click();
      const close = page.getByRole("dialog");
      await expect(close.getByRole("radio", { name: /Won/ })).toBeChecked();
      await expect(close.getByRole("radio", { name: new RegExp(BIRCH) })).toBeChecked();
      await expect(close.getByRole("radio", { name: new RegExp(ALDER) })).not.toBeChecked();
      await close.getByRole("button", { name: "Cancel" }).click();
      await expect(close).toHaveCount(0);
      const stored = await withDb((c) => c.query("SELECT won_at FROM public.opportunities WHERE id = $1", [opportunityId]));
      expect(stored.rows).toEqual([{ won_at: null }]);
    });

    await test.step("someone of no firm, and so of another, reads none of it over the API with their own sign-in", async () => {
      const signup = await request.post(`${GATEWAY_URL}/auth/v1/signup`, { headers: { apikey: ANON_KEY }, data: { email: OUTSIDER, password: PASSWORD } });
      const { access_token: token } = (await signup.json()) as { access_token: string };
      for (const address of [ADDRESS, ""]) {
        const headers = { apikey: ANON_KEY, Authorization: `Bearer ${token}`, ...(address ? { "x-firm-address": address } : {}), "Content-Type": "application/json" };
        for (const table of ["quote_requests", "quotes"]) {
          const res = await request.get(`${GATEWAY_URL}/rest/v1/${table}?select=id`, { headers });
          expect(await res.json(), `${table} read by an outsider at "${address}"`).toEqual([]);
        }
        // The notes are closed to the API altogether: they are read only through the comparison, which refuses someone who isn't the account's.
        const notes = await request.get(`${GATEWAY_URL}/rest/v1/quote_comparison_notes?select=id`, { headers });
        expect(notes.status(), `the notes table read by an outsider at "${address}"`).toBe(403);
        const firmId = (await withDb((c) => c.query("SELECT id FROM public.firms WHERE address = $1", [ADDRESS]))).rows[0].id;
        const comparison = await request.post(`${GATEWAY_URL}/rest/v1/rpc/opportunity_quote_comparison`, { headers, data: { p_firm_id: firmId, p_opportunity_id: opportunityId } });
        expect(comparison.status(), `the comparison read by an outsider at "${address}": ${await comparison.text()}`).not.toBe(200);
        expect(await comparison.text()).not.toContain("Birch will quote medical");
      }
      // The agent reads the same quotes and the comparison by the same requests, so the refusals above are the rule's doing.
      const mine = await request.get(`${GATEWAY_URL}/rest/v1/quotes?select=quote_request_id`, { headers: await asFounder() });
      expect(((await mine.json()) as unknown[]).length).toBe(3);
      const firmId = (await withDb((c) => c.query("SELECT id FROM public.firms WHERE address = $1", [ADDRESS]))).rows[0].id;
      const comparison = await request.post(`${GATEWAY_URL}/rest/v1/rpc/opportunity_quote_comparison`, { headers: await asFounder(), data: { p_firm_id: firmId, p_opportunity_id: opportunityId } });
      expect(comparison.status()).toBe(200);
      expect(await comparison.text()).toContain("Birch will quote medical");
    });
  } finally {
    await context.close();
  }
});
