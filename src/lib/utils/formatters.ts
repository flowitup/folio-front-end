/**
 * The app's one formatter module (C6 = A, design-proposal-v2 §5, L1-3 case
 * table; po.md §5).
 *
 * Every amount, percent, count and date is written in one French form, in
 * every UI language: "90 775,70 €", "−3 684,60 €", "51 %", "1 039,5",
 * "07/12/2026". The separators are written by hand, not taken from Intl, so the
 * server render, every browser and the phone app give the same characters:
 *
 * - U+202F (narrow no-break space) between groups of three digits;
 * - "," before the decimals;
 * - U+00A0 (no-break space) before "€", "%" and "k€";
 * - U+2212 for minus; a value that rounds to zero has no sign;
 * - "—" (U+2014) when there is nothing to show (null, NaN).
 *
 * Rounding is half away from zero on the number as written ("1.005" → 1,01),
 * which is what Intl did, so no digit moves when a call site switches over.
 * `format-golden.json` beside this file holds the cases; the mobile app keeps a
 * copy with identical bytes.
 *
 * Words stay in the UI language: month and weekday names come from Intl, here
 * and nowhere else. The `no-restricted-syntax` rule in eslint.config.mjs keeps
 * Intl.NumberFormat, Intl.DateTimeFormat and toLocale*String out of every other
 * file.
 *
 * Exempt (unchanged precision, still this format): unit prices up to 6
 * decimals, quantities up to 3, rates as entered. Typing is exempt too: what a
 * field accepts and pre-fills stays in the UI language.
 */

// ---------------------------------------------------------------------------
// C6: characters
// ---------------------------------------------------------------------------

/** U+202F narrow no-break space, between groups of three digits. */
export const GROUP_SEPARATOR = '\u202f'
/** U+00A0 no-break space, between a number and its unit ("€", "%", "k€"). */
export const UNIT_SEPARATOR = '\u00a0'
/** U+2212 minus sign. */
export const MINUS_SIGN = '\u2212'
/** U+2014 em dash: there is no value to show (null, NaN, nothing to compare). */
export const NO_VALUE = '\u2014'

/** A number from the API: a JS number, or a decimal string such as "1234.50". */
export type NumberInput = number | string | null | undefined
/** A Date (read in local time), or an ISO string ("2026-12-07" is read as that calendar day). */
export type DateInput = Date | string | null | undefined

// ---------------------------------------------------------------------------
// C6: number core
// ---------------------------------------------------------------------------

interface DecimalDigits {
  negative: boolean
  /** Integer digits, no leading zeros ("0" for zero). */
  int: string
  /** Fraction digits, as written. */
  frac: string
}

const PLAIN_DECIMAL_RE = /^([+-]?)(\d+)(?:\.(\d+))?$/
/** Other decimal text Number() reads the same way (".5", "5.", "1e3"); not "0x10" or "Infinity". */
const OTHER_DECIMAL_RE = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i

/**
 * A number's digits without exponent notation. String(x) is the shortest text
 * that reads back as x ("1.005", not 1.00499999999999989…), the same decimal
 * Intl rounds from.
 */
function plainNumberText(x: number): string {
  const text = String(x)
  const m = /^(-?)(\d)(?:\.(\d+))?e([+-]\d+)$/.exec(text)
  if (!m) return text
  const [, sign, lead, rest = '', exponent] = m
  const digits = lead + rest
  const point = Number(exponent) + 1
  if (point <= 0) return `${sign}0.${'0'.repeat(-point)}${digits}`
  if (point >= digits.length) return `${sign}${digits}${'0'.repeat(point - digits.length)}`
  return `${sign}${digits.slice(0, point)}.${digits.slice(point)}`
}

function decimalDigits(value: NumberInput): DecimalDigits | null {
  if (value === null || value === undefined) return null
  let text: string
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return null
    text = plainNumberText(value)
  } else {
    text = value.trim()
    if (text === '') return null
    if (!PLAIN_DECIMAL_RE.test(text)) {
      if (!OTHER_DECIMAL_RE.test(text)) return null
      const n = Number(text)
      if (!Number.isFinite(n)) return null
      text = plainNumberText(n)
    }
  }
  const m = PLAIN_DECIMAL_RE.exec(text)
  if (!m) return null
  return { negative: m[1] === '-', int: m[2].replace(/^0+(?=\d)/, ''), frac: m[3] ?? '' }
}

