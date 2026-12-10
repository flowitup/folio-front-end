"use client";

/**
 * S3-WEB-23: the web date field (po.md §7.2, D3's
 * `sprint-4/design/date-field/date-field.md`). It replaces `<input
 * type="date">`: one text box that always reads "07/12/2026" (C6, through
 * `formatDate`), typed or picked in a month grid that opens from a calendar
 * button in the installed Radix popover, at every width (full width under
 * 640 px). Nothing in it changes what a form stores: the value in and out is
 * the "YYYY-MM-DD" string the call site already keeps ("" when empty).
 *
 * Typing: "07/12/2026", "7/12/2026", ".", "-", "07122026" (slashes added while
 * typing), "07/12/26" and a pasted "2026-12-07" are read on blur and on Enter
 * and written back in full. A complete four-digit-year date is passed up as
 * soon as it is typed, so a form never waits for a blur.
 *
 * Invalid text stays as typed (never cleared, never moved to another day),
 * gets `aria-invalid`, one message under the box (it replaces the help line),
 * a custom validity (so a native form submit is blocked), and
 * `onInvalidChange(true)` for a form that saves from a button: such a form
 * must not save while it is true. A year outside the API's (2000 to 2100) is
 * refused here, except where the form's own bound reaches those years. The
 * caller's min/max speak here only when `rangeMessage="field"` (the default);
 * with "form" the value is passed up and the form keeps its own message for
 * that bound (po.md §7.2: the invoice form's years, billing's "before the
 * issue date").
 */

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { useTranslations } from "next-intl";
import { AlertCircle, Calendar } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { MAX_BUSINESS_DATE, MIN_BUSINESS_DATE } from "@/lib/date-bounds";
import { formatDate } from "@/lib/utils/formatters";
import { parisDayKey } from "@/lib/utils/paris-day";
import {
  addSlashes,
  checkRange,
  parseTypedDate,
  type DayKey,
} from "@/lib/date-field/parse";
import {
  DateFieldGrid,
  dayKeyToLocalDate,
  useDateFieldWords,
} from "@/components/ui/date-field-grid";

export type DateFieldProps = {
  /** For the call site's `<label htmlFor>`. */
  id?: string;
  name?: string;
  /** "YYYY-MM-DD", or "" when empty. */
  value: string;
  /** Called with a valid "YYYY-MM-DD", or "" when the box is emptied. */
  onChange: (value: string) => void;
  /** Inclusive bounds, "YYYY-MM-DD"; days outside are struck in the grid. */
  min?: string;
  max?: string;
  /**
   * The day the field calls today ("Hôm nay", the grid's today, a max of today);
   * default the Paris day (the business day). A caller with its own notion of
   * today must pass it (a dialog that opens on the browser's day), so that its
   * first date, "Hôm nay" and its last allowed day are one day (TL, 23:25Z).
   */
  today?: string;
  disabled?: boolean;
  required?: boolean;
  /** Who words an out-of-range date: the field (D3's two texts) or the form. */
  rangeMessage?: "field" | "form";
  /** The help line under a field that is alone in its row and has no hint. */
  helpLine?: boolean;
  /**
   * The call site's own hint under the box (po.md §7.2: inputs 11 and 12 keep
   * theirs, no help line), with the id it had. It stands where the help line
   * would, so a message replaces it too: never two lines under one field.
   */
  hint?: { id: string; text: string };
  /** True while the box holds text that is not a date the field accepts. */
  onInvalidChange?: (invalid: boolean) => void;
  /** Classes of the text box (keeps the call site's height and look). */
  className?: string;
  "aria-invalid"?: boolean | "true" | "false";
  "aria-describedby"?: string;
  "aria-required"?: boolean | "true" | "false";
  "data-testid"?: string;
  /** The form's key for this field (a failed submit focuses the first field in error). */
  "data-field"?: string;
};

/** "dd/mm/yyyy" + four-digit year, ISO or eight digits: nothing left to type. */
const COMPLETE = /^(\d{1,2}[/.-]\d{1,2}[/.-]\d{4}|\d{4}-\d{1,2}-\d{1,2}|\d{8})$/;

