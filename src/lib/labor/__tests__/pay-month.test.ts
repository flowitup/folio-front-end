/**
 * "Trả cả tháng" (C2, po.md §2.1; tl-be2-decision.md §4): the confirmation's
 * money rules, alone. Vitry November as seeded: 8 717,50 € for 7 workers
 * (dev/backend.md S3-BE-1).
 */
import { describe, it, expect } from "vitest";
import type { OwedWorker } from "@/types/labor";
import {
  centsOf,
  payableWorkers,
  selectionOf,
  expectedLines,
  tickedAfterRedraw,
  newIdempotencyKey,
  amountOfCents,
  samePayMonthContent,
  hasUnreadableAmount,
} from "@/lib/labor/pay-month";

const w = (worker_id: string, owed: string, name = worker_id): OwedWorker => ({
  worker_id,
  name,
  is_active: true,
  owed,
  overpaid: "0.00",
  unassigned_paid: "0.00",
  months: [{ month: "2026-11", earned: owed, paid: "0.00", remaining: owed }],
});

describe("centsOf", () => {
  it("reads the server's strings as integer cents, no float", () => {
    expect(centsOf("1200.00")).toBe(120_000);
    expect(centsOf("8717.5")).toBe(871_750);
    expect(centsOf("0.1")).toBe(10);
    expect(centsOf("0.07")).toBe(7);
    expect(centsOf("-3.40")).toBe(-340);
    expect(centsOf(" 12 ")).toBe(1_200);
  });
  it("refuses what is not a plain amount", () => {
    for (const bad of ["", "1,5", "1.234", "abc", "1e3", "."]) expect(centsOf(bad)).toBeNull();
  });
});

describe("the confirmation's list and total", () => {
  // 0.1 + 0.2 style traps: these three add to 0,60 € exactly in cents.
  const workers = [w("a", "0.10"), w("b", "0.20"), w("c", "0.30"), w("d", "0.00"), w("e", "-5.00")];

  it("lists only the workers owed above 0", () => {
    expect(payableWorkers(workers).map((x) => x.worker_id)).toEqual(["a", "b", "c"]);
  });

  it("adds the ticked amounts in integer cents", () => {
    expect(selectionOf(workers, new Set(["a", "b", "c"]))).toEqual({ count: 3, totalCents: 60 });
    expect(selectionOf(workers, new Set(["a", "c"]))).toEqual({ count: 2, totalCents: 40 });
    expect(selectionOf(workers, new Set())).toEqual({ count: 0, totalCents: 0 });
  });

  it("Vitry November: 7 workers, 8 717,50 €; one unticked leaves the others' sum", () => {
    const vitry = [
      w("long", "3280.00"),
      w("son", "1200.00"),
      w("binh", "1500.00"),
      w("cuong", "937.50"),
      w("dung", "800.00"),
      w("hai", "600.00"),
      w("khanh", "400.00"),
    ];
    const all = new Set(vitry.map((x) => x.worker_id));
    expect(selectionOf(vitry, all)).toEqual({ count: 7, totalCents: 871_750 });
    all.delete("son");
    expect(selectionOf(vitry, all)).toEqual({ count: 6, totalCents: 751_750 });
  });
});

describe("expectedLines", () => {
  it("sends the server's owed string untouched, ticked workers only, with the line text", () => {
    const workers = [w("a", "1200.00", "Hoàng Văn Sơn"), w("b", "937.5", "Bình"), w("c", "10.00", "Cường")];
    const lines = expectedLines(workers, new Set(["a", "b"]), (x) => `${x.name} — tháng 11 2026`);
    expect(lines).toEqual([
      { worker_id: "a", amount: "1200.00", description: "Hoàng Văn Sơn — tháng 11 2026" },
      // Not rewritten as "937.50": the server compares its own string.
      { worker_id: "b", amount: "937.5", description: "Bình — tháng 11 2026" },
    ]);
  });
});

describe("tickedAfterRedraw (409 stale_preview)", () => {
  it("keeps the user's unticks, ticks a worker new in the list, drops one no longer owed", () => {
    const before = [w("a", "100.00"), w("b", "200.00"), w("c", "300.00")];
    const ticked = new Set(["a", "c"]); // b unticked by the user
    const fresh = [w("a", "150.00"), w("b", "200.00"), w("d", "50.00")]; // c paid meanwhile, d new
    expect([...tickedAfterRedraw(before, ticked, fresh)].sort()).toEqual(["a", "d"]);
  });
});

describe("newIdempotencyKey", () => {
  it("is a v4 uuid, new each time", () => {
    const a = newIdempotencyKey();
    const b = newIdempotencyKey();
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(a).not.toBe(b);
  });
});

describe("amountOfCents and samePayMonthContent", () => {
  it("writes integer cents back as the API's decimal string", () => {
    expect(amountOfCents(871750)).toBe("8717.50");
    expect(amountOfCents(5)).toBe("0.05");
    expect(amountOfCents(0)).toBe("0.00");
    expect(amountOfCents(120000)).toBe("1200.00");
    expect(amountOfCents(-340)).toBe("-3.40");
  });

  const base = {
    service_month: "2026-11-01",
    issue_date: "2026-12-08",
    payment_method_id: null,
    expected: [
      { worker_id: "w1", amount: "1200.00", description: "Sơn — tháng 11 năm 2026" },
      { worker_id: "w2", amount: "517.50", description: "Lan — tháng 11 năm 2026" },
    ],
  };

  it("keeps the key only for the same content", () => {
    expect(samePayMonthContent(base, { ...base, expected: base.expected.map((l) => ({ ...l })) })).toBe(true);
    expect(samePayMonthContent(base, { ...base, expected: base.expected.slice(1) })).toBe(false);
    expect(samePayMonthContent(base, { ...base, issue_date: "2026-12-09" })).toBe(false);
    expect(samePayMonthContent(base, { ...base, payment_method_id: "pm-1" })).toBe(false);
    expect(
      samePayMonthContent(base, {
        ...base,
        expected: [{ ...base.expected[0], amount: "1200.01" }, base.expected[1]],
      }),
    ).toBe(false);
  });
});

describe("hasUnreadableAmount (TL wave 5, should-fix)", () => {
  it("flags a line whose owed is not a plain amount, so it is never dropped as paid", () => {
    expect(hasUnreadableAmount([w("w1", "1200.00"), w("w2", "517.5")])).toBe(false);
    expect(hasUnreadableAmount([])).toBe(false);
    expect(hasUnreadableAmount([w("w1", "1200.00"), w("w2", "12.345")])).toBe(true);
    expect(hasUnreadableAmount([w("w1", "1,5")])).toBe(true);
    expect(hasUnreadableAmount([w("w1", "")])).toBe(true);
  });
});
