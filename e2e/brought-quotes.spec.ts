import { expect, test, type Page } from "@playwright/test";
import { ANON_KEY, firmUrl, GATEWAY_URL } from "./stack/config.mjs";
import { accessToken, enterFirm, signUpFirmFromNothing, withDb } from "./support/firms";

// Quotes a broker already has, compared (docs/adr/0037), in a firm made by sign-up: an opportunity with no intake, the files of two PEOs chosen together, each PEO's quote
// checked and saved, a third typed in, annual totals from the company's numbers as typed, one removed; another firm reads none of it.
//
// What stands in: read-quote-document's answer for each file. This stack has no model to read one; the function is tested in supabase/functions/read-quote-document.

const stamp = Date.now();
const FIRM = `Sorrel Benefits ${stamp}`;
const ADDRESS = `sorrel-benefits-${stamp}`;
const FOUNDER = `sorrel-${stamp}@example.test`;
const OTHER_ADDRESS = `tansy-benefits-${stamp}`;
const OTHER = `tansy-${stamp}@example.test`;
const ACCOUNT = `Larkspur Dental ${stamp}`;

const READINGS: Record<string, { peo: string; draft: object; sources: object }> = {
  "alder proposal.pdf": { peo: "Alder PEO", draft: { kind: "firm_offer", adminFee: 100, adminFeeBasis: "per_employee_per_month", expiresOn: "2099-01-31" }, sources: { adminFee: "Page 2" } },
  "alder rates.pdf": { peo: "ALDER PEO", draft: { medical: [{ plan: "Gold", tier: "employee_only", monthly: 600 }, { plan: "Gold", tier: "family", monthly: 1500 }], workersComp: [{ state: "OR", class_code: "8832", rate: 0.5 }] }, sources: {} },
  "birch quote.pdf": { peo: "Birch PEO", draft: { kind: "estimate", adminFee: 2.5, adminFeeBasis: "percent_of_payroll" }, sources: {} },
};

const row = (page: Page, header: string) => page.getByRole("table", { name: "Quotes side by side" }).getByRole("row", { name: new RegExp(`^${header}`) }).getByRole("cell");

