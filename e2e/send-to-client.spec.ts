import { expect, test, type Page } from "@playwright/test";
import { firmUrl } from "./stack/config.mjs";
import { enterFirm, signUpFirmFromNothing, withDb } from "./support/firms";

// Send to client and the client portal (D-2670 to D-2676), in a firm made by sign-up: an agent sends a lead's business its intake as a link from the CRM, the client opens it, makes an
// account, works in the intake the firm started, and comes back to it from the portal; the agent, asking again, is told the client has it.

const stamp = Date.now();
const FIRM = `Juniper Benefits ${stamp}`;
const ADDRESS = `juniper-benefits-${stamp}`;
const FOUNDER = `juniper-${stamp}@example.test`;
const BUSINESS = `Marlow Tile ${stamp}`;
const CLIENT = `iris-${stamp}@marlow.example`;
const PASSWORD = "correct-horse-battery-staple";
const shot = (page: Page, name: string) => (process.env.E2E_SHOTS ? page.screenshot({ path: `${process.env.E2E_SHOTS}/${name}.png`, fullPage: true }) : Promise.resolve());

const intake = async () =>
  (await withDb((c) => c.query("SELECT s.id, s.chamber_data FROM public.chamber_sessions s JOIN public.firms f ON f.id = s.firm_id WHERE f.address = $1", [ADDRESS]))).rows[0] as { id: string; chamber_data: Record<string, unknown> };
const intakeId = async () => (await intake()).id;
const saved = async () => (await intake()).chamber_data;

const openCompany = async (screen: Page) => {
  await screen.getByRole("button", { name: "② Company", exact: true }).click();
  await expect(screen.getByRole("heading", { name: "Company Profile" })).toBeVisible();
};
const answer = async (screen: Page, field: string, value: string, how: "Add" | "Edit" = "Add") => {
  await screen.getByRole("button", { name: `${how} ${field}`, exact: true }).click();
  await screen.getByRole("textbox", { name: field, exact: true }).fill(value);
  await screen.getByRole("button", { name: "Save", exact: true }).click();
};

