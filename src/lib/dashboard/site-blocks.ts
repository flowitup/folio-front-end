/**
 * S3-WEB-18 block 1, "Lương theo tháng" (sprint-3/po.md §17.6; drawing
 * sprint-4/design/site-blocks/, gate changes PO 2a and TL C3).
 *
 * Reads the month table of `GET /projects/<id>/labor-owed-workers` (C3,
 * back end `2e1123e`): `by_month[]` (earned, paid, owed, overpaid per
 * service month, every worker the caller may see, oldest first) and
 * `totals`. Every amount shown is one of the server's strings: no figure is
 * made by subtracting another (§17.2 rule 3). Earned − paid is compared in
 * cents only to decide whether the "why" sentence is needed; it is never
 * printed.
 */
import { api } from "@/lib/api/http";
import { fetchLaborMonthClosures } from "@/lib/api/labor";

/** One service month of the site (amounts: strings with 2 decimals). */
export interface LaborByMonthRow {
  /** "YYYY-MM". */
  month: string;
  earned: string;
  paid: string;
  owed: string;
  overpaid: string;
}

export interface LaborMonthTotals {
  earned: string;
  paid: string;
  owed: string;
  overpaid: string;
}

/** The part of the owed-workers answer block 1 reads. */
export interface LaborByMonthResponse {
  as_of: string;
  by_month?: LaborByMonthRow[];
  totals?: LaborMonthTotals;
  total_owed: string;
}

export async function fetchLaborByMonth(projectId: string): Promise<LaborByMonthResponse> {
  return api.get<LaborByMonthResponse>(`/projects/${encodeURIComponent(projectId)}/labor-owed-workers`);
}

/** The months closed on this site ("YYYY-MM"). */
export async function fetchClosedMonths(projectId: string): Promise<string[]> {
  const closures = await fetchLaborMonthClosures(projectId);
  return closures.filter((c) => c.closed_at !== null).map((c) => c.month);
}

/** "25212.50" → 2521250. Server strings only; anything else is NaN. */
export function toCents(amount: string): number {
  const m = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(amount.trim());
  if (!m) return Number.NaN;
  const cents = Number(m[2]) * 100 + Number((m[3] ?? "0").padEnd(2, "0"));
  return m[1] ? -cents : cents;
}

/** "2026-09" → "09/2026" (format C6 for a month). */
export function monthLabel(month: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(month);
  return m ? `${m[2]}/${m[1]}` : month;
}

export type WagesMonthState = "paid" | "owed";

export interface WagesMonthView extends LaborByMonthRow {
  label: string;
  state: WagesMonthState;
  /** Money paid beyond what was earned that month (never set off elsewhere). */
  hasOverpaid: boolean;
  /** The month of `as_of`: its line ends with "đến {date}". */
  isCurrent: boolean;
  closed: boolean;
  /** Bar widths in % of the longest month (earned + overpaid); drawing only, never printed. */
  bar: { earned: number; paid: number; overpaid: number };
}

export interface WagesBlockView {
  months: WagesMonthView[];
  /** First month and the as_of day, for the line under the title. */
  firstLabel: string | null;
  asOf: string;
  totals: LaborMonthTotals;
  /** Months with money paid beyond the month's wages, oldest first. */
  overpaidMonths: { label: string; amount: string }[];
  /** True when earned − paid differs from what is owed: the sentence says why. */
  needsWhy: boolean;
}

/**
 * Builds block 1 from the server's answer. Months with nothing earned and
 * nothing paid are left out; the order stays the server's (oldest first).
 * Returns null when the answer has no month table (a server without C3).
 */
export function buildWagesBlock(
  data: LaborByMonthResponse,
  closedMonths: readonly string[] = []
): WagesBlockView | null {
  if (!data.by_month || !data.totals) return null;
  const rows = data.by_month.filter((r) => toCents(r.earned) !== 0 || toCents(r.paid) !== 0);
  // The longest bar is earned + overpaid (paid never goes past it).
  const scale = Math.max(1, ...rows.map((r) => Math.max(0, toCents(r.earned)) + Math.max(0, toCents(r.overpaid))));
  const currentMonth = data.as_of.slice(0, 7);
  const pct = (cents: number) => Math.round((Math.max(0, cents) / scale) * 10000) / 100;
  const months = rows.map<WagesMonthView>((r) => {
    const earned = toCents(r.earned);
    const overpaid = toCents(r.overpaid);
    return {
      ...r,
      label: monthLabel(r.month),
      state: toCents(r.owed) > 0 ? "owed" : "paid",
      hasOverpaid: overpaid > 0,
      isCurrent: r.month === currentMonth,
      closed: closedMonths.includes(r.month),
      // The paid fill is the part of this month's wages that was paid (earned − owed),
      // so a worker's overpayment never hides another worker's debt in the bar.
      bar: { earned: pct(earned), paid: pct(Math.min(earned, Math.max(0, earned - toCents(r.owed)))), overpaid: pct(overpaid) },
    };
  });
  const t = data.totals;
  return {
    months,
    firstLabel: months[0]?.label ?? null,
    asOf: data.as_of,
    totals: t,
    overpaidMonths: months.filter((m) => m.hasOverpaid).map((m) => ({ label: m.label, amount: m.overpaid })),
    needsWhy: toCents(t.earned) - toCents(t.paid) !== toCents(t.owed),
  };
}
