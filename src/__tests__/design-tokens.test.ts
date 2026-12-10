/**
 * Colour tokens of the web (P1 "Ô liu tinh chỉnh", tokens/P1-final.md §2, light
 * column; S3-WEB-21) and the contrast each text token promises. Read from the real stylesheet, so a value change
 * in globals.css that breaks a pair fails here (S3-WEB-2, S-3).
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

const css = readFileSync(path.resolve(__dirname, "../app/globals.css"), "utf8");
const rootBlock = css.match(/:root\s*\{([\s\S]*?)\n\}/)![1];

function token(name: string): string {
  const m = rootBlock.match(new RegExp(`\\s${name}:\\s*([^;]+);`));
  if (!m) throw new Error(`token ${name} not found`);
  return m[1].trim();
}

function hex(value: string): string {
  const v = value.trim();
  const ref = v.match(/^var\((--[\w-]+)\)$/);
  const resolved = ref ? token(ref[1]) : v;
  // color-mix(in srgb, A p%, B): the hero mixes of S3-WEB-21.
  const mix = resolved.match(/^color-mix\(in srgb,\s*(.+?)\s+(\d+(?:\.\d+)?)%,\s*(.+)\)$/);
  if (mix) {
    const [a, b, p] = [hex(mix[1]), hex(mix[3]), Number(mix[2]) / 100];
    const ch = (h: string, i: number) => parseInt(h.slice(i, i + 2), 16);
    return (
      "#" +
      [1, 3, 5].map((i) => Math.round(p * ch(a, i) + (1 - p) * ch(b, i)).toString(16).padStart(2, "0")).join("")
    );
  }
  if (!/^#[0-9a-f]{6}$/i.test(resolved)) throw new Error(`${value} is not a hex colour`);
  return resolved.toLowerCase();
}

function luminance(h: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(hex(a)), luminance(hex(b))].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

function ruleColor(selector: string): string {
  const escaped = selector.replace(/\./g, "\\.");
  const block = css.match(new RegExp(`${escaped} \\{([^}]*)\\}`))![1];
  return block.match(/(?:^|\n)\s*color:\s*([^;]+);/)![1].trim();
}

describe("P1-final §2 light values", () => {
  // Web name (column "Web today") → light value of P1-final §2.
  const SPEC: Record<string, string> = {
    "--paper": "#f5f1ea",
    "--card-paper": "#ffffff",
    "--paper-2": "#efe9de",
    "--line": "#e3dccd",
    "--line-strong": "#867e71",
    "--ink": "#1a1a1a",
    "--muted": "#5a554c",
    "--accent": "#e8843c",
    "--on-accent": "#1a1a1a",
    "--accent-ink": "#924d18",
    "--accent-tint": "#fbe7d4",
    "--positive-ink": "#016a5d",
    "--positive-tint": "#ddefe4",
    "--warning-ink": "#7f560c",
    "--warning-tint": "#f5e9cf",
    "--negative-ink": "#a8302a",
    "--negative-tint": "#f7dcd7",
    "--negative": "#b83f2f",
    "--positive": "#179b89",
    "--warning": "#c98e2b",
    "--hero": "#1a1a1a",
    "--hero-tile": "#2c2a26",
    "--hero-track": "#3a3631",
    "--hero-ink": "#f5f1ea",
    "--hero-muted": "#b9b1a4",
    "--hero-line": "#45403a",
    "--series-1": "#dd7630",
    "--series-2": "#3b6ea5",
    "--series-3": "#857d71",
    "--chart-grid": "#f0ece3",
  };

  it.each(Object.entries(SPEC))("%s is %s", (name, value) => {
    expect(hex(token(name))).toBe(value);
  });

  it("the hero mixes and the warm edge are made of palette tokens only", () => {
    expect(token("--hero-negative")).toBe("color-mix(in srgb, var(--negative) 55%, var(--hero-ink))");
    expect(token("--hero-accent")).toBe("color-mix(in srgb, var(--accent) 50%, var(--hero-ink))");
    expect(token("--hero-series-2")).toBe("color-mix(in srgb, var(--series-2) 50%, var(--hero-ink))");
    expect(token("--accent-edge")).toBe("color-mix(in srgb, var(--accent) 40%, var(--accent-tint))");
    expect(hex("var(--hero-negative)")).toBe("#d38f83");
  });

  it("the scrim and the card shadow use the spec values", () => {
    expect(token("--scrim").replace(/\s/g, "")).toBe("rgba(26,26,26,0.42)");
    expect(token("--shadow-card").replace(/\s/g, "")).toBe(
      "01px0rgba(26,26,26,0.03),010px28px-18pxrgba(26,26,26,0.18)"
    );
  });
});

describe("contrast promised by the spec", () => {
  it.each([
    ["--muted", "--paper", 4.5],
    ["--muted", "--card-paper", 4.5],
    ["--accent-ink", "--paper", 4.5],
    ["--accent-ink", "--accent-tint", 4.5],
    ["--on-accent", "--accent", 4.5],
    ["--positive-ink", "--positive-tint", 4.5],
    ["--warning-ink", "--warning-tint", 4.5],
    ["--negative-ink", "--negative-tint", 4.5],
    ["--hero-ink", "--hero", 4.5],
    ["--hero-muted", "--hero", 4.5],
    ["--hero-muted", "--hero-tile", 4.5],
    // A control edge on a card or on the page (non-text, 3:1).
    ["--line-strong", "--card-paper", 3],
    ["--line-strong", "--paper", 3],
    // Coloured words and amounts on the hero and its tiles (S3-WEB-21).
    ["--hero-negative", "--hero", 4.5],
    ["--hero-negative", "--hero-tile", 4.5],
    ["--hero-accent", "--hero", 4.5],
    ["--hero-accent", "--hero-tile", 4.5],
    ["--hero-series-2", "--hero", 4.5],
    ["--hero-series-2", "--hero-tile", 4.5],
  ] as const)("%s on %s reaches %s:1", (fg, bg, min) => {
    expect(contrast(`var(${fg})`, `var(${bg})`)).toBeGreaterThanOrEqual(min);
  });
});

describe("stamps take their text colour from the tokens (S-3)", () => {
  it.each([
    [".stamp.accent", "--accent-ink", "--accent-tint"],
    [".stamp.positive", "--positive-ink", "--positive-tint"],
    [".stamp.warning", "--warning-ink", "--warning-tint"],
    [".stamp.negative", "--negative-ink", "--negative-tint"],
  ] as const)("%s uses var(%s) and reaches 4.5:1 on its tint", (selector, ink, tint) => {
    const color = ruleColor(selector);
    expect(color).toBe(`var(${ink})`);
    expect(contrast(color, `var(${tint})`)).toBeGreaterThanOrEqual(4.5);
  });
});
