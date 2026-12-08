import { describe, it, expect } from "vitest";
import type { Invoice } from "@/types/invoice";
import {
  isCompanyPaidExpense,
  isPersonalExpense,
  computeSpentTotal,
  buildMonthlySpendSeries,
  computeMonthDelta,
  computeBudgetMetrics,
  computePendingRefunds,
  computeBankOutstanding,
  buildPurseViews,
  computeUnassignedSpend,
  buildTypeMonthlyBuckets,
  sharedMonthlyMax,
  buildReturnCredits,
  roundPartsToTotal,
  computeMonthToDateDelta,
  monthComparison,
} from "@/lib/dashboard/overview-metrics";

let seq = 0;
function mkInvoice(partial: Partial<Invoice> & Pick<Invoice, "type" | "issue_date" | "total_amount">): Invoice {
  seq += 1;
  return {
    id: `inv-${seq}`,
    project_id: "p-1",
    invoice_number: `INV-${seq}`,
    recipient_name: "Vendor",
    recipient_address: null,
    notes: null,
    items: [],
    created_by: "u-1",
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    payment_method_id: null,
    payment_method_label: null,
    source_billing_document_id: null,
    is_auto_generated: false,
    service_month: null,
    ...partial,
  };
}

describe("isPersonalExpense", () => {
  it("true for a personally-paid, not-yet-refunded expense", () => {
    expect(
      isPersonalExpense(mkInvoice({ type: "materials_services", issue_date: "2026-06-01", total_amount: 10, paid_by_personal: true }))
    ).toBe(true);
  });

  it("false for company-paid expenses", () => {
    expect(
      isPersonalExpense(mkInvoice({ type: "materials_services", issue_date: "2026-06-01", total_amount: 10, paid_by_personal: false }))
    ).toBe(false);
  });

  it("false once refunded by the company (money already returned)", () => {
    expect(
      isPersonalExpense(
        mkInvoice({
          type: "materials_services",
          issue_date: "2026-06-01",
          total_amount: 10,
          paid_by_personal: true,
          refundable_status: "refunded",
          refunded_by: "company",
        })
      )
    ).toBe(false);
  });

  it("stays personal when refunded by bank (a linked return invoice, not company cash)", () => {
    expect(
      isPersonalExpense(
        mkInvoice({
          type: "materials_services",
          issue_date: "2026-06-01",
          total_amount: 10,
          paid_by_personal: true,
          refundable_status: "refunded",
          refunded_by: "bank",
        })
      )
    ).toBe(true);
  });

  it("moves to the company when refunded by company and bank (the company reimbursed it)", () => {
    const inv = mkInvoice({
      type: "materials_services",
      issue_date: "2026-06-01",
      total_amount: 10,
      paid_by_personal: true,
      refundable_status: "refunded",
      refunded_by: "both",
    });
    expect(isPersonalExpense(inv)).toBe(false);
    expect(isCompanyPaidExpense(inv)).toBe(true);
  });
});

describe("computeSpentTotal", () => {
  it("sums spend types, excludes released_funds, and nets returns", () => {
    const invoices = [
      mkInvoice({ type: "labor", issue_date: "2026-06-01", total_amount: 100 }),
      mkInvoice({ type: "materials_services", issue_date: "2026-06-01", total_amount: 50 }),
      mkInvoice({ type: "released_funds", issue_date: "2026-06-01", total_amount: 500 }),
      mkInvoice({ type: "return", issue_date: "2026-06-01", total_amount: -20 }),
    ];
    expect(computeSpentTotal(invoices)).toBe(130);
  });
});

