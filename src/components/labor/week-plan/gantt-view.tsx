"use client";

/**
 * The week as a grid (from 1024 px): one column per day, one row per task of
 * the crew. A task is a bar over its days, filled by what is done against the
 * plan; the star says more was done than planned, the amber mark that it is
 * late, the pill at the end how it was rated. About ten tasks fit one screen.
 *
 * A row is a button: pressed, it opens under itself on everything that is
 * typed on the task (each day's quantity and reason, "Thêm ngày", the four
 * ratings, change, delete). A day's header points at that day's tasks, like
 * the day tiles of the full summary.
 */

import { useId } from "react";
import { useTranslations } from "next-intl";
import { ChevronDown, ChevronsLeft, ChevronsRight, HardHat, Pencil, Trash2, TriangleAlert, X } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { formatDayMonth } from "@/lib/utils/formatters";
import {
  barGeometry,
  dayRel,
  dayUnitTotals,
  groupColor,
  isOverPlan,
  progressRatio,
  taskDays,
  totalActual,
} from "@/lib/labor/week-plan";
import type { WeekPlanItem } from "@/types/labor-week-plan";
import {
  DelayLabel,
  GroupChip,
  StarIcon,
  StatusStamp,
  TaskProgress,
  WorkerAvatars,
  dowKey,
  qtyLabel,
  useDelayLabel,
  useGroupLabel,
} from "./parts";
import { TaskDetail } from "./task-detail";
import { useWeekPlanContext } from "./week-plan-context";
import styles from "./week-plan.module.css";

interface GanttViewProps {
  /** The tasks to list, already narrowed by the summary's choices. */
  tasks: WeekPlanItem[];
  /** Ids of the listed tasks that are not on the chosen day. */
  dimmed: string[];
  /** The task whose row is open. */
  openId: string | null;
  onToggle: (id: string) => void;
}

export function GanttView({ tasks, dimmed, openId, onToggle }: GanttViewProps) {
  const t = useTranslations("labor.weekPlan");
  const { today, days, siteTasks, attendance, filter, toggleFilter } = useWeekPlanContext();

  return (
    <div
      className={cn("folio-card", styles.gantt)}
      style={{ "--n": days.length } as React.CSSProperties}
      role="group"
      aria-label={t("gantt.title")}
      data-testid="wp-gantt"
    >
      <div className={styles.gHead}>
        <span className={styles.gHeadCell}>{t("gantt.taskCol")}</span>
        <span className={styles.gDays}>
          {days.map((day) => {
            const rel = dayRel(day, today);
            return (
              <button
                key={day}
                type="button"
                className={cn(styles.gDay, rel === "today" && styles.gDayToday)}
                aria-pressed={filter.day === day}
                aria-current={rel === "today" ? "date" : undefined}
                aria-label={`${t(`dow.long.${dowKey(day)}`)} ${formatDayMonth(day)}${rel === "today" ? `, ${t("days.today")}` : ""}`}
                onClick={() => toggleFilter({ day })}
                data-day={day}
              >
                <b aria-hidden>{t(`dow.short.${dowKey(day)}`)}</b>
                <span className={styles.n} aria-hidden>
                  {rel === "today" ? `${t("days.today")} · ${formatDayMonth(day)}` : formatDayMonth(day)}
                </span>
              </button>
            );
          })}
        </span>
        <span className={styles.gHeadCell}>{t("rating.title")}</span>
      </div>

      <ul className={styles.gRows}>
        {tasks.map((item) => (
          <GanttRow
            key={item.id}
            item={item}
            open={openId === item.id}
            dimmed={dimmed.includes(item.id)}
            onToggle={() => onToggle(item.id)}
          />
        ))}
      </ul>

      {/* What was done each day, unit by unit (never added together), and who was on site. */}
      <div className={styles.gFoot} aria-label={t("days.title")} role="group">
        <span className={styles.gHeadCell}>{t("days.title")}</span>
        <span className={styles.gDays}>
          {days.map((day) => {
            const totals = dayUnitTotals(siteTasks, day);
            const present = attendance[day];
            return (
              <span key={day} className={cn(styles.gTot, dayRel(day, today) === "today" && styles.gCellToday)}>
                {totals.length > 0 ? (
                  <span className={cn(styles.gTotQty, styles.n)} data-testid={`wp-day-totals-${day}`}>
                    {totals.map((row) => (
                      <b key={row.unit}>{qtyLabel(row.actual, null, row.unit || null)}</b>
                    ))}
                  </span>
                ) : (
                  <span aria-hidden className={styles.muted}>
                    —
                  </span>
                )}
                {present && (
                  <span className={cn(styles.gTotAtt, styles.n)} title={t("attendance.source")}>
                    <HardHat size={12} aria-hidden />
                    <span aria-hidden>{present.length}</span>
                    <span className="sr-only">{t("attendance.present", { count: present.length })}</span>
                  </span>
                )}
              </span>
            );
          })}
        </span>
        <span />
      </div>
    </div>
  );
}

