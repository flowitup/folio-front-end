"use client";

/**
 * Tile "Lương chưa trả" of "Tổng quan công ty" (S3-WEB-17, option A), drawn
 * in sprint-4/design/company-overview/.
 *
 * One row per month from `totals.labor_unpaid.by_month` of
 * GET /companies/<id>/overview, then "Cộng" (the model has checked that the
 * months add up to it). The month of `as_of` says "· đến <date>". No total
 * while a site is missing; states follow the Q1 tile.
 */

import { useTranslations } from "next-intl";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDate, formatEURExact } from "@/lib/utils/formatters";
import type { CompanyTilesModel } from "@/lib/dashboard/company-overview";
import { keepTogether } from "@/lib/dashboard/keep-together";

export interface CompanyLaborTileProps {
  /** null while the answer is loading. */
  model: CompanyTilesModel | null;
  /** `as_of` of the answer, "YYYY-MM-DD". */
  asOf: string;
  onRetry?: () => void;
}

/** "2026-11" → "11/2026". */
function monthLabel(month: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(month);
  return m ? `${m[2]}/${m[1]}` : month;
}

export function CompanyLaborTile({ model, asOf, onRetry }: CompanyLaborTileProps) {
  const t = useTranslations("dashboard.companyLabor");
  const tState = useTranslations("dashboard.companyFunds");

  if (model === null) {
    return (
      <section className="rounded-xl border bg-card px-4 py-3.5" aria-busy="true" aria-label={t("loading")}>
        <Skeleton className="h-4 w-32" />
        <Skeleton className="mt-4 h-8 w-full" />
        <Skeleton className="mt-2 h-8 w-full" />
        <Skeleton className="mt-2 h-8 w-full" />
      </section>
    );
  }

  if (model.status !== "ready") {
    return (
      <section className="rounded-xl border bg-card px-4 py-3.5" aria-labelledby="company-labor-title">
        <h3 id="company-labor-title" className="text-sm font-semibold">
          {t("heading")}
        </h3>
        {model.status === "partial" ? (
          <p role="status" className="mt-2 text-sm text-muted-foreground">
            {tState("partial", { count: model.missing })}
          </p>
        ) : (
          <div role="alert" className="mt-2 flex items-center gap-3 text-sm">
            <span>{tState("error")}</span>
            {onRetry ? (
              <button type="button" onClick={onRetry} className="min-h-11 font-medium underline underline-offset-2">
                {tState("retry")}
              </button>
            ) : null}
          </div>
        )}
      </section>
    );
  }

  const { months, total } = model.tiles.labor;
  const date = formatDate(asOf);
  const asOfMonth = asOf.slice(0, 7);

  return (
    <section className="rounded-xl border bg-card px-4 py-3.5" aria-labelledby="company-labor-title">
      <h3 id="company-labor-title" className="text-sm font-semibold">
        {t("heading")}
      </h3>
      <dl className="mt-2">
        {months.map(({ month, amount }) => (
          <div key={month} className="flex items-center gap-x-2 py-1.5">
            <dt className="text-sm">
              {month === asOfMonth ? keepTogether(t("monthToDate", { month: monthLabel(month), date })) : monthLabel(month)}
            </dt>
            <dd className="ml-auto tabular-nums">{formatEURExact(amount.text)}</dd>
          </div>
        ))}
        <div className="flex items-center gap-x-2 border-t py-1.5">
          <dt className="text-sm font-semibold">{t("total")}</dt>
          <dd className="ml-auto font-semibold tabular-nums">{formatEURExact(total.text)}</dd>
        </div>
      </dl>
      <p className="mt-3 text-xs text-muted-foreground">{keepTogether(t("note", { date }))}</p>
    </section>
  );
}