test("a broker compares quotes they already have, with no intake and nothing sent, and another firm sees none of it", async ({ browser, request }) => {
  test.setTimeout(150_000);
  const context = await browser.newContext();
  const page = await context.newPage();
  const panel = page.getByRole("region", { name: /^Add quotes you already have/ });
  let opportunityId = "";

  await test.step("a firm, an account and a PEO search on it", async () => {
    await signUpFirmFromNothing(page, FOUNDER, FIRM, ADDRESS);
    await enterFirm(page, ADDRESS, FOUNDER);
    await withDb((c) => c.query("UPDATE public.firms SET approved_at = now() WHERE address = $1", [ADDRESS]));
    await page.goto(`${firmUrl(ADDRESS)}/accounts`);
    await page.getByRole("button", { name: "New account" }).first().click();
    const account = page.getByRole("dialog");
    await account.getByLabel("Account name").fill(ACCOUNT);
    await account.getByRole("button", { name: "Save account" }).click();
    await expect(page.getByRole("heading", { level: 1, name: ACCOUNT })).toBeVisible();
    await page.getByRole("button", { name: "New opportunity" }).first().click();
    await page.getByRole("dialog", { name: "New opportunity" }).getByRole("button", { name: "Save opportunity" }).click();
    await expect(page).toHaveURL(/\/opportunities\/[0-9a-f-]{36}/);
    opportunityId = /\/opportunities\/([0-9a-f-]{36})/.exec(page.url())![1];
  });

  await test.step("both PEOs' files are chosen together and sorted by PEO", async () => {
    await page.route("**/functions/v1/read-quote-document", async (route) => {
      if (route.request().method() === "OPTIONS") return route.fulfill({ status: 200, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*" } });
      const name = /filename="([^"]+)"/.exec(route.request().postDataBuffer()!.toString("latin1"))![1];
      const r = READINGS[name];
      await route.fulfill({ status: 200, headers: { "Access-Control-Allow-Origin": "*" }, json: { status: "proposed", proposal: { draft: r.draft, sources: r.sources }, about: { is_quote: true, peo_name: r.peo } } });
    });
    await panel.getByLabel("Quote files").setInputFiles(Object.keys(READINGS).map((name) => ({ name, mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7") })));
    await expect(page.getByRole("region", { name: /Birch PEO's quote/ })).toContainText("from 1 file");
    await expect(page.getByRole("region", { name: /Alder PEO's quote/i })).toContainText("from 2 files");
  });

  await test.step("each is checked and saved, and a third typed in", async () => {
    for (const peo of ["Alder PEO", "Birch PEO"]) {
      await panel.getByRole("button", { name: new RegExp(`Check and save ${peo}'s quote`, "i") }).click();
      await page.getByRole("form", { name: new RegExp(`Record the quote from ${peo}`, "i") }).getByRole("button", { name: "Save the quote" }).click();
      await expect(page.getByRole("form", { name: /Record the quote/ })).toHaveCount(0);
    }
    await panel.getByRole("button", { name: "Type a quote in" }).click();
    await panel.getByLabel("Which PEO is it from?").fill("Cedar PEO");
    await panel.getByRole("button", { name: "Continue" }).click();
    const form = page.getByRole("form", { name: "Record the quote from Cedar PEO" });
    await form.getByLabel("Estimate or firm offer").selectOption("estimate");
    await form.getByLabel("Admin fee", { exact: true }).fill("80");
    await form.getByLabel("Admin fee basis").selectOption("per_employee_per_month");
    await form.getByRole("button", { name: "Save the quote" }).click();
    await expect(panel.getByRole("button", { name: "Change Cedar PEO's quote" })).toBeVisible();
    const stored = await withDb((c) => c.query("SELECT lower(peo_name) AS peo, file_names FROM public.brought_quotes WHERE opportunity_id = $1 ORDER BY 1", [opportunityId]));
    expect(stored.rows.map((r) => [r.peo, [...r.file_names].sort()])).toEqual([["alder peo", ["alder proposal.pdf", "alder rates.pdf"]], ["birch peo", ["birch quote.pdf"]], ["cedar peo", []]]);
  });

  await test.step("the comparison lines them up, and works out totals from the numbers typed", async () => {
    await expect(row(page, "Administrative fee")).toHaveText(["$100.00 per employee per month", "2.5% of payroll", "$80.00 per employee per month"]);
    await expect(row(page, "Medical").nth(1)).toHaveText("Not quoted");
    await page.getByLabel("Employees", { exact: true }).fill("10");
    await page.getByLabel("Yearly payroll, OR 8832 ($)").fill("400,000");
    await page.getByLabel("On medical: employee only").fill("6");
    await page.getByLabel("On medical: family").fill("2");
    await page.getByLabel("On medical: employee and spouse").fill("0");
    await page.getByLabel("On medical: employee and children").fill("0");
    // Alder: 100 × 10 × 12, then 400,000 ÷ 100 × 0.5, then 12 × (6 × 600 + 2 × 1,500). Birch: 2.5% of 400,000. Cedar: 80 × 10 × 12.
    await expect(row(page, "Annual total").nth(0)).toContainText("$93,200.00");
    await expect(row(page, "Annual total").nth(1)).toContainText("$10,000.00");
    await expect(row(page, "Annual total").nth(2)).toContainText("$9,600.00");
    await expect(page.getByText(/These totals don't count the same costs/)).toBeVisible();
  });

  await test.step("a fee that holds the payroll taxes is marked, and the others' totals show theirs", async () => {
    await panel.getByRole("button", { name: "Change Cedar PEO's quote" }).click();
    const form = page.getByRole("form", { name: "Record the quote from Cedar PEO" });
    await form.getByLabel(/^Payroll taxes/).check();
    await form.getByRole("button", { name: "Save the quote" }).click();
    await expect(row(page, "Administrative fee").nth(2)).toHaveText("$80.00 per employee per month, which includes payroll taxes");
    // Cedar's own is unchanged. Birch: 10,000, then 7.65% of 400,000 and 10 × 42.
    await expect(row(page, "Annual total").nth(2)).toContainText("$9,600.00");
    await expect(row(page, "Annual total").nth(1)).toContainText("$41,020.00");
  });

  await test.step("one is removed, and what is left is there after a reload", async () => {
    await panel.getByRole("button", { name: "Remove Cedar PEO's quote…" }).click();
    await panel.getByRole("button", { name: "Remove Cedar PEO's quote", exact: true }).click();
    await expect(page.getByRole("columnheader", { name: /Cedar PEO/ })).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole("columnheader", { name: /Birch PEO/ })).toBeVisible();
    await expect(page.getByRole("columnheader", { name: /Cedar PEO/ })).toHaveCount(0);
  });

  await test.step("another firm is told there is no such opportunity", async () => {
    const other = await (await browser.newContext()).newPage();
    await signUpFirmFromNothing(other, OTHER, `Tansy Benefits ${stamp}`, OTHER_ADDRESS);
    await enterFirm(other, OTHER_ADDRESS, OTHER);
    const firm = await withDb((c) => c.query("SELECT id FROM public.firms WHERE address = $1", [OTHER_ADDRESS]));
    const answer = await request.post(`${GATEWAY_URL}/rest/v1/rpc/brought_quotes_list`, {
      headers: { apikey: ANON_KEY, Authorization: `Bearer ${await accessToken(other)}`, "x-firm-address": OTHER_ADDRESS, "Content-Type": "application/json" },
      data: { p_firm_id: firm.rows[0].id, p_opportunity_id: opportunityId },
    });
    expect(answer.status()).toBe(404);
    expect(await answer.text()).not.toContain("Alder");
  });
});
