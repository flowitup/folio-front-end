"use client";

/**
 * The weekly sheet on A4 landscape, in two kinds:
 * - "compare": each task with its planned quantity, the quantity of every
 *   day, the total with its progress bar (and the star when over plan), the
 *   rating and its reason;
 * - "blank": the plan only, the day boxes and the rating left empty to fill
 *   in by hand on site.
 * The bar and the star are drawn as SVG with dark outlines, so they come out
 * on a black-and-white printer whatever its "background graphics" setting.
 * Drawn twice: scaled in the on-screen preview, and at true size in the
 * print-only copy (print-view.tsx).
 */

import { useTranslations } from "next-intl";

import { cn } from "@/lib/utils";
import { formatDate, formatDayMonth } from "@/lib/utils/formatters";
import { dayRel, entryOn, isOverPlan, progressRatio, taskDays, totalActual, weekSummary } from "@/lib/labor/week-plan";
import { WEEK_PLAN_RATINGS } from "@/types/labor-week-plan";
import type { WeekPlanItem } from "@/types/labor-week-plan";
import { STATUS_ICON, StarIcon, dowKey, qtyLabel, useDelayLabel, useGroupLabel } from "./parts";
import { useWeekPlanContext } from "./week-plan-context";
import styles from "./week-plan.module.css";

export type PrintVariant = "compare" | "blank";

interface PrintSheetProps {
  variant: PrintVariant;
  projectName: string;
  projectAddress: string | null;
  /** Who prints it. */
  author: string;
}

/** The progress bar of the sheet: an outlined box filled in black up to the ratio. */
function PrintBar({ ratio }: { ratio: number }) {
  const width = Math.round(ratio * 100);
  return (
    <svg className={styles.pbar} viewBox="0 0 100 8" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <rect x="0.5" y="0.5" width="99" height="7" fill="#fff" stroke="#111" strokeWidth="1" vectorEffect="non-scaling-stroke" />
      {width > 0 && <rect x="0" y="0" width={width} height="8" fill="#111" />}
    </svg>
  );
}

