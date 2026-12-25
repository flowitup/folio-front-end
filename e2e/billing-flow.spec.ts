/** The billing path a client goes through: quote, accepted, invoice, paid, PDF. */
import { expect, test } from "@playwright/test";
import { addLine, createDocument, markAs } from "./helpers/billing-helper";

test("a quote becomes a paid invoice with a PDF", async ({ page }) => {
  test.slow();
  await page.goto("/en/billing/devis/new");
  await page.fill("#recipient-name", "E2E Client Corp");
  await addLine(page, { description: "Pose de fenêtres", qty: "2", price: "500" });
  await expect(page.getByText(/Total \(incl\. VAT\)/)).toBeVisible();
  await expect(page.getByText("1 200,00 €").first()).toBeVisible();
  await createDocument(page);
  await markAs(page, "Sent");
  await markAs(page, "Accepted");

  await page.getByRole("button", { name: "Convert to Invoice" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Convert to Invoice" }).click();
  await expect(page).toHaveURL(/\/billing\/factures\/[0-9a-f-]{36}/, { timeout: 15_000 });
  await expect(page.getByText("1 200,00 €").first()).toBeVisible();
  await markAs(page, "Sent");
  await markAs(page, "Paid");

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download PDF" }).click();
  expect((await download).suggestedFilename()).toMatch(/\.pdf$/i);
});

test("a quote without a client name is refused", async ({ page }) => {
  await page.goto("/en/billing/devis/new");
  await addLine(page, { description: "Peinture", qty: "1", price: "100" });
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page).toHaveURL(/\/billing\/devis\/new/);
  await expect(page.getByText("Document created.")).toHaveCount(0);
});
