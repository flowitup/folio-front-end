/**
 * S3-WEB-18 block 3 "Tiền của công trình đi đâu": the rows the block prints,
 * picked from WF's money-flow model (one parser, TL 00:03Z). Vitry and Ivry as
 * served on :5100 (GET, owner), the zero rows left out (W4-2), the company
 * purse below zero outside the income column (W4-1), the type rows only when
 * the model says they add up (TL 00:50Z) and "Đã chi" as one row otherwise
 * (TL 00:12Z), the error state and the absent block.
 */
import { describe, expect, it } from "vitest";
import type { SpentByPurse } from "@/lib/api/invoice-api";
import { buildMoneyFlow, type MoneyFlow, type MoneyFlowModel } from "@/lib/diagrams/money-flow";
import { buildFlowBlock, type FlowBlockView } from "../site-blocks-flow";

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

/** Vitry, live on :5100 at 00:41Z (the figures of WF's model tests and of D1's drawing). */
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

/** Ivry, the company purse below zero, live on :5100 at 00:41Z. */
const IVRY: MoneyFlow = {
  inflows: [
    { source: "releases", purse: "company", total: "33600.00", count: 1 },
    { source: "bank_refunds", purse: "personal", total: "273.00", count: 1 },
    { source: "personal_added", purse: "personal", total: "5972.13", count: null },
  ],
  in_total: "39845.13",
  unassigned: "1817.52",
  company_below_zero: "53878.77",
  spent: "95541.42",
  cash_advanced: "0.00",
  company_left: "0.00",
  personal_left: "0.00",
  purses: { company: "-53878.77", personal: "-5972.13" },
  balanced: true,
  purse_in: { company: "33600.00", personal: "6245.13" },
  spent_by_type: {
    labor: { total: "55685.00", count: 40 },
    materials_services: { total: "39658.32", count: 36 },
    others: { total: "198.10", count: 4 },
  },
  credit_notes: { total: "-5.04", count: 1 },
  cash_advanced_count: 0,
  company_spent_with_cash: "87478.77",
  as_of: "2026-12-09",
};
const IVRY_SPENT = {
  company: purse(87478.77, 69, [52807.5, 37], [34473.17, 28], [198.1, 4]),
  personal: purse(6245.13, 7, [2877.5, 3], [3367.63, 4], [0, 0]),
  unassigned: purse(1817.52, 4, [0, 0], [1817.52, 4], [0, 0], [-5.04, 1]),
};

function ready(model: MoneyFlowModel): FlowBlockView {
  const result = buildFlowBlock(model);
  if (result.kind !== "ready") throw new Error(`expected ready, got ${result.kind}`);
  return result.view;
}

function okModel(flow: MoneyFlow, spent: typeof VITRY_SPENT): Extract<MoneyFlowModel, { status: "ok" }> {
  const model = buildMoneyFlow(flow, spent);
  if (model.status !== "ok") throw new Error(`expected ok, got ${model.status}`);
  return model;
}

