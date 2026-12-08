/**
 * In Tailwind v4 `focus:outline-none` sets `--tw-outline-style: none`, and a
 * `focus-visible:outline-2` ring reads that same variable, so the keyboard
 * ring never shows (J3-020: the sidebar project switcher, the planning task
 * cards). No class list may pair the two; a `focus-visible:ring-*` ring is a
 * box-shadow and is not affected.
 */
import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const SRC = path.resolve(__dirname, "../../..");

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return name === "__tests__" ? [] : sourceFiles(full);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [full] : [];
  });
}

const CANCELLED_RING = /focus:outline-none\b[^"'`]*focus-visible:outline-(?:\d|\[|solid|offset)|focus-visible:outline-(?:\d|\[)[^"'`]*focus:outline-none\b/;

describe("keyboard focus rings", () => {
  it("never pairs focus:outline-none with a focus-visible outline ring", () => {
    const offenders = sourceFiles(SRC).flatMap((file) =>
      readFileSync(file, "utf8")
        .split("\n")
        .map((line, i) => ({ line, at: `${path.relative(SRC, file)}:${i + 1}` }))
        .filter(({ line }) => CANCELLED_RING.test(line))
        .map(({ at }) => at),
    );
    expect(offenders).toEqual([]);
  });

  it("gives the sidebar project switcher, task card and week chip a solid ring", () => {
    for (const file of ["components/layout/Sidebar.tsx", "components/planning/task-card.tsx", "components/planning/week-view.tsx"]) {
      const text = readFileSync(path.join(SRC, file), "utf8");
      expect(text, file).toContain("focus-visible:outline-solid focus-visible:outline-2");
    }
  });
});
