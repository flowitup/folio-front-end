"use client";

/**
 * "Nhân công theo công trường" on "Tổng quan công ty": for a month, each
 * worker with the sites they worked on and the days of each ("Nhà 13: 3, 4,
 * 5½ · 3 ngày"). A half day carries "½", an overtime day "+". The month
 * switches with the arrows; the figures are served by
 * `GET /companies/<id>/labor-days`.
 */

import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { Skeleton } from "@/components/ui/skeleton";
import { getCompanyLaborDays, type CompanyLaborDay, type CompanyLaborDaysResponse } from "@/lib/api/company-overview-api";

export const LABOR_DAYS_PEOPLE_SHOWN = 10;

/** "2026-11" shifted by `delta` months. */
export const shiftMonth = (month: string, delta: number) => {
  const d = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
};

/** The day of the month, with its mark: "5", "5½" (half day), "5+" (overtime). */
export const dayLabel = (d: CompanyLaborDay) => `${Number(d.date.slice(8, 10))}${d.shift === "half" ? "½" : d.shift === "overtime" ? "+" : ""}`;

export interface CompanyLaborDaysProps {
  companyId: string;
  /** "YYYY-MM" of the month shown first (the company's current month). */
  initialMonth: string;
}

export function CompanyLaborDays({ companyId, initialMonth }: CompanyLaborDaysProps) {
  const t = useTranslations("companyTable.laborDays");
  const [month, setMonth] = useState(initialMonth);
  const [state, setState] = useState<{ key: string; data: CompanyLaborDaysResponse | null; failed: boolean } | null>(null);
  const [all, setAll] = useState(false);
  const key = `${companyId}|${month}`;

  useEffect(() => {
    let live = true;
    getCompanyLaborDays(companyId, month).then(
      (data) => live && setState({ key, data, failed: false }),
      () => live && setState({ key, data: null, failed: true }),
    );
    return () => {
      live = false;
    };
  }, [companyId, month, key]);

  const current = state && state.key === key ? state : null;
  const people = current?.data?.people ?? [];
  const shown = all ? people : people.slice(0, LABOR_DAYS_PEOPLE_SHOWN);
  const label = `${month.slice(5, 7)}/${month.slice(0, 4)}`;

  return (
    <section className="rounded-xl border bg-card px-5 py-4" aria-labelledby="company-labor-days-title" data-testid="company-labor-days">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <div className="min-w-0">
          <h2 id="company-labor-days-title" className="text-base font-semibold">
            {t("title")}
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">{t("sub")}</p>
        </div>
        <div className="flex items-center gap-1">
          <button type="button" aria-label={t("prev")} onClick={() => setMonth((m) => shiftMonth(m, -1))} className="inline-flex h-11 w-11 items-center justify-center rounded-md">
            <ChevronLeft size={18} aria-hidden="true" />
          </button>
          <span className="min-w-[4.5rem] text-center text-sm font-semibold tabular-nums" data-testid="company-labor-days-month">
            {t("month", { month: label })}
          </span>
          <button type="button" aria-label={t("next")} onClick={() => setMonth((m) => shiftMonth(m, 1))} className="inline-flex h-11 w-11 items-center justify-center rounded-md">
            <ChevronRight size={18} aria-hidden="true" />
          </button>
        </div>
      </div>
      {current === null ? (
        <div aria-busy="true" aria-label={t("loading")}>
          <Skeleton className="mt-4 h-10 w-full" />
          <Skeleton className="mt-3 h-10 w-full" />
        </div>
      ) : current.failed ? (
        <p role="alert" className="mt-3 text-sm">
          {t("error")}
        </p>
      ) : people.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground" data-testid="company-labor-days-empty">
          {t("empty", { month: label })}
        </p>
      ) : (
        <>
          <ul className="mt-2">
            {shown.map((p) => (
              <li key={p.key} className="border-t py-2 text-[13px]" data-labor-person={p.key}>
                <div className="flex items-baseline justify-between gap-3">
                  <span className="font-semibold leading-snug">{p.name}</span>
                  <span className="whitespace-nowrap text-xs text-muted-foreground tabular-nums">{t("days", { count: p.day_count })}</span>
                </div>
                <ul className="mt-1 space-y-0.5">
                  {p.sites.map((s) => (
                    <li key={s.site_id} className="grid grid-cols-[minmax(0,9rem)_1fr] gap-x-3 leading-snug sm:grid-cols-[minmax(0,14rem)_1fr]">
                      <span className="text-muted-foreground">{s.site_name}</span>
                      <span className="tabular-nums">
                        {s.days.map(dayLabel).join(", ")} <span className="text-xs text-muted-foreground">· {t("days", { count: s.day_count })}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
          <div className="mt-1 flex flex-wrap items-center justify-between gap-x-3">
            <p className="py-1 text-xs text-muted-foreground">{t("legend")}</p>
            {people.length > LABOR_DAYS_PEOPLE_SHOWN ? (
              <button type="button" aria-expanded={all} onClick={() => setAll((v) => !v)} className="min-h-11 text-sm font-medium" style={{ color: "var(--accent-ink)" }}>
                {all ? t("showLess") : t("showAll", { count: people.length })}
              </button>
            ) : null}
          </div>
        </>
      )}
    </section>
  );
}
