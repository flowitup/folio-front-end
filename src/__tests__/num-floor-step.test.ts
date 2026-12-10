/**
 * The amounts floor of globals.css (from 1 024 px, inside the 0.9 content): `max(13.5px, 1em)` on `.num`,
 * `.tabular-nums` and badges. `1em` in a font-size is the parent's size, so without an exclusion the rule
 * replaced the element's own type step: a total drawn at step 4 (16 px on screen) showed at 14.4 px.
 * Read from the real stylesheet, three halves (TL rulings of 03:49Z and 04:10Z, wave 8):
 * - from 1 280 px the floor leaves the headline steps (`text-step-4` to `text-step-7`) alone;
 * - from 1 024 to 1 279 px it matches exactly what it matched before (the purse tiles are too narrow there);
 * - steps 1 to 3 and an amount without a size of its own keep the floor at both.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

const css = readFileSync(path.resolve(__dirname, "../app/globals.css"), "utf8");
const FLOOR = /([^{}]*\.app-zoom :is\(\.num, \.tabular-nums, \[data-slot="badge"\]\)[^{}]*)\{\s*font-size:\s*max\(13\.5px, 1em\);/;

/** The floor rule of the `@media (min-width: 1024px)` block: what holds from 1280 px. */
function floorSelector(): string {
  const media = css.indexOf("@media (min-width: 1024px) {");
  expect(media).toBeGreaterThan(-1);
  const m = css.slice(media).match(FLOOR);
  if (!m) throw new Error("the amounts floor rule is not in the 1024 px block");
  return m[1].trim();
}

/** The floor rule that only applies from 1024 to 1279 px, added to the one above there. */
function narrowSelector(): string {
  const media = css.indexOf("@media (min-width: 1024px) and (max-width: 1279.98px) {");
  expect(media).toBeGreaterThan(-1);
  const m = css.slice(media).match(FLOOR);
  if (!m) throw new Error("the 1024–1279 px floor rule is missing");
  return m[1].trim();
}

function element(className: string, attrs: Record<string, string> = {}): HTMLElement {
  const zoom = document.createElement("div");
  zoom.className = "app-zoom";
  const el = document.createElement("span");
  el.className = className;
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  zoom.appendChild(el);
  document.body.appendChild(zoom);
  return el;
}

const HEADLINE = [
  "num text-step-4 font-semibold",
  "num text-step-5 mt-1 block whitespace-nowrap font-semibold",
  "tabular-nums text-step-6",
  "num text-step-7 font-semibold",
];
const SMALL_STEPS = [
  "num whitespace-nowrap text-step-3 font-semibold",
  "num block text-step-1 font-medium leading-5",
  "tabular-nums text-step-2",
];
const NO_SIZE = ["num font-semibold", "tabular-nums"];
const EXCLUDED = ["num text-[14px]", "num text-xs", "num stamp", "num text-step-5 text-xs"];

describe("the amounts floor and the type steps (globals.css, from 1024 px)", () => {
  it("from 1280 px: the floor rule excludes text-step-4 to text-step-7, and only those steps", () => {
    const sel = floorSelector();
    for (const n of [4, 5, 6, 7]) expect(sel).toContain(`:not([class*="text-step-${n}"])`);
    for (const n of [1, 2, 3]) expect(sel).not.toContain(`text-step-${n}`);
    for (const cls of HEADLINE) expect(element(cls).matches(sel), cls).toBe(false);
    expect(element("text-step-4", { "data-slot": "badge" }).matches(sel)).toBe(false);
  });

  it("from 1024 to 1279 px: a headline step keeps the floor, as before", () => {
    const sel = narrowSelector();
    for (const cls of HEADLINE) expect(element(cls).matches(sel), cls).toBe(true);
    expect(element("text-step-4", { "data-slot": "badge" }).matches(sel)).toBe(true);
    // The second rule adds the headline steps only: nothing else, and the same three exclusions.
    for (const cls of [...SMALL_STEPS, ...NO_SIZE]) expect(element(cls).matches(sel), cls).toBe(false);
    for (const cls of EXCLUDED) expect(element(cls).matches(sel), cls).toBe(false);
  });

  it("from 1024 to 1279 px the two rules together match what the floor matched before", () => {
    const both = (el: HTMLElement) => el.matches(floorSelector()) || el.matches(narrowSelector());
    for (const cls of [...HEADLINE, ...SMALL_STEPS, ...NO_SIZE]) expect(both(element(cls)), cls).toBe(true);
    for (const cls of EXCLUDED) expect(both(element(cls)), cls).toBe(false);
  });

  it("steps 1 to 3 and an amount without a size keep the floor at every width", () => {
    const sel = floorSelector();
    for (const cls of [...SMALL_STEPS, ...NO_SIZE]) expect(element(cls).matches(sel), cls).toBe(true);
    expect(element("text-step-2", { "data-slot": "badge" }).matches(sel)).toBe(true);
    expect(element("", { "data-slot": "badge" }).matches(sel)).toBe(true);
  });

  it("the rule's other exclusions stay as they were", () => {
    const sel = floorSelector();
    for (const cls of EXCLUDED) expect(element(cls).matches(sel), cls).toBe(false);
  });
});
