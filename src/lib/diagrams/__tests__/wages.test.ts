import { describe, expect, it } from "vitest";
import { buildWagesDiagram } from "@/lib/diagrams/wages";
import { VITRY_MONTHLY, VITRY_OWED } from "./wages-fixtures";

const build = (over: Partial<Parameters<typeof buildWagesDiagram>[0]> = {}) =>
  buildWagesDiagram({ owed: VITRY_OWED, monthly: VITRY_MONTHLY, closedMonths: [], pending: { "2026-11": 0, "2026-12": 2 }, ...over });

describe("buildWagesDiagram", () => {
  it("Vitry: the strip is 11/2026, the last finished month, with served figures only", () => {
    const m = build();
    expect(m.status).toBe("ok");
    if (m.status !== "ok") return;
    expect(m.strip).toEqual({
      month: "2026-11",
      monthNumber: 11,
      label: "11/2026",
      days: 136,
      workers: 14,
      pendingDays: 0,
      earned: "22662.50",
      paid: "13945.00",
      owed: "8717.50",
      closed: false,
    });
    expect(m.currentPending).toBe(2);
  });

  it("Vitry: the table is block 1's, oldest first, with the served totals and the why sentence", () => {
    const m = build();
    if (m.status !== "ok") throw new Error(m.status);
    expect(m.table.months.map((r) => r.label)).toEqual(["09/2026", "10/2026", "11/2026", "12/2026"]);
    expect(m.table.months.map((r) => r.isCurrent)).toEqual([false, false, false, true]);
    expect(m.table.totals).toEqual(VITRY_OWED.totals);
    expect(m.table.needsWhy).toBe(true);
    expect(m.table.overpaidMonths).toEqual([{ label: "10/2026", amount: "500.00" }]);
  });

  it("a closed month is said closed in the strip", () => {
    const m = build({ closedMonths: ["2026-11"] });
    expect(m.status === "ok" && m.strip?.closed).toBe(true);
  });

  it("no finished month yet: no strip, the table stands", () => {
    const owed = { ...VITRY_OWED, by_month: VITRY_OWED.by_month!.slice(3) };
    const m = build({ owed });
    expect(m.status).toBe("ok");
    expect(m.status === "ok" && m.strip).toBeNull();
  });

  it("the strip takes the latest finished month that has wages, not the calendar's last month", () => {
    const owed = { ...VITRY_OWED, by_month: VITRY_OWED.by_month!.slice(0, 2) };
    const m = build({ owed });
    expect(m.status === "ok" && m.strip?.month).toBe("2026-10");
  });

  it("counts not served stay unknown: no month row, a count at null, 2.5 or −1", () => {
    for (const p of [null, 2.5, -1]) {
      const m = build({ monthly: { rows: [] }, pending: { "2026-11": p, "2026-12": p } });
      if (m.status !== "ok") throw new Error(m.status);
      expect(m.strip?.days).toBeNull();
      expect(m.strip?.workers).toBeNull();
      expect(m.strip?.pendingDays).toBeNull();
      expect(m.currentPending).toBeNull();
    }
  });

  it("a site with no month of wages is empty; an unreadable answer is invalid", () => {
    expect(build({ owed: { ...VITRY_OWED, by_month: [] } }).status).toBe("empty");
    expect(build({ owed: { ...VITRY_OWED, by_month: undefined } }).status).toBe("invalid");
    expect(build({ owed: { ...VITRY_OWED, as_of: "09/12/2026" } }).status).toBe("invalid");
    const bad = VITRY_OWED.by_month!.map((r, i) => (i === 2 ? { ...r, owed: "8 717,50" } : r));
    expect(build({ owed: { ...VITRY_OWED, by_month: bad } }).status).toBe("invalid");
    expect(build({ owed: { ...VITRY_OWED, totals: { ...VITRY_OWED.totals!, owed: "abc" } } }).status).toBe("invalid");
  });
});
