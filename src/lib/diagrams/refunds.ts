/**
 * S3-WEB-19, "Hoàn tiền: hai đường riêng" (po.md §17.7 row 4): the two refund
 * lanes of one site, read from the API and laid out, never added together.
 *
 * Inputs are three answers of GET /billing/materials-expenses?refundable=true
 * for the site: every tracked item, then the items each channel still owes
 * (`channel=company`, `channel=bank`: the server's own rules, the same lists
 * the Chi phí strip and the dashboard open). The lane amounts are the API's
 * summary figures; only the heading "N khoản cần hoàn" is a sum, of the
 * items' stored cents (§17.2 rule 3). Nothing here adds the two waiting
 * figures (§17.2 rule 5).
 */
import type { RefundableExpense, RefundableSummary } from "@/types/invoice";

export type LaneState = "waiting" | "refunded" | "none";

export interface LaneFigure {
  /** Euros, as the API gives them. */
  amount: number;
  /** Null when it would be counted on a list cut to one page (TL 21:32Z, should-fix 1). */
  count: number | null;
}

export interface WaitingFigure extends LaneFigure {
  count: number;
}

export interface RefundRow {
  id: string;
  issueDate: string;
  recipient: string;
  number: string;
  amount: number;
  company: LaneState;
  bank: LaneState;
}

export interface RefundLanes {
  /** Every tracked item of the site. */
  count: number;
  /** Sum of the items' cents, in euros; null while the list is cut (more than one page). */
  total: number | null;
  /** Waiting counts are the channel lists' own totals: always known. */
  company: { waiting: WaitingFigure; refunded: LaneFigure };
  bank: { waiting: WaitingFigure; refunded: LaneFigure };
  rows: RefundRow[];
  /**
   * False when one of the three lists is cut to one page: the row states and
   * the "Đã hoàn" counts would then come from part of the items, so the page
   * shows the API's amounts without them.
   */
  statesKnown: boolean;
}

export interface RefundListAnswer {
  items: RefundableExpense[];
  total: number;
  summary: RefundableSummary | null;
}

/** The company took part in this refund ('company', legacy null, or 'both'), as the summary counts it. */
function refundedByCompany(e: RefundableExpense): boolean {
  return e.refundable_status === "refunded" && (e.refunded_by == null || e.refunded_by === "company" || e.refunded_by === "both");
}

/** The bank repaid this expense ('bank' or 'both'), as the summary counts it. */
function refundedByBank(e: RefundableExpense): boolean {
  return e.refunded_by === "bank" || e.refunded_by === "both";
}

function toCents(amount: number): number {
  return Math.round(amount * 100);
}

/**
 * Null when the API's answer lacks a lane figure (an older API without the
 * summary or `bank_outstanding`): the page then says "Không tải được", never
 * "0,00 €" for a figure it does not have (§17.2 rule 8).
 */
export function buildRefundLanes(
  all: RefundListAnswer,
  companyOwed: RefundListAnswer,
  bankOwed: RefundListAnswer
): RefundLanes | null {
  const summary = all.summary;
  if (!summary || summary.bank_outstanding === undefined) return null;
  const companyIds = new Set(companyOwed.items.map((e) => e.id));
  const bankIds = new Set(bankOwed.items.map((e) => e.id));

  // Oldest first, as the drawing reads (03/09 → 30/11); same-day items keep the API's order.
  const byDate = [...all.items].sort((a, b) => (a.issue_date < b.issue_date ? -1 : a.issue_date > b.issue_date ? 1 : 0));
  const rows: RefundRow[] = byDate.map((e) => ({
    id: e.id,
    issueDate: e.issue_date,
    recipient: e.recipient_name,
    number: e.invoice_number,
    amount: e.total_amount,
    company: companyIds.has(e.id) ? "waiting" : refundedByCompany(e) ? "refunded" : "none",
    bank: bankIds.has(e.id) ? "waiting" : refundedByBank(e) ? "refunded" : "none",
  }));

  const complete = all.items.length >= all.total;
  const statesKnown =
    complete && companyOwed.items.length >= companyOwed.total && bankOwed.items.length >= bankOwed.total;
  const totalCents = all.items.reduce((sum, e) => sum + toCents(e.total_amount), 0);
  const counted = (lane: "company" | "bank") =>
    statesKnown ? rows.filter((r) => r[lane] === "refunded").length : null;

  return {
    count: all.total,
    total: complete ? totalCents / 100 : null,
    company: {
      waiting: { amount: summary.refundable_amount, count: companyOwed.total },
      refunded: { amount: summary.refunded_by_company, count: counted("company") },
    },
    bank: {
      waiting: { amount: summary.bank_outstanding, count: bankOwed.total },
      refunded: { amount: summary.refunded_by_bank, count: counted("bank") },
    },
    rows,
    statesKnown,
  };
}
