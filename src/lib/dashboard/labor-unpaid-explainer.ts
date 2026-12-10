/**
 * Parts of "Lương chưa trả" for the explainer "Số này tính thế nào" on block 1
 * "Lương theo tháng", the (i) at the end of "Cộng {n} tháng · còn nợ"
 * (S3-WEB-20, tl-plan §8.1 piece 1; po.md §11.4 row 4, gate 4a and 4b; D3
 * image `web-explainers/luong-chua-tra-1280`):
 *
 *   còn nợ tháng 11/2026 + còn nợ tháng 12/2026 (đến {as_of}) = Lương chưa trả
 *
 * Every amount is a server string of the block's own answer
 * (`GET /projects/<id>/labor-owed-workers`): one part per month whose `owed`
 * is above 0, oldest first, each the month's own `owed`; the result is
 * `totals.owed`, the figure of the block's footer. A month with nothing owed
 * is never a 0,00 € part: a month paid in full, and a month with money paid
 * beyond its wages, are named in the note "Không có trong phép cộng:"
 * (po.md §11.5 W3-3). A month can be a part and be named as overpaid at once
 * (one worker still owed, another overpaid): each worker, each month on its own.
 *
 * Checks, never printed: the parts add up to `totals.owed` to the cent, and
 * every amount read is a readable server string; else the error state, never
 * an equation with a gap. `totals.owed` 0,00 €: no (i) at all.
 */
import { monthLabel, toCents, type LaborByMonthResponse, type LaborByMonthRow } from "@/lib/dashboard/site-blocks";

export interface LaborUnpaidPart {
  /** "YYYY-MM". */
  month: string;
  /** "11/2026". */
  label: string;
  /** The month's own `owed`, as served ("8717.50"). */
  owed: string;
  /** The month of `as_of` (the running month): its part ends with "đến {as_of}". */
  isCurrent: boolean;
}

/** A month named in the note, in the order of the months (oldest first). */
export type LaborUnpaidNote =
  | { kind: "paidInFull"; month: string; label: string }
  | { kind: "overpaid"; month: string; label: string; amount: string };

export type LaborUnpaidModel =
  /** Nothing owed (`totals.owed` 0,00 €): no (i). */
  | { status: "none" }
  | {
      status: "ready";
      /** The months still owed, oldest first: the first is the equation's start, the others are added to it. */
      parts: LaborUnpaidPart[];
      /** `totals.owed` as served: the figure beside the (i). */
      total: string;
      /** The server's day, "YYYY-MM-DD". */
      asOf: string;
      notInSum: LaborUnpaidNote[];
    }
  | { status: "error"; reason: "missing" | "mismatch" };

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MONTH = /^\d{4}-\d{2}$/;

function readable(row: LaborByMonthRow): boolean {
  return (
    typeof row?.month === "string" &&
    MONTH.test(row.month) &&
    [row.earned, row.paid, row.owed, row.overpaid].every((a) => typeof a === "string" && Number.isFinite(toCents(a)))
  );
}

export function buildLaborUnpaidExplainer(input: LaborByMonthResponse): LaborUnpaidModel {
  const { by_month: byMonth, totals, as_of: asOf } = input;
  if (!Array.isArray(byMonth) || !totals || typeof totals.owed !== "string") return { status: "error", reason: "missing" };
  const totalCents = toCents(totals.owed);
  if (!Number.isFinite(totalCents)) return { status: "error", reason: "missing" };
  if (totalCents === 0) return { status: "none" };
  if (typeof asOf !== "string" || !DAY.test(asOf) || !byMonth.every(readable)) {
    return { status: "error", reason: "missing" };
  }

  // Oldest first, whatever order the rows came in ("YYYY-MM" sorts as text).
  const rows = [...byMonth].sort((a, b) => a.month.localeCompare(b.month));
  const running = asOf.slice(0, 7);
  const owing = rows.filter((r) => toCents(r.owed) > 0);
  // The check, never printed: the months still owed give the footer's figure to the cent.
  const sum = owing.reduce((s, r) => s + toCents(r.owed), 0);
  if (totalCents < 0 || sum !== totalCents) return { status: "error", reason: "mismatch" };

  const notInSum: LaborUnpaidNote[] = [];
  for (const r of rows) {
    const label = monthLabel(r.month);
    if (toCents(r.overpaid) > 0) notInSum.push({ kind: "overpaid", month: r.month, label, amount: r.overpaid });
    // A month with nothing earned and nothing paid is not in block 1: it is not named either.
    else if (toCents(r.owed) === 0 && (toCents(r.earned) !== 0 || toCents(r.paid) !== 0)) {
      notInSum.push({ kind: "paidInFull", month: r.month, label });
    }
  }

  return {
    status: "ready",
    parts: owing.map((r) => ({ month: r.month, label: monthLabel(r.month), owed: r.owed, isCurrent: r.month === running })),
    total: totals.owed,
    asOf,
    notInSum,
  };
}
