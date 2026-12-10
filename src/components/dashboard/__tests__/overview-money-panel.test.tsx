import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import enMessages from "@/messages/en.json";
import frMessages from "@/messages/fr.json";
import viMessages from "@/messages/vi.json";
import { OverviewMoneyPanel, type OverviewMoneyPanelProps } from "../overview-money-panel";
import { computeBudgetMetrics, computeMonthDelta, type MonthlySpendPoint } from "@/lib/dashboard/overview-metrics";

function series(totals: number[]): MonthlySpendPoint[] {
  return totals.map((total, i) => ({
    key: `2026-0${i + 1}`,
    total,
    count: total > 0 ? 1 : 0,
    credited: total < 0 ? total : 0,
    creditCount: total < 0 ? 1 : 0,
  }));
}

function renderPanel(totals: number[], overrides: Partial<OverviewMoneyPanelProps> = {}, locale = "en") {
  const monthlySeries = series(totals);
  const props: OverviewMoneyPanelProps = {
    spentTotal: 0,
    budgetMetrics: computeBudgetMetrics(1000, 290, 0),
    monthlySeries,
    monthDelta: computeMonthDelta(monthlySeries),
    pendingRefunds: { count: 0, total: 0 },
    purses: [],
    ...overrides,
  };
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === "fr" ? frMessages : locale === "vi" ? viMessages : enMessages}>
      <OverviewMoneyPanel {...props} />
    </NextIntlClientProvider>
  );
}

describe("OverviewMoneyPanel sparkline", () => {
  it.each([
    [[0, 0, 0, 0, 0, -250]],
    [[500, 300, 0, 200, 100, -250]],
  ])("keeps every point inside the chart for %j", (totals) => {
    const { container } = renderPanel(totals);
    const circles = container.querySelectorAll("svg circle");
    expect(circles.length).toBe(6);
    circles.forEach((c) => {
      const cy = Number(c.getAttribute("cy"));
      expect(cy).toBeGreaterThanOrEqual(0);
      expect(cy).toBeLessThanOrEqual(40);
    });
  });
});

describe("OverviewMoneyPanel percent formatting", () => {
  it("spaces the percent sign the French way, like the Bank credit card", () => {
    const { container } = renderPanel([100, 200, 300, 400, 500, 1800], {
      budgetMetrics: computeBudgetMetrics(null, 290, 1000),
    }, "fr");
    const text = (container.textContent ?? "").replace(/[  ]/g, " ");
    expect(text).toContain("29 % dépensé");
    expect(text).toContain("+260 % vs");
  });

  it("writes the same C6 form in en", () => {
    const { container } = renderPanel([100, 200, 300, 400, 500, 1800], {
      budgetMetrics: computeBudgetMetrics(null, 290, 1000),
    });
    expect(container.textContent).toContain("29\u00a0% spent");
    expect(container.textContent).toContain("+260\u00a0% vs");
    expect(screen.queryByText(/%%/)).toBeNull();
  });
});

describe("OverviewMoneyPanel drill-down", () => {
  const BASE = "/fr/projects/p1/invoices";
  const purses = [
    { key: "company" as const, released: 1000, spent: 400, count: 2, cashAdvanced: 0 },
    { key: "personal" as const, released: 0, spent: 120, count: 1, cashAdvanced: 0 },
  ];

  it("opens each month of the sparkline on its expenses", () => {
    const { container } = renderPanel([100, 200, 300, 400, 500, 600], { expensesHref: BASE });
    const hit = container.querySelector('[data-testid="overview-spark-2026-03"]')!;
    expect(hit.getAttribute("data-href")).toBe(`${BASE}?month=2026-03`);
    expect(hit.getAttribute("role")).toBe("link");
    expect(hit.getAttribute("tabindex")).toBe("0");
  });

  it("lets the sparkline shrink with its viewBox at 390, 158 px wide where there is room", () => {
    const { container } = renderPanel([100, 200, 300, 400, 500, 600], { expensesHref: BASE });
    const spark = container.querySelector('[data-testid="overview-spark"]')!;
    const svg = spark.querySelector("svg")!;
    expect(spark).toHaveClass("min-w-0");
    expect(svg).toHaveClass("max-w-full", "h-auto");
    expect([svg.getAttribute("width"), svg.getAttribute("viewBox")]).toEqual(["158", "0 0 158 40"]);
  });

  it("links the purses and the spend in no purse; the refund pills left the hero for Cần xử lý [L52]", () => {
    renderPanel([0, 0, 0, 0, 0, 100], {
      expensesHref: BASE,
      purses,
      unassigned: { count: 1, total: 50 },
      pendingRefunds: { count: 1, total: 120 },
    });
    const companyLinks = screen.getByTestId("overview-purse-company").querySelectorAll("a");
    expect(companyLinks[0].getAttribute("href")).toBe(`${BASE}?purse=company`);
    expect(screen.getByTestId("overview-unassigned-spend").querySelector("a")!.getAttribute("href")).toBe(
      `${BASE}?purse=none`
    );
    expect(screen.queryByTestId("dashboard-refundable-by-company")).toBeNull();
    expect(screen.queryByTestId("dashboard-refundable-by-bank")).toBeNull();
    // [W5] The personal purse names its waiting count by its channel.
    expect(screen.getByTestId("overview-purse-personal").textContent).toContain("1 refundable · company");
  });

  it("rings an unfunded purse that spent, and draws no arc at 0 %", () => {
    renderPanel([0, 0, 0, 0, 0, 100], { purses });
    const personal = screen.getByTestId("overview-purse-personal");
    expect(personal.querySelector('[data-testid="purse-dial-unfunded"]')).not.toBeNull();
    // Track only: no value arc with a round cap that drew a dot.
    expect(personal.querySelectorAll("svg circle").length).toBe(1);
  });

  it("says a month-to-date comparison is one", () => {
    const monthlySeries = series([100, 200, 300, 400, 500, 600]);
    const { container } = renderPanel([100, 200, 300, 400, 500, 600], {
      monthDelta: { ...computeMonthDelta(monthlySeries), deltaPct: 12, toDay: 15 },
    });
    expect(container.textContent).toContain("+12\u00a0% vs May 1–15");
  });

  it("keeps a decimal for a share of the credit below 1 %", () => {
    const { container } = renderPanel([0, 0, 0, 0, 0, 555], {
      budgetMetrics: computeBudgetMetrics(150000.5, 555, 0),
    });
    expect(container.textContent).toContain("0,4\u00a0% of credit spent");
    expect((container.textContent ?? "").replace(/[  ]/g, " ")).toContain("150 000,50 €");
  });
});