test("an agent sends a client their intake as a link, and the client works on it and finds it again in their portal", async ({ page, browser }) => {
  test.setTimeout(180_000);
  let link = "";
  let leadUrl = "";

  await test.step("the agent converts a lead and gets a link to share, without an email being sent", async () => {
    await signUpFirmFromNothing(page, FOUNDER, FIRM, ADDRESS);
    await enterFirm(page, ADDRESS, FOUNDER);
    await withDb((c) => c.query("UPDATE public.firms SET approved_at = now() WHERE address = $1", [ADDRESS]));
    await page.goto(`${firmUrl(ADDRESS)}/leads`);
    await page.getByRole("button", { name: "New lead" }).first().click();
    const form = page.getByRole("form", { name: "New lead form" });
    await form.getByLabel("Name").fill("Iris Marlow");
    await form.getByLabel("Business").fill(BUSINESS);
    await form.getByLabel("Email").fill(CLIENT);
    await form.getByLabel("Employees").fill("14");
    await form.getByRole("button", { name: "Save lead" }).click();
    await page.getByRole("link", { name: "Iris Marlow" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Iris Marlow" })).toBeVisible();
    leadUrl = page.url();
    await page.getByRole("button", { name: "Send to client and convert" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByLabel("Contact's email")).toHaveValue(CLIENT);
    await shot(page, "agent-send");
    await dialog.getByRole("button", { name: "Get a link to share" }).click();
    const field = dialog.getByLabel("Link to send your client");
    await expect(field).toHaveValue(/\/intake-invite#token=/);
    link = await field.inputValue();
    await shot(page, "agent-link");
  });

  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const client = await context.newPage();

  await test.step("the client opens it, makes an account, and is in the intake the firm started", async () => {
    await client.goto(link);
    await expect(client.getByRole("heading", { name: `You were invited by ${FIRM}` })).toBeVisible();
    await client.getByRole("button", { name: "Sign in or create an account" }).click();
    await client.getByLabel("Email").fill(CLIENT);
    await client.getByLabel("Password").fill(PASSWORD);
    await client.getByRole("button", { name: "Create Account" }).click();
    await client.getByRole("button", { name: /Open your intake/ }).click();
    await client.getByRole("checkbox").check();
    await client.getByRole("button", { name: "Agree and start", exact: true }).click();
    await expect(client.getByText(new RegExp(`You were invited by .* of ${FIRM}\\.`))).toBeVisible();
  });

  await test.step("the portal shows that one intake, who they work with and what is next, and no quotes", async () => {
    await client.goto(`${firmUrl(ADDRESS)}/client`);
    const card = client.getByRole("region", { name: BUSINESS });
    await expect(card.getByText(new RegExp(`You're working on this with .* of ${FIRM}\\.`))).toBeVisible();
    await expect(card.getByText(/^Still needed: /)).toBeVisible();
    await expect(client.getByText("Your quotes")).toHaveCount(0);
    // The same look as the agent's workspace (D-2676).
    const primary = (screen: Page) => screen.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--primary"));
    expect(await primary(client)).toBe(await primary(page));
    await shot(client, "client-home");
    await client.setViewportSize({ width: 390, height: 844 });
    expect(await client.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await shot(client, "client-home-phone");
    await client.setViewportSize({ width: 1280, height: 800 });
    await card.getByRole("link", { name: "Continue your intake" }).click();
    await expect(client.getByText(new RegExp(`You were invited by .* of ${FIRM}\\.`))).toBeVisible();
  });

  await test.step("the agent opens the same intake, and each sees what the other enters without reloading, both entries kept", async () => {
    await page.goto(`${firmUrl(ADDRESS)}/client-intake/${await intakeId()}`);
    await openCompany(page);
    await openCompany(client);
    await answer(page, "Industry", "Tile setting");
    await expect(client.getByText("Tile setting", { exact: true })).toBeVisible({ timeout: 10_000 });
    await expect(client.getByText(/^Your broker just updated .*Industry/i)).toBeVisible();
    await shot(client, "client-sees-broker");
    await answer(client, "Target Start", "March 2027");
    await expect(page.getByText("March 2027", { exact: true })).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText(/^Your client just updated .*Target start/i)).toBeVisible();
    await shot(page, "broker-sees-client");
  });

  await test.step("answering at the same moment loses nothing and asks nobody, and where both answer one question the client's stands", async () => {
    await Promise.all([answer(page, "Street Address", "1 Kiln Lane"), answer(client, "Website", "marlow.example")]);
    for (const screen of [page, client]) {
      await expect(screen.getByText("1 Kiln Lane", { exact: true })).toBeVisible({ timeout: 10_000 });
      await expect(screen.getByText("marlow.example", { exact: true })).toBeVisible({ timeout: 10_000 });
    }
    await Promise.all([answer(page, "Industry", "Retail", "Edit"), answer(client, "Industry", "Ceramics", "Edit")]);
    await expect.poll(async () => (await saved()).industry, { timeout: 15_000 }).toBe("Ceramics");
    await expect(page.getByText("Ceramics", { exact: true })).toBeVisible({ timeout: 10_000 });
    expect(await saved()).toMatchObject({ industry: "Ceramics", start_month: "March 2027", street_address: "1 Kiln Lane", website: "marlow.example" });
    for (const screen of [page, client]) await expect(screen.getByRole("alert")).toHaveCount(0);
  });

  await test.step("someone else who signs in sees nothing of it", async () => {
    const other = await (await browser.newContext()).newPage();
    await other.goto(`${firmUrl(ADDRESS)}/client`);
    await expect(other).toHaveURL(/\/login$/);
    await expect(other.getByText(BUSINESS)).toHaveCount(0);
  });

  await test.step("the agent, asking again, gets the client's portal and no second invitation", async () => {
    await page.goto(leadUrl);
    await page.getByRole("button", { name: "Send to client" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByLabel("Their client portal")).toHaveValue(`${firmUrl(ADDRESS)}/client`);
    await expect(dialog.getByRole("button", { name: "Remind" })).toHaveCount(0);
    await shot(page, "agent-accepted");
  });
  await context.close();
});
