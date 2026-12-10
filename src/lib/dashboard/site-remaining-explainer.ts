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
import type { SpentByPurse } from "@/lib/api/invoice-api";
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
  /**
   * The company purse tile's own "Đã chi", as the tile prints it (`buildPurseViews`).
   * The explainer quotes it and never adds the cash advance to the purse a
   * second time (TL should-fix 2 of 22:30Z: one sum, one place). Null: no line.
   */
  companyTileSpent: number | null;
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
  /** The company purse tile's "Đã chi", quoted from the tile. Null without the tile's figure. */
  companyTileSpentCents: number | null;
  cashAdvancedCents: number | null;
  laborUnpaidCents: number | null;
}

export type SiteRemainingModel =
  | { status: "none" }
  | { status: "ready"; parts: SiteRemainingParts }
  | { status: "error"; reason: "missing" | "mismatch" };

const cents = (n: number) => Math.round(n * 100);

/** Euros as a number or as a two-decimal string ("87678.50"), in cents; anything else is unreadable. */
function amountCents(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? cents(value) : null;
  if (typeof value === "string" && /^-?\d+(\.\d{1,2})?$/.test(value.trim())) return cents(Number(value));
  return null;
}

function readPurse(value: unknown): PurseSpend | null {
  if (!value || typeof value !== "object") return null;
  const { total, count } = value as Partial<SpentByPurse>;
  const c = amountCents(total);
  if (c === null || typeof count !== "number" || !Number.isInteger(count) || count < 0) return null;
  return { total: c / 100, count };
}

/**
 * "Đã chi" by purse, read from the server's `spent_by_purse_and_type`: each
 * purse's own total and count, as stored (po §17.2 rule 3). Absent field (an
 * API from before `cf816d4`), a purse missing or one unreadable total or
 * count: every purse null, so the explainer shows its error state and never
 * a breakdown that is partly guessed.
 */
export function pursesFromSpentByPurseAndType(field: unknown): SiteRemainingInput["purses"] {
  const none = { company: null, personal: null, unassigned: null };
  if (!field || typeof field !== "object" || Array.isArray(field)) return none;
  const f = field as Record<string, unknown>;
  const company = readPurse(f.company);
  const personal = readPurse(f.personal);
  const unassigned = readPurse(f.unassigned);
  if (!company || !personal || !unassigned) return none;
  return { company, personal, unassigned };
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
      companyTileSpentCents: typeof input.companyTileSpent === "number" ? cents(input.companyTileSpent) : null,
      cashAdvancedCents,
      laborUnpaidCents: typeof input.laborUnpaid === "number" ? cents(input.laborUnpaid) : null,
    },
  };
}
