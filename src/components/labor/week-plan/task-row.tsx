"use client";

/**
 * One job of a day: planned → actual. Read mode shows the result and the
 * reason; edit mode ("Ghi thực tế") is a quick-entry line: what was done, the
 * result, and why when it was not done as planned.
 */

import { useTranslations } from "next-intl";
import { ArrowRight, CircleDashed, CornerUpRight, Ellipsis, Plus } from "lucide-react";

import { cn } from "@/lib/utils";
import { dayRel, isUnfinished } from "@/lib/labor/week-plan";
import type { WeekPlanItem } from "@/types/labor-week-plan";
import { DraftField, ReasonChips, ReasonStamp, STATUS_ICON, StatusSeg, StatusStamp, WorkerAvatars, statusKey } from "./parts";
import { useWeekPlanContext } from "./week-plan-context";
import styles from "./week-plan.module.css";

const ROW_STATUS = { done: styles.stDone, partial: styles.stPartial, skipped: styles.stSkipped, todo: "" } as const;
const GLYPH_STATUS = {
  done: styles.glyphDone,
  partial: styles.glyphPartial,
  skipped: styles.glyphSkipped,
  todo: "",
} as const;

/** The planned text of an item, or the stand-in for an unplanned job that has none. */
export function usePlannedLabel(): (item: WeekPlanItem) => string {
  const t = useTranslations("labor.weekPlan.row");
  return (item) => item.planned.trim() || t("untitled");
}

export function TaskRow({ item, editing }: { item: WeekPlanItem; editing: boolean }) {
  const t = useTranslations("labor.weekPlan");
  const { today, canEdit, workersById, carriedFromWeek, movedToWeek, editItem, commitItem, openSheet } =
    useWeekPlanContext();
  const plannedLabel = usePlannedLabel()(item);

  const rel = dayRel(item.date, today);
  const future = rel === "future";
  const key = statusKey(item.status);
  const needsReason = isUnfinished(item.status);
  const GlyphIcon = future ? CircleDashed : STATUS_ICON[key];
  const fromWeek = item.carried_from ? carriedFromWeek(item) : null;
  const toWeek = movedToWeek(item);

  const glyph = (
    <span
      className={cn(styles.glyph, !future && GLYPH_STATUS[key])}
      title={future ? t("row.notYet") : t(`status.${key}`)}
      aria-hidden
    >
      <GlyphIcon size={14} />
    </span>
  );

  const plan = (
    <div className={styles.cPlan}>
      <span className={cn(styles.cap, styles.mo)}>{t("cols.planned")}</span>
      <div className={styles.planTxt}>{plannedLabel}</div>
      {(item.unplanned || item.carried_from || toWeek !== null) && (
        <div className={styles.tags}>
          {item.unplanned && <span className={styles.tag}>{t("row.unplanned")}</span>}
          {item.carried_from && (
            <span className={styles.tag}>
              <CornerUpRight size={12} aria-hidden />
              {fromWeek !== null ? t("row.carriedFrom", { week: fromWeek }) : t("row.carriedFromEarlier")}
            </span>
          )}
          {toWeek !== null && (
            <span className={cn(styles.tag, styles.tagMoved)}>
              <CornerUpRight size={12} aria-hidden />
              {t("row.movedTo", { week: toWeek })}
            </span>
          )}
        </div>
      )}
    </div>
  );

  const crew = (
    <div className={styles.cCrew}>
      {item.worker_ids.length > 0 ? (
        <WorkerAvatars ids={item.worker_ids} workersById={workersById} />
      ) : canEdit ? (
        <button type="button" className={styles.avAdd} onClick={() => openSheet(item.id)} aria-label={t("row.assignAria")}>
          <Plus size={12} aria-hidden />
          {t("row.assign")}
        </button>
      ) : (
        <span className={styles.cap}>
          <span aria-hidden>—</span>
          <span className="sr-only">{t("row.unassigned")}</span>
        </span>
      )}
    </div>
  );

  const detailsLabel = canEdit ? t("row.detailsManage") : t("row.detailsView");
  const more = (
    <button
      type="button"
      className={cn(styles.iconbtn, styles.cMore)}
      data-row-more={item.id}
      onClick={() => openSheet(item.id)}
      aria-label={`${detailsLabel}: ${plannedLabel}`}
      title={detailsLabel}
    >
      <Ellipsis size={16} aria-hidden />
    </button>
  );

  if (editing) {
    return (
      <div className={cn(styles.trow, styles.trowEdit, ROW_STATUS[key])} data-row={item.id}>
        {glyph}
        {plan}
        <div className={styles.cActual}>
          <label className={cn(styles.cap, styles.mo)} htmlFor={`wp-actual-${item.id}`}>
            {t("cols.actual")}
          </label>
          <DraftField
            id={`wp-actual-${item.id}`}
            value={item.actual ?? ""}
            onEdit={(actual) => editItem(item.id, { actual }, "typing")}
            onCommit={() => commitItem(item.id)}
            placeholder={t("row.actualPlaceholder")}
            aria-label={t("row.actualAria", { task: plannedLabel })}
            maxLength={1000}
          />
        </div>
        {crew}
        {more}
        <div className={styles.cCtl}>
          <StatusSeg status={item.status} onChange={(status) => editItem(item.id, { status })} />
          {needsReason && (
            <div className={styles.reasons}>
              <span className={styles.cap}>{item.status === "partial" ? t("reason.whyPartial") : t("reason.whySkipped")}</span>
              <ReasonChips reason={item.reason_code} onChange={(reason_code) => editItem(item.id, { reason_code })} />
              <DraftField
                value={item.reason_note ?? ""}
                onEdit={(reason_note) => editItem(item.id, { reason_note }, "typing")}
                onCommit={() => commitItem(item.id)}
                placeholder={t("reason.notePlaceholder")}
                aria-label={t("reason.noteAria")}
                maxLength={1000}
              />
            </div>
          )}
        </div>
      </div>
    );
  }

  let actual: React.ReactNode;
  if (future) actual = <span className={styles.ph}>{t("row.notYet")}</span>;
  else if (item.actual) actual = <span>{item.actual}</span>;
  else if (item.status !== "planned") actual = <span className={styles.ph}>{t("row.noActualNote")}</span>;
  else actual = <span className={styles.ph}>{t("row.noActual")}</span>;

  return (
    <div className={cn(styles.trow, ROW_STATUS[key], future && styles.trowFuture)} data-row={item.id}>
      {glyph}
      {plan}
      <div className={styles.cActual}>
        <div className={styles.actLine}>
          <ArrowRight size={14} className={styles.arrow} aria-hidden />
          <span className="sr-only">{t("row.actualSr")} </span>
          {actual}
        </div>
        {needsReason && item.reason_code && (
          <div className={styles.why}>
            <ReasonStamp item={item} />
            {item.reason_note && <span>{item.reason_note}</span>}
          </div>
        )}
        {needsReason && !item.reason_code && canEdit && (
          <div className={styles.why}>
            <button type="button" className={styles.linkbtn} onClick={() => openSheet(item.id)}>
              {t("reason.add")}
            </button>
          </div>
        )}
      </div>
      <div className={styles.cStat}>{!future && <StatusStamp status={item.status} />}</div>
      {crew}
      {more}
    </div>
  );
}
