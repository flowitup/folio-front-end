"use client";

/**
 * The rating of a task: four buttons, pressed by hand, once for the whole
 * task. "Tạm được" and "Chưa đạt" are saved only with a reason; "Không làm"
 * may carry one. The app never proposes a rating from the quantities.
 */

import { useState } from "react";
import { useTranslations } from "next-intl";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { WEEK_PLAN_RATINGS } from "@/types/labor-week-plan";
import type { WeekPlanItem, WeekPlanRating, WeekPlanReason } from "@/types/labor-week-plan";
import { DraftField, ReasonChips, STATUS_ICON } from "./parts";
import { useWeekPlanContext } from "./week-plan-context";
import styles from "./week-plan.module.css";

const RATING_CLASS: Record<WeekPlanRating, string> = {
  achieved: styles.bAchieved,
  acceptable: styles.bAcceptable,
  not_achieved: styles.bNotAchieved,
  skipped: styles.bSkipped,
};

function needsReason(status: string | null): status is "acceptable" | "not_achieved" {
  return status === "acceptable" || status === "not_achieved";
}

export function RatingButtons({ item }: { item: WeekPlanItem }) {
  const t = useTranslations("labor.weekPlan");
  const { editItem, commit } = useWeekPlanContext();
  // A rating that needs a reason, pressed but not saved yet.
  const [pending, setPending] = useState<"acceptable" | "not_achieved" | null>(null);
  // "Khác" was chosen and waits for its note.
  const [otherDraft, setOtherDraft] = useState<string | null>(null);

  const shown = pending ?? item.status;
  const reset = () => {
    setPending(null);
    setOtherDraft(null);
  };

  const press = (rating: WeekPlanRating) => {
    if (pending === rating || (!pending && item.status === rating)) {
      // Pressing the chosen one again takes the rating away.
      const wasPending = pending !== null;
      reset();
      if (!wasPending) editItem(item.id, { status: "unrated", reason_code: null, reason_note: null });
      return;
    }
    reset();
    if (!needsReason(rating)) {
      editItem(item.id, rating === "achieved" ? { status: rating, reason_code: null, reason_note: null } : { status: rating });
      return;
    }
    // A reason already given (rated before, or "Không làm" with a reason) is kept.
    const complete = item.reason_code && (item.reason_code !== "other" || item.reason_note?.trim());
    if (complete) editItem(item.id, { status: rating });
    else setPending(rating);
  };

  const chooseReason = (code: WeekPlanReason | null) => {
    const required = needsReason(shown);
    if (code === null) {
      // The reason of "Không làm" is optional and can be cleared; a required one cannot.
      if (!required) editItem(item.id, { reason_code: null });
      return;
    }
    if (code === "other" && required && !item.reason_note?.trim()) {
      setOtherDraft("");
      return;
    }
    setOtherDraft(null);
    editItem(item.id, pending ? { status: pending, reason_code: code } : { reason_code: code });
    setPending(null);
  };

  const saveOther = () => {
    const note = otherDraft?.trim();
    if (!note) return;
    editItem(item.id, { ...(pending ? { status: pending } : {}), reason_code: "other", reason_note: note });
    reset();
  };

  const required = needsReason(shown);
  const showReason = required || shown === "skipped";
  const reasonCode = otherDraft !== null ? "other" : item.reason_code;

  return (
    <div className={styles.rate}>
      <div className={styles.rateBtns} role="group" aria-label={t("status.group")}>
        {WEEK_PLAN_RATINGS.map((rating) => {
          const Icon = STATUS_ICON[rating];
          return (
            <button
              key={rating}
              type="button"
              className={cn(styles.rateBtn, RATING_CLASS[rating])}
              aria-pressed={shown === rating}
              data-pending={pending === rating || undefined}
              onClick={() => press(rating)}
            >
              <Icon size={14} aria-hidden />
              {t(`status.${rating}`)}
            </button>
          );
        })}
      </div>
      {showReason && (
        <div className={styles.rateWhy} data-testid="wp-rate-reason">
          <span className={styles.cap}>
            {shown === "acceptable"
              ? t("rating.whyAcceptable")
              : shown === "not_achieved"
                ? t("rating.whyNotAchieved")
                : t("rating.whySkipped")}
          </span>
          <ReasonChips reason={reasonCode} onChange={chooseReason} />
          {pending && otherDraft === null && (
            <p className={styles.rateHint} role="status">
              {t("rating.reasonRequired", { rating: t(`status.${pending}`) })}
            </p>
          )}
          {otherDraft !== null ? (
            <div className={styles.rateOther}>
              <input
                type="text"
                className={styles.input}
                value={otherDraft}
                onChange={(event) => setOtherDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    saveOther();
                  }
                }}
                placeholder={t("rating.otherPlaceholder")}
                aria-label={t("reason.noteAria")}
                maxLength={1000}
                autoFocus
              />
              <Button type="button" size="sm" onClick={saveOther} disabled={!otherDraft.trim()}>
                {t("rating.save")}
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={reset}>
                {t("rating.cancel")}
              </Button>
            </div>
          ) : (
            !pending && (
              <DraftField
                value={item.reason_note ?? ""}
                // The note of "Khác" is the reason itself: it cannot be emptied.
                required={required && item.reason_code === "other"}
                onEdit={(reason_note) => editItem(item.id, { reason_note }, "typing")}
                onCommit={() => commit(item.id)}
                placeholder={t("reason.notePlaceholder")}
                aria-label={t("reason.noteAria")}
                maxLength={1000}
              />
            )
          )}
          {pending && otherDraft === null && (
            <Button type="button" size="sm" variant="ghost" className={styles.rateCancel} onClick={reset}>
              {t("rating.cancel")}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
