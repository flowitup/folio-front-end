import { describe, expect, it } from "vitest";
import type { SpentByPurse } from "@/lib/api/invoice-api";
import { buildMoneyFlow, buildPendingRefunds, type MoneyFlow } from "@/lib/diagrams/money-flow";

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

/** Vitry, live on :5100 (GET /projects/<id>/invoices, owner): C6 at 23:18Z, the six fields of `a1f1291` + `f6cded4` at 00:41Z. */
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

/** The answer of an API from before `a1f1291`: C6 alone, none of the six fields. */
function withoutSixFields(flow: MoneyFlow): MoneyFlow {
  const copy = { ...flow };
  delete copy.purse_in;
  delete copy.spent_by_type;
  delete copy.credit_notes;
  delete copy.cash_advanced_count;
  delete copy.company_spent_with_cash;
  delete copy.as_of;
  return copy;
}

/** Ivry, the company purse below zero (D3's money-flow-negative-purse drawings); live on :5100 at 00:41Z. */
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

describe("buildMoneyFlow (S3-WEB-19 money flow, gate C6/C8)", () => {
  it("is hidden without money_flow (no project:view_budget, or an API from before C6)", () => {
    expect(buildMoneyFlow(null, VITRY_SPENT)).toEqual({ status: "hidden" });
    expect(buildMoneyFlow(undefined, VITRY_SPENT)).toEqual({ status: "hidden" });
  });

  it("builds nothing to print when the server says the parts do not balance", () => {
    expect(buildMoneyFlow({ ...VITRY, balanced: false }, VITRY_SPENT)).toEqual({ status: "unbalanced" });
  });

  it("prints the inflows in the fixed source order, each the server's own figure and count", () => {
    const model = buildMoneyFlow(VITRY, VITRY_SPENT);
    if (model.status !== "ok") throw new Error(model.status);
    expect(model.inflows).toEqual([
      { key: "client_payments", purse: "company", amount: 93061.68, count: 2 },
      { key: "releases", purse: "personal", amount: 1500, count: 1 },
      { key: "personal_added", purse: "personal", amount: 3684.6, count: null },
    ]);
  });

  it("splits each purse by type from spent_by_purse_and_type and leaves out an empty type", () => {
    const model = buildMoneyFlow(VITRY, VITRY_SPENT);
    if (model.status !== "ok") throw new Error(model.status);
    expect(model.fromCompany).toEqual([
      { key: "labor", amount: 62202.5, count: 41 },
      { key: "materials_services", amount: 25283.4, count: 38 },
      { key: "others", amount: 192.6, count: 4 },
      { key: "cash_advanced", amount: 900, count: null },
      { key: "company_left", amount: 4483.18, count: null },
    ]);
    expect(model.fromPersonal.map((r) => r.key)).toEqual(["labor", "materials_services"]);
    expect(model.unassigned).toEqual([{ key: "materials_services", amount: 1861.2, count: 6 }]);
    expect(model.companyBelowZero).toBeNull();
    expect(model.picture).toBe(true);
  });

  it("gives the identity line as the server's parts, zero parts left out (Vitry)", () => {
    const model = buildMoneyFlow(VITRY, VITRY_SPENT);
    if (model.status !== "ok") throw new Error(model.status);
    expect(model.identity.left.map((p) => [p.key, p.amount])).toEqual([
      ["in_total", 98246.28],
      ["unassigned", 1861.2],
    ]);
    expect(model.identity.right.map((p) => [p.key, p.amount])).toEqual([
      ["spent", 94724.3],
      ["cash_advanced", 900],
      ["company_left", 4483.18],
    ]);
  });

  it("draws no ribbon while the company purse is below zero and puts the amount on the left (C8, Ivry)", () => {
    const model = buildMoneyFlow(IVRY, IVRY_SPENT);
    if (model.status !== "ok") throw new Error(model.status);
    expect(model.picture).toBe(false);
    expect(model.companyBelowZero).toBe(53878.77);
    expect(model.fromCompany.map((r) => r.key)).toEqual(["labor", "materials_services", "others"]);
    expect(model.identity.left.map((p) => p.key)).toEqual(["in_total", "unassigned", "company_below_zero"]);
    expect(model.identity.right.map((p) => p.key)).toEqual(["spent"]);
    expect(model.inflows.map((r) => r.key)).toEqual(["releases", "bank_refunds", "personal_added"]);
  });

  it("gives the error state for an inflow kind the web does not know, never a dropped row (TL 23:15Z)", () => {
    const flow: MoneyFlow = {
      ...VITRY,
      inflows: [
        ...VITRY.inflows,
        { source: "releases_not_bank_money" as never, purse: "personal", total: "1500.00", count: 1 },
      ],
    };
    expect(buildMoneyFlow(flow, VITRY_SPENT)).toEqual({ status: "invalid" });
  });

  it("gives the error state for a missing or unreadable amount, never a silent 0 (gate C13)", () => {
    expect(buildMoneyFlow({ ...VITRY, spent: null as never }, VITRY_SPENT)).toEqual({ status: "invalid" });
    expect(buildMoneyFlow({ ...VITRY, in_total: "abc" }, VITRY_SPENT)).toEqual({ status: "invalid" });
    const badRow: MoneyFlow = { ...VITRY, inflows: [{ ...VITRY.inflows[1], total: "" }] };
    expect(buildMoneyFlow(badRow, VITRY_SPENT)).toEqual({ status: "invalid" });
    expect(buildMoneyFlow(VITRY, undefined)).toEqual({ status: "invalid" });
    const noCell = { ...VITRY_SPENT, personal: { ...VITRY_SPENT.personal, by_type: { labor: { total: 1, count: 1 } } } };
    expect(buildMoneyFlow(VITRY, noCell as never)).toEqual({ status: "invalid" });
  });

  it("gives the error state when the inflow rows do not add up to in_total, by one cent (TL 00:00Z, never printed)", () => {
    const rows = VITRY.inflows.map((row) => (row.source === "releases" ? { ...row, total: "1500.01" } : row));
    expect(buildMoneyFlow({ ...VITRY, inflows: rows }, VITRY_SPENT)).toEqual({ status: "invalid" });
    // The same cent on in_total too: the rows agree again, but the identity no longer does.
    expect(buildMoneyFlow({ ...VITRY, inflows: rows, in_total: "98246.29" }, VITRY_SPENT)).toEqual({ status: "invalid" });
  });

  it("gives the error state when the two sides of the identity line differ by one cent (TL 00:00Z)", () => {
    expect(buildMoneyFlow({ ...VITRY, company_left: "4483.19" }, VITRY_SPENT)).toEqual({ status: "invalid" });
    expect(buildMoneyFlow({ ...IVRY, company_below_zero: "53878.76" }, IVRY_SPENT)).toEqual({ status: "invalid" });
    expect(buildMoneyFlow(VITRY, VITRY_SPENT).status).toBe("ok");
    expect(buildMoneyFlow(IVRY, IVRY_SPENT).status).toBe("ok");
  });
  it("reads the picture's node labels and block 3's sums from the six fields, each one field (Vitry, live)", () => {
    const model = buildMoneyFlow(VITRY, VITRY_SPENT);
    if (model.status !== "ok") throw new Error(model.status);
    expect(model.nodes).toEqual({
      purseIn: { company: 93061.68, personal: 5184.6 },
      types: [
        { key: "labor", amount: 65802.5, count: 42 },
        { key: "materials_services", amount: 28729.2, count: 47 },
        { key: "others", amount: 192.6, count: 4 },
      ],
      creditNotes: { amount: -94.8, count: 1 },
      cashAdvancedCount: 2,
    });
    expect(model.companySpentWithCash).toBe(88578.5);
    expect(model.cashAdvanced).toBe(900);
    expect(model.purseSpent).toEqual({
      company: { amount: 87678.5, count: 83 },
      personal: { amount: 5184.6, count: 4 },
      unassigned: { amount: 1861.2, count: 6 },
    });
    expect(model.asOf).toBe("2026-12-09");
    expect(model.typesAddUp).toBe(true);
    expect(model.picture).toBe(true);
  });

  it("reads the six fields on a site whose company purse is below zero, and still draws no picture (Ivry, C8)", () => {
    const model = buildMoneyFlow(IVRY, IVRY_SPENT);
    if (model.status !== "ok") throw new Error(model.status);
    expect(model.nodes?.purseIn).toEqual({ company: 33600, personal: 6245.13 });
    expect(model.nodes?.cashAdvancedCount).toBe(0);
    expect(model.companySpentWithCash).toBe(87478.77);
    expect(model.picture).toBe(false);
    expect(model.companyBelowZero).toBe(53878.77);
  });

  it("an API from before the six fields: no node labels, no picture, the table stays whole (not the error state)", () => {
    const model = buildMoneyFlow(withoutSixFields(VITRY), VITRY_SPENT);
    if (model.status !== "ok") throw new Error(model.status);
    expect(model.nodes).toBeNull();
    expect(model.companySpentWithCash).toBeNull();
    expect(model.asOf).toBeNull();
    expect(model.typesAddUp).toBeNull();
    expect(model.picture).toBe(false);
    expect(model.companyBelowZero).toBeNull();
    expect(model.inflows).toHaveLength(3);
    expect(model.identity.right.map((p) => p.key)).toEqual(["spent", "cash_advanced", "company_left"]);
  });

  it("gives the error state when one of the four node fields is missing beside the others", () => {
    const flow = { ...VITRY };
    delete flow.credit_notes;
    expect(buildMoneyFlow(flow, VITRY_SPENT)).toEqual({ status: "invalid" });
  });

  it("checks purse_in against the inflow rows of its purse, to the cent", () => {
    expect(buildMoneyFlow({ ...VITRY, purse_in: { company: "93061.69", personal: "5184.60" } }, VITRY_SPENT)).toEqual({
      status: "invalid",
    });
    expect(buildMoneyFlow({ ...VITRY, purse_in: { company: "93061.68", personal: "5184.59" } }, VITRY_SPENT)).toEqual({
      status: "invalid",
    });
    expect(buildMoneyFlow({ ...VITRY, purse_in: { company: "93061.68", personal: "x" } }, VITRY_SPENT)).toEqual({
      status: "invalid",
    });
  });

  it("checks each type of spent_by_type against its three cells, in cents and in counts", () => {
    const types = VITRY.spent_by_type as NonNullable<MoneyFlow["spent_by_type"]>;
    const oneCent = { ...types, labor: { total: "65802.51", count: 42 } };
    expect(buildMoneyFlow({ ...VITRY, spent_by_type: oneCent }, VITRY_SPENT)).toEqual({ status: "invalid" });
    const oneCount = { ...types, materials_services: { total: "28729.20", count: 46 } };
    expect(buildMoneyFlow({ ...VITRY, spent_by_type: oneCount }, VITRY_SPENT)).toEqual({ status: "invalid" });
  });

  it("checks credit_notes against the three purses' notes, in cents and in counts", () => {
    expect(buildMoneyFlow({ ...VITRY, credit_notes: { total: "-94.81", count: 1 } }, VITRY_SPENT)).toEqual({
      status: "invalid",
    });
    expect(buildMoneyFlow({ ...VITRY, credit_notes: { total: "-94.80", count: 2 } }, VITRY_SPENT)).toEqual({
      status: "invalid",
    });
  });

  it("checks cash_advanced_count against cash_advanced: 0 exactly when the amount is 0,00", () => {
    expect(buildMoneyFlow({ ...VITRY, cash_advanced_count: 0 }, VITRY_SPENT)).toEqual({ status: "invalid" });
    expect(buildMoneyFlow({ ...IVRY, cash_advanced_count: 1 }, IVRY_SPENT)).toEqual({ status: "invalid" });
    expect(buildMoneyFlow({ ...VITRY, cash_advanced_count: 1.5 }, VITRY_SPENT)).toEqual({ status: "invalid" });
  });

  it("checks company_spent_with_cash against its two parts, to the cent; absent, the model has none", () => {
    expect(buildMoneyFlow({ ...VITRY, company_spent_with_cash: "88578.51" }, VITRY_SPENT)).toEqual({
      status: "invalid",
    });
    const flow = { ...VITRY };
    delete flow.company_spent_with_cash;
    const model = buildMoneyFlow(flow, VITRY_SPENT);
    if (model.status !== "ok") throw new Error(model.status);
    expect(model.companySpentWithCash).toBeNull();
    expect(model.picture).toBe(true);
  });

  it("keeps the server's day only when it reads YYYY-MM-DD; otherwise none, and the page takes the Paris day", () => {
    for (const asOf of [undefined, null, "09/12/2026", "2026-12-09T00:00:00Z"]) {
      const model = buildMoneyFlow({ ...VITRY, as_of: asOf }, VITRY_SPENT);
      if (model.status !== "ok") throw new Error(model.status);
      expect(model.asOf).toBeNull();
    }
  });

  it("draws no picture, without the error state, when the types do not add up to spent (a purse floored at 0,00; TL 00:12Z)", () => {
    // The unassigned purse holds only a credit note: its cell is −94,80 €, its total is floored at 0,00 €.
    const flow: MoneyFlow = {
      ...VITRY,
      unassigned: "0.00",
      spent: "92863.10",
      spent_by_type: {
        labor: { total: "65802.50", count: 42 },
        materials_services: { total: "26773.20", count: 42 },
        others: { total: "192.60", count: 4 },
      },
    };
    const spent = { ...VITRY_SPENT, unassigned: purse(0, 1, [0, 0], [-94.8, 1], [0, 0], [-94.8, 1]) };
    const model = buildMoneyFlow(flow, spent);
    if (model.status !== "ok") throw new Error(model.status);
    expect(model.typesAddUp).toBe(false);
    expect(model.picture).toBe(false);
    expect(model.companyBelowZero).toBeNull();
    expect(model.nodes?.types.map((row) => row.amount)).toEqual([65802.5, 26773.2, 192.6]);
  });

  it("draws no picture, without the error state, when one type is below zero though the types add up to spent", () => {
    const flow: MoneyFlow = {
      ...VITRY,
      spent_by_type: {
        labor: { total: "66005.10", count: 42 },
        materials_services: { total: "28729.20", count: 47 },
        others: { total: "-10.00", count: 1 },
      },
    };
    const spent = { ...VITRY_SPENT, company: purse(87678.5, 80, [62405.1, 41], [25283.4, 38], [-10, 1]) };
    const model = buildMoneyFlow(flow, spent);
    if (model.status !== "ok") throw new Error(model.status);
    expect(model.typesAddUp).toBe(false);
    expect(model.picture).toBe(false);
  });

  it("reads every count as a whole number of zero or more: 2.5 or −1 gives the error state (TL 00:50Z)", () => {
    for (const bad of [2.5, -1]) {
      // A type cell of a purse (an API without the node fields, so no other sum catches it).
      const company = purse(87678.5, 83, [62202.5, 41], [25283.4, 38], [192.6, 4]);
      company.by_type.labor.count = bad;
      expect(buildMoneyFlow(withoutSixFields(VITRY), { ...VITRY_SPENT, company })).toEqual({ status: "invalid" });
      // An inflow row.
      const inflows = VITRY.inflows.map((row) => (row.source === "releases" ? { ...row, count: bad } : row));
      expect(buildMoneyFlow({ ...VITRY, inflows }, VITRY_SPENT)).toEqual({ status: "invalid" });
      // A purse's credit notes, though the three counts still add up to the served one.
      const spent = {
        ...VITRY_SPENT,
        personal: { ...VITRY_SPENT.personal, credit_notes: { total: 0, count: 1 - bad } },
        unassigned: { ...VITRY_SPENT.unassigned, credit_notes: { total: -94.8, count: bad } },
      };
      expect(buildMoneyFlow(VITRY, spent)).toEqual({ status: "invalid" });
    }
  });
});

describe("buildPendingRefunds (the two Chờ hoàn tiền rows)", () => {
  const SUMMARY = { refundable_amount: 1200, refundable_count: 3, bank_outstanding: 273, bank_outstanding_count: 1 };

  it("reads the two rows, each with its own count", () => {
    expect(buildPendingRefunds(SUMMARY as never)).toEqual({
      company: { amount: 1200, count: 3 },
      bank: { amount: 273, count: 1 },
    });
  });

  it("prints no rows when a count is not a whole number of zero or more (TL 00:50Z)", () => {
    for (const bad of [2.5, -1]) {
      expect(buildPendingRefunds({ ...SUMMARY, refundable_count: bad } as never)).toBeNull();
      expect(buildPendingRefunds({ ...SUMMARY, bank_outstanding_count: bad } as never)).toBeNull();
    }
  });
});
