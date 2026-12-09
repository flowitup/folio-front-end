/**
 * The parts of "Lương chưa trả" (S3-WEB-20, tl-plan §8.1 piece 1) on the
 * Vitry answer of D3's image `luong-chua-tra-1280`: 11/2026 còn nợ 8 717,50 €
 * + 12/2026 còn nợ 5 032,50 € = 13 750,00 €; 09/2026 paid in full and 10/2026
 * overpaid 500,00 € are named, never a 0,00 € part.
 */
import { describe, it, expect } from "vitest";
import { buildLaborUnpaidExplainer } from "@/lib/dashboard/labor-unpaid-explainer";
import type { LaborByMonthResponse, LaborByMonthRow } from "@/lib/dashboard/site-blocks";

const row = (month: string, earned: string, paid: string, owed: string, overpaid = "0.00"): LaborByMonthRow => ({
  month,
  earned,
  paid,
  owed,
  overpaid,
});

const vitry: LaborByMonthResponse = {
  as_of: "2026-12-08",
  by_month: [
    row("2026-09", "25212.50", "25212.50", "0.00"),
    row("2026-10", "26145.00", "26645.00", "0.00", "500.00"),
    row("2026-11", "22662.50", "13945.00", "8717.50"),
    row("2026-12", "5032.50", "0.00", "5032.50"),
  ],
  totals: { earned: "79052.50", paid: "65802.50", owed: "13750.00", overpaid: "500.00" },
  total_owed: "13750.00",
};

describe("buildLaborUnpaidExplainer", () => {
  it("Vitry: one part per month still owed, the running month marked, the others named", () => {
    const model = buildLaborUnpaidExplainer(vitry);
    expect(model).toEqual({
      status: "ready",
      parts: [
        { month: "2026-11", label: "11/2026", owed: "8717.50", isCurrent: false },
        { month: "2026-12", label: "12/2026", owed: "5032.50", isCurrent: true },
      ],
      total: "13750.00",
      asOf: "2026-12-08",
      notInSum: [
        { kind: "paidInFull", month: "2026-09", label: "09/2026" },
        { kind: "overpaid", month: "2026-10", label: "10/2026", amount: "500.00" },
      ],
    });
  });

  it("nothing owed: no (i)", () => {
    const paid: LaborByMonthResponse = {
      ...vitry,
      by_month: [row("2026-11", "100.00", "100.00", "0.00")],
      totals: { earned: "100.00", paid: "100.00", owed: "0.00", overpaid: "0.00" },
      total_owed: "0.00",
    };
    expect(buildLaborUnpaidExplainer(paid)).toEqual({ status: "none" });
  });

  it("the parts must give totals.owed to the cent, else the error state", () => {
    const off = { ...vitry, totals: { ...vitry.totals!, owed: "13750.01" } };
    expect(buildLaborUnpaidExplainer(off)).toEqual({ status: "error", reason: "mismatch" });
    const negative = { ...vitry, totals: { ...vitry.totals!, owed: "-1.00" } };
    expect(buildLaborUnpaidExplainer(negative)).toEqual({ status: "error", reason: "mismatch" });
  });

  it("a missing month table, total, day or an unreadable amount gives the error state", () => {
    expect(buildLaborUnpaidExplainer({ ...vitry, by_month: undefined })).toEqual({ status: "error", reason: "missing" });
    expect(buildLaborUnpaidExplainer({ ...vitry, totals: undefined })).toEqual({ status: "error", reason: "missing" });
    expect(buildLaborUnpaidExplainer({ ...vitry, as_of: "" })).toEqual({ status: "error", reason: "missing" });
    const unreadable = { ...vitry, by_month: [...vitry.by_month!.slice(0, 3), row("2026-12", "5032.50", "0.00", "abc")] };
    expect(buildLaborUnpaidExplainer(unreadable)).toEqual({ status: "error", reason: "missing" });
  });

  it("orders the months oldest first whatever the order served", () => {
    const shuffled = { ...vitry, by_month: [...vitry.by_month!].reverse() };
    const model = buildLaborUnpaidExplainer(shuffled);
    expect(model.status === "ready" && model.parts.map((p) => p.month)).toEqual(["2026-11", "2026-12"]);
    expect(model.status === "ready" && model.notInSum.map((n) => n.month)).toEqual(["2026-09", "2026-10"]);
  });

  it("a month still owed and overpaid at once is a part and is named; a month with nothing earned or paid is not named", () => {
    const mixed: LaborByMonthResponse = {
      as_of: "2026-12-08",
      by_month: [
        row("2026-08", "0.00", "0.00", "0.00"),
        row("2026-11", "1000.00", "900.00", "300.00", "200.00"),
      ],
      totals: { earned: "1000.00", paid: "900.00", owed: "300.00", overpaid: "200.00" },
      total_owed: "300.00",
    };
    const model = buildLaborUnpaidExplainer(mixed);
    expect(model.status).toBe("ready");
    if (model.status !== "ready") return;
    expect(model.parts.map((p) => [p.month, p.owed, p.isCurrent])).toEqual([["2026-11", "300.00", false]]);
    expect(model.notInSum).toEqual([{ kind: "overpaid", month: "2026-11", label: "11/2026", amount: "200.00" }]);
  });
});
