import { mkdirSync } from "node:fs";
import path from "node:path";
import { saveSession } from "./helpers/auth-helper";
import { API_URL, stateFile, WEB_URL } from "./helpers/stack";

/**
 * Fails at once, with the command to run, when the stack is not up. The suite used to skip itself in
 * that case, so it stopped being run and 30 of its tests broke unseen.
 */
export default async function globalSetup(): Promise<void> {
  for (const url of [`${API_URL.replace(/\/api\/v1$/, "")}/health`, `${WEB_URL}/en/login`]) {
    const up = await fetch(url).then((r) => r.ok, () => false);
    if (!up) throw new Error(`Nothing answers at ${url}. Start the stack: scripts/e2e/stack.sh up`);
  }
  mkdirSync(path.dirname(stateFile("admin")), { recursive: true });
  for (const persona of ["admin", "ops", "eve"] as const) await saveSession(persona);
}
