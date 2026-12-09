"use client";

/**
 * "Tổng quan công ty" (S3-WEB-17, option A; sprint-3 po.md §17.5). From the
 * top: the scope switch and the company picker, the page top from one answer
 * of the overview route (`CompanyOverviewA`: hero, four tiles, the table "Các
 * công trình"), then what the page keeps from today: "Chi tiêu hàng tháng
 * theo loại" and the list of wages still owed per worker. What §17.5 says
 * leaves the page is gone: the ink band with its tiles (the "Tổng công" days
 * among them), its footnote, the month select, "Công & lương 6 tháng", "Chi
 * theo công trình", the site cards and the attention rail.
 */

import { useEffect, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Loader2 } from "lucide-react";
import type { Project } from "@/types/project";
import { fetchLaborMonthlySummary, fetchLaborPaymentsSummary } from "@/lib/api/labor";
import { projectDisplayName } from "@/lib/projects/project-display-name";
import { fmtEUR } from "@/lib/projects/budget-display";
import { formatDays } from "@/components/labor/format-days";
import { parisDayKey } from "@/lib/utils/paris-day";
import { companyLabor, laborMonths, type ProjectLaborInput } from "@/lib/projects/company-labor";
import { initials } from "@/lib/dashboard/company-overview";
import { OverviewScopeToggle, type OverviewScope } from "@/components/dashboard/overview-scope-toggle";
import { CompanyCharts } from "@/components/dashboard/company-charts";
import { CompanyOverviewA } from "@/components/dashboard/company-overview-a";
import { formatMonthName } from "@/lib/utils/formatters";

/** Projects loaded at a time: two requests each, well under the API's per-minute limit. */
const BATCH = 4;
const WORKERS_SHOWN = 8;
async function loadLabor(projects: readonly Project[]): Promise<{ inputs: ProjectLaborInput[]; failed: number }> {
  const inputs: ProjectLaborInput[] = [];
  let failed = 0;
  for (let i = 0; i < projects.length; i += BATCH) {
    const settled = await Promise.allSettled(
      projects.slice(i, i + BATCH).map(async (p) => {
        const [monthly, payments] = await Promise.all([fetchLaborMonthlySummary(p.id), fetchLaborPaymentsSummary(p.id)]);
        return { projectId: p.id, projectName: projectDisplayName(p), monthly, payments };
      }),
    );
    for (const s of settled) {
      if (s.status === "fulfilled") inputs.push(s.value);
      else failed += 1;
    }
  }
  return { inputs, failed };
}

export interface CompanyOverviewProps {
  projects: readonly Project[];
  companies: { id: string; name: string }[];
  companyId: string | null;
  onCompanyChange: (id: string) => void;
  onScopeChange: (s: OverviewScope) => void;
  onOpenProject: (id: string) => void;
  /** An administrator of the company shown (the route answers 403 to anyone else). */
  canView: boolean;
}

