/** The product library opens and its search answers. */
import { expect, test } from "@playwright/test";

test("a search with no match shows the empty state", async ({ page }) => {
  await page.goto("/en/bibliotheque");
  await expect(page.getByRole("heading", { name: "Product Library" })).toBeVisible();
  await page.getByPlaceholder("Search products…").fill("zzzz no such product");
  await expect(page.getByText("No products found.")).toBeVisible();
});