describe("OverviewMoneyPanel empty month and empty base (L0-18)", () => {
  const panelText = (container: HTMLElement) => (container.textContent ?? "").replace(/[\u202f\u00a0]/g, " ");

  it.each([
    ["vi", "Chưa có khoản chi tháng 6"],
    ["en", "No expense in June yet"],
    ["fr", "Aucune dépense en juin"],
  ] as const)("says in words that the month has no spend yet, never −100 % (%s)", (locale, words) => {
    // May spent, June empty: the calculation still says −100 %.
    const monthlySeries = series([100, 200, 300, 400, 500, 0]);
    const monthDelta = { ...computeMonthDelta(monthlySeries), deltaPct: -100, toDay: 8 };
    const { container } = renderPanel([100, 200, 300, 400, 500, 0], { monthDelta }, locale);
    // The words stand alone: the zero count would only repeat them.
    expect(screen.getByTestId("overview-month-no-spend").parentElement?.textContent).toBe(words);
    expect(panelText(container)).not.toMatch(/[−-]100/);
    expect(screen.queryByTestId("overview-month-no-base")).toBeNull();
  });

  it("shows — for an empty base, heard as 'nothing to compare with'", () => {
    const { container } = renderPanel([100, 200, 300, 400, 0, 9.6], {}, "vi");
    const slot = screen.getByTestId("overview-month-no-base");
    expect(slot.querySelector('[aria-hidden="true"]')?.textContent).toBe("—");
    // The month's count still follows the dash.
    expect(slot.parentElement?.textContent).toBe("—không có số để so sánh · 1 chi phí");
    expect(slot.querySelector(".sr-only")?.textContent).toBe("không có số để so sánh");
    expect(panelText(container)).not.toMatch(/so với/);
  });

  it("uses the words, never a bare —, when the month and its base are both empty", () => {
    renderPanel([100, 200, 300, 400, 0, 0], {}, "vi");
    expect(screen.getByTestId("overview-month-no-spend")).toBeInTheDocument();
    expect(screen.queryByTestId("overview-month-no-base")).toBeNull();
  });

  it("keeps the percentage otherwise, a month a return nets to 0 included", () => {
    const monthlySeries = series([100, 200, 300, 400, 500, 0]);
    monthlySeries[5] = { key: "2026-06", total: 0, count: 1, credited: -120, creditCount: 1 };
    const { container } = renderPanel([100, 200, 300, 400, 500, 0], {
      monthlySeries,
      monthDelta: { ...computeMonthDelta(monthlySeries), deltaPct: -100, toDay: 8 },
    });
    expect(container.textContent).toContain("\u2212100\u00a0% vs May 1–8");
    expect(screen.queryByTestId("overview-month-no-spend")).toBeNull();
  });

  it("says nothing about the month while it loads", () => {
    renderPanel([100, 200, 300, 400, 500, 0], { loading: true }, "vi");
    expect(screen.queryByTestId("overview-month-no-spend")).toBeNull();
    expect(screen.queryByTestId("overview-month-no-base")).toBeNull();
  });
});
