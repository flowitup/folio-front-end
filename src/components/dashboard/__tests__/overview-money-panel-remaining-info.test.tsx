/**
 * The (i) "Số này tính thế nào: Còn lại để chi" on the site hero (S3-WEB-20,
 * po.md §17.8, D3 `con-lai-de-chi-site-1280`), placed by the dashboard page
 * through `renderRemainingInfo`. Vitry figures in Vietnamese: the result is the
 * hero's own figure string, over budget says "Vượt ngân sách" with the same
 * negative string, and no (i) without a budget, without the budget right, or
 * while loading (§17.2 rules 7 and 8).
 */
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import viMessages from "@/messages/vi.json";
import { OverviewMoneyPanel, type OverviewMoneyPanelProps } from "../overview-money-panel";
import { SiteRemainingExplainer } from "@/components/explainer/site-remaining-explainer";
import { computeBudgetMetrics, computeMonthDelta, type MonthlySpendPoint } from "@/lib/dashboard/overview-metrics";
import { pursesFromSpentByPurseAndType, type SiteRemainingInput } from "@/lib/dashboard/site-remaining-explainer";
import { formatEURExact } from "@/lib/utils/formatters";

const series: MonthlySpendPoint[] = [34973.48, 33072.68, 21862.54, 4815.6].map((total, i) => ({
  key: `2026-${String(9 + i).padStart(2, "0")}`,
  total,
  count: 1,
  credited: 0,
  creditCount: 0,
}));

const VITRY_ROWS = [
  { purse: "company", type: "labor", total: "62620.50", count: 60 },
  { purse: "company", type: "materials", total: "25058.00", count: 23 },
  { purse: "personal", type: "materials", total: "5184.60", count: 4 },
  { purse: "none", type: "materials", total: "1861.20", count: 6 },
];

function renderHero(opts: { budget?: number | null; spent?: number; released?: number; rows?: unknown; panel?: Partial<OverviewMoneyPanelProps> } = {}) {
  const spent = opts.spent ?? 94724.3;
  const budgetMetrics = computeBudgetMetrics(opts.budget === undefined ? 185000 : opts.budget, spent, opts.released ?? 94561.68);
  const input: SiteRemainingInput = {
    budget: budgetMetrics,
    purses: pursesFromSpentByPurseAndType("rows" in opts ? opts.rows : VITRY_ROWS),
    cashAdvanced: 900,
    laborUnpaid: 13750,
  };
  const props: OverviewMoneyPanelProps = {
    spentTotal: spent,
    budgetMetrics,
    monthlySeries: series,
    monthDelta: computeMonthDelta(series),
    pendingRefunds: { count: 0, total: 0 },
    purses: [],
    renderRemainingInfo: (figure) => (
      <SiteRemainingExplainer input={input} figure={figure} siteName="Nhà 5 – Vitry" expensesHref="/vi/projects/p-1/invoices" onRetry={() => {}} />
    ),
    ...opts.panel,
  };
  return render(
    <NextIntlClientProvider locale="vi" messages={viMessages}>
      <OverviewMoneyPanel {...props} />
    </NextIntlClientProvider>
  );
}

const TRIGGER = { name: "Số này tính thế nào: Còn lại để chi" };

describe("site hero: the (i) of Còn lại để chi", () => {
  it("sits beside the label and opens the calculation whose result is the hero's figure", async () => {
    renderHero();
    const figure = screen.getByTestId("overview-headline-figure").textContent;
    expect(figure).toBe(formatEURExact(90275.7));
    const info = screen.getByTestId("overview-remaining-info");
    expect(info.previousElementSibling?.textContent).toBe("Còn lại để chi");
    await userEvent.click(screen.getByRole("button", TRIGGER));
    expect(screen.getByRole("dialog", { name: /Còn lại để chi/ })).toBeTruthy();
    expect(screen.getByTestId("site-explainer-result-amount").textContent).toBe(figure);
    const purses = (screen.getByTestId("site-explainer-purses").textContent ?? "").replace(/\s+/g, " ");
    expect(purses).toContain("Quỹ công ty · 83 khoản");
    expect(purses).toContain("Không thuộc quỹ nào · 6 khoản");
  });

  it("over budget: the same negative string, named “Vượt ngân sách”", async () => {
    renderHero({ budget: 90604.3 });
    const figure = screen.getByTestId("overview-headline-figure").textContent;
    expect(figure).toBe(formatEURExact(-4120));
    await userEvent.click(screen.getByRole("button", TRIGGER));
    expect(screen.getByTestId("site-explainer-result-amount").textContent).toBe(figure);
    expect(screen.getByTestId("site-explainer-result").textContent).toContain("Vượt ngân sách");
  });

  it("no budget (measured against the money released): no (i) (rule 8)", () => {
    renderHero({ budget: null });
    expect(screen.getByText("Còn lại để chi")).toBeTruthy();
    expect(screen.queryByRole("button", TRIGGER)).toBeNull();
  });

  it("without the budget right the hero says Đã chi and has no (i) (rule 7)", () => {
    renderHero({ panel: { canViewBudget: false } });
    expect(screen.queryByText("Còn lại để chi")).toBeNull();
    expect(screen.queryByRole("button", TRIGGER)).toBeNull();
    expect(screen.queryByTestId("overview-remaining-info")).toBeNull();
  });

  it("no (i) while the figures load", () => {
    renderHero({ panel: { loading: true } });
    expect(screen.queryByRole("button", TRIGGER)).toBeNull();
  });

  it("an API without the purse split: the (i) opens “Không tải được” with “Thử lại”, never a gap", async () => {
    renderHero({ rows: undefined });
    await userEvent.click(screen.getByRole("button", TRIGGER));
    expect(screen.getByTestId("site-explainer-error").textContent).toContain("Thử lại");
    expect(screen.queryByTestId("site-explainer-equation")).toBeNull();
  });
});
