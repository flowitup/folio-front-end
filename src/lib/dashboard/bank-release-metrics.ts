/**
 * Pure aggregation helpers for the bank-credit card ("Chưa giải ngân").
 *
 * The project's credit total (`project.budget`, set in project settings — the
 * crédit immobilier granted by the bank) is the ceiling. Bank rule A (owner,
 * 2026-12-08, po.md §14) says what counts as drawn on it: manual releases
 * ("Giải ngân" typed by a user; cash advances are NOT releases), bank-refund
 * releases (the automatic row of an expense refunded by the bank), and client
 * payments (the automatic row of a paid facture) ONLY once they carry the tick
 * "Ngân hàng đã hoàn cho khách".
 *
 * A manual release may carry the flag "Không phải tiền NH" (owner card A,
 * 13:57Z; po.md §14.8; dev/bank-flag-contract.md): money typed as a "Giải ngân" that the bank did
 * not release (the owner's own money, a client's transfer typed by hand). Unset
 * = bank money, so today's figures do not move. A flagged row is not deducted
 * from "Chưa giải ngân"; the purse figures do not change.
 *
 * The client never rebuilds that rule (contract S3-BE-6, dev/backend.md): the
 * figure is `project.budget − bank_credit_drawn_total` from the list meta, so
 * the web and the phone read the same number, and the bar draws one segment
 * per row the API marks `bank_credit_drawn`. An API from before the tick has
 * none of these fields: the card then reads today's `funds_released_total`
 * and counts every release, so the web never shows a figure the API (and the
 * phone) does not.
 *
 * Framework-free so the money math stays unit-testable without React. Mirrors
 * the style of `overview-metrics.ts`, which owns the *spend* side of the same
 * ledger (credit − spent); this file owns the *release* side (credit − drawn).
 */
import type { BankCreditKind, Invoice } from "@/types/invoice";
import type { InvoiceListResponse } from "@/lib/api/invoice-api";
import { roundCents } from "@/lib/dashboard/overview-metrics";

export interface BankReleaseMetrics {
  /** Credit granted by the bank. 0 when none has been recorded yet. */
  credit: number;
  /** What counts as drawn on the credit (`bank_credit_drawn_total`). */
  released: number;
  /** credit − released. Negative when more was drawn than the recorded credit. */
  remaining: number;
  /** True once a positive credit total exists; drives the empty state. */
  hasCredit: boolean;
  /** Released share of the credit, rounded. Unclamped (can exceed 100). */
  pct: number;
  /** Same percent clamped 0–100, for bar widths. */
  pctClamped: number;
}

export function computeBankReleaseMetrics(
  credit: number | null | undefined,
  releasedTotal: number
): BankReleaseMetrics {
  const hasCredit = typeof credit === "number" && credit > 0;
  const creditValue = hasCredit ? (credit as number) : 0;
  const pct = hasCredit ? Math.round((releasedTotal / creditValue) * 100) : 0;
  return {
    credit: creditValue,
    released: releasedTotal,
    // On the cent, so the shown remaining + released add up to the credit.
    remaining: roundCents(creditValue - releasedTotal),
    hasCredit,
    pct,
    pctClamped: Math.min(Math.max(pct, 0), 100),
  };
}

/**
 * The bank card's own figures: the credit against the API's drawn total
 * (rule A, never below zero, on the cent). The card and its explainer
 * ("Số này tính thế nào") both read the number from here, so the explainer's
 * check compares its parts with the number the card shows.
 */
export function bankCardMetrics(
  credit: number | null | undefined,
  bankCredit: Pick<BankCreditMeta, "drawnTotal">
): BankReleaseMetrics {
  return computeBankReleaseMetrics(credit, Math.max(0, Math.round(bankCredit.drawnTotal * 100) / 100));
}

/**
 * A `released_funds` row created when a sales invoice (facture) is marked
 * paid: the customer's money. The backend tags it with the facture it came
 * from ("Khách đã trả (tự động)").
 */
export function isCustomerPayment(inv: Invoice): boolean {
  return inv.type === "released_funds" && !inv.is_cash_advance && !!inv.source_billing_document_id;
}

/**
 * The tick "Ngân hàng đã hoàn cho khách" on a client payment: the API stamps
 * when it was set. Null or absent = not ticked.
 */
export function isBankRefundedClient(inv: Pick<Invoice, "bank_refunded_client_at">): boolean {
  return typeof inv.bank_refunded_client_at === "string" && inv.bank_refunded_client_at !== "";
}

