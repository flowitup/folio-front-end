/** Labour: a new worker, a day logged for them, and that day in the summary. */
import { expect, test } from "@playwright/test";
import { projectId } from "./helpers/project-helper";
import { SEED_PROJECTS } from "./helpers/seed-data";

test("adds a worker, logs a day and finds it in the summary", async ({ page }) => {
  const worker = `E2E Worker ${Date.now()}`;
  await page.goto(`/en/projects/${await projectId(SEED_PROJECTS.mall)}/labor`);
  const main = page.getByRole("main");

  await main.getByRole("button", { name: "Workers", exact: true }).click();
  await main.getByRole("button", { name: "Add worker" }).first().click();
  const newWorker = page.getByRole("dialog", { name: "Add worker" });
  await newWorker.getByRole("combobox").first().click();
  await page.getByTestId("person-typeahead-input").fill(worker);
  await page.getByRole("option", { name: /Create/ }).click();
  await newWorker.locator("#dailyRate").fill("150.00");
  await newWorker.getByRole("button", { name: "Save" }).click();
  await expect(newWorker).toBeHidden();
  await expect(main.getByText(worker)).toBeVisible();

  await main.getByRole("button", { name: "Attendance", exact: true }).click();
  await main.getByRole("button", { name: "Log day" }).click();
  const day = page.getByRole("dialog", { name: /log/i });
  await day.getByRole("button", { name: new RegExp(worker) }).first().click();
  await day.getByRole("button", { name: /^Save \(/ }).click();
  await expect(day).toBeHidden();

  await main.getByRole("button", { name: "Summary", exact: true }).click();
  await expect(main.getByText(worker).filter({ visible: true }).first()).toBeVisible();
  await expect(main.getByText("150,00 €").filter({ visible: true }).first()).toBeVisible();
});
