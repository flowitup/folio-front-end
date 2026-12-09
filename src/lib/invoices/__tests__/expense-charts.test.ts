/**
 * The figures of the "Biểu đồ" tab of Chi phí (S5-WEB-1): month columns,
 * the type × purse table, the top payees, the ledger counts and the shares.
 */
import { describe, it, expect } from "vitest";
import type { Invoice } from "@/types/invoice";
import type { SpentByPurse } from "@/lib/api/invoice-api";
import {
  buildExpenseMonths,
  buildTopSuppliers,
  buildTypePurseTable,
  buildTypePurseTableFromInvoices,
  expenseChartRange,
  expenseYears,
  invoicesOfPeriod,
  ledgerCounts,
  purseFilterOf,
  shareOf,
} from "../expense-charts";
import { expenseListHref, matchesExpenseFilters, readExpenseListFilters } from "../expense-filters";

let n = 0;
function inv(type: Invoice["type"], issue_date: string, total_amount: number, recipient_name = "Point P", extra: Partial<Invoice> = {}): Invoice {
  n += 1;
  return {
    id: `i${n}`,
    project_id: "p1",
    invoice_number: `INV-${n}`,
    type,
    issue_date,
    recipient_name,
    recipient_address: null,
    notes: null,
    items: [],
    total_amount,
    created_by: "u1",
    created_at: issue_date,
    updated_at: issue_date,
    payment_method_id: null,
    payment_method_label: null,
    source_billing_document_id: null,
    is_auto_generated: false,
    ...extra,
  } as Invoice;
}

describe("buildExpenseMonths", () => {
  it("gives one column per month from the first to the last expense, empty months included", () => {
    const months = buildExpenseMonths([
      inv("materials_services", "2026-09-10", 100.1),
      inv("others", "2026-09-12", 20),
      inv("materials_services", "2026-11-03", 50),
      inv("released_funds", "2026-11-04", 9000),
    ]);
    expect(months.map((m) => m.key)).toEqual(["2026-09", "2026-10", "2026-11"]);
    expect(months[0]).toMatchObject({ total: 120.1, count: 2, ledgerCount: 2 });
    expect(months[0].byType).toEqual({ labor: 0, materials_services: 100.1, others: 20 });
    expect(months[1]).toMatchObject({ total: 0, count: 0, ledgerCount: 0 });
    // The fund release is a ledger row of November, not an expense.
    expect(months[2]).toMatchObject({ total: 50, count: 1, ledgerCount: 2 });
  });

  it("nets a return in its own month without counting it as an expense", () => {
    const months = buildExpenseMonths([inv("materials_services", "2026-10-02", 300), inv("return", "2026-10-20", -94.8)]);
    expect(months).toHaveLength(1);
    expect(months[0]).toMatchObject({ total: 205.2, count: 1, ledgerCount: 2 });
  });

  it("has no column without an expense", () => {
    expect(buildExpenseMonths([inv("released_funds", "2026-10-02", 500)])).toEqual([]);
  });
});

describe("expenseChartRange", () => {
  it("names the first and the last month, one month alone, nothing without a column", () => {
    expect(expenseChartRange([{ key: "2026-09" }, { key: "2026-10" }, { key: "2026-12" }])).toBe("09/2026 → 12/2026");
    expect(expenseChartRange([{ key: "2026-12" }])).toBe("12/2026");
    expect(expenseChartRange([])).toBeNull();
  });
});

describe("buildTypePurseTable", () => {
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

  it("adds rows and columns up to the same corner (Nhà 5 – Vitry)", () => {
    const table = buildTypePurseTable({
      company: purse([62202.5, 41], [25283.4, 38], [192.6, 4]),
      personal: purse([3600, 1], [1584.6, 3], [0, 0]),
      unassigned: purse([0, 0], [1861.2, 6], [0, 0]),
    });
    expect(table).not.toBeNull();
    expect(table!.rows.map((r) => r.sum)).toEqual([
      { total: 65802.5, count: 42 },
      { total: 28729.2, count: 47 },
      { total: 192.6, count: 4 },
    ]);
    expect(table!.columns.company).toEqual({ total: 87678.5, count: 83 });
    expect(table!.columns.personal).toEqual({ total: 5184.6, count: 4 });
    expect(table!.columns.unassigned).toEqual({ total: 1861.2, count: 6 });
    expect(table!.sum).toEqual({ total: 94724.3, count: 93 });
  });

  it("gives no table on an answer without the field", () => {
    expect(buildTypePurseTable(null)).toBeNull();
    expect(buildTypePurseTable(undefined)).toBeNull();
  });

  it("opens the ledger on 'none' for the column without a purse", () => {
    expect(purseFilterOf("unassigned")).toBe("none");
    expect(purseFilterOf("company")).toBe("company");
    expect(purseFilterOf("personal")).toBe("personal");
  });
});

