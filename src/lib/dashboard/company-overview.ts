/**
 * "Tổng quan công ty" (S3-WEB-17, option A): the tiles from the company route
 * `GET /companies/<id>/overview` (S3-BE-11), read and checked here so the
 * page stays presentational. The helpers of the page before option A (cards,
 * totals, attention rail, month picker, the wages list's initials) left with
 * the blocks that used them (sprint-3 po.md §17.5, PO W6-16).
 */

import { formatEURExact } from "@/lib/utils/formatters";

/** Share of the budget spent from which a project is flagged "almost out". */
export const NEAR_BUDGET_PCT = 90;

// ---------------------------------------------------------------------------
// S3-WEB-17 option A: the tiles of "Tổng quan công ty" from the company route
// `GET /companies/<id>/overview` (S3-BE-11). Every figure is the server's
// two-decimal string, kept as the text to show (formatMoney reads it exactly)
// and checked in cents. Nothing is added up here except to check the server:
// the two "chờ hoàn" stay two rows, the purses are never netted (§17.2).
// ---------------------------------------------------------------------------

/** A server amount: the string to show and its cents. */
export interface OverviewAmount {
  text: string;
  cents: number;
}

export interface OverviewCountedAmount extends OverviewAmount {
  count: number;
}

/** One side of a purse in "Số dư các quỹ": how much, on how many sites. */
export interface FundSide {
  amount: OverviewAmount;
  sites: number;
}

export interface CompanyTiles {
  hero: {
    remaining: OverviewAmount;
    /** Spent on every site (the tiles' "Đã chi" of the whole company). */
    spent: OverviewAmount;
    /** Spent on the sites that have a budget: the hero's line (W3-1); equal to `spent` when all have one. */
    spentOnBudgeted: OverviewAmount;
    budget: OverviewAmount;
    /** null when no site has a budget (no percent, no meter: rule 8). */
    usedPct: number | null;
    /** n: every site of the company. */
    sites: number;
    /** b: the sites with a budget. */
    budgetedSites: number;
    /** k = n − b, from the server's two integers (W3-1c); never an amount. */
    unbudgetedSites: number;
    personal: OverviewAmount;
    personalSites: number;
  };
  /** Q1: above and below zero apart, the four rows always (a side on no site is 0 sites, 0,00 €). */
  funds: {
    company: { above: FundSide; below: FundSide };
    personal: { above: FundSide; below: FundSide };
  };
  labor: { months: { month: string; amount: OverviewAmount }[]; total: OverviewAmount };
  clientOwed: { overdue: OverviewCountedAmount; notDue: OverviewCountedAmount; total: OverviewAmount };
  /** Two rows, never one sum. */
  refunds: {
    company: OverviewCountedAmount & { sites: number };
    bank: OverviewCountedAmount & { sites: number };
  };
}

export type CompanyTilesModel =
  | { status: "ready"; tiles: CompanyTiles }
  /** Some site could not be computed: no total anywhere ("Chưa đủ số: thiếu N công trình"). */
  | { status: "partial"; missing: number }
  /** An answer that cannot be read or does not add up: "Không tải được", never a guess. */
  | { status: "error" };

/** "451572.99" → 45157299 cents; anything but a two-decimal string → null. */
export function overviewCents(value: unknown): number | null {
  if (typeof value !== "string" || !/^-?\d+\.\d{2}$/.test(value)) return null;
  const negative = value.startsWith("-");
  const [int, dec] = value.replace("-", "").split(".");
  const cents = Number(int) * 100 + Number(dec);
  return negative ? -cents : cents;
}

const isCount = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0;

class Unreadable extends Error {}

function amount(value: unknown): OverviewAmount {
  const cents = overviewCents(value);
  if (cents === null) throw new Unreadable();
  return { text: value as string, cents };
}

function counted(value: unknown, key: "count" | "site_count" = "count"): OverviewCountedAmount {
  const v = (value ?? {}) as Record<string, unknown>;
  if (!isCount(v[key])) throw new Unreadable();
  return { ...amount(v.total), count: v[key] as number };
}

function fundSide(value: unknown, sign: 1 | -1): FundSide {
  const side = counted(value, "site_count");
  if (sign * side.cents < 0) throw new Unreadable();
  if (side.count === 0 && side.cents !== 0) throw new Unreadable();
  return { amount: { text: side.text, cents: side.cents }, sites: side.count };
}

