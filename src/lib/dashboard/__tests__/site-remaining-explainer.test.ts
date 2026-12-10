import { describe, it, expect } from "vitest";
import {
  buildSiteRemainingExplainer,
  pursesFromSpentByPurseAndType,
  type SiteRemainingInput,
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
  companyTileSpent: 88578.5,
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

  it("quotes the company tile's own Đã chi and never adds company + cash advance again", () => {
    // A tile that reads 88 578,49 € is quoted as 88 578,49 €, whatever company + advance would give.
    const m = buildSiteRemainingExplainer({ ...vitry, companyTileSpent: 88578.49 });
    expect(m.status).toBe("ready");
    if (m.status === "ready") expect(m.parts.companyTileSpentCents).toBe(8857849);
  });

  it("without the tile's figure the tile line is left out, the rest stands", () => {
    const m = buildSiteRemainingExplainer({ ...vitry, companyTileSpent: null, laborUnpaid: null });
    expect(m.status).toBe("ready");
    if (m.status === "ready") {
      expect(m.parts.companyTileSpentCents).toBeNull();
      expect(m.parts.laborUnpaidCents).toBeNull();
    }
  });
});

// Vitry's `spent_by_purse_and_type` as :5100 serves it (back end cf816d4, 22:17Z):
// purses 87 678,50 · 83 / 5 184,60 · 4 / 1 861,20 · 6 = 94 724,30 (po §17.4 row 13);
// by type 65 802,50 / 28 729,20 / 192,60; one credit note −94,80 under no purse, netted in.
const vitryField = {
  company: {
    total: 87678.5,
    count: 83,
    by_type: { labor: { total: 62202.5, count: 41 }, materials_services: { total: 25283.4, count: 38 }, others: { total: 192.6, count: 4 } },
    credit_notes: { total: 0, count: 0 },
  },
  personal: {
    total: 5184.6,
    count: 4,
    by_type: { labor: { total: 3600, count: 1 }, materials_services: { total: 1584.6, count: 3 }, others: { total: 0, count: 0 } },
    credit_notes: { total: 0, count: 0 },
  },
  unassigned: {
    total: 1861.2,
    count: 6,
    by_type: { labor: { total: 0, count: 0 }, materials_services: { total: 1861.2, count: 6 }, others: { total: 0, count: 0 } },
    credit_notes: { total: -94.8, count: 1 },
  },
};

describe("pursesFromSpentByPurseAndType (server field → Đã chi by purse)", () => {
  it("reads each purse's total and count (Vitry: 83 · 4 · 6), and they give the hero's Đã chi", () => {
    const p = pursesFromSpentByPurseAndType(vitryField);
    expect(p.company).toEqual({ total: 87678.5, count: 83 });
    expect(p.personal).toEqual({ total: 5184.6, count: 4 });
    expect(p.unassigned).toEqual({ total: 1861.2, count: 6 });
    const m = buildSiteRemainingExplainer({ ...vitry, purses: p });
    expect(m.status).toBe("ready");
  });

  it("reads two-decimal strings as well as numbers", () => {
    const p = pursesFromSpentByPurseAndType({ ...vitryField, personal: { total: "5184.60", count: 4 } });
    expect(p.personal).toEqual({ total: 5184.6, count: 4 });
  });

  it("a purse that spent nothing: 0,00 € · 0", () => {
    const p = pursesFromSpentByPurseAndType({ ...vitryField, personal: { ...vitryField.personal, total: 0, count: 0 } });
    expect(p.personal).toEqual({ total: 0, count: 0 });
  });

  it("absent field (an API from before cf816d4): every purse null, so the explainer errs", () => {
    const p = pursesFromSpentByPurseAndType(undefined);
    expect(p).toEqual({ company: null, personal: null, unassigned: null });
    expect(buildSiteRemainingExplainer({ ...vitry, purses: p })).toEqual({ status: "error", reason: "missing" });
  });

  it.each([
    ["a purse missing", { company: vitryField.company, personal: vitryField.personal }],
    ["a comma decimal", { ...vitryField, company: { total: "87678,50", count: 83 } }],
    ["a count that is not whole", { ...vitryField, company: { total: 87678.5, count: 83.5 } }],
    ["no total", { ...vitryField, unassigned: { count: 6 } }],
    ["a purse that is null", { ...vitryField, personal: null }],
    ["rows instead of purses", [{ purse: "company", type: "labor", total: "1.00", count: 1 }]],
  ])("%s: every purse null, never a part guessed", (_case, field) => {
    expect(pursesFromSpentByPurseAndType(field)).toEqual({ company: null, personal: null, unassigned: null });
  });

  it("purses that do not give the hero's Đã chi to the cent: the error state", () => {
    const field = { ...vitryField, unassigned: { ...vitryField.unassigned, total: 1861.19 } };
    const m = buildSiteRemainingExplainer({ ...vitry, purses: pursesFromSpentByPurseAndType(field) });
    expect(m).toEqual({ status: "error", reason: "mismatch" });
  });
});
