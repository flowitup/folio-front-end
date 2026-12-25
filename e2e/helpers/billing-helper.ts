import { expect, type Page } from "@playwright/test";

/** Adds one line to the open quote or invoice form. */
export async function addLine(page: Page, line: { description: string; qty: string; price: string }): Promise<void> {
  await page.getByRole("button", { name: "Add line" }).click();
  const items = page.getByTestId("billing-items-desktop");
  await items.getByRole("combobox", { name: "Description" }).last().click();
  // The description is a combobox over past lines; Enter keeps what was typed.
  await page.keyboard.type(line.description);
  await page.keyboard.press("Enter");
  await items.getByRole("textbox", { name: "Qty" }).last().fill(line.qty);
  await items.getByRole("textbox", { name: "Unit price (excl. VAT)" }).last().fill(line.price);
}

/** Submits the form and waits for the document's own page. */
export async function createDocument(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page.getByText("Document created.")).toBeVisible({ timeout: 15_000 });
  await expect(page).toHaveURL(/\/billing\/(devis|factures)\/[0-9a-f-]{36}/);
}

/** Moves the open document to a status through its menu. */
export async function markAs(page: Page, status: "Sent" | "Accepted" | "Paid"): Promise<void> {
  await page.getByRole("button", { name: "Change status" }).click();
  await page.getByRole("menuitem", { name: `Mark as ${status}` }).click();
  // Marking an invoice as paid asks first: it can only be cancelled after that.
  if (status === "Paid") {
    await page.getByRole("alertdialog").getByRole("button", { name: "Mark as Paid" }).click();
  }
  await expect(page.getByText(`Status updated to ${status}.`)).toBeVisible();
}
