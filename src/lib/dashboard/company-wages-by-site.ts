/**
 * "Lương chưa trả" by site and month on "Tổng quan công ty" (S3-WEB-17,
 * sprint-3 po.md §17.5 item 6, PO W6-16 (2)), drawn in
 * sprint-4/design/company-overview/company-1280.
 *
 * Everything shown is served by GET /companies/<id>/overview: the company's
 * months from `totals.labor_unpaid.by_month`, each site's total and months
 * from `sites[].labor_unpaid`. Nothing is added up for the page: the sums
 * below only check the server (a site's months against its total, the sites
 * of a month against the company's month), and an answer that does not add
 * up gives the error state, never a guess (§17.2 rule 8).
 *
 * "Thợ chờ lương nhiều nhất" (PO W6-14, W7-3) is the served
 * `totals.labor_unpaid.workers` as it comes (largest first, one row per
 * person over his sites and months, never set off) with `worker_count`; the
 * rows are only checked against the total to the cent and their sites against
 * `sites[]`. No list while `totals` is withheld or the field is not served.
 */

import { overviewCents, type OverviewAmount } from "./company-overview";

export interface WagesSiteMonth {
  /** "YYYY-MM". */
  month: string;
  /** The site's debt of that month; "0.00" when the server lists no debt for it. */
  amount: OverviewAmount;
}

export interface WagesSiteRow {
  id: string;
  /** As stored. */
  name: string;
  total: OverviewAmount;
  /** One entry per month of the company, oldest first (the drawing prints "tháng 12: 0,00 €"). */
  months: WagesSiteMonth[];
}

export interface OwedWorkerRow {
  /** The server's key: one person, or one worker row without a person. */
  key: string;
  name: string;
  /** Names of the sites where he is still owed, in the order of `sites[]`. */
  sites: string[];
  /** "YYYY-MM", oldest first. */
  months: string[];
  amount: OverviewAmount;
}

export type WagesBySiteModel =
  | {
      status: "ready";
      /** "Thợ chờ lương nhiều nhất": every worker still owed as served, and the count of all; null while `totals` is withheld or not served. */
      workers: { rows: OwedWorkerRow[]; count: number } | null;
      /** The company's months with a debt, oldest first; null while a site is missing (no total anywhere). */
      months: { month: string; amount: OverviewAmount }[] | null;
      /** Sites with a debt, largest first, then by name. */
      rows: WagesSiteRow[];
      /** Sites the server could not read: named, never counted as 0. */
      failed: { id: string; name: string }[];
    }
  | { status: "error" };

const ZERO: OverviewAmount = { text: "0.00", cents: 0 };

class Unreadable extends Error {}

function amount(value: unknown): OverviewAmount {
  const cents = overviewCents(value);
  if (cents === null) throw new Unreadable();
  return { text: value as string, cents };
}

function byMonth(value: unknown): { month: string; amount: OverviewAmount }[] {
  if (!Array.isArray(value)) throw new Unreadable();
  return value.map((m) => {
    const row = (m ?? {}) as Record<string, unknown>;
    if (typeof row.month !== "string" || !/^\d{4}-\d{2}$/.test(row.month)) throw new Unreadable();
    return { month: row.month, amount: amount(row.amount) };
  });
}

/**
 * The served workers still owed. Absent field: no list (an older server).
 * Checks only: the rows are `worker_count`, add up to the total to the cent,
 * and every site id is a site of the answer.
 */
function owedWorkers(lu: Record<string, unknown>, total: OverviewAmount, sites: Record<string, unknown>[]): { rows: OwedWorkerRow[]; count: number } | null {
  if (lu.workers === undefined && lu.worker_count === undefined) return null;
  if (!Array.isArray(lu.workers) || typeof lu.worker_count !== "number") throw new Unreadable();
  const names = new Map(sites.map((s) => [s.id as string, s.name as string]));
  const rows = lu.workers.map((raw): OwedWorkerRow => {
    const w = (raw ?? {}) as Record<string, unknown>;
    if (typeof w.key !== "string" || typeof w.name !== "string" || !Array.isArray(w.site_ids) || !Array.isArray(w.months)) throw new Unreadable();
    const siteNames = w.site_ids.map((id) => {
      const name = typeof id === "string" ? names.get(id) : undefined;
      if (name === undefined) throw new Unreadable();
      return name;
    });
    if (w.months.some((m) => typeof m !== "string" || !/^\d{4}-\d{2}$/.test(m))) throw new Unreadable();
    return { key: w.key, name: w.name, sites: siteNames, months: w.months as string[], amount: amount(w.amount) };
  });
  if (rows.length !== lu.worker_count) throw new Unreadable();
  if (rows.reduce((c, r) => c + r.amount.cents, 0) !== total.cents) throw new Unreadable();
  return { rows, count: lu.worker_count };
}

