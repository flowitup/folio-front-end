"use client";

import { useMemo } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { formatDate, formatEURExact, formatMonthName, formatPercent } from "@/lib/utils/formatters";
import { useDataTip } from "@/components/invoices/data-tip";
import { useChartLink } from "@/components/dashboard/use-chart-link";
import { expenseListHref } from "@/lib/invoices/expense-filters";
import { BankRemainingExplainer } from "@/components/explainer/bank-remaining-explainer";
import {
  computeBankReleaseMetrics,
  computeCustomerPayments,
  buildDrawSeries,
  type BankCreditMeta,
  type BankDraw,
} from "@/lib/dashboard/bank-release-metrics";
import type { Invoice } from "@/types/invoice";

/**
 * "Draw ledger" card (design 2b), shared by the Overview dashboard and the
 * Expense ledger so both read the same figure.
 *
 * Headline is "Chưa giải ngân" = `credit − drawn` (bank rule A, po.md §14):
 * what the bank still holds of the crédit immobilier recorded in project
 * settings. Below it, a segmented pill track slices the credit into one
 * segment per draw with a hatched tail for what is left — hovering a segment
 * reveals that draw's kind, number, date and amount — and a stats footer
 * carries the largest and last draw.
 *
 * Figure sourcing: `bankCredit.drawnTotal` is the API's
 * `bank_credit_drawn_total` (authoritative, the phone reads the same field);
 * the segments are the rows the API marks `bank_credit_drawn`, so the track
 * can differ from the figure only if a row is missing from the fetched list.
 *
 * A facture marked paid lands as a `released_funds` row (tagged with
 * `source_billing_document_id`): the customer's money. It is a draw only once
 * a user ticks "Ngân hàng đã hoàn cho khách"; every client payment, ticked or
 * not, is on its own line under the card with the ticked part.
 */
interface BankReleaseChartProps {
  /** Project credit total (crédit immobilier). Null/0 → prompt to set it. */
  credit: number | null | undefined;
  /** The bank part of the invoices meta (`readBankCreditMeta`): the drawn total and the client payments. */
  bankCredit: BankCreditMeta;
  /** Unfiltered project invoice list; only `released_funds` rows are read. */
  invoices: Invoice[];
  /** Link to project settings for the empty state. Null hides the link. */
  settingsHref?: string | null;
  /** True while the invoices fetch hasn't settled — figures aren't real yet.
   * With `credit` still undefined (the project itself has not loaded), the
   * card keeps its credit layout with placeholders rather than claiming that
   * no credit was recorded. */
  loading?: boolean;
  /** The project's expense list: each draw opens its release there. */
  expensesHref?: string | null;
  /** The project's client payments in the expense list: the "paid by customers" line opens them. Null: plain text. */
  customerPaidHref?: string | null;
  /** The site's name, for the line under the explainer's title. */
  siteName?: string | null;
  /** Reloads the card's answer: "Thử lại" of the explainer's error state. */
  onRetry?: () => void;
}

const PLACEHOLDER = "—";
// Warm dark pair for alternating track segments (design literal, no token).
const SEGMENT_ALT = "var(--muted)";
const TRACK_HATCH =
  "repeating-linear-gradient(-45deg, rgba(232,132,60,.18) 0 3px, rgba(251,231,212,.6) 3px 7px)";

