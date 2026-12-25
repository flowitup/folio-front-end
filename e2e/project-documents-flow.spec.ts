/** Project documents: upload a PDF, see it listed, delete it. */
import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { projectId } from "./helpers/project-helper";
import { SEED_PROJECTS } from "./helpers/seed-data";

test("uploads a PDF and deletes it", async ({ page }) => {
  const name = `plan-${Date.now()}.pdf`;
  const buffer = readFileSync(path.join(__dirname, "fixtures", "sample.pdf"));
  await page.goto(`/en/projects/${await projectId(SEED_PROJECTS.downtown)}/documents`);
  await page.setInputFiles("input[type=file]", { name, mimeType: "application/pdf", buffer });
  await expect(page.getByText(`${name} uploaded`)).toBeVisible({ timeout: 15_000 });

  // The list is drawn twice, as a table and as phone cards; only one is visible.
  const entry = page
    .locator('[data-testid="documents-list-desktop"] tbody tr, [data-testid="documents-list-mobile"] > *')
    .filter({ hasText: name })
    .filter({ visible: true });
  await entry.getByRole("button", { name: "Delete" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await expect(page.getByText("Document deleted")).toBeVisible();
  await expect(entry).toHaveCount(0);
});
