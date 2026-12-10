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
    // C6: to the cent, and to the cent the parts add up to the total.
    expect(text).toContain("1 500,50 €");
    expect(text).toContain("449,60 €");
    expect(text).toContain("99,90 €");
    expect(text).toContain("2 050,00 €");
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
    expect(table.textContent?.replace(/[\u202f\u00a0]/g, " ")).toContain("\u221250,00 €");
    expect(table).toHaveTextContent(/return/i);
  });

  it("hides the table in a 1 px sr-only block, never sr-only on the table itself (390: no sideways scroll)", () => {
    renderMinis("en", buckets([750, 0, 0]));
    for (const table of screen.getAllByRole("table")) {
      expect(table).not.toHaveClass("sr-only");
      expect(table.parentElement).toHaveClass("sr-only");
      expect(table.parentElement?.tagName).toBe("DIV");
    }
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
    expect(screen.getByTestId("overview-type-value-labor-2026-09").textContent).toBe("1,2\u00a0k€");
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

describe("OverviewTypeMinis empty month and empty base (L0-18)", () => {
  const EMPTY = { total: 0, count: 0, credited: 0, creditCount: 0 };
  // Labor: 41 expenses over six months, August spent, September as given.
  function labor(current: Partial<TypeMonthlyBucket["monthly"][number]>, deltaPct: number | null, base = 5000) {
    const b = buckets([5000, 0, 0]);
    b[0].monthly[4] = base ? { key: "2026-08", total: base, count: 41, credited: 0, creditCount: 0 } : { key: "2026-08", ...EMPTY };
    b[0].monthly[5] = { key: "2026-09", ...EMPTY, ...current };
    b[0].count = 41;
    b[0].deltaPct = deltaPct;
    b[0].toDay = 8;
    return b;
  }

  it("says in words that the type has nothing this month, never −100 %", () => {
    const { container } = renderMinis("vi", labor({}, -100));
    // The count beside it covers six months, so the month is named.
    expect(screen.getByTestId("overview-type-no-spend-labor").textContent).toBe("chưa có khoản chi tháng 9");
    expect(screen.queryByTestId("overview-type-delta-labor")).toBeNull();
    expect(container.textContent).not.toMatch(/[−-]100/);
  });

  it.each([
    ["en", "no expense in September yet"],
    ["fr", "aucune dépense en septembre"],
  ] as const)("words it in %s too", (locale, text) => {
    renderMinis(locale, labor({}, -100));
    expect(screen.getByTestId("overview-type-no-spend-labor").textContent).toBe(text);
  });

  it("shows — for an empty base, heard as 'nothing to compare with'", () => {
    renderMinis("vi", labor({ total: 9.6, count: 1 }, null, 0));
    const cell = screen.getByTestId("overview-type-no-base-labor");
    expect(cell.querySelector('[aria-hidden="true"]')?.textContent).toBe("—");
    expect(cell.querySelector(".sr-only")?.textContent).toBe("không có số để so sánh");
    expect(screen.queryByTestId("overview-type-delta-labor")).toBeNull();
  });

  it("uses the words, never a bare —, when the month and its base are both empty", () => {
    renderMinis("vi", labor({}, null, 0));
    expect(screen.getByTestId("overview-type-no-spend-labor")).toBeInTheDocument();
    expect(screen.queryByTestId("overview-type-no-base-labor")).toBeNull();
  });

  it("keeps the percentage otherwise, a month a return nets to 0 included", () => {
    renderMinis("en", labor({ total: 0, count: 1, credited: -120, creditCount: 1 }, -100));
    expect(screen.getByTestId("overview-type-delta-labor").textContent).toBe("\u2212100\u00a0% vs Aug 1–8");
    expect(screen.queryByTestId("overview-type-no-spend-labor")).toBeNull();
  });

  it("says nothing about the month while the expenses are unavailable", () => {
    render(
      <NextIntlClientProvider locale="vi" messages={MESSAGES.vi}>
        <OverviewTypeMinis buckets={labor({}, -100)} viewExpenseHref={null} unavailable />
      </NextIntlClientProvider>
    );
    expect(screen.queryByTestId("overview-type-no-spend-labor")).toBeNull();
    expect(screen.queryByTestId("overview-type-no-base-labor")).toBeNull();
  });
});
