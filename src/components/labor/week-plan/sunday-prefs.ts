/**
 * "Làm cả Chủ nhật": which weeks of a project show Sunday. The plan API keeps
 * items, not week settings, so the switch is remembered on this device. A week
 * never switched shows Sunday when it has a job on that day.
 */

/** Monday (YYYY-MM-DD) of a week → Sunday shown or not. */
export type SundayPrefs = Record<string, boolean>;

/** Enough to cover half a year of weeks; older ones are dropped. */
const MAX_WEEKS = 26;

const storageKey = (projectId: string) => `folio:week-plan:sunday:${projectId}`;

export function readSundayPrefs(projectId: string): SundayPrefs {
  if (typeof window === "undefined") return {};
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(storageKey(projectId)) ?? "{}");
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return Object.fromEntries(
      Object.entries(parsed).filter(
        (entry): entry is [string, boolean] => /^\d{4}-\d{2}-\d{2}$/.test(entry[0]) && typeof entry[1] === "boolean",
      ),
    );
  } catch {
    return {};
  }
}

export function writeSundayPrefs(projectId: string, prefs: SundayPrefs): void {
  if (typeof window === "undefined") return;
  const recent = Object.fromEntries(Object.entries(prefs).sort(([a], [b]) => b.localeCompare(a)).slice(0, MAX_WEEKS));
  try {
    window.localStorage.setItem(storageKey(projectId), JSON.stringify(recent));
  } catch {
    // Private mode or a full store: the switch still works for this visit.
  }
}
