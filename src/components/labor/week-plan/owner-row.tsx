"use client";

/**
 * "Việc của tôi": the owner's own logistics tasks (fetch stock, prepare
 * materials). A row apart from the crew's work: each task is only done or
 * not done, and never counts in the site's quantities.
 */

import { useId, useState } from "react";
import { useTranslations } from "next-intl";
import { Check, ChevronDown, Plus, Trash2 } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { formatDayMonth } from "@/lib/utils/formatters";
import type { CreateWeekPlanItemPayload, WeekPlanItem } from "@/types/labor-week-plan";
import { dowKey } from "./parts";
import { useWeekPlanContext } from "./week-plan-context";
import styles from "./week-plan.module.css";

interface OwnerRowProps {
  /** One line that opens on press (under the week's grid), instead of the whole box. */
  compact?: boolean;
  onAdd: (payload: CreateWeekPlanItemPayload) => Promise<WeekPlanItem | null>;
}

export function OwnerRow({ onAdd, compact = false }: OwnerRowProps) {
  const t = useTranslations("labor.weekPlan");
  const { today, canEdit, days, ownerTasks, editItem, deleteItem } = useWeekPlanContext();
  const [title, setTitle] = useState("");
  const [pickedDay, setPickedDay] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const bodyId = useId();
  const open = !compact || expanded;
  const day = pickedDay && days.includes(pickedDay) ? pickedDay : days.includes(today) ? today : days[0];
  const done = ownerTasks.filter((item) => item.status === "achieved").length;

  // A member with nothing to read here does not get an empty box.
  if (!canEdit && ownerTasks.length === 0) return null;

  async function add() {
    const text = title.trim();
    if (!text) return;
    setTitle("");
    const created = await onAdd({ title: text, start_date: day, kind: "owner" });
    if (!created) setTitle((current) => current || text);
  }

  return (
    <section className={cn("folio-card", styles.owner, compact && styles.ownerCompact)} data-open={open || undefined} aria-label={t("owner.title")} data-testid="wp-owner">
      {compact ? (
        <button
          type="button"
          className={styles.ownerToggle}
          aria-expanded={expanded}
          aria-controls={bodyId}
          onClick={() => setExpanded(!expanded)}
          data-testid="wp-owner-toggle"
        >
          <h2>{t("owner.title")}</h2>
          {ownerTasks.length > 0 && (
          <span className={cn("stamp", styles.stamp, done === ownerTasks.length ? "positive" : styles.stampMuted)}>
            {t("owner.count", { done, total: ownerTasks.length })}
          </span>
        )}
          {!expanded && (
            <span className={styles.ownerPeek}>
              {ownerTasks.length > 0
                ? ownerTasks
                    .filter((item) => item.status !== "achieved")
                    .map((item) => item.title)
                    .join(" · ")
                : t("owner.empty")}
            </span>
          )}
          <ChevronDown size={16} aria-hidden className={styles.chev} />
        </button>
      ) : (
        <div className={styles.ownerH}>
          <div>
            <h2>{t("owner.title")}</h2>
            <p className={styles.hint}>{t("owner.hint")}</p>
          </div>
          {ownerTasks.length > 0 && (
          <span className={cn("stamp", styles.stamp, done === ownerTasks.length ? "positive" : styles.stampMuted)}>
            {t("owner.count", { done, total: ownerTasks.length })}
          </span>
        )}
        </div>
      )}
      <div id={bodyId} className={styles.ownerBody} hidden={!open}>
      {compact && <p className={styles.hint}>{t("owner.hint")}</p>}
      {ownerTasks.length > 0 ? (
        <ul className={styles.ownerList}>
          {ownerTasks.map((item) => {
            const isDone = item.status === "achieved";
            const when = `${t(`dow.short.${dowKey(item.start_date)}`)} ${formatDayMonth(item.start_date)}`;
            const mark = (
              <>
                <span className={styles.box} aria-hidden>
                  <Check size={14} />
                </span>
                <span className={styles.ownerTitle}>{item.title}</span>
                <span className={cn(styles.cap, styles.n)}>{when}</span>
                <span className={cn("stamp", styles.stamp, isDone ? "positive" : styles.stampMuted)}>
                  {isDone ? t("owner.done") : t("owner.notDone")}
                </span>
              </>
            );
            return (
              <li key={item.id} className={cn(styles.ownerItem, isDone && styles.ownerDone)} data-owner-task={item.id}>
                {canEdit ? (
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={isDone}
                    className={styles.ownerCheck}
                    onClick={() => editItem(item.id, { status: isDone ? "unrated" : "achieved" })}
                  >
                    {mark}
                  </button>
                ) : (
                  <div className={styles.ownerCheck} role="img" aria-label={`${item.title}: ${isDone ? t("owner.done") : t("owner.notDone")}`}>
                    {mark}
                  </div>
                )}
                {canEdit && (
                  <button
                    type="button"
                    className={styles.iconbtn}
                    onClick={() => deleteItem(item)}
                    aria-label={t("owner.deleteAria", { task: item.title })}
                    title={t("form.delete")}
                  >
                    <Trash2 size={16} aria-hidden />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className={cn(styles.muted, styles.small)}>{t("owner.empty")}</p>
      )}
      {canEdit && (
        <form
          className={styles.ownerAdd}
          onSubmit={(event) => {
            event.preventDefault();
            void add();
          }}
        >
          <input
            type="text"
            className={styles.input}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder={t("owner.addPlaceholder")}
            aria-label={t("owner.addAria")}
            autoComplete="off"
            maxLength={500}
          />
          <select
            className={cn(styles.input, styles.ownerDay)}
            value={day}
            onChange={(event) => setPickedDay(event.target.value)}
            aria-label={t("owner.dayAria")}
          >
            {days.map((d) => (
              <option key={d} value={d}>
                {t(`dow.short.${dowKey(d)}`)} {formatDayMonth(d)}
              </option>
            ))}
          </select>
          <Button type="submit" variant="outline" disabled={!title.trim()}>
            <Plus aria-hidden />
            {t("owner.add")}
          </Button>
        </form>
      )}
      </div>
    </section>
  );
}