describe("buildMonthlySpendSeries", () => {
  it("gap-fills months with no spend and keeps the requested length", () => {
    const invoices = [
      mkInvoice({ type: "labor", issue_date: "2026-04-15", total_amount: 100 }),
      mkInvoice({ type: "materials_services", issue_date: "2026-06-02", total_amount: 40 }),
    ];
    const series = buildMonthlySpendSeries(invoices, 3, new Date(2026, 5, 20)); // Apr, May, Jun
    expect(series.map((p) => p.key)).toEqual(["2026-04", "2026-05", "2026-06"]);
    expect(series[0]).toMatchObject({ total: 100, count: 1 });
    expect(series[1]).toMatchObject({ total: 0, count: 0 });
    expect(series[2]).toMatchObject({ total: 40, count: 1 });
  });

  it("attributes labor to service_month, others to issue_date", () => {
    const invoices = [
      mkInvoice({ type: "labor", issue_date: "2026-06-05", service_month: "2026-05-01", total_amount: 300 }),
    ];
    const series = buildMonthlySpendSeries(invoices, 2, new Date(2026, 5, 1)); // May, Jun
    expect(series[0]).toMatchObject({ key: "2026-05", total: 300 });
    expect(series[1]).toMatchObject({ key: "2026-06", total: 0 });
  });

  it("excludes released_funds but nets return rows into the month they landed", () => {
    const invoices = [
      mkInvoice({ type: "released_funds", issue_date: "2026-06-01", total_amount: 1000 }),
      mkInvoice({ type: "return", issue_date: "2026-06-01", total_amount: -30 }),
    ];
    const series = buildMonthlySpendSeries(invoices, 1, new Date(2026, 5, 1));
    // released_funds contributes nothing; the return pulls the month negative.
    expect(series[0]).toMatchObject({ total: -30, credited: -30, creditCount: 1 });
    // A credit is not an expense — it must not inflate the count.
    expect(series[0].count).toBe(0);
  });

  it("credits a return to its OWN month, not the refunded invoice's", () => {
    const source = mkInvoice({
      type: "materials_services",
      issue_date: "2026-04-10",
      total_amount: 500,
    });
    const invoices = [
      source,
      mkInvoice({
        type: "return",
        issue_date: "2026-06-20",
        total_amount: -200,
        refunds_invoice_id: source.id,
      }),
    ];
    const series = buildMonthlySpendSeries(invoices, 3, new Date(2026, 5, 1)); // Apr, May, Jun
    // April keeps the full purchase — already-reported months are never rewritten.
    expect(series[0]).toMatchObject({ key: "2026-04", total: 500, credited: 0 });
    expect(series[2]).toMatchObject({ key: "2026-06", total: -200, credited: -200, creditCount: 1 });
  });
});

describe("computeMonthDelta", () => {
  it("computes a rounded percent change vs the previous point", () => {
    const series = [
      { key: "2026-05", total: 100, count: 1, credited: 0, creditCount: 0 },
      { key: "2026-06", total: 92, count: 1, credited: 0, creditCount: 0 },
    ];
    expect(computeMonthDelta(series).deltaPct).toBe(-8);
  });

  it("is null when the previous month had zero spend (avoids ÷0)", () => {
    const series = [
      { key: "2026-05", total: 0, count: 0, credited: 0, creditCount: 0 },
      { key: "2026-06", total: 92, count: 1, credited: 0, creditCount: 0 },
    ];
    expect(computeMonthDelta(series).deltaPct).toBeNull();
  });

  it("is null with a single point (no previous month)", () => {
    const series = [{ key: "2026-06", total: 92, count: 1, credited: 0, creditCount: 0 }];
    const delta = computeMonthDelta(series);
    expect(delta.deltaPct).toBeNull();
    expect(delta.previous).toBeNull();
  });
});

