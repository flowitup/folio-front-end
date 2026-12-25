/** Signing in with a phone number and a texted code, and signing out. */
import { expect, test } from "@playwright/test";
import { enterCode, loginAs, nationalNumber } from "./helpers/auth-helper";
import { PHONES } from "./helpers/seed-data";
import { SIGNED_OUT } from "./helpers/stack";

test.use({ storageState: SIGNED_OUT });

test("sign-in offers no email or password field", async ({ page }) => {
  await page.goto("/en/login");
  await expect(page.locator("#phone")).toBeVisible();
  await expect(page.locator('input[type="password"], input[type="email"]')).toHaveCount(0);
});

test("a wrong code shows an error and stays on the sign-in screen", async ({ page }) => {
  await page.goto("/en/login");
  await page.fill("#phone", nationalNumber(PHONES.admin));
  await page.getByTestId("login-send-code").click();
  await enterCode(page, "000000");
  await expect(page.getByText(/wrong or expired code/i)).toBeVisible();
  await expect(page).toHaveURL(/\/login/);
});

test("the right code opens the app, and signing out closes it", { tag: "@phone" }, async ({ page }) => {
  await loginAs(page, PHONES.admin);

  // The avatar is the last button of the top bar.
  await page.getByRole("banner").getByRole("button").last().click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login/);

  await page.goto("/en/dashboard");
  await expect(page).toHaveURL(/\/login/);
});
