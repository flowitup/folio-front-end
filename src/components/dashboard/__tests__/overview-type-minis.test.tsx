import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import enMessages from "@/messages/en.json";
import frMessages from "@/messages/fr.json";
import viMessages from "@/messages/vi.json";
import { OverviewTypeMinis } from "../overview-type-minis";
import { EXPENSE_TYPES, type TypeMonthlyBucket } from "@/lib/dashboard/overview-metrics";

const MESSAGES = { en: enMessages, fr: frMessages, vi: viMessages } as const;
const KEYS = ["2026-04", "2026-05", "2026-06", "2026-07", "2026-08", "2026-09"];

function buckets(totals: number[] = [0, 0, 0]): TypeMonthlyBucket[] {
  return EXPENSE_TYPES.map((type, i) => ({
    type,
    monthly: KEYS.map((key) => ({ key, total: 0, count: 0, credited: 0, creditCount: 0 })),
    total: totals[i],
    count: 0,
    deltaPct: null,
  }));
}

function renderMinis(locale: keyof typeof MESSAGES, b = buckets()) {
  return render(
    <NextIntlClientProvider locale={locale} messages={MESSAGES[locale]}>
      <OverviewTypeMinis buckets={b} viewExpenseHref={null} />
    </NextIntlClientProvider>
  );
}

function ticks(container: HTMLElement) {
  return Array.from(container.querySelectorAll("svg"))[0]
    .querySelectorAll("text");
}

describe("OverviewTypeMinis month ticks", () => {
  it("uses compact T<n> ticks in Vietnamese so the six labels don't overlap", () => {
    const { container } = renderMinis("vi");
    expect(Array.from(ticks(container)).map((n) => n.textContent)).toEqual(["T4", "T5", "T6", "T7", "T8", "T9"]);
  });

  it("keeps the short month name in English", () => {
    const { container } = renderMinis("en");
    expect(ticks(container)[0].textContent).toBe("Apr");
  });
});

describe("OverviewTypeMinis totals", () => {
  it("shows type totals that add up to the 6-month total", () => {
    const { container } = renderMinis("en", buckets([1500.5, 449.6, 99.9]));
    const text = (container.textContent ?? "").replace(/[  ]/g, " ");
    expect(text).toContain("1 500 €");
    expect(text).toContain("450 €");
    expect(text).toContain("100 €");
    expect(text).toContain("2 050 €");
    expect(screen.queryByText(/1 501/)).toBeNull();
  });
});

describe("OverviewTypeMinis screen-reader table", () => {
  it("lists each month's amount, count and returns next to the hidden chart", () => {
    const b = buckets([750, 0, 0]);
    b[0].monthly[5] = { key: "2026-09", total: -50, count: 0, credited: -50, creditCount: 1 };
    renderMinis("en", b);
    const table = screen.getAllByRole("table")[0];
    expect(table).toHaveTextContent("Sep 2026");
    expect(table.textContent?.replace(/[\u202f\u00a0]/g, " ")).toContain("-50 €");
    expect(table).toHaveTextContent(/return/i);
  });
});

describe("OverviewTypeMinis header at narrow widths", () => {
  it("lets the header wrap and keeps the expense link on one line", () => {
    const { container } = render(
      <NextIntlClientProvider locale="vi" messages={MESSAGES.vi}>
        <OverviewTypeMinis buckets={buckets()} viewExpenseHref="/vi/projects/p1/invoices" />
      </NextIntlClientProvider>
    );
    const link = container.querySelector('a[href="/vi/projects/p1/invoices"]') as HTMLElement;
    expect(link.className).toContain("whitespace-nowrap");
    expect(link.className).toContain("shrink-0");
    expect(link.parentElement!.className).toContain("flex-wrap");
  });
});

describe("OverviewTypeMinis links and values", () => {
  function withSpend(): TypeMonthlyBucket[] {
    const b = buckets([1200, 0, 0]);
    b[0].monthly[5] = { key: "2026-09", total: 1200, count: 2, credited: 0, creditCount: 0 };
    b[0].count = 2;
    b[0].deltaPct = -50;
    b[0].toDay = 16;
    return b;
  }

  it("opens the type's expenses of a month from its bar, and the type from its name", () => {
    render(
      <NextIntlClientProvider locale="en" messages={MESSAGES.en}>
        <OverviewTypeMinis buckets={withSpend()} viewExpenseHref="/en/projects/p1/invoices" />
      </NextIntlClientProvider>
    );
    const bar = screen.getByTestId("overview-type-bar-labor-2026-09");
    expect(bar.getAttribute("data-href")).toBe("/en/projects/p1/invoices?type=labor&month=2026-09");
    expect(bar.getAttribute("role")).toBe("link");
    expect(bar.getAttribute("tabindex")).toBe("0");
    expect(screen.getByTestId("overview-type-link-labor").getAttribute("href")).toBe(
      "/en/projects/p1/invoices?type=labor"
    );
  });

  it("prints each month's value and a neutral, named month-to-date delta", () => {
    const { container } = render(
      <NextIntlClientProvider locale="en" messages={MESSAGES.en}>
        <OverviewTypeMinis buckets={withSpend()} viewExpenseHref={null} />
      </NextIntlClientProvider>
    );
    expect(screen.getByTestId("overview-type-value-labor-2026-09").textContent).toMatch(/1\.2K/);
    const delta = screen.getByTestId("overview-type-delta-labor");
    expect(delta.textContent).toMatch(/Aug/);
    expect(delta.textContent).toMatch(/16/);
    expect(delta.getAttribute("style")).toBeNull();
    expect(container.querySelector("[data-href]")).toBeNull();
  });
});

describe("OverviewTypeMinis value labels over the trend line (L0-07 a)", () => {
  it("paints each value label after the trend line and its dots, with a card-coloured halo", () => {
    const b = buckets([2900, 0, 0]);
    // Close values: the line runs between neighbouring labels.
    b[0].monthly[3] = { key: "2026-07", total: 1000, count: 1, credited: 0, creditCount: 0 };
    b[0].monthly[4] = { key: "2026-08", total: 1100, count: 1, credited: 0, creditCount: 0 };
    b[0].monthly[5] = { key: "2026-09", total: 800, count: 1, credited: 0, creditCount: 0 };
    renderMinis("vi", b);

    const label = screen.getByTestId("overview-type-value-labor-2026-08");
    const svg = label.closest("svg")!;
    const line = svg.querySelector("polyline")!;
    const dots = svg.querySelectorAll("circle");
    expect(dots.length).toBeGreaterThan(0);
    for (const node of [line, ...Array.from(dots)]) {
      expect(node.compareDocumentPosition(label) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    expect(label.getAttribute("stroke")).toBe("var(--card-paper)");
    expect(label.getAttribute("stroke-width")).toBe("3");
    expect(label.getAttribute("paint-order")).toBe("stroke");
    expect(label.getAttribute("fill")).toBe("var(--muted)");
  });

  it("keeps the month hit areas painted last, over the labels", () => {
    const b = buckets([1200, 0, 0]);
    b[0].monthly[5] = { key: "2026-09", total: 1200, count: 2, credited: 0, creditCount: 0 };
    render(
      <NextIntlClientProvider locale="en" messages={MESSAGES.en}>
        <OverviewTypeMinis buckets={b} viewExpenseHref="/en/projects/p1/invoices" />
      </NextIntlClientProvider>
    );
    const label = screen.getByTestId("overview-type-value-labor-2026-09");
    const hit = screen.getByTestId("overview-type-bar-labor-2026-09");
    expect(label.compareDocumentPosition(hit) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
