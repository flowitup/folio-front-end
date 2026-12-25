import { readFileSync } from "node:fs";
import { expect, request, type APIRequestContext, type Page } from "@playwright/test";
import { OTP_TEST_CODE, PHONES } from "./seed-data";
import { API_URL, stateFile, type Persona } from "./stack";

/** The phone field sits behind a fixed "+33" and takes the national number. */
export function nationalNumber(e164: string): string {
  return e164.replace(/^\+33/, "");
}

/**
 * Types a code into the six one-digit boxes. The delay matters: the form moves the focus after every
 * digit, and faster keys outrun it. The form submits itself on the sixth digit.
 */
export async function enterCode(page: Page, code: string = OTP_TEST_CODE): Promise<void> {
  await page.getByTestId("login-code-0").click();
  await page.keyboard.type(code, { delay: 80 });
}

/**
 * Signs in through the real screens. Only the sign-in tests need it: every other test starts from the
 * session that `global-setup.ts` saved.
 */
export async function loginAs(page: Page, phone: string): Promise<void> {
  await page.goto("/en/login");
  await page.fill("#phone", nationalNumber(phone));
  await page.getByTestId("login-send-code").click();
  await enterCode(page);
  await expect(page).toHaveURL(/\/en\/(dashboard|projects)/, { timeout: 15_000 });
}

/** Signs a persona in over the API and saves the session for the browser. */
export async function saveSession(persona: Persona): Promise<void> {
  const ctx = await request.newContext();
  const phone = PHONES[persona];
  await ctx.post(`${API_URL}/auth/otp/request`, { data: { phone } });
  const res = await ctx.post(`${API_URL}/auth/otp/verify`, { data: { phone, code: OTP_TEST_CODE } });
  if (!res.ok()) throw new Error(`Signing in as ${persona} answered ${res.status()}: ${await res.text()}`);
  await ctx.storageState({ path: stateFile(persona) });
  await ctx.dispose();
}

/** An API client signed in as a persona, to prepare data without clicking through screens. */
export async function apiAs(persona: Persona): Promise<APIRequestContext> {
  const { cookies } = JSON.parse(readFileSync(stateFile(persona), "utf8")) as {
    cookies: Array<{ name: string; value: string }>;
  };
  const token = cookies.find((c) => c.name === "access_token_cookie")?.value;
  return request.newContext({ extraHTTPHeaders: { Authorization: `Bearer ${token}` } });
}
