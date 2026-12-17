"use client";

/**
 * The week's board: the summary (ratings, late tasks, planned against done
 * per unit, one tile per day), the row of the owner's own tasks, then one
 * card per task of the crew, each running over its days.
 *
 * What is clicked in the summary narrows the list of cards (a rating, the
 * late tasks, a unit) or points at a day's tasks; a bar above the list says
 * how many tasks are left and takes the choice off.
 */

import { useEffect, useRef } from "react";
import { useTranslations } from "next-intl";
import { Check, Info, Plus, X } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { formatDayMonth } from "@/lib/utils/formatters";
import { applyWeekFilter, isWeekFilterActive, unitKey, weekRel } from "@/lib/labor/week-plan";
import type { CreateWeekPlanItemPayload, WeekPlanItem } from "@/types/labor-week-plan";
import { OwnerRow } from "./owner-row";
import { dowKey } from "./parts";
import { TaskCard } from "./task-card";
import { useWeekPlanContext } from "./week-plan-context";
import { WeekSummary } from "./week-summary";
import styles from "./week-plan.module.css";

interface BoardViewProps {
  /** A change is waiting to be saved or on its way. */
  saving: boolean;
  sunday: boolean;
  onSundayChange: (on: boolean) => void;
  onNewTask: () => void;
  onAddOwnerTask: (payload: CreateWeekPlanItemPayload) => Promise<WeekPlanItem | null>;
}

export function BoardView({ saving, sunday, onSundayChange, onNewTask, onAddOwnerTask }: BoardViewProps) {
  const t = useTranslations("labor.weekPlan");
  const { today, canEdit, weekNumber, days, siteTasks, filter, clearFilter } = useWeekPlanContext();
  const future = weekRel(days, today) === "future";
  const filtering = isWeekFilterActive(filter);
  const { shown, dimmed, count, firstOnDay } = applyWeekFilter(siteTasks, filter, today);

  // A day was chosen in the summary: bring its first task into view.
  const list = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!firstOnDay) return;
    const card = [...(list.current?.querySelectorAll<HTMLElement>("[data-task]") ?? [])].find(
      (element) => element.dataset.task === firstOnDay,
    );
    if (!card || typeof card.scrollIntoView !== "function") return;
    const calm = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    card.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
  }, [filter.day, firstOnDay]);

  // The choices, in words, in the order of the summary.
  const choices: string[] = [];
  if (filter.rating) choices.push(t(`status.${filter.rating}`));
  if (filter.late) choices.push(t("filter.late"));
  if (filter.unit !== null) {
    const unit = siteTasks.find((item) => unitKey(item.unit) === filter.unit)?.unit?.trim() || filter.unit;
    choices.push(t("filter.unit", { unit: unit || t("summary.noUnit") }));
  }
  if (filter.day) choices.push(t("filter.day", { day: `${t(`dow.long.${dowKey(filter.day)}`)} ${formatDayMonth(filter.day)}` }));

  return (
    <>
      <WeekSummary />
      <OwnerRow onAdd={onAddOwnerTask} />
      <section ref={list} className={styles.tasks} aria-label={t("task.sectionTitle")}>
        <div className={styles.listbar}>
          <h2>
            {t("task.sectionTitle")}
            {canEdit && (
              <span aria-live="polite" data-testid="wp-save-state">
                {saving ? (
                  <span className={cn("stamp warning", styles.stamp)}>{t("saving.saving")}</span>
                ) : (
                  <span className={cn("stamp positive", styles.stamp)}>
                    <Check size={12} aria-hidden />
                    {t("saving.saved")}
                  </span>
                )}
              </span>
            )}
          </h2>
          {canEdit && (
            <div className={styles.listActions}>
              <label className={styles.switch}>
                <input type="checkbox" checked={sunday} onChange={(event) => onSundayChange(event.target.checked)} />
                <span className={styles.sw} aria-hidden />
                {t("sunday")}
              </label>
              <Button type="button" onClick={onNewTask} data-testid="wp-new-task">
                <Plus aria-hidden />
                {t("task.add")}
              </Button>
            </div>
          )}
        </div>
        {future && siteTasks.length > 0 && (
          <div className={styles.banner}>
            <Info size={16} aria-hidden />
            <span>{t("task.futureBanner", { week: weekNumber })}</span>
          </div>
        )}
        {filtering && siteTasks.length > 0 && (
          <div className={styles.filterbar} role="status" aria-label={t("filter.title")} data-testid="wp-filter-bar">
            <b className={styles.n} data-testid="wp-filter-count">
              {t("filter.count", { count })}
            </b>
            <ul className={styles.filterChoices}>
              {choices.map((choice) => (
                <li key={choice}>{choice}</li>
              ))}
            </ul>
            <Button type="button" variant="outline" size="sm" onClick={clearFilter} data-testid="wp-filter-clear">
              <X aria-hidden />
              {t("filter.clear")}
            </Button>
          </div>
        )}
        {filtering && siteTasks.length > 0 && count === 0 && (
          <div className={cn("folio-card", styles.emptyWeek)} data-testid="wp-filter-empty">
            <p>{t("filter.empty")}</p>
            <p className={styles.hint}>{t("filter.emptyHint")}</p>
          </div>
        )}
        {siteTasks.length > 0 ? (
          shown.map((item) => (
            <TaskCard key={item.id} item={item} hitDay={filter.day} dimmed={dimmed.includes(item.id)} />
          ))
        ) : (
          <div className={cn("folio-card", styles.emptyWeek)} data-testid="wp-empty">
            <p>{t("task.empty")}</p>
            {canEdit && <p className={styles.hint}>{t("task.emptyHint")}</p>}
          </div>
        )}
      </section>
    </>
  );
}