export function BankReleaseChart({
  credit,
  bankCredit,
  invoices,
  settingsHref,
  loading = false,
  expensesHref = null,
  customerPaidHref = null,
  siteName = null,
  onRetry,
}: BankReleaseChartProps) {
  const t = useTranslations("projects.bankRelease");
  const tCard = useTranslations("dashboard.bankRelease");
  const locale = useLocale();
  const { tipHandlers, overlay } = useDataTip();
  const chartLink = useChartLink();
  const releaseHref = (id: string) =>
    expensesHref ? `${expensesHref}${expensesHref.includes("?") ? "&" : "?"}invoice=${encodeURIComponent(id)}` : null;

  // Memoized: the data-tip hook re-renders the card on every mousemove.
  const series = useMemo(() => buildDrawSeries(invoices), [invoices]);
  const rowsCustomer = useMemo(() => computeCustomerPayments(invoices), [invoices]);
  // The API's own sums when it sends them, so the line reads what the phone reads.
  const customer = bankCredit.clientPayments ?? rowsCustomer;
  // Manual releases flagged "Không phải tiền NH" (S3-BE-10): not deducted, named
  // under the bar so the figure explains itself. Only the API's sum: no meta
  // field, no line (a money figure on screen comes from the server).
  const notBank = bankCredit.notBankMoney;
  // Drawn = the API's bank_credit_drawn_total (rule A): manual releases, bank
  // refunds and the client payments ticked "Ngân hàng đã hoàn cho khách".
  const bankReleased = Math.max(0, Math.round(bankCredit.drawnTotal * 100) / 100);
  const metrics = computeBankReleaseMetrics(credit, bankReleased);
  // Under rule A a segment names its kind; before it, every release was one kind.
  const drawLabel = (draw: BankDraw) =>
    `${bankCredit.ruleA ? `${t(`drawKind.${draw.kind}`)} · ` : ""}${draw.number} · ${formatDate(draw.date)}`;
  const customerLine = `${tCard("customerPaid", { amount: formatEURExact(customer.total), count: customer.count })}${
    bankCredit.ruleA
      ? ` · ${tCard("customerPaidBankRefunded", { amount: formatEURExact(customer.bankRefundedTotal) })}`
      : ""
  }`;
  const { monthYear, pctFmt } = useMemo(
    () => ({
      monthYear: { format: (d: Date) => formatMonthName(d, locale, { style: "short", year: true }) },
      pctFmt: { format: (ratio: number) => formatPercent(ratio * 100) },
    }),
    [locale]
  );
  const fig = (value: string) => (loading ? PLACEHOLDER : value);
  // Whether a credit was set is not known before the project arrives: show the
  // credit layout with placeholders, not the "no bank credit recorded" box.
  const creditPending = loading && credit === undefined;

  // Segment widths clamp so the drawn slices never overflow the pill even if
  // more was drawn than the recorded credit (a state settings validation is
  // meant to prevent): the denominator grows to the drawn total in that case.
  const segmentDenominator = Math.max(metrics.credit, series.totalDrawn);
  const segmentPct = (amount: number) =>
    segmentDenominator > 0 ? (amount / segmentDenominator) * 100 : 0;

  const overDrawn = metrics.remaining < 0;
  // The figure as shown: the explainer's result line is this same string.
  const figureText = formatEURExact(Math.abs(metrics.remaining));
  const releasesListHref = expensesHref ? expenseListHref(expensesHref, { type: "released_funds" }) : null;
  // "Sep 2026 → Sep 2026" reads as a range; one month shows once.
  const firstMonth = series.draws.length > 0 ? monthYear.format(monthDate(series.draws[0].date)) : "";
  const lastMonth =
    series.draws.length > 0 ? monthYear.format(monthDate(series.draws[series.draws.length - 1].date)) : "";

  return (
    <div
      className="folio-card p-6"
      {...tipHandlers}
      data-testid="bank-release-chart"
    >
      <div className="flex items-center justify-between gap-3">
        <span className="text-[12.5px] font-semibold">{t("title")}</span>
        <div className="flex items-center gap-3">
          {!loading && series.draws.length > 0 ? (
            <span className="text-[11px]" style={{ color: "var(--muted)" }}>
              {firstMonth === lastMonth
                ? t("drawsMetaSingle", { count: series.draws.length, month: firstMonth })
                : t("drawsMeta", { count: series.draws.length, first: firstMonth, last: lastMonth })}
            </span>
          ) : null}
          {/* (i) "Số này tính thế nào" (S3-WEB-20): only where the figure is. */}
          {metrics.hasCredit || creditPending ? (
            <BankRemainingExplainer
              credit={credit}
              bankCredit={bankCredit}
              invoices={invoices}
              figure={figureText}
              loading={loading}
              siteName={siteName}
              releasesHref={releasesListHref}
              clientPaymentsHref={customerPaidHref ?? releasesListHref}
              onRetry={onRetry}
            />
          ) : null}
        </div>
      </div>

      {metrics.hasCredit || creditPending ? (
        <>
          <div className="mt-4 flex flex-wrap items-baseline gap-x-3 gap-y-1">
            {overDrawn && !loading ? (
              <span className="label-cap w-full" style={{ color: "var(--muted)" }}>
                {t("overDrawn")}
              </span>
            ) : null}
            <span
              className="num text-[42px] font-medium leading-none"
              style={{
                letterSpacing: "-.02em",
                color: overDrawn && !loading ? "var(--negative)" : undefined,
              }}
              data-testid="bank-release-remaining"
            >
              {fig(figureText)}
            </span>
            <span className="text-[13px]" style={{ color: "var(--muted)" }}>
              {/* Over-drawn, the figure is the overrun: "remaining of" would
                  contradict the "Over-drawn by" label above it. */}
              {!loading && series.draws.length === 0 && !overDrawn
                ? tCard.rich("headlineNoDraws", {
                    credit: formatEURExact(metrics.credit),
                    c: (chunks) => (
                      <span className="num" style={{ color: "var(--ink-2)" }}>
                        {chunks}
                      </span>
                    ),
                  })
                : t.rich(overDrawn && !loading ? "headlineMetaOver" : "headlineMeta", {
                    credit: fig(formatEURExact(metrics.credit)),
                    pct: fig(pctFmt.format(metrics.pct / 100)),
                    c: (chunks) => (
                      <span className="num" style={{ color: "var(--ink-2)" }}>
                        {chunks}
                      </span>
                    ),
                    p: (chunks) => (
                      <span className="num" style={{ color: "var(--accent-ink)" }}>
                        {chunks}
                      </span>
                    ),
                  })}
            </span>
          </div>

          {/* Segmented credit track: one slice per draw, hatched tail = left */}
          {!loading ? (
            <>
              <div
                className="mt-[18px] flex h-7 gap-[2px] overflow-hidden rounded-full"
                data-testid="bank-release-track"
              >
                {series.draws.map((draw, i) => (
                  <span
                    key={draw.id}
                    className="flex-none"
                    data-tip={`${drawLabel(draw)}|${formatEURExact(draw.amount)}`}
                    data-testid={`bank-release-draw-${draw.id}`}
                    // Screen readers read each draw; it opens that release.
                    role="img"
                    aria-label={`${drawLabel(draw)} · ${formatEURExact(draw.amount)}`}
                    {...chartLink(releaseHref(draw.id), `${drawLabel(draw)} · ${formatEURExact(draw.amount)}`)}
                    // Each segment gives back its 2px flex gap so the hatched
                    // tail keeps its exact remaining share — otherwise the
                    // shrinkable tail absorbs all N gaps and vanishes while
                    // the headline still shows money left at the bank.
                    style={{
                      // A small draw keeps a visible, tappable sliver.
                      width: `calc(${segmentPct(draw.amount)}% - 2px)`,
                      minWidth: 6,
                      background: i % 2 === 1 ? SEGMENT_ALT : "var(--ink-2)",
                    }}
                  />
                ))}
                {metrics.remaining > 0 ? (
                  <span
                    className="flex min-w-0 flex-1 items-center justify-center overflow-hidden"
                    style={{ background: TRACK_HATCH }}
                  >
                    <span
                      className="num whitespace-nowrap text-[11px] font-semibold"
                      style={{ color: "var(--accent-ink)" }}
                    >
                      {t("leftLabel", { amount: formatEURExact(metrics.remaining) })}
                    </span>
                  </span>
                ) : null}
              </div>
              <div
                className="mt-1.5 flex justify-between gap-3 text-[10.5px]"
                style={{ color: "var(--muted)" }}
              >
                <span
                  {...chartLink(
                    expensesHref ? expenseListHref(expensesHref, { type: "released_funds" }) : null,
                    t.markup("segmentHint", { amount: formatEURExact(series.totalDrawn), a: (chunks) => chunks })
                  )}
                  data-testid="bank-release-drawn"
                >
                  {t.rich("segmentHint", {
                    amount: formatEURExact(series.totalDrawn),
                    a: (chunks) => (
                      <span className="num" style={{ color: "var(--ink-2)" }}>
                        {chunks}
                      </span>
                    ),
                  })}
                </span>
                <span>
                  {t.rich("creditLabel", {
                    amount: formatEURExact(metrics.credit),
                    a: (chunks) => (
                      <span className="num" style={{ color: "var(--ink-2)" }}>
                        {chunks}
                      </span>
                    ),
                  })}
                </span>
              </div>
            </>
          ) : null}
        </>
      ) : (
        <div
          className="mt-4 rounded-lg border border-dashed px-4 py-3 text-[11.5px]"
          style={{ borderColor: "var(--line-2)", color: "var(--muted)" }}
          data-testid="bank-release-no-credit"
        >
          <div className="font-medium" style={{ color: "var(--ink-2)" }}>
            {t("noCredit")}
          </div>
          <p className="mt-1">{t("noCreditHint")}</p>
          {settingsHref ? (
            <Link
              href={settingsHref}
              className="mt-1.5 inline-block underline"
              style={{ color: "var(--accent-ink)" }}
            >
              {t("openSettings")}
            </Link>
          ) : null}
        </div>
      )}

      {/* Draw details live on the track: each segment's hover tip carries the
          draw's number, date and amount — no separate breakdown chart. */}
      {!loading && series.draws.length === 0 ? (
        <div className="mt-4 text-[11.5px]" style={{ color: "var(--muted)" }}>
          {t("noReleases")}
        </div>
      ) : null}

      {/* Info line: what customers paid through factures and, under rule A,
          the part the bank refunded to them (the ticked client payments). */}
      {!loading && customer.count > 0 ? (
        <div className="mt-3 text-[12.5px]" style={{ color: "var(--ink-2)" }} data-testid="bank-release-customer-paid">
          {customerPaidHref ? (
            <Link href={customerPaidHref} className="hover:underline">
              {customerLine}
            </Link>
          ) : (
            customerLine
          )}
        </div>
      ) : null}

      {/* Breakdown: the manual releases flagged "Không phải tiền NH", which the
          figure does not deduct. Only when there is one. */}
      {!loading && bankCredit.ruleA && notBank && notBank.count > 0 ? (
        <div className="mt-1.5 text-[12.5px]" style={{ color: "var(--ink-2)" }} data-testid="bank-release-not-bank">
          {expensesHref ? (
            <Link href={expenseListHref(expensesHref, { type: "released_funds" })} className="hover:underline">
              {tCard("notBankMoney", { amount: formatEURExact(notBank.total), count: notBank.count })}
            </Link>
          ) : (
            tCard("notBankMoney", { amount: formatEURExact(notBank.total), count: notBank.count })
          )}
        </div>
      ) : null}

      {/* Stats footer: largest / last draw (no average — removed on request) */}
      {!loading && series.largest && series.last ? (
        <div
          className="mt-4 flex flex-wrap gap-x-9 gap-y-3 border-t pt-3.5"
          style={{ borderColor: "var(--line)" }}
          data-testid="bank-release-stats"
        >
          <div>
            <div
              className="text-[9.5px] font-medium uppercase"
              style={{ letterSpacing: ".1em", color: "var(--muted)" }}
            >
              {t("largestDraw")}
            </div>
            <div className="mt-[3px] text-[14px] font-medium">
              <span className="num">{formatEURExact(series.largest.amount)}</span>{" "}
              <span className="text-[11px]" style={{ color: "var(--muted)" }}>
                {monthYear.format(monthDate(series.largest.date))}
              </span>
            </div>
          </div>
          <div>
            <div
              className="text-[9.5px] font-medium uppercase"
              style={{ letterSpacing: ".1em", color: "var(--muted)" }}
            >
              {t("lastDraw")}
            </div>
            <div className="mt-[3px] text-[14px] font-medium">
              <span className="num">{formatEURExact(series.last.amount)}</span>{" "}
              <span className="text-[11px]" style={{ color: "var(--muted)" }}>
                {formatDate(series.last.date)}
              </span>
            </div>
          </div>
        </div>
      ) : null}

      {overlay}
    </div>
  );
}

/** First day of the month for a "YYYY-MM" or "YYYY-MM-DD" key — numeric args
 * avoid the UTC-midnight day-shift of parsing date-only strings. */
function monthDate(key: string): Date {
  const [y, m] = key.split("-").map(Number);
  return new Date(y, m - 1, 1);
}
