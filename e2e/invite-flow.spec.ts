/** Joining Folio from an invitation e-mail. */
import { expect, request, test } from "@playwright/test";
import { projectId } from "./helpers/project-helper";
import { OTP_TEST_CODE, SEED_PROJECTS } from "./helpers/seed-data";
import { API_URL, SIGNED_OUT } from "./helpers/stack";

/** The stack keeps e-mails in memory instead of sending them (see scripts/e2e/serve_api.py). */
async function linkInLastEmail(to: string): Promise<string> {
  const api = await request.newContext();
  const mail = await (await api.get(`${API_URL}/__test__/last-email`)).json();
  await api.dispose();
  expect(mail.to).toBe(to);
  const link = String(mail.body).match(/https?:\/\/\S+\/accept-invite\/[^\s"<]+/)?.[0];
  expect(link, "the e-mail holds an invitation link").toBeTruthy();
  return new URL(link!).pathname;
}

test("an invited person creates an account and lands in the app", async ({ page, browser }) => {
  test.slow();
  const stamp = Date.now();
  const email = `e2e.guest.${stamp}@example.com`;
  await page.goto(`/en/projects/${await projectId(SEED_PROJECTS.downtown)}/members`);
  await page.getByRole("button", { name: "Invite member" }).click();
  await page.getByLabel("Email address").fill(email);
  await page.getByRole("button", { name: "Send invitation" }).click();
  await expect(page.getByText(`Invitation sent to ${email}`)).toBeVisible();

  const guest = await (await browser.newContext({ storageState: SIGNED_OUT })).newPage();
  await guest.goto(await linkInLastEmail(email));
  await guest.getByLabel(/your full name/i).fill("E2E Guest");
  await guest.fill("#phone", `6${String(stamp).slice(-8)}`);
  await guest.getByRole("button", { name: /send code/i }).click();
  await guest.fill("#code", OTP_TEST_CODE);
  await guest.getByRole("button", { name: /create account/i }).click();
  await expect(guest).toHaveURL(/\/en\/(dashboard|projects)/, { timeout: 15_000 });
  await guest.context().close();
});

test("an unknown invitation says so and offers to sign in", async ({ browser }) => {
  const guest = await (await browser.newContext({ storageState: SIGNED_OUT })).newPage();
  await guest.goto("/en/accept-invite/this-token-does-not-exist");
  await expect(guest.getByRole("link", { name: /go to login/i })).toBeVisible();
  await expect(guest.getByRole("button", { name: /create account/i })).toHaveCount(0);
  await guest.context().close();
});
