import { describe, expect, it } from "vitest";
import type { SpentByPurse } from "@/lib/api/invoice-api";
import { buildMoneyFlow, type MoneyFlow, type MoneyFlowRows } from "@/lib/diagrams/money-flow";
import { PICTURE, labelY, layoutMoneyFlow, ribbon } from "@/lib/diagrams/money-flow-layout";

const purse = (
  total: number,
  count: number,
  labor: [number, number],
  materials: [number, number],
  others: [number, number],
  notes: [number, number] = [0, 0]
): SpentByPurse => ({
  total,
  count,
  by_type: {
    labor: { total: labor[0], count: labor[1] },
    materials_services: { total: materials[0], count: materials[1] },
    others: { total: others[0], count: others[1] },
  },
  credit_notes: { total: notes[0], count: notes[1] },
});

/** Vitry, live on :5100 at 00:41Z (the fixture of money-flow.test.ts). */
const VITRY: MoneyFlow = {
  inflows: [
    { source: "personal_added", purse: "personal", total: "3684.60", count: null },
    { source: "client_payments", purse: "company", total: "93061.68", count: 2 },
    { source: "releases", purse: "personal", total: "1500.00", count: 1 },
  ],
  in_total: "98246.28",
  unassigned: "1861.20",
  company_below_zero: "0.00",
  spent: "94724.30",
  cash_advanced: "900.00",
  company_left: "4483.18",
  personal_left: "0.00",
  purses: { company: "4483.18", personal: "-3684.60" },
  balanced: true,
  purse_in: { company: "93061.68", personal: "5184.60" },
  spent_by_type: {
    labor: { total: "65802.50", count: 42 },
    materials_services: { total: "28729.20", count: 47 },
    others: { total: "192.60", count: 4 },
  },
  credit_notes: { total: "-94.80", count: 1 },
  cash_advanced_count: 2,
  company_spent_with_cash: "88578.50",
  as_of: "2026-12-09",
};
const VITRY_SPENT = {
  company: purse(87678.5, 83, [62202.5, 41], [25283.4, 38], [192.6, 4]),
  personal: purse(5184.6, 4, [3600, 1], [1584.6, 3], [0, 0]),
  unassigned: purse(1861.2, 6, [0, 0], [1861.2, 6], [0, 0], [-94.8, 1]),
};

/** "15 rue des Fontenelles" (site 10), live on :5100 at 01:49Z: the personal purse got nothing and spent nothing. */
const FONTENELLES: MoneyFlow = {
  inflows: [
    { source: "client_payments", purse: "company", total: "39200.00", count: 1 },
    { source: "releases", purse: "company", total: "16800.00", count: 1 },
  ],
  in_total: "56000.00",
  unassigned: "47.52",
  company_below_zero: "0.00",
  spent: "47131.90",
  cash_advanced: "0.00",
  company_left: "8915.62",
  personal_left: "0.00",
  purses: { company: "8915.62", personal: "0.00" },
  balanced: true,
  purse_in: { company: "56000.00", personal: "0.00" },
  spent_by_type: {
    labor: { total: "39920.00", count: 29 },
    materials_services: { total: "7094.40", count: 8 },
    others: { total: "117.50", count: 2 },
  },
  credit_notes: { total: "0.00", count: 0 },
  cash_advanced_count: 0,
  company_spent_with_cash: "47084.38",
  as_of: "2026-12-09",
};
const FONTENELLES_SPENT = {
  company: purse(47084.38, 38, [39920, 29], [7046.88, 7], [117.5, 2]),
  personal: purse(0, 0, [0, 0], [0, 0], [0, 0]),
  unassigned: purse(47.52, 1, [0, 0], [47.52, 1], [0, 0]),
};

function vitry(): MoneyFlowRows {
  const model = buildMoneyFlow(VITRY, VITRY_SPENT);
  if (model.status !== "ok") throw new Error(model.status);
  return model;
}

