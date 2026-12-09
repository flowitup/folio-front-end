"use client";

/**
 * Tile "Chờ hoàn tiền" of "Tổng quan công ty" (S3-WEB-17, option A), drawn
 * in sprint-4/design/company-overview/.
 *
 * Two rows from `totals.refunds` of GET /companies/<id>/overview: what the
 * company owes and what the bank owes. The two are never added together:
 * there is no total row. Each row opens its own list when a link is given.
 * States follow the Q1 tile (its words for "Chưa đủ số" and "Không tải được").
 */

import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDate, formatEURExact } from "@/lib/utils/formatters";
import type { CompanyTilesModel } from "@/lib/dashboard/company-overview";
import { keepTogether } from "@/lib/dashboard/keep-together";

export interface CompanyRefundsTileProps {
  /** null while the answer is loading. */
  model: CompanyTilesModel | null;
  /** `as_of` of the answer, "YYYY-MM-DD". */
  asOf: string;
  companyHref?: string;
  bankHref?: string;
  onRetry?: () => void;
}

export function CompanyRefundsTile({ model, asOf, companyHref, bankHref, onRetry }: CompanyRefundsTileProps) {
  const t = useTranslations("dashboard.companyRefunds");
  const tState = useTranslations("dashboard.companyFunds");

  if (model === null) {
    return (
      <section className="rounded-xl border bg-card px-4 py-3.5" aria-busy="true" aria-label={t("loading")}>
        <Skeleton className="h-4 w-32" />
        <Skeleton className="mt-4 h-11 w-full" />
        <Skeleton className="mt-3 h-11 w-full" />
      </section>
    );
  }

  if (model.status !== "ready") {
    return (
      <section className="rounded-xl border bg-card px-4 py-3.5" aria-labelledby="company-refunds-title">
        <h3 id="company-refunds-title" className="text-sm font-semibold">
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

  const { company, bank } = model.tiles.refunds;
  const rows = [
    { key: "company" as const, row: company, href: companyHref },
    { key: "bank" as const, row: bank, href: bankHref },
  ];

  return (
    <section className="rounded-xl border bg-card px-4 py-3.5" aria-labelledby="company-refunds-title">
      <h3 id="company-refunds-title" className="text-sm font-semibold">
        {t("heading")}
      </h3>
      <ul className="mt-2">
        {rows.map(({ key, row, href }) => {
          const body = (
            <>
              <span className="min-w-0">
                <span className="block text-sm">{t(key)}</span>
                <span className="block text-xs text-muted-foreground">{keepTogether(t("rowSub", { count: row.count, sites: row.sites }))}</span>
              </span>
              <span className="ml-auto font-semibold tabular-nums">{formatEURExact(row.text)}</span>
            </>
          );
          const rowClass = "flex min-h-11 items-center gap-x-2 py-1.5";
          return (
            <li key={key} data-refund={key}>
              {href ? (
                <Link href={href} className={`${rowClass} rounded-md hover:bg-muted/60`}>
                  {body}
                  {/* As drawn: a row that leads somewhere shows its chevron. */}
                  <ChevronRight size={16} aria-hidden="true" className="shrink-0" style={{ color: "var(--muted)" }} />
                </Link>
              ) : (
                <div className={rowClass}>{body}</div>
              )}
            </li>
          );
        })}
      </ul>
      <p className="mt-3 text-xs text-muted-foreground">{keepTogether(t("note", { date: formatDate(asOf) }))}</p>
    </section>
  );
}
