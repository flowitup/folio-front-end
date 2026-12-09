/**
 * Figures of the "Biểu đồ" view of a site's Chi phí page (sprint 5, option B,
 * drawing chi-phi-dash/B-1440).
 *
 * Pure functions over the one unfiltered invoice list the page already
 * fetched, plus the server's `spent_by_purse_and_type`. They follow the
 * ledger's own rules so a chart figure is the figure of the list it opens:
 *
 * - a month is the month the ledger files a row under (`monthKeyForInvoice`:
 *   labor by its service month), and its total is the ledger's month header
 *   (the three expense types, returns netted in, releases left out);
 * - a chart counts expenses ("khoản chi"): rows of type labor, materials &
 *   services or others. The ledger counts rows ("mục"): it also lists the
 *   returns, the fund releases and the cash advances. `ledgerRowCount` gives
 *   the rows a click lands on, by the filters the page applies, so the two
 *   numbers can be shown side by side where they differ;
 * - type × purse is the server's table as it is: nothing is added up here
 *   except its own row and column totals.
 */
import type { Invoice } from "@/types/invoice";
import type { SpentByPurse } from "@/lib/api/invoice-api";
import { EXPENSE_TYPES, buildReturnCredits, roundCents, type ExpenseType } from "@/lib/dashboard/overview-metrics";
import { ledgerTypeOf, monthKeyForInvoice } from "@/lib/invoices/group-invoices-by-month";
import {
  invoicePurse,
  matchesExpenseFilters,
  matchesExpenseSearch,
  type ExpenseListFilters,
  type PurseFilter,
} from "@/lib/invoices/expense-filters";

/** What the "Biểu đồ" view covers: the whole site, or one calendar year ("2026"). */
export type ChartPeriod = "all" | string;

/** Whether a row's ledger month lies in the period. */
export function inChartPeriod(inv: Invoice, period: ChartPeriod): boolean {
  return period === "all" || monthKeyForInvoice(inv).startsWith(`${period}-`);
}

/** The rows of a period (the list itself for the whole site). */
export function invoicesOfPeriod(invoices: Invoice[], period: ChartPeriod): Invoice[] {
  return period === "all" ? invoices : invoices.filter((inv) => inChartPeriod(inv, period));
}

const isExpense = (inv: Invoice): boolean =>
  inv.type === "labor" || inv.type === "materials_services" || inv.type === "others";

/** The years that hold an expense, by the ledger's month, newest first: one period each. */
export function expenseYears(invoices: Invoice[]): string[] {
  const years = new Set<string>();
  for (const inv of invoices) if (isExpense(inv)) years.add(monthKeyForInvoice(inv).slice(0, 4));
  return [...years].sort().reverse();
}

export interface ExpenseMonthColumn {
  /** "YYYY-MM" */
  key: string;
  /** Net spend of the month: the ledger's month header. */
  total: number;
  /** Expenses only ("khoản chi"); a return is not one. */
  count: number;
  /** The month's spend by type, each net of the returns credited to it. */
  byType: Record<ExpenseType, number>;
  /** Rows the ledger lists under this month ("mục"). */
  ledgerCount: number;
}

function nextMonth(key: string): string {
  const [y, m] = key.split("-").map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
}

/**
 * One column per month, oldest first, a month without an expense included (an
 * empty column, drawn as 0).
 *
 * - the whole site ("all", the default): from the month of the first expense
 *   entered to the current month (`today`), or to the last month with an
 *   expense when that is later (a wage filed under a coming month) or when
 *   `today` is not given. Every month, however many;
 * - a year ("2026"): its twelve months, January to December.
 *
 * A month that only holds a fund release has a column only inside that span.
 */