describe("computeBudgetMetrics", () => {
  it("uses the project credit total as denominator when set", () => {
    const m = computeBudgetMetrics(1000, 400, 900);
    expect(m).toMatchObject({ denominator: 1000, usesBudget: true, left: 600, pct: 40, pctClamped: 40 });
  });

  it("falls back to funds released when no credit total is set", () => {
    const m = computeBudgetMetrics(null, 400, 900);
    expect(m).toMatchObject({ denominator: 900, usesBudget: false });
  });

  it("falls back to funds released when the credit total is 0", () => {
    const m = computeBudgetMetrics(0, 400, 900);
    expect(m.usesBudget).toBe(false);
    expect(m.denominator).toBe(900);
  });

  it("measures a set credit against every expense, not only the spend drawn on it", () => {
    // 10 000 credit; 3 500 spent in all.
    const m = computeBudgetMetrics(10000, 3500, 4000);
    expect(m).toMatchObject({ spent: 3500, left: 6500, pct: 35 });
  });

  it("measures released funds against every expense when no credit is set", () => {
    const m = computeBudgetMetrics(null, 3500, 4000);
    expect(m).toMatchObject({ spent: 3500, left: 500 });
  });

  it("has no baseline when there is neither a credit nor released funds", () => {
    expect(computeBudgetMetrics(null, 750, 0).hasBaseline).toBe(false);
    expect(computeBudgetMetrics(null, 750, 900).hasBaseline).toBe(true);
    expect(computeBudgetMetrics(1000, 750, 0).hasBaseline).toBe(true);
  });

  it("goes negative and clamps the bar width when over budget", () => {
    const m = computeBudgetMetrics(1000, 1250, 900);
    expect(m.left).toBe(-250);
    expect(m.pct).toBe(125);
    expect(m.pctClamped).toBe(100);
  });

  it("denominator 0 yields pct 0 (no NaN)", () => {
    const m = computeBudgetMetrics(null, 0, 0);
    expect(m.pct).toBe(0);
    expect(m.pctClamped).toBe(0);
  });
});

describe("computePendingRefunds", () => {
  it("sums only personal expenses awaiting reimbursement", () => {
    const invoices = [
      mkInvoice({ type: "materials_services", issue_date: "2026-06-01", total_amount: 100, paid_by_personal: true, refundable_status: "refundable" }),
      mkInvoice({ type: "materials_services", issue_date: "2026-06-01", total_amount: 50, paid_by_personal: true, refundable_status: "refund_pending" }),
      mkInvoice({ type: "materials_services", issue_date: "2026-06-01", total_amount: 40, paid_by_personal: true, refundable_status: "refunded", refunded_by: "company" }),
      mkInvoice({ type: "materials_services", issue_date: "2026-06-01", total_amount: 30, paid_by_personal: false, refundable_status: "refundable" }),
      // Refunded by the bank alone — the company still owes it.
      mkInvoice({ type: "materials_services", issue_date: "2026-06-01", total_amount: 20, paid_by_personal: true, refundable_status: "refunded", refunded_by: "bank" }),
      // Refunded by company and bank — nothing left for the company to pay.
      mkInvoice({ type: "materials_services", issue_date: "2026-06-01", total_amount: 10, paid_by_personal: true, refundable_status: "refunded", refunded_by: "both" }),
    ];
    expect(computePendingRefunds(invoices)).toEqual({ count: 3, total: 170 });
  });

  it("excludes released_funds/return rows even if flagged personal+refundable (BE-unreachable edge, FE shouldn't rely on the guard)", () => {
    const invoices = [
      mkInvoice({ type: "released_funds", issue_date: "2026-06-01", total_amount: 900, paid_by_personal: true, refundable_status: "refundable" }),
      mkInvoice({ type: "return", issue_date: "2026-06-01", total_amount: 60, paid_by_personal: true, refundable_status: "refund_pending" }),
      mkInvoice({ type: "materials_services", issue_date: "2026-06-01", total_amount: 100, paid_by_personal: true, refundable_status: "refundable" }),
    ];
    expect(computePendingRefunds(invoices)).toEqual({ count: 1, total: 100 });
  });
});

