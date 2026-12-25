/** Project media: upload a photo, open it, delete it. */
import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { projectId } from "./helpers/project-helper";
import { SEED_PROJECTS } from "./helpers/seed-data";

test("uploads a photo, opens it and deletes it", { tag: "@phone" }, async ({ page }) => {
  const name = `site-${Date.now()}.png`;
  const buffer = readFileSync(path.join(__dirname, "fixtures", "sample.png"));
  await page.goto(`/en/projects/${await projectId(SEED_PROJECTS.downtown)}/photos`);
  await page.getByRole("button", { name: "Add media" }).first().click();
  await page.locator('input[type="file"]').first().setInputFiles({ name, mimeType: "image/png", buffer });

  const thumbnail = page.getByRole("button", { name });
  await expect(thumbnail).toBeVisible({ timeout: 20_000 });
  await thumbnail.click();
  const viewer = page.getByRole("dialog");
  await expect(viewer.locator("img").first()).toBeVisible({ timeout: 20_000 });

  await viewer.getByRole("button", { name: "Delete" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await expect(thumbnail).toHaveCount(0);
});
