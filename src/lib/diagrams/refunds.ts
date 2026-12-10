/**
 * S3-WEB-19, "Hoàn tiền: hai đường riêng" (po.md §17.7 row 4): the two refund
 * lanes of one site, read from the API and laid out, never added together.
 *
 * Inputs are three answers of GET /billing/materials-expenses?refundable=true
 * for the site: every tracked item, then the items each channel still owes
 * (`channel=company`, `channel=bank`: the server's own rules, the same lists
 * the Chi phí strip and the dashboard open). The lane amounts are the API's
 * summary figures, and so is the heading "N khoản cần hoàn" with its amount:
 * `flagged_count` and `flagged_total` (gate C7). Nothing here adds amounts,
 * and nothing adds the two waiting figures (§17.2 rule 5).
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
  /** Every tracked item of the scope: the summary's `flagged_count` (the list's own total on an older API). */
  count: number;
  /** The summary's `flagged_total`, in euros; null on an older API without it (no amount is printed then). */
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

/**
 * Null when the API's answer lacks a lane figure (an older API without the
 * summary or `bank_outstanding`), or when the summary's `flagged_count` and
 * the list's own `total` disagree: the page then says "Không tải được", never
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
  // Gate C7: the heading pair comes from the summary as one object, never from the loaded rows.
  const flagged =
    typeof summary.flagged_total === "number" && typeof summary.flagged_count === "number"
      ? { count: summary.flagged_count, total: summary.flagged_total }
      : null;
  // `flagged_count` and the list's `total` are two server counts of the same rows: if they disagree, the page
  // cannot say which is right, so it shows "Không tải được", never "mới tải 5 trên 6" on a whole list (TL 00:08Z).
  if (flagged && flagged.count !== all.total) return null;
  const counted = (lane: "company" | "bank") =>
    statesKnown ? rows.filter((r) => r[lane] === "refunded").length : null;

  return {
    count: flagged ? flagged.count : all.total,
    total: flagged ? flagged.total : null,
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
