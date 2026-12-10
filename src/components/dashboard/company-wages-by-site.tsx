"use client";

/**
 * "Lương chưa trả" by site and month on "Tổng quan công ty" (S3-WEB-17,
 * sprint-3 po.md §17.5 item 6, PO W6-16 (2)), as drawn in
 * sprint-4/design/company-overview/company-1280: the company's months with
 * their amounts, then one row per site with a debt, largest first: the name
 * as stored, its total, a bar of its months and the line "Tháng 11: … ·
 * tháng 12: …" (every month of the company, 0,00 € included).
 *
 * Under the sites, "Thợ chờ lương nhiều nhất" (PO W6-14, W7-3): the served
 * workers still owed, the first seven as drawn, "Xem cả {n} thợ" opens them
 * all in place; the caption's counts are the rows shown and `worker_count`.
 * No list while `totals` is withheld (a failed site) or the field is absent.
 *
 * Every figure is served (`companyWagesBySite`); the bar's widths are shares
 * of the largest row, drawn only. States follow the tiles.
 */

import { useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDate, formatEURExact } from "@/lib/utils/formatters";
import { companyWagesBySite } from "@/lib/dashboard/company-wages-by-site";
import { keepTogether } from "@/lib/dashboard/keep-together";
import type { CompanyOverviewResponse } from "@/lib/api/company-overview-api";

export interface CompanyWagesBySiteProps {
  /** The overview answer; null while it is loading. */
  answer: CompanyOverviewResponse | null;
  /** "Mở Nhân công". */
  laborHref?: string | null;
}

/** Rows of "Thợ chờ lương nhiều nhất" before "Xem cả {n} thợ" (D1 company-1280: 7). */
export const OWED_WORKERS_SHOWN = 7;

/**
 * A month's name in the block: "2026-11" → "11" for a month of the year of
 * `as_of`, as drawn; a month of another year keeps its year in the tile's
 * own form, "2025-12" → "12/2025", so that two months still owed never share
 * a name and last December is never read as this one (PO W7-7).
 */
export const monthName = (month: string, asOf: string | undefined) =>
  asOf && month.slice(0, 4) !== asOf.slice(0, 4) ? `${month.slice(5, 7)}/${month.slice(0, 4)}` : String(Number(month.slice(5, 7)));

/** Month colours, oldest first, as drawn (ink, then the second series). */
const MONTH_FILL = ["var(--ink)", "var(--series-3)", "var(--series-2)", "var(--series-1)"];

