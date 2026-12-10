"use client";

/**
 * S3-WEB-23: the month grid of the date field (react-day-picker 10, D3's
 * `design/date-field/date-field.md`). It draws the grid only: the typed text
 * and its parser live in `date-field.tsx` and `lib/date-field/parse.ts`.
 *
 * - Month and weekday names come from the date-fns locales that
 *   react-day-picker re-exports (vi, fr, en-GB); every other word is ours
 *   (`dateField.*`), the library's own labels are all replaced (po.md §2
 *   rule 4). Its stylesheet is not imported: token classes only.
 * - Values are calendar days ("YYYY-MM-DD"), turned into local-noon dates for
 *   the grid and read back from their local year, month and day, so a day
 *   never moves around midnight in any time zone.
 */

import { DateLib, DayPicker, type DayPickerLocale } from "react-day-picker";
import { enGB } from "react-day-picker/locale/en-GB";
import { fr } from "react-day-picker/locale/fr";
import { vi } from "react-day-picker/locale/vi";
import { useLocale, useTranslations } from "next-intl";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { toDayKey, type DayKey } from "@/lib/date-field/parse";

const LOCALES: Record<string, DayPickerLocale> = { vi, fr, en: enGB };

/** Per language: caption, weekday heads, a day's full name, the near-day form. */
const PATTERNS: Record<string, { caption: string; weekday: string; day: string; near: string }> = {
  // "Tháng 12 năm 2026"; "T2 … CN"; "Thứ Ba 8 tháng 12 năm 2026"; "Thứ Ba 8/12".
  vi: { caption: "'Tháng' M 'năm' yyyy", weekday: "EEEEE", day: "EEEE d 'tháng' M 'năm' yyyy", near: "EEEE d/M" },
  // "décembre 2026"; "lu … di"; "mardi 8 décembre 2026"; "mar. 8/12".
  fr: { caption: "LLLL yyyy", weekday: "EEEEEE", day: "EEEE d MMMM yyyy", near: "EEE d/M" },
  // "December 2026"; "Mo … Su"; "Tuesday 8 December 2026"; "Tue 8/12".
  en: { caption: "LLLL yyyy", weekday: "EEEEEE", day: "EEEE d MMMM yyyy", near: "EEE d/M" },
};

/** Local noon of a calendar day: never shifted by a time zone or a DST change. */
export function dayKeyToLocalDate(day: DayKey): Date {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d, 12);
}

/** The calendar day of a grid date, read in local time like it was built. */
export function localDateToDayKey(date: Date): DayKey {
  return toDayKey(date.getFullYear(), date.getMonth() + 1, date.getDate());
}

export function useDateFieldWords() {
  const localeCode = useLocale();
  const code = localeCode in PATTERNS ? localeCode : "vi";
  const locale = LOCALES[code];
  const patterns = PATTERNS[code];
  const lib = new DateLib({ locale, weekStartsOn: 1 });
  return {
    locale,
    caption: (month: Date) => lib.format(month, patterns.caption),
    weekday: (date: Date) => lib.format(date, patterns.weekday),
    dayName: (date: Date) => lib.format(date, patterns.day),
    nearDay: (date: Date) => lib.format(date, patterns.near),
  };
}

type DateFieldGridProps = {
  /** The chosen day, or "" when none. */
  value: DayKey | "";
  /** The month on screen (any day in it) and its setter. */
  month: Date;
  onMonthChange: (month: Date) => void;
  onPick: (day: DayKey) => void;
  min?: DayKey;
  max?: DayKey;
  today: DayKey;
};

