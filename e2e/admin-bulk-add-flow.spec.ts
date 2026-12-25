/** Support tool: adding one person to several projects at once. */
import { expect, test } from "@playwright/test";
import { SEED_PROJECTS } from "./helpers/seed-data";
import { stateFile } from "./helpers/stack";

test.describe("as Folio's support team", () => {
  test.use({ storageState: stateFile("ops") });

  test("adds a person to two projects", async ({ page }) => {
    await page.goto("/en/settings#users");
    await page.getByRole("textbox", { name: "Search for a user" }).fill("henry");
    await page.getByRole("option").first().click();
    for (const project of [SEED_PROJECTS.riverside, SEED_PROJECTS.mall]) {
      await page.getByRole("checkbox", { name: project }).check();
    }
    await page.getByRole("button", { name: "Add to selected projects" }).click();
    await expect(page.getByText(/Added user to|already/i).first()).toBeVisible();
  });
});

test("a company admin has no such tool", async ({ page }) => {
  await page.goto("/en/settings#users");
  await expect(page.getByRole("button", { name: "Profile", exact: true })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Search for a user" })).toHaveCount(0);
});
