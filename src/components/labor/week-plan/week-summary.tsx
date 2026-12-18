"use client";

/**
 * The week at a glance: how many tasks, how they were rated, how many are
 * late or over plan, planned against done unit by unit, and one tile per day
 * with that day's totals. Different units are never added together.
 * All counted here from the tasks: the API has no summary.
 *
 * Every figure is a button: a rating, the late line or a unit narrows the
 * list of tasks under it; a day points at that day's tasks. Clicking again
 * takes the choice off.
 */

import { useTranslations } from "next-intl";
import { HardHat, TriangleAlert } from "lucide-react";

import { cn } from "@/lib/utils";
import { formatDayMonth } from "@/lib/utils/formatters";
import { dayRel, dayUnitTotals, unitKey, weekSummary } from "@/lib/labor/week-plan";
import type { WeekPlanStatus } from "@/types/labor-week-plan";
import { STATUS_ICON, StarIcon, dowKey, qtyLabel } from "./parts";
import { useWeekPlanContext } from "./week-plan-context";
import styles from "./week-plan.module.css";

const RATING_ORDER: WeekPlanStatus[] = ["achieved", "acceptable", "not_achieved", "skipped", "unrated"];
const RATING_CLASS: Record<WeekPlanStatus, string> = {
  achieved: styles.rcAchieved,
  acceptable: styles.rcAcceptable,
  not_achieved: styles.rcNotAchieved,
  skipped: styles.rcSkipped,
  unrated: styles.rcUnrated,
};

