/**
 * Pure aggregation helpers for the dashboard "Ledger desk" overview (design
 * Canvas 3a). Framework-free — take plain `Invoice[]`/numbers, return plain
 * data the presentational components render. Kept separate from the
 * components so the money math is unit-testable without mounting React.
 *
 * Expense attribution mirrors `expense-purses-summary.tsx` (the Expense page
 * "Two purses" dataviz): a personally-paid expense the company already
 * reimbursed (status refunded, not by bank) counts as company money, and
 * `released_funds` rows are excluded from "spend" — they mark money moving
 * into the project, not a purchase.
 *
 * Spend here is NET of returns, so every overview figure reconciles with the
 * Expense page's total-expenses card and with the purse figures beside it
 * (which come from backend meta and were always net). A return is attributed
 * on two independent axes:
 *
 * - MONTH: the return's own issue month, never the refunded invoice's. This
 *   matches `groupInvoicesByMonth`, whose ledger subtotals already net a
 *   credit into the month it landed (and already go negative when a month is
 *   return-heavy). Netting into the refunded invoice's month instead would
 *   retroactively rewrite months that have already been reported.
 * - TYPE: the type of the invoice it refunds, falling back to
 *   materials_services for unlinked returns — the same rule
 *   `expense-type-breakdown.tsx` uses, and the only refund-tracked type.
 *
 * Each month point carries its own `credited`/`creditCount` alongside the net
 * total, so a chart can mark the months where a credit landed and explain a
 * dip in place rather than leaving it mysterious. A month whose returns exceed
 * its purchases has a negative total; callers floor bar heights, so it draws
 * as a baseline stub while the figure itself stays truthful.
 */
import type { Invoice, InvoiceType } from "@/types/invoice";

export type ExpenseType = Extract<InvoiceType, "labor" | "materials_services" | "others">;
export const EXPENSE_TYPES: readonly ExpenseType[] = ["labor", "materials_services", "others"];

function isSpendInvoice(inv: Invoice): boolean {
  return inv.type === "labor" || inv.type === "materials_services" || inv.type === "others";
}

function isExpenseType(t: InvoiceType | undefined): t is ExpenseType {
  return t === "labor" || t === "materials_services" || t === "others";
}

/**
 * Mirrors the BE `is_company_reimbursed` rule: the company paid a personally-
 * funded expense back, alone or with the bank (refunded_by "company", "both",
 * or legacy null). Only "bank" does not: the bank paid the person directly, so
 * the expense stays in the personal purse next to its bank refund.
 */
function isCompanyReimbursed(inv: Invoice): boolean {
  return inv.refundable_status === "refunded" && inv.refunded_by !== "bank";
}

/**
 * The company still owes this expense back: refundable or already requested,
 * or refunded by the bank alone (refunded_by "bank"), which settles only the
 * bank channel. "company", "both" and legacy null mean the company paid.
 */
export function isCompanyRefundOwed(inv: Invoice): boolean {
  return (
    inv.refundable_status === "refundable" ||
    inv.refundable_status === "refund_pending" ||
    (inv.refundable_status === "refunded" && inv.refunded_by === "bank")
  );
}

/** Mirrors the BE bucket rule: a personally-paid expense the company
 * reimbursed counts as company money. */
export function isPersonalExpense(inv: Invoice): boolean {
  return Boolean(inv.paid_by_personal) && !isCompanyReimbursed(inv);
}

/** Mirrors the BE `is_company_paid` rule behind the company purse's "Spent":
 * paid with a company-flagged method, or reimbursed by the company. */
export function isCompanyPaidExpense(inv: Invoice): boolean {
  return Boolean(inv.paid_by_company) || isCompanyReimbursed(inv);
}

/** Snap a money sum to whole cents. Summing euro amounts as floats drifts
 * (3 368,50 € adds up to 3368.4999999999995), and the whole-euro display
 * then rounds the drifted value the wrong way. */