/**
 * A "Giải ngân" typed by a user: the rows the flag "Không phải tiền NH" applies
 * to, and whoever may edit such a row today may set it. The contract's rule
 * (dev/bank-flag-contract.md): `bank_credit_kind === "manual"` and not
 * automatic (an automatic release left without its facture or expense counts
 * as manual on the credit, but nobody may edit it). On an API from before the
 * kind, the raw fields: a release that is neither a cash advance nor an
 * automatic row (a paid facture's client payment, a bank refund of an expense).
 */
export function isManualRelease(
  inv: Pick<
    Invoice,
    | "type"
    | "is_cash_advance"
    | "is_auto_generated"
    | "source_billing_document_id"
    | "refunds_invoice_id"
    | "bank_credit_kind"
  >
): boolean {
  if (inv.bank_credit_kind !== undefined) {
    return inv.bank_credit_kind === "manual" && inv.is_auto_generated === false;
  }
  return (
    inv.type === "released_funds" &&
    !inv.is_cash_advance &&
    !inv.is_auto_generated &&
    !inv.source_billing_document_id &&
    !inv.refunds_invoice_id
  );
}

/**
 * The flag "Không phải tiền NH" on a manual release (`not_bank_money`, contract
 * S3-BE-10). False or absent = not flagged = bank money.
 */
export function isNotBankMoney(inv: Pick<Invoice, "not_bank_money">): boolean {
  return inv.not_bank_money === true;
}

/** What a draw is, for its tooltip: "Giải ngân", "Ngân hàng hoàn chi phí", "Khách trả · …". */
export type BankDrawKind = BankCreditKind;

/**
 * The row's kind on the bank credit, as the API names it (`bank_credit_kind`),
 * or null when it is not a release (another type, or a cash advance). On an
 * API from before the tick the kind is read off the row the same way.
 */
export function bankDrawKindOf(inv: Invoice): BankDrawKind | null {
  if (inv.bank_credit_kind !== undefined) return inv.bank_credit_kind;
  if (inv.type !== "released_funds" || inv.is_cash_advance) return null;
  if (isCustomerPayment(inv)) return "client_payment";
  if (inv.is_auto_generated && inv.refunds_invoice_id) return "bank_refund";
  return "manual";
}

/**
 * Whether the row counts against the bank credit: the API's
 * `bank_credit_drawn`. An API from before the tick counted every release that
 * is not a cash advance, client payments included (its `funds_released_total`).
 */
export function isBankCreditDrawn(inv: Invoice): boolean {
  if (typeof inv.bank_credit_drawn === "boolean") return inv.bank_credit_drawn;
  return inv.type === "released_funds" && !inv.is_cash_advance;
}

export interface CustomerPayments {
  total: number;
  /** Distinct factures behind the rows. */
  count: number;
  /** Part of `total` the bank refunded to the client (ticked rows). */
  bankRefundedTotal: number;
  /** Ticked rows. */
  bankRefundedCount: number;
}

/** What customers paid through factures, from the project's `released_funds` rows. */
export function computeCustomerPayments(invoices: Invoice[]): CustomerPayments {
  let total = 0;
  let ticked = 0;
  let tickedCount = 0;
  const docs = new Set<string>();
  for (const inv of invoices) {
    if (!isCustomerPayment(inv)) continue;
    total += inv.total_amount;
    docs.add(inv.source_billing_document_id as string);
    if (isBankRefundedClient(inv)) {
      ticked += inv.total_amount;
      tickedCount += 1;
    }
  }
  return {
    total: roundCents(total),
    count: docs.size,
    bankRefundedTotal: roundCents(ticked),
    bankRefundedCount: tickedCount,
  };
}

/** One draw on the bank credit, reduced to what the draw ledger renders. */
export interface BankDraw {
  id: string;
  /** Invoice number, e.g. "FR-2026-0009" — the draw's identity in tooltips. */
  number: string;
  /** issue_date "YYYY-MM-DD" — the day the money moved (a client payment: its payment date). */
  date: string;
  amount: number;
  kind: BankDrawKind;
}

export interface DrawSeries {
  /** Every drawn row, oldest first (issue_date, then invoice number). */
  draws: BankDraw[];
  totalDrawn: number;
  /** Biggest single draw (earliest wins a tie). Null when no draws. */
  largest: BankDraw | null;
  /** Most recent draw. Null when no draws. */
  last: BankDraw | null;
}

