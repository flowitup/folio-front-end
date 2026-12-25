/** Billing templates: create one, find it in the list, delete it. */
import { expect, test } from "@playwright/test";

test("creates a template and deletes it", async ({ page }) => {
  const name = `E2E template ${Date.now()}`;
  await page.goto("/en/billing/templates");
  await page.getByRole("button", { name: "New template" }).first().click();
  await expect(page).toHaveURL(/\/billing\/templates\/new/);
  await page.fill("#tpl-name", name);
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page.getByText("Template created.")).toBeVisible();

  const card = page.locator(".folio-card").filter({ hasText: name });
  await expect(card).toBeVisible();
  await card.getByRole("button", { name: /delete/i }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await expect(page.getByText("Template deleted.")).toBeVisible();
  await expect(card).toHaveCount(0);
});
