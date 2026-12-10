/**
 * S3-WEB-19 part 2, refunds at company scope (design/diagrams/diagrams.md):
 * the per-site table is the overview route's `sites[].refunds`, largest
 * first; a non-administrator gets the lanes alone (TL C10); a site the
 * overview could not compute is named as missing; the two waiting figures
 * are never added (§17.2 rule 5).
 */
import { describe, expect, it } from "vitest";
import { buildRefundLanes, type RefundListAnswer } from "@/lib/diagrams/refunds";
import { buildCompanyRefunds, type CompanyOverviewRefunds, type OverviewSite } from "@/lib/diagrams/refunds-company";
import type { RefundableExpense, RefundableSummary } from "@/types/invoice";

// The company figures of the drawing (API :5100, 08/12/2026).
const SUMMARY: RefundableSummary = {
  refundable_amount: 12368.91,
  refunded_total: 2425.32,
  refunded_by_company: 1042.8,
  refunded_by_bank: 1382.52,
  refunded_by_both: 0,
  bank_outstanding: 12029.19,
};

// Flagged items per site (synthetic split of the 25; the figures below are the server's).
const ITEMS_PER_SITE: Record<string, number> = {
  "saint-maur": 8,
  ivry: 4,
  vitry: 5,
  boulogne: 1,
  vincennes: 4,
  fontenay: 1,
  montreuil: 1,
  creteil: 1,
};

function items(): RefundableExpense[] {
  return Object.entries(ITEMS_PER_SITE).flatMap(([site, n]) =>
    Array.from({ length: n }, (_, i) => ({
      id: `${site}-${i}`,
      project_id: site,
      project_name: site,
      invoice_number: `${site}-${i}`,
      recipient_name: "Leroy Merlin",
      issue_date: "2026-11-02",
      total_amount: 10,
      refundable_status: "refundable" as const,
      has_bank_refund: false,
      refunded_by: null,
      attachments: [],
    }))
  );
}

const answer = (list: RefundableExpense[], total = list.length): RefundListAnswer => ({ items: list, total, summary: SUMMARY });
const ALL = answer(items());
const LANES = buildRefundLanes(ALL, answer(items(), 20), answer(items(), 22))!;

function site(id: string, name: string, company: [string, number], bank: [string, number], status: OverviewSite["status"] = "ok"): OverviewSite {
  return {
    id,
    name,
    status,
    refunds: { company_owes: { total: company[0], count: company[1] }, bank_owes: { total: bank[0], count: bank[1] } },
  };
}

// GET /companies/<id>/overview, sorted by name as the route gives it.
const SITES: OverviewSite[] = [
  site("ivry", "27 rue Marat, 94200 Ivry-sur-Seine", ["3367.63", 4], ["3339.31", 4]),
  site("fontenay", "4 allée des Tilleuls, 94120 Fontenay-sous-Bois", ["261.36", 1], ["261.36", 1]),
  site("creteil", "41 avenue du Général Leclerc, 94000 Créteil", ["35.76", 1], ["0.00", 0]),
  site("vincennes", "Appart Vincennes", ["650.88", 2], ["863.64", 3]),
  site("boulogne", "Boulogne – Duplex", ["880.32", 1], ["880.32", 1]),
  site("montreuil", "Montreuil – Boulangerie", ["117.60", 1], ["117.60", 1]),
  site("nanterre", "Nanterre – Studio", ["0.00", 0], ["0.00", 0]),
  site("vitry", "Nhà 5 – Vitry", ["1584.60", 3], ["1977.96", 5]),
  site("saint-maur", "Saint-Maur – Pavillon", ["5470.76", 7], ["4589.00", 7]),
];
const OVERVIEW: CompanyOverviewRefunds = {
  totals: {
    refunds: {
      company_owes: { total: "12368.91", count: 20, site_count: 8 },
      bank_owes: { total: "12029.19", count: 22, site_count: 7 },
    },
  },
  sites: SITES,
};

describe("buildCompanyRefunds (administrator)", () => {
  const c = buildCompanyRefunds(LANES, ALL, OVERVIEW);

  it("keeps the two lanes of the company lists, never added", () => {
    expect(c.lanes.company.waiting).toEqual({ amount: 12368.91, count: 20 });
    expect(c.lanes.bank.waiting).toEqual({ amount: 12029.19, count: 22 });
    expect(JSON.stringify(c)).not.toContain("24398.1");
  });

  it("gives the sites still waiting per lane from the overview: 8 and 7", () => {
    expect(c.companySites).toBe(8);
    expect(c.bankSites).toBe(7);
    expect(c.siteCount).toBe(8);
    expect(c.missingSites).toBe(0);
  });

  it("lists the sites largest first on lane 1, without Nanterre (no flagged item)", () => {
    expect(c.sites!.map((s) => s.id)).toEqual([
      "saint-maur",
      "ivry",
      "vitry",
      "boulogne",
      "vincennes",
      "fontenay",
      "montreuil",
      "creteil",
    ]);
  });

  it("gives each row the server's two figures and the flagged items, refunded ones included", () => {
    const vitry = c.sites!.find((s) => s.id === "vitry")!;
    expect(vitry.company).toEqual({ amount: 1584.6, count: 3 });
    expect(vitry.bank).toEqual({ amount: 1977.96, count: 5 });
    expect(vitry.items).toBe(5);
    const creteil = c.sites!.find((s) => s.id === "creteil")!;
    expect(creteil.bank).toEqual({ amount: 0, count: 0 });
  });

  it("has rows whose columns equal the lane figures to the cent", () => {
    const cents = (lane: "company" | "bank") => c.sites!.reduce((sum, s) => sum + Math.round(s[lane].amount * 100), 0);
    expect(cents("company")).toBe(1236891);
    expect(cents("bank")).toBe(1202919);
    expect(c.sites!.reduce((n, s) => n + s.company.count, 0)).toBe(20);
    expect(c.sites!.reduce((n, s) => n + s.bank.count, 0)).toBe(22);
  });
});

describe("buildCompanyRefunds (other cases)", () => {
  it("gives a non-administrator the lanes alone: no site counts, no table (TL C10)", () => {
    const c = buildCompanyRefunds(LANES, ALL, null);
    expect(c.sites).toBeNull();
    expect(c.companySites).toBeNull();
    expect(c.bankSites).toBeNull();
    expect(c.lanes).toBe(LANES);
  });

  it("does not count items on a cut list, and lists the sites still waiting", () => {
    const cut = answer(items().slice(0, 10), 25);
    const c = buildCompanyRefunds(LANES, cut, OVERVIEW);
    expect(c.siteCount).toBeNull();
    expect(c.sites!.every((s) => s.items === null)).toBe(true);
    expect(c.sites!.map((s) => s.id)).not.toContain("nanterre");
    expect(c.sites).toHaveLength(8);
  });

  it("names a site the overview could not compute, and leaves it out of the table", () => {
    const failed = { ...OVERVIEW, totals: null, sites: [...SITES.slice(0, 8), { ...SITES[8], status: "failed" as const, refunds: null }] };
    const c = buildCompanyRefunds(LANES, ALL, failed);
    expect(c.missingSites).toBe(1);
    expect(c.sites!.map((s) => s.id)).not.toContain("saint-maur");
    expect(c.companySites).toBeNull();
  });
});
