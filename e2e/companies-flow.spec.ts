/** A new company: Folio's support team creates it, someone joins with its code. */
import { expect, test } from "@playwright/test";
import { stateFile } from "./helpers/stack";

test("a company is created, gives a code, and a person joins with it", async ({ page, browser }) => {
  test.slow();
  const company = `E2E Company ${Date.now()} SAS`;

  const support = await browser.newContext({ storageState: stateFile("ops") });
  const admin = await support.newPage();
  await admin.goto("/en/settings#company");
  await admin.getByRole("button", { name: "New company" }).click();
  const dialog = admin.getByRole("dialog");
  await dialog.locator("#cc-legal-name").fill(company);
  await dialog.locator("#cc-address").fill("42 Rue des Tests, 75001 Paris");
  await dialog.locator("button[type=submit]").click();
  await expect(dialog).toBeHidden();
  await admin.getByRole("row").filter({ hasText: company }).getByRole("button", { name: "Manage" }).click();
  await admin.getByRole("main").getByRole("button", { name: "Company code" }).click();
  await admin.getByRole("button", { name: "Create code" }).click();
  const code = await admin.getByTestId("company-join-code-value").textContent();
  expect(code?.trim().length).toBeGreaterThan(6);
  await support.close();

  const member = await browser.newContext({ storageState: stateFile("eve") });
  const eve = await member.newPage();
  await eve.goto("/en/settings#company");
  await eve.getByRole("button", { name: "Add company" }).click();
  await eve.getByRole("menuitem", { name: "Join with a code" }).click();
  await eve.locator("input#company-code").fill("WRONG123");
  await eve.getByRole("button", { name: "Attach" }).click();
  await expect(eve.locator("input#company-code")).toBeVisible();
  await eve.locator("input#company-code").fill(code!.trim());
  await eve.getByRole("button", { name: "Attach" }).click();
  await expect(eve.locator("input#company-code")).toHaveCount(0);
  await eve.reload();
  await eve.getByRole("combobox", { name: "Company" }).click();
  await expect(eve.getByRole("option", { name: company })).toBeVisible();
  await member.close();
  await page.close();
});
