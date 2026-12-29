"use client";

/**
 * "Tổng quan công ty" (S3-WEB-17, option A; sprint-3 po.md §17.5). From the
 * top: the header ("Tổng quan công ty", the line "{thứ} {ngày} · {công ty} ·
 * {n} công trình", the scope switch and the company picker), the page top
 * from one answer of the overview route (`CompanyOverviewA`: hero, four
 * tiles, the table "Các công trình"), "Chi tiêu hàng tháng theo loại", then
 * "Lương chưa trả" by site and month from the same answer.
 *
 * What §17.5 says leaves the page is gone: the ink band with its tiles, its
 * footnote, the month select, "Công & lương 6 tháng", "Chi theo công trình",
 * the site cards and the attention rail. The wages list made in the browser
 * left too (PO W6-16 (1)): "Thợ chờ lương nhiều nhất" comes back on the
 * server's own field, never added up here.
 */

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import type { Project } from "@/types/project";
import type { CompanyOverviewResponse } from "@/lib/api/company-overview-api";
import { formatWeekdayDate } from "@/lib/utils/formatters";
import { keepTogether } from "@/lib/dashboard/keep-together";
import { OverviewScopeToggle, type OverviewScope } from "@/components/dashboard/overview-scope-toggle";
import { CompanyCharts } from "@/components/dashboard/company-charts";
import { CompanyOverviewA } from "@/components/dashboard/company-overview-a";
import { CompanyWagesBySite } from "@/components/dashboard/company-wages-by-site";
import { CompanyLaborDays } from "@/components/dashboard/company-labor-days";

export interface CompanyOverviewProps {
  projects: readonly Project[];
  companies: { id: string; name: string }[];
  companyId: string | null;
  onCompanyChange: (id: string) => void;
  onScopeChange: (s: OverviewScope) => void;
  onOpenProject: (id: string) => void;
  /** An administrator of the company shown (the route answers 403 to anyone else). */
  canView: boolean;
  /** "Mở Nhân công" of "Lương chưa trả" by site and month. */
  laborHref?: string | null;
}

export function CompanyOverview({ projects, companies, companyId, onCompanyChange, onScopeChange, onOpenProject, canView, laborHref }: CompanyOverviewProps) {
  const t = useTranslations("dashboard.company");
  const tPage = useTranslations("companyTable.page");
  const locale = useLocale();
  // The answer `CompanyOverviewA` read, for the header line and the wages block.
  const [read, setRead] = useState<{ companyId: string; answer: CompanyOverviewResponse | null; failed: boolean } | null>(null);
  const current = read && read.companyId === companyId ? read : null;
  const answer = current?.answer ?? null;
  const companyName = companies.find((c) => c.id === companyId)?.name ?? "";
  const selectStyle = { background: "var(--paper-2)", color: "var(--ink)" };

  return (
    <div className="fade-up space-y-5 px-4 pb-12 lg:px-8" data-testid="company-overview">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <h2 className="font-display text-[22px] font-semibold leading-tight tracking-tight">{t("title")}</h2>
          {answer ? (
            <p className="mt-1 text-[13.5px]" style={{ color: "var(--muted)" }} data-testid="company-context">
              {keepTogether(
                // "Thứ Tư 09/12/2026": the day of the answer, its weekday in the page's language.
                tPage("context", { day: formatWeekdayDate(answer.as_of, locale), company: companyName, count: answer.site_count }),
              )}
            </p>
          ) : null}
        </div>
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
          companyName={companyName}
          // Each "Chờ hoàn tiền" row opens the list on the company shown here (PO W8-2).
          refundHref={(channel) => `/${locale}/billing/refundable-invoices?channel=${channel}&company=${encodeURIComponent(companyId)}`}
          // The tile "Chi bằng tiền cá nhân" opens the company's list by site (S5-WEB-2).
          personalHref={`/${locale}/billing/personal-expenses?company=${encodeURIComponent(companyId)}`}
          onAnswer={(a, failed) => setRead({ companyId, answer: a, failed })}
        />
      )}
      {/* D1 company-1280: the chart, and right of it "Lương chưa trả" by
          site and month with "Thợ chờ lương nhiều nhất" (§17.5 item 6,
          PO W7-3), side by side from 1280 (xl); below 1280 they stack, as D1
          draws 1024. Without that card the chart keeps the whole width. */}
      <div className="flex flex-col gap-5 xl:flex-row xl:items-start">
        <div className="min-w-0 xl:flex-[1.25_1_0%]">
          <CompanyCharts projects={projects} />
        </div>
        {/* No block while the answer failed (the page says so above) or for
            a caller the route refuses. */}
        {companyId && canView && !current?.failed && (
          <div className="min-w-0 empty:hidden xl:flex-[1_1_0%]">
            <CompanyWagesBySite answer={answer} laborHref={laborHref} />
          </div>
        )}
      </div>
      {/* Who worked on which site, on which days: from the month of the answer's day. */}
      {companyId && canView && !current?.failed && answer && <CompanyLaborDays key={companyId} companyId={companyId} initialMonth={answer.as_of.slice(0, 7)} />}
    </div>
  );
}
