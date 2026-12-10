/**
 * S3-WEB-23: what the typed date field understands (po.md §7.2, D3's
 * `design/date-field/date-field.md`).
 *
 * A value is a calendar day, "YYYY-MM-DD", the string every call site already
 * keeps in its state and sends to the server. Nothing here builds a `Date`
 * from the clock or reads a time zone, so a day never moves around midnight.
 * The text shown in the box is `formatDate()` of the formatter module (C6:
 * "07/12/2026" in every language); this file only reads what was typed.
 */

/** "YYYY-MM-DD". */
import { MAX_BUSINESS_DATE, MIN_BUSINESS_DATE } from "@/lib/date-bounds";

export type DayKey = string;

export type TypedDateProblem =
  /** A day that does not exist in that month: "31/11/2026", "29/02/2026". */
  | { code: "noSuchDay"; month: number; days: number }
  /** A month outside 1 to 12: "07/13/2026". */
  | { code: "badMonth" }
  /** Anything else that is not a date: letters, a missing part, day 0. */
  | { code: "notADate" };

export type TypedDate =
  | { kind: "empty" }
  | { kind: "date"; value: DayKey }
  | { kind: "invalid"; problem: TypedDateProblem };

/** Range problems, checked only on a date that exists. */
export type RangeProblem =
  /** The last allowed day is today and the date is after it. */
  | { code: "untilToday"; max: DayKey }
  /** Any other date outside [min, max]. */
  | { code: "between"; min: DayKey; max: DayKey };

const ISO = /^(\d{4})-(\d{1,2})-(\d{1,2})$/;
const DAY_MONTH_YEAR = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})$/;
const EIGHT_DIGITS = /^(\d{2})(\d{2})(\d{4})$/;

function pad(n: number, width: number): string {
  return String(n).padStart(width, "0");
}

export function toDayKey(year: number, month: number, day: number): DayKey {
  return `${pad(year, 4)}-${pad(month, 2)}-${pad(day, 2)}`;
}

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/** Days in a month (1 to 12) of a year, Gregorian. */
export function daysInMonth(year: number, month: number): number {
  if (month === 2) return isLeapYear(year) ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

/**
 * Read what was typed or pasted. Accepted (po.md §7.2): "07/12/2026",
 * "7/12/2026", "." or "-" between the parts, eight digits "07122026", a
 * two-digit year read as 20yy ("07/12/26" → 2026) and a pasted "2026-12-07".
 * Spaces are ignored. One problem at a time, in the PO's order.
 */
export function parseTypedDate(text: string): TypedDate {
  const compact = text.replace(/\s+/g, "");
  if (compact === "") return { kind: "empty" };

  let year: number;
  let month: number;
  let day: number;
  const iso = ISO.exec(compact);
  const dmy = iso ? null : DAY_MONTH_YEAR.exec(compact) ?? EIGHT_DIGITS.exec(compact);
  if (iso) {
    year = Number(iso[1]);
    month = Number(iso[2]);
    day = Number(iso[3]);
  } else if (dmy) {
    day = Number(dmy[1]);
    month = Number(dmy[2]);
    year = dmy[3].length === 2 ? 2000 + Number(dmy[3]) : Number(dmy[3]);
  } else {
    return { kind: "invalid", problem: { code: "notADate" } };
  }

  if (day === 0) return { kind: "invalid", problem: { code: "notADate" } };
  if (month < 1 || month > 12) return { kind: "invalid", problem: { code: "badMonth" } };
  const days = daysInMonth(year, month);
  if (day > days) return { kind: "invalid", problem: { code: "noSuchDay", month, days } };
  return { kind: "date", value: toDayKey(year, month, day) };
}

/**
 * A day outside the field's bounds (both "YYYY-MM-DD", inclusive). A bound
 * that is not given is the API's own year limit (src/lib/date-bounds.ts,
 * 2000 to 2100), so "07/12/0026" is refused here and never reaches the
 * server. `today` decides between D3's two texts.
 */
export function checkRange(
  value: DayKey,
  bounds: { min?: DayKey; max?: DayKey; today: DayKey }
): RangeProblem | null {
  const min = bounds.min || MIN_BUSINESS_DATE;
  const max = bounds.max || MAX_BUSINESS_DATE;
  if (value >= min && value <= max) return null;
  if (value > max && max === bounds.today) return { code: "untilToday", max };
  return { code: "between", min, max };
}

/**
 * Slashes added while typing digits (D3: the iPhone number pad has no "/"):
 * "07122026" → "07/12/2026", "07" → "07/", "071" → "07/1", "07/123" →
 * "07/12/3". D3's typing rules (`date-field-typing-1280`, J3 DF-3a/3b): the
 * "/" is put as soon as the day (and the month) is whole, a "/" typed right
 * after a "/" at the end is dropped (never "07//"; "." and "-" too), a first digit 4 to 9
 * is a whole day ("5" → "05/") and a month's first digit 2 to 9 is a whole month
 * ("07/5" → "07/05/"; D3 rule 1b, PO W5-5); "0" to "3" in the day and "0", "1"
 * in the month wait for the next key. Only while text is inserted (`inserted`, from
 * the input event; without it, a text that grows); a deletion, "7/12/2026",
 * "07.12.2026" or a pasted "2026-12-07" are left as typed, and extra digits
 * are kept for the parser to refuse.
 */
export function addSlashes(previous: string, next: string, inserted?: boolean): string {
  if (!(inserted ?? next.length > previous.length)) return next;
  // A separator typed right after a "/" at the end: the "/" is already there.
  if (previous.endsWith("/") && /^[/.-]$/.test(next.slice(previous.length)) && next.startsWith(previous)) {
    return previous;
  }
  if (/^\d+$/.test(next)) return slashDigits(next);
  const dayFirst = /^(\d{2})\/(\d{3,})$/.exec(next);
  if (dayFirst) return `${dayFirst[1]}/${dayFirst[2].slice(0, 2)}/${dayFirst[2].slice(2)}`;
  if (/^\d{2}\/\d{2}$/.test(next)) return `${next}/`;
  const wholeMonth = /^(\d{2})\/([2-9])$/.exec(next);
  if (wholeMonth) return `${wholeMonth[1]}/0${wholeMonth[2]}/`;
  return next;
}

/** "5" → "05/", "07" → "07/", "071" → "07/1", "075" → "07/05/", "0712" → "07/12/", "07122026" → "07/12/2026". */
function slashDigits(digits: string): string {
  if (digits.length === 1) return /[4-9]/.test(digits) ? `0${digits}/` : digits;
  if (digits.length === 2) return `${digits}/`;
  if (digits.length === 3) {
    return /[2-9]/.test(digits[2]) ? `${digits.slice(0, 2)}/0${digits[2]}/` : `${digits.slice(0, 2)}/${digits.slice(2)}`;
  }
  if (digits.length === 4) return `${digits.slice(0, 2)}/${digits.slice(2)}/`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}
