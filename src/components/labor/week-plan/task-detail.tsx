"use client";

/**
 * Everything that is typed on a task of the crew: one cell per day of the
 * task (that day's quantity, why it was slow), "Thêm ngày", and the four
 * ratings. The card of the list and the open row of the week's grid both
 * show this same body.
 */

import { useState } from "react";
import { useTranslations } from "next-intl";
import { CalendarPlus, X } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { formatDayMonth } from "@/lib/utils/formatters";
import { dayRel, entryOn, taskDays } from "@/lib/labor/week-plan";
import type { WeekPlanEntry, WeekPlanItem } from "@/types/labor-week-plan";
import { DraftField, QtyField, REASON_ICON, ReasonChips, dowKey, qtyLabel } from "./parts";
import { RatingButtons } from "./rating-buttons";
import { useWeekPlanContext } from "./week-plan-context";
import styles from "./week-plan.module.css";

interface TaskDetailProps {
  item: WeekPlanItem;
  /** The day chosen in the summary: this task's cell of that day is marked. */
  hitDay?: string | null;
}

export function TaskDetail({ item, hitDay = null }: TaskDetailProps) {
  const t = useTranslations("labor.weekPlan");
  const { canEdit, days, addDay } = useWeekPlanContext();
  // The day whose "why it was slow" is open.
  const [openDay, setOpenDay] = useState<string | null>(null);

  const all = taskDays(item);
  const before = all.filter((day) => day < days[0]).length;
  const after = all.filter((day) => day > days[days.length - 1]).length;
  const openEntry = openDay ? entryOn(item, openDay) : undefined;

  return (
    <>
      <div className={styles.tcDays} style={{ "--n": days.length } as React.CSSProperties}>
        {days.map((day, index) => {
          const entry = entryOn(item, day);
          if (!entry) return <div key={day} className={styles.dcEmpty} style={{ gridColumn: index + 1 }} aria-hidden />;
          return (
            <DayCell
              key={day}
              item={item}
              entry={entry}
              column={index + 1}
              open={openDay === day}
              hit={hitDay === day}
              onToggle={() => setOpenDay(openDay === day ? null : day)}
            />
          );
        })}
      </div>

      {(before > 0 || after > 0 || canEdit) && (
        <div className={styles.tcFoot}>
          <span className={styles.tags}>
            {before > 0 && <span className={styles.tag}>{t("task.startedOn", { date: formatDayMonth(all[0]) })}</span>}
            {after > 0 && (
              <span className={cn(styles.tag, styles.tagMoved)}>
                {t("task.continuesTo", { date: formatDayMonth(all[all.length - 1]) })}
              </span>
            )}
          </span>
          {canEdit && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => addDay(item)}
              aria-label={t("task.addDayAria", { task: item.title })}
              data-testid={`wp-add-day-${item.id}`}
            >
              <CalendarPlus aria-hidden />
              {t("task.addDay")}
            </Button>
          )}
        </div>
      )}

      {openEntry && <DayDetail item={item} entry={openEntry} onClose={() => setOpenDay(null)} />}

      {canEdit ? (
        <footer className={styles.tcRate}>
          <span className={styles.cap}>{t("rating.title")}</span>
          <RatingButtons item={item} />
        </footer>
      ) : (
        item.reason_code && (
          <footer className={styles.tcRate}>
            <span className={styles.cap}>{t("rating.reason")}</span>
            <span className={styles.why}>
              <b>{t(`reason.${item.reason_code}`)}</b>
              {item.reason_note && <span>{item.reason_note}</span>}
            </span>
          </footer>
        )
      )}
    </>
  );
}

interface DayCellProps {
  item: WeekPlanItem;
  entry: WeekPlanEntry;
  column: number;
  open: boolean;
  /** The day chosen in the summary. */
  hit: boolean;
  onToggle: () => void;
}

