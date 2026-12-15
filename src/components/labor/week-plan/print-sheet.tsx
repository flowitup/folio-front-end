"use client";

/**
 * The weekly sheet on A4 landscape, in two kinds:
 * - "compare": planned and actual, with result, reason and workers;
 * - "blank": the plan only, the other columns left empty to fill in by hand
 *   on site.
 * Drawn twice: scaled in the on-screen preview, and at true size in the
 * print-only copy (print-view.tsx).
 */

import { useTranslations } from "next-intl";

import { cn } from "@/lib/utils";
import { formatDate, formatDayMonth } from "@/lib/utils/formatters";
import { countItems, dayRel, isUnfinished } from "@/lib/labor/week-plan";
import type { WeekPlanItem } from "@/types/labor-week-plan";
import { STATUS_ICON, dowKey, statusKey } from "./parts";
import { usePlannedLabel } from "./task-row";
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

export function PrintSheet({ variant, projectName, projectAddress, author }: PrintSheetProps) {
  const t = useTranslations("labor.weekPlan");
  const { today, weekNumber, days, byDay, attendance, workersById, carriedFromWeek, movedToWeek } = useWeekPlanContext();
  const plannedLabel = usePlannedLabel();
  const blank = variant === "blank";
  const counts = countItems(days.flatMap((day) => byDay[day] ?? []));
  const first = days[0];
  const last = days[days.length - 1];

  const crewNames = (item: WeekPlanItem): string => {
    const names = item.worker_ids.map((id) => workersById.get(id)?.name).filter((name): name is string => Boolean(name));
    const unnamed = item.worker_ids.length - names.length;
    return unnamed > 0 ? [...names, `+${unnamed}`].join(", ") : names.join(", ");
  };

  const dayCell = (day: string, rows: number) => {
    const present = attendance[day];
    let att = "";
    if (blank) att = t("printSheet.presentBlank");
    else if (present) att = t("attendance.present", { count: present.length });
    else if (present === null && dayRel(day, today) !== "future") att = t("attendance.notLogged");
    return (
      <td className={styles.pd} rowSpan={rows}>
        <b>{t(`dow.long.${dowKey(day)}`)}</b>
        <span className={styles.n}>{formatDayMonth(day)}</span>
        {att && <span className={styles.pa}>{att}</span>}
      </td>
    );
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
          <col style={{ width: "26mm" }} />
          <col style={{ width: "60mm" }} />
          <col style={{ width: "66mm" }} />
          <col style={{ width: blank ? "41mm" : "25mm" }} />
          <col />
          <col style={{ width: "36mm" }} />
        </colgroup>
        <thead>
          <tr>
            <th>{t("printSheet.colDay")}</th>
            <th>{t("printSheet.colPlanned")}</th>
            <th>{t("cols.actual")}</th>
            <th>{t("cols.result")}</th>
            <th>{t("printSheet.colReason")}</th>
            <th>{t("cols.crew")}</th>
          </tr>
        </thead>
        <tbody>
          {days.map((day) => {
            const items = byDay[day] ?? [];
            if (items.length === 0) {
              return (
                <tr key={day} className={styles.dfirst}>
                  {dayCell(day, 1)}
                  <td colSpan={5} className={styles.pemptyCell}>
                    {t("printSheet.noTasks")}
                  </td>
                </tr>
              );
            }
            const future = dayRel(day, today) === "future";
            return items.map((item, index) => {
              const key = statusKey(item.status);
              const Icon = STATUS_ICON[key];
              const fromWeek = item.carried_from ? carriedFromWeek(item) : null;
              const toWeek = movedToWeek(item);
              const sub = [
                item.unplanned ? t("row.unplanned") : "",
                item.carried_from
                  ? fromWeek !== null
                    ? t("row.carriedFrom", { week: fromWeek })
                    : t("row.carriedFromEarlier")
                  : "",
              ]
                .filter(Boolean)
                .join(" · ");
              return (
                <tr key={item.id} className={index === 0 ? styles.dfirst : undefined}>
                  {index === 0 && dayCell(day, items.length)}
                  <td className={styles.pplan}>
                    {plannedLabel(item)}
                    {sub && <span className={styles.psub}>{sub}</span>}
                  </td>
                  {blank ? (
                    <>
                      <td />
                      <td className={styles.pres}>
                        {(["done", "partialShort", "skippedShort"] as const).map((box) => (
                          <span key={box} className={styles.cbi}>
                            <span className={styles.cb} />
                            {t(box === "done" ? "status.done" : `printSheet.${box}`)}
                          </span>
                        ))}
                      </td>
                      <td />
                    </>
                  ) : (
                    <>
                      <td>{item.actual ?? ""}</td>
                      {key === "todo" ? (
                        <td className={styles.pres}>
                          <span className={styles.pemptyCell}>{future ? "" : t("status.todo")}</span>
                        </td>
                      ) : (
                        <td
                          className={cn(
                            styles.pres,
                            styles.presMark,
                            key === "partial" && styles.presPartial,
                            key === "skipped" && styles.presSkipped,
                          )}
                        >
                          <Icon strokeWidth={2.6} aria-hidden />
                          {t(`status.${key}`)}
                        </td>
                      )}
                      <td className={styles.pwhy}>
                        {isUnfinished(item.status) && item.reason_code && (
                          <>
                            <b>{t(`reason.${item.reason_code}`)}</b>
                            {item.reason_note ? `: ${item.reason_note}` : ""}
                          </>
                        )}
                        {toWeek !== null && <span className={styles.psub}>{t("row.movedTo", { week: toWeek })}</span>}
                      </td>
                    </>
                  )}
                  <td className={styles.pcrew}>{crewNames(item)}</td>
                </tr>
              );
            });
          })}
        </tbody>
      </table>

      <footer className={styles.a4F}>
        <div>
          <span>
            {blank
              ? t.rich("printSheet.summaryBlank", { count: counts.total, b: (chunks) => <b>{chunks}</b> })
              : t.rich("printSheet.summaryCompare", { ...counts, b: (chunks) => <b>{chunks}</b> })}
          </span>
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