export function roundCents(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Round each part to whole euros so the rounded parts add up to the rounded
 * sum (largest-remainder method). Rounding every figure on its own shows
 * "1 501 € + 450 € + 100 €" beside a "2 050 €" total.
 */
export function roundPartsToTotal(parts: number[]): number[] {
  const total = Math.round(roundCents(parts.reduce((s, p) => s + p, 0)));
  const floors = parts.map((p) => Math.floor(roundCents(p)));
  let spare = total - floors.reduce((s, f) => s + f, 0);
  const byRemainder = parts
    .map((p, i) => ({ i, rem: roundCents(p) - floors[i] }))
    .sort((a, b) => b.rem - a.rem || a.i - b.i);
  const out = [...floors];
  for (const { i } of byRemainder) {
    if (spare <= 0) break;
    out[i] += 1;
    spare -= 1;
  }
  return out;
}

function monthKeyOf(inv: Invoice): string {
  return (inv.service_month ?? inv.issue_date).slice(0, 7);
}

/** Day of the month an expense was issued — labor paid for a month counts on its payment day. */
function dayOf(inv: Invoice): number {
  return Number(inv.issue_date.slice(8, 10)) || 1;
}

function ymKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/** First-of-month `Date` from a "YYYY-MM" key, built from numeric parts to
 * avoid the UTC-midnight day-shift of parsing date-only strings. */
export function monthKeyToDate(key: string): Date {
  const [y, m] = key.split("-").map(Number);
  return new Date(y, m - 1, 1);
}

export interface ReturnCredit {
  /** Category the credit reduces — see the module docstring. */
  type: ExpenseType;
  /** "YYYY-MM" the credit landed in — the return's own month. */
  monthKey: string;
  /** Day of the month it was issued (1–31), for month-to-date comparisons. */
  day: number;
  /** Negative, straight from the return invoice. */
  amount: number;
}

/**
 * One credit per `return` invoice, resolved onto the (type, month) axes the
 * spend aggregations bucket by. Returns are excluded from `isSpendInvoice`,
 * so every aggregation that wants to be net folds these in on top.
 */
export function buildReturnCredits(invoices: Invoice[]): ReturnCredit[] {
  const typeById = new Map(invoices.map((i) => [i.id, i.type]));
  const credits: ReturnCredit[] = [];
  for (const inv of invoices) {
    if (inv.type !== "return") continue;
    // An avoir applied to an expense (no refunds link) reduces that expense's type.
    const sourceId = inv.refunds_invoice_id ?? inv.applied_to_invoice_id;
    const sourceType = sourceId ? typeById.get(sourceId) : undefined;
    credits.push({
      type: isExpenseType(sourceType) ? sourceType : "materials_services",
      monthKey: monthKeyOf(inv),
      day: dayOf(inv),
      amount: inv.total_amount,
    });
  }
  return credits;
}

/** All-time sum across spend invoices, net of returns — the same client-side
 * total the Expense page's dark "Total expenses" card shows. */
export function computeSpentTotal(invoices: Invoice[]): number {
  const spend = invoices.filter(isSpendInvoice).reduce((s, i) => s + i.total_amount, 0);
  return roundCents(buildReturnCredits(invoices).reduce((s, c) => s + c.amount, spend));
}

export interface MonthlySpendPoint {
  /** "YYYY-MM" */
  key: string;
  /** Net of the returns credited to this month — may be negative. */
  total: number;
  /** Expenses only; credits are not expenses and never inflate this. */
  count: number;
  /** Σ of returns credited to this month — negative, 0 when none. */
  credited: number;
  /** How many return invoices landed in this month. */
  creditCount: number;
}

/**
 * Last `months` calendar months ending at `referenceDate`'s month, gap-filled
 * with zero totals so the series is always exactly `months` long. Attributes
 * labor to its `service_month` (payment can lag the work); everything else
 * to `issue_date`.
 *
 * `credits` are folded into month totals but never into counts: a return is a
 * credit, not an expense, so "N expenses" keeps meaning what it says while the
 * money figure goes net. Defaults to the returns found in `invoices`, so a
 * caller passing the full list gets net figures with no extra wiring; callers
 * working on a pre-filtered slice (per type) pass their own.
 */
export function buildMonthlySpendSeries(
  invoices: Invoice[],
  months = 6,
  referenceDate: Date = new Date(),
  credits: ReturnCredit[] = buildReturnCredits(invoices)
): MonthlySpendPoint[] {
  const byMonth = new Map<string, Omit<MonthlySpendPoint, "key">>();
  const bucketFor = (key: string) => {
    const existing = byMonth.get(key);
    if (existing) return existing;
    const fresh = { total: 0, count: 0, credited: 0, creditCount: 0 };
    byMonth.set(key, fresh);
    return fresh;
  };
  for (const inv of invoices) {
    if (!isSpendInvoice(inv)) continue;
    const bucket = bucketFor(monthKeyOf(inv));
    bucket.total += inv.total_amount;
    bucket.count += 1;
  }
  for (const credit of credits) {
    const bucket = bucketFor(credit.monthKey);
    bucket.total += credit.amount;
    bucket.credited += credit.amount;
    bucket.creditCount += 1;
  }
  const anchor = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), 1);
  const series: MonthlySpendPoint[] = [];
  for (let i = months - 1; i >= 0; i--) {
    const d = new Date(anchor.getFullYear(), anchor.getMonth() - i, 1);
    const key = ymKey(d);
    const bucket = byMonth.get(key);
    series.push({
      key,
      total: roundCents(bucket?.total ?? 0),
      count: bucket?.count ?? 0,
      credited: roundCents(bucket?.credited ?? 0),
      creditCount: bucket?.creditCount ?? 0,
    });
  }
  return series;
}