export function WeekSummary() {
  const t = useTranslations("labor.weekPlan");
  const { today, weekNumber, days, siteTasks, ownerTasks, attendance, filter, toggleFilter } = useWeekPlanContext();
  const summary = weekSummary([...siteTasks, ...ownerTasks], days, today);

  return (
    <section className={cn("folio-card", styles.wk)} aria-label={t("summary.title", { week: weekNumber })} data-testid="wp-summary">
      <div className={styles.wkTop}>
        <div>
          <div className={styles.cap}>{t("summary.title", { week: weekNumber })}</div>
          <div className={styles.wkBig}>
            <b className={styles.n} data-testid="wp-task-total">
              {summary.tasks}
            </b>
            <span>{t("summary.tasks", { count: summary.tasks })}</span>
          </div>
        </div>
        <ul className={styles.ratingCounts} aria-label={t("summary.ratingsTitle")}>
          {RATING_ORDER.map((status) => {
            const Icon = STATUS_ICON[status];
            return (
              <li key={status}>
                <button
                  type="button"
                  className={cn(styles.rcount, RATING_CLASS[status])}
                  aria-pressed={filter.rating === status}
                  onClick={() => toggleFilter({ rating: status })}
                  data-testid={`wp-count-${status}`}
                >
                  <Icon size={14} aria-hidden />
                  <b className={styles.n}>{summary.ratings[status]}</b>
                  <span>{t(`status.${status}`)}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      <div className={styles.wkFlags}>
        {summary.delayed > 0 || filter.late ? (
          <button
            type="button"
            className={cn(styles.flag, styles.flagBtn, summary.delayed > 0 && styles.flagLate)}
            aria-pressed={filter.late}
            onClick={() => toggleFilter({ late: true })}
            data-testid="wp-count-delayed"
          >
            <TriangleAlert size={14} aria-hidden />
            {summary.delayed > 0 ? t("summary.delayed", { count: summary.delayed }) : t("summary.delayedNone")}
          </button>
        ) : (
          // Nothing is late: there is nothing to show, so this is not a button.
          <span className={styles.flag} data-testid="wp-count-delayed">
            <TriangleAlert size={14} aria-hidden />
            {t("summary.delayedNone")}
          </span>
        )}
        {summary.stars > 0 && (
          <span className={styles.flag} data-testid="wp-count-stars">
            <StarIcon size={18} />
            {t("summary.stars", { count: summary.stars })}
          </span>
        )}
        {summary.owner.total > 0 && (
          <span className={styles.flag}>{t("summary.owner", { done: summary.owner.done, total: summary.owner.total })}</span>
        )}
      </div>

      <div className={styles.units}>
        <div className={styles.cap}>{t("summary.unitsTitle")}</div>
        {summary.units.length > 0 ? (
          <ul className={styles.unitList}>
            {summary.units.map((row) => {
              const ratio = row.planned > 0 ? Math.min(1, row.actual / row.planned) : row.actual > 0 ? 1 : 0;
              const unit = row.unit || t("summary.noUnit");
              return (
                <li key={row.unit}>
                  <button
                    type="button"
                    className={styles.unitRow}
                    aria-pressed={filter.unit === unitKey(row.unit)}
                    onClick={() => toggleFilter({ unit: row.unit })}
                    data-testid="wp-unit-row"
                  >
                    <span className={styles.unitName}>{unit}</span>
                    <span className={styles.bar} aria-hidden>
                      <i style={{ width: `${Math.round(ratio * 100)}%` }} />
                    </span>
                    <span className={styles.n}>
                      <span className="sr-only">
                        {t("summary.unitAria", {
                          unit,
                          actual: qtyLabel(row.actual, null, null),
                          planned: qtyLabel(row.planned, null, null),
                        })}
                      </span>
                      <span aria-hidden>
                        {t("summary.actual")} <b>{qtyLabel(row.actual, null, null)}</b> / {t("summary.planned")}{" "}
                        <b>{qtyLabel(row.planned, null, null)}</b>
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className={cn(styles.muted, styles.small)}>{t("summary.noQuantities")}</p>
        )}
      </div>

      <ul className={styles.wkDays} style={{ "--n": days.length } as React.CSSProperties} aria-label={t("days.title")}>
        {days.map((day) => {
          const rel = dayRel(day, today);
          const onDay = siteTasks.filter((item) => item.entries.some((entry) => entry.date === day));
          const totals = dayUnitTotals(onDay, day);
          const present = attendance[day];
          const [dd, mm] = formatDayMonth(day).split("/");
          return (
            <li key={day}>
              <button
                type="button"
                className={cn(styles.wd, rel === "today" && styles.wdToday, rel === "future" && styles.wdFuture)}
                aria-pressed={filter.day === day}
                onClick={() => toggleFilter({ day })}
                data-day={day}
              >
                <span className={styles.wdHd}>
                  <span className={styles.wdD}>
                    <span className={styles.wdShort} aria-hidden>
                      {t(`dow.short.${dowKey(day)}`)}
                    </span>
                    <span className={styles.wdLong}>{t(`dow.long.${dowKey(day)}`)}</span>
                  </span>{" "}
                  <span className={cn(styles.wdN, styles.n)}>
                    {dd}
                    <span className={styles.wdM}>/{mm}</span>
                  </span>
                  {rel === "today" && <span className={cn("stamp accent", styles.stamp, styles.wdStamp)}>{t("days.today")}</span>}
                </span>
                <span className={styles.wdCount}>
                  {onDay.length > 0 ? t("days.tasks", { count: onDay.length }) : t("days.noTasks")}
                </span>
                {/* One figure per unit: 3 cửa and 12 m² are never added together. */}
                {totals.length > 0 ? (
                  <span className={cn(styles.wdTotals, styles.n)} data-testid={`wp-day-totals-${day}`}>
                    {totals.map((row) => (
                      <b key={row.unit}>{qtyLabel(row.actual, null, row.unit || null)}</b>
                    ))}
                  </span>
                ) : (
                  onDay.length > 0 && rel !== "future" && <span className={styles.wdNone}>{t("days.noQty")}</span>
                )}
                {present && (
                  <span className={cn(styles.wdAtt, styles.n)} title={t("attendance.source")}>
                    <HardHat size={12} aria-hidden />
                    {t("attendance.present", { count: present.length })}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
      <p className={styles.hint}>{t("filter.hint")}</p>
    </section>
  );
}

/**
 * The same figures on one line, above the week's grid (from 1024 px): the
 * number of tasks, the count of each rating, the late tasks, the stars and
 * planned against done per unit. The same buttons as the full summary; the
 * days are chosen on the grid's own header.
 */
export function SummaryStrip() {
  const t = useTranslations("labor.weekPlan");
  const { today, weekNumber, days, siteTasks, ownerTasks, filter, toggleFilter } = useWeekPlanContext();
  const summary = weekSummary([...siteTasks, ...ownerTasks], days, today);

  return (
    <section className={cn("folio-card", styles.strip)} aria-label={t("summary.title", { week: weekNumber })} data-testid="wp-summary">
      <span className={styles.stripTotal}>
        <b className={styles.n} data-testid="wp-task-total">
          {summary.tasks}
        </b>{" "}
        {t("summary.tasks", { count: summary.tasks })}
      </span>
      <ul className={cn(styles.ratingCounts, styles.stripList)} aria-label={t("summary.ratingsTitle")}>
        {RATING_ORDER.map((status) => {
          const Icon = STATUS_ICON[status];
          return (
            <li key={status}>
              <button
                type="button"
                className={cn(styles.rcount, RATING_CLASS[status])}
                aria-pressed={filter.rating === status}
                onClick={() => toggleFilter({ rating: status })}
                data-testid={`wp-count-${status}`}
              >
                <Icon size={14} aria-hidden />
                <b className={styles.n}>{summary.ratings[status]}</b>
                <span>{t(`status.${status}`)}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {summary.delayed > 0 || filter.late ? (
        <button
          type="button"
          className={cn(styles.flag, styles.flagBtn, styles.stripFlag, summary.delayed > 0 && styles.flagLate)}
          aria-pressed={filter.late}
          onClick={() => toggleFilter({ late: true })}
          data-testid="wp-count-delayed"
        >
          <TriangleAlert size={14} aria-hidden />
          {summary.delayed > 0 ? t("summary.delayedShort", { count: summary.delayed }) : t("summary.delayedNone")}
        </button>
      ) : (
        <span className={cn(styles.flag, styles.stripFlag)} data-testid="wp-count-delayed">
          <TriangleAlert size={14} aria-hidden />
          {t("summary.delayedNone")}
        </span>
      )}
      {summary.stars > 0 && (
        <span className={cn(styles.flag, styles.stripFlag)} data-testid="wp-count-stars" title={t("summary.stars", { count: summary.stars })}>
          <StarIcon size={18} />
          <b className={styles.n}>{summary.stars}</b>
          <span className="sr-only">{t("summary.stars", { count: summary.stars })}</span>
        </span>
      )}
    </section>
  );
}

/**
 * Planned against done, one chip per unit ("3/5 cửa"), beside the title of
 * the week's grid. A chip keeps the tasks of its unit.
 */
export function UnitChips() {
  const t = useTranslations("labor.weekPlan");
  const { today, days, siteTasks, filter, toggleFilter } = useWeekPlanContext();
  const summary = weekSummary(siteTasks, days, today);
  if (summary.units.length === 0) return null;
  return (
    <ul className={cn(styles.stripList, styles.stripUnits)} aria-label={t("summary.unitsTitle")}>
      {summary.units.map((row) => {
        const unit = row.unit || t("summary.noUnit");
        const label = t("summary.unitAria", {
          unit,
          actual: qtyLabel(row.actual, null, null),
          planned: qtyLabel(row.planned, null, null),
        });
        return (
          <li key={row.unit}>
            <button
              type="button"
              className={styles.stripUnit}
              aria-pressed={filter.unit === unitKey(row.unit)}
              onClick={() => toggleFilter({ unit: row.unit })}
              title={label}
              data-testid="wp-unit-row"
            >
              <span className="sr-only">{label}</span>
              <span aria-hidden>
                <b className={styles.n}>{qtyLabel(row.actual, row.planned, null)}</b> {unit}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