/** Adds one to a string of decimal digits ("0999" → "1000"). */
function incrementDigits(digits: string): string {
  const out = digits.split('')
  for (let i = out.length - 1; i >= 0; i--) {
    if (out[i] !== '9') {
      out[i] = String(Number(out[i]) + 1)
      return out.join('')
    }
    out[i] = '0'
  }
  return `1${out.join('')}`
}

/** Rounds to `maxDecimals`, half away from zero, on the digits as written. */
function roundDigits(d: DecimalDigits, maxDecimals: number): DecimalDigits {
  if (d.frac.length <= maxDecimals) return d
  const kept = d.int + d.frac.slice(0, maxDecimals)
  const rounded = d.frac.charCodeAt(maxDecimals) >= 53 /* "5" */ ? incrementDigits(kept) : kept
  const intLength = rounded.length - maxDecimals
  return {
    negative: d.negative,
    int: rounded.slice(0, intLength).replace(/^0+(?=\d)/, '') || '0',
    frac: rounded.slice(intLength),
  }
}

function groupThousands(int: string): string {
  return int.replace(/\B(?=(\d{3})+(?!\d))/g, GROUP_SEPARATOR)
}

/** Sign, grouped integer and decimals; trailing zeros dropped down to `minDecimals`. */
function writeDigits(d: DecimalDigits, minDecimals: number, maxDecimals: number, signed: boolean): string {
  const max = Math.max(0, maxDecimals)
  const min = Math.min(Math.max(0, minDecimals), max)
  const r = roundDigits(d, max)
  let frac = r.frac
  while (frac.length > min && frac.endsWith('0')) frac = frac.slice(0, -1)
  frac = frac.padEnd(min, '0')
  const zero = /^0*$/.test(r.int) && /^0*$/.test(frac)
  const sign = zero ? '' : r.negative ? MINUS_SIGN : signed ? '+' : ''
  return `${sign}${groupThousands(r.int)}${frac ? `,${frac}` : ''}`
}

// ---------------------------------------------------------------------------
// C6: numbers
// ---------------------------------------------------------------------------

export interface NumberOptions {
  /** Decimals always shown (default 0). */
  minDecimals?: number
  /** Most decimals shown; the value is rounded there (default 0). */
  maxDecimals?: number
  /** "+" before a value above zero, for a change against a base. */
  signed?: boolean
}

/** A plain number: "1 234", "1 039,5", "−56". "—" for null or NaN. */
export function formatNumber(
  value: NumberInput,
  { minDecimals = 0, maxDecimals = 0, signed = false }: NumberOptions = {}
): string {
  const d = decimalDigits(value)
  return d ? writeDigits(d, minDecimals, maxDecimals, signed) : NO_VALUE
}

/** An amount: "90 775,70 €", "−3 684,60 €", always two decimals. "—" for null or NaN. */
export function formatMoney(amount: NumberInput): string {
  const d = decimalDigits(amount)
  return d ? `${writeDigits(d, 2, 2, false)}${UNIT_SEPARATOR}€` : NO_VALUE
}

/**
 * An amount in two parts, for a hero figure whose decimals are drawn smaller:
 * `main` "90 775" (with the sign), `rest` ",70 €". Joined, they equal
 * formatMoney. Null or NaN: `main` "—", `rest` "".
 */
export function splitMoney(amount: NumberInput): { main: string; rest: string } {
  const full = formatMoney(amount)
  const comma = full.lastIndexOf(',')
  return comma === -1 ? { main: full, rest: '' } : { main: full.slice(0, comma), rest: full.slice(comma) }
}

/**
 * An amount inside a chart only (L1-3 "Compact"): "35,0 k€", "1 250,0 k€",
 * "850 €" below a thousand. Never outside a chart, never "M€" or "N €".
 */
export function formatMoneyCompact(amount: NumberInput): string {
  const d = decimalDigits(amount)
  if (!d) return NO_VALUE
  if (roundDigits(d, 0).int.length < 4) return `${writeDigits(d, 0, 0, false)}${UNIT_SEPARATOR}€`
  const thousands: DecimalDigits = {
    negative: d.negative,
    int: d.int.length > 3 ? d.int.slice(0, -3) : '0',
    frac: d.int.padStart(3, '0').slice(-3) + d.frac,
  }
  return `${writeDigits(thousands, 1, 1, false)}${UNIT_SEPARATOR}k€`
}

