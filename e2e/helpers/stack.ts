import path from "node:path";

/** Where `scripts/e2e/stack.sh` serves the app. Override both to test another copy of the stack. */
export const WEB_URL = process.env.BASE_URL || `http://localhost:${process.env.E2E_WEB_PORT || 3100}`;
export const API_URL =
  process.env.E2E_API_URL || `http://localhost:${process.env.E2E_API_PORT || 5100}/api/v1`;

/** The people the suite signs in as (`seed-data.ts` holds their phone numbers). */
export type Persona = "admin" | "ops" | "eve";

/** The saved session of a persona, written once per run by `global-setup.ts`. */
export function stateFile(persona: Persona): string {
  return path.join(__dirname, "..", ".auth", `${persona}.json`);
}

/** For a test that must start signed out. */
export const SIGNED_OUT = { cookies: [], origins: [] };
