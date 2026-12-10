/**
 * S3-WEB-19, "Lương: từ chấm công đến đã trả" of one site (sprint-3/po.md
 * §17.7 row 3; drawing sprint-4/design/diagrams/wages-1280 and
 * wages-list-390; po.md §11.3 rulings 10 and 27).
 *
 * The strip shows the last finished month (the latest month of the table
 * before the month of the server's `as_of`): days worked and the workers of
 * that month (`labor-monthly-summary`), the days still waiting for
 * validation (the server's `total` of `labor-entries?status=pending` over
 * that month), what was earned, paid and is still owed (`by_month` of
 * `labor-owed-workers`), and whether the month is closed. The table is
 * block 1's ("its table equals block 1", §17.7): the same months, the same
 * served totals, the same sentence when earned − paid differs from the debt.
 *
 * Served fields only: every amount is one of the server's strings and every
 * count is one the server sends (a `total`, or the length of the month's
 * per-worker breakdown). Nothing is added up in the browser: the drawn
 * "11 lần trả" has no served count (the payments summary counts per worker
 * only), so the step says "tháng 11" alone until the server sends one.
 */
import { buildWagesBlock, monthLabel, toCents, type LaborByMonthResponse, type WagesBlockView } from "@/lib/dashboard/site-blocks";
import type { LaborMonthlySummaryResponse } from "@/types/labor";

/** The served `total` of pending entries per month ("YYYY-MM" → count, null when not read). */
export type PendingByMonth = Readonly<Record<string, number | null>>;

export interface WagesStrip {
  /** "YYYY-MM" of the last finished month. */
  month: string;
  /** 1-12, for "Lương tháng {n}" and "tháng {n} …". */
  monthNumber: number;
  /** "11/2026". */
  label: string;
  /** Days worked that month (`total_days`), null when the month has no row in the summary. */
  days: number | null;
  /** Workers of that month's breakdown, null with no row. */
  workers: number | null;
  /** Days waiting for validation that month (served total), null when unknown. */
  pendingDays: number | null;
  earned: string;
  paid: string;
  owed: string;
  closed: boolean;
}

export type WagesDiagramModel =
  | { status: "ok"; table: WagesBlockView; strip: WagesStrip | null; currentPending: number | null }
  | { status: "empty" }
  | { status: "invalid" };

const isCount = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0;
const isDays = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n >= 0;

/** The latest month of the table before the month of `as_of` (the last finished month), else null. */
function lastFinished(months: readonly { month: string }[], asOf: string): string | null {
  const current = asOf.slice(0, 7);
  const finished = months.filter((m) => m.month < current);
  return finished.length > 0 ? finished[finished.length - 1].month : null;
}

export function buildWagesDiagram(input: {
  owed: LaborByMonthResponse;
  monthly: LaborMonthlySummaryResponse;
  closedMonths: readonly string[];
  pending: PendingByMonth;
}): WagesDiagramModel {
  const { owed, monthly, closedMonths, pending } = input;
  if (!owed || typeof owed.as_of !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(owed.as_of)) return { status: "invalid" };
  const table = buildWagesBlock(owed, closedMonths);
  if (table === null) return { status: "invalid" };
  const amounts = [
    ...table.months.flatMap((m) => [m.earned, m.paid, m.owed, m.overpaid]),
    table.totals.earned,
    table.totals.paid,
    table.totals.owed,
    table.totals.overpaid,
  ];
  if (amounts.some((a) => typeof a !== "string" || Number.isNaN(toCents(a)))) return { status: "invalid" };
  if (table.months.length === 0) return { status: "empty" };

  const stripMonth = lastFinished(table.months, owed.as_of);
  let strip: WagesStrip | null = null;
  if (stripMonth !== null) {
    const row = table.months.find((m) => m.month === stripMonth)!;
    const [y, mo] = stripMonth.split("-").map(Number);
    const summary = (monthly?.rows ?? []).find((r) => r.year === y && r.month === mo) ?? null;
    const days = summary && isDays(summary.total_days) ? summary.total_days : null;
    const workers = summary && Array.isArray(summary.workers) ? summary.workers.length : null;
    const p = pending[stripMonth];
    strip = {
      month: stripMonth,
      monthNumber: mo,
      label: monthLabel(stripMonth),
      days,
      workers,
      pendingDays: isCount(p) ? p : null,
      earned: row.earned,
      paid: row.paid,
      owed: row.owed,
      closed: row.closed,
    };
  }
  const cp = pending[owed.as_of.slice(0, 7)];
  return { status: "ok", table, strip, currentPending: isCount(cp) ? cp : null };
}