/**
 * Per-draw ledger built from the project's rows: the ordered draw list (one
 * bar segment per drawn row) and the largest/last draw stats, taken over the
 * drawn rows only — an unticked client payment is not a segment. Draws
 * attribute to `issue_date`, never to `service_month` (a release is not work
 * performed over a period).
 */
export function buildDrawSeries(invoices: Invoice[]): DrawSeries {
  const draws: BankDraw[] = [];
  for (const inv of invoices) {
    if (!isBankCreditDrawn(inv)) continue;
    const kind = bankDrawKindOf(inv);
    if (kind === null) continue;
    draws.push({
      id: inv.id,
      number: inv.invoice_number,
      date: inv.issue_date,
      amount: inv.total_amount,
      kind,
    });
  }
  draws.sort((a, b) => a.date.localeCompare(b.date) || a.number.localeCompare(b.number));

  let totalDrawn = 0;
  let largest: BankDraw | null = null;
  for (const draw of draws) {
    totalDrawn += draw.amount;
    if (!largest || draw.amount > largest.amount) largest = draw;
  }

  return {
    draws,
    totalDrawn: roundCents(totalDrawn),
    largest,
    last: draws.length > 0 ? draws[draws.length - 1] : null,
  };
}

/** The bank-credit part of the invoices list meta, as the card reads it. */
export interface BankCreditMeta {
  /**
   * What counts as drawn: `bank_credit_drawn_total`. On an API from before
   * the tick, today's `funds_released_total`.
   */
  drawnTotal: number;
  /** False on an API from before the tick. */
  ruleA: boolean;
  /** All client payments and their ticked part, when the API sends them. */
  clientPayments: { total: number; count: number; bankRefundedTotal: number; bankRefundedCount: number } | null;
  /**
   * The manual releases flagged "Không phải tiền NH" (not deducted): the API's
   * `bank_credit_manual_not_bank_total` / `_count` (S3-BE-10). Null on an API
   * from before the flag.
   */
  notBankMoney: { total: number; count: number } | null;
  /**
   * The drawn total by kind, for the explainer "Số này tính thế nào" (S3-WEB-20):
   * the manual releases that are deducted (`bank_credit_manual_drawn_*`, not
   * flagged) and the bank refunds (`bank_credit_bank_refund_*`). The ticked
   * client payments are `clientPayments.bankRefunded*`. A part the API does not
   * send is null: the explainer then shows its error state, never a gap.
   */
  drawnParts?: {
    manual: { total: number; count: number } | null;
    bankRefund: { total: number; count: number } | null;
  };
}

export type BankCreditMetaSource = Pick<
  InvoiceListResponse,
  | "funds_released_total"
  | "bank_credit_drawn_total"
  | "bank_credit_manual_drawn_total"
  | "bank_credit_manual_drawn_count"
  | "bank_credit_bank_refund_total"
  | "bank_credit_bank_refund_count"
  | "bank_credit_client_payments_total"
  | "bank_credit_client_payments_count"
  | "bank_credit_client_payments_refunded_total"
  | "bank_credit_client_payments_refunded_count"
  | "bank_credit_manual_not_bank_total"
  | "bank_credit_manual_not_bank_count"
>;

export function readBankCreditMeta(res: BankCreditMetaSource): BankCreditMeta {
  const ruleA = typeof res.bank_credit_drawn_total === "number";
  return {
    drawnTotal: ruleA ? (res.bank_credit_drawn_total as number) : (res.funds_released_total ?? 0),
    ruleA,
    clientPayments:
      typeof res.bank_credit_client_payments_total === "number"
        ? {
            total: res.bank_credit_client_payments_total,
            count: res.bank_credit_client_payments_count ?? 0,
            bankRefundedTotal: res.bank_credit_client_payments_refunded_total ?? 0,
            bankRefundedCount: res.bank_credit_client_payments_refunded_count ?? 0,
          }
        : null,
    notBankMoney:
      typeof res.bank_credit_manual_not_bank_total === "number"
        ? { total: res.bank_credit_manual_not_bank_total, count: res.bank_credit_manual_not_bank_count ?? 0 }
        : null,
    drawnParts: {
      manual:
        typeof res.bank_credit_manual_drawn_total === "number" && typeof res.bank_credit_manual_drawn_count === "number"
          ? { total: res.bank_credit_manual_drawn_total, count: res.bank_credit_manual_drawn_count }
          : null,
      bankRefund:
        typeof res.bank_credit_bank_refund_total === "number" && typeof res.bank_credit_bank_refund_count === "number"
          ? { total: res.bank_credit_bank_refund_total, count: res.bank_credit_bank_refund_count }
          : null,
    },
  };
}
