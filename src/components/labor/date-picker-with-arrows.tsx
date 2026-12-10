"use client";

/**
 * DatePickerWithArrows — date field flanked by prev/next-day arrows
 * (Phase 3c). Used in the LogDayDialog header so users can sweep
 * through consecutive days without re-opening the calendar.
 *
 * Pure controlled component; `value` is YYYY-MM-DD, parent owns state.
 * The middle is Folio's typed date field (S3-WEB-23, po.md §7.2): it reads
 * "07/12/2026" in every language; the arrows are unchanged. No help line
 * here (the row cannot take one). A text that is not a day in min..max
 * keeps the parent's last day and says so through `onInvalidChange`.
 *
 * Plan: 260512-2341-labor-calendar-and-bulk-log → phase-03 (3c).
 */

import { useId } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { DateField } from "@/components/ui/date-field";
import { Label } from "@/components/ui/label";

interface DatePickerWithArrowsProps {
  value: string; // YYYY-MM-DD
  onChange: (next: string) => void;
  label?: string;
  /** Disable both arrows + input. */
  disabled?: boolean;
  /** Earliest / latest selectable day (YYYY-MM-DD): the arrow pointing past
   *  it is disabled and the calendar strikes out the days beyond. */
  min?: string;
  max?: string;
  /** The day the field calls today ("Hôm nay"); default the Paris day. */
  today?: string;
  /** True while the box holds a text that is not a day the field accepts. */
  onInvalidChange?: (invalid: boolean) => void;
}

/**
 * Shift a YYYY-MM-DD string by ±N days without timezone drift.
 * Builds a UTC date so noon-local DST edges don't bump the day.
 */
export function shiftDate(date: string, deltaDays: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) return date;
  const [, y, mo, d] = m.map(Number);
  const base = new Date(Date.UTC(y, mo - 1, d));
  base.setUTCDate(base.getUTCDate() + deltaDays);
  const yy = base.getUTCFullYear();
  const mm = String(base.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(base.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

export function DatePickerWithArrows({
  value,
  onChange,
  label,
  disabled = false,
  min,
  max,
  today,
  onInvalidChange,
}: DatePickerWithArrowsProps) {
  const t = useTranslations("labor");
  const inputId = useId();
  return (
    <div className="space-y-1">
      {label && (
        <Label htmlFor={inputId} className="text-xs">
          {label}
        </Label>
      )}
      {/* Top-aligned: a message under the box leaves the arrows beside it. */}
      <div className="flex items-start gap-1">
        <Button
          type="button"
          variant="outline"
          size="icon"
          onClick={() => onChange(shiftDate(value, -1))}
          disabled={disabled || (!!min && value <= min)}
          aria-label={t("prevDay")}
        >
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <div className="min-w-0 flex-1">
          <DateField
            id={inputId}
            value={value}
            onChange={onChange}
            disabled={disabled}
            min={min}
            max={max}
            today={today}
            onInvalidChange={onInvalidChange}
          />
        </div>
        <Button
          type="button"
          variant="outline"
          size="icon"
          onClick={() => onChange(shiftDate(value, 1))}
          disabled={disabled || (!!max && value >= max)}
          aria-label={t("nextDay")}
        >
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}