/**
 * The tiles of the company page from the overview answer. A failed site (or a
 * `totals` of null) gives "partial": the page shows no total until all sites
 * load (§17.2 rule 8). An unreadable figure, or figures the server should
 * make add up and do not (months vs "Cộng", overdue + not due vs all,
 * budget − spent vs remaining), give "error".
 */
export function companyTiles(answer: unknown): CompanyTilesModel {
  if (!answer || typeof answer !== "object") return { status: "error" };
  const a = answer as Record<string, unknown>;
  const failed = Array.isArray(a.failed_sites) ? a.failed_sites.length : 0;
  if (failed > 0) return { status: "partial", missing: failed };
  if (!a.totals || typeof a.totals !== "object") return { status: "error" };
  const t = a.totals as Record<string, Record<string, unknown>>;
  try {
    const budget = t.budget ?? {};
    const remaining = amount(budget.remaining);
    const spent = amount(budget.spent);
    const spentOnBudgeted = amount(budget.spent_on_budgeted);
    const total = amount(budget.total);
    if (!isCount(budget.site_count) || !isCount(budget.budgeted_site_count)) return { status: "error" };
    const sites = budget.site_count;
    const budgetedSites = budget.budgeted_site_count;
    if (budgetedSites > sites) return { status: "error" };
    // The server's own rule (S3-BE-11 C1): remaining = total − spent on the budgeted sites.
    if (budgetedSites > 0) {
      if (total.cents - spentOnBudgeted.cents !== remaining.cents) return { status: "error" };
      if (typeof budget.used_pct !== "number") return { status: "error" };
    }
    const personal = counted(t.personal_spent, "site_count");

    const labor = t.labor_unpaid ?? {};
    const months = Array.isArray(labor.by_month) ? labor.by_month : null;
    if (!months) return { status: "error" };
    const laborMonths = months.map((m: { month?: unknown; amount?: unknown }) => {
      if (typeof m?.month !== "string" || !/^\d{4}-\d{2}$/.test(m.month)) throw new Unreadable();
      return { month: m.month, amount: amount(m.amount) };
    });
    const laborTotal = amount(labor.total);
    if (laborMonths.reduce((s, m) => s + m.amount.cents, 0) !== laborTotal.cents) return { status: "error" };

    const owed = t.client_owed ?? {};
    const overdue = counted(owed.overdue);
    const notDue = counted(owed.not_due);
    const owedAll = counted(owed.all);
    if (overdue.cents + notDue.cents !== owedAll.cents || overdue.count + notDue.count !== owedAll.count) {
      return { status: "error" };
    }

    const refunds = t.refunds ?? {};
    const refundRow = (v: unknown) => {
      const row = counted(v);
      const sites = (v as Record<string, unknown>).site_count;
      if (!isCount(sites)) throw new Unreadable();
      return { ...row, sites };
    };

    const funds = (t.fund_balances ?? {}) as Record<string, Record<string, unknown> | undefined>;
    const purse = (key: "company_purse" | "personal_purse") => ({
      above: fundSide(funds[key]?.above_zero, 1),
      below: fundSide(funds[key]?.below_zero, -1),
    });

    return {
      status: "ready",
      tiles: {
        hero: {
          remaining,
          spent,
          spentOnBudgeted,
          budget: total,
          usedPct: budgetedSites > 0 ? (budget.used_pct as number) : null,
          sites,
          budgetedSites,
          unbudgetedSites: sites - budgetedSites,
          personal: { text: personal.text, cents: personal.cents },
          personalSites: personal.count,
        },
        funds: { company: purse("company_purse"), personal: purse("personal_purse") },
        labor: { months: laborMonths, total: laborTotal },
        clientOwed: { overdue, notDue, total: { text: owedAll.text, cents: owedAll.cents } },
        refunds: { company: refundRow(refunds.company_owes), bank: refundRow(refunds.bank_owes) },
      },
    };
  } catch (e) {
    if (e instanceof Unreadable) return { status: "error" };
    throw e;
  }
}

/**
 * A side of "Số dư các quỹ", as the Q1 tile writes it: "+64 375,53 €" above
 * zero (U+002B), "−94 906,68 €" below (the minus of formatEURExact). The
 * table's total cell writes the same four strings, "+" included (gate 1a).
 */
export function fundSideText(side: FundSide, where: "above" | "below"): string {
  const text = formatEURExact(side.amount.text);
  // "+" only on an amount above zero; a side on no site reads 0,00 € without a sign.
  return where === "above" && side.amount.cents > 0 ? `+${text}` : text;
}
