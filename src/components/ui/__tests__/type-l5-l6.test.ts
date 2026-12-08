/**
 * L5 (no text under 12 px on screen, sentence-case labels) and L6 (one number
 * font) in globals.css. Sizes on screen are the code size times the zoom of
 * the content: 0.9 inside .app-zoom on desktop, 1 elsewhere.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

const css = readFileSync(path.resolve(__dirname, "../../../app/globals.css"), "utf8");
const DESKTOP_ZOOM = 0.9;

function block(selector: string): string {
  const at = css.indexOf(`${selector} {`);
  expect(at, `${selector} in globals.css`).toBeGreaterThan(-1);
  return css.slice(at, css.indexOf("}", at));
}

describe("L6 numbers", () => {
  it(".num is Inter with tabular figures, not the mono face", () => {
    const num = block("\n.num");
    expect(num).toMatch(/font-family:\s*var\(--font-inter\)/);
    expect(num).toMatch(/font-variant-numeric:\s*tabular-nums/);
    expect(num).not.toMatch(/jetbrains/i);
  });
});

describe("L5 text sizes", () => {
  it("every px font size written in globals.css is at least 12 px on screen inside the zoom", () => {
    const sizes = [...css.matchAll(/font-size:\s*([0-9.]+)px;/g)].map((m) => Number(m[1]));
    expect(sizes.length).toBeGreaterThan(0);
    // The one 12px rule is the floor for content outside the zoom (zoom 1).
    for (const size of sizes.filter((s) => s !== 12)) {
      expect(size * DESKTOP_ZOOM, `${size}px`).toBeGreaterThanOrEqual(12);
    }
  });

  it("sizes divided by --zoom-here are never below 12 px on screen", () => {
    const onScreen = [...css.matchAll(/calc\(([0-9.]+)px \/ var\(--zoom-here\)\)/g)]
      .filter((m) => /font-size:\s*$|--text-[a-z0-9-]+:\s*$/.test(css.slice(Math.max(0, (m.index ?? 0) - 40), m.index)))
      .map((m) => Number(m[1]));
    expect(onScreen.length).toBeGreaterThan(10);
    for (const size of onScreen) expect(size).toBeGreaterThanOrEqual(12);
  });

  it("text-xs is 12 px on screen", () => {
    expect(css).toMatch(/--text-xs:\s*calc\(12px \/ var\(--zoom-here\)\);/);
  });

  it("floors the small sizes still written in code, without shrinking responsive ones", () => {
    const outside = css.match(
      /\n:is\(\[class\*="text-\[9"\], \[class\*="text-\[10"\], \[class\*="text-\[11"\]\):not\((:is\([^)]*\))\) \{\s*font-size: 12px;/
    );
    const inside = css.match(
      /\.app-zoom :is\([^)]*\[class\*="text-\[12"\], \[class\*="text-\[13px"\]\):not\((:is\([^)]*\))\) \{\s*font-size: calc\(12px \/ var\(--app-zoom\)\);/
    );
    expect(outside).not.toBeNull();
    expect(inside).not.toBeNull();
    for (const skip of [outside![1], inside![1]]) {
      // A breakpoint or state size keeps the element out of the floor …
      for (const size of [":text-[1", ":text-[9", ":text-sm", ":text-base", ":text-lg", ":text-step"]) {
        expect(skip).toContain(`[class*="${size}"]`);
      }
      // … but a state colour such as hover:text-[var(--ink)] does not.
      expect(skip).not.toContain('[class*=":text-["]');
      expect(skip).not.toContain(":text-[var");
    }
  });

  it("labels, stamps and table headers are sentence case with no letter-spacing", () => {
    // Only the first letter of a label is raised (sentence case), never the whole text.
    const upper = [...css.matchAll(/([^{}]*)\{[^}]*text-transform:\s*uppercase/g)].map((m) =>
      m[1].replace(/\/\*[\s\S]*?\*\//g, "").trim()
    );
    expect(upper).toHaveLength(1);
    for (const selector of upper[0].split(",")) expect(selector.trim()).toMatch(/::first-letter$/);
    for (const selector of ["\n.label-cap", "  .stamp", "  table.ledger th", "\n.pop-label", "\n.nc-tag"]) {
      const rule = block(selector);
      expect(rule, selector).toMatch(/font-size:\s*calc\(12px \/ var\(--zoom-here\)\)/);
      expect(rule, selector).not.toMatch(/letter-spacing:\s*0\.\d+em/);
    }
  });

  it("uses --muted, never --muted-2, for text and placeholders", () => {
    const textUses = [...css.matchAll(/(?:^|[;{\s])color:\s*var\(--muted-2\)/g)];
    expect(textUses).toHaveLength(0);
  });
});
