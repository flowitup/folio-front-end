"use client";

/**
 * Q1 tile "Số dư các quỹ" of "Tổng quan công ty" (S3-WEB-17, option A),
 * drawn in sprint-4/design/company-overview/.
 *
 * Each purse shows the sites above zero and the sites below zero apart, from
 * `totals.fund_balances` of GET /companies/<id>/overview. The net of a purse
 * is never shown; the four rows are always there, a side on no site reading
 * "Dư ở 0 công trình" 0,00 € without a sign (po.md §3; a 0,00 € purse is in
 * neither side). The "+" format belongs to this tile and the table's total.
 *
 * States: loading draws grey blocks of the final size (never 0,00 €); a site
 * that failed gives "Chưa đủ số" and no figure; an answer that does not add up
 * gives "Không tải được" with "Thử lại".
 */

import { useTranslations } from "next-intl";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDate } from "@/lib/utils/formatters";
import { fundSideText, type CompanyTilesModel, type FundSide } from "@/lib/dashboard/company-overview";
import { keepTogether } from "@/lib/dashboard/keep-together";

export interface CompanyFundsTileProps {
  /** null while the answer is loading. */
  model: CompanyTilesModel | null;
  /** `as_of` of the answer, "YYYY-MM-DD". */
  asOf: string;
  onRetry?: () => void;
}

type Purse = { above: FundSide; below: FundSide };

export function CompanyFundsTile({ model, asOf, onRetry }: CompanyFundsTileProps) {
  const t = useTranslations("dashboard.companyFunds");

  if (model === null) {
    return (
      <section className="rounded-xl border bg-card px-4 py-3.5" aria-busy="true" aria-label={t("loading")}>
        <Skeleton className="h-4 w-48" />
        <Skeleton className="mt-4 h-10 w-full" />
        <Skeleton className="mt-3 h-10 w-full" />
      </section>
    );
  }

  if (model.status !== "ready") {
    return (
      <section className="rounded-xl border bg-card px-4 py-3.5" aria-labelledby="company-funds-title">
        <h3 id="company-funds-title" className="text-sm font-semibold">
          {t("heading")}
        </h3>
        {model.status === "partial" ? (
          <p role="status" className="mt-2 text-sm text-muted-foreground">
            {t("partial", { count: model.missing })}
          </p>
        ) : (
          <div role="alert" className="mt-2 flex items-center gap-3 text-sm">
            <span>{t("error")}</span>
            {onRetry ? (
              <button type="button" onClick={onRetry} className="min-h-11 font-medium underline underline-offset-2">
                {t("retry")}
              </button>
            ) : null}
          </div>
        )}
      </section>
    );
  }

  const { funds, hero } = model.tiles;
  const purses: { key: "company" | "personal"; purse: Purse }[] = [
    { key: "company", purse: funds.company },
    { key: "personal", purse: funds.personal },
  ];

  return (
    <section className="rounded-xl border bg-card px-4 py-3.5" aria-labelledby="company-funds-title">
      <h3 id="company-funds-title" className="text-sm font-semibold">
        {t("title", { count: hero.sites })}
      </h3>
      {purses.map(({ key, purse }) => (
        <div key={key} className="mt-3" data-purse={key}>
          <h4 className="text-xs font-medium text-muted-foreground">{t(key)}</h4>
          {/* The four rows always (po.md §3): a side on no site reads "Dư ở 0 công trình" 0,00 €. */}
          <dl>
            <FundRow label={keepTogether(t("above", { count: purse.above.sites }))} value={fundSideText(purse.above, "above")} />
            <FundRow label={keepTogether(t("below", { count: purse.below.sites }))} value={fundSideText(purse.below, "below")} />
          </dl>
        </div>
      ))}
      <p className="mt-3 text-xs text-muted-foreground">{keepTogether(t("note", { date: formatDate(asOf) }))}</p>
    </section>
  );
}

function FundRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-2 py-1.5">
      <dt className="text-sm">{label}</dt>
      <dd className="ml-auto font-semibold tabular-nums">{value}</dd>
    </div>
  );
}
