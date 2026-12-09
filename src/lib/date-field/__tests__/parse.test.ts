/**
 * S3-WEB-23 (po.md §7.2): what the typed date field accepts, refuses, and in
 * which order it says why. Pure functions: no clock, no time zone.
 */
import { describe, it, expect } from "vitest";
import { addSlashes, checkRange, daysInMonth, parseTypedDate } from "../parse";

describe("parseTypedDate: accepted forms", () => {
  it.each([
    ["07/12/2026", "2026-12-07"],
    ["7/12/2026", "2026-12-07"],
    ["07.12.2026", "2026-12-07"],
    ["07-12-2026", "2026-12-07"],
    ["07122026", "2026-12-07"],
    ["07/12/26", "2026-12-07"],
    ["2026-12-07", "2026-12-07"],
    [" 07/12/2026 ", "2026-12-07"],
    ["1/1/2000", "2000-01-01"],
    ["31/12/2100", "2100-12-31"],
  ])("%s → %s", (typed, value) => {
    expect(parseTypedDate(typed)).toEqual({ kind: "date", value });
  });

  it("reads an empty box as empty, not as an error", () => {
    expect(parseTypedDate("")).toEqual({ kind: "empty" });
    expect(parseTypedDate("   ")).toEqual({ kind: "empty" });
  });

  it("29/02 exists in a leap year only", () => {
    expect(parseTypedDate("29/02/2028")).toEqual({ kind: "date", value: "2028-02-29" });
    expect(parseTypedDate("29/02/2000")).toEqual({ kind: "date", value: "2000-02-29" });
    expect(parseTypedDate("29/02/2100")).toEqual({
      kind: "invalid",
      problem: { code: "noSuchDay", month: 2, days: 28 },
    });
  });
});

describe("parseTypedDate: refused, one problem at a time", () => {
  it("a day the month does not have: noSuchDay with the month and its length", () => {
    expect(parseTypedDate("31/11/2026")).toEqual({
      kind: "invalid",
      problem: { code: "noSuchDay", month: 11, days: 30 },
    });
    expect(parseTypedDate("29/02/2026")).toEqual({
      kind: "invalid",
      problem: { code: "noSuchDay", month: 2, days: 28 },
    });
    expect(parseTypedDate("32/01/2026")).toEqual({
      kind: "invalid",
      problem: { code: "noSuchDay", month: 1, days: 31 },
    });
  });

  it("a month outside 1 to 12, and only that case: badMonth", () => {
    expect(parseTypedDate("07/13/2026")).toEqual({ kind: "invalid", problem: { code: "badMonth" } });
    expect(parseTypedDate("07/00/2026")).toEqual({ kind: "invalid", problem: { code: "badMonth" } });
    // The month is read before the day: a day cannot be checked without it.
    expect(parseTypedDate("32/13/2026")).toEqual({ kind: "invalid", problem: { code: "badMonth" } });
  });

  it.each([
    ["abc"],
    ["07/12"],
    ["07/12/"],
    ["07/12/202"],
    ["00/12/2026"],
    ["7 décembre 2026"],
    ["07/12/20261"],
    ["0712202"],
    ["2026/12/07"],
    ["07//2026"],
  ])("anything else that is not a date: %s → notADate", (typed) => {
    expect(parseTypedDate(typed)).toEqual({ kind: "invalid", problem: { code: "notADate" } });
  });
});

describe("daysInMonth", () => {
  it("knows the short months and the leap rule", () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((m) => daysInMonth(2026, m))).toEqual([
      31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31,
    ]);
    expect(daysInMonth(2024, 2)).toBe(29);
    expect(daysInMonth(1900, 2)).toBe(28);
  });
});

describe("checkRange: D3's two texts", () => {
  const today = "2026-12-08";

  it("inside the bounds: no problem", () => {
    expect(checkRange("2026-12-08", { min: "2000-01-01", max: today, today })).toBeNull();
    expect(checkRange("2000-01-01", { min: "2000-01-01", max: today, today })).toBeNull();
    expect(checkRange("2100-12-31", { today })).toBeNull();
  });

  it("no bound given: the API's years, so \"07/12/0026\" is refused here (TL should-fix 2)", () => {
    const years = { code: "between", min: "2000-01-01", max: "2100-12-31" };
    expect(checkRange("0026-12-07", { today })).toEqual(years);
    expect(checkRange("1950-06-01", { today })).toEqual(years);
    expect(checkRange("2101-01-01", { today })).toEqual(years);
    expect(checkRange("1999-12-31", { max: today, today })).toEqual({ ...years, max: today });
  });

  it("after the last allowed day when that day is today: untilToday", () => {
    expect(checkRange("2026-12-09", { min: "2000-01-01", max: today, today })).toEqual({
      code: "untilToday",
      max: today,
    });
  });

  it("before the first day, or after a last day that is not today: between", () => {
    expect(checkRange("1999-12-31", { min: "2000-01-01", max: today, today })).toEqual({
      code: "between",
      min: "2000-01-01",
      max: today,
    });
    expect(checkRange("2101-01-01", { min: "2000-01-01", max: "2100-12-31", today })).toEqual({
      code: "between",
      min: "2000-01-01",
      max: "2100-12-31",
    });
  });
});