export function PrintSheet({ variant, projectName, projectAddress, author }: PrintSheetProps) {
  const t = useTranslations("labor.weekPlan");
  const { today, weekNumber, days, siteTasks, ownerTasks, attendance, workersById } = useWeekPlanContext();
  const delayLabel = useDelayLabel();
  const groupLabel = useGroupLabel();
  const blank = variant === "blank";
  const summary = weekSummary([...siteTasks, ...ownerTasks], days, today);
  const first = days[0];
  const last = days[days.length - 1];
  const dayWidth = days.length > 6 ? 15 : 17;

  const crewNames = (item: WeekPlanItem): string => {
    const names = item.worker_ids.map((id) => workersById.get(id)?.name).filter((name): name is string => Boolean(name));
    const unnamed = item.worker_ids.length - names.length;
    return unnamed > 0 ? [...names, `+${unnamed}`].join(", ") : names.join(", ");
  };

  return (
    <section className={cn(styles.a4, blank && styles.a4Blank)} data-print-variant={variant}>
      <header className={styles.a4H}>
        <div className={styles.a4Brand}>
          <span className={styles.a4Tile}>
            <svg width="20" height="20" viewBox="0 0 80 80" fill="none" aria-hidden="true">
              <path d="M 8 36 L 40 12 L 72 36" stroke="#e8843c" strokeWidth="6" strokeLinecap="round" />
              <line x1="20" y1="28" x2="20" y2="64" stroke="#f5f1ea" strokeWidth="6" strokeLinecap="round" />
              <line x1="20" y1="40" x2="60" y2="40" stroke="#f5f1ea" strokeWidth="6" strokeLinecap="round" />
              <line x1="20" y1="54" x2="50" y2="54" stroke="#f5f1ea" strokeWidth="6" strokeLinecap="round" />
            </svg>
          </span>
          <div>
            <div className={styles.a4Kind}>{blank ? t("printSheet.kindBlank") : t("printSheet.kindCompare")}</div>
            <div className={styles.a4Proj}>{projectName}</div>
            {projectAddress && <div className={styles.a4Addr}>{projectAddress}</div>}
          </div>
        </div>
        <div className={styles.a4Wk}>
          <b>{t("weekNumber", { week: weekNumber })}</b>
          <span>
            {t(`dow.long.${dowKey(first)}`)} {formatDayMonth(first)} – {t(`dow.long.${dowKey(last)}`)} {formatDate(last)}
          </span>
        </div>
      </header>

      <table>
        <colgroup>
          <col style={{ width: "58mm" }} />
          <col style={{ width: "22mm" }} />
          {days.map((day) => (
            <col key={day} style={{ width: `${dayWidth}mm` }} />
          ))}
          <col style={{ width: "40mm" }} />
          <col />
        </colgroup>
        <thead>
          <tr>
            <th>{t("printSheet.colTask")}</th>
            <th>{t("printSheet.colPlanned")}</th>
            {days.map((day) => {
              const present = attendance[day];
              return (
                <th key={day} className={styles.pdayTh}>
                  <b>{t(`dow.short.${dowKey(day)}`)}</b> <span className={styles.n}>{formatDayMonth(day)}</span>
                  {!blank && present && <span className={styles.pa}>{t("printSheet.present", { count: present.length })}</span>}
                </th>
              );
            })}
            <th>{t("printSheet.colTotal")}</th>
            <th>{t("printSheet.colRating")}</th>
          </tr>
        </thead>
        <tbody>
          {siteTasks.length === 0 && (
            <tr>
              <td colSpan={days.length + 4} className={styles.pemptyCell}>
                {t("printSheet.noTasks")}
              </td>
            </tr>
          )}
          {siteTasks.map((item) => {
            const total = totalActual(item);
            const ratio = progressRatio(item);
            const over = isOverPlan(item);
            const late = blank ? null : delayLabel(item, today);
            const Icon = STATUS_ICON[item.status];
            const crew = crewNames(item);
            const all = taskDays(item);
            const outside = all.filter((day) => !days.includes(day));
            return (
              <tr key={item.id} data-print-task={item.id}>
                <td className={styles.pplan}>
                  {item.title}
                  {(item.group || crew) && (
                    <span className={styles.psub}>{[item.group ? groupLabel(item.group) : "", crew].filter(Boolean).join(" · ")}</span>
                  )}
                  {outside.length > 0 && (
                    <span className={styles.psub}>
                      {t("printSheet.otherDays", { dates: outside.map((day) => formatDayMonth(day)).join(", ") })}
                    </span>
                  )}
                </td>
                <td className={styles.pqty}>
                  {item.qty_planned !== null && <b className={styles.n}>{qtyLabel(item.qty_planned, null, item.unit)}</b>}
                  {item.planned_days !== null && <span className={styles.psub}>{t("task.days", { count: item.planned_days })}</span>}
                </td>
                {days.map((day) => {
                  const entry = entryOn(item, day);
                  if (!entry) return <td key={day} className={styles.poff} />;
                  return (
                    <td key={day} className={styles.pdayTd}>
                      {!blank && entry.qty_actual !== null && <b className={styles.n}>{qtyLabel(entry.qty_actual, null, null)}</b>}
                      {!blank && entry.reason_code && <span className={styles.psub}>{t(`reason.${entry.reason_code}`)}</span>}
                    </td>
                  );
                })}
                <td className={styles.ptotal}>
                  {!blank && (
                    <>
                      {ratio !== null && <PrintBar ratio={ratio} />}
                      <span className={styles.ptotalLine}>
                        {(ratio !== null || total !== null) && (
                          <b className={styles.n}>{qtyLabel(total, item.qty_planned, item.unit)}</b>
                        )}
                        {over && (
                          <span className={styles.pstar}>
                            <StarIcon size={16} />
                            {t("task.overPlan")}
                          </span>
                        )}
                      </span>
                      {late && <span className={cn(styles.psub, styles.plate)}>{late}</span>}
                    </>
                  )}
                </td>
                {blank ? (
                  <td className={styles.pres}>
                    {WEEK_PLAN_RATINGS.map((rating) => (
                      <span key={rating} className={styles.cbi}>
                        <span className={styles.cb} />
                        {t(`status.${rating}`)}
                      </span>
                    ))}
                  </td>
                ) : (
                  <td className={styles.pres}>
                    {item.status === "unrated" ? (
                      dayRel(all[all.length - 1], today) === "future" ? null : (
                        <span className={styles.pemptyCell}>{t("status.unrated")}</span>
                      )
                    ) : (
                      <span className={styles.presMark}>
                        <Icon strokeWidth={2.6} aria-hidden />
                        {t(`status.${item.status}`)}
                      </span>
                    )}
                    {item.reason_code && item.status !== "unrated" && (
                      <span className={styles.psub}>
                        {t(`reason.${item.reason_code}`)}
                        {item.reason_note ? `: ${item.reason_note}` : ""}
                      </span>
                    )}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>

      {ownerTasks.length > 0 && (
        <div className={styles.pown}>
          <b>{t("owner.title")}</b>
          <ul>
            {ownerTasks.map((item) => (
              <li key={item.id}>
                <span className={cn(styles.cb, !blank && item.status === "achieved" && styles.cbOn)} />
                {item.title}
                <span className={styles.pownDay}>
                  {t(`dow.short.${dowKey(item.start_date)}`)} {formatDayMonth(item.start_date)}
                  {!blank && ` · ${item.status === "achieved" ? t("owner.done") : t("owner.notDone")}`}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <footer className={styles.a4F}>
        <div>
          {blank ? (
            <span>{t.rich("printSheet.summaryBlank", { count: summary.tasks, b: (chunks) => <b>{chunks}</b> })}</span>
          ) : (
            <>
              <span>
                {t.rich("printSheet.summaryCompare", {
                  ...summary.ratings,
                  total: summary.tasks,
                  delayed: summary.delayed,
                  b: (chunks) => <b>{chunks}</b>,
                })}
              </span>
              {summary.units.length > 0 && (
                <>
                  <br />
                  <span>
                    <b>{t("summary.unitsTitle")}:</b>{" "}
                    {summary.units
                      .map((row) => qtyLabel(row.actual, row.planned, row.unit || null))
                      .join(" · ")}
                  </span>
                </>
              )}
            </>
          )}
          <br />
          {author
            ? t("printSheet.footer", { author, date: formatDate(today) })
            : t("printSheet.footerNoAuthor", { date: formatDate(today) })}
        </div>
        <div className={styles.sig}>
          <span>{t("printSheet.signManager")}</span>
          <span>{t("printSheet.signForeman")}</span>
        </div>
      </footer>
    </section>
  );
}
