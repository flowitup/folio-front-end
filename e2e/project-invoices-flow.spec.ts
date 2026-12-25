/** A project's expenses: the ledger, a new expense, and links to one expense. */
import { expect, test, type Page } from "@playwright/test";
import { projectId } from "./helpers/project-helper";
import { INVOICE_NUMBER_RE, SEED_PROJECTS } from "./helpers/seed-data";

// The ledger is drawn twice, as a table and as phone cards; only one is visible.
const expenses = (page: Page) =>
  page.getByRole("button", { name: INVOICE_NUMBER_RE }).filter({ visible: true });
const detail = (page: Page) => page.locator("[id^='invoice-detail-']").filter({ visible: true }).first();

test("the ledger filters by type and opens an expense in place", async ({ page }) => {
  await page.goto(`/en/projects/${await projectId(SEED_PROJECTS.downtown)}/invoices?view=ledger`);
  await expect(page.getByText(/Total expenses/)).toBeVisible();

  await page.getByRole("button", { name: /^Labor \d/ }).click();
  await expect(page.getByText("Jean Dupont").filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByText("BTP Matériaux SA").filter({ visible: true })).toHaveCount(0);

  await page.getByRole("button", { name: /^All \d/ }).click();
  await expect(page.getByText("BTP Matériaux SA").filter({ visible: true }).first()).toBeVisible();
  await expenses(page).first().click();
  await expect(detail(page)).toContainText("Issue date");
});

test("records an expense, with its VAT, and finds it in the ledger", { tag: "@phone" }, async ({ page }) => {
  const recipient = `E2E Supplier ${Date.now()}`;
  const project = await projectId(SEED_PROJECTS.riverside);
  await page.goto(`/en/projects/${project}/invoices/new`);

  // Saving needs a recipient.
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page).toHaveURL(/\/invoices\/new$/);

  await page.getByPlaceholder("Recipient").fill(recipient);
  // The line items are drawn twice, as a table and as phone cards; only one is visible.
  const line = page
    .locator('[data-testid="invoice-items-desktop"], [data-testid="invoice-items-mobile"]')
    .filter({ visible: true });
  await line.getByRole("textbox", { name: "Description" }).fill("Peinture");
  await line.getByRole("textbox", { name: "Qty" }).fill("2");
  await line.getByRole("textbox", { name: /Unit price/ }).fill("250");
  await line.getByRole("textbox", { name: /VAT/ }).last().fill("20");
  await expect(page.getByText(/Total: 600,00/)).toBeVisible();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page).not.toHaveURL(/\/invoices\/new$/);

  await page.goto(`/en/projects/${project}/invoices?view=ledger`);
  await expect(page.getByText(recipient).filter({ visible: true }).first()).toBeVisible();
});

test("the address of one expense opens it in the ledger", async ({ page }) => {
  const project = await projectId(SEED_PROJECTS.downtown);
  await page.goto(`/en/projects/${project}/invoices?view=ledger`);
  await expenses(page).first().click();
  const id = (await detail(page).getAttribute("id"))!.replace(/^invoice-detail-(mobile-)?/, "");

  await page.goto(`/en/projects/${project}/invoices/${id}`);
  await expect(page).toHaveURL(new RegExp(`/projects/${project}/invoices\\?.*invoice=${id}`));
  await expect(detail(page)).toBeVisible();
});
