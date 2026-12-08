import { describe, it, expect } from "vitest";
import golden from "../format-golden.json";
import {
  formatCount,
  formatDate,
  formatDateInMonth,
  formatDayMonth,
  formatMoney,
  formatMoneyCompact,
  formatNearDay,
  formatPercent,
  formatQuantity,
  formatRate,
  formatShare,
  formatUnitPrice,
  splitMoney,
  type NumberInput,
} from "../formatters";

/**
 * The C6 golden cases (format-golden.json, identical bytes in the mobile app).
 * Exact characters: the narrow no-break space between groups, the no-break
 * space before the unit, U+2212 for minus, U+2014 for nothing.
 */

type GoldenCase = { in: unknown; out: string | string[]; lang?: string; why?: string };

const RUNNERS: Record<string, (c: GoldenCase) => string | string[]> = {
  money: (c) => formatMoney(c.in as NumberInput),
  moneySplit: (c) => {
    const { main, rest } = splitMoney(c.in as NumberInput);
    return [main, rest];
  },
  moneyCompact: (c) => formatMoneyCompact(c.in as NumberInput),
  unitPrice: (c) => formatUnitPrice(c.in as NumberInput),
  percent: (c) => formatPercent(c.in as NumberInput),
  percentChange: (c) => formatPercent(c.in as NumberInput, { signed: true }),
  share: (c) => formatShare(c.in as NumberInput),
  rate: (c) => formatRate(c.in as NumberInput),
  count: (c) => formatCount(c.in as NumberInput),
  quantity: (c) => formatQuantity(c.in as NumberInput),
  date: (c) => formatDate(c.in as string | null),
  dayMonth: (c) => formatDayMonth(c.in as string),
  dateInMonth: (c) => {
    const [date, month] = c.in as [string, string];
    return formatDateInMonth(date, month);
  },
  nearDay: (c) => formatNearDay(c.in as string, c.lang ?? "vi"),
};

/** Names the invisible and look-alike characters, so a failure shows which one is wrong. */
const show = (s: string | string[]): string =>
  (Array.isArray(s) ? s.join(" | ") : s)
    .replace(/\u202f/g, "<NNBSP>")
    .replace(/\u00a0/g, "<NBSP>")
    .replace(/\u2212/g, "<MINUS>")
    .replace(/\u2014/g, "<DASH>")
    .replace(/ /g, "<SP>");

const cases = golden.cases as Record<string, GoldenCase[]>;

describe("format-golden.json (C6, L1-3 case table)", () => {
  it("has a runner for every kind, so no case is skipped", () => {
    expect(Object.keys(cases).sort()).toEqual(Object.keys(RUNNERS).sort());
  });

  for (const [kind, list] of Object.entries(cases)) {
    describe(kind, () => {
      for (const c of list) {
        const label = `${JSON.stringify(c.in)}${c.lang ? ` (${c.lang})` : ""} -> ${show(c.out)}`;
        it(label, () => {
          expect(show(RUNNERS[kind](c))).toBe(show(c.out));
        });
      }
    });
  }

  it("writes no plain space, no hyphen-minus and no dot in any amount, percent or count", () => {
    const numeric = ["money", "moneyCompact", "unitPrice", "percent", "percentChange", "share", "rate", "count", "quantity"];
    for (const kind of numeric) {
      for (const c of cases[kind]) {
        const out = RUNNERS[kind](c) as string;
        expect(out, `${kind} ${JSON.stringify(c.in)}`).not.toMatch(/[ .\-]/);
      }
    }
  });
});