describe("computeBankOutstanding", () => {
  it("tracks the bank channel independently of refundable_status", () => {
    const invoices = [
      // Neither side settled — counts in BOTH balances.
      mkInvoice({ type: "materials_services", issue_date: "2026-06-01", total_amount: 100, paid_by_personal: true, refundable_status: "refundable" }),
      // Company reimbursed, bank has not — bank still owes it. This is the row
      // computePendingRefunds drops and the old single figure lost entirely.
      mkInvoice({ type: "materials_services", issue_date: "2026-06-01", total_amount: 40, paid_by_personal: true, refundable_status: "refunded", refunded_by: "company" }),
      // Both settled — in neither balance.
      mkInvoice({ type: "materials_services", issue_date: "2026-06-01", total_amount: 25, paid_by_personal: true, refundable_status: "refunded", refunded_by: "both" }),
      // Bank settled only — out of the bank balance.
      mkInvoice({ type: "materials_services", issue_date: "2026-06-01", total_amount: 70, paid_by_personal: true, refundable_status: "refunded", refunded_by: "bank" }),
      // Not refund-tracked at all.
      mkInvoice({ type: "materials_services", issue_date: "2026-06-01", total_amount: 30, paid_by_personal: false }),
    ];
    // 100 + 40 — deliberately overlapping computePendingRefunds (100 + the
    // bank-only 70), so the two must never be summed.
    expect(computeBankOutstanding(invoices)).toEqual({ count: 2, total: 140 });
    expect(computePendingRefunds(invoices)).toEqual({ count: 2, total: 170 });
  });

  it("counts a company-reimbursed expense even though it left the personal purse", () => {
    const invoices = [
      mkInvoice({ type: "materials_services", issue_date: "2026-06-01", total_amount: 640, paid_by_personal: true, refundable_status: "refunded", refunded_by: "company" }),
    ];
    expect(computeBankOutstanding(invoices)).toEqual({ count: 1, total: 640 });
  });

  it("excludes released_funds/return rows", () => {
    const invoices = [
      mkInvoice({ type: "released_funds", issue_date: "2026-06-01", total_amount: 900, refundable_status: "refundable" }),
      mkInvoice({ type: "return", issue_date: "2026-06-01", total_amount: -60, refundable_status: "refundable" }),
      mkInvoice({ type: "materials_services", issue_date: "2026-06-01", total_amount: 100, paid_by_personal: true, refundable_status: "refundable" }),
    ];
    expect(computeBankOutstanding(invoices)).toEqual({ count: 1, total: 100 });
  });
});

describe("buildPurseViews", () => {
  it("splits counts client-side and falls back the company release when unset", () => {
    const invoices = [
      mkInvoice({ type: "labor", issue_date: "2026-06-01", total_amount: 10, paid_by_company: true }),
      mkInvoice({ type: "materials_services", issue_date: "2026-06-01", total_amount: 20, paid_by_personal: true }),
      mkInvoice({ type: "released_funds", issue_date: "2026-06-01", total_amount: 1000 }),
    ];
    const purses = buildPurseViews(invoices, {
      fundsReleasedTotal: 1000,
      fundsReleasedPersonalTotal: 300,
      companySpentTotal: 10,
      personalSpentTotal: 20,
    });
    expect(purses).toEqual([
      { key: "company", released: 700, spent: 10, count: 1, cashAdvanced: 0 },
      { key: "personal", released: 300, spent: 20, count: 1, cashAdvanced: 0 },
    ]);
  });

  it("uses the explicit company release split when the backend provides it", () => {
    const purses = buildPurseViews([], {
      fundsReleasedTotal: 1000,
      fundsReleasedCompanyTotal: 750,
      fundsReleasedPersonalTotal: 250,
      companySpentTotal: 0,
      personalSpentTotal: 0,
    });
    expect(purses[0].released).toBe(750);
    expect(purses[1].released).toBe(250);
  });

  it("adds the company cash advance to the company purse spent only", () => {
    const purses = buildPurseViews([], {
      fundsReleasedTotal: 1000,
      fundsReleasedCompanyTotal: 750,
      fundsReleasedPersonalTotal: 250,
      companySpentTotal: 100,
      personalSpentTotal: 40,
      companyCashAdvancedTotal: 3000,
    });
    expect(purses[0].spent).toBe(3100);
    expect(purses[0].cashAdvanced).toBe(3000);
    expect(purses[1]).toEqual({
      key: "personal",
      released: 250,
      spent: 40,
      count: 0,
      cashAdvanced: 0,
    });
  });
});

