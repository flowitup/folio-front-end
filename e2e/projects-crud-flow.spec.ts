/** The project list, and creating a project. */
import { expect, test } from "@playwright/test";
import { SEED_PROJECTS } from "./helpers/seed-data";

test("creates a project, once it has an address", { tag: "@phone" }, async ({ page }) => {
  await page.goto("/en/projects");
  await expect(page.getByRole("heading", { name: SEED_PROJECTS.downtown })).toBeVisible();

  const name = `E2E project ${Date.now()}`;
  await page.getByRole("button", { name: /new project/i }).first().click();
  const create = page.getByRole("button", { name: "Create", exact: true });
  await page.fill("#create-project-name", name);
  await expect(create).toBeDisabled();
  await page.fill("#create-project-address", "12 Rue des Tests, 75001 Paris");
  await create.click();
  await expect(page.getByRole("heading", { name })).toBeVisible();
});