/**
 * A unit price (exempt precision): the decimals it carries, two to six
 * ("12,3456 €", "200,00 €"), so quantity × price gives the line amount shown.
 */
export function formatUnitPrice(amount: NumberInput): string {
  const d = decimalDigits(amount)
  return d ? `${writeDigits(d, 2, 6, false)}${UNIT_SEPARATOR}€` : NO_VALUE
}

export interface PercentOptions {
  /** Most decimals shown (default 0: "51 %"). */
  maxDecimals?: number
  /** A change against a base: "+752 %" on a rise, "−56 %" on a fall, "0 %" for none. */
  signed?: boolean
}

/** A percent given in percent units (51 → "51 %"). "—" for null or NaN (nothing to compare). */
export function formatPercent(value: NumberInput, { maxDecimals = 0, signed = false }: PercentOptions = {}): string {
  const d = decimalDigits(value)
  return d ? `${writeDigits(d, 0, maxDecimals, signed)}${UNIT_SEPARATOR}%` : NO_VALUE
}

/** A share of a whole (0–100): whole percents, one decimal below 1 % so 0,37 % reads "0,4 %", never "0 %". */
export function formatShare(value: NumberInput): string {
  const d = decimalDigits(value)
  if (!d) return NO_VALUE
  const n = Math.abs(Number(value))
  return formatPercent(value, { maxDecimals: n !== 0 && n < 1 ? 1 : 0 })
}

/** A rate as entered (VAT, exempt precision): "5,5 %", "20 %", up to two decimals. */
export function formatRate(value: NumberInput): string {
  return formatPercent(value, { maxDecimals: 2 })
}

/** A count, grouped like amounts: "1 039,5" (day counts), "5"; up to `maxDecimals`, no trailing zeros. */
export function formatCount(value: NumberInput, maxDecimals = 2): string {
  return formatNumber(value, { maxDecimals })
}

/** A quantity (exempt precision): up to `maxDecimals` (default 3), no trailing zeros: "2,5", "2,375". */
export function formatQuantity(value: NumberInput, maxDecimals = 3): string {
  return formatNumber(value, { maxDecimals })
}

// ---------------------------------------------------------------------------
// C6: dates
// ---------------------------------------------------------------------------

const ISO_DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/

/** Year, month (1–12) and day of a date: a "YYYY-MM-DD" string as written, anything else in local time. */
function calendarDay(date: DateInput): { y: number; m: number; d: number } | null {
  if (date === null || date === undefined) return null
  if (typeof date === 'string') {
    const iso = ISO_DAY_RE.exec(date)
    if (iso) return { y: Number(iso[1]), m: Number(iso[2]), d: Number(iso[3]) }
  }
  const d = typeof date === 'string' ? new Date(date) : date
  if (Number.isNaN(d.getTime())) return null
  return { y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate() }
}

const pad2 = (n: number) => String(n).padStart(2, '0')

/** A date under its month's header (L1-3): "04/12". */
export function formatDayMonth(date: DateInput): string {
  const c = calendarDay(date)
  return c ? `${pad2(c.d)}/${pad2(c.m)}` : NO_VALUE
}

/**
 * A date under the header of `month` ("YYYY-MM"): "04/12" inside that month,
 * the full "28/11/2026" outside it (the row then carries its period tag).
 */
export function formatDateInMonth(date: DateInput, month: string): string {
  const c = calendarDay(date)
  if (!c) return NO_VALUE
  return `${c.y}-${pad2(c.m)}` === month.slice(0, 7) ? formatDayMonth(date) : formatDate(date)
}

/** Today and near days (L1-3): the weekday in the UI language, then day/month without zeros: "Thứ Ba 8/12". */
export function formatNearDay(date: DateInput, locale: string): string {
  const c = calendarDay(date)
  if (!c) return NO_VALUE
  const weekday = weekdayWord(c.y, c.m, c.d, locale, 'long')
  return `${weekday.charAt(0).toLocaleUpperCase(locale)}${weekday.slice(1)} ${c.d}/${c.m}`
}

// ---------------------------------------------------------------------------
// C6: names in the UI language (the only Intl.DateTimeFormat outside tests)
// ---------------------------------------------------------------------------

