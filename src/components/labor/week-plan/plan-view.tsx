"use client";

/**
 * Planning view ("Lập kế hoạch"): one card per day, type the planned jobs
 * and press Enter to add each one. Assigning workers is optional. Above the
 * days: the jobs left unfinished last week, to pick and continue.
 */

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Check, Copy, CornerUpRight, Plus, Trash2 } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { formatDate, formatDayMonth } from "@/lib/utils/formatters";
import { dayRel } from "@/lib/labor/week-plan";
import type { WeekPlanItem } from "@/types/labor-week-plan";
import { CarryList } from "./carry-list";
import { DraftField, WorkerAvatars, dowKey } from "./parts";
import { usePlannedLabel } from "./task-row";
import { useWeekPlanContext } from "./week-plan-context";
import styles from "./week-plan.module.css";

interface PlanViewProps {
  /** A change is waiting to be saved or on its way. */
  saving: boolean;
  onSave: () => void;
  sunday: boolean;
  onSundayChange: (on: boolean) => void;
  /** Last week's unfinished jobs not carried over yet, and its ISO number. */
  previousUnfinished: WeekPlanItem[];
  previousWeekNumber: number;
  carryExcluded: Set<string>;
  onCarryToggle: (id: string, selected: boolean) => void;
  onCarry: () => void;
  carrying: boolean;
  onDuplicate: (item: WeekPlanItem) => void;
  onDelete: (item: WeekPlanItem) => void;
}

export function PlanView({
  saving,
  onSave,
  sunday,
  onSundayChange,
  previousUnfinished,
  previousWeekNumber,
  carryExcluded,
  onCarryToggle,
  onCarry,
  carrying,
  onDuplicate,
  onDelete,
}: PlanViewProps) {
  const t = useTranslations("labor.weekPlan");
  const { weekNumber, days, byDay } = useWeekPlanContext();

  const total = days.reduce((sum, day) => sum + (byDay[day]?.length ?? 0), 0);
  const first = days[0];
  const last = days[days.length - 1];
  const selected = previousUnfinished.filter((item) => !carryExcluded.has(item.id)).length;

  return (
    <>
      <section className={cn("folio-card", styles.planhead)}>
        <div>
          <h2>
            {t("plan.title", { week: weekNumber })}{" "}
            <span aria-live="polite" data-testid="wp-plan-state">
              {saving ? (
                <span className={cn("stamp warning", styles.stamp)}>{t("plan.saving")}</span>
              ) : total === 0 ? (
                <span className={cn("stamp", styles.stamp, styles.stampMuted)}>{t("plan.empty")}</span>
              ) : (
                <span className={cn("stamp positive", styles.stamp)}>
                  <Check size={12} aria-hidden />
                  {t("plan.saved")}
                </span>
              )}
            </span>
          </h2>
          <p>
            {t("plan.intro", {
              fromDay: t(`dow.long.${dowKey(first)}`),
              from: formatDayMonth(first),
              toDay: t(`dow.long.${dowKey(last)}`),
              to: formatDate(last),
            })}
          </p>
        </div>
        <div className={styles.phActions}>
          <label className={styles.switch}>
            <input type="checkbox" role="switch" checked={sunday} onChange={(event) => onSundayChange(event.target.checked)} />
            <span className={styles.sw} />
            {t("plan.sunday")}
          </label>
          <Button type="button" onClick={onSave} data-testid="wp-save-plan">
            <Check aria-hidden />
            {t("plan.save")}
          </Button>
        </div>
      </section>

      {previousUnfinished.length > 0 && (
        <section
          className={cn("folio-card", styles.carrybox)}
          aria-label={t("plan.carryAria", { week: previousWeekNumber })}
          data-testid="wp-carrybox"
        >
          <div className={styles.cbH}>
            <div>
              <h3>{t("plan.carryTitle", { count: previousUnfinished.length, week: previousWeekNumber })}</h3>
              <p className={styles.cap}>{t("plan.carryHint", { day: t(`dow.long.${dowKey(first)}`) })}</p>
            </div>
            <Button type="button" variant="outline" onClick={onCarry} disabled={selected === 0 || carrying} data-testid="wp-carry-here">
              <CornerUpRight aria-hidden />
              {t("plan.carry", { count: selected, week: weekNumber })}
            </Button>
          </div>
          <CarryList items={previousUnfinished} excluded={carryExcluded} onToggle={onCarryToggle} />
        </section>
      )}

      <div className={styles.planGrid}>
        {days.map((day) => (
          <PlanDay key={day} day={day} onDuplicate={onDuplicate} onDelete={onDelete} />
        ))}
      </div>
    </>
  );
}

