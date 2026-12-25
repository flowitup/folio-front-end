/** Payment methods: a company adds one, an expense uses it, and renaming it leaves the past alone. */
import { expect, test } from "@playwright/test";
import { projectId } from "./helpers/project-helper";
import { SEED_PROJECTS } from "./helpers/seed-data";

test("an expense keeps the payment method's name from the day it was recorded", async ({ page }) => {
  const stamp = Date.now();
  const method = `Wise ${stamp}`;
  const recipient = `E2E Paid ${stamp}`;
  const project = await projectId(SEED_PROJECTS.downtown);

  await page.goto("/en/settings#company");
  await page.getByLabel("Payment method name").fill(method);
  await page.getByLabel("Purse").selectOption({ label: "Company purse" });
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByRole("button", { name: `Edit "${method}"` })).toBeVisible();

  await page.goto(`/en/projects/${project}/invoices/new`);
  await page.getByPlaceholder("Recipient").fill(recipient);
  await page.getByRole("combobox", { name: "Payment method" }).click();
  await page.getByRole("option", { name: method }).click();
  const line = page.locator('[data-testid="invoice-items-desktop"]');
  await line.getByRole("textbox", { name: "Description" }).fill("Achat test");
  await line.getByRole("textbox", { name: /Unit price/ }).fill("80");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page).not.toHaveURL(/\/invoices\/new$/);

  await page.goto("/en/settings#company");
  await page.getByRole("button", { name: `Edit "${method}"` }).click();
  const rename = page.getByRole("list", { name: "Payment methods" }).getByRole("textbox");
  await rename.fill(`${method} Business`);
  await rename.press("Enter");
  await expect(page.getByRole("button", { name: `Edit "${method} Business"` })).toBeVisible();

  await page.goto(`/en/projects/${project}/invoices?view=ledger`);
  const row = page.getByRole("row").filter({ hasText: recipient }).first();
  await expect(row).toContainText(method);
  await expect(row).not.toContainText("Business");
});
