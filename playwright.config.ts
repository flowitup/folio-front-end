import { defineConfig, devices } from "@playwright/test";
import { stateFile, WEB_URL } from "./e2e/helpers/stack";

/**
 * The suite drives the real stack (web app, API, Postgres, Redis, S3 stand-in) and never skips itself:
 * start the stack with `scripts/e2e/stack.sh up`, then run `npm run test:e2e`. CI does the same on every
 * pull request.
 */
export default defineConfig({
  testDir: "./e2e",
  globalSetup: "./e2e/global-setup.ts",
  workers: 1, // the tests share one seeded database
  retries: process.env.CI ? 1 : 0,
  forbidOnly: Boolean(process.env.CI),
  reporter: [[process.env.CI ? "github" : "list"], ["html", { open: "never" }]],
  use: {
    baseURL: WEB_URL,
    channel: "chrome",
    // Every test starts signed in as the seeded company admin; a spec overrides it for someone else.
    storageState: stateFile("admin"),
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    locale: "en-US",
    timezoneId: "Europe/Paris",
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"], channel: "chrome" } },
    // The flows people run on a phone, at a phone's size and with touch.
    { name: "mobile-chromium", use: { ...devices["Pixel 7"], channel: "chrome" }, grep: /@phone/ },
  ],
});
