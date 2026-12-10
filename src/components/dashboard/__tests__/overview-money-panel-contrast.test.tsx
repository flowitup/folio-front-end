/**
 * Every line of text on the ink money panel of a site's Tổng quan meets
 * WCAG AA (4.5:1) against the panel, with the colours read from globals.css
 * [J1-041]. Round 3's axe found two lines under it: the company's cash line
 * in --accent-ink (2.88:1) and "còn lại" dimmed from a negative amount's red
 * (3.84:1). The check walks the rendered panel: a text's colour is the
 * nearest inline colour, dimmed by every opacity up to the panel.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import viMessages from "@/messages/vi.json";
import { OverviewMoneyPanel } from "../overview-money-panel";
import { computeBudgetMetrics, computeMonthDelta, type MonthlySpendPoint } from "@/lib/dashboard/overview-metrics";

const css = readFileSync(path.resolve(__dirname, "../../../app/globals.css"), "utf8");
const rootBlock = css.match(/:root\s*\{([\s\S]*?)\n\}/)![1];

function token(name: string): string {
  const m = rootBlock.match(new RegExp(`\\s${name}:\\s*([^;]+);`));
  if (!m) throw new Error(`token ${name} not found`);
  return m[1].trim();
}

type Rgb = [number, number, number];

function rgb(value: string): Rgb {
  const v = value.trim();
  const ref = v.match(/^var\((--[\w-]+)\)$/);
  if (ref) return rgb(token(ref[1]));
  const h = v.match(/^#([0-9a-f]{6})$/i);
  if (h) return [0, 2, 4].map((i) => parseInt(h[1].slice(i, i + 2), 16)) as Rgb;
  const f = v.match(/^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/);
  if (f) return [Number(f[1]), Number(f[2]), Number(f[3])];
  // color-mix(in srgb, A p%, B): the panel's red is mixed from tokens (S3-WEB-21).
  const mix = v.match(/^color-mix\(in srgb,\s*(.+?)\s+(\d+(?:\.\d+)?)%,\s*(.+)\)$/);
  if (mix) {
    const [a, b, p] = [rgb(mix[1]), rgb(mix[3]), Number(mix[2]) / 100];
    return a.map((c, i) => Math.round(p * c + (1 - p) * b[i])) as Rgb;
  }
  throw new Error(`cannot read the colour ${value}`);
}

function luminance([r, g, b]: Rgb): number {
  const lin = (c: number) => (c / 255 <= 0.03928 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrast(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const blend = (fg: Rgb, bg: Rgb, alpha: number): Rgb =>
  fg.map((c, i) => Math.round(alpha * c + (1 - alpha) * bg[i])) as Rgb;

const hex = (c: Rgb) => `#${c.map((v) => v.toString(16).padStart(2, "0")).join("")}`;

/** Text under 4.5:1 on the panel, as "text → colour ratio". */
function lowContrastTexts(panel: HTMLElement): string[] {
  const background = rgb("var(--ink)");
  const failures: string[] = [];
  for (const el of [panel, ...Array.from(panel.querySelectorAll<HTMLElement>("*"))]) {
    if (el.closest("svg") || el.closest(".sr-only")) continue;
    const own = Array.from(el.childNodes)
      .filter((n) => n.nodeType === Node.TEXT_NODE)
      .map((n) => n.textContent ?? "")
      .join("")
      .trim();
    if (!own) continue;
    let colour: string | null = null;
    let alpha = 1;
    for (let node: HTMLElement | null = el; node; node = node.parentElement) {
      if (!colour && node.style.color) colour = node.style.color;
      if (node.style.opacity) alpha *= Number(node.style.opacity);
      if (node === panel) break;
    }
    const shown = blend(rgb(colour!), background, alpha);
    const ratio = contrast(shown, background);
    if (ratio < 4.5) failures.push(`${own} → ${hex(shown)} ${ratio.toFixed(2)}:1`);
  }
  return failures;
}

function series(totals: number[]): MonthlySpendPoint[] {
  return totals.map((total, i) => ({ key: `2026-0${i + 1}`, total, count: 1, credited: 0, creditCount: 0 }));
}

function renderPanel() {
  const monthlySeries = series([400, 300, 500, 200, 600, 300]);
  return render(
    <NextIntlClientProvider locale="vi" messages={viMessages}>
      <OverviewMoneyPanel
        spentTotal={1300}
        budgetMetrics={computeBudgetMetrics(2000, 1300, 1500)}
        monthlySeries={monthlySeries}
        monthDelta={computeMonthDelta(monthlySeries)}
        pendingRefunds={{ count: 2, total: 180 }}
        unassigned={{ count: 1, total: 50 }}
        // Round 3's data: company cash advanced, the personal purse overspent.
        purses={[
          { key: "company", released: 1000, spent: 400, count: 2, cashAdvanced: 250 },
          { key: "personal", released: 500, spent: 900, count: 3, cashAdvanced: 0 },
        ]}
        expensesHref="/vi/projects/p1/invoices"
      />
    </NextIntlClientProvider>
  );
}

describe("OverviewMoneyPanel contrast on the ink panel [J1-041]", () => {
  it("draws on var(--ink), the background the check measures against", () => {
    renderPanel();
    expect(screen.getByTestId("overview-money-panel").style.background).toBe("var(--ink)");
  });

  it("keeps every text at 4.5:1 or more, with a cash line and an overspent purse shown", () => {
    renderPanel();
    // Both lines axe flagged are on screen.
    expect(screen.getByTestId("overview-purse-cash-company")).toBeInTheDocument();
    expect(screen.getByTestId("overview-purse-personal").textContent).toContain("−400");
    expect(lowContrastTexts(screen.getByTestId("overview-money-panel"))).toEqual([]);
  });

  it("measures the two lines axe flagged at their round-3 colours before the fix", () => {
    // The check itself: the old colours fail it with axe's ratios.
    const ink = rgb("var(--ink)");
    // --accent-ink of round 3 (#97501a; P1 made it #924d18).
    expect(contrast(rgb("#97501a"), ink)).toBeCloseTo(2.88, 2);
    expect(contrast(blend(rgb("#e8a58a"), ink, 0.6), ink)).toBeCloseTo(3.84, 1);
  });
});
