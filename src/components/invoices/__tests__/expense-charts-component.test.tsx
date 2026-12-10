/**
 * The "Biểu đồ" view of Chi phí (S5-WEB-1), the component itself: its five
 * blocks, where each mark leads, the two refund figures kept apart, the small
 * share written "< 1 %", and its loading and empty states. The sums behind it
 * are tested in lib/invoices/__tests__/expense-charts.test.ts.
 */
import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import vi_messages from "@/messages/vi.json";
import type { Invoice } from "@/types/invoice";
import type { SpentByPurse } from "@/lib/api/invoice-api";
import { ExpenseCharts, type ExpenseChartsProps } from "../expense-charts";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

/** Text with every kind of space as " " (the € format uses no-break spaces). */
const plain = (el: Element | null) => (el?.textContent ?? "").replace(/\s/g, " ");

let seq = 0;
function expense(overrides: Partial<Invoice>): Invoice {
  seq += 1;
  return {
    id: `e${seq}`,
    project_id: "p1",
    invoice_number: `VIT-2026-${String(seq).padStart(4, "0")}`,
    type: "materials_services",
    issue_date: "2026-11-10",
    recipient_name: "Point P",
    recipient_address: null,
    notes: null,
    items: [],
    total_amount: 100,
    created_by: "u1",
    created_at: "2026-11-10T00:00:00Z",
    updated_at: "2026-11-10T00:00:00Z",
    payment_method_id: null,
    payment_method_label: null,
    source_billing_document_id: null,
    is_auto_generated: false,
    service_month: null,
    ...overrides,
  };
}

// Two months; "Khác" is 5,00 € of 10 505,00 €: under one percent, not nothing.
const INVOICES: Invoice[] = [
  expense({ type: "labor", issue_date: "2026-11-05", recipient_name: "Trần Quốc Bảo", total_amount: 6000 }),
  expense({ type: "materials_services", issue_date: "2026-11-12", recipient_name: "Point P", total_amount: 3000 }),
  expense({ type: "materials_services", issue_date: "2026-12-02", recipient_name: "Cedeo", total_amount: 1000 }),
  expense({ type: "materials_services", issue_date: "2026-12-03", recipient_name: "Point P", total_amount: 500 }),
  expense({ type: "others", issue_date: "2026-12-04", recipient_name: "Sanef", total_amount: 5 }),
];

/** The server's type × purse table for the same five expenses. */
const purse = (labor: [number, number], mat: [number, number], others: [number, number]) =>
  ({
    total: 0,
    count: 0,
    by_type: {
      labor: { total: labor[0], count: labor[1] },
      materials_services: { total: mat[0], count: mat[1] },
      others: { total: others[0], count: others[1] },
    },
  }) as unknown as SpentByPurse;
const SPENT_BY_PURSE = {
  company: purse([6000, 1], [3500, 2], [5, 1]),
  personal: purse([0, 0], [1000, 1], [0, 0]),
  unassigned: purse([0, 0], [0, 0], [0, 0]),
};

function show(props: Partial<ExpenseChartsProps> = {}) {
  return render(
    <NextIntlClientProvider locale="vi" messages={vi_messages as unknown as Record<string, unknown>}>
      <ExpenseCharts
        invoices={INVOICES}
        spentByPurse={SPENT_BY_PURSE}
        listHref="/vi/projects/p1/invoices"
        refundableHref="/vi/billing/refundable-invoices?project=p1"
        today="2026-12-09"
        {...props}
      />
    </NextIntlClientProvider>
  );
}

