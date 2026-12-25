/** Support tool: merging two records of the same person. */
import { expect, test, type Page } from "@playwright/test";
import { apiAs } from "./helpers/auth-helper";
import { API_URL, stateFile } from "./helpers/stack";

test.use({ storageState: stateFile("ops") });

async function pick(page: Page, placeholder: RegExp, name: string) {
  await page.getByRole("combobox").filter({ hasText: placeholder }).click();
  await page.getByTestId("person-typeahead-input").filter({ visible: true }).fill(name);
  await page.getByRole("option", { name: new RegExp(name) }).first().click();
  // Both fields open the same kind of list: wait for this one to close before opening the next.
  await expect(page.getByTestId("person-typeahead-input")).toHaveCount(0);
}

test("merges a duplicate into the record to keep", async ({ page }) => {
  // The merge deletes a record, so the test brings its own two.
  const stamp = Date.now();
  const [duplicate, keep] = [`Double ${stamp}`, `Garder ${stamp}`];
  const api = await apiAs("ops");
  for (const name of [duplicate, keep]) {
    const res = await api.post(`${API_URL}/persons`, { data: { name } });
    expect(res.ok(), await res.text()).toBe(true);
  }
  await api.dispose();

  await page.goto("/en/persons-merge");
  const merge = page.getByRole("main").getByRole("button", { name: "Merge", exact: true });
  await expect(merge).toBeDisabled();
  await pick(page, /Pick the duplicate/, duplicate);
  await pick(page, /Pick the row to keep/, keep);
  await merge.click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Merge", exact: true }).click();
  await expect(page.getByText(`Merged “${duplicate}” into “${keep}”.`)).toBeVisible();
});