export function DateField({
  id,
  name,
  value,
  onChange,
  min,
  max,
  today,
  disabled = false,
  required,
  rangeMessage = "field",
  helpLine = false,
  hint,
  onInvalidChange,
  className,
  "aria-invalid": callerInvalid,
  "aria-describedby": callerDescribedBy,
  "aria-required": ariaRequired,
  "data-testid": testId,
  "data-field": dataField,
}: DateFieldProps) {
  const t = useTranslations("dateField");
  const words = useDateFieldWords();
  const ownId = useId();
  const inputId = id ?? `${ownId}-input`;
  const errorId = `${ownId}-error`;
  const helpId = hint?.id ?? `${ownId}-help`;
  const helpText = hint?.text ?? (helpLine ? t("help") : null);
  const inputRef = useRef<HTMLInputElement>(null);
  const pickedRef = useRef(false);

  // While `editing`, the box shows what was typed; otherwise the value.
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [showError, setShowError] = useState(false);
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState<Date>(() => dayKeyToLocalDate(value || parisDayKey()));

  const todayKey: DayKey = today ?? parisDayKey();
  /**
   * What the field words itself. "field": the caller's bounds, else the API's
   * years (2000 to 2100). "form": a day inside those years goes up to the
   * form; outside them, it goes up only on a side where the form's own bound
   * reaches the API's years, so the form words them itself (the invoice
   * form's "từ năm 2000 đến năm 2100", po.md §7.2 input 6). Elsewhere the
   * field refuses it (0026 for 2026 in billing's due date: TL wave 2).
   */
  function rangeProblem(day: DayKey) {
    if (rangeMessage === "field") return checkRange(day, { min, max, today: todayKey });
    if (min && min <= MIN_BUSINESS_DATE && day < MIN_BUSINESS_DATE) return null;
    if (max && max >= MAX_BUSINESS_DATE && day > MAX_BUSINESS_DATE) return null;
    return checkRange(day, { today: todayKey });
  }
  const outcome = editing ? parseTypedDate(draft) : null;

  // A day set from outside while a text is typed (an arrow of the labour day
  // picker, a form reset after saving) replaces that text, unless the text
  // already reads as that day (the field passed it up itself).
  const [seenValue, setSeenValue] = useState(value);
  if (value !== seenValue) {
    setSeenValue(value);
    const typedDay = outcome?.kind === "date" ? outcome.value : outcome?.kind === "empty" ? "" : null;
    if (editing && typedDay !== value) {
      setEditing(false);
      setShowError(false);
    }
  }
  const shown = editing ? draft : value ? formatDate(value) : "";

  let message: string | null = null;
  if (outcome?.kind === "invalid") {
    const p = outcome.problem;
    message =
      p.code === "noSuchDay"
        ? t("errors.noSuchDay", { month: p.month, days: p.days })
        : p.code === "badMonth"
          ? t("errors.badMonth")
          : t("errors.notADate");
  } else if (outcome?.kind === "date") {
    const range = rangeProblem(outcome.value);
    if (range?.code === "untilToday") {
      message = t("errors.untilToday", { max: formatDate(range.max) });
    } else if (range?.code === "between") {
      message = t("errors.between", { min: formatDate(range.min), max: formatDate(range.max) });
    }
  }
  const invalid = message !== null;
  const errorShown = invalid && showError;

  const reportedInvalid = useRef(false);
  const onInvalidChangeRef = useRef(onInvalidChange);
  useEffect(() => {
    onInvalidChangeRef.current = onInvalidChange;
    if (reportedInvalid.current === invalid) return;
    reportedInvalid.current = invalid;
    onInvalidChange?.(invalid);
  }, [invalid, onInvalidChange]);
  // A dialog that closes while the box holds a wrong text unmounts the field:
  // its save button must not stay blocked at the next opening.
  useEffect(
    () => () => {
      if (reportedInvalid.current) {
        reportedInvalid.current = false;
        onInvalidChangeRef.current?.(false);
      }
    },
    []
  );

  useEffect(() => {
    inputRef.current?.setCustomValidity(message ?? "");
  }, [message]);

  function pass(next: string) {
    if (next !== value) onChange(next);
  }

  /** Blur and Enter: take what the box says, or keep it and say why. */
  function commit() {
    if (!editing) return;
    if (outcome?.kind === "empty") {
      pass("");
      setEditing(false);
      setShowError(false);
      return;
    }
    if (outcome?.kind === "date" && !invalid) {
      pass(outcome.value);
      setEditing(false);
      setShowError(false);
      return;
    }
    setShowError(true);
  }

  function handleType(raw: string, caret: number | null, inputType?: string) {
    // Slashes only while typing at the end (gate C15): a digit put in the
    // middle stays where it was typed, and so does the caret. A text typed
    // over the whole selected date (Tab in, D3 DF-3b) is an insertion too.
    // A composition is not: some Android keyboards send a backspace inside
    // one as "insertCompositionText" with a shorter text, so the growth rule
    // decides there (else "07/" → "07" would get its "/" back).
    const inserted =
      inputType && inputType !== "insertCompositionText" ? inputType.startsWith("insert") : undefined;
    const next = caret === null || caret === raw.length ? addSlashes(shown, raw, inserted) : raw;
    setDraft(next);
    setEditing(true);
    const read = parseTypedDate(next);
    if (read.kind === "empty") {
      // An emptied box is an empty value at once, as the browser's field was.
      pass("");
    } else if (read.kind === "date" && COMPLETE.test(next.replace(/\s+/g, ""))) {
      if (!rangeProblem(read.value)) pass(read.value);
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter") {
      // An invalid date never rides an implicit form submit.
      if (invalid) event.preventDefault();
      commit();
    } else if (event.key === "ArrowDown" && event.altKey) {
      event.preventDefault();
      openGrid();
    }
  }

  function openGrid() {
    const typed = outcome?.kind === "date" ? outcome.value : null;
    setMonth(dayKeyToLocalDate(typed ?? (value || todayKey)));
    setOpen(true);
  }

  function pick(day: DayKey) {
    pass(day);
    setEditing(false);
    setShowError(false);
    pickedRef.current = true;
    setOpen(false);
  }

  const describedBy =
    [errorShown ? errorId : helpText ? helpId : null, callerDescribedBy]
      .filter(Boolean)
      .join(" ") || undefined;

  const inputClass = cn(
    "placeholder:text-muted-foreground border-input h-9 w-full min-w-0 rounded-md border bg-transparent px-3 py-1 text-base shadow-xs outline-none md:text-sm",
    "focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]",
    "aria-invalid:border-destructive aria-invalid:ring-destructive/20",
    "disabled:cursor-not-allowed disabled:bg-[var(--paper-2)] disabled:text-[var(--muted)]",
    !disabled && "pr-10",
    className
  );

  if (disabled) {
    const readOnlyBox = (
      <input
        id={inputId}
        name={name}
        type="text"
        disabled
        value={value ? formatDate(value) : ""}
        readOnly
        className={inputClass}
        aria-describedby={
          [hint ? hint.id : null, callerDescribedBy].filter(Boolean).join(" ") || undefined
        }
        data-testid={testId}
        data-field={dataField}
      />
    );
    // A call site's hint stays while the field waits (an upload running), so
    // nothing under the box moves.
    if (!hint) return readOnlyBox;
    return (
      <div className="flex flex-col">
        {readOnlyBox}
        <p id={hint.id} className="mt-1 text-[12px] text-[var(--muted)]">
          {hint.text}
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col">
      <div className="relative">
        <input
          ref={inputRef}
          id={inputId}
          name={name}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          spellCheck={false}
          placeholder={t("placeholder")}
          value={shown}
          required={required}
          aria-required={ariaRequired}
          aria-invalid={callerInvalid === true || callerInvalid === "true" || errorShown || undefined}
          aria-describedby={describedBy}
          data-testid={testId}
          data-field={dataField}
          onChange={(event) =>
            handleType(
              event.target.value,
              event.target.selectionStart,
              (event.nativeEvent as InputEvent).inputType,
            )
          }
          onBlur={commit}
          onKeyDown={handleKeyDown}
          className={inputClass}
        />
        <Popover
          open={open}
          onOpenChange={(next) => (next ? openGrid() : setOpen(false))}
          modal
        >
          <PopoverTrigger asChild>
            <button
              type="button"
              aria-label={t("openCalendar")}
              onKeyDown={(event) => {
                if (event.key === "ArrowDown" && event.altKey) {
                  event.preventDefault();
                  openGrid();
                }
              }}
              className="absolute inset-y-0 right-0 inline-flex w-9 items-center justify-center rounded-r-md text-[var(--muted)] hover:text-[var(--ink)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--ink)] after:absolute after:inset-[-4px] after:content-['']"
            >
              <Calendar size={16} aria-hidden="true" />
            </button>
          </PopoverTrigger>
          <PopoverContent
            align="end"
            collisionPadding={16}
            aria-label={words.caption(month)}
            onOpenAutoFocus={(event) => event.preventDefault()}
            onCloseAutoFocus={(event) => {
              if (pickedRef.current) {
                event.preventDefault();
                pickedRef.current = false;
                inputRef.current?.focus();
              }
            }}
            className="w-auto p-3 max-sm:w-[calc(100vw-32px)]"
          >
            <DateFieldGrid
              value={value}
              month={month}
              onMonthChange={setMonth}
              onPick={pick}
              min={min || MIN_BUSINESS_DATE}
              max={max || MAX_BUSINESS_DATE}
              today={todayKey}
            />
          </PopoverContent>
        </Popover>
      </div>
      {/* Stays mounted so the message is read when it appears; the focus
          does not move after Enter (WCAG 4.1.3). */}
      <div aria-live="polite" data-slot="date-field-live">
        {errorShown ? (
          <p
            id={errorId}
            className="mt-1 flex items-start gap-1 text-[12px] text-destructive"
            data-slot="date-field-error"
          >
            <AlertCircle size={14} aria-hidden="true" className="mt-px shrink-0" />
            <span>{message}</span>
          </p>
        ) : null}
      </div>
      {!errorShown && helpText ? (
        <p id={helpId} className="mt-1 text-[12px] text-[var(--muted)]">
          {helpText}
        </p>
      ) : null}
    </div>
  );
}