export function CompanyWagesBySite({ answer, laborHref }: CompanyWagesBySiteProps) {
  const t = useTranslations("companyTable.wages");
  const tPage = useTranslations("companyTable.page");
  const tCompany = useTranslations("dashboard.company");
  const [allWorkers, setAllWorkers] = useState(false);
  const tLabor = useTranslations("dashboard.companyLabor");
  const tState = useTranslations("dashboard.companyFunds");
  const locale = useLocale();
  const asOf = answer?.as_of;

  const head = (
    <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
      <div className="min-w-0">
        <h2 id="company-wages-title" className="text-base font-semibold">
          {t("title")}
        </h2>
        {answer ? <p className="mt-0.5 text-xs text-muted-foreground">{keepTogether(t("sub", { date: formatDate(answer.as_of) }))}</p> : null}
      </div>
      {laborHref ? (
        <Link href={laborHref} className="inline-flex min-h-11 items-center gap-1 text-sm font-medium" style={{ color: "var(--accent-ink)" }}>
          {t("openLabor")}
          <ArrowRight size={14} aria-hidden="true" />
        </Link>
      ) : null}
    </div>
  );

  if (answer === null) {
    return (
      <section className="rounded-xl border bg-card px-5 py-4" aria-busy="true" aria-label={tLabor("loading")} data-testid="company-wages-by-site">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="mt-4 h-10 w-full" />
        <Skeleton className="mt-3 h-10 w-full" />
      </section>
    );
  }

  const model = companyWagesBySite(answer, locale);
  if (model.status === "error") {
    return (
      <section className="rounded-xl border bg-card px-5 py-4" aria-labelledby="company-wages-title" data-testid="company-wages-by-site">
        {head}
        <p role="alert" className="mt-2 text-sm">
          {tState("error")}
        </p>
      </section>
    );
  }

  const { months, rows, failed, workers } = model;
  // Nobody is owed anywhere: no card (no title without rows, PO W6-16 (1)).
  if (rows.length === 0 && failed.length === 0) return null;
  const largest = rows[0]?.total.cents ?? 0;
  const fillOf = (i: number) => MONTH_FILL[Math.min(i, MONTH_FILL.length - 1)];
  const monthKeys = rows[0]?.months.map((m) => m.month) ?? months?.map((m) => m.month) ?? [];

  return (
    <section className="rounded-xl border bg-card px-5 py-4" aria-labelledby="company-wages-title" data-testid="company-wages-by-site">
      {head}
      {months && months.length > 0 ? (
        <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm" data-testid="company-wages-months">
          {months.map((m) => (
            <li key={m.month} className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <i aria-hidden="true" className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: fillOf(monthKeys.indexOf(m.month)) }} />
              {t("legendMonth", { month: monthName(m.month, asOf) })} <b className="font-semibold tabular-nums">{formatEURExact(m.amount.text)}</b>
            </li>
          ))}
        </ul>
      ) : null}
      {failed.length > 0 ? (
        <p role="status" className="mt-2 text-sm text-muted-foreground" data-testid="company-wages-partial">
          {tState("partial", { count: failed.length })}
        </p>
      ) : null}
      <ul className="mt-2">
        {rows.map((row) => (
          <li key={row.id} className="grid grid-cols-[1fr_auto] items-end gap-x-3 gap-y-1 border-t py-2 text-[13px]" data-wages-site={row.id}>
            <span className="leading-snug">{row.name}</span>
            <b className="text-right font-semibold tabular-nums">{formatEURExact(row.total.text)}</b>
            <span aria-hidden="true" className="col-span-2 flex h-2.5 gap-0.5">
              {row.months.map((m, i) =>
                m.amount.cents > 0 && largest > 0 ? (
                  <i key={m.month} className="block rounded-[2px]" style={{ width: `${(m.amount.cents / largest) * 100}%`, background: fillOf(i) }} />
                ) : null,
              )}
            </span>
            <span className="col-span-2 text-xs text-muted-foreground">
              {keepTogether(
                row.months
                  .map((m, i) => t(i === 0 ? "rowMonthFirst" : "rowMonth", { month: monthName(m.month, asOf), amount: formatEURExact(m.amount.text) }))
                  .join(" · "),
              )}
            </span>
          </li>
        ))}
      </ul>
      {workers && workers.rows.length > 0 ? (
        <div className="mt-3" data-testid="company-owed-workers">
          <table className="w-full table-fixed text-[13px]">
            <colgroup>
              <col className="w-[58%]" />
              <col className="w-[18%]" />
              <col />
            </colgroup>
            <thead>
              <tr className="text-left text-xs text-muted-foreground">
                <th scope="col" className="py-1.5 font-medium">
                  {t("workersTitle")}
                </th>
                <th scope="col" className="py-1.5 font-medium">
                  {t("colMonths")}
                </th>
                <th scope="col" className="py-1.5 text-right font-medium">
                  {t("colOwed")}
                </th>
              </tr>
            </thead>
            <tbody>
              {(allWorkers ? workers.rows : workers.rows.slice(0, OWED_WORKERS_SHOWN)).map((w) => (
                <tr key={w.key} className="border-t align-top" data-owed-worker={w.key}>
                  <td className="py-1.5 pr-2">
                    <span className="block leading-snug">{w.name}</span>
                    <span className="block text-xs text-muted-foreground">{w.sites.join(", ")}</span>
                  </td>
                  <td className="py-1.5 pr-2">{keepTogether(w.months.map((m) => t("workerMonth", { month: monthName(m, asOf) })).join(" + "))}</td>
                  <td className="whitespace-nowrap py-1.5 text-right font-semibold tabular-nums">{formatEURExact(w.amount.text)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="mt-1 flex flex-wrap items-center justify-between gap-x-3">
            <p className="py-1 text-xs text-muted-foreground" data-testid="company-owed-workers-caption">
              {tPage("wagesCaption", { shown: allWorkers ? workers.rows.length : Math.min(OWED_WORKERS_SHOWN, workers.rows.length), total: workers.count })}
            </p>
            {workers.rows.length > OWED_WORKERS_SHOWN ? (
              <button type="button" aria-expanded={allWorkers} onClick={() => setAllWorkers((v) => !v)} className="min-h-11 text-sm font-medium" style={{ color: "var(--accent-ink)" }}>
                {allWorkers ? tCompany("showLess") : tCompany("showAll", { count: workers.count })}
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </section>
  );
}
