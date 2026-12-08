import { describe, it, expect } from "vitest";
import {
  buildSiteRemainingExplainer,
  pursesFromSpentByPurseAndType,
  type SiteRemainingInput,
  type SpentByPurseAndTypeRow,
} from "@/lib/dashboard/site-remaining-explainer";
import { formatEURExact } from "@/lib/utils/formatters";

// Nhà 5 – Vitry, po.md §17.8: 185 000,00 − 94 724,30 = 90 275,70 €;
// Đã chi = 87 678,50 (Quỹ công ty · 83) + 5 184,60 (Quỹ cá nhân · 4) + 1 861,20 (không thuộc quỹ nào · 6);
// purse tile "Đã chi 88 578,50 €" = 87 678,50 + 900,00 tiền mặt ứng trước; Lương chưa trả 13 750,00 €.
const vitry: SiteRemainingInput = {
  budget: { usesBudget: true, denominator: 185000, spent: 94724.3, left: 90275.7 },
  purses: {
    company: { total: 87678.5, count: 83 },
    personal: { total: 5184.6, count: 4 },
    unassigned: { total: 1861.2, count: 6 },
  },
  cashAdvanced: 900,
  laborUnpaid: 13750,
};

describe("buildSiteRemainingExplainer (Còn lại để chi, site hero)", () => {
  it("Vitry: budget − spent = the hero's figure to the cent, purses give Đã chi", () => {
    const m = buildSiteRemainingExplainer(vitry);
    expect(m.status).toBe("ready");
    if (m.status !== "ready") return;
    const p = m.parts;
    expect(p.budgetCents - p.spentCents).toBe(p.resultCents);
    expect(formatEURExact(p.resultCents / 100)).toBe(formatEURExact(90275.7));
    expect(p.company.cents + p.personal.cents + p.unassigned.cents).toBe(p.spentCents);
    expect([p.company.count, p.personal.count, p.unassigned.count]).toEqual([83, 4, 6]);
    expect(p.companyTileSpentCents).toBe(8857850);
    expect(p.laborUnpaidCents).toBe(1375000);
    expect(p.overBudget).toBe(false);
  });

  it("over the budget: a negative result, flagged", () => {
    const m = buildSiteRemainingExplainer({
      ...vitry,
      budget: { usesBudget: true, denominator: 90604.3, spent: 94724.3, left: -4120 },
    });
    expect(m.status).toBe("ready");
    if (m.status === "ready") {
      expect(m.parts.resultCents).toBe(-412000);
      expect(m.parts.overBudget).toBe(true);
    }
  });

  it("no budget: no explainer (rule 8, no (i))", () => {
    expect(buildSiteRemainingExplainer({ ...vitry, budget: { ...vitry.budget, usesBudget: false } })).toEqual({
      status: "none",
    });
  });

  it("a purse figure absent: error, never a gap", () => {
    expect(buildSiteRemainingExplainer({ ...vitry, purses: { ...vitry.purses, unassigned: null } })).toEqual({
      status: "error",
      reason: "missing",
    });
  });

  it("purses that do not give Đã chi to the cent: error", () => {
    const m = buildSiteRemainingExplainer({
      ...vitry,
      purses: { ...vitry.purses, unassigned: { total: 1861.19, count: 6 } },
    });
    expect(m).toEqual({ status: "error", reason: "mismatch" });
  });

  it("an equation that does not give the hero's figure: error", () => {
    const m = buildSiteRemainingExplainer({ ...vitry, budget: { ...vitry.budget, left: 90275.71 } });
    expect(m).toEqual({ status: "error", reason: "mismatch" });
  });

  it("without the cash advance figure the tile line is left out, the rest stands", () => {
    const m = buildSiteRemainingExplainer({ ...vitry, cashAdvanced: null, laborUnpaid: null });
    expect(m.status).toBe("ready");
    if (m.status === "ready") {
      expect(m.parts.companyTileSpentCents).toBeNull();
      expect(m.parts.laborUnpaidCents).toBeNull();
    }
  });
});

// Rows shaped like the invoice-list meta `spent_by_purse_and_type` (TL contract), adding up to
// Vitry's figures: purses 87 678,50 · 83 / 5 184,60 · 4 / 1 861,20 · 6; types 65 802,50 /
// 28 729,20 / 192,60 = 94 724,30 (po §17.4 row 13). The split by type inside a purse is made up.
const vitryRows: SpentByPurseAndTypeRow[] = [
  { purse: "company", type: "labor", total: "62620.50", count: 60 },
  { purse: "company", type: "materials", total: "24865.40", count: 21 },
  { purse: "company", type: "other", total: "192.60", count: 2 },
  { purse: "personal", type: "labor", total: "3182.00", count: 2 },
  { purse: "personal", type: "materials", total: "2002.60", count: 2 },
  { purse: "none", type: "materials", total: "1861.20", count: 6 },
];

describe("pursesFromSpentByPurseAndType (server rows → Đã chi by purse)", () => {
  it("adds each purse's rows in cents, with their counts (Vitry: 83 · 4 · 6)", () => {
    const p = pursesFromSpentByPurseAndType(vitryRows);
    expect(p.company).toEqual({ total: 87678.5, count: 83 });
    expect(p.personal).toEqual({ total: 5184.6, count: 4 });
    expect(p.unassigned).toEqual({ total: 1861.2, count: 6 });
    const m = buildSiteRemainingExplainer({ ...vitry, purses: p });
    expect(m.status).toBe("ready");
  });

  it("reads numbers as well as two-decimal strings", () => {
    const p = pursesFromSpentByPurseAndType([{ purse: "personal", type: "labor", total: 0.1, count: 1 }, { purse: "personal", type: "other", total: "0.20", count: 1 }]);
    expect(p.personal).toEqual({ total: 0.3, count: 2 });
  });

  it("a purse with no row spent nothing: 0,00 € · 0", () => {
    const p = pursesFromSpentByPurseAndType([{ purse: "company", type: "labor", total: "10.00", count: 1 }]);
    expect(p.personal).toEqual({ total: 0, count: 0 });
    expect(p.unassigned).toEqual({ total: 0, count: 0 });
  });

  it("absent field (an API from before wave 2): every purse null, so the explainer errs", () => {
    const p = pursesFromSpentByPurseAndType(undefined);
    expect(p).toEqual({ company: null, personal: null, unassigned: null });
    expect(buildSiteRemainingExplainer({ ...vitry, purses: p })).toEqual({ status: "error", reason: "missing" });
  });

  it.each([
    [[{ purse: "bank", type: "labor", total: "1.00", count: 1 }]],
    [[{ purse: "company", type: "labor", total: "1,00", count: 1 }]],
    [[{ purse: "company", type: "labor", total: "1.00", count: 1.5 }]],
    [[{ purse: "company", type: "labor", count: 1 }]],
    [[null]],
  ])("one unreadable row %j: every purse null, never a part guessed", (rows) => {
    expect(pursesFromSpentByPurseAndType(rows)).toEqual({ company: null, personal: null, unassigned: null });
  });

  it("rows that do not give the hero's Đã chi to the cent: the error state", () => {
    const rows = vitryRows.map((r) => (r.purse === "none" ? { ...r, total: "1861.19" } : r));
    const m = buildSiteRemainingExplainer({ ...vitry, purses: pursesFromSpentByPurseAndType(rows) });
    expect(m).toEqual({ status: "error", reason: "mismatch" });
  });
});