describe("layoutMoneyFlow (S3-WEB-19 picture, approved money-flow-1280)", () => {
  it("draws Vitry's 11 links: 3 into the purses, 5 from the company, 2 from the personal purse, 1 from no purse", () => {
    const layout = layoutMoneyFlow(vitry());
    if (!layout) throw new Error("no layout");
    expect(layout.links).toHaveLength(11);
    expect(layout.links.filter((l) => l.tone === "in")).toHaveLength(3);
    expect(layout.links.filter((l) => l.from === "company").map((l) => l.to)).toEqual([
      "labor",
      "materials_services",
      "others",
      "cash_advanced",
      "company_left",
    ]);
    expect(layout.links.filter((l) => l.from === "personal").map((l) => l.to)).toEqual(["labor", "materials_services"]);
    expect(layout.links.filter((l) => l.from === "unassigned").map((l) => l.to)).toEqual(["materials_services"]);
  });

  it("scales the left side of the identity line to 440 px and gives no ribbon less than 2 px", () => {
    const layout = layoutMoneyFlow(vitry());
    if (!layout) throw new Error("no layout");
    const company = layout.purses.find((p) => p.key === "company");
    // 93 061,68 € of 100 107,48 € (98 246,28 in + 1 861,20 in no purse) → 409,0 px, as drawn.
    expect(company?.h).toBeCloseTo(410.2, 1);
    expect(layout.sources.find((s) => s.key === "client_payments")?.h).toBeCloseTo(409.0, 1);
    const others = layout.links.find((l) => l.from === "company" && l.to === "others");
    expect(others?.width).toBe(PICTURE.minBand);
    expect(Math.min(...layout.links.map((l) => l.width))).toBeGreaterThanOrEqual(PICTURE.minBand);
  });

  it("orders the columns as drawn: sources company first, purses company · personal · none, targets types then cash then what is left", () => {
    const layout = layoutMoneyFlow(vitry());
    if (!layout) throw new Error("no layout");
    expect(layout.sources.map((s) => `${s.key}:${s.purse}`)).toEqual([
      "client_payments:company",
      "releases:personal",
      "personal_added:personal",
    ]);
    expect(layout.purses.map((p) => p.key)).toEqual(["company", "personal", "unassigned"]);
    expect(layout.targets.map((t) => t.key)).toEqual(["labor", "materials_services", "others", "cash_advanced", "company_left"]);
    // The type nodes carry the served spent_by_type, never a sum of the web.
    expect(layout.targets.slice(0, 3).map((t) => t.amount)).toEqual([65802.5, 28729.2, 192.6]);
    // Two label lines never overlap: each node starts at least 56 px under the one above it.
    for (const column of [layout.sources, layout.targets]) {
      for (let i = 1; i < column.length; i += 1) expect(column[i].y - column[i - 1].y).toBeGreaterThanOrEqual(PICTURE.pitch);
    }
  });

  it("stacks the ribbons into a target company first, then personal, then no purse", () => {
    const layout = layoutMoneyFlow(vitry());
    if (!layout) throw new Error("no layout");
    const materials = layout.targets.find((t) => t.key === "materials_services");
    const into = layout.links.filter((l) => l.to === "materials_services").map((l) => l.from);
    expect(into).toEqual(["company", "personal", "unassigned"]);
    const sum = layout.links.filter((l) => l.to === "materials_services").reduce((s, l) => s + l.width, 0);
    expect(materials?.h).toBeCloseTo(sum, 6);
  });

  it("draws nothing when the model says no picture (no node labels, or the company purse below zero)", () => {
    const model = vitry();
    expect(layoutMoneyFlow({ ...model, picture: false })).toBeNull();
    expect(layoutMoneyFlow({ ...model, nodes: null })).toBeNull();
  });

  it("leaves out a purse box whose 'vào' is 0,00 € and that no ribbon leaves; the box under it moves up (D3 01:45Z, site 10)", () => {
    const model = buildMoneyFlow(FONTENELLES, FONTENELLES_SPENT);
    if (model.status !== "ok") throw new Error(model.status);
    expect(model.picture).toBe(true);
    const layout = layoutMoneyFlow(model);
    if (!layout) throw new Error("no layout");
    expect(layout.purses.map((p) => p.key)).toEqual(["company", "unassigned"]);
    const [company, unassigned] = layout.purses;
    expect(unassigned.y).toBeCloseTo(company.y + company.h + PICTURE.gap, 6);
    expect(layout.links.some((l) => l.from === "personal" || l.to === "personal")).toBe(false);
    // Every other node and ribbon stays: 2 into the company purse, 4 out of it, 1 from no purse.
    expect(layout.links.filter((l) => l.tone === "in").map((l) => l.from)).toEqual([
      "client_payments:company",
      "releases:company",
    ]);
    expect(layout.links.filter((l) => l.from === "company").map((l) => l.to)).toEqual([
      "labor",
      "materials_services",
      "others",
      "company_left",
    ]);
    expect(layout.links.filter((l) => l.from === "unassigned").map((l) => l.to)).toEqual(["materials_services"]);
  });

  it("keeps a purse box that reads 'vào 0,00 €' while a ribbon leaves it (D3 01:45Z: only an empty box goes)", () => {
    const model = buildMoneyFlow(FONTENELLES, FONTENELLES_SPENT);
    if (model.status !== "ok") throw new Error(model.status);
    const layout = layoutMoneyFlow({
      ...model,
      fromPersonal: [{ key: "personal_left", amount: 10, count: null }],
    });
    if (!layout) throw new Error("no layout");
    expect(layout.purses.map((p) => p.key)).toEqual(["company", "personal", "unassigned"]);
  });

  it("draws a ribbon as two cubic edges through the middle x, closed", () => {
    expect(ribbon(304, 52, 440, 52, 409)).toBe(
      "M304.0,52.0 C372.0,52.0 372.0,52.0 440.0,52.0 L440.0,461.0 C372.0,461.0 372.0,461.0 304.0,461.0 Z"
    );
    expect(labelY(52, 289.2)).toBe(76);
    expect(labelY(519.5, 2)).toBe(522.5);
  });
});