describe("buildTopSuppliers", () => {
  it("ranks the payees of materials & services, case and spaces ignored, returns netted", () => {
    const rows = buildTopSuppliers(
      [
        inv("materials_services", "2026-10-01", 500, "Point P"),
        inv("materials_services", "2026-10-02", 250, " point  p "),
        inv("return", "2026-10-03", -50, "Point P"),
        inv("materials_services", "2026-10-04", 900, "Gedimat"),
        inv("labor", "2026-10-05", 5000, "Lê Văn Phúc"),
        inv("materials_services", "2026-10-06", 10, ""),
      ],
      5
    );
    expect(rows).toEqual([
      { name: "Gedimat", total: 900, count: 1 },
      { name: "Point P", total: 700, count: 2 },
    ]);
  });

  it("keeps `limit` rows at most", () => {
    const many = ["A", "B", "C"].map((name, i) => inv("materials_services", "2026-10-01", 10 + i, name));
    expect(buildTopSuppliers(many, 2).map((r) => r.name)).toEqual(["C", "B"]);
  });
});

describe("ledgerCounts", () => {
  it("counts the rows of a month and, among them, the expenses", () => {
    const all = [
      inv("materials_services", "2026-11-03", 50),
      inv("others", "2026-11-05", 20),
      inv("released_funds", "2026-11-04", 9000),
      inv("return", "2026-11-20", -10),
      inv("materials_services", "2026-10-03", 70),
    ];
    expect(ledgerCounts(all, { month: "2026-11" })).toEqual({ rows: 4, expenses: 2 });
    expect(ledgerCounts(all, {})).toEqual({ rows: 5, expenses: 3 });
  });
});

describe("shareOf", () => {
  it("never shows a small part as 0 %", () => {
    expect(shareOf(192.6, 94724.3)).toEqual({ kind: "belowOne" });
    expect(shareOf(65802.5, 94724.3)).toEqual({ kind: "percent", value: 69 });
    expect(shareOf(0, 94724.3)).toEqual({ kind: "zero" });
    expect(shareOf(10, 0)).toEqual({ kind: "zero" });
  });
});

describe("the q filter of the ledger address", () => {
  it("is written trimmed and read back", () => {
    const href = expenseListHref("/vi/projects/p1/invoices", { q: "  Point P " });
    expect(href).toBe("/vi/projects/p1/invoices?q=Point+P");
    expect(readExpenseListFilters(new URLSearchParams("q=Point+P")).q).toBe("Point P");
  });

  it("ignores an empty or oversized q", () => {
    expect(expenseListHref("/x", { q: "   " })).toBe("/x");
    expect(readExpenseListFilters(new URLSearchParams("q=")).q).toBeNull();
    expect(readExpenseListFilters(new URLSearchParams(`q=${"a".repeat(121)}`)).q).toBeNull();
  });
});

