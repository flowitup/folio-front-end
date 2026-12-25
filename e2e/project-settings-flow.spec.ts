/** Project settings: the prefix of its expense numbers. */
import { expect, test } from "@playwright/test";
import { projectId } from "./helpers/project-helper";
import { SEED_PROJECTS } from "./helpers/seed-data";

test("a new number prefix is kept, then cleared again", async ({ page }) => {
  await page.goto(`/en/projects/${await projectId(SEED_PROJECTS.mall)}/settings`);
  const prefix = page.getByLabel("Invoice number prefix");
  // The page has one Save per card; the second one belongs to the prefix.
  const save = page.getByRole("main").getByRole("button", { name: "Save" }).last();

  await prefix.fill("MALL");
  await expect(page.getByText(/Preview:\s*MALL-\d{4}-\d{4}/)).toBeVisible();
  await save.click();
  await expect(page.getByText("Settings saved")).toBeVisible();
  await page.reload();
  await expect(prefix).toHaveValue("MALL");

  await prefix.fill("");
  await save.click();
  await expect(page.getByText("Settings saved")).toBeVisible();
  await page.reload();
  await expect(prefix).toHaveValue("");
});