export interface MonthDelta {
  current: MonthlySpendPoint;
  previous: MonthlySpendPoint | null;
  /** Percent change vs previous month, rounded. Null when there's no prior
   * point or it had zero spend (avoids a divide-by-zero / infinite delta). */
  deltaPct: number | null;
  /**
   * Set when the current month is still running: `deltaPct` then compares
   * days 1–`toDay` of both months, not a half month with a full one.
   */
  toDay?: number | null;
}

/** Delta of the last point in a monthly series vs the one before it. */
export function computeMonthDelta(series: MonthlySpendPoint[]): MonthDelta {
  const current = series[series.length - 1];
  const previous = series[series.length - 2] ?? null;
  const deltaPct =
    previous && previous.total > 0
      ? Math.round(((current.total - previous.total) / previous.total) * 100)
      : null;
  return { current, previous, deltaPct };
}

/**
 * Current month vs the previous one, both cut at the reference day while the
 * current month is still running ("1–15 oct." vs "1–15 sept."): comparing a
 * half month with a whole one read as a −43 % drop on the 15th.
 * `filter` narrows the expenses (one type); `credits` are the returns to net.
 */
export function computeMonthToDateDelta(
  invoices: Invoice[],
  referenceDate: Date,
  credits: ReturnCredit[] = buildReturnCredits(invoices)
): { deltaPct: number | null; toDay: number | null } {
  const year = referenceDate.getFullYear();
  const month = referenceDate.getMonth();
  const today = referenceDate.getDate();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const running = today < daysInMonth;
  const currentKey = ymKey(new Date(year, month, 1));
  const previousKey = ymKey(new Date(year, month - 1, 1));
  const lastDay = running ? today : 31;
  let current = 0;
  let previous = 0;
  const add = (key: string, day: number, amount: number) => {
    if (day > lastDay) return;
    if (key === currentKey) current += amount;
    else if (key === previousKey) previous += amount;
  };
  for (const inv of invoices) {
    if (isSpendInvoice(inv)) add(monthKeyOf(inv), dayOf(inv), inv.total_amount);
  }
  for (const c of credits) add(c.monthKey, c.day, c.amount);
  previous = roundCents(previous);
  current = roundCents(current);
  return {
    deltaPct: previous > 0 ? Math.round(((current - previous) / previous) * 100) : null,
    toDay: running ? today : null,
  };
}

/**
 * What stands in the "vs last month" slot. PO rule (L0-18): words replace the
 * percentage only when the current value is 0 or the comparison base is empty.
 * - "noSpend": the month has no expense and no return yet. It reads "No
 *   expense in December yet", never "−100 %" and never a bare "—".
 * - "noBase": the base is empty, so there is no percentage. It reads "—" with
 *   a spoken "nothing to compare with".
 * - "percent": every other case keeps its percentage, calculated as before.
 * A month that does hold expenses keeps its percentage, even when they net to
 * 0 or fall after today: neither text would be true there.
 */
export type MonthComparison = "percent" | "noSpend" | "noBase";

