import { expect, test } from "@playwright/test";
import { firmUrl } from "./stack/config.mjs";
import { enterFirm, signUpFirmFromNothing, withDb } from "./support/firms";

// A contracted broker's two minutes (Q-1.3, L-2.4, docs/adr/0035): an owner says which PEO the firm has a contract with, checks a business against each PEO's
// published rules with the firm's own PEO first, and starts a quote with the answers already on the new account and on its intake.

const stamp = Date.now();
const FIRM = `precheck-${stamp}`;
const MINE = `Zephyr PEO ${stamp}`;
const OTHER = `Aspen PEO ${stamp}`;

test("an owner marks a PEO contracted, pre-checks a business and starts a quote with the answers", async ({ page }) => {
  const source = (parts: string[]) => JSON.stringify(Object.fromEntries(parts.map((p) => [p, { kind: "document", name: "Broker guide", checked_on: new Date().toISOString().slice(0, 10) }])));
  await withDb(async (db) => {
    for (const [name, min] of [[MINE, 50], [OTHER, 5]] as const) {
      const peo = await db.query("INSERT INTO public.peos (name) VALUES ($1) RETURNING id", [name]);
      await db.query(
        "INSERT INTO public.peo_profile_versions (peo_id, version, status, published_at, needed_to_quote, min_headcount, states_served, sources) VALUES ($1, 1, 'published', now(), ARRAY['company_name'], $2, ARRAY['CA','OR'], $3::jsonb)",
        [peo.rows[0].id, min, source(["answers", "min_headcount", "states_served"])],
      );
    }
  });
  const owner = `precheck-${stamp}@example.test`;
  await signUpFirmFromNothing(page, owner, `Precheck ${stamp}`, FIRM);
  await enterFirm(page, FIRM, owner);

  await test.step("the owner says the firm has a contract, with its code and the referral tool", async () => {
    await page.goto(`${firmUrl(FIRM)}/advisor/peos`);
    await page.getByRole("navigation", { name: "Choose a PEO" }).getByRole("link", { name: MINE }).click();
    const form = page.getByRole("form", { name: `Your firm's contract with ${MINE}` });
    await expect(form.getByRole("radio", { name: "Not said" })).toBeChecked();
    await form.getByRole("radio", { name: "Contracted", exact: true }).check();
    await form.getByLabel(`The code ${MINE} gave your firm`).fill("V-1042");
    await form.getByLabel(/Its own referral tool/).fill("Partner portal");
    await form.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText(`Saved for ${MINE}: contracted.`)).toBeVisible();
    await page.reload();
    await expect(form.getByRole("radio", { name: "Contracted", exact: true })).toBeChecked();
    await expect(form.getByLabel(`The code ${MINE} gave your firm`)).toHaveValue("V-1042");
  });

  await test.step("the pre-check puts that PEO first, though its rules aren't met and another's are", async () => {
    await page.getByRole("navigation", { name: "Workspace" }).getByRole("link", { name: "Pre-check" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Pre-check" })).toBeVisible();
    await page.getByLabel("Employees").fill("20");
    await page.getByLabel("States it operates in").selectOption("CA");
    await page.getByLabel("Industry").fill("722511");
    await page.getByRole("button", { name: /722511/ }).click();
    const mine = page.getByRole("region", { name: "PEOs your firm has a contract with" });
    await expect(mine.getByRole("article")).toHaveCount(1);
    await expect(mine.getByRole("article", { name: MINE })).toContainText(`${MINE} takes groups of 50 or more employees; this employer has 20.`);
    await expect(mine).toContainText("Contracted · your code V-1042");
    await expect(page.getByRole("region", { name: "Other listed PEOs" }).getByRole("article", { name: OTHER })).toContainText(`${OTHER} takes groups of 5 or more employees; this employer has 20.`);
  });

  await test.step("Start a quote takes the answers onto the new account and its intake", async () => {
    await page.getByRole("button", { name: "Start a quote" }).click();
    const dialog = page.getByRole("dialog", { name: "New quote" });
    await expect(dialog.getByRole("note")).toContainText("From your pre-check: 20 employees · CA · 722511");
    await dialog.getByLabel("Business name").fill("Marigold Diner");
    await dialog.getByRole("button", { name: "New account" }).click();
    await expect(dialog.getByLabel("Employees")).toHaveValue("20");
    await dialog.getByLabel("Contact name").fill("Lucia Ortega");
    await dialog.getByLabel("Contact email").fill(`lucia-${stamp}@example.test`);
    await dialog.getByRole("button", { name: "Start the quote" }).click();
    await expect(page).toHaveURL(/\/new-quote\/[0-9a-f-]{36}$/);
    const saved = () => withDb(async (db) => (await db.query(
      `SELECT a.naics_code, a.employees, a.states_of_operation AS states, s.chamber_data ->> 'naics_code' AS intake_naics, s.chamber_data ->> 'employee_count' AS intake_count, s.chamber_data -> 'states' AS intake_states
         FROM public.accounts a JOIN public.firms f ON f.id = a.firm_id JOIN public.opportunities o ON o.account_id = a.id JOIN public.chamber_sessions s ON s.id = o.intake_id
        WHERE f.address = $1 AND a.name = 'Marigold Diner'`, [FIRM])).rows[0]);
    await expect.poll(saved).toEqual({ naics_code: "722511", employees: 20, states: ["CA"], intake_naics: "722511", intake_count: "20", intake_states: ["CA"] });
  });
});