describe("buildFlowBlock (S3-WEB-18 block 3)", () => {
  it("prints Vitry's three columns and identity line, each amount one field of the answer", () => {
    const view = ready(buildMoneyFlow(VITRY, VITRY_SPENT));
    expect(view.asOf).toBe("2026-12-09");
    expect(view.identity).toEqual({
      left: [
        { key: "in_total", amount: 98246.28 },
        { key: "unassigned", amount: 1861.2 },
      ],
      right: [
        { key: "spent", amount: 94724.3 },
        { key: "cash_advanced", amount: 900 },
        { key: "company_left", amount: 4483.18 },
      ],
    });
    expect(view.inflows).toEqual([
      { key: "client_payments", amount: 93061.68, count: 2 },
      { key: "releases", amount: 1500, count: 1 },
      { key: "personal_added", amount: 3684.6, count: null },
    ]);
    expect(view.belowZero).toBeNull();
    expect(view.purses).toEqual([
      { key: "company", amount: 88578.5, cash: 900 },
      { key: "personal", amount: 5184.6 },
      { key: "unassigned", amount: 1861.2, count: 6 },
    ]);
    expect(view.where).toEqual([
      { key: "labor", amount: 65802.5 },
      { key: "materials_services", amount: 28729.2 },
      { key: "others", amount: 192.6 },
      { key: "cash_advanced", amount: 900 },
      { key: "company_left", amount: 4483.18 },
    ]);
  });

  it("leaves every 0,00 € row out (W4-2) and puts the company purse below zero beside the columns (W4-1, Ivry)", () => {
    const view = ready(buildMoneyFlow(IVRY, IVRY_SPENT));
    expect(view.inflows.map((row) => row.key)).toEqual(["releases", "bank_refunds", "personal_added"]);
    expect(view.belowZero).toBe(53878.77);
    // No cash advanced on Ivry: "Quỹ công ty" has no "gồm … tiền mặt" line, and the where column no cash row.
    expect(view.purses[0]).toEqual({ key: "company", amount: 87478.77, cash: null });
    expect(view.where.map((row) => row.key)).toEqual(["labor", "materials_services", "others"]);
    expect(view.identity.left.map((term) => term.key)).toEqual(["in_total", "unassigned", "company_below_zero"]);
    expect(view.identity.right).toEqual([{ key: "spent", amount: 95541.42 }]);
  });

  it("prints the type rows only when the model says they add up; otherwise 'Đã chi' as one row, never the error state (TL 00:12Z, 00:50Z)", () => {
    const model = okModel(VITRY, VITRY_SPENT);
    expect(model.typesAddUp).toBe(true);
    const off = ready({ ...model, typesAddUp: false });
    expect(off.where).toEqual([
      { key: "spent", amount: 94724.3 },
      { key: "cash_advanced", amount: 900 },
      { key: "company_left", amount: 4483.18 },
    ]);
    // The other columns are unchanged: each of their rows is one field.
    expect(off.purses).toEqual(ready(model).purses);
    expect(off.inflows).toEqual(ready(model).inflows);
  });

  it("is absent on an answer without the six fields of S3-BE-11, or without company_spent_with_cash (an older API; TL 01:08Z)", () => {
    const flow: MoneyFlow = { ...VITRY };
    delete flow.purse_in;
    delete flow.spent_by_type;
    delete flow.credit_notes;
    delete flow.cash_advanced_count;
    delete flow.company_spent_with_cash;
    delete flow.as_of;
    expect(buildFlowBlock(buildMoneyFlow(flow, VITRY_SPENT))).toEqual({ kind: "absent" });
    const noCompanyTotal: MoneyFlow = { ...VITRY };
    delete noCompanyTotal.company_spent_with_cash;
    expect(buildFlowBlock(buildMoneyFlow(noCompanyTotal, VITRY_SPENT))).toEqual({ kind: "absent" });
  });

  it("takes the Paris day when the answer has no as_of", () => {
    const flow: MoneyFlow = { ...VITRY };
    delete flow.as_of;
    expect(ready(buildMoneyFlow(flow, VITRY_SPENT)).asOf).toBeNull();
  });

  it("is absent on a site with no money yet: no drawing has three empty boxes (TL 01:08Z)", () => {
    const zero = (count = 0) => ({ total: "0.00", count });
    const flow: MoneyFlow = {
      inflows: [],
      in_total: "0.00",
      unassigned: "0.00",
      company_below_zero: "0.00",
      spent: "0.00",
      cash_advanced: "0.00",
      company_left: "0.00",
      personal_left: "0.00",
      purses: { company: "0.00", personal: "0.00" },
      balanced: true,
      purse_in: { company: "0.00", personal: "0.00" },
      spent_by_type: { labor: zero(), materials_services: zero(), others: zero() },
      credit_notes: zero(),
      cash_advanced_count: 0,
      company_spent_with_cash: "0.00",
      as_of: "2026-12-09",
    };
    const empty = purse(0, 0, [0, 0], [0, 0], [0, 0]);
    const model = buildMoneyFlow(flow, { company: empty, personal: empty, unassigned: empty });
    expect(model.status).toBe("ok");
    expect(buildFlowBlock(model)).toEqual({ kind: "absent" });
  });

  it("leaves out a type whose amount is 0,00 € even when it has rows (an invoice and its credit note)", () => {
    const model = okModel(VITRY, VITRY_SPENT);
    const nodes = model.nodes;
    if (!nodes) throw new Error("expected node labels");
    const view = ready({
      ...model,
      nodes: { ...nodes, types: nodes.types.map((row) => (row.key === "others" ? { ...row, amount: 0 } : row)) },
    });
    expect(view.where.map((row) => row.key)).toEqual(["labor", "materials_services", "cash_advanced", "company_left"]);
  });

  it("drops the count note of 'Không thuộc quỹ nào' when the server counts no row", () => {
    const model = okModel(VITRY, VITRY_SPENT);
    const view = ready({ ...model, purseSpent: { ...model.purseSpent, unassigned: { amount: 1861.2, count: 0 } } });
    expect(view.purses[2]).toEqual({ key: "unassigned", amount: 1861.2, count: null });
  });

  it("is absent without money_flow, and the error state when the model cannot be printed", () => {
    expect(buildFlowBlock(buildMoneyFlow(null, VITRY_SPENT))).toEqual({ kind: "absent" });
    expect(buildFlowBlock(buildMoneyFlow({ ...VITRY, balanced: false }, VITRY_SPENT))).toEqual({ kind: "error" });
    // An inflow kind the web does not know yet (W4-6: a flagged "Giải ngân" before its row is built).
    const unknown = {
      ...VITRY,
      inflows: [...VITRY.inflows, { source: "releases_not_bank_money", purse: "personal", total: "0.00", count: 0 }],
    } as unknown as MoneyFlow;
    expect(buildFlowBlock(buildMoneyFlow(unknown, VITRY_SPENT))).toEqual({ kind: "error" });
    expect(buildFlowBlock(buildMoneyFlow({ ...VITRY, spent: "94724.31" }, VITRY_SPENT))).toEqual({ kind: "error" });
  });
});
