"use client";

import Link from "next/link";
import { Info } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Explainer, type ExplainerState } from "@/components/explainer/explainer";
import { buildBankExplainer } from "@/lib/dashboard/bank-release-explainer";
import type { BankCreditMeta } from "@/lib/dashboard/bank-release-metrics";
import { formatDate, formatEURExact } from "@/lib/utils/formatters";
import { parisDayKey } from "@/lib/utils/paris-day";
import type { Invoice } from "@/types/invoice";

/**
 * The (i) "Số này tính thế nào: Chưa giải ngân" of the bank card (S3-WEB-20,
 * po.md §17.8, image `explainer-web-bank`, with the case "Không phải tiền NH"
 * of §14.8 added). Its parts are the card's own API answer
 * (`buildBankExplainer`); its result is the card's figure string, passed in,
 * so the two cannot differ.
 */
export interface BankRemainingExplainerProps {
  credit: number | null | undefined;
  bankCredit: BankCreditMeta;
  invoices: Invoice[];
  /** The figure exactly as the card shows it beside the (i). */
  figure: string;
  /** True while the card's answer is loading: the dialog shows its skeleton. */
  loading?: boolean;
  /** The site's name for the line under the title. */
  siteName?: string | null;
  /** Today's list of the releases ("Giải ngân" tab of Chi phí). Null: no links. */
  releasesHref?: string | null;
  /** Today's list of the client payments. Null: no link. */
  clientPaymentsHref?: string | null;
  /** Reloads the card's answer ("Thử lại" of the error state). */
  onRetry?: () => void;
  /** The trigger: the (i) with its words (the bank card, the default) or the (i) alone (a tile). */
  variant?: "labelled" | "icon";
}

const money = (cents: number) => formatEURExact(cents / 100);

export function BankRemainingExplainer({
  credit,
  bankCredit,
  invoices,
  figure,
  loading = false,
  siteName,
  releasesHref = null,
  clientPaymentsHref = null,
  onRetry,
  variant = "labelled",
}: BankRemainingExplainerProps) {
  const t = useTranslations("explainer.bank");
  const tCard = useTranslations("dashboard.bankRelease");
  const locale = useLocale();
  const model = loading ? null : buildBankExplainer(credit, bankCredit, invoices);

  const list = (dates: string[]) =>
    new Intl.ListFormat(locale, { style: "long", type: "conjunction" }).format(dates.map((d) => formatDate(d)));

  const state = (): ExplainerState => {
    if (!model) return { status: "loading" };
    if (model.status === "error") return { status: "error" };
    const p = model.parts;
    const manualDetail =
      p.manualCount === 0
        ? t("timesNone")
        : p.manualDates && p.manualDates.length > 0
          ? p.manualCount === 1
            ? t("timesOne", { date: formatDate(p.manualDates[0]) })
            : t("timesMany", { count: p.manualCount, date: formatDate(p.manualDates[p.manualDates.length - 1]) })
          : t("times", { count: p.manualCount });
    const amounts = {
      credit: money(p.creditCents),
      manual: money(p.manualCents),
      bankRefund: money(p.bankRefundCents),
      clientTicked: money(p.clientTickedCents),
    };
    return {
      status: "ready",
      equation: {
        start: { key: "credit", amount: amounts.credit, label: t("credit") },
        minus: [
          { key: "manual", amount: amounts.manual, label: t("manual"), detail: manualDetail },
          {
            key: "bank-refund",
            amount: amounts.bankRefund,
            label: t("bankRefund"),
            detail: p.bankRefundCount === 0 ? t("timesNone") : t("times", { count: p.bankRefundCount }),
          },
          {
            key: "client-ticked",
            amount: amounts.clientTicked,
            label: t("clientTicked"),
            detail:
              p.clientCount === 0
                ? t("noClientPayments")
                : t("tickedOf", { marked: p.clientTickedCount, count: p.clientCount }),
          },
        ],
        result: { key: "result", amount: figure, label: p.overDrawn ? t("resultOver") : t("resultRemaining") },
        reading: `${
          p.overDrawn
            ? t("readingOver", { ...amounts, result: money(p.resultCents), over: figure })
            : t("reading", { ...amounts, result: figure })
        } ${t("cashAdvance")}`,
      },
    };
  };

  const today = formatDate(parisDayKey());
  const context = siteName ? t("context", { site: siteName, date: today }) : t("contextNoSite", { date: today });

  return (
    <Explainer
      figure={t("figure")}
      context={context}
      state={state}
      onRetry={onRetry}
      variant={variant}
      data-testid="bank-explainer"
    >
      {(close) => {
        if (!model || model.status !== "ready") return null;
        const p = model.parts;
        const clientSentence =
          p.clientUntickedCount > 0
            ? t(p.clientTickedCount === 0 ? "notDeductedClientNone" : "notDeductedClientSome", {
                amount: money(p.clientUntickedCents),
                count: p.clientUntickedCount,
                dates: p.clientUntickedDates && p.clientUntickedDates.length <= 3 ? list(p.clientUntickedDates) : "none",
              })
            : null;
        const notBankLine = p.notBank
          ? tCard("notBankMoney", { amount: money(p.notBank.cents), count: p.notBank.count })
          : null;
        const links = [
          releasesHref && p.manualCount > 0
            ? { key: "releases", href: releasesHref, label: t("seeReleases", { count: p.manualCount }) }
            : null,
          (clientPaymentsHref ?? releasesHref) && p.clientCount > 0
            ? {
                key: "client",
                href: (clientPaymentsHref ?? releasesHref) as string,
                label: t("seeClientPayments", { count: p.clientCount }),
              }
            : null,
        ].filter((l): l is { key: string; href: string; label: string } => l !== null);
        return (
          <>
            {clientSentence || notBankLine ? (
              <div
                className="mt-3 flex items-start gap-2.5 rounded-[12px] border border-dashed border-[var(--line-strong)] px-3 py-2.5 text-step-2"
                data-testid="bank-explainer-not-deducted"
              >
                <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                <div className="min-w-0 space-y-1">
                  {clientSentence ? (
                    <p>
                      <b>{t("notDeducted")}:</b> {clientSentence}
                    </p>
                  ) : (
                    <p>
                      <b>{t("notDeducted")}</b>
                    </p>
                  )}
                  {notBankLine ? <p data-testid="bank-explainer-not-bank">{notBankLine}</p> : null}
                </div>
              </div>
            ) : null}
            {links.length > 0 ? (
              <div className="mt-3.5 flex flex-wrap gap-2">
                {links.map((l) => (
                  <Link
                    key={l.key}
                    href={l.href}
                    onClick={close}
                    className="btn btn-ghost"
                    data-testid={`bank-explainer-link-${l.key}`}
                  >
                    {l.label}
                  </Link>
                ))}
              </div>
            ) : null}
          </>
        );
      }}
    </Explainer>
  );
}
