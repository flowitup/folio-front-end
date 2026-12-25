/** The Kanban board: a task created in a lane stays in it. */
import { expect, test } from "@playwright/test";
import { projectId } from "./helpers/project-helper";
import { SEED_PROJECTS } from "./helpers/seed-data";

test("a task created in To do is still there after a reload", async ({ page }) => {
  await page.goto(`/en/projects/${await projectId(SEED_PROJECTS.downtown)}/planning`);
  for (const lane of ["To do", "In progress", "Blocked", "Done"]) {
    await expect(page.getByRole("heading", { name: lane })).toBeVisible();
  }

  const title = `E2E task ${Date.now()}`;
  const todo = page.locator("div.lane").filter({ has: page.getByRole("heading", { name: "To do" }) });
  await todo.getByRole("button", { name: "Add task" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Title").fill(title);
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(todo.getByText(title)).toBeVisible();

  await page.reload();
  await expect(todo.getByText(title)).toBeVisible();
});
