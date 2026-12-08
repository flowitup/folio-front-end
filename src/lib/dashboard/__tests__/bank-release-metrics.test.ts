import { describe, it, expect } from "vitest";
import type { Invoice } from "@/types/invoice";
import {
  computeBankReleaseMetrics,
  computeCustomerPayments,
  buildDrawSeries,
  readBankCreditMeta,
  bankDrawKindOf,
  type BankCreditMetaSource,
} from "@/lib/dashboard/bank-release-metrics";
import { formatEURExact } from "@/lib/utils/formatters";

let seq = 0;
function mkInvoice(
  partial: Partial<Invoice> & Pick<Invoice, "type" | "issue_date" | "total_amount">
): Invoice {
  seq += 1;
  return {
    id: `inv-${seq}`,
    project_id: "p-1",
    invoice_number: `INV-${seq}`,
    recipient_name: "Bank",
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

describe("computeBankReleaseMetrics", () => {
  it("subtracts released funds from the credit", () => {
    const m = computeBankReleaseMetrics(200_000, 75_000);
    expect(m.hasCredit).toBe(true);
    expect(m.credit).toBe(200_000);
    expect(m.released).toBe(75_000);
    expect(m.remaining).toBe(125_000);
    expect(m.pct).toBe(38);
    expect(m.pctClamped).toBe(38);
  });

  it("reports no credit when the budget is null, zero or negative", () => {
    for (const credit of [null, undefined, 0, -5]) {
      const m = computeBankReleaseMetrics(credit, 1_000);
      expect(m.hasCredit).toBe(false);
      expect(m.credit).toBe(0);
      expect(m.pct).toBe(0);
      expect(m.remaining).toBe(-1_000);
    }
  });

  it("goes negative and clamps the bar when more was drawn than granted", () => {
    const m = computeBankReleaseMetrics(100_000, 130_000);
    expect(m.remaining).toBe(-30_000);
    expect(m.pct).toBe(130);
    expect(m.pctClamped).toBe(100);
  });

  it("keeps the full credit remaining when nothing has been released", () => {
    const m = computeBankReleaseMetrics(50_000, 0);
    expect(m.remaining).toBe(50_000);
    expect(m.pct).toBe(0);
  });
});

describe("buildDrawSeries", () => {
  it("returns an empty series when there are no releases", () => {
    const series = buildDrawSeries([
      mkInvoice({ type: "materials_services", issue_date: "2026-03-04", total_amount: 900 }),
    ]);
    expect(series.draws).toEqual([]);
    expect(series.totalDrawn).toBe(0);
    expect(series.largest).toBeNull();
    expect(series.last).toBeNull();
  });

  it("lists released_funds draws oldest first and ignores other types", () => {
    const series = buildDrawSeries([
      mkInvoice({ type: "released_funds", issue_date: "2026-03-02", total_amount: 10_000 }),
      mkInvoice({ type: "released_funds", issue_date: "2026-01-10", total_amount: 20_000 }),
      mkInvoice({ type: "labor", issue_date: "2026-02-02", total_amount: 4_000 }),
    ]);
    expect(series.draws.map((d) => d.date)).toEqual(["2026-01-10", "2026-03-02"]);
    expect(series.draws.map((d) => d.amount)).toEqual([20_000, 10_000]);
    expect(series.totalDrawn).toBe(30_000);
  });

  it("identifies the largest and the last draw", () => {
    const series = buildDrawSeries([
      mkInvoice({ type: "released_funds", issue_date: "2026-01-10", total_amount: 40_000 }),
      mkInvoice({ type: "released_funds", issue_date: "2026-03-02", total_amount: 40_000 }),
      mkInvoice({ type: "released_funds", issue_date: "2026-08-12", total_amount: 12_000 }),
    ]);
    // Earliest wins an amount tie.
    expect(series.largest?.date).toBe("2026-01-10");
    expect(series.last?.date).toBe("2026-08-12");
    expect(series.last?.amount).toBe(12_000);
  });

  it("carries issue_date, not service_month, as a draw's date", () => {
    const series = buildDrawSeries([
      mkInvoice({
        type: "released_funds",
        issue_date: "2026-05-06",
        service_month: "2026-01",
        total_amount: 7_000,
      }),
    ]);
    expect(series.draws).toHaveLength(1);
    expect(series.draws[0].date).toBe("2026-05-06");
  });

  it("skips cash-advance releases — company money handed out is not a bank draw", () => {
    const series = buildDrawSeries([
      mkInvoice({ type: "released_funds", issue_date: "2026-05-25", total_amount: 97_376 }),
      mkInvoice({
        type: "released_funds",
        issue_date: "2026-09-06",
        total_amount: 3_000,
        is_cash_advance: true,
      }),
    ]);
    expect(series.draws).toHaveLength(1);
    expect(series.totalDrawn).toBe(97_376);
    expect(series.last?.amount).toBe(97_376);
  });
});

describe("customer payments (factures marked paid)", () => {
  const draw = () => mkInvoice({ type: "released_funds", issue_date: "2026-06-01", total_amount: 1000 });
  const fac = (doc: string, amount: number) =>
    mkInvoice({ type: "released_funds", issue_date: "2026-07-01", total_amount: amount, source_billing_document_id: doc });

  it("count as draws only on an API from before the tick (its funds_released_total holds them)", () => {
    const series = buildDrawSeries([draw(), draw(), fac("f-1", 3068.4)]);
    expect(series.draws).toHaveLength(3);
    expect(series.totalDrawn).toBe(5068.4);
    expect(readBankCreditMeta({ funds_released_total: 5068.4 })).toEqual({
      drawnTotal: 5068.4,
      ruleA: false,
      clientPayments: null,
    });
  });

  it("add up per facture, with the part the bank refunded to the client", () => {
    expect(computeCustomerPayments([draw(), fac("f-1", 3068.4), fac("f-2", 100.1)])).toEqual({
      total: 3168.5,
      count: 2,
      bankRefundedTotal: 0,
      bankRefundedCount: 0,
    });
    expect(computeCustomerPayments([draw()])).toEqual({
      total: 0,
      count: 0,
      bankRefundedTotal: 0,
      bankRefundedCount: 0,
    });
  });
});

// ─── Bank rule A, golden cases G1–G8 (po.md §14.6) ───────────────────────────
// Rows and meta as the S3-BE-6 contract answers them (dev/backend.md, "Bank tick
// contract"): the card reads the figure from `bank_credit_drawn_total` and one
// segment per row with `bank_credit_drawn`. G9 (rights) is the API's and the
// tick control's: see invoice-detail-bank-tick.test.tsx.

const TICKED_AT = "2026-12-08T12:30:05+00:00";
const manual = (amount: number, issue_date = "2026-09-22") =>
  mkInvoice({
    type: "released_funds",
    issue_date,
    total_amount: amount,
    bank_credit_kind: "manual",
    bank_credit_drawn: true,
    bank_refunded_client_at: null,
  });
const cashAdvance = (amount: number) =>
  mkInvoice({
    type: "released_funds",
    issue_date: "2026-10-02",
    total_amount: amount,
    is_cash_advance: true,
    bank_credit_kind: null,
    bank_credit_drawn: false,
    bank_refunded_client_at: null,
  });
const bankRefund = (amount: number) =>
  mkInvoice({
    type: "released_funds",
    issue_date: "2026-11-03",
    total_amount: amount,
    is_auto_generated: true,
    refunds_invoice_id: "exp-1",
    bank_credit_kind: "bank_refund",
    bank_credit_drawn: true,
    bank_refunded_client_at: null,
  });
const clientPayment = (amount: number, ticked: boolean, issue_date = "2026-08-28", number?: string) =>
  mkInvoice({
    type: "released_funds",
    issue_date,
    total_amount: amount,
    is_auto_generated: true,
    source_billing_document_id: `fac-${number ?? issue_date}`,
    ...(number ? { invoice_number: number } : {}),
    bank_credit_kind: "client_payment",
    bank_credit_drawn: ticked,
    bank_refunded_client_at: ticked ? TICKED_AT : null,
    bank_refunded_client_by: ticked ? "u-admin" : null,
    bank_refunded_client_by_name: ticked ? "Admin Demo" : null,
  });
const expense = (amount: number) =>
  mkInvoice({
    type: "materials_services",
    issue_date: "2026-11-02",
    total_amount: amount,
    bank_credit_kind: null,
    bank_credit_drawn: false,
    bank_refunded_client_at: null,
  });

/** The list meta the API would answer for these rows (its invariants, contract §2). */
function metaOf(rows: Invoice[]): BankCreditMetaSource {
  const sum = (pick: (inv: Invoice) => boolean) =>
    Math.round(rows.filter(pick).reduce((s, inv) => s + inv.total_amount, 0) * 100) / 100;
  const isClient = (inv: Invoice) => inv.bank_credit_kind === "client_payment";
  return {
    funds_released_total: sum((inv) => inv.bank_credit_kind != null),
    bank_credit_drawn_total: sum((inv) => inv.bank_credit_drawn === true),
    bank_credit_client_payments_total: sum(isClient),
    bank_credit_client_payments_count: rows.filter(isClient).length,
    bank_credit_client_payments_refunded_total: sum((inv) => isClient(inv) && inv.bank_credit_drawn === true),
    bank_credit_client_payments_refunded_count: rows.filter((inv) => isClient(inv) && inv.bank_credit_drawn === true)
      .length,
  };
}

/** What the card shows: the figure from the meta, the segments from the rows. */
function card(credit: number, rows: Invoice[]) {
  const meta = readBankCreditMeta(metaOf(rows));
  const metrics = computeBankReleaseMetrics(credit, meta.drawnTotal);
  const series = buildDrawSeries(rows);
  // The bar and the figure never disagree: the segments add up to the API's drawn total.
  expect(series.totalDrawn).toBe(meta.drawnTotal);
  return { meta, metrics, series, figure: formatEURExact(Math.abs(metrics.remaining)) };
}

describe("bank rule A — golden cases (po.md §14.6)", () => {
  // Nhà 5 – Vitry as seeded (BE measured it on the scratch copy, dev/backend.md).
  const vitry = (tick: { first?: boolean; second?: boolean } = {}) => [
    manual(1500, "2026-09-22"),
    clientPayment(46_724.55, !!tick.first, "2026-08-28", "FR-2026-0001"),
    clientPayment(46_337.13, !!tick.second, "2026-10-30", "FR-2026-0002"),
    cashAdvance(400),
    cashAdvance(500),
    expense(2_755.2),
  ];

  it("G1: Vitry as seeded reads 183 500,00 €, not 90 438,32 €", () => {
    const { meta, metrics, series, figure } = card(185_000, vitry());
    expect(meta.ruleA).toBe(true);
    expect(metrics.remaining).toBe(183_500);
    expect(figure).toBe("183\u202f500,00\u00a0€");
    // Only the manual release is a segment; client payments wait for the tick.
    expect(series.draws.map((d) => [d.amount, d.kind])).toEqual([[1500, "manual"]]);
    expect(series.largest?.amount).toBe(1500);
    expect(series.last?.amount).toBe(1500);
    expect(metrics.pct).toBe(1);
    // "Khách đã trả" still shows every client payment: 93 061,68 € · 2 hóa đơn.
    expect(meta.clientPayments).toEqual({ total: 93_061.68, count: 2, bankRefundedTotal: 0, bankRefundedCount: 0 });
    // The purse side does not move: funds_released_total stays 94 561,68.
    expect(metaOf(vitry()).funds_released_total).toBe(94_561.68);
  });

  it("G2: one client payment ticked drops the figure by exactly that payment; untick restores it", () => {
    const ticked = card(185_000, vitry({ second: true }));
    expect(ticked.metrics.remaining).toBe(137_162.87);
    expect(ticked.figure).toBe("137\u202f162,87\u00a0€");
    expect(ticked.series.draws.map((d) => d.kind)).toEqual(["manual", "client_payment"]);
    expect(ticked.series.last?.date).toBe("2026-10-30");
    expect(ticked.meta.clientPayments?.bankRefundedTotal).toBe(46_337.13);
    expect(computeCustomerPayments(vitry({ second: true })).bankRefundedTotal).toBe(46_337.13);

    const unticked = card(185_000, vitry());
    expect(unticked.metrics.remaining).toBe(183_500);
  });

  it("G3: every client payment ticked meets the old rule: 90 438,32 €", () => {
    const { metrics, series, figure } = card(185_000, vitry({ first: true, second: true }));
    expect(metrics.remaining).toBe(90_438.32);
    expect(figure).toBe("90\u202f438,32\u00a0€");
    expect(series.draws).toHaveLength(3);
    // A ticked payment sits at its own date: the first draw is the 28/08 payment.
    expect(series.draws[0].date).toBe("2026-08-28");
    expect(series.largest?.amount).toBe(46_724.55);
  });

  it("G4: a cash advance is not a release", () => {
    const { metrics, series } = card(100_000, [manual(10_000), cashAdvance(500)]);
    expect(metrics.remaining).toBe(90_000);
    expect(series.draws).toHaveLength(1);
  });

  it("G5: an expense refunded by the bank is a draw", () => {
    const { metrics, series } = card(100_000, [manual(10_000), cashAdvance(500), bankRefund(1_000)]);
    expect(metrics.remaining).toBe(89_000);
    expect(series.draws.map((d) => d.kind)).toEqual(["manual", "bank_refund"]);
  });

  it("G6: a client payment counts only once ticked", () => {
    const base = [manual(10_000), cashAdvance(500), bankRefund(1_000)];
    expect(card(100_000, [...base, clientPayment(20_000, false)]).metrics.remaining).toBe(89_000);
    expect(card(100_000, [...base, clientPayment(20_000, true)]).metrics.remaining).toBe(69_000);
  });

  it("G7: the facture back to unpaid drops the row and its tick; paid again comes back unticked", () => {
    const base = [manual(10_000), cashAdvance(500), bankRefund(1_000)];
    // Unpaid: the row is gone.
    expect(card(100_000, base).metrics.remaining).toBe(89_000);
    // Paid again: a new row, not ticked.
    const again = card(100_000, [...base, clientPayment(20_000, false)]);
    expect(again.metrics.remaining).toBe(89_000);
    expect(again.series.draws.some((d) => d.kind === "client_payment")).toBe(false);
  });

  it("G8: drawn above the credit reads as an overrun", () => {
    const { metrics, figure } = card(10_000, [manual(12_000)]);
    expect(metrics.remaining).toBe(-2_000);
    expect(figure).toBe("2\u202f000,00\u00a0€");
    expect(metrics.pct).toBe(120);
    expect(metrics.pctClamped).toBe(100);
  });

  it("follows the API's word for a row, so a future flag on manual releases needs no client change", () => {
    // Contract §4: a manual release flagged "not bank money" answers drawn: false.
    const flagged = { ...manual(1_500), bank_credit_drawn: false };
    expect(buildDrawSeries([flagged]).draws).toEqual([]);
    expect(bankDrawKindOf(flagged)).toBe("manual");
  });
});