describe("addSlashes: slashes added while typing digits", () => {
  function typeKeys(keys: string): string {
    let text = "";
    for (const key of keys) text = addSlashes(text, text + key);
    return text;
  }

  it("07122026 typed key by key reads 07/12/2026", () => {
    expect(typeKeys("07122026")).toBe("07/12/2026");
    expect(typeKeys("071226")).toBe("07/12/26");
    expect(typeKeys("071")).toBe("07/1");
  });

  it("a pasted run of digits gets its slashes too", () => {
    expect(addSlashes("", "07122026")).toBe("07/12/2026");
  });

  it("D3 typing (a): a slash typed right after the added slash is dropped, never 07//", () => {
    expect(typeKeys("07")).toBe("07/");
    expect(typeKeys("07/")).toBe("07/");
    expect(typeKeys("07/12/2026")).toBe("07/12/2026");
    expect(typeKeys("0712")).toBe("07/12/");
    expect(typeKeys("07.12.2026")).toBe("07/12/2026");
    expect(typeKeys("07-12-2026")).toBe("07/12/2026");
  });

  it("D3 typing (b): a first digit 4 to 9 is a whole day, and typing over a selected date starts again", () => {
    expect(typeKeys("5")).toBe("05/");
    expect(typeKeys("7/12/2026")).toBe("07/12/2026");
    expect(typeKeys("3")).toBe("3");
    // "02/12/2026" selected whole and "5" typed over it: an insertion, not a deletion.
    expect(addSlashes("02/12/2026", "5", true)).toBe("05/");
    expect(addSlashes("02/12/2026", "5")).toBe("5");
    expect(addSlashes("07/12/2026", "07/12/202", false)).toBe("07/12/202");
  });

  it("D3 rule 1b (PO W5-5): a month's first digit 2 to 9 is a whole month; 0 and 1 wait", () => {
    expect(typeKeys("07/5")).toBe("07/05/");
    expect(typeKeys("075")).toBe("07/05/");
    expect(typeKeys("07/9")).toBe("07/09/");
    expect(typeKeys("07/5/")).toBe("07/05/");
    expect(typeKeys("0752026")).toBe("07/05/2026");
    expect(typeKeys("07/52026")).toBe("07/05/2026");
    expect(parseTypedDate(typeKeys("0752026"))).toEqual({ kind: "date", value: "2026-05-07" });
    expect(typeKeys("07/1")).toBe("07/1");
    expect(typeKeys("07/0")).toBe("07/0");
    expect(typeKeys("07/12")).toBe("07/12/");
    // Digits only after the "/" was deleted: the same rule at the end of the text.
    expect(addSlashes("07", "075")).toBe("07/05/");
    // A deletion adds nothing back.
    expect(addSlashes("07/05/", "07/05")).toBe("07/05");
    expect(addSlashes("07/05", "07/0")).toBe("07/0");
    // A pasted text is left as it is: "07/13/2026" keeps the month message.
    expect(addSlashes("", "07/13/2026")).toBe("07/13/2026");
    expect(parseTypedDate(addSlashes("", "07/13/2026"))).toEqual({ kind: "invalid", problem: { code: "badMonth" } });
  });

  it("leaves other text and deletions alone", () => {
    expect(addSlashes("", "2026-12-07")).toBe("2026-12-07");
    expect(addSlashes("07/12/2", "07/12/")).toBe("07/12/");
    expect(addSlashes("07/1", "07/")).toBe("07/");
  });

  it("keeps extra digits for the parser to refuse, never drops what was typed", () => {
    expect(typeKeys("071220261")).toBe("07/12/20261");
    expect(parseTypedDate(typeKeys("071220261"))).toEqual({
      kind: "invalid",
      problem: { code: "notADate" },
    });
  });
});
