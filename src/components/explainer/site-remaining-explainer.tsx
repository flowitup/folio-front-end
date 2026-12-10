"use client";

import type { RefObject } from "react";
import Link from "next/link";
import { Info } from "lucide-react";
import { useTranslations } from "next-intl";
import { Explainer, type ExplainerState } from "@/components/explainer/explainer";
import { buildSiteRemainingExplainer, type SiteRemainingInput } from "@/lib/dashboard/site-remaining-explainer";
import { formatDate, formatEURExact } from "@/lib/utils/formatters";
import { parisDayKey } from "@/lib/utils/paris-day";
import { cn } from "@/lib/utils";

/**
 * The (i) "Số này tính thế nào: Còn lại để chi" of the site hero (S3-WEB-20
 * part 2, po.md §17.8, D3 image `con-lai-de-chi-site-1280`). Parts come from
 * `buildSiteRemainingExplainer` (the hero's own figures); the result is the
 * hero's figure string, passed in. No budget: renders nothing (rule 8).
 * The purse split is the server's `spent_by_purse_and_type`
 * (`pursesFromSpentByPurseAndType`); without it the dialog shows its error
 * state. The (i) sits on the ink hero: its colours are the hero's.
 */
export interface SiteRemainingExplainerProps {
  input: SiteRemainingInput | null;
  /** The figure exactly as the hero shows it beside the (i). */
  figure: string;
  siteName?: string | null;
  /** Today's list of the site's expenses ("Xem các khoản chi"). Null: no link. */
  expensesHref?: string | null;
  onRetry?: () => void;
  /** The hero's block of the figure: the dialog opens right of it (or under it). */
  anchorRef?: RefObject<HTMLElement | null>;
  className?: string;
}

const money = (cents: number) => formatEURExact(cents / 100);

/** The (i) on the ink hero: muted paper like the drawing, the ring and the hover in the hero's own tones. */
const ON_INK =
  "text-[var(--hero-muted)] hover:bg-[var(--hero-tile)] hover:text-[var(--hero-ink)] focus-visible:ring-[var(--hero-ink)] data-[state=open]:ring-[var(--hero-ink)] data-[state=open]:text-[var(--hero-ink)]";

export function SiteRemainingExplainer({
  input,
  figure,
  siteName,
  expensesHref = null,
  onRetry,
  anchorRef,
  className,
}: SiteRemainingExplainerProps) {
  const t = useTranslations("explainer.site");
  const tBank = useTranslations("explainer.bank");
  const model = input ? buildSiteRemainingExplainer(input) : null;
  if (model?.status === "none") return null;

  const state = (): ExplainerState => {
    if (!model) return { status: "loading" };
    if (model.status !== "ready") return { status: "error" };
    const p = model.parts;
    const amounts = { budget: money(p.budgetCents), spent: money(p.spentCents) };
    return {
      status: "ready",
      equation: {
        start: { key: "budget", amount: amounts.budget, label: t("budget") },
        minus: [{ key: "spent", amount: amounts.spent, label: t("spent"), detail: t("spentDetail") }],
        result: { key: "result", amount: figure, label: p.overBudget ? t("resultOver") : t("resultRemaining") },
        reading: t("reading", { ...amounts, result: p.overBudget ? money(p.resultCents) : figure }),
      },
    };
  };

  const today = formatDate(parisDayKey());
  const context = siteName
    ? tBank("context", { site: siteName, date: today })
    : tBank("contextNoSite", { date: today });

  return (
    <Explainer
      figure={t("figure")}
      context={context}
      state={state}
      onRetry={onRetry}
      variant="icon"
      placement="beside"
      anchorRef={anchorRef}
      className={cn(ON_INK, className)}
      data-testid="site-explainer"
    >
      {(close) => {
        if (!model || model.status !== "ready") return null;
        const p = model.parts;
        const rows = [
          { key: "company", label: t("purseCompany", { count: p.company.count }), cents: p.company.cents },
          { key: "personal", label: t("pursePersonal", { count: p.personal.count }), cents: p.personal.cents },
          { key: "none", label: t("purseNone", { count: p.unassigned.count }), cents: p.unassigned.cents },
        ];
        return (
          <>
            <p className="mt-4 text-step-3 font-semibold">{t("madeOf", { spent: money(p.spentCents) })}</p>
            <ul className="mt-2 divide-y divide-[var(--line)] border-y border-[var(--line)]" data-testid="site-explainer-purses">
              {rows.map((r) => (
                <li key={r.key} className="flex items-baseline justify-between gap-4 py-2 text-step-3">
                  <span>{r.label}</span>
                  <span className="num font-semibold">{money(r.cents)}</span>
                </li>
              ))}
            </ul>
            {p.companyTileSpentCents !== null && p.cashAdvancedCents !== null && p.cashAdvancedCents > 0 ? (
              <p className="mt-2 text-step-2 text-[var(--muted)]" data-testid="site-explainer-cash-advance">
                {t("cashAdvance", {
                  tileSpent: money(p.companyTileSpentCents),
                  advance: money(p.cashAdvancedCents),
                  spent: money(p.spentCents),
                })}
              </p>
            ) : null}
            {p.laborUnpaidCents !== null ? (
              <div
                className="mt-3 flex items-start gap-2.5 rounded-[12px] border border-dashed border-[var(--line-strong)] px-3 py-2.5 text-step-2"
                data-testid="site-explainer-wages"
              >
                <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                <p>
                  <b>{t("notDeducted")}:</b> {t("wages", { amount: money(p.laborUnpaidCents) })}
                </p>
              </div>
            ) : null}
            {expensesHref ? (
              <div className="mt-3.5 flex flex-wrap gap-2">
                <Link href={expensesHref} onClick={close} className="btn btn-ghost" data-testid="site-explainer-link-expenses">
                  {t("seeExpenses")}
                </Link>
              </div>
            ) : null}
          </>
        );
      }}
    </Explainer>
  );
}
