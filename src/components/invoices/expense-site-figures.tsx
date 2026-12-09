"use client";

/**
 * Three figures of the site, beside the two purses of the "Biểu đồ" view
 * (sprint 5, owner 09/12): "Còn lại để chi", the bank credit's "Chưa giải
 * ngân" and "Lương chưa trả".
 *
 * Nothing is calculated here that Tổng quan does not calculate: each figure
 * comes from the function or the server field Tổng quan reads, so the two
 * pages print the same string.
 *
 * - "Còn lại để chi": the hero's `computeBudgetMetrics` over the same list
 *   (`computeSpentTotal`), shown only with a budget or released funds;
 * - "Chưa giải ngân": the bank card's `bankCardMetrics`, with the card's own
 *   (i) "Số này tính thế nào"; "Vượt quá" when more was drawn than the credit;
 * - "Lương chưa trả": `totals.owed` of the answer the block "Lương theo tháng"
 *   reads (one GET). A caller the server refuses (403) gets no tile.
 *
 * Each tile opens Tổng quan of the site, where the figure is explained today.
 */

import * as React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import type { Invoice } from "@/types/invoice";
import { BankRemainingExplainer } from "@/components/explainer/bank-remaining-explainer";
import { ApiError } from "@/lib/api/http";
import {
  bankCardMetrics,
  type BankCreditMeta,
} from "@/lib/dashboard/bank-release-metrics";
import {
  computeBudgetMetrics,
  computeSpentTotal,
} from "@/lib/dashboard/overview-metrics";
import {
  buildWagesBlock,
  fetchLaborByMonth,
} from "@/lib/dashboard/site-blocks";
import { expenseListHref } from "@/lib/invoices/expense-filters";
import { formatEURExact, formatMoney } from "@/lib/utils/formatters";

export interface ExpenseSiteFiguresProps {
  projectId: string;
  /** The site's unfiltered list (the page's one fetch). */
  invoices: Invoice[];
  /** The site's budget (its bank credit), as Tổng quan reads it. */
  budget: number | null | undefined;
  /** `funds_released_total` of the list answer: the baseline of a site without a budget. */
  fundsReleasedTotal: number;
  bankCredit: BankCreditMeta;
  siteName?: string | null;
  /** Tổng quan of this site: where the three figures are explained. */
  overviewHref: string;
  /** The ledger's path, for the links of the bank (i). Null: no links. */
  listHref?: string | null;
  /** Reloads the page's list: "Thử lại" of the bank (i). */
  onRetry?: () => void;
}

type Wages =
  | { kind: "loading" }
  | { kind: "ready"; owed: string; earned: string }
  | { kind: "error" }
  | { kind: "absent" };

