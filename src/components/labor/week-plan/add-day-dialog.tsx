"use client";

/**
 * "Thêm ngày" when the new day already holds another task: asked once, for
 * the whole day. Keeping both is the default (two tasks can share a day);
 * the other choice pushes the other tasks one working day on.
 */

import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatDayMonth } from "@/lib/utils/formatters";
import type { WeekPlanItem } from "@/types/labor-week-plan";
import { dowKey } from "./parts";

export interface AddDayQuestion {
  item: WeekPlanItem;
  day: string;
  /** The other site tasks already on that day. */
  others: WeekPlanItem[];
}

interface AddDayDialogProps {
  question: AddDayQuestion | null;
  onAnswer: (question: AddDayQuestion, choice: "keep" | "push") => void;
  onCancel: () => void;
}

export function AddDayDialog({ question, onAnswer, onCancel }: AddDayDialogProps) {
  const t = useTranslations("labor.weekPlan");
  if (!question) return null;
  const day = `${t(`dow.long.${dowKey(question.day)}`)} ${formatDayMonth(question.day)}`;
  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()}>
      <DialogContent data-testid="wp-add-day-dialog">
        <DialogHeader>
          <DialogTitle>{t("addDay.title", { day, task: question.item.title })}</DialogTitle>
          <DialogDescription>
            {t("addDay.conflict", {
              day,
              count: question.others.length,
              titles: question.others.map((other) => other.title).join(", "),
            })}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onCancel}>
            {t("form.cancel")}
          </Button>
          <Button type="button" variant="outline" onClick={() => onAnswer(question, "push")}>
            {t("addDay.push", { count: question.others.length })}
          </Button>
          <Button type="button" autoFocus onClick={() => onAnswer(question, "keep")}>
            {t("addDay.keep")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
