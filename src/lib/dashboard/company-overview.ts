/**
 * The company view of the Overview: every project of one company rolled up,
 * plus what needs attention. Pure helpers, so the page stays presentational.
 *
 * Money comes from the projects list (the same fields the project cards use,
 * see lib/projects/company-summary); labor from the per-project labor
 * endpoints (see lib/projects/company-labor). Money is all-time, labor is for
 * the picked month.
 */

import type { Project } from "@/types/project";
import { summaryRow, summarize, type SummaryRow, type SummaryTotals } from "@/lib/projects/company-summary";
import type { CompanyLabor } from "@/lib/projects/company-labor";
import { formatEURExact } from "@/lib/utils/formatters";

/** Share of the budget spent from which a project is flagged "almost out". */
export const NEAR_BUDGET_PCT = 90;

export type ProjectStatus = "over" | "near" | "ok" | "noBudget" | "hidden";

export interface CompanyProjectCard {
  row: SummaryRow;
  status: ProjectStatus;
  /** Days and wages still owed in the picked month (0 when none). */
  days: number;
  owed: number;
}

export type Attention =
  | { kind: "over"; projectId: string; name: string; amount: number; pct: number }
  | { kind: "near"; projectId: string; name: string; amount: number; pct: number }
  | { kind: "wagesOwed"; amount: number; workerCount: number }
  | { kind: "unassignedPay"; amount: number };

export function projectStatus(row: SummaryRow): ProjectStatus {
  if (row.spent === null) return "hidden";
  if (row.budget === null || row.usedPct === null) return "noBudget";
  if (row.isOver) return "over";
  if (row.usedPct >= NEAR_BUDGET_PCT) return "near";
  return "ok";
}

const RANK: Record<ProjectStatus, number> = { over: 0, near: 1, ok: 2, noBudget: 3, hidden: 4 };

/**
 * Cards ordered by what needs attention: overspent, almost out, then the rest;
 * within a group, the most wages owed first, then by name.
 */
export function companyProjectCards(
  projects: readonly Project[],
  labor: CompanyLabor | null,
  nameOf: (p: Project) => string,
): CompanyProjectCard[] {
  const byId = new Map((labor?.projects ?? []).map((p) => [p.id, p]));
  return projects
    .map((p) => {
      const row = summaryRow(p);
      const l = byId.get(p.id);
      return { row, status: projectStatus(row), days: l?.days ?? 0, owed: l?.owed ?? 0 };
    })
    .sort(
      (a, b) =>
        RANK[a.status] - RANK[b.status] ||
        b.owed - a.owed ||
        nameOf(a.row.project).localeCompare(nameOf(b.row.project)),
    );
}

export function companyTotals(cards: readonly CompanyProjectCard[]): SummaryTotals {
  return summarize(cards.map((c) => c.row));
}

export function attentionItems(
  cards: readonly CompanyProjectCard[],
  labor: CompanyLabor | null,
  nameOf: (p: Project) => string,
): Attention[] {
  const items: Attention[] = [];
  for (const c of cards) {
    if (c.status !== "over" && c.status !== "near") continue;
    const remaining = c.row.remaining ?? 0;
    items.push({
      kind: c.status,
      projectId: c.row.project.id,
      name: nameOf(c.row.project),
      amount: Math.abs(remaining),
      pct: Math.round(c.row.usedPct ?? 0),
    });
  }
  if (labor && labor.totals.owed > 0) {
    items.push({
      kind: "wagesOwed",
      amount: labor.totals.owed,
      workerCount: labor.workers.filter((w) => w.owed > 0).length,
    });
  }
  if (labor && labor.totals.unassignedPaid > 0) items.push({ kind: "unassignedPay", amount: labor.totals.unassignedPaid });
  return items;
}

/** Paid to workers in the month: what settles wages (payments with no worker excluded). */
export function workerPaid(labor: CompanyLabor): number {
  return Math.round((labor.totals.paid - labor.totals.unassignedPaid) * 100) / 100;
}

const ymKey = (y: number, m: number) => `${y}-${String(m).padStart(2, "0")}`;

/**
 * Months the picker offers, most recent first: every month from the earliest
 * of (a month with attendance or payments, a project's creation month) up to
 * `thisMonth` (or a later month with data), with no gaps — a month without
 * attendance can still be picked and shows zeros.
 *
 * @param dataMonths "YYYY-MM" months with attendance or payments.
 * @param projectStartMonths "YYYY-MM" creation months of the projects (blank ones ignored).
 * @param thisMonth "YYYY-MM" of today, Paris calendar.
 */
export function pickerMonths(
  dataMonths: readonly string[],
  projectStartMonths: readonly string[],
  thisMonth: string,
): string[] {
  const valid = [...dataMonths, ...projectStartMonths].filter((m) => /^\d{4}-\d{2}$/.test(m));
  const first = valid.reduce((min, m) => (m < min ? m : min), thisMonth);
  const last = valid.reduce((max, m) => (m > max ? m : max), thisMonth);
  const out: string[] = [];
  let [y, mo] = first.split("-").map(Number);
  // Bounded: fifty years of months at most, whatever the data says.
  for (let i = 0; i < 600; i += 1) {
    const key = ymKey(y, mo);
    out.push(key);
    if (key >= last) break;
    mo += 1;
    if (mo > 12) {
      mo = 1;
      y += 1;
    }
  }
  return out.reverse();
}

/** Two-letter avatar from a person's name: first and last word ("Nguyễn Văn Ân" → "NÂ"). */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  const first = words[0][0] ?? "";
  const last = words.length > 1 ? (words[words.length - 1][0] ?? "") : "";
  return (first + last).toUpperCase();
}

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
