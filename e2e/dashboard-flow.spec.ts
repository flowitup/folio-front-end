/** The dashboard: the whole company first, then one project. */
import { expect, test } from "@playwright/test";
import { selectProject } from "./helpers/project-helper";
import { SEED_PROJECTS } from "./helpers/seed-data";

test("the company view lists the sites and opens one", { tag: "@phone" }, async ({ page }) => {
  await selectProject(page, SEED_PROJECTS.downtown);
  await page.goto("/en/dashboard");
  await expect(page.getByRole("heading", { name: "Company overview" })).toBeVisible();

  await page.getByRole("link", { name: SEED_PROJECTS.riverside }).filter({ visible: true }).first().click();
  await expect(page.getByRole("button", { name: "Project", exact: true })).toHaveAttribute("aria-pressed", "true");
  // The project switcher (sidebar or phone top bar) now names the site that was opened.
  await expect(page.getByRole("button", { name: SEED_PROJECTS.riverside })).toBeVisible();
  await expect(page.getByText("Spent this month").first()).toBeVisible();
});