describe("ExpenseCharts", () => {
  it("draws its five blocks", () => {
    show();
    const charts = screen.getByTestId("expense-charts");
    for (const id of ["expense-chart-months", "expense-chart-types", "expense-chart-refunds"]) {
      expect(within(charts).getByTestId(id)).toBeInTheDocument();
    }
    expect(within(charts).getByRole("heading", { name: "Chi theo tháng" })).toBeInTheDocument();
    expect(within(charts).getByRole("heading", { name: "Chi theo loại" })).toBeInTheDocument();
    expect(within(charts).getByRole("heading", { name: "Đang chờ hoàn" })).toBeInTheDocument();
    expect(within(charts).getByRole("heading", { name: "Loại chi × quỹ trả" })).toBeInTheDocument();
    expect(within(charts).getByRole("heading", { name: "Chi nhiều nhất cho ai" })).toBeInTheDocument();
  });

  it("gives each month a column with its total, in the French money format with cents", () => {
    show();
    const nov = screen.getByTestId("expense-chart-month-2026-11");
    const dec = screen.getByTestId("expense-chart-month-2026-12");
    expect(plain(nov)).toContain("9 000,00 €");
    expect(plain(dec)).toContain("1 505,00 €");
    expect(plain(nov)).toContain("2 khoản chi");
    expect(plain(dec)).toContain("3 khoản chi");
  });

  it("opens Sổ chi on the month, the type or the payee a mark stands for", () => {
    show();
    const type = screen.getByTestId("expense-chart-type-labor");
    expect(type).toHaveAttribute("data-href", "/vi/projects/p1/invoices?type=labor");
    fireEvent.click(type);
    expect(push).toHaveBeenLastCalledWith("/vi/projects/p1/invoices?type=labor", expect.anything());

    const month = screen.getByTestId("expense-chart-month-2026-11");
    const monthHref = (month.closest("[data-href]") ?? month.querySelector("[data-href]"))?.getAttribute("data-href");
    expect(monthHref).toBe("/vi/projects/p1/invoices?month=2026-11");

    // Never a link to the charts themselves: every mark lands in the ledger.
    for (const el of document.querySelectorAll("[data-href], a[href]")) {
      expect(el.getAttribute("data-href") ?? el.getAttribute("href")).not.toContain("view=charts");
    }

    const suppliers = screen.getAllByTestId("expense-chart-supplier");
    // Point P first: 3 000,00 + 500,00, two expenses under one name.
    expect(plain(suppliers[0])).toContain("Point P");
    expect(plain(suppliers[0])).toContain("3 500,00 €");
    expect(suppliers[0]).toHaveAttribute("data-href", "/vi/projects/p1/invoices?q=Point+P");
  });

  it("writes a share under one percent as \"< 1 %\", never \"0 %\"", () => {
    show();
    const others = screen.getByTestId("expense-chart-type-others");
    expect(plain(others)).toContain("5,00 €");
    expect(plain(others)).toContain("< 1 %");
    expect(plain(others)).not.toMatch(/(^|[^\d,])0 %/);
  });

  it("keeps \"Chờ công ty hoàn\" and \"Chờ ngân hàng hoàn\" as two figures, each with its own link", () => {
    show();
    const refunds = screen.getByTestId("expense-chart-refunds");
    const company = within(refunds).getByTestId("expense-chart-refund-company");
    const bank = within(refunds).getByTestId("expense-chart-refund-bank");
    expect(plain(company)).toContain("Chờ công ty hoàn");
    expect(plain(bank)).toContain("Chờ ngân hàng hoàn");
    expect(company).toHaveAttribute("href", "/vi/billing/refundable-invoices?project=p1&channel=company");
    expect(bank).toHaveAttribute("href", "/vi/billing/refundable-invoices?project=p1&channel=bank");
    // Two tiles and no third figure that adds them up.
    expect(within(refunds).getAllByRole("link")).toHaveLength(2);
    // No "không cộng" line under the two tiles (owner, Part C row 5).
    expect(plain(refunds)).not.toMatch(/không cộng/i);
  });

  it("opens Sổ chi on type and purse from a cell of the table, and leaves the table out on an older API", () => {
    const withTable = show();
    const cell = screen.getByTestId("expense-chart-cell-materials_services-personal");
    expect(plain(cell)).toContain("1 000,00 €");
    expect(cell).toHaveAttribute("href", "/vi/projects/p1/invoices?type=materials_services&purse=personal");
    expect(plain(screen.getByTestId("expense-chart-cell-sum-sum"))).toContain("10 505,00 €");
    withTable.unmount();

    show({ spentByPurse: null });
    expect(screen.queryByTestId("expense-chart-table")).toBeNull();
    // The other blocks still stand.
    expect(screen.getByTestId("expense-chart-months")).toBeInTheDocument();
    expect(screen.getByTestId("expense-chart-types")).toBeInTheDocument();
  });

  it("shows placeholders while the list loads", () => {
    show({ invoices: null });
    expect(screen.getByTestId("expense-charts-loading")).toHaveAttribute("aria-busy", "true");
    expect(screen.queryByTestId("expense-charts")).toBeNull();
  });

  it("says so when the site has no expense, with \"Chi phí mới\" only for who may add one", () => {
    const withLink = show({ invoices: [], newExpenseHref: "/vi/projects/p1/invoices/new" });
    const empty = screen.getByTestId("expense-charts-empty");
    expect(within(empty).getByRole("link")).toHaveAttribute("href", "/vi/projects/p1/invoices/new");
    withLink.unmount();

    show({ invoices: [], newExpenseHref: null });
    expect(within(screen.getByTestId("expense-charts-empty")).queryByRole("link")).toBeNull();
  });

  // Owner 09/12: "Chi theo tháng" by year, twelve months; the other blocks follow.
  describe("on one year", () => {
    const WITH_2025: Invoice[] = [
      ...INVOICES,
      expense({ type: "materials_services", issue_date: "2025-12-15", recipient_name: "Gedimat", total_amount: 9000 }),
    ];

    it("draws twelve columns, January to December, an empty month with no amount and no count line", () => {
      show({ invoices: WITH_2025, period: "2026" });
      const months = screen.getByTestId("expense-chart-months");
      for (let m = 1; m <= 12; m++) {
        expect(within(months).getByTestId(`expense-chart-month-2026-${String(m).padStart(2, "0")}`)).toBeInTheDocument();
      }
      expect(within(months).queryByTestId("expense-chart-month-2025-12")).toBeNull();
      expect(plain(within(months).getByTestId("expense-chart-month-2026-03-amount"))).toBe("");
      expect(within(months).queryByTestId("expense-chart-month-2026-03-ledger")).toBeNull();
      expect(plain(within(months).getByTestId("expense-chart-month-2026-11-amount"))).toBe("9 000,00 €");
      expect(within(months).getByTestId("expense-chart-month-2026-11-ledger")).toBeInTheDocument();
    });

    it("a column still opens Sổ chi on its month; a type, a cell and a payee open it on the year", () => {
      show({ invoices: WITH_2025, period: "2026" });
      fireEvent.click(screen.getByTestId("expense-chart-month-2026-11"));
      expect(push).toHaveBeenLastCalledWith("/vi/projects/p1/invoices?month=2026-11", expect.anything());
      fireEvent.click(screen.getByTestId("expense-chart-type-labor"));
      expect(push).toHaveBeenLastCalledWith("/vi/projects/p1/invoices?type=labor&year=2026", expect.anything());
      expect(screen.getByTestId("expense-chart-cell-materials_services-unassigned")).toHaveAttribute(
        "href",
        "/vi/projects/p1/invoices?type=materials_services&year=2026&purse=none"
      );
      fireEvent.click(screen.getAllByTestId("expense-chart-supplier")[0]);
      expect(push).toHaveBeenLastCalledWith("/vi/projects/p1/invoices?year=2026&q=Point+P", expect.anything());
    });

    it("types, table and payees count the year only; the two refund figures say they stay whole-site", () => {
      show({ invoices: WITH_2025, period: "2026" });
      // Gedimat's 9 000,00 € is of 2025: not in the year's blocks.
      expect(plain(screen.getByTestId("expense-chart-type-materials_services"))).toContain("4 500,00 €");
      expect(plain(screen.getByTestId("expense-chart-cell-sum-sum"))).toContain("10 505,00 €");
      expect(plain(screen.getByTestId("expense-chart-suppliers"))).not.toContain("Gedimat");
      expect(plain(screen.getByTestId("expense-chart-refunds-scope"))).toContain("cả công trình");
    });

    it("the whole site keeps the server's table, every month to today and no whole-site note", () => {
      show({ invoices: WITH_2025 });
      const months = screen.getByTestId("expense-chart-months");
      // 12/2025 → 12/2026: thirteen columns, the empty ones included.
      expect(within(months).getByTestId("expense-chart-month-2025-12")).toBeInTheDocument();
      expect(within(months).getByTestId("expense-chart-month-2026-06")).toBeInTheDocument();
      expect(plain(screen.getByTestId("expense-chart-cell-sum-sum"))).toContain("10 505,00 €");
      expect(screen.queryByTestId("expense-chart-refunds-scope")).toBeNull();
      expect(screen.getByTestId("expense-chart-type-labor")).toBeInTheDocument();
    });
  });
});
