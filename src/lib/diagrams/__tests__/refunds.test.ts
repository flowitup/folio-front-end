/**
 * S3-WEB-19 refunds diagram, the lane builder (po.md §17.7 row 4): the
 * acceptance figures of Nhà 5 – Vitry on the seed of 08/12/2026, and the two
 * waiting figures never added (§17.2 rule 5).
 */
import { describe, expect, it } from "vitest";
import { buildRefundLanes, type RefundListAnswer } from "@/lib/diagrams/refunds";
import type { RefundableExpense, RefundableSummary } from "@/types/invoice";

function item(id: string, issue_date: string, recipient_name: string, total_amount: number, extra: Partial<RefundableExpense> = {}): RefundableExpense {
  return {
    id,
    project_id: "vitry",
    project_name: "Nhà 5 – Vitry",
    invoice_number: `VIT-${id}`,
    recipient_name,
    issue_date,
    total_amount,
    refundable_status: "refundable",
    has_bank_refund: false,
    refunded_by: null,
    attachments: [],
    ...extra,
  };
}

// The five tracked items of Vitry, as GET /billing/materials-expenses answers them.
const VITRY = [
  item("e5", "2026-11-30", "Cedeo", 769.2),
  item("e4", "2026-11-09", "Leroy Merlin", 411.0),
  item("e3", "2026-10-06", "Point P", 132.48, { refundable_status: "refunded", refunded_by: "company" }),
  item("e2", "2026-09-24", "Leroy Merlin", 260.88, { refundable_status: "refunded", refunded_by: "company" }),
  item("e1", "2026-09-03", "Leroy Merlin", 404.4),
];
const SUMMARY: RefundableSummary = {
  refundable_amount: 1584.6,
  refunded_total: 393.36,
  refunded_by_company: 393.36,
  refunded_by_bank: 0,
  refunded_by_both: 0,
  bank_outstanding: 1977.96,
  flagged_total: 1977.96,
  flagged_count: 5,
};
/** A list answer whose summary counts the same rows as the list (the server's two counts agree). */
const answer = (items: RefundableExpense[], total = items.length): RefundListAnswer => ({
  items,
  total,
  summary: { ...SUMMARY, flagged_count: total },
});
const ALL = answer(VITRY);
const COMPANY = answer(VITRY.filter((e) => e.refundable_status !== "refunded"));
const BANK = answer(VITRY);

describe("buildRefundLanes (Vitry, 08/12/2026)", () => {
  const lanes = buildRefundLanes(ALL, COMPANY, BANK)!;

  it("gives the heading from the summary's flagged pair (gate C7): 5 khoản cần hoàn, 1 977,96 €", () => {
    expect(lanes.count).toBe(5);
    expect(lanes.total).toBe(1977.96);
  });

  it("never adds the rows: the heading amount is `flagged_total` even when the loaded rows add up to another figure", () => {
    const lanes = buildRefundLanes({ ...ALL, summary: { ...SUMMARY, flagged_total: 2000 } }, COMPANY, BANK)!;
    expect(lanes.total).toBe(2000);
    expect(lanes.count).toBe(5);
  });

  it("returns null when the summary's flagged_count and the list's own total disagree (TL 00:08Z)", () => {
    expect(buildRefundLanes({ ...ALL, summary: { ...SUMMARY, flagged_count: 6 } }, COMPANY, BANK)).toBeNull();
    expect(buildRefundLanes({ ...answer(VITRY, 205), summary: SUMMARY }, COMPANY, BANK)).toBeNull();
  });

  it("on an older API without the pair: the list's own count and no amount", () => {
    const { flagged_total: _t, flagged_count: _c, ...older } = SUMMARY;
    void _t;
    void _c;
    const lanes = buildRefundLanes({ ...ALL, summary: older }, COMPANY, BANK)!;
    expect(lanes.count).toBe(5);
    expect(lanes.total).toBeNull();
  });

  it("gives lane 1: Chờ 1 584,60 € (3) → Đã hoàn 393,36 € (2)", () => {
    expect(lanes.company.waiting).toEqual({ amount: 1584.6, count: 3 });
    expect(lanes.company.refunded).toEqual({ amount: 393.36, count: 2 });
  });

  it("gives lane 2: Chờ 1 977,96 € (5) → Đã hoàn 0,00 € (0)", () => {
    expect(lanes.bank.waiting).toEqual({ amount: 1977.96, count: 5 });
    expect(lanes.bank.refunded).toEqual({ amount: 0, count: 0 });
  });

  it("gives each item one state per lane, oldest first as drawn", () => {
    expect(lanes.rows.map((r) => [r.id, r.company, r.bank])).toEqual([
      ["e1", "waiting", "waiting"],
      ["e2", "refunded", "waiting"],
      ["e3", "refunded", "waiting"],
      ["e4", "waiting", "waiting"],
      ["e5", "waiting", "waiting"],
    ]);
  });

  it("never carries the sum of the two waiting figures (3 562,56 €)", () => {
    const json = JSON.stringify(lanes);
    expect(json).not.toContain("3562.56");
    expect(json).not.toContain("356256");
  });
});

