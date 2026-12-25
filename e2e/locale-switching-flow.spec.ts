/** The app in its three languages. "Overview" is the first entry of the navigation on every page. */
import { expect, test, type Page } from "@playwright/test";

const OVERVIEW = { en: "Overview", fr: "Aperçu", vi: "Tổng quan" } as const;

// The desktop sidebar and the phone's bottom bar both render the entry; only one is visible.
const navEntry = (page: Page, text: string) =>
  page.getByText(text, { exact: true }).filter({ visible: true }).first();

for (const locale of ["fr", "vi"] as const) {
  test(`/${locale} shows ${locale === "fr" ? "French" : "Vietnamese"} and no English`, async ({ page }) => {
    await page.goto(`/${locale}/projects`);
    await expect(navEntry(page, OVERVIEW[locale])).toBeVisible();
    await expect(page.getByText(OVERVIEW.en, { exact: true })).toHaveCount(0);
  });
}

test("the language menu switches the page and keeps the route", { tag: "@phone" }, async ({ page }) => {
  await page.goto("/en/projects");
  await expect(navEntry(page, OVERVIEW.en)).toBeVisible();
  await page.getByRole("button", { name: "Language" }).click();
  await page.getByRole("menuitem", { name: "Français" }).click();
  await expect(page).toHaveURL(/\/fr\/projects/);
  await expect(navEntry(page, OVERVIEW.fr)).toBeVisible();
});
