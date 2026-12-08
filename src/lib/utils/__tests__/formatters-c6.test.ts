import { describe, it, expect, afterEach } from "vitest";
import {
  GROUP_SEPARATOR as G,
  MINUS_SIGN,
  NO_VALUE,
  UNIT_SEPARATOR as U,
  formatCount,
  formatDate,
  formatDateInMonth,
  formatDateTime,
  formatDayMonth,
  formatMoney,
  formatMoneyCompact,
  formatMonthName,
  formatNearDay,
  formatNumber,
  formatPercent,
  formatQuantity,
  formatShare,
  formatUnitPrice,
  formatWeekdayName,
  splitMoney,
} from "../formatters";

/** Seeded generator (mulberry32), so a failing sample reproduces. */
function seeded(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const next = seeded(98);
const SAMPLES: number[] = [
  0, -0, 0.005, -0.005, 0.125, 0.285, 1.005, 1.015, 1.45, 2.5, 2.675, -2.675, 4.345, 8.345, 9.995,
  10.075, 99.995, 199.995, 999.995, 1234.565, 99999.995, 0.1 + 0.2, 123456789.125, 1e-7, -1e-7,
];
for (let i = 0; i < 3000; i++) SAMPLES.push(Math.round((next() - 0.5) * 2e9) / 100); // cents, up to ±10 M
for (let i = 0; i < 3000; i++) SAMPLES.push(Math.round((next() - 0.5) * 2e7) / 1000); // half cents
for (let i = 0; i < 2000; i++) SAMPLES.push((next() - 0.5) * 10 ** Math.floor(next() * 12)); // any double

/**
 * What Intl printed in fr-FR before C6, with the two changes C6 makes on
 * purpose: U+2212 instead of "-", and no sign on a value that rounds to zero.
 */
function intlFrToday(value: number, options: Intl.NumberFormatOptions): string {
  const text = new Intl.NumberFormat("fr-FR", options).format(value);
  const unsigned = text.replace(/^-/, "");
  return text.startsWith("-") && /[1-9]/.test(unsigned) ? `${MINUS_SIGN}${unsigned}` : unsigned;
}

describe("C6 numbers keep every digit Intl fr-FR printed", () => {
  it("formatMoney", () => {
    for (const x of SAMPLES) {
      expect(formatMoney(x), String(x)).toBe(intlFrToday(x, { style: "currency", currency: "EUR" }));
    }
  });

  it("formatUnitPrice (two to six decimals)", () => {
    for (const x of SAMPLES) {
      expect(formatUnitPrice(x), String(x)).toBe(
        intlFrToday(x, { style: "currency", currency: "EUR", minimumFractionDigits: 2, maximumFractionDigits: 6 })
      );
    }
  });

  it("formatCount and formatQuantity", () => {
    for (const x of SAMPLES) {
      expect(formatCount(x), String(x)).toBe(intlFrToday(x, { maximumFractionDigits: 2 }));
      expect(formatQuantity(x), String(x)).toBe(intlFrToday(x, { maximumFractionDigits: 3 }));
    }
  });

  it("formatPercent", () => {
    for (const x of SAMPLES) {
      expect(formatPercent(x, { maxDecimals: 1 }), String(x)).toBe(
        `${intlFrToday(x, { maximumFractionDigits: 1 })}${U}%`
      );
    }
  });

  it("splitMoney joins back to formatMoney", () => {
    for (const x of SAMPLES.slice(0, 500)) {
      const { main, rest } = splitMoney(x);
      expect(main + rest).toBe(formatMoney(x));
      expect(rest).toMatch(/^,\d\d\u00a0€$/);
    }
  });
});

describe("C6 numbers: inputs", () => {
  it("shows the dash, never NaN or 0, when there is no number", () => {
    for (const bad of [null, undefined, Number.NaN, Infinity, -Infinity, "", "  ", "abc", "0x10", "Infinity", "1,5"]) {
      expect(formatMoney(bad as never), JSON.stringify(bad)).toBe(NO_VALUE);
      expect(formatPercent(bad as never)).toBe(NO_VALUE);
      expect(formatCount(bad as never)).toBe(NO_VALUE);
      expect(formatMoneyCompact(bad as never)).toBe(NO_VALUE);
    }
  });

  it("reads the decimal strings the API sends, exactly as written", () => {
    expect(formatMoney("1234.50")).toBe(`1${G}234,50${U}€`);
    expect(formatMoney(" 12.5 ")).toBe(`12,50${U}€`);
    expect(formatMoney("1.005")).toBe(`1,01${U}€`);
    expect(formatMoney("+5")).toBe(`5,00${U}€`);
    expect(formatMoney(".5")).toBe(`0,50${U}€`);
    expect(formatMoney("1e3")).toBe(`1${G}000,00${U}€`);
    expect(formatMoney("-0.00")).toBe(`0,00${U}€`);
  });

  it("never prints an exponent", () => {
    expect(formatMoney(1e21)).toBe(`1${G}000${G}000${G}000${G}000${G}000${G}000${G}000,00${U}€`);
    expect(formatNumber(1.5e-7, { maxDecimals: 8 })).toBe("0,00000015");
    expect(formatMoney(-0)).toBe(`0,00${U}€`);
  });

  it("signs a change, never a zero, and clamps the decimals asked", () => {
    expect(formatNumber(3, { signed: true })).toBe("+3");
    expect(formatNumber(-3, { signed: true })).toBe(`${MINUS_SIGN}3`);
    expect(formatNumber(0, { signed: true })).toBe("0");
    expect(formatNumber(0.004, { signed: true, maxDecimals: 2 })).toBe("0");
    expect(formatNumber(1.5, { minDecimals: 3, maxDecimals: 1 })).toBe("1,5");
    expect(formatNumber(1.5, { minDecimals: 2, maxDecimals: 2 })).toBe("1,50");
    expect(formatPercent(-56, { signed: true })).toBe(`${MINUS_SIGN}56${U}%`);
  });

  it("formatShare keeps one decimal below 1 %", () => {
    expect(formatShare(0.04)).toBe(`0${U}%`);
    expect(formatShare(-0.37)).toBe(`${MINUS_SIGN}0,4${U}%`);
    expect(formatShare("0.37")).toBe(`0,4${U}%`);
    expect(formatShare(99.6)).toBe(`100${U}%`);
  });

  it("formatMoneyCompact is k€ from a thousand, whole euros below", () => {
    expect(formatMoneyCompact(999.4)).toBe(`999${U}€`);
    expect(formatMoneyCompact(-999.6)).toBe(`${MINUS_SIGN}1,0${U}k€`);
    expect(formatMoneyCompact(1000)).toBe(`1,0${U}k€`);
    expect(formatMoneyCompact(12345678)).toBe(`12${G}345,7${U}k€`);
    expect(formatMoneyCompact(-0.4)).toBe(`0${U}€`);
  });
});

describe("C6 dates", () => {
  const tz = process.env.TZ;
  afterEach(() => {
    process.env.TZ = tz;
  });

  it("shows the dash for a missing or unreadable date", () => {
    for (const bad of [null, undefined, "garbage", new Date(Number.NaN)]) {
      expect(formatDate(bad)).toBe(NO_VALUE);
      expect(formatDateTime(bad)).toBe(NO_VALUE);
      expect(formatDayMonth(bad)).toBe(NO_VALUE);
      expect(formatNearDay(bad, "vi")).toBe(NO_VALUE);
      expect(formatDateInMonth(bad, "2026-12")).toBe(NO_VALUE);
    }
  });

  it("reads a Date in local time and a YYYY-MM-DD string as that calendar day", () => {
    expect(formatDayMonth(new Date(2026, 11, 4, 23, 30))).toBe("04/12");
    expect(formatDateInMonth(new Date(2026, 10, 28), "2026-12")).toBe("28/11/2026");
    expect(formatDateInMonth("2026-12-04", "2026-12-01")).toBe("04/12");
    expect(formatNearDay(new Date(2026, 11, 8, 7), "vi")).toBe("Thứ Ba 8/12");
    process.env.TZ = "America/New_York";
    expect(formatNearDay("2026-12-08", "en")).toBe("Tuesday 8/12");
    expect(formatDayMonth("2026-12-01")).toBe("01/12");
  });

  it("keeps month and weekday names exactly as Intl wrote them before (names stay in the UI language)", () => {
    for (const locale of ["vi", "fr", "en"]) {
      for (let m = 1; m <= 12; m++) {
        const key = `2026-${String(m).padStart(2, "0")}`;
        const noon = new Date(Date.UTC(2026, m - 1, 1, 12));
        const intl = (o: Intl.DateTimeFormatOptions) =>
          new Intl.DateTimeFormat(locale, { ...o, timeZone: "UTC" }).format(noon);
        expect(formatMonthName(key, locale)).toBe(intl({ month: "long" }));
        expect(formatMonthName(key, locale, { style: "short" })).toBe(intl({ month: "short" }));
        expect(formatMonthName(key, locale, { year: true })).toBe(intl({ month: "long", year: "numeric" }));
        expect(formatMonthName(`${key}-15`, locale, { style: "short", year: true })).toBe(
          intl({ month: "short", year: "numeric" })
        );
      }
    }
    expect(formatMonthName(new Date(2026, 11, 31, 23, 30), "fr")).toBe("décembre");
    expect(formatMonthName("not-a-month", "en")).toBe("not-a-month");
    expect(formatWeekdayName("2026-12-08", "vi", "short")).toBe("Thứ 3");
    expect(formatWeekdayName("2026-12-08", "fr", "short")).toBe("mar.");
    expect(formatWeekdayName(new Date(2026, 11, 8), "en")).toBe("Tuesday");
  });
});