describe("the period of the charts (owner 09/12: from the first entry, or one year)", () => {
  const list = () => [
    inv("materials_services", "2025-11-20", 400, "Point P"),
    inv("labor", "2025-12-05", 1000, "Bảo", { service_month: "2025-12" } as Partial<Invoice>),
    inv("materials_services", "2026-02-03", 250, "Cedeo"),
    inv("released_funds", "2026-03-01", 9000),
    inv("others", "2026-09-12", 20, "Sanef"),
  ];

  it("the whole site runs from the month of the first expense to the current month, every month", () => {
    const months = buildExpenseMonths(list(), { today: "2026-12-09" });
    expect(months[0].key).toBe("2025-11");
    expect(months[months.length - 1].key).toBe("2026-12");
    // Fourteen months: more than twelve are all there, none dropped.
    expect(months).toHaveLength(14);
    expect(months.find((m) => m.key === "2026-10")).toMatchObject({ total: 0, count: 0, ledgerCount: 0 });
    expect(expenseChartRange(months)).toBe("11/2025 → 12/2026");
  });

  it("without today it ends on the last month with an expense; a later expense month wins over today", () => {
    expect(buildExpenseMonths(list()).map((m) => m.key).pop()).toBe("2026-09");
    expect(buildExpenseMonths(list(), { today: "2026-05-01" }).map((m) => m.key).pop()).toBe("2026-09");
  });

  it("a year shows its twelve months, January to December, empty months as 0", () => {
    const months = buildExpenseMonths(list(), { period: "2026", today: "2026-12-09" });
    expect(months.map((m) => m.key)).toEqual(
      Array.from({ length: 12 }, (_, i) => `2026-${String(i + 1).padStart(2, "0")}`)
    );
    expect(months[1]).toMatchObject({ total: 250, count: 1 });
    // March holds a fund release only: a ledger row, no spend.
    expect(months[2]).toMatchObject({ total: 0, count: 0, ledgerCount: 1 });
    expect(months[8]).toMatchObject({ total: 20, count: 1 });
    expect(months.reduce((sum, m) => sum + m.total, 0)).toBe(270);
    expect(buildExpenseMonths(list(), { period: "2025" }).map((m) => m.key)).toHaveLength(12);
  });

  it("offers one year per year with an expense, newest first; a release alone opens no year", () => {
    expect(expenseYears(list())).toEqual(["2026", "2025"]);
    expect(expenseYears([inv("released_funds", "2024-03-01", 9000)])).toEqual([]);
  });

  it("keeps the rows of the year by the ledger's month (a wage by its service month)", () => {
    const wage = inv("labor", "2026-01-04", 1000, "Bảo", { service_month: "2025-12" } as Partial<Invoice>);
    expect(invoicesOfPeriod([wage], "2025")).toEqual([wage]);
    expect(invoicesOfPeriod([wage], "2026")).toEqual([]);
    expect(invoicesOfPeriod([wage], "all")).toEqual([wage]);
  });

  it("builds the year's type × purse table by the server's rule: a return nets its expense's type and is not counted", () => {
    const bought = inv("others", "2025-12-20", 300, "Sanef");
    const rows = [
      bought,
      inv("materials_services", "2026-02-03", 250, "Cedeo"),
      inv("labor", "2026-02-10", 1000, "Bảo"),
      inv("return", "2026-02-15", -50, "Sanef", { refunds_invoice_id: bought.id } as Partial<Invoice>),
      inv("released_funds", "2026-03-01", 9000),
    ];
    const table = buildTypePurseTableFromInvoices(invoicesOfPeriod(rows, "2026"), rows);
    const row = (type: string) => table.rows.find((r) => r.type === type)!;
    // No payment method on these rows: all in "Không thuộc quỹ nào".
    expect(row("materials_services").cells.unassigned).toEqual({ total: 250, count: 1 });
    expect(row("labor").cells.unassigned).toEqual({ total: 1000, count: 1 });
    // The return of 2026 refunds an "others" expense of 2025: netted there, no expense counted.
    expect(row("others").cells.unassigned).toEqual({ total: -50, count: 0 });
    expect(table.sum).toEqual({ total: 1200, count: 2 });
    expect(table.columns.company).toEqual({ total: 0, count: 0 });
  });

  it("a year is a ledger filter: written when no month says it, read back, applied by the ledger's month", () => {
    expect(expenseListHref("/x", { type: "labor", year: "2026" })).toBe("/x?type=labor&year=2026");
    expect(expenseListHref("/x", { month: "2026-11", year: "2026" })).toBe("/x?month=2026-11");
    expect(readExpenseListFilters(new URLSearchParams("year=2026")).year).toBe("2026");
    expect(readExpenseListFilters(new URLSearchParams("year=26")).year).toBeNull();
    const wage = inv("labor", "2026-01-04", 1000, "Bảo", { service_month: "2025-12" } as Partial<Invoice>);
    expect(matchesExpenseFilters(wage, { year: "2025" })).toBe(true);
    expect(matchesExpenseFilters(wage, { year: "2026" })).toBe(false);
    expect(ledgerCounts(list(), { year: "2026" })).toEqual({ rows: 3, expenses: 2 });
  });
});
