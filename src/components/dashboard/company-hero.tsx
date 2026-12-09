"use client";

/**
 * The ink hero of "Tổng quan công ty" (S3-WEB-17), drawn in
 * sprint-4/design/company-overview/: "Còn lại để chi · N công trình" over the
 * budget tape, and the tile "Chi bằng tiền cá nhân" (B13: the same figure as
 * today's tile, and its link when the page gives one).
 *
 * Every figure is a server string from `totals.budget` and
 * `totals.personal_spent`; nothing is added or subtracted here (the model has
 * checked budget − spent = remaining in cents). Columns follow the hero's own
 * width, not the window's: beside the sidebar and under the desktop zoom a
 * window rule gave columns too narrow for the amounts.
 */

import Link from "next/link";
import type { ReactNode, RefObject } from "react";
import { useTranslations } from "next-intl";
import { formatEURExact, formatPercent, splitMoney } from "@/lib/utils/formatters";
import type { CompanyTilesModel } from "@/lib/dashboard/company-overview";
import { keepTogether } from "@/lib/dashboard/keep-together";

export interface CompanyHeroProps {
  /** null while the answer is loading. */
  model: CompanyTilesModel | null;
  /** Where today's "Chi bằng tiền cá nhân" tile leads, if anywhere. */
  personalHref?: string;
  onRetry?: () => void;
  /** The (i) beside the title, and the box it measures from: both held by the page (PO W8-5, TL C12). */
  explainer?: ReactNode;
  figureRef?: RefObject<HTMLDivElement | null>;
}

const HERO = { background: "var(--hero)", color: "var(--hero-ink)" } as const;
const MUTED = { color: "var(--hero-muted)" } as const;
/**
 * One mark every 10 % of the budget, as drawn. The hero keeps its own tape
 * rather than `ui/meter` (tone "hero"): its fill is the server's `used_pct`
 * as given (no value/max made here), and over budget it turns
 * `--hero-negative`, which `Meter` does not have. The mark colour is the
 * hero's own ink at half strength, as `Meter` draws it.
 */
const TICK_PCT = 10;
const TICK_INK = "color-mix(in srgb, var(--hero) 50%, transparent)";
const TICKS = `repeating-linear-gradient(to right, transparent 0, transparent calc(10% - 1px), ${TICK_INK} calc(10% - 1px), ${TICK_INK} 10%)`;

function Block({ className }: { className: string }) {
  return <div className={`animate-pulse rounded-md ${className}`} style={{ background: "var(--hero-tile)" }} />;
}

