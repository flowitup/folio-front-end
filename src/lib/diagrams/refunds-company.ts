/**
 * S3-WEB-19 part 2, "Hoàn tiền: hai đường riêng" at company scope
 * (design/diagrams/diagrams.md, gate changes PO 3a, J3 DG-1, TL C10).
 *
 * The two lanes are the company-wide lists' own figures (`buildRefundLanes`
 * on GET /billing/materials-expenses?refundable=true without a site, with and
 * without `channel=company|bank`). The company page adds:
 * - per lane, the number of sites still waiting: the overview route's
 *   `totals.refunds.{company_owes,bank_owes}.site_count`;
 * - the table "Theo công trình", one row per site: the overview's
 *   `sites[].refunds` (the server's per-site figures, never sums made here),
 *   and the site's flagged items, refunded ones included (J3 DG-1), counted
 *   on the company list when it is not cut.
 *
 * The overview route answers 403 to a non-administrator (TL C10): he gets the
 * lanes alone, without site counts and without the table. A site the overview
 * could not compute hides every figure: "Chưa đủ số: thiếu N công trình".
 * Nothing here adds the two waiting figures (§17.2 rule 5).
 */
import type { RefundLanes, RefundListAnswer } from "@/lib/diagrams/refunds";

/** Amounts of the overview route are decimal strings ("12368.91"). */
export interface OverviewLaneFigure {
  total: string;
  count: number;
  site_count?: number;
}

export interface OverviewSite {
  id: string;
  name: string;
  status: "ok" | "failed";
  refunds?: { company_owes: OverviewLaneFigure; bank_owes: OverviewLaneFigure } | null;
}

/** The part of GET /companies/<id>/overview this diagram reads. */
export interface CompanyOverviewRefunds {
  totals: { refunds: { company_owes: OverviewLaneFigure; bank_owes: OverviewLaneFigure } } | null;
  sites: OverviewSite[];
}

export interface SiteLaneFigure {
  /** Euros. */
  amount: number;
  count: number;
}

export interface CompanySiteRow {
  id: string;
  name: string;
  /** Items flagged on the site, refunded ones included; null while the company list is cut. */
  items: number | null;
  /** Count 0: the site no longer waits on this lane ("không còn chờ"). */
  company: SiteLaneFigure;
  bank: SiteLaneFigure;
}

export interface CompanyRefunds {
  lanes: RefundLanes;
  /** Sites with at least one flagged item; null while the company list is cut. */
  siteCount: number | null;
  /** Sites still waiting on each lane; null without the overview (non-administrator). */
  companySites: number | null;
  bankSites: number | null;
  /** Null without the overview (non-administrator, TL C10): no table. */
  sites: CompanySiteRow[] | null;
  /** Sites the overview could not compute; above 0, no figure is shown. */
  missingSites: number;
}

function euros(value: string): number {
  return Math.round(Number.parseFloat(value) * 100) / 100;
}

function siteFigure(f: OverviewLaneFigure): SiteLaneFigure {
  return { amount: euros(f.total), count: f.count };
}

export function buildCompanyRefunds(
  lanes: RefundLanes,
  all: RefundListAnswer,
  overview: CompanyOverviewRefunds | null
): CompanyRefunds {
  const listComplete = all.items.length >= all.total;
  const itemsBySite = new Map<string, number>();
  for (const e of all.items) itemsBySite.set(e.project_id, (itemsBySite.get(e.project_id) ?? 0) + 1);

  if (!overview) {
    return {
      lanes,
      siteCount: listComplete ? itemsBySite.size : null,
      companySites: null,
      bankSites: null,
      sites: null,
      missingSites: 0,
    };
  }

  const missingSites = overview.sites.filter((s) => s.status !== "ok").length;
  const rows: CompanySiteRow[] = [];
  for (const s of overview.sites) {
    if (s.status !== "ok" || !s.refunds) continue;
    const items = listComplete ? itemsBySite.get(s.id) ?? 0 : null;
    const company = siteFigure(s.refunds.company_owes);
    const bank = siteFigure(s.refunds.bank_owes);
    // A site with no flagged item is not listed (Nanterre in the drawing).
    const listed = items === null ? company.count > 0 || bank.count > 0 : items > 0;
    if (listed) rows.push({ id: s.id, name: s.name, items, company, bank });
  }
  // Largest first, as drawn: lane 1, then lane 2, then the name.
  rows.sort(
    (a, b) => b.company.amount - a.company.amount || b.bank.amount - a.bank.amount || a.name.localeCompare(b.name, "vi")
  );

  const totals = overview.totals?.refunds ?? null;
  return {
    lanes,
    siteCount: listComplete ? itemsBySite.size : null,
    companySites: totals?.company_owes.site_count ?? null,
    bankSites: totals?.bank_owes.site_count ?? null,
    sites: rows,
    missingSites,
  };
}