describe("buildRefundLanes, other cases", () => {
  it("takes membership from the server's channel lists, not from a client rule", () => {
    // Refunded by the bank alone: the company still owes the person (B-126).
    const bankOnly = item("b1", "2026-12-01", "Point P", 100, { refundable_status: "refunded", refunded_by: "bank", has_bank_refund: true });
    const lanes = buildRefundLanes(answer([bankOnly]), answer([bankOnly]), answer([]))!;
    expect(lanes.rows[0]).toMatchObject({ company: "waiting", bank: "refunded" });
  });

  it("marks a lane that does not apply to an item", () => {
    // Paid with company money and tracked for the bank only: nobody to repay.
    const companyMoney = item("c1", "2026-12-02", "Cedeo", 50);
    const lanes = buildRefundLanes(answer([companyMoney]), answer([]), answer([companyMoney]))!;
    expect(lanes.rows[0]).toMatchObject({ company: "none", bank: "waiting" });
  });

  it("keeps the counts and states of a full answer", () => {
    expect(buildRefundLanes(ALL, COMPANY, BANK)!.statesKnown).toBe(true);
  });

  it("on a list cut to one page: the summary's heading pair, no counted Đã hoàn figure, no row state", () => {
    const cut = { ...answer(VITRY, 205), summary: { ...SUMMARY, flagged_total: 40321.07, flagged_count: 205 } };
    const lanes = buildRefundLanes(cut, COMPANY, BANK)!;
    expect(lanes.count).toBe(205);
    expect(lanes.total).toBe(40321.07);
    expect(lanes.statesKnown).toBe(false);
    // The API's amounts and the channel totals stay; the counts made from loaded rows go.
    expect(lanes.company.waiting).toEqual({ amount: 1584.6, count: 3 });
    expect(lanes.company.refunded).toEqual({ amount: 393.36, count: null });
    expect(lanes.bank.waiting).toEqual({ amount: 1977.96, count: 5 });
    expect(lanes.bank.refunded).toEqual({ amount: 0, count: null });
  });

  it("treats a cut channel list the same way (its membership would be partial)", () => {
    const lanes = buildRefundLanes(ALL, COMPANY, answer(VITRY.slice(0, 2), 5))!;
    expect(lanes.total).toBe(1977.96);
    expect(lanes.statesKnown).toBe(false);
    expect(lanes.company.refunded.count).toBeNull();
    expect(lanes.bank.waiting.count).toBe(5);
  });

  it("returns null when the API gives no lane figure (never 0,00 € for an unknown)", () => {
    expect(buildRefundLanes({ ...ALL, summary: null }, COMPANY, BANK)).toBeNull();
    const { bank_outstanding: _omit, ...older } = SUMMARY;
    void _omit;
    expect(buildRefundLanes({ ...ALL, summary: older }, COMPANY, BANK)).toBeNull();
  });
});
