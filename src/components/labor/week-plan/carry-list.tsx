"use client";

/**
 * Unfinished jobs that can be carried to another week. Nothing moves by
 * itself: the manager ticks the ones to continue (all ticked to start with)
 * and presses the button. A member sees the list without boxes.
 */

import { useTranslations } from "next-intl";

import { formatDayMonth } from "@/lib/utils/formatters";
import type { WeekPlanItem } from "@/types/labor-week-plan";
import { StatusStamp, dowKey } from "./parts";
import { usePlannedLabel } from "./task-row";
import { useWeekPlanContext } from "./week-plan-context";
import styles from "./week-plan.module.css";

interface CarryListProps {
  items: WeekPlanItem[];
  /** Ids the manager unticked. */
  excluded: Set<string>;
  onToggle: (id: string, selected: boolean) => void;
}

export function CarryList({ items, excluded, onToggle }: CarryListProps) {
  const t = useTranslations("labor.weekPlan");
  const { canEdit } = useWeekPlanContext();
  const plannedLabel = usePlannedLabel();
  return (
    <ul className={styles.carryList}>
      {items.map((item) => {
        const body = (
          <span>
            <span className={styles.ciT}>{plannedLabel(item)}</span>
            <span className={styles.ciM}>
              <StatusStamp status={item.status} />
              <span className={styles.n}>
                {t(`dow.short.${dowKey(item.date)}`)} {formatDayMonth(item.date)}
              </span>
              {item.reason_code && <span>· {t(`reason.${item.reason_code}`)}</span>}
            </span>
          </span>
        );
        return (
          <li key={item.id}>
            {canEdit ? (
              <label className={styles.carryItem}>
                <input
                  type="checkbox"
                  checked={!excluded.has(item.id)}
                  onChange={(event) => onToggle(item.id, event.target.checked)}
                />
                {body}
              </label>
            ) : (
              <div className={styles.carryItem}>{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
