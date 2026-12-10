/**
 * URL filters of the Expense list (`/projects/<id>/invoices`), so every chart
 * and summary figure can open the expenses it adds up:
 *
 * - `type`  — a ledger tab (labor, materials_services, others, return, released_funds);
 * - `month` — "YYYY-MM", the month the ledger files the expense under (labor by
 *   its service month);
 * - `purse` — company | personal | none, by the same rules as the purse cards
 *   (see `isCompanyPaidExpense` / `isPersonalExpense`);
 * - `q`     — words for the list's search box (a supplier's name from the
 *   "Biểu đồ" view);
 * - `year`  — "YYYY", every month of that year (the "Biểu đồ" view on one
 *   year: a type, a purse or a payee of that year only).
 *
 * `expenseListHref` writes them, `readExpenseListFilters` reads them back and
 * `matchesExpenseFilters` applies month and purse to a row (type is the tab).
 */
import type { Invoice, InvoiceType } from "@/types/invoice";
import { isCompanyPaidExpense, isPersonalExpense } from "@/lib/dashboard/overview-metrics";
import { monthKeyForInvoice } from "@/lib/invoices/group-invoices-by-month";

export type PurseFilter = "company" | "personal" | "none";

export interface ExpenseListFilters {
  type?: InvoiceType | null;
  month?: string | null;
  /** "YYYY": the ledger months of that year. */
  year?: string | null;
  purse?: PurseFilter | null;
  /** Seeds the search box; `matchesExpenseSearch` applies it. */
  q?: string | null;
}

const TYPES: ReadonlySet<string> = new Set([
  "released_funds",
  "labor",
  "materials_services",
  "others",
  "return",
]);
const PURSES: ReadonlySet<string> = new Set(["company", "personal", "none"]);
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const YEAR_RE = /^\d{4}$/;

/** `base` (the list's path) with the given filters as its query. */
export function expenseListHref(base: string, filters: ExpenseListFilters): string {
  const params = new URLSearchParams();
  if (filters.type) params.set("type", filters.type);
  if (filters.month) params.set("month", filters.month);
  // A month says its year: the year is written only without one.
  else if (filters.year) params.set("year", filters.year);
  if (filters.purse) params.set("purse", filters.purse);
  if (filters.q && filters.q.trim()) params.set("q", filters.q.trim());
  const qs = params.toString();
  return qs ? `${base}${base.includes("?") ? "&" : "?"}${qs}` : base;
}

/** The valid filters in a query; anything unknown is ignored. */
export function readExpenseListFilters(params: { get(name: string): string | null }): {
  type: InvoiceType | null;
  month: string | null;
  year: string | null;
  purse: PurseFilter | null;
  q: string | null;
} {
  const type = params.get("type");
  const month = params.get("month");
  const year = params.get("year");
  const purse = params.get("purse");
  const q = params.get("q")?.trim() ?? "";
  return {
    type: type && TYPES.has(type) ? (type as InvoiceType) : null,
    month: month && MONTH_RE.test(month) ? month : null,
    year: year && YEAR_RE.test(year) ? year : null,
    purse: purse && PURSES.has(purse) ? (purse as PurseFilter) : null,
    // A search is short: an over-long value is not one the app wrote.
    q: q && q.length <= 120 ? q : null,
  };
}

/**
 * The purse an expense counts in; null for a funds release (not spend). A cash
 * advance is company money handed to a person: the company purse counts it.
 */
export function invoicePurse(inv: Invoice): PurseFilter | null {
  if (inv.type === "released_funds") return inv.is_cash_advance ? "company" : null;
  if (isPersonalExpense(inv)) return "personal";
  if (isCompanyPaidExpense(inv)) return "company";
  return "none";
}

/** Whether a row belongs to the month, the year and the purse asked for (each optional). */
export function matchesExpenseFilters(
  inv: Invoice,
  { month, year, purse }: Pick<ExpenseListFilters, "month" | "year" | "purse">
): boolean {
  if (month && monthKeyForInvoice(inv) !== month) return false;
  if (year && !monthKeyForInvoice(inv).startsWith(`${year}-`)) return false;
  if (purse && invoicePurse(inv) !== purse) return false;
  return true;
}

/** Lower case, no accents, "đ" read as "d": "Khánh" and "khanh" match. */
function foldText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .toLowerCase();
}

/**
 * The search box of the Chi phí list (L46): a row matches when its payee or
 * its code ("Mã") holds the words typed, accents ignored, or when its amount
 * starts with the number typed ("2755", "2 755,2" and "2755.20" all find
 * 2 755,20 €; the sign is ignored). An empty search matches every row.
 */
export function matchesExpenseSearch(
  inv: Pick<Invoice, "recipient_name" | "invoice_number" | "total_amount">,
  query: string
): boolean {
  const q = query.trim();
  if (!q) return true;
  const folded = foldText(q);
  if (foldText(inv.recipient_name ?? "").includes(folded)) return true;
  if (foldText(inv.invoice_number ?? "").includes(folded)) return true;
  // A number: spaces (also the narrow and no-break ones), "€" and a leading
  // minus dropped, comma or point as the decimal mark.
  const digits = q.replace(/[\s  €]/g, "").replace(/^[-−]/, "").replace(",", ".");
  if (/^\d+(\.\d{0,2})?$/.test(digits)) {
    const amount = Math.abs(inv.total_amount).toFixed(2);
    const [int, dec = ""] = digits.split(".");
    const [aInt, aDec] = amount.split(".");
    if (digits.includes(".")) return aInt === int && aDec.startsWith(dec);
    return aInt.startsWith(int);
  }
  return false;
}