function PlanDay({
  day,
  onDuplicate,
  onDelete,
}: {
  day: string;
  onDuplicate: (item: WeekPlanItem) => void;
  onDelete: (item: WeekPlanItem) => void;
}) {
  const t = useTranslations("labor.weekPlan");
  const { today, byDay, workersById, carriedFromWeek, editItem, commitItem, addItem, openSheet } = useWeekPlanContext();
  const plannedLabel = usePlannedLabel();
  const items = byDay[day] ?? [];
  const dayName = t(`dow.long.${dowKey(day)}`);

  const [text, setText] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  // The field empties at once so the next job can be typed while this one is saved;
  // a job that could not be saved comes back into the field if nothing was typed since.
  async function add() {
    const planned = text.trim();
    inputRef.current?.focus();
    if (!planned) return;
    setText("");
    const created = await addItem({ date: day, planned });
    if (!created) setText((current) => current || planned);
  }

  return (
    <article className={cn("folio-card", styles.pday)} data-plan-day={day}>
      <div className={styles.pdayH}>
        <span className={styles.dayTitle}>{dayName}</span>
        <span className={cn(styles.dayDate, styles.n)}>{formatDayMonth(day)}</span>
        {dayRel(day, today) === "today" && <span className={cn("stamp accent", styles.stamp)}>{t("day.today")}</span>}
        <span className={cn(styles.cnt, styles.n)}>{items.length > 0 ? t("plan.count", { count: items.length }) : ""}</span>
      </div>
      {items.length > 0 ? (
        <ol className={styles.plist}>
          {items.map((item, index) => {
            const label = plannedLabel(item);
            const fromWeek = item.carried_from ? carriedFromWeek(item) : null;
            return (
              <li key={item.id}>
                <span className={cn(styles.pn, styles.n)}>{index + 1}</span>
                <div className={styles.pin}>
                  <DraftField
                    value={item.planned}
                    required={!item.unplanned}
                    onEdit={(planned) => editItem(item.id, { planned }, "typing")}
                    onCommit={() => commitItem(item.id)}
                    aria-label={t("plan.taskAria", { index: index + 1, day: dayName })}
                    maxLength={500}
                  />
                </div>
                <div className={styles.pcrew}>
                  {item.worker_ids.length > 0 ? (
                    <button
                      type="button"
                      className={cn(styles.avAdd, styles.avAddFilled)}
                      onClick={() => openSheet(item.id)}
                      aria-label={t("plan.changeCrewAria", { task: label })}
                    >
                      <WorkerAvatars ids={item.worker_ids} workersById={workersById} />
                    </button>
                  ) : (
                    <button
                      type="button"
                      className={styles.avAdd}
                      onClick={() => openSheet(item.id)}
                      aria-label={`${t("row.assignAria")}: ${label}`}
                    >
                      <Plus size={12} aria-hidden />
                      {t("row.assign")}
                    </button>
                  )}
                  {item.carried_from && (
                    <span className={styles.tag}>
                      <CornerUpRight size={12} aria-hidden />
                      {fromWeek !== null ? t("plan.fromWeek", { week: fromWeek }) : t("row.carriedFromEarlier")}
                    </span>
                  )}
                  {item.unplanned && <span className={styles.tag}>{t("row.unplanned")}</span>}
                  {item.status !== "planned" && <span className={styles.tag}>{t("plan.logged")}</span>}
                </div>
                <div className={styles.pact}>
                  <button
                    type="button"
                    className={styles.iconbtn}
                    onClick={() => onDuplicate(item)}
                    aria-label={`${t("plan.repeatAria")}: ${label}`}
                    title={t("plan.repeat")}
                  >
                    <Copy size={16} aria-hidden />
                  </button>
                  <button
                    type="button"
                    className={styles.iconbtn}
                    onClick={() => onDelete(item)}
                    aria-label={t("plan.deleteAria", { task: label })}
                    title={t("plan.delete")}
                  >
                    <Trash2 size={16} aria-hidden />
                  </button>
                </div>
              </li>
            );
          })}
        </ol>
      ) : (
        <div className={styles.pempty}>{t("plan.dayEmpty")}</div>
      )}
      <div className={styles.addrow}>
        <input
          ref={inputRef}
          type="text"
          className={styles.input}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              void add();
            }
          }}
          placeholder={t("plan.addPlaceholder")}
          aria-label={t("plan.addAria", { day: dayName, date: formatDayMonth(day) })}
          autoComplete="off"
          maxLength={500}
        />
        <Button type="button" variant="outline" onClick={() => void add()}>
          <Plus aria-hidden />
          {t("unplanned.add")}
        </Button>
      </div>
    </article>
  );
}