export function companyWagesBySite(answer: unknown, locale = "vi"): WagesBySiteModel {
  if (!answer || typeof answer !== "object") return { status: "error" };
  const a = answer as Record<string, unknown>;
  if (!Array.isArray(a.sites)) return { status: "error" };
  try {
    const failed: { id: string; name: string }[] = [];
    const sites: { id: string; name: string; total: OverviewAmount; months: { month: string; amount: OverviewAmount }[] }[] = [];
    for (const raw of a.sites) {
      const s = (raw ?? {}) as Record<string, unknown>;
      if (typeof s.id !== "string" || typeof s.name !== "string") throw new Unreadable();
      if (s.status === "failed") {
        failed.push({ id: s.id, name: s.name });
        continue;
      }
      const lu = (s.labor_unpaid ?? {}) as Record<string, unknown>;
      const total = amount(lu.total);
      const months = byMonth(lu.by_month).filter((m) => m.amount.cents !== 0);
      // Check only: a site's months are its total.
      if (months.reduce((c, m) => c + m.amount.cents, 0) !== total.cents) throw new Unreadable();
      sites.push({ id: s.id, name: s.name, total, months });
    }

    const totals = a.totals && typeof a.totals === "object" ? (a.totals as Record<string, unknown>) : null;
    let companyMonths: { month: string; amount: OverviewAmount }[] | null = null;
    let workers: { rows: OwedWorkerRow[]; count: number } | null = null;
    if (failed.length === 0) {
      if (!totals) throw new Unreadable();
      const lu = (totals.labor_unpaid ?? {}) as Record<string, unknown>;
      const total = amount(lu.total);
      companyMonths = byMonth(lu.by_month).filter((m) => m.amount.cents !== 0);
      // Check only: the sites of each month are the company's month, the months its total.
      for (const m of companyMonths) {
        const sum = sites.reduce((c, s) => c + (s.months.find((x) => x.month === m.month)?.amount.cents ?? 0), 0);
        if (sum !== m.amount.cents) throw new Unreadable();
      }
      if (companyMonths.reduce((c, m) => c + m.amount.cents, 0) !== total.cents) throw new Unreadable();
      if (sites.some((s) => s.months.some((x) => !companyMonths!.some((m) => m.month === x.month)))) throw new Unreadable();
      workers = owedWorkers(lu, total, a.sites as Record<string, unknown>[]);
    }

    // The months each row prints: the company's, or while a site is missing
    // the months the readable sites list (no company figure then).
    const monthKeys = (companyMonths ?? sites.flatMap((s) => s.months))
      .map((m) => m.month)
      .filter((m, i, all) => all.indexOf(m) === i)
      .sort();
    const collator = new Intl.Collator(locale);
    const rows: WagesSiteRow[] = sites
      .filter((s) => s.total.cents > 0)
      .map((s) => ({
        id: s.id,
        name: s.name,
        total: s.total,
        months: monthKeys.map((month) => ({ month, amount: s.months.find((x) => x.month === month)?.amount ?? ZERO })),
      }))
      .sort((x, y) => y.total.cents - x.total.cents || collator.compare(x.name, y.name));

    return {
      status: "ready",
      workers,
      months: companyMonths ? [...companyMonths].sort((x, y) => x.month.localeCompare(y.month)) : null,
      rows,
      failed,
    };
  } catch (e) {
    if (e instanceof Unreadable) return { status: "error" };
    throw e;
  }
}
