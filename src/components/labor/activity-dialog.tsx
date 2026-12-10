"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Loader2 } from "lucide-react";

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { DateField } from "@/components/ui/date-field";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { toDateKey } from "@/lib/utils/calendar-month";
import type { LaborActivity } from "@/types/labor";

interface ActivityDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Pre-fill date for new activity (YYYY-MM-DD). Ignored when editing. */
  initialDate?: string;
  /** When set, dialog operates in edit mode. */
  editActivity?: LaborActivity | null;
  onSave: (data: { date: string; title: string }) => Promise<void>;
}

export function ActivityDialog({
  open,
  onOpenChange,
  initialDate,
  editActivity,
  onSave,
}: ActivityDialogProps) {
  const t = useTranslations("labor");
  const [date, setDate] = useState("");
  // The day this dialog opened on: "Hôm nay" and the grid's today agree with its first date (one today).
  const [openedOn, setOpenedOn] = useState(() => toDateKey(new Date()));
  const [title, setTitle] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The date box holds a text that is not a date: the form waits (S3-WEB-23).
  const [dateInvalid, setDateInvalid] = useState(false);

  const isEdit = !!editActivity;

  useEffect(() => {
    if (!open) return;
    const day = toDateKey(new Date());
    setOpenedOn(day);
    if (editActivity) {
      setDate(editActivity.date);
      setTitle(editActivity.title);
    } else {
      // Local-time key — toISOString() is UTC and defaults to yesterday
      // for TZs ahead of UTC in the early hours.
      setDate(initialDate ?? day);
      setTitle("");
    }
    setError(null);
  }, [open, editActivity, initialDate]);

  const canSubmit = title.trim().length > 0 && date.length > 0 && !dateInvalid;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    setError(null);
    setIsSaving(true);
    try {
      await onSave({
        date,
        title: title.trim(),
      });
      onOpenChange(false);
    } catch {
      // Translated, never ApiError's raw "HTTP 400: BAD REQUEST".
      setError(t("activity.saveFailed"));
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>
            {isEdit
              ? (t("activity.editTitle") || "Edit activity")
              : (t("activity.addTitle") || "Add activity")}
          </DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="activity-date">{t("date")}</Label>
            {/* Edited activity: the date reads as text, without a calendar. */}
            <DateField
              id="activity-date"
              value={date}
              onChange={setDate}
              today={openedOn}
              disabled={isEdit}
              helpLine
              onInvalidChange={setDateInvalid}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="activity-title">
              {t("activity.titleField") || "Title"}
            </Label>
            <Input
              id="activity-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t("activity.titlePlaceholder") || "What happened today?"}
              maxLength={2000}
              autoFocus
            />
          </div>

          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              {t("cancel")}
            </Button>
            <Button type="submit" disabled={isSaving || !canSubmit}>
              {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {t("save")}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