export function monthComparison(
  month: { total: number; count: number; creditCount?: number },
  deltaPct: number | null
): MonthComparison {
  if (month.count === 0 && (month.creditCount ?? 0) === 0 && month.total === 0) return "noSpend";
  return deltaPct === null ? "noBase" : "percent";
}

export interface BudgetMetrics {
  /** Bar/percent denominator: the project's credit total when set, else
   * total funds released (the only meaningful "available money" figure when
   * no credit has been recorded). */
  denominator: number;
  usesBudget: boolean;
  /** Every expense (net of returns), measured against the denominator. */
  spent: number;
  /** denominator − spent. Negative when over. */
  left: number;
  /** Rounded percent spent, unclamped (may exceed 100 when over budget). */
  pct: number;
  /** The same share unrounded, for a label that keeps a decimal below 1 %. */
  pctExact: number;
  /** Same percent, clamped 0–100 for a progress-bar width. */
  pctClamped: number;
  /** False when there is nothing to measure against (no credit set and no
   * funds released): `left` and `pct` then mean nothing and must not be
   * shown as "remaining" or "% spent". */
  hasBaseline: boolean;
}

/** "Remaining" is the credit total (or, without one, the funds released) minus the total
 * expenses — the same figure the Expense page adds up. */
export function computeBudgetMetrics(
  budget: number | null | undefined,
  spentTotal: number,
  fundsReleasedTotal: number
): BudgetMetrics {
  const usesBudget = typeof budget === "number" && budget > 0;
  const denominator = usesBudget ? budget : fundsReleasedTotal;
  // On cents, before any rounding for display: 150 000,50 − 4 199,40 is
  // 145 801,10, never 150 001 − 4 199.
  const left = roundCents(denominator - spentTotal);
  const pctExact = denominator > 0 ? (spentTotal / denominator) * 100 : 0;
  const pct = Math.round(pctExact);
  return {
    denominator,
    usesBudget,
    spent: spentTotal,
    left,
    pct,
    pctExact,
    pctClamped: Math.min(Math.max(pct, 0), 100),
    hasBaseline: denominator > 0,
  };
}

export interface PendingRefunds {
  count: number;
  total: number;
}

/** Expenses the BANK still owes back — the second reimbursement channel.
 *
 * refundable_status tracks only the COMPANY channel (it flips to 'refunded'
 * the moment the company settles), so bank-outstanding expenses are invisible
 * to computePendingRefunds. Bank settlement lives solely in refunded_by
 * ('bank' | 'both'); every other value, including NULL on a still-pending row,
 * means still owed.
 *
 * Deliberately NOT gated on isPersonalExpense: a company-reimbursed expense is
 * reassigned to the company purse yet the bank still owes it. This set OVERLAPS
 * computePendingRefunds — the two are separate balances, never parts of a
 * whole, and must not be summed. Same rule as the Expense page's dark card. */
export function computeBankOutstanding(invoices: Invoice[]): PendingRefunds {
  let count = 0;
  let total = 0;
  for (const inv of invoices) {
    if (!isSpendInvoice(inv)) continue;
    if (!inv.refundable_status) continue;
    if (inv.refunded_by === "bank" || inv.refunded_by === "both") continue;
    count += 1;
    total += inv.total_amount;
  }
  return { count, total: roundCents(total) };
}

/** Personal expenses the company still owes back (see isCompanyRefundOwed) —
 * same rule as the Expense page's dark card "Refundable · company" line.
 * Company channel only; see computeBankOutstanding for the bank side. */
export function computePendingRefunds(invoices: Invoice[]): PendingRefunds {
  let count = 0;
  let total = 0;
  for (const inv of invoices) {
    if (!isSpendInvoice(inv)) continue;
    if (!isPersonalExpense(inv)) continue;
    if (isCompanyRefundOwed(inv)) {
      count += 1;
      total += inv.total_amount;
    }
  }
  return { count, total: roundCents(total) };
}

export interface MoneyPurseView {
  key: "company" | "personal";
  released: number;
  spent: number;
  count: number;
  /** Part of `spent` that is cash handed to people (company purse only; 0 otherwise). */
  cashAdvanced: number;
}

interface InvoiceMetaLike {
  fundsReleasedTotal: number;
  fundsReleasedCompanyTotal?: number;
  fundsReleasedPersonalTotal?: number;
  companySpentTotal: number;
  personalSpentTotal?: number;
  /** Company money handed to a person (cash-advance releases); absent on older BE. */
  companyCashAdvancedTotal?: number;
}

