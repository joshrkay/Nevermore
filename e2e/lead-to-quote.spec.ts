import { expect, test, type Page } from "@playwright/test";
import { firmUrl } from "./stack/config.mjs";
import { enterFirm, signUpFirmFromNothing, withDb } from "./support/firms";

// From a lead to a quote (CRM-L2.2, CRM-Q2.1, CRM-Q2.2; #242), in a firm made by sign-up, with nothing placed by SQL but the firm's approval. Two ways:
//  - a lead with nothing to decide is converted in one click, and the Converted banner's Start a quote opens New quote at the opportunity it became;
//  - a lead whose business is already an account opens the Convert dialog, where the account is chosen and "Convert and start a quote" opens New quote at once.
// Either way step 2's Start the intake starts the intake on that opportunity, and the database holds the account, opportunity and intake it made.
// What comes after (the employer certifies, the search is sent, quotes recorded and compared) is peo-quote-comparison.spec.ts.

const stamp = Date.now();
const FIRM = `Larkspur Benefits ${stamp}`;
const ADDRESS = `larkspur-benefits-${stamp}`;
const FOUNDER = `larkspur-${stamp}@example.test`;
const BUSINESS = `Thornbury Cabinets ${stamp}`;

async function addLead(page: Page, fields: { name: string; business: string; email?: string; phone?: string }) {
  await page.goto(`${firmUrl(ADDRESS)}/leads`);
  await page.getByRole("button", { name: "New lead" }).first().click();
  const form = page.getByRole("form", { name: "New lead form" });
  await form.getByLabel("Name").fill(fields.name);
  await form.getByLabel("Business").fill(fields.business);
  if (fields.email) await form.getByLabel("Email").fill(fields.email);
  if (fields.phone) await form.getByLabel("Phone").fill(fields.phone);
  await form.getByLabel("Employees").fill("14");
  await form.getByRole("button", { name: "Save lead" }).click();
  await page.getByRole("link", { name: fields.name }).click();
  await expect(page.getByRole("heading", { level: 1, name: fields.name })).toBeVisible();
}

/** New quote's step 2, over the lead: Start the intake, then the intake drawn in the dialog. Returns the opportunity's id from the address. */
async function startTheIntake(page: Page): Promise<string> {
  await expect(page).toHaveURL(/\/new-quote\/[0-9a-f-]{36}/);
  const opportunityId = /\/new-quote\/([0-9a-f-]{36})/.exec(page.url())![1];
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText(BUSINESS).first()).toBeVisible();
  await dialog.getByRole("button", { name: "Start the intake" }).click();
  await expect(dialog.getByText(/answers in/).first()).toBeVisible();
  return opportunityId;
}

const intakeOf = async (opportunityId: string) =>
  (await withDb((c) =>
    c.query(
      `SELECT a.name AS account, o.line, (s.id IS NOT NULL) AS has_intake, (s.started_by IS NOT NULL) AS started_by_firm
         FROM public.opportunities o JOIN public.accounts a ON a.id = o.account_id LEFT JOIN public.chamber_sessions s ON s.id = o.intake_id
        WHERE o.id = $1`,
      [opportunityId],
    ),
  )).rows;

test("a lead becomes a quote: converted in one click and started from the banner, or converted from the dialog onto its account and started at once", async ({ page }) => {
  test.setTimeout(180_000);

  await test.step("a broker signs their firm up and enters it, and Nevermore approves it", async () => {
    await signUpFirmFromNothing(page, FOUNDER, FIRM, ADDRESS);
    await enterFirm(page, ADDRESS, FOUNDER);
    await withDb((c) => c.query("UPDATE public.firms SET approved_at = now() WHERE address = $1", [ADDRESS]));
  });

  let first = "";
  await test.step("a lead with a person and an email is converted in one click, and the banner's Start a quote opens New quote at its opportunity", async () => {
    await addLead(page, { name: "Ivy Thornbury", business: BUSINESS, email: `ivy-${stamp}@thornbury.example` });
    await page.getByRole("button", { name: /^Convert/ }).click();
    const banner = page.getByRole("note", { name: "Converted" });
    await expect(banner).toBeVisible();
    const made = await banner.getByRole("link", { name: `${BUSINESS} – PEO search` }).getAttribute("href");
    // The toast's Start a quote is gone in seconds; the banner's stays.
    await banner.getByRole("button", { name: "Start a quote" }).click();
    first = await startTheIntake(page);
    expect(made).toBe(`/opportunities/${first}`);
    expect(await intakeOf(first)).toEqual([{ account: BUSINESS, line: "peo", has_intake: true, started_by_firm: true }]);
  });

  await test.step("a second lead at the same business opens the Convert dialog; it is put on the account, and Convert and start a quote opens New quote at once", async () => {
    await addLead(page, { name: "Owen Pike", business: BUSINESS, phone: "(503) 555-0199" });
    await page.getByRole("button", { name: /^Convert/ }).click();
    const convert = page.getByRole("dialog", { name: "Convert Owen Pike" });
    await convert.getByRole("radio", { name: `Use ${BUSINESS}` }).check();
    await convert.getByLabel("Opportunity name").fill(`${BUSINESS} – renewal`);
    await convert.getByRole("button", { name: "Convert and start a quote" }).click();
    const second = await startTheIntake(page);
    expect(second).not.toBe(first);
    expect(await intakeOf(second)).toEqual([{ account: BUSINESS, line: "peo", has_intake: true, started_by_firm: true }]);
    const accounts = await withDb((c) =>
      c.query("SELECT count(*)::int AS n FROM public.accounts a JOIN public.firms f ON f.id = a.firm_id WHERE f.address = $1 AND a.name = $2", [ADDRESS, BUSINESS]),
    );
    expect(accounts.rows).toEqual([{ n: 1 }]);
  });

  await test.step("the intake waits on the opportunity's page, where Continue the intake goes back to it", async () => {
    await page.goto(`${firmUrl(ADDRESS)}/opportunities/${first}`);
    await expect(page.getByRole("region", { name: /^Intake/ }).getByRole("link", { name: "Continue the intake" })).toBeVisible();
  });
});
