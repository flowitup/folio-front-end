/**
 * Parts of the company "Còn lại để chi" for the explainer "Số này tính thế nào"
 * on the company hero (S3-WEB-20 piece 2, tl-plan §8.1; PO gate 4d, po.md
 * §11.3 ruling 14 and §11.5 W3-1 for TL C12; D3 images
 * `web-explainers/con-lai-de-chi-company-1280`, `-390` and `-no-budget-1280`):
 *
 *   Ngân sách (of the b sites with a budget) − Đã chi ở b công trình đó = Còn lại để chi
 *
 * Every amount is a server string of `GET /companies/<id>/overview`:
 * `totals.budget.total` − `totals.budget.spent_on_budgeted` = `totals.budget.remaining`.
 * The table "Công trình · Ngân sách · Đã chi · Còn lại để chi" has one row per
 * site, largest "Đã chi" first, each figure the site's own `budget` strings. A
 * site without a budget keeps its place in that order and reads "Chưa có ngân
 * sách" and "không tính" (W3-1); its "Đã chi" is shown as served. The input is
 * a narrow type of its own over the answer, so this does not wait for the
 * model of WB's company page.
 *
 * Checks, never printed: total − spent_on_budgeted = remaining to the cent; the
 * rows with a budget add up to the three totals to the cent, and each of them
 * gives its own remaining; every row's "Đã chi" adds up to `totals.budget.spent`;
 * the two site counts match the rows. Else the error state, never an equation
 * with a gap. A failed site (`totals` null) is the error state too. No site
 * with a budget: no (i) at all (rule 8).
 */
import { toCents } from "@/lib/dashboard/site-blocks";

/** A site's `budget` in the overview answer; `total` and `remaining` are null when it has no budget. */
export interface OverviewSiteBudgetFigures {
  total: string | null;
  spent: string;
  remaining: string | null;
}

export interface CompanyRemainingSite {
  id: string;
  name: string;
  status: "ok" | "failed";
  budget: OverviewSiteBudgetFigures | null;
}

/** The part of `GET /companies/<id>/overview` this explainer reads. */
export interface CompanyRemainingInput {
  as_of: string;
  totals: {
    budget: {
      total: string;
      /** Every site's "Đã chi", with or without a budget. */
      spent: string;
      /** "Đã chi" of the sites with a budget: the equation's middle part. */
      spent_on_budgeted: string;
      remaining: string;
      site_count: number;
      budgeted_site_count: number;
    };
    /** The personal purse's spending inside "Đã chi", and on how many sites. */
    personal_spent?: { total: string; site_count: number } | null;
    labor_unpaid?: { total: string } | null;
  } | null;
  sites: CompanyRemainingSite[];
}

export interface CompanyRemainingRow {
  id: string;
  name: string;
  /** The site's budget as served; null: "Chưa có ngân sách". */
  budget: string | null;
  /** The site's "Đã chi" as served. */
  spent: string;
  /** As served; null without a budget: "không tính". Negative when the site is over its budget. */
  remaining: string | null;
  overBudget: boolean;
}

export type CompanyRemainingModel =
  /** No site has a budget: no (i). */
  | { status: "none" }
  | {
      status: "ready";
      /** `totals.budget.total`: "Ngân sách" (of the b sites with a budget). */
      total: string;
      /** `totals.budget.spent_on_budgeted`: "Đã chi" (ở b công trình đó). */
      spent: string;
      /** `totals.budget.remaining`, the hero's figure; negative when over the budget. */
      remaining: string;
      overBudget: boolean;
      /** `totals.budget.site_count`: the n of "9 công trình". */
      siteCount: number;
      /** b of W3-1. */
      budgetedSiteCount: number;
      /** k of W3-1: the sites "chưa có ngân sách, không tính ở đây"; 0 shows the approved words unchanged. */
      unbudgetedSiteCount: number;
      /** Largest "Đã chi" first; equal amounts keep the server's order. */
      rows: CompanyRemainingRow[];
      /**
       * "“Đã chi” có cả chi bằng tiền cá nhân {total} · {n} công trình." Only when every site has a
       * budget: the served figure counts every site, so it would not belong to "Đã chi ở b công trình
       * đó" (the no-budget drawing has no such line). Null at 0,00 € too.
       */
      personal: { total: string; siteCount: number } | null;
      /** `totals.labor_unpaid.total` for the box "Không trừ:"; null when not served. */
      laborUnpaid: string | null;
      /** The server's day, "YYYY-MM-DD". */
      asOf: string;
    }
  | { status: "error"; reason: "failed" | "missing" | "mismatch" };