export function CompanyOverview({ projects, companies, companyId, onCompanyChange, onScopeChange, onOpenProject, canView }: CompanyOverviewProps) {
  const t = useTranslations("dashboard.company");
  const tPage = useTranslations("companyTable.page");
  const locale = useLocale();
  const [labor, setLabor] = useState<{ inputs: ProjectLaborInput[]; failed: number } | null>(null);
  const [allWorkers, setAllWorkers] = useState(false);
  const ids = projects.map((p) => p.id).join(",");

  useEffect(() => {
    let cancelled = false;
    setLabor(null);
    void loadLabor(projects).then((d) => {
      if (!cancelled) setLabor(d);
    });
    return () => {
      cancelled = true;
    };
    // Keyed on the project ids: the list object changes on every silent refetch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids]);

  const months = useMemo(() => (labor ? laborMonths(labor.inputs) : []), [labor]);
  // The month today's list opened on, now that its select is gone: this month
  // (Paris calendar), else the latest month with attendance or payments.
  const thisMonth = parisDayKey().slice(0, 7);
  const activeMonth = months.includes(thisMonth) ? thisMonth : (months[0] ?? thisMonth);
  const laborResult = useMemo(() => (labor ? companyLabor(labor.inputs, activeMonth) : null), [labor, activeMonth]);
  const workers = useMemo(
    () => [...(laborResult?.workers ?? [])].filter((w) => w.owed > 0).sort((a, b) => b.owed - a.owed),
    [laborResult],
  );
  const maxOwed = workers[0]?.owed ?? 0;
  const companyName = companies.find((c) => c.id === companyId)?.name ?? "";
  const monthLabel = formatMonthName(activeMonth, locale, { year: true });
  const selectStyle = { background: "var(--paper-2)", color: "var(--ink)" };

  return (
    <div className="fade-up space-y-5 px-4 pb-12 lg:px-8" data-testid="company-overview">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 className="min-w-0 font-display text-[22px] font-semibold leading-tight tracking-tight">{companyName || t("title")}</h2>
        <div className="flex flex-wrap items-center gap-2.5">
          <OverviewScopeToggle scope="company" onChange={onScopeChange} />
          {companies.length > 1 && (
            <select
              aria-label={t("company")}
              value={companyId ?? ""}
              onChange={(e) => onCompanyChange(e.target.value)}
              className="min-h-[48px] rounded-[14px] border-0 px-3.5 text-[13.5px] font-medium"
              style={selectStyle}
            >
              {companies.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {companyId && (
        <CompanyOverviewA
          key={companyId}
          companyId={companyId}
          canView={canView}
          siteOverviewHref={`/${locale}/dashboard`}
          siteHref={(id) => `/${locale}/dashboard?project=${id}`}
          onOpenSite={onOpenProject}
        />
      )}
      <CompanyCharts projects={projects} />

      <section
        className="flex flex-col gap-1 rounded-[20px] p-5 lg:max-w-[560px]"
        style={{ background: "var(--card-paper)", boxShadow: "0 1px 0 rgba(26,26,26,0.02), 0 12px 28px -18px rgba(26,26,26,0.22)" }}
        data-testid="company-wages"
      >
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="font-display text-[20px] font-semibold tracking-tight">{t("wagesTitle")}</h2>
          {laborResult && (
            <span className="text-[15px] font-semibold tabular-nums" style={{ color: "var(--negative)" }}>
              {fmtEUR(laborResult.totals.owed)}
            </span>
          )}
        </div>
        {/* The month select left the page (§17.5): the list names its month. */}
        <p className="mb-2 text-[13px] first-letter:uppercase" style={{ color: "var(--muted)" }} data-testid="company-wages-month">
          {monthLabel}
        </p>
        {!laborResult ? (
          <div className="flex items-center gap-2 py-4 text-[13px]" style={{ color: "var(--muted)" }}>
            <Loader2 className="h-4 w-4 animate-spin" /> {t("loadingLabor")}
          </div>
        ) : workers.length === 0 ? (
          <p className="text-[13px]" style={{ color: "var(--muted)" }} data-testid="company-wages-empty">
            {laborResult.totals.days > 0 ? t("wagesNone") : t("wagesNoDays")}
          </p>
        ) : (
          <>
            {(allWorkers ? workers : workers.slice(0, WORKERS_SHOWN)).map((w) => (
              <div key={w.key} className="flex items-center gap-3 py-2">
                <span
                  aria-hidden="true"
                  className="inline-flex h-[34px] w-[34px] flex-none items-center justify-center rounded-full text-[12.5px] font-semibold"
                  style={{ background: "var(--paper-2)", color: "var(--ink-2)" }}
                >
                  {initials(w.name)}
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <div className="flex justify-between gap-2 text-[14px]">
                    <span className="truncate font-medium" title={w.projects.map((p) => p.name).join(", ")}>
                      {w.name}
                    </span>
                    <span className="flex-none font-medium tabular-nums">{fmtEUR(w.owed)}</span>
                  </div>
                  {/* Full-width track: a track sharing the row with the
                      "days · paid" text got a different length per worker,
                      so a larger debt could draw a shorter bar. */}
                  <div className="h-[5px] overflow-hidden rounded-full" style={{ background: "var(--paper-2)" }} data-testid="company-wage-track">
                    <div className="h-full rounded-full" style={{ width: `${maxOwed > 0 ? (w.owed / maxOwed) * 100 : 0}%`, background: "var(--accent)" }} />
                  </div>
                  <span className="text-[13px] lg:text-[13.5px]" style={{ color: "var(--muted)" }}>
                    {t("workerSub", { days: formatDays(w.days, locale), paid: fmtEUR(w.paid) })}
                  </span>
                </div>
              </div>
            ))}
            {/* PO W6-8 (a): the footnote left with the band; the caption of
                D1's company-1280 says what the list counts, both counts from it. */}
            <div className="mt-1 flex flex-wrap items-center justify-between gap-x-3">
              <p className="py-1 text-[13px]" style={{ color: "var(--muted)" }} data-testid="company-wages-caption">
                {tPage("wagesCaption", { shown: allWorkers ? workers.length : Math.min(WORKERS_SHOWN, workers.length), total: workers.length })}
              </p>
              {workers.length > WORKERS_SHOWN && (
                <button type="button" onClick={() => setAllWorkers((v) => !v)} className="min-h-11 text-[13.5px] font-medium" style={{ color: "var(--accent-ink)" }}>
                  {allWorkers ? t("showLess") : t("showAll", { count: workers.length })}
                </button>
              )}
            </div>
          </>
        )}
        {/* The footnote that said so left with the band: a site whose labor
            could not be read is still named here, never counted as 0. */}
        {labor && labor.failed > 0 && (
          <p className="mt-2 text-[13px]" style={{ color: "var(--muted)" }} data-testid="company-wages-partial">
            {t("partial", { count: labor.failed })}
          </p>
        )}
      </section>
    </div>
  );
}
