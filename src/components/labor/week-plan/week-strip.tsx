"use client";

/**
 * The week at a glance: how many jobs went as planned, the four figures
 * (on plan, off plan, blocked, left), the progress bar and one tile per day.
 * All counted here from the items: the API has no summary.
 */

import { useTranslations } from "next-intl";

import { cn } from "@/lib/utils";
import { formatDayMonth } from "@/lib/utils/formatters";
import { countItems, dayRel } from "@/lib/labor/week-plan";
import { DayTicks, useAttendanceLabel } from "./day-card";
import { dowKey } from "./parts";
import { useWeekPlanContext } from "./week-plan-context";
import styles from "./week-plan.module.css";

export function WeekStrip({ onGoToDay }: { onGoToDay: (day: string) => void }) {
  const t = useTranslations("labor.weekPlan");
  const { today, weekNumber, days, byDay } = useWeekPlanContext();
  const attendanceLabel = useAttendanceLabel();
  const counts = countItems(days.flatMap((day) => byDay[day] ?? []));

  const kpis = [
    { dot: styles.kdotDone, value: counts.done, label: t("strip.kpi.onPlan"), hint: t("strip.kpi.onPlanHint") },
    { dot: styles.kdotPartial, value: counts.partial, label: t("strip.kpi.off"), hint: t("strip.kpi.offHint") },
    { dot: styles.kdotSkipped, value: counts.skipped, label: t("strip.kpi.blocked"), hint: t("strip.kpi.blockedHint") },
    { dot: styles.kdotTodo, value: counts.todo, label: t("strip.kpi.remaining"), hint: t("strip.kpi.remainingHint") },
  ];
  const segments = [
    { cls: styles.segDone, value: counts.done },
    { cls: styles.segPartial, value: counts.partial },
    { cls: styles.segSkipped, value: counts.skipped },
    { cls: styles.segTodo, value: counts.todo },
  ];

  return (
    <section className={cn("folio-card", styles.wk)} aria-label={t("strip.caption", { week: weekNumber })}>
      <div className={styles.wkTop}>
        <div>
          <div className={styles.cap}>{t("strip.caption", { week: weekNumber })}</div>
          <div className={styles.wkBig}>
            <b className={styles.n} data-testid="wp-done-total">
              {counts.done}/{counts.total}
            </b>
            <span>{t("strip.doneOfTotal")}</span>
          </div>
        </div>
        <div className={styles.kpis}>
          {kpis.map((kpi) => (
            <div key={kpi.label} className={styles.kpi}>
              <span className={cn(styles.kdot, kpi.dot)} aria-hidden />
              <b className={styles.n}>{kpi.value}</b>
              <span className={styles.kl}>{kpi.label}</span>
              <small>{kpi.hint}</small>
            </div>
          ))}
        </div>
      </div>
      <div className={styles.wkBar} role="img" aria-label={t("strip.barAria", { ...counts })}>
        {segments.map((segment) =>
          segment.value > 0 ? <i key={segment.cls} className={segment.cls} style={{ flex: segment.value }} /> : null,
        )}
      </div>
      <div className={styles.wkDays} style={{ "--n": days.length } as React.CSSProperties}>
        {days.map((day) => {
          const items = byDay[day] ?? [];
          const rel = dayRel(day, today);
          const dayCounts = countItems(items);
          const att = attendanceLabel(day, rel);
          const [dd, mm] = formatDayMonth(day).split("/");
          return (
            <button
              key={day}
              type="button"
              className={cn(styles.wd, rel === "today" && styles.wdToday, rel === "future" && styles.wdFuture)}
              onClick={() => onGoToDay(day)}
              aria-label={t("strip.dayAria", {
                day: t(`dow.long.${dowKey(day)}`),
                date: formatDayMonth(day),
                total: dayCounts.total,
                done: dayCounts.done,
                partial: dayCounts.partial,
                skipped: dayCounts.skipped,
              })}
            >
              <span className={styles.wdHd}>
                <span className={styles.wdD}>{t(`dow.short.${dowKey(day)}`)}</span>{" "}
                <span className={cn(styles.wdN, styles.n)}>
                  {dd}
                  <span className={styles.wdM}>/{mm}</span>
                </span>
              </span>
              <DayTicks statuses={items.map((item) => item.status)} />
              {att.known && <span className={cn(styles.wdAtt, styles.n)}>{att.text}</span>}
            </button>
          );
        })}
      </div>
    </section>
  );
}