/** Company/personal purse figures — released & spent come from the backend
 * meta (authoritative), counts are derived client-side over the same list.
 * The company purse's spent also carries the cash advanced to people, exactly
 * as the Expense page's purse card does, so both views show the same "left". */
export function buildPurseViews(invoices: Invoice[], meta: InvoiceMetaLike): MoneyPurseView[] {
  let companyCount = 0;
  let personalCount = 0;
  // Counted by the same rules as each purse's Spent (the backend's), so a
  // purse never says "4 expenses" next to "Spent 0 €". Expenses in neither
  // purse are reported by computeUnassignedSpend.
  for (const inv of invoices) {
    if (!isSpendInvoice(inv)) continue;
    if (isPersonalExpense(inv)) personalCount += 1;
    else if (isCompanyPaidExpense(inv)) companyCount += 1;
  }
  const releasedPersonal = meta.fundsReleasedPersonalTotal ?? 0;
  const releasedCompany = meta.fundsReleasedCompanyTotal ?? meta.fundsReleasedTotal - releasedPersonal;
  return [
    {
      key: "company",
      released: releasedCompany,
      spent: meta.companySpentTotal + (meta.companyCashAdvancedTotal ?? 0),
      count: companyCount,
      cashAdvanced: meta.companyCashAdvancedTotal ?? 0,
    },
    {
      key: "personal",
      released: releasedPersonal,
      spent: meta.personalSpentTotal ?? 0,
      count: personalCount,
      cashAdvanced: 0,
    },
  ];
}

/** Expenses paid with no company- or personal-flagged method (no payment
 * method, or an unflagged one): they count in neither purse. Net of the
 * returns received in neither purse, as on the Expense page; the count stays
 * expenses only. */
export function computeUnassignedSpend(invoices: Invoice[]): PendingRefunds {
  let count = 0;
  let total = 0;
  for (const inv of invoices) {
    if (inv.type === "return") {
      if (!isPersonalExpense(inv) && !isCompanyPaidExpense(inv)) total += inv.total_amount;
      continue;
    }
    if (!isSpendInvoice(inv)) continue;
    if (isPersonalExpense(inv) || isCompanyPaidExpense(inv)) continue;
    count += 1;
    total += inv.total_amount;
  }
  return { count, total: roundCents(total) };
}

export interface TypeMonthlyBucket {
  type: ExpenseType;
  /** Length always equals the requested `months`. */
  monthly: MonthlySpendPoint[];
  total: number;
  count: number;
  /** Current month vs the previous one (month to date while it runs). */
  deltaPct: number | null;
  /** Day both months are cut at while the current one runs; null for whole months. */
  toDay?: number | null;
}

/** Per-type 6-month buckets for the "Monthly spend by type" small multiples,
 * each net of the returns attributed to that type. */
export function buildTypeMonthlyBuckets(
  invoices: Invoice[],
  months = 6,
  referenceDate: Date = new Date()
): TypeMonthlyBucket[] {
  const credits = buildReturnCredits(invoices);
  return EXPENSE_TYPES.map((type) => {
    const monthly = buildMonthlySpendSeries(
      invoices.filter((i) => i.type === type),
      months,
      referenceDate,
      credits.filter((c) => c.type === type)
    );
    const total = roundCents(monthly.reduce((s, m) => s + m.total, 0));
    const count = monthly.reduce((s, m) => s + m.count, 0);
    const { deltaPct, toDay } = computeMonthToDateDelta(
      invoices.filter((i) => i.type === type),
      referenceDate,
      credits.filter((c) => c.type === type)
    );
    return { type, monthly, total, count, deltaPct, toDay };
  });
}

/** Shared bar-height denominator across all type buckets (so the three mini
 * charts sit on one scale) — the largest single-month total, floored at 1 to
 * avoid a divide-by-zero when there's no spend at all yet. */
export function sharedMonthlyMax(buckets: TypeMonthlyBucket[]): number {
  const max = buckets.reduce(
    (m, b) => Math.max(m, ...b.monthly.map((p) => p.total)),
    0
  );
  return max > 0 ? max : 1;
}
