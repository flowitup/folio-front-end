/** The settings tabs an ordinary member gets, and saving the display name. */
import { expect, test } from "@playwright/test";
import { stateFile } from "./helpers/stack";

test.use({ storageState: stateFile("eve") });

test("shows the right tabs and saves the display name", async ({ page }) => {
  await page.goto("/en/settings");
  const tabs = page.locator("nav").filter({ has: page.getByRole("button", { name: "Profile", exact: true }) });
  // "Users & Roles" belongs to Folio's support team.
  await expect(tabs.getByRole("button", { name: "Users & Roles" })).toHaveCount(0);
  await expect(page.getByLabel("Email")).toHaveValue("user.eve@example.com");
  await expect(page.getByLabel("Email")).toHaveAttribute("readonly", "");
  await expect(page.getByText(/^Folio v\d+\.\d+\.\d+/)).toBeVisible();

  for (const tab of ["Company", "Notifications", "API Keys"]) {
    await tabs.getByRole("button", { name: tab, exact: true }).click();
    await expect(page.getByRole("heading", { name: tab, exact: true }).first()).toBeVisible();
  }

  await tabs.getByRole("button", { name: "Profile", exact: true }).click();
  const name = page.getByLabel("Display name");
  const newName = `Eve ${Date.now()}`;
  await name.fill(newName);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Profile saved")).toBeVisible();
  await page.reload();
  await expect(name).toHaveValue(newName);
});