/** A calendar day at UTC noon, formatted in UTC: no time zone can move it to another day. */
function utcNoon(y: number, m: number, d: number): Date {
  return new Date(Date.UTC(y, m - 1, d, 12))
}

function weekdayWord(y: number, m: number, d: number, locale: string, style: 'long' | 'short'): string {
  return new Intl.DateTimeFormat(locale, { weekday: style, timeZone: 'UTC' }).format(utcNoon(y, m, d))
}

/** Year and month of a Date (local time), a "YYYY-MM" or a "YYYY-MM-DD" string. */
function calendarMonth(date: Date | string): { y: number; m: number } | null {
  if (typeof date === 'string') {
    const ym = /^(\d{4})-(\d{2})(?:-\d{2})?$/.exec(date)
    return ym ? { y: Number(ym[1]), m: Number(ym[2]) } : null
  }
  if (Number.isNaN(date.getTime())) return null
  return { y: date.getFullYear(), m: date.getMonth() + 1 }
}

export interface MonthNameOptions {
  /** "long": "Tháng 12", "décembre", "December"; "short": "Tháng 12", "déc.", "Dec". */
  style?: 'long' | 'short'
  /** Add the year: "tháng 12 năm 2026", "décembre 2026" (long); "thg 12 2026", "déc. 2026" (short). */
  year?: boolean
}

/**
 * A month in words, in the UI language (month names stay in the UI language,
 * po.md §5). Accepts a Date (local time), "YYYY-MM" or "YYYY-MM-DD"; any other
 * string is returned as it is.
 */
export function formatMonthName(
  date: Date | string,
  locale: string,
  { style = 'long', year = false }: MonthNameOptions = {}
): string {
  const c = calendarMonth(date)
  if (!c) return typeof date === 'string' ? date : NO_VALUE
  return new Intl.DateTimeFormat(locale, {
    month: style,
    ...(year ? { year: 'numeric' as const } : {}),
    timeZone: 'UTC',
  }).format(utcNoon(c.y, c.m, 1))
}

/** A weekday in words, in the UI language: "Thứ Ba", "mardi", "Tuesday" (long); "Thứ 3", "mar.", "Tue" (short). */
export function formatWeekdayName(date: Date | string, locale: string, style: 'long' | 'short' = 'long'): string {
  const c = calendarDay(date)
  return c ? weekdayWord(c.y, c.m, c.d, locale, style) : NO_VALUE
}

// ---------------------------------------------------------------------------
// Before C6. Unchanged in wave 0 (same output as before); wave 1 moves their
// callers onto the functions above (S3-WEB-1, call-site list in
// sprint-3/dev/web-b.md).
// ---------------------------------------------------------------------------

/**
 * Format a number as currency (USD)
 */
export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
  }).format(amount)
}

/**
 * Format a number as fr-FR EUR currency ("17 831,20 €").
 * Canonical money formatter for UI tables and totals — deterministic
 * across server and client (fixed locale, no browser dependence).
 */
export function formatEUR(amount: number): string {
  return new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency: 'EUR',
  }).format(amount)
}

/**
 * Format a unit price like formatEUR, but keep the decimals it carries
 * ("15,015 €", "200,00 €"): a line's amount is quantity × unit price, so a
 * price rounded to the cent would not multiply back to the amount shown.
 * Capped at 6 decimals, which also hides float noise (15.015 → 15.0149999…).
 */
export function formatUnitPriceEUR(amount: number): string {
  return new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 6,
  }).format(amount)
}

/**
 * Whole euros when the amount is whole ("150 000 €"), to the cent otherwise
 * ("150 000,50 €"): a headline credit or remaining figure must never be
 * rounded up to money that is not there.
 */
export function formatEURExact(amount: number): string {
  const whole = Math.round(amount * 100) % 100 === 0
  return new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: whole ? 0 : 2,
  }).format(amount)
}

/**
 * Format a number as whole-euro fr-FR EUR currency ("17 831 €").
 * Used by summary/KPI figures where cents are visual noise.
 */
export function formatEURWhole(amount: number): string {
  return new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: 0,
  }).format(amount)
}

/**
 * A short chart value label in the viewer's locale ("4,3 k €", "4.3K €",
 * "850 €"): small enough to sit above a bar.
 */
export function formatEURCompact(locale: string, amount: number): string {
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: 'EUR',
    notation: 'compact',
    maximumFractionDigits: Math.abs(amount) < 1000 ? 0 : 1,
  }).format(amount)
}