export function CompanyHero({ model, personalHref, onRetry, explainer, figureRef }: CompanyHeroProps) {
  const t = useTranslations("companyTable.hero");
  const tState = useTranslations("dashboard.companyFunds");

  if (model === null) {
    return (
      <section className="rounded-2xl px-6 py-5" style={HERO} aria-busy="true" aria-label={t("loading")}>
        <Block className="h-4 w-48" />
        <Block className="mt-3 h-10 w-64" />
        <Block className="mt-4 h-2.5 w-full" />
      </section>
    );
  }

  if (model.status !== "ready") {
    return (
      <section className="rounded-2xl px-6 py-5" style={HERO} aria-labelledby="company-hero-title">
        <h2 id="company-hero-title" className="text-[13px] font-normal" style={MUTED}>
          {t("title")}
        </h2>
        {model.status === "partial" ? (
          <p role="status" className="mt-2 text-sm">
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

  const { remaining, spentOnBudgeted, budget, usedPct, sites, budgetedSites, unbudgetedSites, personal, personalSites } =
    model.tiles.hero;

  const personalBody = (
    <>
      <span className="block text-xs" style={MUTED}>
        {t("personal")}
      </span>
      <span className="mt-1 block whitespace-nowrap text-xl font-semibold tabular-nums">{formatEURExact(personal.text)}</span>
      <span className="mt-0.5 block text-xs" style={MUTED}>
        {keepTogether(t("personalSites", { count: personalSites }))}
      </span>
    </>
  );
  const tileClass = "block min-w-0 rounded-xl border px-3.5 py-3";
  const tileStyle = { background: "var(--hero-tile)", borderColor: "var(--hero-line)" };

  const personalTile = personalHref ? (
    <Link href={personalHref} className={`${tileClass} hover:opacity-90`} style={tileStyle}>
      {personalBody}
    </Link>
  ) : (
    <div className={tileClass} style={tileStyle}>
      {personalBody}
    </div>
  );

  // b = 0 (W3-1c, rule 8): no figure, no percent, no tape; the words say why.
  if (budgetedSites === 0 || usedPct === null) {
    return (
      <section className="@container rounded-2xl px-6 py-5" style={HERO} aria-labelledby="company-hero-title" data-testid="company-hero">
        <div className="grid items-end gap-x-7 gap-y-4 @[760px]:grid-cols-[minmax(0,1fr)_250px]">
          <div className="min-w-0">
            <h2 id="company-hero-title" className="text-[13px] font-normal" style={MUTED}>
              {t("title")}
            </h2>
            <p className="mt-1 text-xl font-semibold" data-testid="company-hero-no-budget">
              {t("noBudget")}
            </p>
          </div>
          {personalTile}
        </div>
      </section>
    );
  }

  const big = splitMoney(remaining.text);
  const pct = formatPercent(usedPct);
  const fill = Math.max(0, Math.min(100, usedPct));
  // W3-1: with sites that have no budget, the label counts the b sites, the line quotes the
  // server's "spent on those b sites", and one more line names the k left out.
  const partial = budgetedSites < sites;

  return (
    <section className="@container rounded-2xl px-6 py-5" style={HERO} aria-labelledby="company-hero-title" data-testid="company-hero">
      <div className="grid items-end gap-x-7 gap-y-4 @[760px]:grid-cols-[auto_minmax(0,1fr)_250px]">
        <div className="min-w-0" ref={figureRef}>
          <div className="flex items-center gap-2">
          <h2 id="company-hero-title" className="text-[13px] font-normal" style={MUTED}>
            {partial ? t("remainingBudgeted", { count: budgetedSites }) : t("remaining", { count: sites })}
          </h2>
          {explainer}
          </div>
          <p className="mt-1 whitespace-nowrap text-[40px] font-semibold leading-[1.1] tracking-tight tabular-nums">
            {big.main}
            <span className="text-[0.6em]">{big.rest}</span>
          </p>
        </div>
        <div className="min-w-0 pb-1.5">
          <div
            role="img"
            aria-label={t("tapeLabel", { pct })}
            className="relative h-2.5 overflow-hidden rounded-[5px]"
            style={{ background: "var(--hero-track)" }}
          >
            <div
              className="h-full rounded-l-[5px]"
              style={{ width: `${fill}%`, background: remaining.cents < 0 ? "var(--hero-negative)" : "var(--accent)" }}
            />
            <div className="absolute inset-0" style={{ background: TICKS }} />
          </div>
          <p className="mt-2 text-[13px]" style={MUTED}>
            {t.rich("spentLine", {
              spent: formatEURExact(spentOnBudgeted.text),
              budget: formatEURExact(budget.text),
              pct,
              tick: formatPercent(TICK_PCT),
              b: (chunks) => (
                <b className="whitespace-nowrap font-semibold tabular-nums" style={{ color: "var(--hero-ink)" }}>
                  {chunks}
                </b>
              ),
            })}
          </p>
          {partial ? (
            <p className="mt-1 text-[13px]" style={MUTED} data-testid="company-hero-unbudgeted">
              {keepTogether(t("unbudgeted", { count: unbudgetedSites }))}
            </p>
          ) : null}
        </div>
        {personalTile}
      </div>
    </section>
  );
}
