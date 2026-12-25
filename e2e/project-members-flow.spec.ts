/** A project's members page: who is on it, and inviting someone from outside. */
import { expect, test } from "@playwright/test";
import { projectId } from "./helpers/project-helper";
import { SEED_PROJECTS, SEED_USERS } from "./helpers/seed-data";

test("lists the team, invites an outsider and revokes the invitation", async ({ page }) => {
  await page.goto(`/en/projects/${await projectId(SEED_PROJECTS.downtown)}/members`);
  for (const email of [SEED_USERS.managerAlice, SEED_USERS.userDave]) {
    await expect(page.getByText(email).filter({ visible: true }).first()).toBeVisible();
  }

  const email = `e2e.invite.${Date.now()}@example.com`;
  await page.getByRole("button", { name: "Invite member" }).click();
  const dialog = page.getByRole("dialog");
  const send = dialog.getByRole("button", { name: "Send invitation" });
  await dialog.getByLabel("Email address").fill("not an address");
  await send.click();
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Email address").fill(email);
  await send.click();
  await expect(page.getByText(`Invitation sent to ${email}`)).toBeVisible();

  const invitation = page
    .locator('[data-testid="invites-desktop"] tr, [data-testid="invites-mobile"] > div')
    .filter({ hasText: email })
    .filter({ visible: true });
  await expect(invitation).toBeVisible();
  await invitation.getByRole("button", { name: "Revoke" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Revoke" }).click();
  await expect(page.getByText("Invitation revoked")).toBeVisible();
  await expect(invitation).toHaveCount(0);
});
