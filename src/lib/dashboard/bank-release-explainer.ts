/**
 * The parts of "Chưa giải ngân" for its explainer (S3-WEB-20, po.md §17.8,
 * §14.5, §14.8): bank credit − "Giải ngân" (manual releases not flagged
 * "Không phải tiền NH") − bank refunds of expenses − client payments marked
 * "Ngân hàng đã hoàn cho khách".
 *
 * Every amount is read from the same answers the bank card reads (the
 * project's credit and the invoices list meta, contract S3-BE-6 / S3-BE-10);
 * nothing is recomputed from rows. The rows of the same answer only give
 * dates. The parts must give the card's figure to the cent: when a part is
 * missing, or the parts do not give the figure, the explainer is in its error
 * state and no equation is shown.
 */
import type { Invoice } from "@/types/invoice";
import {
  computeBankReleaseMetrics,
  type BankCreditMeta,
} from "@/lib/dashboard/bank-release-metrics";

export interface BankExplainerParts {
  /** All amounts in cents, as the API stores them. */
  creditCents: number;
  manualCents: number;
  manualCount: number;
  /** Dates ("YYYY-MM-DD") of the deducted manual releases, oldest first; null when the rows do not match the count. */
  manualDates: string[] | null;
  bankRefundCents: number;
  bankRefundCount: number;
  clientTickedCents: number;
  clientTickedCount: number;
  /** Every client payment, ticked or not ("Khách đã trả (hóa đơn)"). */
  clientCount: number;
  /** The client payments not marked: not deducted. */
  clientUntickedCents: number;
  clientUntickedCount: number;
  /** Dates of the unmarked client payments, oldest first; null when the rows do not match the count. */
  clientUntickedDates: string[] | null;
  /** Manual releases flagged "Không phải tiền NH": not deducted. Null when none. */
  notBank: { cents: number; count: number } | null;
  /** credit − drawn in cents: the card's figure (negative when over-drawn). */
  resultCents: number;
  overDrawn: boolean;
}

export type BankExplainerModel =
  | { status: "ready"; parts: BankExplainerParts }
  | { status: "error"; reason: "missing" | "mismatch" };

const cents = (amount: number) => Math.round(amount * 100);

const dateOrder = (a: Invoice, b: Invoice) =>
  a.issue_date.localeCompare(b.issue_date) || a.invoice_number.localeCompare(b.invoice_number);

/** The rows' dates when there are exactly `count` of them; otherwise null (no date is better than a wrong one). */
function datesOf(rows: Invoice[], count: number): string[] | null {
  if (rows.length !== count) return null;
  return [...rows].sort(dateOrder).map((inv) => inv.issue_date);
}

export function buildBankExplainer(
  credit: number | null | undefined,
  bankCredit: BankCreditMeta,
  invoices: Invoice[]
): BankExplainerModel {
  const manual = bankCredit.drawnParts?.manual;
  const bankRefund = bankCredit.drawnParts?.bankRefund;
  const client = bankCredit.clientPayments;
  if (
    !bankCredit.ruleA ||
    typeof credit !== "number" ||
    !(credit > 0) ||
    !manual ||
    !bankRefund ||
    !client ||
    !bankCredit.notBankMoney
  ) {
    return { status: "error", reason: "missing" };
  }

  // The figure exactly as the card computes it (bank-release-chart.tsx).
  const drawn = Math.max(0, Math.round(bankCredit.drawnTotal * 100) / 100);
  const metrics = computeBankReleaseMetrics(credit, drawn);
  const resultCents = cents(metrics.remaining);

  const creditCents = cents(credit);
  const manualCents = cents(manual.total);
  const bankRefundCents = cents(bankRefund.total);
  const clientTickedCents = cents(client.bankRefundedTotal);
  // The parts must give the figure to the cent, or no equation is shown.
  if (creditCents - manualCents - bankRefundCents - clientTickedCents !== resultCents) {
    return { status: "error", reason: "mismatch" };
  }

  const manualRows = invoices.filter(
    (inv) => inv.bank_credit_kind === "manual" && inv.bank_credit_drawn === true && inv.not_bank_money !== true
  );
  const untickedRows = invoices.filter(
    (inv) => inv.bank_credit_kind === "client_payment" && inv.bank_credit_drawn !== true
  );
  const clientUntickedCount = Math.max(0, client.count - client.bankRefundedCount);

  return {
    status: "ready",
    parts: {
      creditCents,
      manualCents,
      manualCount: manual.count,
      manualDates: datesOf(manualRows, manual.count),
      bankRefundCents,
      bankRefundCount: bankRefund.count,
      clientTickedCents,
      clientTickedCount: client.bankRefundedCount,
      clientCount: client.count,
      clientUntickedCents: cents(client.total) - clientTickedCents,
      clientUntickedCount,
      clientUntickedDates: datesOf(untickedRows, clientUntickedCount),
      notBank:
        bankCredit.notBankMoney.count > 0
          ? { cents: cents(bankCredit.notBankMoney.total), count: bankCredit.notBankMoney.count }
          : null,
      resultCents,
      overDrawn: resultCents < 0,
    },
  };
}
