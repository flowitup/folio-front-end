"use client";

/**
 * Tile "Khách còn nợ" of "Tổng quan công ty" (S3-WEB-17), drawn in
 * sprint-4/design/company-overview/.
 *
 * Three figures from `totals.client_owed` of GET /companies/<id>/overview:
 * overdue, not yet due, and the server's own "Cộng" (`all`). The total is
 * printed, never added here; the model has already checked that the server's
 * three agree. States follow the Q1 tile (its words for "Chưa đủ số" and
 * "Không tải được").
 */

import { useTranslations } from "next-intl";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDate, formatEURExact } from "@/lib/utils/formatters";
import type { CompanyTilesModel } from "@/lib/dashboard/company-overview";
import { keepTogether } from "@/lib/dashboard/keep-together";

/**
 * D1 1.l: "Quá hạn ·" and "Chưa đến hạn ·" are each kept whole, so both rows
 * break after "·" the same way ("Chưa đến hạn ·" then "2 hóa đơn"): the
 * spaces before the first "·" become no-break spaces. Spaces only.
 */
const headWhole = (text: string) => text.replace(/^[^·]*/, (head) => head.replace(/ /g, "\u00A0"));

export interface CompanyClientOwedTileProps {
  /** null while the answer is loading. */
  model: CompanyTilesModel | null;
  /** `as_of` of the answer, "YYYY-MM-DD". */
  asOf: string;
  onRetry?: () => void;
}

export function CompanyClientOwedTile({ model, asOf, onRetry }: CompanyClientOwedTileProps) {
  const t = useTranslations("companyTable.clientOwed");
  const tState = useTranslations("dashboard.companyFunds");

  if (model === null) {
    return (
      <section className="rounded-xl border bg-card px-4 py-3.5" aria-busy="true" aria-label={t("loading")}>
        <Skeleton className="h-4 w-28" />
        <Skeleton className="mt-4 h-5 w-full" />
        <Skeleton className="mt-3 h-5 w-full" />
        <Skeleton className="mt-3 h-5 w-full" />
      </section>
    );
  }

  if (model.status !== "ready") {
    return (
      <section className="rounded-xl border bg-card px-4 py-3.5" aria-labelledby="company-client-owed-title">
        <h3 id="company-client-owed-title" className="text-sm font-semibold">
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

  const { overdue, notDue, total } = model.tiles.clientOwed;
  const date = formatDate(asOf);

  return (
    <section className="rounded-xl border bg-card px-4 py-3.5" aria-labelledby="company-client-owed-title">
      <h3 id="company-client-owed-title" className="text-sm font-semibold">
        {t("heading")}
      </h3>
      <dl className="mt-2">
        <div className="flex items-center gap-x-2 py-1.5" data-owed="overdue">
          <dt className="text-sm">{headWhole(keepTogether(t("overdue", { count: overdue.count })))}</dt>
          <dd className="ml-auto whitespace-nowrap tabular-nums">{formatEURExact(overdue.text)}</dd>
        </div>
        <div className="flex items-center gap-x-2 py-1.5" data-owed="notDue">
          <dt className="text-sm">{headWhole(keepTogether(t("notDue", { count: notDue.count })))}</dt>
          <dd className="ml-auto whitespace-nowrap tabular-nums">{formatEURExact(notDue.text)}</dd>
        </div>
        <div className="flex items-center gap-x-2 border-t py-1.5" data-owed="total">
          <dt className="text-sm font-semibold">{t("total")}</dt>
          <dd className="ml-auto whitespace-nowrap font-semibold tabular-nums">{formatEURExact(total.text)}</dd>
        </div>
      </dl>
      <p className="mt-3 text-xs text-muted-foreground">{keepTogether(t("note", { date }))}</p>
    </section>
  );
}
