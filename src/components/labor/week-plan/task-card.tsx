"use client";

/**
 * One task of the crew in the list of cards (below 1024 px). Closed, the card
 * says what, how far (total / planned, with the star when over plan), how it
 * was rated and whether it is late; pressed, it opens on the task's days,
 * "Thêm ngày" and the four ratings.
 */

import { useId } from "react";
import { useTranslations } from "next-intl";
import { ChevronDown, Pencil, Trash2 } from "lucide-react";

import { cn } from "@/lib/utils";
import { taskDays } from "@/lib/labor/week-plan";
import type { WeekPlanItem } from "@/types/labor-week-plan";
import { DelayLabel, GroupChip, StatusStamp, TaskProgress, WorkerAvatars } from "./parts";
import { TaskDetail } from "./task-detail";
import { useWeekPlanContext } from "./week-plan-context";
import styles from "./week-plan.module.css";

interface TaskCardProps {
  item: WeekPlanItem;
  open: boolean;
  onToggle: () => void;
  /** The day chosen in the summary: this task's cell of that day is marked. */
  hitDay?: string | null;
  /** A day is chosen in the summary and this task is not on it. */
  dimmed?: boolean;
}

export function TaskCard({ item, open, onToggle, hitDay = null, dimmed = false }: TaskCardProps) {
  const t = useTranslations("labor.weekPlan");
  const { today, canEdit, workersById, openForm, deleteItem } = useWeekPlanContext();
  const bodyId = useId();
  const all = taskDays(item);

  return (
    <article
      className={cn("folio-card", styles.tcard)}
      data-task={item.id}
      data-status={item.status}
      data-open={open || undefined}
      data-dimmed={dimmed || undefined}
      data-hit={(hitDay !== null && !dimmed) || undefined}
    >
      <header
        className={styles.tcH}
        // A tap anywhere on the closed part opens the card; the buttons in it keep their own job.
        onClick={(event) => {
          if (!(event.target as HTMLElement).closest("button, a, input")) onToggle();
        }}
      >
        <div className={styles.tcTitle}>
          <h3>
            <button
              type="button"
              className={styles.tcToggle}
              aria-expanded={open}
              aria-controls={bodyId}
              onClick={onToggle}
              data-testid={`wp-toggle-${item.id}`}
            >
              <span>{item.title}</span>
              <ChevronDown size={16} aria-hidden className={styles.chev} />
            </button>
          </h3>
          {(!canEdit || !open) && <StatusStamp status={item.status} />}
          {canEdit && open && (
            <>
              <button
                type="button"
                className={cn(styles.iconbtn, styles.tcEdit)}
                onClick={() => openForm(item.id)}
                aria-label={t("task.editAria", { task: item.title })}
                title={t("task.edit")}
              >
                <Pencil size={16} aria-hidden />
              </button>
              <button
                type="button"
                className={cn(styles.iconbtn, styles.tcEdit)}
                onClick={() => deleteItem(item)}
                aria-label={t("owner.deleteAria", { task: item.title })}
                title={t("form.delete")}
              >
                <Trash2 size={16} aria-hidden />
              </button>
            </>
          )}
        </div>
        <div className={styles.tcMeta}>
          <GroupChip group={item.group} />
          <TaskProgress item={item} />
          {open && (
            <span className={cn(styles.cap, styles.n)}>
              {item.planned_days !== null
                ? t("task.daysOfPlanned", { count: all.length, planned: item.planned_days })
                : t("task.days", { count: all.length })}
            </span>
          )}
          {item.worker_ids.length > 0 && <WorkerAvatars ids={item.worker_ids} workersById={workersById} />}
        </div>
        <DelayLabel item={item} today={today} />
      </header>
      <div id={bodyId} hidden={!open}>
        {open && <TaskDetail item={item} hitDay={hitDay} />}
      </div>
    </article>
  );
}