/** One day of the task: the quantity done that day, and a way to say why it was slow. */
function DayCell({ item, entry, column, open, hit, onToggle }: DayCellProps) {
  const t = useTranslations("labor.weekPlan");
  const { today, canEdit, logEntry, commit, removeDay } = useWeekPlanContext();
  const day = entry.date;
  const rel = dayRel(day, today);
  const dayName = t(`dow.long.${dowKey(day)}`);
  const ReasonIcon = entry.reason_code ? REASON_ICON[entry.reason_code] : null;
  const hasDetail = Boolean(entry.reason_code || entry.reason_note || entry.note);

  return (
    <div
      className={cn(styles.dc, rel === "today" && styles.dcToday, rel === "future" && styles.dcFuture)}
      style={{ gridColumn: column }}
      data-day={day}
      data-hit={hit || undefined}
    >
      <div className={styles.dcHd}>
        <span className={styles.dcDow}>{t(`dow.short.${dowKey(day)}`)}</span>
        <span className={cn(styles.dcDate, styles.n)}>{formatDayMonth(day)}</span>
        {canEdit && item.entries.length > 1 && (
          <button
            type="button"
            className={styles.dcRemove}
            onClick={() => removeDay(item, day)}
            aria-label={t("task.removeDayAria", { day: dayName, task: item.title })}
            title={t("task.removeDay")}
          >
            <X size={12} aria-hidden />
          </button>
        )}
      </div>
      <div className={styles.dcQty}>
        {canEdit ? (
          <QtyField
            id={`wp-qty-${item.id}-${day}`}
            value={entry.qty_actual}
            onEdit={(qty_actual) => logEntry(item.id, day, { qty_actual }, "typing")}
            onCommit={() => commit(item.id, day)}
            placeholder="0"
            aria-label={t("task.qtyAria", { day: dayName, task: item.title })}
          />
        ) : (
          <b className={cn(styles.dcRead, styles.n)}>
            {entry.qty_actual === null ? (
              <>
                <span aria-hidden>—</span>
                <span className="sr-only">{t("task.noQty")}</span>
              </>
            ) : (
              qtyLabel(entry.qty_actual, null, null)
            )}
          </b>
        )}
        {item.unit && <span className={styles.dcUnit}>{item.unit}</span>}
      </div>
      {(canEdit || hasDetail) && (
        <button
          type="button"
          className={cn(styles.dcWhy, entry.reason_code && styles.dcWhyOn)}
          onClick={onToggle}
          aria-expanded={open}
          aria-label={
            entry.reason_code
              ? t("task.dayReasonAria", { day: dayName, reason: t(`reason.${entry.reason_code}`) })
              : t("task.dayReasonAddAria", { day: dayName })
          }
        >
          {ReasonIcon ? <ReasonIcon size={12} aria-hidden /> : null}
          <span>{entry.reason_code ? t(`reason.${entry.reason_code}`) : hasDetail ? t("task.dayNote") : t("task.dayReasonAdd")}</span>
        </button>
      )}
    </div>
  );
}

/** Why a day was slow (one reason, a note) and a free note of the day. */
function DayDetail({ item, entry, onClose }: { item: WeekPlanItem; entry: WeekPlanEntry; onClose: () => void }) {
  const t = useTranslations("labor.weekPlan");
  const { canEdit, logEntry, commit } = useWeekPlanContext();
  const day = entry.date;
  const dayName = `${t(`dow.long.${dowKey(day)}`)} ${formatDayMonth(day)}`;

  return (
    <div className={styles.dayDetail} data-testid="wp-day-detail">
      <div className={styles.ddH}>
        <span className={styles.lbl}>{t("task.dayDetailTitle", { day: dayName })}</span>
        <button type="button" className={styles.iconbtn} onClick={onClose} aria-label={t("form.close")}>
          <X size={16} aria-hidden />
        </button>
      </div>
      {canEdit ? (
        <>
          <ReasonChips reason={entry.reason_code} onChange={(reason_code) => logEntry(item.id, day, { reason_code })} />
          <DraftField
            value={entry.reason_note ?? ""}
            onEdit={(reason_note) => logEntry(item.id, day, { reason_note }, "typing")}
            onCommit={() => commit(item.id, day)}
            placeholder={t("reason.notePlaceholder")}
            aria-label={t("reason.noteAria")}
            maxLength={1000}
          />
          <DraftField
            value={entry.note ?? ""}
            onEdit={(note) => logEntry(item.id, day, { note }, "typing")}
            onCommit={() => commit(item.id, day)}
            placeholder={t("task.dayNotePlaceholder")}
            aria-label={t("task.dayNote")}
            maxLength={1000}
          />
        </>
      ) : (
        <div className={styles.why}>
          {entry.reason_code && <b>{t(`reason.${entry.reason_code}`)}</b>}
          {entry.reason_note && <span>{entry.reason_note}</span>}
          {entry.note && <span>{entry.note}</span>}
        </div>
      )}
    </div>
  );
}