describe("company purse count vs unassigned expenses", () => {
  const invoices = [
    mkInvoice({ type: "materials_services", issue_date: "2026-06-01", total_amount: 1000 }),
    mkInvoice({ type: "materials_services", issue_date: "2026-06-01", total_amount: 2000 }),
    mkInvoice({ type: "others", issue_date: "2026-06-01", total_amount: 500, paid_by_company: true }),
    mkInvoice({ type: "materials_services", issue_date: "2026-06-01", total_amount: 300, paid_by_personal: true }),
    mkInvoice({
      type: "materials_services",
      issue_date: "2026-06-01",
      total_amount: 70,
      paid_by_personal: true,
      refundable_status: "refunded",
      refunded_by: "company",
    }),
  ];

  it("counts in the company purse only what its Spent counts", () => {
    const [company, personal] = buildPurseViews(invoices, {
      fundsReleasedTotal: 10000,
      companySpentTotal: 570,
      personalSpentTotal: 300,
    });
    expect(company.count).toBe(2); // the company-method one and the company-reimbursed one
    expect(personal.count).toBe(1);
  });

  it("reports the expenses in neither purse", () => {
    expect(computeUnassignedSpend(invoices)).toEqual({ count: 2, total: 3000 });
  });

  it("nets the returns received in neither purse, like the Expense page", () => {
    const withReturns = [
      ...invoices,
      { ...invoices[0], id: "ret-none", type: "return" as const, total_amount: -128, paid_by_company: false, paid_by_personal: false },
      { ...invoices[0], id: "ret-co", type: "return" as const, total_amount: -50, paid_by_company: true, paid_by_personal: false },
    ];
    expect(computeUnassignedSpend(withReturns)).toEqual({ count: 2, total: 2872 });
  });
});

describe("buildTypeMonthlyBuckets / sharedMonthlyMax", () => {
  it("buckets per type over the window and computes a shared max across all types", () => {
    const invoices = [
      mkInvoice({ type: "labor", issue_date: "2026-06-01", total_amount: 500 }),
      mkInvoice({ type: "materials_services", issue_date: "2026-06-01", total_amount: 120 }),
      mkInvoice({ type: "others", issue_date: "2026-05-01", total_amount: 40 }),
    ];
    const buckets = buildTypeMonthlyBuckets(invoices, 2, new Date(2026, 5, 15)); // May, Jun
    const labor = buckets.find((b) => b.type === "labor")!;
    const materials = buckets.find((b) => b.type === "materials_services")!;
    const others = buckets.find((b) => b.type === "others")!;

    expect(labor.total).toBe(500);
    expect(labor.count).toBe(1);
    expect(materials.total).toBe(120);
    expect(others.monthly.map((p) => p.total)).toEqual([40, 0]);

    // Shared max is the single largest month across ALL types (labor's 500).
    expect(sharedMonthlyMax(buckets)).toBe(500);
  });

  it("sharedMonthlyMax floors at 1 with no spend anywhere (avoids ÷0 bar heights)", () => {
    const buckets = buildTypeMonthlyBuckets([], 3, new Date(2026, 5, 1));
    expect(sharedMonthlyMax(buckets)).toBe(1);
  });
});