const DAY = /^\d{4}-\d{2}-\d{2}$/;

const readable = (amount: unknown): amount is string =>
  typeof amount === "string" && Number.isFinite(toCents(amount));

const count = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0;

function rowOf(site: CompanyRemainingSite): CompanyRemainingRow | null {
  const b = site.budget;
  if (!b || !readable(b.spent)) return null;
  if (b.total === null && b.remaining === null) {
    return { id: site.id, name: site.name, budget: null, spent: b.spent, remaining: null, overBudget: false };
  }
  if (!readable(b.total) || !readable(b.remaining)) return null;
  return {
    id: site.id,
    name: site.name,
    budget: b.total,
    spent: b.spent,
    remaining: b.remaining,
    overBudget: toCents(b.remaining) < 0,
  };
}

export function buildCompanyRemainingExplainer(input: CompanyRemainingInput): CompanyRemainingModel {
  const { totals, sites, as_of: asOf } = input;
  if (!Array.isArray(sites)) return { status: "error", reason: "missing" };
  if (totals === null || sites.some((s) => s?.status !== "ok")) return { status: "error", reason: "failed" };

  const t = totals?.budget;
  if (
    !t ||
    ![t.total, t.spent, t.spent_on_budgeted, t.remaining].every(readable) ||
    !count(t.site_count) ||
    !count(t.budgeted_site_count) ||
    typeof asOf !== "string" ||
    !DAY.test(asOf)
  ) {
    return { status: "error", reason: "missing" };
  }
  if (t.budgeted_site_count === 0) return { status: "none" };

  const unsorted = sites.map(rowOf);
  if (unsorted.some((r) => r === null)) return { status: "error", reason: "missing" };
  const rows = (unsorted as CompanyRemainingRow[])
    .map((r, i) => ({ r, i }))
    .sort((a, b) => toCents(b.r.spent) - toCents(a.r.spent) || a.i - b.i)
    .map(({ r }) => r);

  // The checks, in cents, never printed.
  const budgeted = rows.filter((r) => r.budget !== null);
  const sum = (xs: string[]) => xs.reduce((s, x) => s + toCents(x), 0);
  const ok =
    toCents(t.total) - toCents(t.spent_on_budgeted) === toCents(t.remaining) &&
    sum(budgeted.map((r) => r.budget as string)) === toCents(t.total) &&
    sum(budgeted.map((r) => r.spent)) === toCents(t.spent_on_budgeted) &&
    sum(budgeted.map((r) => r.remaining as string)) === toCents(t.remaining) &&
    budgeted.every((r) => toCents(r.budget as string) - toCents(r.spent) === toCents(r.remaining as string)) &&
    sum(rows.map((r) => r.spent)) === toCents(t.spent) &&
    rows.length === t.site_count &&
    budgeted.length === t.budgeted_site_count;
  if (!ok) return { status: "error", reason: "mismatch" };

  const unbudgetedSiteCount = t.site_count - t.budgeted_site_count;
  const p = totals.personal_spent;
  const personal =
    unbudgetedSiteCount === 0 && p && readable(p.total) && count(p.site_count) && toCents(p.total) > 0
      ? { total: p.total, siteCount: p.site_count }
      : null;
  const labor = totals.labor_unpaid?.total;

  return {
    status: "ready",
    total: t.total,
    spent: t.spent_on_budgeted,
    remaining: t.remaining,
    overBudget: toCents(t.remaining) < 0,
    siteCount: t.site_count,
    budgetedSiteCount: t.budgeted_site_count,
    unbudgetedSiteCount,
    rows,
    personal,
    laborUnpaid: readable(labor) ? labor : null,
    asOf,
  };
}