export function DateFieldGrid({
  value,
  month,
  onMonthChange,
  onPick,
  min,
  max,
  today,
}: DateFieldGridProps) {
  const t = useTranslations("dateField");
  const words = useDateFieldWords();
  const minDate = min ? dayKeyToLocalDate(min) : undefined;
  const maxDate = max ? dayKeyToLocalDate(max) : undefined;
  const todayDate = dayKeyToLocalDate(today);
  const todayAllowed = (!min || today >= min) && (!max || today <= max);
  const disabled = [
    ...(minDate ? [{ before: minDate }] : []),
    ...(maxDate ? [{ after: maxDate }] : []),
  ];

  // A set width on desktop (7 cells of 40 px): the popover is "w-auto" and a
  // "w-full" table inside it measured 1 000 000 px wide in Chrome. Under
  // 640 px the popover has its own width and the grid fills it.
  return (
    <div className="flex w-[280px] flex-col gap-2 max-sm:w-full">
      <DayPicker
        mode="single"
        selected={value ? dayKeyToLocalDate(value) : undefined}
        onSelect={(date) => {
          if (date) onPick(localDateToDayKey(date));
        }}
        month={month}
        onMonthChange={onMonthChange}
        startMonth={minDate}
        endMonth={maxDate}
        disabled={disabled}
        today={todayDate}
        locale={words.locale}
        weekStartsOn={1}
        autoFocus
        formatters={{
          formatCaption: (date) => words.caption(date),
          formatWeekdayName: (date) => words.weekday(date),
        }}
        labels={{
          labelNav: () => words.caption(month),
          labelGrid: (date) => words.caption(date),
          labelGridcell: (date) => words.dayName(date),
          labelDayButton: (date, modifiers) =>
            modifiers.today
              ? t("todayDay", { date: words.dayName(date) })
              : words.dayName(date),
          labelPrevious: () => t("previousMonth"),
          labelNext: () => t("nextMonth"),
          labelWeekday: (date) => words.dayName(date).split(" ")[0] ?? "",
        }}
        components={{
          Chevron: ({ orientation }) =>
            orientation === "left" ? (
              <ChevronLeft size={16} aria-hidden="true" />
            ) : (
              <ChevronRight size={16} aria-hidden="true" />
            ),
        }}
        classNames={{
          root: "relative w-full",
          months: "relative w-full",
          month: "flex w-full flex-col gap-2",
          month_caption: "flex h-11 items-center justify-center sm:h-9",
          caption_label: "text-[14px] font-medium text-[var(--ink)]",
          nav: "absolute inset-x-0 top-0 flex items-center justify-between",
          button_previous:
            "inline-flex h-11 w-11 items-center justify-center rounded-md text-[var(--ink)] hover:bg-[var(--paper-2)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)] aria-disabled:pointer-events-none aria-disabled:opacity-40 sm:h-9 sm:w-9",
          button_next:
            "inline-flex h-11 w-11 items-center justify-center rounded-md text-[var(--ink)] hover:bg-[var(--paper-2)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)] aria-disabled:pointer-events-none aria-disabled:opacity-40 sm:h-9 sm:w-9",
          month_grid: "w-full table-fixed border-collapse",
          weekdays: "",
          weekday: "h-8 text-center text-[12px] font-medium text-[var(--muted)]",
          week: "",
          day: "p-0 text-center",
          day_button:
            "relative mx-auto inline-flex h-11 w-full items-center justify-center rounded-md text-[14px] text-[var(--ink)] hover:bg-[var(--paper-2)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)] disabled:pointer-events-none sm:h-10 sm:w-10",
          selected:
            "[&>button]:bg-[var(--ink)] [&>button]:font-semibold [&>button]:text-[var(--paper)] [&>button]:hover:bg-[var(--ink)]",
          today:
            "[&>button]:shadow-[inset_0_0_0_1px_var(--ink)] [&>button]:after:absolute [&>button]:after:bottom-1 [&>button]:after:left-1/2 [&>button]:after:h-1 [&>button]:after:w-1 [&>button]:after:-translate-x-1/2 [&>button]:after:rounded-full [&>button]:after:bg-[var(--accent)] [&>button]:after:content-['']",
          disabled: "[&>button]:line-through [&>button]:opacity-45",
          outside: "",
          hidden: "invisible",
          focused: "",
        }}
      />
      {todayAllowed ? (
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onPick(today)}
            className="inline-flex h-11 items-center rounded-md border border-[var(--line-2)] px-3 text-[13px] font-medium text-[var(--ink)] hover:bg-[var(--paper-2)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)] sm:h-9"
          >
            {t("today")}
          </button>
          <span className="text-[13px] text-[var(--muted)]">{words.nearDay(todayDate)}</span>
        </div>
      ) : null}
    </div>
  );
}