describe("buildReturnCredits", () => {
  it("attributes a linked return to the type of the invoice it refunds", () => {
    const labor = mkInvoice({ type: "labor", issue_date: "2026-05-02", total_amount: 900 });
    const credits = buildReturnCredits([
      labor,
      mkInvoice({
        type: "return",
        issue_date: "2026-06-11",
        total_amount: -100,
        refunds_invoice_id: labor.id,
      }),
    ]);
    expect(credits).toEqual([{ type: "labor", monthKey: "2026-06", day: 11, amount: -100 }]);
  });

  it("falls back to materials_services for an unlinked return", () => {
    const credits = buildReturnCredits([
      mkInvoice({ type: "return", issue_date: "2026-06-11", total_amount: -75 }),
    ]);
    expect(credits[0].type).toBe("materials_services");
  });

  it("falls back when the refunded invoice is not in the list", () => {
    const credits = buildReturnCredits([
      mkInvoice({
        type: "return",
        issue_date: "2026-06-11",
        total_amount: -75,
        refunds_invoice_id: "missing-id",
      }),
    ]);
    expect(credits[0].type).toBe("materials_services");
  });

  it("ignores non-return rows", () => {
    expect(
      buildReturnCredits([
        mkInvoice({ type: "labor", issue_date: "2026-06-01", total_amount: 10 }),
        mkInvoice({ type: "released_funds", issue_date: "2026-06-01", total_amount: 10 }),
      ])
    ).toEqual([]);
  });
});

describe("buildTypeMonthlyBuckets — netting", () => {
  const source = mkInvoice({
    type: "materials_services",
    issue_date: "2026-06-01",
    total_amount: 1000,
  });
  const invoices = [
    source,
    mkInvoice({ type: "labor", issue_date: "2026-06-01", total_amount: 400 }),
    mkInvoice({
      type: "return",
      issue_date: "2026-06-01",
      total_amount: -250,
      refunds_invoice_id: source.id,
    }),
  ];

  it("deducts a return from its own type only", () => {
    const buckets = buildTypeMonthlyBuckets(invoices, 1, new Date(2026, 5, 15));
    const byType = Object.fromEntries(buckets.map((b) => [b.type, b]));
    expect(byType.materials_services.total).toBe(750);
    expect(byType.labor.total).toBe(400);
    expect(byType.others.total).toBe(0);
  });

  it("marks the month the credit landed in, on that type only", () => {
    const buckets = buildTypeMonthlyBuckets(invoices, 1, new Date(2026, 5, 15));
    const byType = Object.fromEntries(buckets.map((b) => [b.type, b]));
    expect(byType.materials_services.monthly[0]).toMatchObject({ credited: -250, creditCount: 1 });
    expect(byType.labor.monthly[0]).toMatchObject({ credited: 0, creditCount: 0 });
  });

  it("keeps counts expense-only so 'N expenses' stays truthful", () => {
    const buckets = buildTypeMonthlyBuckets(invoices, 1, new Date(2026, 5, 15));
    const ms = buckets.find((b) => b.type === "materials_services")!;
    expect(ms.count).toBe(1);
  });

  it("reconciles with computeSpentTotal when every row is inside the window", () => {
    const buckets = buildTypeMonthlyBuckets(invoices, 1, new Date(2026, 5, 15));
    const summed = buckets.reduce((s, b) => s + b.total, 0);
    expect(summed).toBe(computeSpentTotal(invoices));
    expect(summed).toBe(1150);
  });
});

describe("money sums snap to cents", () => {
  // Summed as floats these five amounts give 3368.4999999999995, which the
  // whole-euro display then shows as 3 368 € instead of 3 369 €.
  const amounts = [1679.56, 490.96, 178.85, 310.03, 709.1];
  const invoices = amounts.map((total_amount) =>
    mkInvoice({ type: "others", issue_date: "2026-06-10", total_amount, paid_by_personal: true, refundable_status: "refundable" })
  );

  it("computeSpentTotal returns the exact cent total", () => {
    expect(computeSpentTotal(invoices)).toBe(3368.5);
  });

  it("monthly, per-type and refund totals return the exact cent total", () => {
    const ref = new Date(2026, 5, 15);
    expect(buildMonthlySpendSeries(invoices, 6, ref).at(-1)!.total).toBe(3368.5);
    expect(buildTypeMonthlyBuckets(invoices, 6, ref).find((b) => b.type === "others")!.total).toBe(3368.5);
    expect(computePendingRefunds(invoices).total).toBe(3368.5);
    expect(computeBankOutstanding(invoices).total).toBe(3368.5);
  });
});