export function buildExpenseMonths(
  invoices: Invoice[],
  { period = "all", today }: { period?: ChartPeriod; today?: string } = {}
): ExpenseMonthColumn[] {
  const byMonth = new Map<string, ExpenseMonthColumn>();
  const column = (key: string): ExpenseMonthColumn => {
    let col = byMonth.get(key);
    if (!col) {
      col = { key, total: 0, count: 0, byType: { labor: 0, materials_services: 0, others: 0 }, ledgerCount: 0 };
      byMonth.set(key, col);
    }
    return col;
  };
  const spendMonths: string[] = [];
  for (const inv of invoices) {
    const col = column(monthKeyForInvoice(inv));
    col.ledgerCount += 1;
    if (!isExpense(inv)) continue;
    col.count += 1;
    col.total += inv.total_amount;
    col.byType[inv.type as ExpenseType] += inv.total_amount;
    spendMonths.push(col.key);
  }
  if (spendMonths.length === 0) return [];
  // A return nets the type of the expense it refunds (else materials), in the
  // month the ledger lists it: its own issue month.
  const returns = invoices.filter((inv) => inv.type === "return");
  const credits = buildReturnCredits(invoices);
  returns.forEach((inv, i) => {
    const col = column(monthKeyForInvoice(inv));
    col.total += inv.total_amount;
    col.byType[credits[i].type] += inv.total_amount;
  });

  spendMonths.sort();
  let first = spendMonths[0];
  let last = spendMonths[spendMonths.length - 1];
  if (period === "all") {
    const current = today && /^\d{4}-\d{2}/.test(today) ? today.slice(0, 7) : null;
    if (current && current > last) last = current;
  } else {
    first = `${period}-01`;
    last = `${period}-12`;
  }
  const out: ExpenseMonthColumn[] = [];
  for (let key = first; key <= last; key = nextMonth(key)) {
    const col = column(key);
    out.push({
      ...col,
      total: roundCents(col.total),
      byType: {
        labor: roundCents(col.byType.labor),
        materials_services: roundCents(col.byType.materials_services),
        others: roundCents(col.byType.others),
      },
    });
  }
  return out;
}

/**
 * The months the columns cover, for the line beside the period control:
 * "09/2026 → 12/2026", one month alone as "12/2026", null without a column.
 */
export function expenseChartRange(months: Pick<ExpenseMonthColumn, "key">[]): string | null {
  if (months.length === 0) return null;
  const short = (key: string) => `${key.slice(5, 7)}/${key.slice(0, 4)}`;
  const first = months[0].key;
  const last = months[months.length - 1].key;
  return first === last ? short(last) : `${short(first)} → ${short(last)}`;
}

export type PurseColumn = "company" | "personal" | "unassigned";
export const PURSE_COLUMNS: readonly PurseColumn[] = ["company", "personal", "unassigned"];

/** The ledger's purse filter of a column: "unassigned" is its "none". */
export function purseFilterOf(column: PurseColumn): PurseFilter {
  return column === "unassigned" ? "none" : column;
}

export interface TypePurseCell {
  total: number;
  count: number;
}

export interface TypePurseTable {
  rows: { type: ExpenseType; cells: Record<PurseColumn, TypePurseCell>; sum: TypePurseCell }[];
  /** Column totals: each purse's types added up (credit notes are already netted in them). */
  columns: Record<PurseColumn, TypePurseCell>;
  sum: TypePurseCell;
}

/**
 * "Loại chi × quỹ trả" from the server's `spent_by_purse_and_type`. A column
 * total is the sum of its three cells, not the purse's own `total` (which the
 * server floors at 0), so rows and columns always add up to the same corner.
 * Null on an answer without the field (an older API): no table then.
 */
export function buildTypePurseTable(
  spent: Record<PurseColumn, SpentByPurse> | null | undefined
): TypePurseTable | null {
  if (!spent) return null;
  const cell = (purse: PurseColumn, type: ExpenseType): TypePurseCell | null => {
    const c = spent[purse]?.by_type?.[type];
    return c && Number.isFinite(c.total) && Number.isFinite(c.count) ? { total: c.total, count: c.count } : null;
  };
  const add = (cells: TypePurseCell[]): TypePurseCell => ({
    total: roundCents(cells.reduce((s, c) => s + c.total, 0)),
    count: cells.reduce((s, c) => s + c.count, 0),
  });
  const rows: TypePurseTable["rows"] = [];
  for (const type of EXPENSE_TYPES) {
    const cells = {} as Record<PurseColumn, TypePurseCell>;
    for (const purse of PURSE_COLUMNS) {
      const c = cell(purse, type);
      if (!c) return null;
      cells[purse] = c;
    }
    rows.push({ type, cells, sum: add(PURSE_COLUMNS.map((p) => cells[p])) });
  }
  const columns = {} as Record<PurseColumn, TypePurseCell>;
  for (const purse of PURSE_COLUMNS) columns[purse] = add(rows.map((r) => r.cells[purse]));
  return { rows, columns, sum: add(rows.map((r) => r.sum)) };
}

/**
 * The same table for one year, from that year's rows, by the server's rule
 * (`sum_spent_by_purse_and_type`): an expense adds to its own type in its
 * purse and counts once; a return nets the type of the expense it refunds, in
 * the return's own purse, and is not counted; fund releases and cash advances
 * are not spend. `allInvoices` is the whole list, so a return of this year
 * finds an expense of another year. Over the whole list it gives the server's
 * table (tested on the site's data): the whole-site view keeps the server's.
 */
