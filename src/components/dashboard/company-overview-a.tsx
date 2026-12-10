"use client";

/**
 * S3-WEB-17 option A: the top of "Tổng quan công ty" from one answer of
 * `GET /companies/<id>/overview` (hero, the four tiles, table "Các công
 * trình"), with its states and roles (design/company-overview, States, Roles).
 *
 * The page gives it `key={companyId}`, so another company starts from the
 * grey blocks again, and reads the answer through `onAnswer` (the header
 * line and "Lương chưa trả" by site and month), so the route is asked once.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { getCompanyOverview, type CompanyOverviewResponse } from "@/lib/api/company-overview-api";
import { companyTiles } from "@/lib/dashboard/company-overview";
import { companySites } from "@/lib/dashboard/company-sites-table";
import { CompanyHero } from "./company-hero";
import { CompanyFundsTile } from "./company-funds-tile";
import { CompanyLaborTile } from "./company-labor-tile";
import { CompanyClientOwedTile } from "./company-client-owed-tile";
import { CompanyRefundsTile } from "./company-refunds-tile";
import { CompanySitesTable } from "./company-sites-table";
import { CompanyRemainingExplainer } from "@/components/explainer/company-remaining-explainer";
import { formatEURExact } from "@/lib/utils/formatters";

export interface CompanyOverviewAProps {
  companyId: string;
  /** The company administrator sees the page; a manager gets "Bạn không xem được trang này" (§17.2 rule 7). */
  canView: boolean;
  /** Today's site overview: the manager's way back. */
  siteOverviewHref: string;
  siteHref: (siteId: string) => string;
  /** A plain click on a site name opens that site here (today's card did the same). */
  onOpenSite?: (siteId: string) => void;
  /** Where today's "Chi bằng tiền cá nhân" tile leads (B13). */
  personalHref?: string;
  /** The two "chờ hoàn" rows open the refundable list on their channel (§17.5 item 3). */
  refundHref?: (channel: "company" | "bank") => string;
  /** The answer once read (null while loading or failed, `failed` then true): the page's header line and wages block read it. */
  onAnswer?: (answer: CompanyOverviewResponse | null, failed: boolean) => void;
  companyName?: string;
}

type Load =
  | { kind: "loading" }
  | { kind: "ready"; answer: CompanyOverviewResponse }
  | { kind: "error"; offline: boolean };

export function CompanyOverviewA({ companyId, canView, siteOverviewHref, siteHref, onOpenSite, personalHref, refundHref, onAnswer, companyName }: CompanyOverviewAProps) {
  const t = useTranslations("companyTable.page");
  const tState = useTranslations("dashboard.companyFunds");
  const locale = useLocale();
  const heroFigure = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<Load>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    // A manager never asks: the route answers 403 to him, and the page says why instead.
    if (!canView) return;
    let live = true;
    getCompanyOverview(companyId).then(
      (answer) => {
        if (live) setState({ kind: "ready", answer });
      },
      () => {
        if (live) setState({ kind: "error", offline: typeof navigator !== "undefined" && navigator.onLine === false });
      },
    );
    return () => {
      live = false;
    };
  }, [companyId, canView, attempt]);

  const retry = () => {
    setState({ kind: "loading" });
    setAttempt((n) => n + 1);
  };

  const answer = state.kind === "ready" ? state.answer : null;
  const failed = state.kind === "error";
  useEffect(() => {
    onAnswer?.(answer, failed);
    // Only when the answer changes: the page passes a new callback on each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answer, failed]);
  const tiles = useMemo(() => (answer ? companyTiles(answer) : null), [answer]);
  const sites = useMemo(() => (answer ? companySites(answer, locale) : null), [answer, locale]);

  if (!canView) {
    return (
      <section className="rounded-xl border bg-card px-5 py-6" data-testid="company-overview-no-access">
        <p className="text-base font-medium">{t("noAccess")}</p>
        <Link href={siteOverviewHref} className="mt-3 inline-flex min-h-11 items-center font-medium underline underline-offset-2">
          {t("backToSite")}
        </Link>
      </section>
    );
  }

  if (state.kind === "error") {
    // No figure at all: neither a guess nor a 0,00 € (§17.2 rule 8).
    return (
      <div role="alert" className="flex items-center gap-3 rounded-xl border bg-card px-5 py-4 text-sm" data-testid="company-overview-error">
        <span>{state.offline ? t("offline") : tState("error")}</span>
        <button type="button" onClick={retry} className="min-h-11 font-medium underline underline-offset-2">
          {tState("retry")}
        </button>
      </div>
    );
  }

  const asOf = answer?.as_of ?? "";
  return (
    <div className="space-y-3" data-testid="company-overview-a">
      <CompanyHero
        model={tiles}
        personalHref={personalHref}
        onRetry={retry}
        figureRef={heroFigure}
        explainer={
          answer && tiles?.status === "ready" ? (
            <CompanyRemainingExplainer
              input={answer}
              figure={formatEURExact(tiles.tiles.hero.remaining.text)}
              companyName={companyName ?? ""}
              siteHref={siteHref}
              onOpenSite={onOpenSite}
              onRetry={retry}
              anchorRef={heroFigure}
            />
          ) : undefined
        }
      />
      {/* D1 company-1024: the four tiles in two columns from 1024 (lg); one
          row of four from 1280 (xl), as drawn at 1280 and 1440. */}
      <div className="grid gap-3 lg:grid-cols-2 xl:grid-cols-[1.25fr_1fr_1.05fr_1.5fr]" data-testid="company-tiles">
        <CompanyFundsTile model={tiles} asOf={asOf} onRetry={retry} />
        <CompanyLaborTile model={tiles} asOf={asOf} />
        <CompanyClientOwedTile model={tiles} asOf={asOf} />
        <CompanyRefundsTile model={tiles} asOf={asOf} companyHref={refundHref?.("company")} bankHref={refundHref?.("bank")} />
      </div>
      <CompanySitesTable sites={sites} tiles={tiles} asOf={asOf} siteHref={siteHref} onOpenSite={onOpenSite} onRetry={retry} />
    </div>
  );
}
