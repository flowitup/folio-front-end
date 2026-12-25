/** An invoice linked to a project shows up on that project's own Quotes & invoices page. */
import { expect, test } from "@playwright/test";
import { addLine, createDocument } from "./helpers/billing-helper";
import { projectId } from "./helpers/project-helper";
import { SEED_PROJECTS } from "./helpers/seed-data";

test("an invoice linked to a project is listed on that project", async ({ page }) => {
  const recipient = `E2E Linked Client ${Date.now()}`;
  const project = await projectId(SEED_PROJECTS.downtown);
  await page.goto("/en/billing/factures/new");
  await page.fill("#recipient-name", recipient);
  await page.getByRole("combobox", { name: "Project (optional)" }).click();
  await page.getByRole("option", { name: SEED_PROJECTS.downtown }).click();
  await addLine(page, { description: "Gros œuvre", qty: "3", price: "400" });
  await createDocument(page);

  await page.goto(`/en/projects/${project}/billing`);
  const row = page.getByRole("row").filter({ hasText: recipient });
  await expect(row).toContainText("Draft");
  await expect(row).toContainText("1 440,00");
});
