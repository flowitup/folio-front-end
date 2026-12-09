import { api } from "@/lib/api/http";

/**
 * `GET /companies/<id>/overview` (S3-BE-11, sprint-4/dev/backend.md): the
 * company page "Tổng quan công ty" in one answer. Company administrators get
 * 200, a manager 403. Amounts are strings with two decimals ("451572.99").
 * `totals` is null while any site failed (named in `failed_sites`); the route
 * answers 503 when no site at all can be computed.
 */
export type OverviewMoney = string;

export interface OverviewCounted {
  count: number;
  total: OverviewMoney;
}

export interface OverviewFundSide {
  total: OverviewMoney;
  site_count: number;
}

export interface CompanyOverviewTotals {
  site_count: number;
  budget: {
    total: OverviewMoney;
    spent: OverviewMoney;
    spent_on_budgeted: OverviewMoney;
    remaining: OverviewMoney;
    /** null when no site has a budget (W3-1c). */
    used_pct: number | null;
    site_count: number;
    budgeted_site_count: number;
  };
  personal_spent: { total: OverviewMoney; site_count: number };
  labor_unpaid: { total: OverviewMoney; by_month: { month: string; amount: OverviewMoney }[] };
  client_owed: { overdue: OverviewCounted; not_due: OverviewCounted; all: OverviewCounted };
  refunds: {
    company_owes: OverviewCounted & { site_count: number };
    bank_owes: OverviewCounted & { site_count: number };
  };
  fund_balances: {
    company_purse: { above_zero: OverviewFundSide; below_zero: OverviewFundSide };
    personal_purse: { above_zero: OverviewFundSide; below_zero: OverviewFundSide };
  };
  documents?: Record<string, OverviewCounted>;
}

export interface CompanyOverviewResponse {
  company_id: string;
  as_of: string;
  site_count: number;
  failed_sites: unknown[];
  totals: CompanyOverviewTotals | null;
  /** One row per site; typed with the table (S3-WEB-17, next part). */
  sites: unknown[];
}

export const getCompanyOverview = (companyId: string): Promise<CompanyOverviewResponse> =>
  api.get<CompanyOverviewResponse>(`/companies/${encodeURIComponent(companyId)}/overview`);
