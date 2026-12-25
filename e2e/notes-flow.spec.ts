/** The build journal: write a note, mark it done, delete it. */
import { expect, test } from "@playwright/test";
import { projectId } from "./helpers/project-helper";
import { SEED_PROJECTS } from "./helpers/seed-data";

test("writes a note, marks it done and deletes it", { tag: "@phone" }, async ({ page }) => {
  const title = `E2E note ${Date.now()}`;
  const notes = `/en/projects/${await projectId(SEED_PROJECTS.downtown)}/notes`;
  await page.goto(notes);
  const save = page.getByRole("button", { name: "Save note" });
  await expect(save).toBeDisabled();
  const input = page.getByPlaceholder("Take a note…");
  await input.fill(title);
  await save.click();
  // The card shows at once; the field empties when the server has the note.
  await expect(input).toHaveValue("");

  const note = page.getByRole("article").filter({ hasText: title });
  await note.getByRole("button", { name: "Mark as done" }).click();
  await expect(note.getByRole("button", { name: "Reopen" })).toBeVisible();

  // Deleting can be undone for a few seconds; leaving the page makes it final.
  await note.getByRole("button", { name: "Delete" }).click();
  await expect(note).toHaveCount(0);
  await page.goto("/en/projects");
  await page.goto(notes);
  await expect(save).toBeVisible();
  await expect(note).toHaveCount(0);
});
