"use client";

/**
 * The week's board: the summary (ratings, late tasks, planned against done
 * per unit, one tile per day), the row of the owner's own tasks, then one
 * card per task of the crew, each running over its days.
 */

import { useTranslations } from "next-intl";
import { Check, Info, Plus } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { weekRel } from "@/lib/labor/week-plan";
import type { CreateWeekPlanItemPayload, WeekPlanItem } from "@/types/labor-week-plan";
import { OwnerRow } from "./owner-row";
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
  const { today, canEdit, weekNumber, days, siteTasks } = useWeekPlanContext();
  const future = weekRel(days, today) === "future";

  return (
    <>
      <WeekSummary />
      <OwnerRow onAdd={onAddOwnerTask} />
      <section className={styles.tasks} aria-label={t("task.sectionTitle")}>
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
        {siteTasks.length > 0 ? (
          siteTasks.map((item) => <TaskCard key={item.id} item={item} />)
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
