"use client";

/**
 * "Lương chưa trả" by site and month on "Tổng quan công ty" (S3-WEB-17,
 * sprint-3 po.md §17.5 item 6, PO W6-16 (2)), as drawn in
 * sprint-4/design/company-overview/company-1280: the company's months with
 * their amounts, then one row per site with a debt, largest first: the name
 * as stored, its total, a bar of its months and the line "Tháng 11: … ·
 * tháng 12: …" (every month of the company, 0,00 € included).
 *
 * Every figure is served (`companyWagesBySite`); the bar's widths are shares
 * of the largest row, drawn only. States follow the tiles.
 */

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
  onRetry?: () => void;
}

/** "2026-11" → "11". */
const monthNumber = (month: string) => String(Number(month.slice(5, 7)));

/** Month colours, oldest first, as drawn (ink, then the second series). */
const MONTH_FILL = ["var(--ink)", "var(--series-3)", "var(--series-2)", "var(--series-1)"];

export function CompanyWagesBySite({ answer, laborHref, onRetry }: CompanyWagesBySiteProps) {
  const t = useTranslations("companyTable.wages");
  const tLabor = useTranslations("dashboard.companyLabor");
  const tState = useTranslations("dashboard.companyFunds");
  const locale = useLocale();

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
      <section className="rounded-xl border bg-card px-5 py-4 lg:max-w-[560px]" aria-busy="true" aria-label={tLabor("loading")} data-testid="company-wages-by-site">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="mt-4 h-10 w-full" />
        <Skeleton className="mt-3 h-10 w-full" />
      </section>
    );
  }

  const model = companyWagesBySite(answer, locale);
  if (model.status === "error") {
    return (
      <section className="rounded-xl border bg-card px-5 py-4 lg:max-w-[560px]" aria-labelledby="company-wages-title" data-testid="company-wages-by-site">
        {head}
        <div role="alert" className="mt-2 flex items-center gap-3 text-sm">
          <span>{tState("error")}</span>
          {onRetry ? (
            <button type="button" onClick={onRetry} className="min-h-11 font-medium underline underline-offset-2">
              {tState("retry")}
            </button>
          ) : null}
        </div>
      </section>
    );
  }

  const { months, rows, failed } = model;
  // Nobody is owed anywhere: no card (no title without rows, PO W6-16 (1)).
  if (rows.length === 0 && failed.length === 0) return null;
  const largest = rows[0]?.total.cents ?? 0;
  const fillOf = (i: number) => MONTH_FILL[Math.min(i, MONTH_FILL.length - 1)];
  const monthKeys = rows[0]?.months.map((m) => m.month) ?? months?.map((m) => m.month) ?? [];

  return (
    <section className="rounded-xl border bg-card px-5 py-4 lg:max-w-[560px]" aria-labelledby="company-wages-title" data-testid="company-wages-by-site">
      {head}
      {months && months.length > 0 ? (
        <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm" data-testid="company-wages-months">
          {months.map((m) => (
            <li key={m.month} className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <i aria-hidden="true" className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: fillOf(monthKeys.indexOf(m.month)) }} />
              {t("legendMonth", { month: monthNumber(m.month) })} <b className="font-semibold tabular-nums">{formatEURExact(m.amount.text)}</b>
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
              {row.months
                .map((m, i) => t(i === 0 ? "rowMonthFirst" : "rowMonth", { month: monthNumber(m.month), amount: formatEURExact(m.amount.text) }))
                .join(" · ")}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