export function ExpenseSiteFigures({
  projectId,
  invoices,
  budget,
  fundsReleasedTotal,
  bankCredit,
  siteName = null,
  overviewHref,
  listHref = null,
  onRetry,
}: ExpenseSiteFiguresProps) {
  const t = useTranslations("invoices.charts.figures");
  const tProjects = useTranslations("projects");
  const tBank = useTranslations("explainer.bank");
  const tWages = useTranslations("explainer.laborUnpaid");

  const [wages, setWages] = React.useState<Wages>({ kind: "loading" });
  React.useEffect(() => {
    let live = true;
    fetchLaborByMonth(projectId)
      .then((data) => {
        if (!live) return;
        const view = buildWagesBlock(data);
        setWages(
          view
            ? {
                kind: "ready",
                owed: formatMoney(view.totals.owed),
                earned: formatMoney(view.totals.earned),
              }
            : { kind: "absent" },
        );
      })
      .catch((error) => {
        if (!live) return;
        setWages(
          error instanceof ApiError && error.status === 403
            ? { kind: "absent" }
            : { kind: "error" },
        );
      });
    return () => {
      live = false;
    };
  }, [projectId]);

  const remaining = computeBudgetMetrics(
    budget,
    computeSpentTotal(invoices),
    fundsReleasedTotal,
  );
  const bank = bankCardMetrics(budget, bankCredit);
  const overDrawn = bank.remaining < 0;
  const bankFigure = formatEURExact(Math.abs(bank.remaining));
  const releasesHref = listHref
    ? expenseListHref(listHref, { type: "released_funds" })
    : null;

  const tile = (
    key: string,
    label: string,
    figure: string,
    {
      negative = false,
      info = null,
      sub = t("explained"),
      total = null,
    }: {
      negative?: boolean;
      info?: React.ReactNode;
      sub?: string;
      /** "/ the whole": the budget, the credit or the wages earned (owner, 10/12). */
      total?: string | null;
    } = {},
  ) => (
    <section
      className="folio-card flex min-w-0 flex-col p-4"
      aria-label={label}
      data-testid={`site-figure-${key}`}
    >
      <div className="flex min-h-[calc(32px/var(--zoom-here))] items-center gap-1.5">
        <h2
          className="text-step-2 min-w-0 truncate font-medium"
          style={{ color: "var(--muted)" }}
          title={label}
        >
          {label}
        </h2>
        {info}
      </div>
      <Link
        href={overviewHref}
        className="group block min-w-0 rounded-[6px]"
        aria-label={`${label} · ${figure}${total ? ` / ${total}` : ""} · ${sub}`}
        data-testid={`site-figure-${key}-link`}
      >
        <span className="flex flex-wrap items-baseline gap-x-1.5">
          <span
            className="num text-step-5 whitespace-nowrap font-semibold"
            style={negative ? { color: "var(--negative)" } : undefined}
            data-testid={`site-figure-${key}-value`}
          >
            {figure}
          </span>
          {total ? (
            <span
              className="num text-step-2 whitespace-nowrap"
              style={{ color: "var(--muted)" }}
              data-testid={`site-figure-${key}-total`}
            >
              / {total}
            </span>
          ) : null}
        </span>
        <span
          className="text-step-1 mt-0.5 block underline-offset-2 group-hover:underline"
          style={{ color: "var(--accent-ink)" }}
        >
          {sub} ›
        </span>
      </Link>
    </section>
  );

  const tiles: React.ReactNode[] = [];
  if (remaining.hasBaseline) {
    tiles.push(
      <React.Fragment key="remaining">
        {tile(
          "remaining",
          tProjects("remainingToSpend"),
          formatEURExact(remaining.left),
          {
            negative: remaining.left < 0,
            total: formatEURExact(remaining.denominator),
          },
        )}
      </React.Fragment>,
    );
  }
  if (bank.hasCredit) {
    tiles.push(
      <React.Fragment key="bank">
        {tile(
          "bank",
          overDrawn
            ? `${t("bankCredit")} · ${tBank("resultOver")}`
            : `${t("bankCredit")} · ${tBank("figure")}`,
          bankFigure,
          {
            negative: overDrawn,
            total: formatEURExact(budget ?? 0),
            info: (
              <BankRemainingExplainer
                credit={budget}
                bankCredit={bankCredit}
                invoices={invoices}
                figure={bankFigure}
                siteName={siteName}
                releasesHref={releasesHref}
                clientPaymentsHref={releasesHref}
                onRetry={onRetry}
                variant="icon"
              />
            ),
          },
        )}
      </React.Fragment>,
    );
  }
  if (wages.kind !== "absent") {
    tiles.push(
      <React.Fragment key="wages">
        {tile(
          "wages",
          tWages("figure"),
          wages.kind === "ready" ? wages.owed : "—",
          wages.kind === "error"
            ? { sub: t("wagesFailed") }
            : { total: wages.kind === "ready" ? wages.earned : null },
        )}
      </React.Fragment>,
    );
  }
  if (tiles.length === 0) return null;

  return (
    <div
      className="grid grid-cols-1 gap-3.5 sm:grid-cols-3"
      aria-busy={wages.kind === "loading" ? true : undefined}
      data-testid="expense-site-figures"
    >
      {tiles}
    </div>
  );
}