describe("roundPartsToTotal", () => {
  it("rounds parts so they add up to the rounded total", () => {
    // Rounded separately: 1 501 + 450 + 100 = 2 051, but the total is 2 050.
    const parts = roundPartsToTotal([1500.5, 449.6, 99.9]);
    expect(parts.reduce((s, v) => s + v, 0)).toBe(2050);
    expect(parts).toEqual([1500, 450, 100]);
  });

  it("keeps exact whole parts untouched and handles negatives", () => {
    expect(roundPartsToTotal([100, 200])).toEqual([100, 200]);
    const parts = roundPartsToTotal([-1000, 300.4, 50.7]);
    expect(parts.reduce((s, v) => s + v, 0)).toBe(Math.round(-1000 + 300.4 + 50.7));
  });
});

describe("computeMonthToDateDelta", () => {
  it("compares the same days of both months while the current one runs", () => {
    const invoices = [
      mkInvoice({ type: "others", issue_date: "2026-09-05", total_amount: 100 }),
      mkInvoice({ type: "others", issue_date: "2026-09-25", total_amount: 900 }),
      mkInvoice({ type: "others", issue_date: "2026-10-10", total_amount: 150 }),
    ];
    // On 15 Oct: 1–15 Oct (150) vs 1–15 Sept (100), not vs the whole of Sept (1 000).
    expect(computeMonthToDateDelta(invoices, new Date(2026, 9, 15))).toEqual({ deltaPct: 50, toDay: 15 });
  });

  it("compares whole months on the last day", () => {
    const invoices = [
      mkInvoice({ type: "others", issue_date: "2026-09-25", total_amount: 100 }),
      mkInvoice({ type: "others", issue_date: "2026-10-30", total_amount: 50 }),
    ];
    expect(computeMonthToDateDelta(invoices, new Date(2026, 9, 31))).toEqual({ deltaPct: -50, toDay: null });
  });
});

describe("buildReturnCredits — applied avoirs", () => {
  it("files an avoir applied to an expense under that expense's type", () => {
    const labor = mkInvoice({ type: "labor", issue_date: "2026-05-02", total_amount: 900 });
    const credits = buildReturnCredits([
      labor,
      mkInvoice({ type: "return", issue_date: "2026-06-03", total_amount: -40, applied_to_invoice_id: labor.id }),
    ]);
    expect(credits[0].type).toBe("labor");
  });
});

describe("monthComparison (L0-18)", () => {
  const empty = { total: 0, count: 0, credited: 0, creditCount: 0 };

  it("words an empty month, whatever the calculation says", () => {
    expect(monthComparison(empty, -100)).toBe("noSpend");
    // Base empty too: still the words, never a bare "—".
    expect(monthComparison(empty, null)).toBe("noSpend");
    // The Expenses card's month points carry no credit count.
    expect(monthComparison({ total: 0, count: 0 }, -100)).toBe("noSpend");
  });

  it("shows no percentage when the base is empty", () => {
    expect(monthComparison({ ...empty, total: 9.6, count: 1 }, null)).toBe("noBase");
  });

  it("keeps every other percentage, as calculated", () => {
    expect(monthComparison({ ...empty, total: 4806, count: 6 }, 752)).toBe("percent");
    expect(monthComparison({ ...empty, total: 4815.6, count: 7 }, -56)).toBe("percent");
    // Spend a return cancels, or spend dated after today: not an empty month.
    expect(monthComparison({ total: 0, count: 1, creditCount: 1 }, -100)).toBe("percent");
    expect(monthComparison({ total: -50, count: 0, creditCount: 1 }, -110)).toBe("percent");
    expect(monthComparison({ total: 0, count: 1 }, -100)).toBe("percent");
  });
});
