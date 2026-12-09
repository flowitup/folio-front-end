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

export type WagesBySiteModel =
  | {
      status: "ready";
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
      months: companyMonths ? [...companyMonths].sort((x, y) => x.month.localeCompare(y.month)) : null,
      rows,
      failed,
    };
  } catch (e) {
    if (e instanceof Unreadable) return { status: "error" };
    throw e;
  }
}
