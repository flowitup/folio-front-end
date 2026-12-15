"use client";

/**
 * One day of the week in the tracking view: a card that opens and closes,
 * with the day's jobs (planned → actual), the "Ghi thực tế" quick-entry mode
 * and "add a job that was not planned".
 */

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Check, ChevronRight, HardHat, Pencil, Plus } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { formatDayMonth } from "@/lib/utils/formatters";
import { countItems, dayRel } from "@/lib/labor/week-plan";
import type { DayRel } from "@/lib/labor/week-plan";
import { dowKey } from "./parts";
import { TaskRow } from "./task-row";
import { useWeekPlanContext } from "./week-plan-context";
import styles from "./week-plan.module.css";
import type { WeekPlanItem } from "@/types/labor-week-plan";

const TICK_CLASS = { done: styles.tkDone, partial: styles.tkPartial, skipped: styles.tkSkipped, planned: "" } as const;

/** The little squares of a day: one per job, coloured by result. */
export function DayTicks({ statuses }: { statuses: (keyof typeof TICK_CLASS)[] }) {
  if (statuses.length === 0) return null;
  return (
    <span className={styles.ticks} aria-hidden>
      {statuses.map((status, i) => (
        <i key={i} className={cn(styles.tk, TICK_CLASS[status])} />
      ))}
    </span>
  );
}

/**
 * How many workers were on site that day, read from attendance. Shows nothing
 * when it is not known (a member only knows today's crew).
 */
export function useAttendanceLabel(): (day: string, rel: DayRel) => { known: boolean; count: number; text: string } {
  const t = useTranslations("labor.weekPlan.attendance");
  const { attendance } = useWeekPlanContext();
  return (day, rel) => {
    const present = attendance[day];
    if (present === undefined) return { known: false, count: 0, text: "" };
    if (present) return { known: true, count: present.length, text: t("present", { count: present.length }) };
    return { known: true, count: 0, text: rel === "future" ? t("notYet") : t("notLogged") };
  };
}

/** Put the cursor in a job's "actual" field. False when that line is not drawn (yet). */
function focusActualField(itemId: string): boolean {
  const field = document.getElementById(`wp-actual-${itemId}`);
  field?.focus();
  return Boolean(field);
}

interface DayCardProps {
  day: string;
  open: boolean;
  editing: boolean;
  onToggle: () => void;
  onToggleEdit: () => void;
}

const NO_ITEMS: WeekPlanItem[] = [];

export function DayCard({ day, open, editing: editingAsked, onToggle, onToggleEdit }: DayCardProps) {
  const t = useTranslations("labor.weekPlan");
  const { today, canEdit, byDay, addItem } = useWeekPlanContext();
  const attendanceLabel = useAttendanceLabel();

  const items = byDay[day] ?? NO_ITEMS;
  const rel = dayRel(day, today);
  const editing = canEdit && rel !== "future" && editingAsked;
  const counts = countItems(items);
  const dayName = t(`dow.long.${dowKey(day)}`);
  const att = attendanceLabel(day, rel);

  let summary: string;
  let warn = false;
  if (counts.total === 0) summary = t("day.noTasks");
  else if (rel === "future") summary = t("day.plannedCount", { count: counts.total });
  else {
    const parts: string[] = [];
    if (counts.done) parts.push(t("day.doneCount", { count: counts.done }));
    if (counts.partial) parts.push(t("day.partialCount", { count: counts.partial }));
    if (counts.skipped) parts.push(t("day.skippedCount", { count: counts.skipped }));
    if (counts.todo) parts.push(t("day.todoCount", { count: counts.todo }));
    summary = parts.join(" · ");
    warn = rel === "past" && counts.todo > 0;
  }

  // "Add a job that was not planned": the new line takes the focus, ready for what was done.
  const [unplanned, setUnplanned] = useState("");
  const addInputRef = useRef<HTMLInputElement>(null);
  const focusRowRef = useRef<string | null>(null);
  useEffect(() => {
    if (focusRowRef.current && focusActualField(focusRowRef.current)) focusRowRef.current = null;
  }, [items]);

  async function addUnplanned() {
    const text = unplanned.trim();
    if (!text) {
      addInputRef.current?.focus();
      return;
    }
    setUnplanned("");
    const created = await addItem({ date: day, planned: text, unplanned: true });
    if (!created) {
      setUnplanned((current) => current || text);
      return;
    }
    // The new line may be drawn already, or on the next render (the effect above).
    if (!focusActualField(created.id)) focusRowRef.current = created.id;
  }

  const bodyId = `wp-day-body-${day}`;

  return (
    <article
      id={`wp-day-${day}`}
      className={cn("folio-card", styles.day, rel === "today" && styles.dayToday, open && styles.dayOpen)}
      data-day={day}
    >
      <div className={styles.dayH}>
        <button type="button" className={styles.dayToggle} onClick={onToggle} aria-expanded={open} aria-controls={bodyId}>
          <ChevronRight size={16} className={styles.chev} aria-hidden />
          <span className={styles.dayTitle}>{dayName}</span>
          <span className={cn(styles.dayDate, styles.n)}>{formatDayMonth(day)}</span>
          {rel === "today" && <span className={cn("stamp accent", styles.stamp)}>{t("day.today")}</span>}
        </button>
        <div className={styles.dayMeta}>
          <DayTicks statuses={items.map((item) => item.status)} />
          <span className={cn(styles.sum, warn && styles.sumWarn)}>{summary}</span>
          {att.known && (
            <span className={cn(styles.att, att.count === 0 && styles.attNone)} title={t("attendance.source")}>
              <HardHat size={14} aria-hidden />
              <span className={styles.n}>
                {att.count > 0 ? t.rich("attendance.presentRich", { count: att.count, b: (chunks) => <b>{chunks}</b> }) : att.text}
              </span>
            </span>
          )}
        </div>
        {canEdit && rel !== "future" && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className={styles.dayEdit}
            onClick={onToggleEdit}
            aria-pressed={editing}
            data-testid={`wp-edit-day-${day}`}
          >
            {editing ? <Check aria-hidden /> : <Pencil aria-hidden />}
            {editing ? t("day.editDone") : t("day.edit")}
          </Button>
        )}
      </div>
      <div className={styles.dayBody} id={bodyId}>
        {items.length > 0 && !editing && (
          <div className={styles.rowsHead} aria-hidden>
            <span />
            <span>{t("cols.planned")}</span>
            <span>{t("cols.actual")}</span>
            <span>{t("cols.result")}</span>
            <span>{t("cols.crew")}</span>
            <span />
          </div>
        )}
        {items.length > 0 ? (
          items.map((item) => <TaskRow key={item.id} item={item} editing={editing} />)
        ) : (
          <div className={styles.emptyDay}>{t("day.empty")}</div>
        )}
        {editing && (
          <div className={styles.addrow}>
            <input
              ref={addInputRef}
              type="text"
              className={styles.input}
              value={unplanned}
              onChange={(event) => setUnplanned(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  void addUnplanned();
                }
              }}
              placeholder={t("unplanned.placeholder")}
              aria-label={t("unplanned.aria", { day: dayName })}
              autoComplete="off"
              maxLength={500}
            />
            <Button type="button" variant="outline" onClick={() => void addUnplanned()}>
              <Plus aria-hidden />
              {t("unplanned.add")}
            </Button>
          </div>
        )}
      </div>
    </article>
  );
}
