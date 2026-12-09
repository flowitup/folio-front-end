"use client";

/**
 * The "Biểu đồ" view of a site's Chi phí page (sprint 5, owner's option B;
 * drawing chi-phi-dash/B-1440 and B-1280, gate.md "Fixes (round 2)").
 *
 * Five blocks over the list the page already fetched: "Chi theo tháng" (one
 * column per month, split by type), "Chi theo loại", "Đang chờ hoàn" (two
 * tiles, never added), "Loại chi × quỹ trả" (the server's
 * `spent_by_purse_and_type`) and "Chi nhiều nhất cho ai". Every mark opens
 * "Sổ chi" with the matching filter (month, type chip, purse, or the
 * supplier's name in the search box).
 *
 * A chart counts expenses ("khoản chi"); the ledger also lists returns, fund
 * releases and cash advances ("mục"). Where the list a click opens holds more
 * rows than the chart counted, the block says so in words, with the ledger's
 * own count (options.md, table "click → filter → chart → ledger").
 *
 * Nothing here changes a figure: months and suppliers are sums of the rows
 * by the ledger's rules (`lib/invoices/expense-charts`), the two refund
 * figures are the strip's, type and purse are the server's.
 */

import { useEffect, useRef } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { BarChart3, Plus } from "lucide-react";
import type { Invoice } from "@/types/invoice";
import type { SpentByPurse } from "@/lib/api/invoice-api";
import { AmountText } from "@/components/invoices/amount-text";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { useChartLink } from "@/components/dashboard/use-chart-link";
import {
  EXPENSE_TYPES,
  computeBankOutstanding,
  computePendingRefunds,
  type ExpenseType,
} from "@/lib/dashboard/overview-metrics";
import { expenseListHref } from "@/lib/invoices/expense-filters";
import {
  PURSE_COLUMNS,
  buildExpenseMonths,
  buildTopSuppliers,
  buildTypePurseTable,
  buildTypePurseTableFromInvoices,
  invoicesOfPeriod,
  ledgerCounts,
  purseFilterOf,
  shareOf,
  type ChartPeriod,
  type PurseColumn,
} from "@/lib/invoices/expense-charts";
import { formatDate, formatEUR, formatMonthName, formatMonthYear, formatPercent } from "@/lib/utils/formatters";
import { capitalizeFirst } from "@/lib/utils/capitalize-first";

/** One colour per type, the chart series of the palette (P1). */
const TYPE_COLOR: Record<ExpenseType, string> = {
  labor: "var(--series-1)",
  materials_services: "var(--series-2)",
  others: "var(--series-3)",
};

/** Height of the month chart's plot, in px on screen. */
const PLOT_PX = 232;

export interface ExpenseChartsProps {
  /** The site's unfiltered list, or null while it loads. */
  invoices: Invoice[] | null;
  /** The list answer's `spent_by_purse_and_type`; absent on an older API. */
  spentByPurse?: Record<PurseColumn, SpentByPurse> | null;
  /** The ledger's path: every mark adds its filter to it. */
  listHref: string;
  /** "Hoàn tiền" on this site; the tiles add their channel. */
  refundableHref: string;
  /** Where "Chi phí mới" of the empty state leads; null for a caller who cannot add one. */
  newExpenseHref?: string | null;
  /** Links of the last line, each optional. */
  overviewHref?: string | null;
  moneyFlowHref?: string | null;
  /** "YYYY-MM-DD" of today, for "tính đến"; the browser's day by default. */
  today?: string;
  /**
   * What the blocks cover: the whole site from its first expense to this
   * month ("all", the default), or one year ("2026": its twelve months). The
   * two refund figures are a state of today and stay whole-site.
   */
  period?: ChartPeriod;
}

/** In a wide chart the amounts stand on two lines above the plot; one line is this high. */
const AMOUNT_LINE_PX = 22;
/** From this many month columns on, "Chi theo tháng" takes the whole row. */
const WIDE_FROM = 7;

function localToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function Card({
  title,
  sub,
  children,
  testId,
  className = "",
}: {
  title: string;
  sub?: string;
  children: React.ReactNode;
  testId: string;
  className?: string;
}) {
  return (
    <section className={`folio-card min-w-0 p-5 ${className}`} aria-label={title} data-testid={testId}>
      <h2 className="text-step-4 font-semibold">{title}</h2>
      {sub ? (
        <p className="text-step-2 mt-0.5" style={{ color: "var(--muted)" }}>
          {sub}
        </p>
      ) : null}
      {children}
    </section>
  );
}

/** A horizontal bar on an outlined track (the outline keeps an empty bar visible). */
function Bar({ pct, color }: { pct: number; color: string }) {
  return (
    <span
      aria-hidden="true"
      className="block h-[calc(10px/var(--zoom-here))] min-w-0 overflow-hidden rounded-full border"
      style={{ background: "var(--paper-2)", borderColor: "var(--line-2)" }}
    >
      <span className="block h-full rounded-full" style={{ width: `${Math.max(0, Math.min(100, pct))}%`, background: color }} />
    </span>
  );
}

export function ExpenseCharts({
  invoices,
  spentByPurse,
  listHref,
  refundableHref,
  newExpenseHref,
  overviewHref,
  moneyFlowHref,
  today = localToday(),
  period = "all",
}: ExpenseChartsProps) {
  const t = useTranslations("invoices");
  const locale = useLocale();
  const chartLink = useChartLink();
  // More months than fit scroll sideways: the latest month is the one in view.
  const plotRef = useRef<HTMLDivElement>(null);
  const monthCount = invoices ? buildExpenseMonths(invoices, { period, today }).length : 0;
  useEffect(() => {
    const plot = plotRef.current;
    if (plot && plot.scrollWidth > plot.clientWidth) plot.scrollLeft = plot.scrollWidth;
  }, [monthCount, period]);

  if (invoices === null) {
    return (
      <div className="space-y-5" aria-busy="true" data-testid="expense-charts-loading">
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
          <Skeleton className="h-[calc(420px/var(--zoom-here))]" />
          <Skeleton className="h-[calc(420px/var(--zoom-here))]" />
          <Skeleton className="h-[calc(380px/var(--zoom-here))]" />
          <Skeleton className="h-[calc(380px/var(--zoom-here))]" />
        </div>
      </div>
    );
  }

  const months = buildExpenseMonths(invoices, { period, today });
  // A year: its rows only, and every link into the ledger says the year.
  const year = period === "all" ? null : period;
  const scoped = invoicesOfPeriod(invoices, period);
  const wide = months.length >= WIDE_FROM;
  if (months.length === 0) {
    return (
      <div className="folio-card" data-testid="expense-charts-empty">
        <EmptyState
          icon={BarChart3}
          title={t("charts.empty")}
          action={
            newExpenseHref ? (
              <Button asChild>
                <Link href={newExpenseHref}>
                  <Plus className="mr-1 h-4 w-4" aria-hidden />
                  {t("newInvoice")}
                </Link>
              </Button>
            ) : undefined
          }
        />
      </div>
    );
  }

  const href = (filters: Parameters<typeof expenseListHref>[1]) =>
    expenseListHref(listHref, filters.month ? filters : { ...filters, year });
  const expenses = (n: number) => t("charts.expenseCount", { n });
  const typeName = (type: ExpenseType) => t(`types.${type}`);
  const purseName = (purse: PurseColumn) => t(`filters.purse.${purseFilterOf(purse)}`);
  const monthName = (key: string) => capitalizeFirst(formatMonthName(key, locale), locale);

  // ── Chi theo tháng ────────────────────────────────────────────────────────
  const maxMonth = Math.max(1, ...months.map((m) => m.total));
  const currentKey = today.slice(0, 7);
  const runningMonth = months.some((m) => m.key === currentKey) ? currentKey : null;
  // The first column whose ledger list is longer than its count: the note quotes it.
  const noteMonth = months.find((m) => m.ledgerCount !== m.count) ?? null;

  // ── Chi theo loại ─────────────────────────────────────────────────────────
  // The whole site: the server's table. A year: the same rule over that year's rows.
  const table = year ? buildTypePurseTableFromInvoices(scoped, invoices) : buildTypePurseTable(spentByPurse);
  // Without the server's table (an older API) the type bars add the months up.
  const typeRows = EXPENSE_TYPES.map((type) => {
    const fromTable = table?.rows.find((r) => r.type === type)?.sum;
    return (
      fromTable ?? {
        total: Math.round(months.reduce((s, m) => s + m.byType[type], 0) * 100) / 100,
        count: scoped.filter((inv) => inv.type === type).length,
      }
    );
  }).map((sum, i) => ({ type: EXPENSE_TYPES[i], ...sum }));
  const typesTotal = typeRows.reduce((s, r) => s + Math.max(0, r.total), 0);
  const maxType = Math.max(1, ...typeRows.map((r) => r.total));
  const returns = scoped.filter((inv) => inv.type === "return");
  const returnsTotal = returns.reduce((s, inv) => s + inv.total_amount, 0);
  const othersInLedger = ledgerCounts(invoices, { type: "others", year });

  // ── Đang chờ hoàn: the strip's two figures, each on its own ─────────────────
  const company = computePendingRefunds(invoices);
  const bank = computeBankOutstanding(invoices);
  const refundHref = (channel: "company" | "bank") =>
    `${refundableHref}${refundableHref.includes("?") ? "&" : "?"}channel=${channel}`;

  // ── Loại chi × quỹ trả: where the ledger lists more rows than the cell counts ──
  const landings: string[] = [];
  if (table) {
    for (const row of table.rows) {
      for (const purse of PURSE_COLUMNS) {
        const landed = ledgerCounts(invoices, { type: row.type, purse: purseFilterOf(purse), year }).rows;
        if (landed !== row.cells[purse].count) {
          landings.push(
            t("charts.table.landingCell", { type: typeName(row.type), purse: purseName(purse), n: landed })
          );
        }
      }
    }
    for (const purse of PURSE_COLUMNS) {
      const landed = ledgerCounts(invoices, { purse: purseFilterOf(purse), year }).rows;
      if (landed !== table.columns[purse].count) {
        landings.push(t("charts.table.landingColumn", { purse: purseName(purse), n: landed }));
      }
    }
  }

  // ── Chi nhiều nhất cho ai ─────────────────────────────────────────────────
  const suppliers = buildTopSuppliers(scoped, 5);
  const maxSupplier = Math.max(1, ...suppliers.map((s) => s.total));

  const shareText = (part: number) => {
    const share = shareOf(part, typesTotal);
    return share.kind === "belowOne"
      ? t("charts.belowOne")
      : formatPercent(share.kind === "percent" ? share.value : 0);
  };
  const cellClass =
    "block rounded-[6px] px-1.5 py-1 text-right hover:bg-[var(--paper-2)]";

  return (
    <div className="space-y-5" data-testid="expense-charts">
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <Card
          title={t("charts.byMonth.title")}
          sub={t("charts.byMonth.sub")}
          testId="expense-chart-months"
          className={wide ? "xl:col-span-2" : ""}
        >
          <div className="mt-5 overflow-x-auto" ref={plotRef} data-testid="expense-chart-months-plot">
            <ul
              className={`grid items-start ${wide ? "gap-x-1.5 px-3" : "gap-x-3"}`}
              style={{
                gridTemplateColumns: `repeat(${months.length}, minmax(calc(${wide ? 64 : 92}px/var(--zoom-here)), 1fr))`,
              }}
            >
              {months.map((m, index) => {
                // Twelve columns are narrower than an amount with its cents:
                // the amounts then stand above the plot on two lines, one
                // column in two on each, so each has the width of two columns
                // and none touches its neighbour.
                const lowerLine = index % 2 === 1;
                const emptyMonth = m.count === 0 && m.total === 0;
                const amount = (
                  <span
                    className={`num text-step-2 whitespace-nowrap font-semibold ${wide ? "block" : "mb-1.5"}`}
                    style={{
                      ...(emptyMonth ? { color: "var(--muted)", fontWeight: 400 } : null),
                      ...(wide
                        ? {
                            height: `calc(${2 * AMOUNT_LINE_PX}px / var(--zoom-here))`,
                            paddingTop: lowerLine ? `calc(${AMOUNT_LINE_PX}px / var(--zoom-here))` : 0,
                          }
                        : null),
                    }}
                    data-testid={`expense-chart-month-${m.key}-amount`}
                  >
                    {/* A month with no row at all prints no 0,00 €: an empty
                        column says it, and the column's label still reads it. */}
                    {emptyMonth && m.ledgerCount === 0 ? null : formatEUR(m.total)}
                  </span>
                );
                const label = `${capitalizeFirst(formatMonthYear(m.key, locale), locale)} · ${formatEUR(m.total)} · ${expenses(m.count)}`;
                const barPx = m.total > 0 ? Math.max(4, Math.round((m.total / maxMonth) * PLOT_PX)) : 0;
                const positive = EXPENSE_TYPES.reduce((s, type) => s + Math.max(0, m.byType[type]), 0);
                return (
                  <li key={m.key} className="min-w-0">
                    <div
                      {...chartLink(href({ month: m.key }), `${label} · ${t("charts.openLedger")}`)}
                      className="group flex flex-col items-center rounded-[8px] pt-1"
                      data-testid={`expense-chart-month-${m.key}`}
                    >
                      {wide ? amount : null}
                      <div
                        className="flex w-full flex-col items-center justify-end border-b"
                        style={{
                          height: `calc(${wide ? PLOT_PX + 4 : PLOT_PX + 28}px / var(--zoom-here))`,
                          borderColor: "var(--line-strong)",
                        }}
                      >
                        {wide ? null : amount}
                        <span
                          aria-hidden="true"
                          className="flex w-[62%] max-w-[calc(132px/var(--zoom-here))] flex-col-reverse overflow-hidden rounded-t-[3px] group-hover:opacity-90"
                          style={{ height: `calc(${barPx}px / var(--zoom-here))` }}
                        >
                          {EXPENSE_TYPES.map((type) =>
                            m.byType[type] > 0 ? (
                              <span
                                key={type}
                                className="block w-full border-t border-[var(--card-paper)] first:border-t-0"
                                style={{ flex: `${m.byType[type] / (positive || 1)} 1 0%`, background: TYPE_COLOR[type] }}
                                data-testid={`expense-chart-month-${m.key}-${type}`}
                              />
                            ) : null
                          )}
                        </span>
                      </div>
                      <span
                        className={`text-step-2 mt-2 block text-center ${m.key === runningMonth ? "font-semibold" : ""}`}
                        style={{ color: m.key === runningMonth ? "var(--ink)" : "var(--ink-2, var(--ink))" }}
                      >
                        {monthName(m.key)}
                      </span>
                      {/* A month with no row at all: its name and its empty column say it. */}
                      {wide && emptyMonth && m.ledgerCount === 0 ? null : (
                        <>
                          <span className="num text-step-2 block text-center" style={{ color: "var(--muted)" }}>
                            {expenses(m.count)}
                          </span>
                          <span
                            className="num text-step-2 block text-center"
                            style={{ color: "var(--muted)" }}
                            data-testid={`expense-chart-month-${m.key}-ledger`}
                          >
                            {t("charts.byMonth.ledgerRows", { n: m.ledgerCount })}
                          </span>
                        </>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
          <ul className="text-step-2 mt-4 flex flex-wrap gap-x-5 gap-y-1" style={{ color: "var(--muted)" }}>
            {EXPENSE_TYPES.map((type) => (
              <li key={type} className="inline-flex items-center gap-1.5">
                <span aria-hidden="true" className="size-[calc(10px/var(--zoom-here))] rounded-[2px]" style={{ background: TYPE_COLOR[type] }} />
                {typeName(type)}
              </li>
            ))}
          </ul>
          <p className="text-step-2 mt-3" style={{ color: "var(--muted)" }} data-testid="expense-chart-months-note">
            {runningMonth
              ? `${t("charts.byMonth.toDate", { month: monthName(runningMonth), day: formatDate(today).slice(0, 5) })} `
              : null}
            {noteMonth
              ? t("charts.byMonth.note", { n: noteMonth.ledgerCount })
              : t("charts.byMonth.noteSame")}
          </p>
        </Card>

        <div className={`folio-card min-w-0 p-5 ${wide ? "xl:order-2" : ""}`}>
          <section aria-label={t("charts.byType.title")} data-testid="expense-chart-types">
            <h2 className="text-step-4 font-semibold">{t("charts.byType.title")}</h2>
            <p className="text-step-2 mt-0.5" style={{ color: "var(--muted)" }}>
              {t("charts.byType.sub")}
              {returns.length > 0 ? (
                <AmountText>{` ${t("charts.byType.returns", { n: returns.length, sum: formatEUR(returnsTotal) })}`}</AmountText>
              ) : null}
            </p>
            <ul className="mt-4 space-y-2">
              {typeRows.map((row) => (
                <li key={row.type}>
                  <div
                    {...chartLink(
                      href({ type: row.type }),
                      `${typeName(row.type)} · ${formatEUR(row.total)} · ${expenses(row.count)} · ${t("charts.openLedger")}`
                    )}
                    className="grid grid-cols-[calc(158px/var(--zoom-here))_minmax(0,1fr)_auto] items-center gap-x-3 rounded-[8px] py-1 hover:bg-[var(--paper-2)]"
                    data-testid={`expense-chart-type-${row.type}`}
                  >
                    <span className="min-w-0">
                      <span className="text-step-3 block font-medium">{typeName(row.type)}</span>
                      <span className="num text-step-2 block whitespace-nowrap" style={{ color: "var(--muted)" }}>
                        {expenses(row.count)} · {shareText(row.total)}
                      </span>
                    </span>
                    <Bar pct={(row.total / maxType) * 100} color={TYPE_COLOR[row.type]} />
                    <span className="num text-step-3 whitespace-nowrap text-right font-semibold">{formatEUR(row.total)}</span>
                  </div>
                </li>
              ))}
            </ul>
            <p className="text-step-2 mt-3" style={{ color: "var(--muted)" }} data-testid="expense-chart-types-note">
              {t("charts.byType.note")}
              {othersInLedger.rows !== othersInLedger.expenses
                ? ` ${t("charts.byType.othersNote", {
                    type: typeName("others"),
                    rows: othersInLedger.rows,
                    n: othersInLedger.expenses,
                    cash: othersInLedger.rows - othersInLedger.expenses,
                  })}`
                : null}
            </p>
          </section>

          <section
            className="mt-5 border-t pt-5"
            style={{ borderColor: "var(--line)" }}
            aria-label={t("charts.refunds.title")}
            data-testid="expense-chart-refunds"
          >
            <h2 className="text-step-3 font-semibold">
              {t("charts.refunds.title")}
              {year ? (
                <span className="text-step-2 font-normal" style={{ color: "var(--muted)" }} data-testid="expense-chart-refunds-scope">
                  {" "}
                  · {t("charts.wholeSite")}
                </span>
              ) : null}
            </h2>
            <div className="mt-3 grid grid-cols-2 gap-3">
              {(
                [
                  ["company", t("listFirst.strip.awaitingCompany"), company],
                  ["bank", t("listFirst.strip.awaitingBank"), bank],
                ] as const
              ).map(([channel, label, figure]) => (
                <Link
                  key={channel}
                  href={refundHref(channel)}
                  className="block min-w-0 rounded-[10px] border px-3.5 py-3 hover:bg-[var(--paper-2)]"
                  style={{ borderColor: "var(--line-2)" }}
                  aria-label={`${label} · ${t("listFirst.strip.items", { n: figure.count })} · ${formatEUR(figure.total)}`}
                  data-testid={`expense-chart-refund-${channel}`}
                >
                  <span className="text-step-3 block font-medium">{label}</span>
                  <span className="num text-step-2 block" style={{ color: "var(--muted)" }}>
                    {t("listFirst.strip.items", { n: figure.count })}
                  </span>
                  <span className="num text-step-5 mt-1 block whitespace-nowrap font-semibold">{formatEUR(figure.total)}</span>
                </Link>
              ))}
            </div>
            <p className="text-step-2 mt-3" style={{ color: "var(--muted)" }}>
              {t("charts.refunds.separate")}
            </p>
          </section>
        </div>

        {table ? (
          <Card title={t("charts.table.title")} sub={t("charts.table.sub")} testId="expense-chart-table" className={wide ? "xl:order-1" : ""}>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full border-collapse">
                <thead>
                  <tr className="text-step-2" style={{ color: "var(--muted)" }}>
                    <th className="py-2 text-left font-medium">
                      <span className="sr-only">{t("charts.table.type")}</span>
                    </th>
                    {PURSE_COLUMNS.map((purse) => (
                      <th key={purse} scope="col" className="px-1.5 py-2 text-right align-bottom font-medium">
                        {purseName(purse)}
                      </th>
                    ))}
                    <th scope="col" className="px-1.5 py-2 text-right align-bottom font-medium">
                      {t("charts.table.total")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {table.rows.map((row) => (
                    <tr key={row.type} className="border-t" style={{ borderColor: "var(--line)" }}>
                      <th scope="row" className="text-step-3 py-2 pr-2 text-left font-medium">
                        <span className="inline-flex items-center gap-2 whitespace-nowrap">
                          <span aria-hidden="true" className="size-[calc(10px/var(--zoom-here))] rounded-[2px]" style={{ background: TYPE_COLOR[row.type] }} />
                          {typeName(row.type)}
                        </span>
                      </th>
                      {PURSE_COLUMNS.map((purse) => {
                        const cell = row.cells[purse];
                        return (
                          <td key={purse} className="py-1.5 align-top">
                            <Link
                              href={href({ type: row.type, purse: purseFilterOf(purse) })}
                              className={cellClass}
                              aria-label={`${typeName(row.type)} × ${purseName(purse)} · ${formatEUR(cell.total)} · ${expenses(cell.count)} · ${t("charts.openLedger")}`}
                              data-testid={`expense-chart-cell-${row.type}-${purse}`}
                            >
                              <span
                                className="num text-step-3 block whitespace-nowrap"
                                style={cell.count === 0 ? { color: "var(--muted)" } : undefined}
                              >
                                {formatEUR(cell.total)}
                              </span>
                              <span className="num text-step-2 block whitespace-nowrap" style={{ color: "var(--muted)" }}>
                                {expenses(cell.count)}
                              </span>
                            </Link>
                          </td>
                        );
                      })}
                      <td className="py-1.5 align-top">
                        <Link
                          href={href({ type: row.type })}
                          className={cellClass}
                          aria-label={`${typeName(row.type)} · ${formatEUR(row.sum.total)} · ${expenses(row.sum.count)} · ${t("charts.openLedger")}`}
                          data-testid={`expense-chart-cell-${row.type}-sum`}
                        >
                          <span className="num text-step-3 block whitespace-nowrap font-semibold">{formatEUR(row.sum.total)}</span>
                          <span className="num text-step-2 block whitespace-nowrap" style={{ color: "var(--muted)" }}>
                            {expenses(row.sum.count)}
                          </span>
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t" style={{ borderColor: "var(--line-strong)" }}>
                    <th scope="row" className="text-step-3 py-2 pr-2 text-left font-semibold">
                      {t("charts.table.total")}
                    </th>
                    {PURSE_COLUMNS.map((purse) => {
                      const cell = table.columns[purse];
                      return (
                        <td key={purse} className="py-1.5 align-top">
                          <Link
                            href={href({ purse: purseFilterOf(purse) })}
                            className={cellClass}
                            aria-label={`${purseName(purse)} · ${formatEUR(cell.total)} · ${expenses(cell.count)} · ${t("charts.openLedger")}`}
                            data-testid={`expense-chart-cell-sum-${purse}`}
                          >
                            <span className="num text-step-3 block whitespace-nowrap font-semibold">{formatEUR(cell.total)}</span>
                            <span className="num text-step-2 block whitespace-nowrap" style={{ color: "var(--muted)" }}>
                              {expenses(cell.count)}
                            </span>
                          </Link>
                        </td>
                      );
                    })}
                    <td className="px-1.5 py-2.5 text-right align-top" data-testid="expense-chart-cell-sum-sum">
                      <span className="num text-step-3 block whitespace-nowrap font-semibold">{formatEUR(table.sum.total)}</span>
                      <span className="num text-step-2 block whitespace-nowrap" style={{ color: "var(--muted)" }}>
                        {expenses(table.sum.count)}
                      </span>
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
            <p className="text-step-2 mt-3" style={{ color: "var(--muted)" }} data-testid="expense-chart-table-note">
              {landings.length > 0
                ? t("charts.table.note", { list: landings.join("; ") })
                : t("charts.table.noteSame")}
            </p>
          </Card>
        ) : null}

        <Card title={t("charts.suppliers.title")} sub={t("charts.suppliers.sub", { type: typeName("materials_services"), n: suppliers.length })} testId="expense-chart-suppliers" className={wide ? "xl:order-3 xl:col-span-2" : ""}>
          {suppliers.length === 0 ? (
            <p className="text-step-3 mt-4" style={{ color: "var(--muted)" }}>
              {t("charts.suppliers.empty")}
            </p>
          ) : (
            <ul className="mt-4 space-y-2">
              {suppliers.map((s) => (
                <li key={s.name}>
                  <div
                    {...chartLink(
                      href({ q: s.name }),
                      `${s.name} · ${formatEUR(s.total)} · ${expenses(s.count)} · ${t("charts.openLedger")}`
                    )}
                    className="grid grid-cols-[calc(132px/var(--zoom-here))_minmax(0,1fr)_auto] items-center gap-x-3 rounded-[8px] py-1 hover:bg-[var(--paper-2)]"
                    data-testid="expense-chart-supplier"
                  >
                    <span className="min-w-0">
                      <span className="text-step-3 block truncate font-medium" title={s.name}>
                        {s.name}
                      </span>
                      <span className="num text-step-2 block" style={{ color: "var(--muted)" }}>
                        {expenses(s.count)}
                      </span>
                    </span>
                    <Bar pct={(s.total / maxSupplier) * 100} color={TYPE_COLOR.materials_services} />
                    <span className="num text-step-3 whitespace-nowrap text-right font-semibold">{formatEUR(s.total)}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <p className="text-step-2" style={{ color: "var(--muted)" }} data-testid="expense-charts-links">
        {t("charts.elsewhere")}{" "}
        {(
          [
            [overviewHref, t("charts.links.overview")],
            [moneyFlowHref, t("charts.links.moneyFlow")],
            [refundableHref, t("charts.links.refunds")],
          ] as const
        ).map(([to, label]) =>
          to ? (
            <Link
              key={label}
              href={to}
              className="mr-3 inline-block whitespace-nowrap font-medium underline underline-offset-2"
              style={{ color: "var(--accent-ink)" }}
            >
              {label} ›
            </Link>
          ) : null
        )}
      </p>
    </div>
  );
}