/**
 * Format a date as dd/mm/YYYY (locale-independent).
 * Uses local (browser-timezone) calendar fields, matching prior
 * toLocaleDateString behavior, with manual zero-padding to avoid
 * Intl locale-ordering ambiguity.
 *
 * Date-only ISO strings (YYYY-MM-DD, e.g. invoice issue_date) are formatted
 * directly from their literal parts: parsing them via `new Date()` yields
 * UTC midnight, which `getDate()` then reads in local time and can shift the
 * day backwards in negative-UTC timezones. The fast-path keeps the day stable
 * everywhere while producing identical slash-separated output.
 *
 * C6 "Date in a table" (07/12/2026). "—" for null, undefined or an
 * unreadable date.
 */
export function formatDate(date: DateInput): string {
  if (date === null || date === undefined) return NO_VALUE
  if (typeof date === 'string') {
    const isoDateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date)
    if (isoDateOnly) {
      const [, yyyy, mm, dd] = isoDateOnly
      return `${dd}/${mm}/${yyyy}`
    }
  }
  const d = typeof date === 'string' ? new Date(date) : date
  if (Number.isNaN(d.getTime())) return NO_VALUE
  const dd = String(d.getDate()).padStart(2, '0')
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const yyyy = d.getFullYear()
  return `${dd}/${mm}/${yyyy}`
}

/**
 * Format a "YYYY-MM" or "YYYY-MM-DD" date string as a localized "Month Year"
 * label (e.g. "June 2026", "juin 2026"). Used for the labor invoice
 * "payment for month" field, which is stored as "YYYY-MM-01".
 *
 * Parses the year/month directly from the string (rather than via `new
 * Date()`) to avoid UTC/local timezone day-shift issues — see formatDate.
 * Returns the raw input unchanged if it doesn't match the expected shape.
 */
export function formatMonthYear(dateStr: string, locale: string): string {
  const match = /^(\d{4})-(\d{2})(?:-\d{2})?$/.exec(dateStr)
  if (!match) return dateStr
  const [, yyyy, mm] = match
  // Construct as UTC noon to sidestep any residual timezone rollover.
  const d = new Date(Date.UTC(Number(yyyy), Number(mm) - 1, 1, 12))
  return new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(d)
}

/**
 * "Samedi 26/09/2026" / "Saturday 26/09/2026": weekday in the app locale,
 * then the canonical dd/mm/YYYY date. A "YYYY-MM-DD" string is read as that
 * calendar day in every timezone (never parsed as UTC midnight, which shows
 * the previous day west of UTC); a Date is read in local time.
 */
export function formatWeekdayDate(date: Date | string, locale: string): string {
  const iso = typeof date === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(date) : null
  if (typeof date === 'string' && !iso) return date
  const [y, m, d] = iso
    ? [Number(iso[1]), Number(iso[2]), Number(iso[3])]
    : [(date as Date).getFullYear(), (date as Date).getMonth() + 1, (date as Date).getDate()]
  const weekday = new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' }).format(
    new Date(Date.UTC(y, m - 1, d, 12))
  )
  const first = weekday.charAt(0).toLocaleUpperCase(locale)
  const dd = String(d).padStart(2, '0')
  const mm = String(m).padStart(2, '0')
  return `${first}${weekday.slice(1)} ${dd}/${mm}/${y}`
}

/**
 * Format a date and time as dd/mm/YYYY HH:MM (24h, locale-independent).
 * "—" for null, undefined or an unreadable date.
 */
export function formatDateTime(date: DateInput): string {
  if (date === null || date === undefined) return NO_VALUE
  const d = typeof date === 'string' ? new Date(date) : date
  if (Number.isNaN(d.getTime())) return NO_VALUE
  const hh = String(d.getHours()).padStart(2, '0')
  const min = String(d.getMinutes()).padStart(2, '0')
  return `${formatDate(d)} ${hh}:${min}`
}

/**
 * Truncate string with ellipsis
 */
export function truncate(str: string, maxLength: number): string {
  if (str.length <= maxLength) return str
  return str.slice(0, maxLength - 3) + '...'
}

/**
 * Slugify a string for URLs
 */
export function slugify(str: string): string {
  return str
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

/**
 * Check if string is valid email format
 */
export function isValidEmail(email: string): boolean {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
  return emailRegex.test(email)
}
