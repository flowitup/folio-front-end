/**
 * Parts of "Còn lại để chi" on the site hero, for the explainer "Số này tính
 * thế nào" (S3-WEB-20 part 2, po.md §17.8):
 *
 *   Ngân sách − Đã chi (mọi khoản, cả tiền cá nhân) = Còn lại để chi
 *
 * and what "Đã chi" is made of, purse by purse. Every amount comes from the
 * figures the hero already shows (its BudgetMetrics) and the purse figures of
 * the same answer; nothing is added up again from rows. A part that is absent,
 * or parts that do not give the figure to the cent, give the error state:
 * never an equation with a gap. No budget: no explainer at all (§17.2 rule 8:
 * "Chưa có ngân sách", no percent, no meter, no (i)).
 */
import type { BudgetMetrics } from "@/lib/dashboard/overview-metrics";

export interface PurseSpend {
  total: number;
  count: number;
}

export interface SiteRemainingInput {
  budget: Pick<BudgetMetrics, "usesBudget" | "denominator" | "spent" | "left">;
  /**
   * "Đã chi" by purse, as counted in the budget's spend: the company purse
   * without cash advances, the personal purse, and the expenses in no purse.
   */
  purses: { company: PurseSpend | null; personal: PurseSpend | null; unassigned: PurseSpend | null };
  /** Cash advanced from the company purse ("tiền mặt ứng trước"): not an expense. */
  cashAdvanced: number | null;
  /** "Lương chưa trả" of the site, when the caller may see it; null hides the line. */
  laborUnpaid: number | null;
}

export interface SiteRemainingParts {
  budgetCents: number;
  spentCents: number;
  /** = the hero's figure, in cents. Negative when over the budget. */
  resultCents: number;
  overBudget: boolean;
  company: { cents: number; count: number };
  personal: { cents: number; count: number };
  unassigned: { cents: number; count: number };
  /** The company purse tile's "Đã chi": company spend + cash advanced. Null without the advance figure. */
  companyTileSpentCents: number | null;
  cashAdvancedCents: number | null;
  laborUnpaidCents: number | null;
}

export type SiteRemainingModel =
  | { status: "none" }
  | { status: "ready"; parts: SiteRemainingParts }
  | { status: "error"; reason: "missing" | "mismatch" };

const cents = (n: number) => Math.round(n * 100);

/**
 * One row of the invoice-list meta `spent_by_purse_and_type` (S3-BE-11 wave 2,
 * contract of the Tech Lead's review, wave 1): what was spent through one purse
 * on one expense type, and how many expenses. The rows of a purse add up to
 * `company_spent_total`, `personal_spent_total` and the site's spend in no
 * purse; all rows add up to the site's "Đã chi".
 */
export interface SpentByPurseAndTypeRow {
  purse: "company" | "personal" | "none";
  type: string;
  /** Euros, as a number or as the server's two-decimal string ("87678.50"). */
  total: number | string;
  count: number;
}

const PURSE_KEY = { company: "company", personal: "personal", none: "unassigned" } as const;

function amountCents(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? cents(value) : null;
  if (typeof value === "string" && /^-?\d+(\.\d{1,2})?$/.test(value.trim())) return cents(Number(value));
  return null;
}

/**
 * "Đã chi" by purse, read from the server's rows: each purse adds its rows'
 * stored cents and counts (po §17.2 rule 3). Absent field (an API from before
 * wave 2) or one unreadable row: every purse null, so the explainer shows its
 * error state and never a breakdown that is partly guessed. A purse with no row
 * spent nothing: 0,00 € · 0 khoản.
 */
export function pursesFromSpentByPurseAndType(rows: unknown): SiteRemainingInput["purses"] {
  const none = { company: null, personal: null, unassigned: null };
  if (!Array.isArray(rows)) return none;
  const acc = {
    company: { cents: 0, count: 0 },
    personal: { cents: 0, count: 0 },
    unassigned: { cents: 0, count: 0 },
  };
  for (const row of rows as Partial<SpentByPurseAndTypeRow>[]) {
    const key = row && typeof row.purse === "string" ? PURSE_KEY[row.purse as keyof typeof PURSE_KEY] : undefined;
    const c = row ? amountCents(row.total) : null;
    if (!key || c === null || typeof row.count !== "number" || !Number.isInteger(row.count) || row.count < 0) return none;
    acc[key].cents += c;
    acc[key].count += row.count;
  }
  const out = (p: { cents: number; count: number }): PurseSpend => ({ total: p.cents / 100, count: p.count });
  return { company: out(acc.company), personal: out(acc.personal), unassigned: out(acc.unassigned) };
}

export function buildSiteRemainingExplainer(input: SiteRemainingInput): SiteRemainingModel {
  const { budget, purses } = input;
  if (!budget.usesBudget) return { status: "none" };
  const { company, personal, unassigned } = purses;
  if (!company || !personal || !unassigned) return { status: "error", reason: "missing" };

  const budgetCents = cents(budget.denominator);
  const spentCents = cents(budget.spent);
  const resultCents = cents(budget.left);
  // The equation must give the hero's figure to the cent…
  if (budgetCents - spentCents !== resultCents) return { status: "error", reason: "mismatch" };
  // …and the purses must give "Đã chi" to the cent, or the breakdown would lie.
  if (cents(company.total) + cents(personal.total) + cents(unassigned.total) !== spentCents) {
    return { status: "error", reason: "mismatch" };
  }

  const cashAdvancedCents = typeof input.cashAdvanced === "number" ? cents(input.cashAdvanced) : null;
  return {
    status: "ready",
    parts: {
      budgetCents,
      spentCents,
      resultCents,
      overBudget: resultCents < 0,
      company: { cents: cents(company.total), count: company.count },
      personal: { cents: cents(personal.total), count: personal.count },
      unassigned: { cents: cents(unassigned.total), count: unassigned.count },
      companyTileSpentCents: cashAdvancedCents === null ? null : cents(company.total) + cashAdvancedCents,
      cashAdvancedCents,
      laborUnpaidCents: typeof input.laborUnpaid === "number" ? cents(input.laborUnpaid) : null,
    },
  };
}