interface GanttRowProps {
  item: WeekPlanItem;
  open: boolean;
  dimmed: boolean;
  onToggle: () => void;
}

function GanttRow({ item, open, dimmed, onToggle }: GanttRowProps) {
  const t = useTranslations("labor.weekPlan");
  const { today, canEdit, days, workersById, filter, openForm, deleteItem } = useWeekPlanContext();
  const groupLabel = useGroupLabel();
  const delay = useDelayLabel()(item, today);
  const panelId = useId();

  const geometry = barGeometry(item, days);
  const all = taskDays(item);
  const total = totalActual(item);
  const ratio = progressRatio(item);
  const over = isOverPlan(item);
  const qty =
    item.qty_planned !== null
      ? qtyLabel(total, item.qty_planned, item.unit)
      : total !== null
        ? t("task.totalOnly", { total: qtyLabel(total, null, item.unit) })
        : null;
  const hitDay = filter.day;
  const span = geometry ? geometry.end - geometry.start + 1 : 1;

  // What a screen reader hears for the row: the same things the eye reads along it.
  const spoken = [
    item.title,
    item.group ? groupLabel(item.group) : null,
    qty ?? t("task.noPlannedQty"),
    geometry
      ? t("gantt.range", {
          from: `${t(`dow.long.${dowKey(days[geometry.start - 1])}`)} ${formatDayMonth(days[geometry.start - 1])}`,
          to: `${t(`dow.long.${dowKey(days[geometry.end - 1])}`)} ${formatDayMonth(days[geometry.end - 1])}`,
        })
      : null,
    geometry?.openStart ? t("task.startedOn", { date: formatDayMonth(all[0]) }) : null,
    geometry?.openEnd ? t("task.continuesTo", { date: formatDayMonth(all[all.length - 1]) }) : null,
    over ? t("task.overPlan") : null,
    delay,
    t(`status.${item.status}`),
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <li
      className={styles.gItem}
      data-task={item.id}
      data-status={item.status}
      data-open={open || undefined}
      data-dimmed={dimmed || undefined}
      data-hit={(hitDay !== null && !dimmed) || undefined}
    >
      <button
        type="button"
        className={styles.gRow}
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={spoken}
        onClick={onToggle}
        data-testid={`wp-row-${item.id}`}
      >
        <span className={styles.gTask}>
          <i
            className={styles.gDot}
            style={{ "--g": item.group ? groupColor(item.group) : "var(--line-strong)" } as React.CSSProperties}
            aria-hidden
          />
          <span className={styles.gName}>
            <b title={item.title}>{item.title}</b>
            <span className={cn(styles.gSub, styles.n)}>
              {[item.group ? groupLabel(item.group) : null, qty ?? t("task.noPlannedQty")].filter(Boolean).join(" · ")}
            </span>
          </span>
          {item.worker_ids.length > 0 && <WorkerAvatars ids={item.worker_ids} workersById={workersById} max={2} />}
        </span>

        <span className={styles.gDays}>
          {days.map((day, index) => (
            <span
              key={day}
              className={cn(styles.gCell, dayRel(day, today) === "today" && styles.gCellToday, hitDay === day && styles.gCellHit)}
              style={{ gridColumn: index + 1 }}
              aria-hidden
            />
          ))}
          {geometry && (
            <span
              className={cn(styles.gBar, over && styles.gBarOver, ratio === null && styles.gBarNoPlan)}
              style={
                {
                  gridColumn: `${geometry.start} / ${geometry.end + 1}`,
                  "--g": item.group ? groupColor(item.group) : "var(--ink-2)",
                } as React.CSSProperties
              }
              data-testid={`wp-bar-${item.id}`}
              data-start={geometry.start}
              data-end={geometry.end}
              data-open-start={geometry.openStart || undefined}
              data-open-end={geometry.openEnd || undefined}
            >
              {ratio !== null && <i className={styles.gFill} style={{ width: `${Math.round(ratio * 100)}%` }} data-testid="wp-bar-fill" />}
              {geometry.gaps.map((column) => (
                <i
                  key={column}
                  className={styles.gGap}
                  style={{ left: `${((column - geometry.start) / span) * 100}%`, width: `${100 / span}%` }}
                  title={t("gantt.gap")}
                />
              ))}
              {geometry.openStart && (
                <span className={styles.gOpen} title={t("task.startedOn", { date: formatDayMonth(all[0]) })}>
                  <ChevronsLeft size={12} aria-hidden />
                </span>
              )}
              {(qty !== null || over) && (
                <span className={cn(styles.gLabel, styles.n)}>
                  {over && <StarIcon size={15} />}
                  {item.qty_planned !== null ? qty : qtyLabel(total, null, item.unit)}
                </span>
              )}
              <span className={styles.gBarEnd}>
                {delay && (
                  <span className={styles.gLate} title={delay} data-testid="wp-delay-mark">
                    <TriangleAlert size={12} aria-hidden />
                  </span>
                )}
                {geometry.openEnd && (
                  <span className={styles.gOpen} title={t("task.continuesTo", { date: formatDayMonth(all[all.length - 1]) })}>
                    <ChevronsRight size={12} aria-hidden />
                  </span>
                )}
              </span>
            </span>
          )}
        </span>

        <span className={styles.gRes}>
          <StatusStamp status={item.status} />
          <ChevronDown size={16} aria-hidden className={styles.chev} />
        </span>
      </button>

      {open && (
        <div id={panelId} className={styles.gPanel} role="region" aria-label={t("gantt.detailAria", { task: item.title })} data-testid="wp-detail">
          <div className={styles.gPanelH}>
            <GroupChip group={item.group} />
            <h3>{item.title}</h3>
            <TaskProgress item={item} />
            <span className={cn(styles.cap, styles.n)}>
              {item.planned_days !== null
                ? t("task.daysOfPlanned", { count: all.length, planned: item.planned_days })
                : t("task.days", { count: all.length })}
            </span>
            <span className={styles.gPanelActions}>
              {canEdit && (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => openForm(item.id)}
                    aria-label={t("task.editAria", { task: item.title })}
                  >
                    <Pencil aria-hidden />
                    {t("task.edit")}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => deleteItem(item)}
                    aria-label={t("owner.deleteAria", { task: item.title })}
                  >
                    <Trash2 aria-hidden />
                    {t("form.delete")}
                  </Button>
                </>
              )}
              <button type="button" className={styles.iconbtn} onClick={onToggle} aria-label={t("form.close")} title={t("form.close")}>
                <X size={16} aria-hidden />
              </button>
            </span>
          </div>
          {delay && (
            <div className={styles.gPanelLate}>
              <DelayLabel item={item} today={today} />
            </div>
          )}
          <TaskDetail item={item} hitDay={hitDay} />
        </div>
      )}
    </li>
  );
}
