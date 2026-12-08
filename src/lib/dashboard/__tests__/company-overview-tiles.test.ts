/**
 * S3-WEB-17 option A, tiles of "Tổng quan công ty" from `GET /companies/<id>/overview`.
 * Figures: Xây Dựng Minh An, 9 sites, 08/12/2026 (sprint-4/dev/backend.md, D1 company-overview.md).
 */
import { describe, it, expect } from "vitest";
import { companyTiles, fundSideText, overviewCents } from "@/lib/dashboard/company-overview";

const totals = {
  site_count: 9,
  budget: { total: "1061000.00", spent: "609427.01", spent_on_budgeted: "609427.01", remaining: "451572.99", used_pct: 57.44, site_count: 9, budgeted_site_count: 9 },
  personal_spent: { total: "20511.41", site_count: 8 },
  labor_unpaid: { total: "98175.00", by_month: [{ month: "2026-11", amount: "60810.00" }, { month: "2026-12", amount: "37365.00" }] },
  client_owed: { overdue: { count: 2, total: "66800.00" }, not_due: { count: 2, total: "85187.49" }, all: { count: 4, total: "151987.49" } },
  refunds: { company_owes: { total: "12368.91", count: 20, site_count: 8 }, bank_owes: { total: "12029.19", count: 22, site_count: 7 } },
  fund_balances: {
    company_purse: { above_zero: { total: "64375.53", site_count: 5 }, below_zero: { total: "-94906.68", site_count: 4 } },
    personal_purse: { above_zero: { total: "2039.68", site_count: 1 }, below_zero: { total: "-15168.57", site_count: 7 } },
  },
};
const answer = { company_id: "c-1", as_of: "2026-12-08", site_count: 9, failed_sites: [], totals, sites: [] };

describe("overviewCents", () => {
  it("reads the server's two-decimal strings exactly", () => {
    expect(overviewCents("451572.99")).toBe(45157299);
    expect(overviewCents("-94906.68")).toBe(-9490668);
    expect(overviewCents("0.00")).toBe(0);
  });
  it.each([[451572.99], ["451572.9"], ["451 572,99"], [""], [null], [undefined]])("%j is unreadable", (v) => {
    expect(overviewCents(v)).toBeNull();
  });
});

describe("companyTiles (S3-WEB-17 tiles)", () => {
  it("the seed company: hero, Q1 sides, wages by month, client owed, two refund rows", () => {
    const m = companyTiles(answer);
    expect(m.status).toBe("ready");
    if (m.status !== "ready") return;
    const t = m.tiles;
    expect(t.hero.remaining.text).toBe("451572.99");
    expect(t.hero.sites).toBe(9);
    expect([t.hero.personal.text, t.hero.personalSites]).toEqual(["20511.41", 8]);
    expect(t.funds.company.above).toEqual({ amount: { text: "64375.53", cents: 6437553 }, sites: 5 });
    expect(t.funds.company.below?.sites).toBe(4);
    expect(t.funds.personal.above?.sites).toBe(1);
    expect(t.funds.personal.below?.amount.text).toBe("-15168.57");
    expect(t.labor.months.map((x) => [x.month, x.amount.text])).toEqual([["2026-11", "60810.00"], ["2026-12", "37365.00"]]);
    expect(t.labor.total.text).toBe("98175.00");
    expect([t.clientOwed.overdue.count, t.clientOwed.overdue.text, t.clientOwed.notDue.text, t.clientOwed.total.text]).toEqual([2, "66800.00", "85187.49", "151987.49"]);
    expect([t.refunds.company.text, t.refunds.company.count, t.refunds.company.sites]).toEqual(["12368.91", 20, 8]);
    expect([t.refunds.bank.text, t.refunds.bank.count, t.refunds.bank.sites]).toEqual(["12029.19", 22, 7]);
  });

  it("never carries a net of the purses nor one sum of the two refund rows", () => {
    const json = JSON.stringify(companyTiles(answer));
    for (const never of ["-30531.15", "-13128.89", "-43660.04", "24398.10"]) expect(json).not.toContain(never);
  });

  it("Q1 writes +64 375,53 € (U+002B) above zero and −94 906,68 € (U+2212) below", () => {
    const m = companyTiles(answer);
    if (m.status !== "ready") throw new Error("not ready");
    const above = fundSideText(m.tiles.funds.company.above!, "above");
    const below = fundSideText(m.tiles.funds.company.below!, "below");
    expect(above.replace(/\s/g, " ")).toBe("+64 375,53 €".replace(/\s/g, " "));
    expect(above.charCodeAt(0)).toBe(0x2b);
    expect(below.charCodeAt(0)).toBe(0x2212);
    expect(below.replace(/[\s−]/g, "")).toBe("94906,68€");
  });

  it("a purse side on no site is in neither group (a 0,00 € purse is not counted)", () => {
    const m = companyTiles({
      ...answer,
      totals: { ...totals, fund_balances: { ...totals.fund_balances, personal_purse: { above_zero: { total: "0.00", site_count: 0 }, below_zero: { total: "-321.20", site_count: 1 } } } },
    });
    if (m.status !== "ready") throw new Error("not ready");
    expect(m.tiles.funds.personal.above).toBeNull();
    expect(m.tiles.funds.personal.below?.sites).toBe(1);
  });

  it("a failed site: no total anywhere, 'Chưa đủ số: thiếu N công trình'", () => {
    expect(companyTiles({ ...answer, failed_sites: [{ id: "s-9" }], totals: null })).toEqual({ status: "partial", missing: 1 });
  });

  it.each([
    ["totals null without a failed site", { ...answer, totals: null }],
    ["an amount as a number", { ...answer, totals: { ...totals, personal_spent: { total: 20511.41, site_count: 8 } } }],
    ["months that do not give Cộng", { ...answer, totals: { ...totals, labor_unpaid: { ...totals.labor_unpaid, total: "98175.01" } } }],
    ["overdue + not due ≠ all", { ...answer, totals: { ...totals, client_owed: { ...totals.client_owed, all: { count: 4, total: "151987.50" } } } }],
    ["budget − spent ≠ remaining", { ...answer, totals: { ...totals, budget: { ...totals.budget, remaining: "451573.00" } } }],
    ["a below-zero side above zero", { ...answer, totals: { ...totals, fund_balances: { ...totals.fund_balances, company_purse: { above_zero: totals.fund_balances.company_purse.above_zero, below_zero: { total: "94906.68", site_count: 4 } } } } }],
    ["a refund row without its site count", { ...answer, totals: { ...totals, refunds: { ...totals.refunds, bank_owes: { total: "12029.19", count: 22 } } } }],
    ["not an object", "oops"],
  ])("%s: error, never a guessed tile", (_case, value) => {
    expect(companyTiles(value)).toEqual({ status: "error" });
  });
});