export function buildTypePurseTableFromInvoices(invoices: Invoice[], allInvoices: Invoice[] = invoices): TypePurseTable {
  const cells = {} as Record<PurseColumn, Record<ExpenseType, TypePurseCell>>;
  for (const purse of PURSE_COLUMNS) {
    cells[purse] = { labor: { total: 0, count: 0 }, materials_services: { total: 0, count: 0 }, others: { total: 0, count: 0 } };
  }
  const columnOf = (inv: Invoice): PurseColumn => {
    const purse = invoicePurse(inv);
    return purse === "company" || purse === "personal" ? purse : "unassigned";
  };
  const allReturns = allInvoices.filter((inv) => inv.type === "return");
  const credits = buildReturnCredits(allInvoices);
  const creditType = new Map(allReturns.map((inv, i) => [inv.id, credits[i].type] as const));
  for (const inv of invoices) {
    if (isExpense(inv)) {
      const cell = cells[columnOf(inv)][inv.type as ExpenseType];
      cell.total += inv.total_amount;
      cell.count += 1;
    } else if (inv.type === "return") {
      cells[columnOf(inv)][creditType.get(inv.id) ?? "materials_services"].total += inv.total_amount;
    }
  }
  const add = (list: TypePurseCell[]): TypePurseCell => ({
    total: roundCents(list.reduce((s, c) => s + c.total, 0)),
    count: list.reduce((s, c) => s + c.count, 0),
  });
  const rows: TypePurseTable["rows"] = EXPENSE_TYPES.map((type) => {
    const row = {} as Record<PurseColumn, TypePurseCell>;
    for (const purse of PURSE_COLUMNS) row[purse] = { total: roundCents(cells[purse][type].total), count: cells[purse][type].count };
    return { type, cells: row, sum: add(PURSE_COLUMNS.map((p) => row[p])) };
  });
  const columns = {} as Record<PurseColumn, TypePurseCell>;
  for (const purse of PURSE_COLUMNS) columns[purse] = add(rows.map((r) => r.cells[purse]));
  return { rows, columns, sum: add(rows.map((r) => r.sum)) };
}

export interface SupplierRow {
  /** The payee as typed on the first expense met (the search finds every spelling the fold matches). */
  name: string;
  /** Materials & services paid to this name, net of the returns under the same name. */
  total: number;
  /** Expenses only. */
  count: number;
}

function nameKey(name: string): string {
  return name.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();
}

/**
 * "Chi nhiều nhất cho ai": the payees of materials & services, largest first
 * (then by name), `limit` at most. Grouped by the typed name, case and spaces
 * ignored; two spellings of one supplier stay two rows. Expenses without a
 * payee are left out, and so is a name whose returns cancel its purchases.
 */
export function buildTopSuppliers(invoices: Invoice[], limit = 5): SupplierRow[] {
  const byName = new Map<string, SupplierRow>();
  for (const inv of invoices) {
    if (inv.type !== "materials_services") continue;
    const name = (inv.recipient_name ?? "").trim();
    if (!name) continue;
    const key = nameKey(name);
    const row = byName.get(key) ?? { name, total: 0, count: 0 };
    row.total += inv.total_amount;
    row.count += 1;
    byName.set(key, row);
  }
  for (const inv of invoices) {
    if (inv.type !== "return") continue;
    const row = byName.get(nameKey(inv.recipient_name ?? ""));
    if (row) row.total += inv.total_amount;
  }
  return [...byName.values()]
    .map((row) => ({ ...row, total: roundCents(row.total) }))
    .filter((row) => row.total > 0)
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name))
    .slice(0, limit);
}

/**
 * What the ledger shows for a set of filters, by the page's own rules: the
 * rows ("mục") and, among them, the expenses ("khoản chi").
 */
export function ledgerCounts(
  invoices: Invoice[],
  filters: ExpenseListFilters & { q?: string | null }
): { rows: number; expenses: number } {
  let rows = 0;
  let expenses = 0;
  for (const inv of invoices) {
    if (!matchesExpenseFilters(inv, filters)) continue;
    if (filters.q && !matchesExpenseSearch(inv, filters.q)) continue;
    if (filters.type && ledgerTypeOf(inv) !== filters.type) continue;
    rows += 1;
    if (isExpense(inv)) expenses += 1;
  }
  return { rows, expenses };
}

/**
 * A part's share of a whole for a chart label, in whole percents: 0 for
 * nothing, "below one" for a part under 1 % (192,60 € of 94 724,30 € is not
 * "0 %"), else the rounded percent.
 */
export function shareOf(part: number, whole: number): { kind: "zero" } | { kind: "belowOne" } | { kind: "percent"; value: number } {
  if (!(whole > 0) || !(part > 0)) return { kind: "zero" };
  const pct = (part / whole) * 100;
  if (pct < 1) return { kind: "belowOne" };
  return { kind: "percent", value: Math.round(pct) };
}
