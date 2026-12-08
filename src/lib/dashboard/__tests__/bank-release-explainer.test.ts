/**
 * The parts of "Chưa giải ngân" for its explainer (S3-WEB-20, po.md §17.8):
 * they come from the card's own answer and give the card's figure to the
 * cent; a missing part, or parts that do not give the figure, is the error
 * state. Golden cases G1, G6 (marked), G8, G11 and G19 of po.md §14.6 / §14.8.
 */
import { describe, it, expect } from "vitest";
import type { Invoice } from "@/types/invoice";
import {
  computeBankReleaseMetrics,
  readBankCreditMeta,
  type BankCreditMetaSource,
} from "@/lib/dashboard/bank-release-metrics";
import { buildBankExplainer } from "@/lib/dashboard/bank-release-explainer";
import { formatEURExact } from "@/lib/utils/formatters";

let seq = 0;
function mk(partial: Partial<Invoice> & Pick<Invoice, "issue_date" | "total_amount">): Invoice {
  seq += 1;
  return {
    id: `inv-${seq}`,
    project_id: "p-1",
    invoice_number: `INV-${String(seq).padStart(3, "0")}`,
    type: "released_funds",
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
const manual = (amount: number, date = "2026-09-22", notBank = false) =>
  mk({
    issue_date: date,
    total_amount: amount,
    bank_credit_kind: "manual",
    bank_credit_drawn: !notBank,
    not_bank_money: notBank,
  });
const cashAdvance = (amount: number) =>
  mk({ issue_date: "2026-10-02", total_amount: amount, is_cash_advance: true, bank_credit_kind: null, bank_credit_drawn: false });
const bankRefund = (amount: number) =>
  mk({
    issue_date: "2026-11-03",
    total_amount: amount,
    is_auto_generated: true,
    refunds_invoice_id: "exp-1",
    bank_credit_kind: "bank_refund",
    bank_credit_drawn: true,
  });
const clientPayment = (amount: number, ticked: boolean, date: string) =>
  mk({
    issue_date: date,
    total_amount: amount,
    is_auto_generated: true,
    source_billing_document_id: `fac-${date}`,
    bank_credit_kind: "client_payment",
    bank_credit_drawn: ticked,
    bank_refunded_client_at: ticked ? "2026-12-08T10:00:00Z" : null,
  });

/** The list meta the API answers for these rows (contract S3-BE-6 §2, S3-BE-10 §7). */
function metaOf(rows: Invoice[]): BankCreditMetaSource {
  const pick = (f: (inv: Invoice) => boolean) => rows.filter(f);
  const sum = (f: (inv: Invoice) => boolean) =>
    Math.round(pick(f).reduce((s, inv) => s + inv.total_amount, 0) * 100) / 100;
  const isClient = (inv: Invoice) => inv.bank_credit_kind === "client_payment";
  const isManualDrawn = (inv: Invoice) => inv.bank_credit_kind === "manual" && inv.not_bank_money !== true;
  const isNotBank = (inv: Invoice) => inv.bank_credit_kind === "manual" && inv.not_bank_money === true;
  const isBankRefund = (inv: Invoice) => inv.bank_credit_kind === "bank_refund";
  const isTicked = (inv: Invoice) => isClient(inv) && inv.bank_credit_drawn === true;
  return {
    funds_released_total: sum((inv) => inv.bank_credit_kind != null),
    bank_credit_drawn_total: sum((inv) => inv.bank_credit_drawn === true),
    bank_credit_manual_drawn_total: sum(isManualDrawn),
    bank_credit_manual_drawn_count: pick(isManualDrawn).length,
    bank_credit_bank_refund_total: sum(isBankRefund),
    bank_credit_bank_refund_count: pick(isBankRefund).length,
    bank_credit_client_payments_total: sum(isClient),
    bank_credit_client_payments_count: pick(isClient).length,
    bank_credit_client_payments_refunded_total: sum(isTicked),
    bank_credit_client_payments_refunded_count: pick(isTicked).length,
    bank_credit_manual_not_bank_total: sum(isNotBank),
    bank_credit_manual_not_bank_count: pick(isNotBank).length,
  };
}

/** The card's figure and the explainer's parts, from one answer. */
function explain(credit: number, rows: Invoice[]) {
  const meta = readBankCreditMeta(metaOf(rows));
  const metrics = computeBankReleaseMetrics(credit, Math.max(0, Math.round(meta.drawnTotal * 100) / 100));
  const figure = formatEURExact(Math.abs(metrics.remaining));
  const model = buildBankExplainer(credit, meta, rows);
  if (model.status !== "ready") throw new Error(`explainer not ready: ${model.reason}`);
  const p = model.parts;
  // The parts give the result to the cent …
  expect(p.creditCents - p.manualCents - p.bankRefundCents - p.clientTickedCents).toBe(p.resultCents);
  // … and the result is the card's figure.
  expect(formatEURExact(Math.abs(p.resultCents) / 100)).toBe(figure);
  return { p, figure };
}

const vitry = (flagManual = false, tick: [boolean, boolean] = [false, false]) => [
  manual(1500, "2026-09-22", flagManual),
  clientPayment(46_724.55, tick[0], "2026-08-28"),
  clientPayment(46_337.13, tick[1], "2026-10-30"),
  cashAdvance(400),
  cashAdvance(500),
];

describe("buildBankExplainer — golden cases", () => {
  it("G1: Vitry as seeded, 185 000,00 − 1 500,00 − 0,00 − 0,00 = 183 500,00 €", () => {
    const { p, figure } = explain(185_000, vitry());
    expect(figure).toBe("183 500,00 €");
    expect([p.creditCents, p.manualCents, p.bankRefundCents, p.clientTickedCents]).toEqual([
      18_500_000, 150_000, 0, 0,
    ]);
    expect(p.manualCount).toBe(1);
    expect(p.manualDates).toEqual(["2026-09-22"]);
    expect([p.clientTickedCount, p.clientCount]).toEqual([0, 2]);
    // Not deducted: every client payment, 93 061,68 € on 28/08/2026 and 30/10/2026.
    expect(p.clientUntickedCents).toBe(9_306_168);
    expect(p.clientUntickedCount).toBe(2);
    expect(p.clientUntickedDates).toEqual(["2026-08-28", "2026-10-30"]);
    expect(p.notBank).toBeNull();
    expect(p.overDrawn).toBe(false);
  });

  it("G6 marked: 100 000,00 − 10 000,00 − 1 000,00 − 20 000,00 = 69 000,00 € (the cash advance is not a part)", () => {
    const { p, figure } = explain(100_000, [
      manual(10_000),
      cashAdvance(500),
      bankRefund(1_000),
      clientPayment(20_000, true, "2026-11-20"),
    ]);
    expect(figure).toBe("69 000,00 €");
    expect([p.manualCents, p.bankRefundCents, p.clientTickedCents]).toEqual([1_000_000, 100_000, 2_000_000]);
    expect([p.bankRefundCount, p.clientTickedCount, p.clientCount]).toEqual([1, 1, 1]);
    expect(p.clientUntickedCount).toBe(0);
  });

  it("G6 unmarked reads 89 000,00 € and names the payment as not deducted", () => {
    const { p, figure } = explain(100_000, [
      manual(10_000),
      cashAdvance(500),
      bankRefund(1_000),
      clientPayment(20_000, false, "2026-11-20"),
    ]);
    expect(figure).toBe("89 000,00 €");
    expect([p.clientUntickedCents, p.clientUntickedCount]).toEqual([2_000_000, 1]);
  });

  it("G8: 10 000,00 − 12 000,00 gives −2 000,00 €, shown as \"Vượt quá\" 2 000,00 €", () => {
    const { p, figure } = explain(10_000, [manual(12_000)]);
    expect(p.resultCents).toBe(-200_000);
    expect(p.overDrawn).toBe(true);
    expect(figure).toBe("2 000,00 €");
    expect(formatEURExact(p.resultCents / 100)).toBe("−2 000,00 €");
  });

  it("G11: the 1 500,00 € flagged \"Không phải tiền NH\" leaves the Giải ngân part: 185 000,00 €", () => {
    const { p, figure } = explain(185_000, vitry(true));
    expect(figure).toBe("185 000,00 €");
    expect([p.manualCents, p.manualCount]).toEqual([0, 0]);
    expect(p.notBank).toEqual({ cents: 150_000, count: 1 });
    expect(p.clientUntickedCents).toBe(9_306_168);
  });

  it("G19: 50 000,00 − 2 000,10 = 47 999,90 €, the flagged 1 234,56 € not deducted", () => {
    const { p, figure } = explain(50_000, [manual(1_234.56, "2026-10-01", true), manual(2_000.1, "2026-10-15")]);
    expect(figure).toBe("47 999,90 €");
    expect([p.manualCents, p.manualCount]).toEqual([200_010, 1]);
    expect(p.manualDates).toEqual(["2026-10-15"]);
    expect(p.notBank).toEqual({ cents: 123_456, count: 1 });
    expect(p.clientCount).toBe(0);
  });
});

describe("buildBankExplainer — never an equation with a gap", () => {
  it("is in error when a part is missing from the answer", () => {
    const rows = vitry();
    const full = metaOf(rows);
    for (const drop of [
      "bank_credit_manual_drawn_total",
      "bank_credit_bank_refund_total",
      "bank_credit_client_payments_refunded_total",
      "bank_credit_client_payments_total",
      "bank_credit_manual_not_bank_total",
    ] as const) {
      const partial: BankCreditMetaSource = { ...full };
      delete partial[drop];
      if (drop === "bank_credit_client_payments_refunded_total") {
        // The meta reader keeps a client block without its ticked part as 0: drop the whole block instead.
        delete partial.bank_credit_client_payments_total;
      }
      expect(buildBankExplainer(185_000, readBankCreditMeta(partial), rows)).toEqual({
        status: "error",
        reason: "missing",
      });
    }
  });

  it("is in error on an API from before rule A, and without a credit", () => {
    const rows = vitry();
    expect(buildBankExplainer(185_000, readBankCreditMeta({ funds_released_total: 94_561.68 }), rows).status).toBe(
      "error"
    );
    expect(buildBankExplainer(null, readBankCreditMeta(metaOf(rows)), rows).status).toBe("error");
    expect(buildBankExplainer(0, readBankCreditMeta(metaOf(rows)), rows).status).toBe("error");
  });

  it("is in error when the parts do not give the figure to the cent", () => {
    const rows = vitry();
    const meta = readBankCreditMeta({ ...metaOf(rows), bank_credit_manual_drawn_total: 1_499.99 });
    expect(buildBankExplainer(185_000, meta, rows)).toEqual({ status: "error", reason: "mismatch" });
  });

  it("gives no date rather than a wrong one when the rows do not match the count", () => {
    const rows = vitry();
    const meta = readBankCreditMeta({ ...metaOf(rows), bank_credit_manual_drawn_count: 2 });
    const model = buildBankExplainer(185_000, meta, rows);
    expect(model.status).toBe("ready");
    if (model.status === "ready") expect(model.parts.manualDates).toBeNull();
  });
});
