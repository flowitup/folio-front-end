import { api } from "@/lib/api/http";

/**
 * `GET /companies/<id>/overview` (S3-BE-11, sprint-4/dev/backend.md): the
 * company page "Tổng quan công ty" in one answer. Company administrators get
 * 200, a manager 403. Amounts are strings with two decimals ("451572.99").
 * `totals` is null while any site failed (named in `failed_sites`); the route
 * answers 503 when no site at all can be computed.
 */
export type OverviewMoney = string;

/** One row of "Thợ chờ lương nhiều nhất": largest first, then name, then key. */
export interface OverviewOwedWorker {
  key: string;
  name: string;
  /** Ids of `sites[]` where he is still owed, in that order. */
  site_ids: string[];
  /** "YYYY-MM", oldest first. */
  months: string[];
  amount: OverviewMoney;
}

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
  labor_unpaid: {
    total: OverviewMoney;
    by_month: { month: string; amount: OverviewMoney }[];
    /** Every worker still owed (S3-BE-11, back end `7928779`), and their count. */
    worker_count?: number;
    workers?: OverviewOwedWorker[];
  };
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

/** A site the server could not read (also in `sites` as `status: "failed"`). */
export interface CompanyOverviewFailedSite {
  id: string;
  name: string;
}

/** A site with its figures (overview.py `_site_row`). */
export interface CompanyOverviewSiteRow {
  id: string;
  name: string;
  status: "ok";
  /** total, remaining and used_pct are null for a site without a budget (W3-1b). */
  budget: { total: OverviewMoney | null; spent: OverviewMoney; remaining: OverviewMoney | null; used_pct: number | null };
  personal_spent: OverviewMoney;
  labor_unpaid: { total: OverviewMoney; by_month: { month: string; amount: OverviewMoney }[] };
  client_owed: { overdue: OverviewCounted & { max_days: number | null }; not_due: OverviewCounted; all: OverviewCounted };
  refunds: { company_owes: OverviewCounted; bank_owes: OverviewCounted };
  purses: { company: OverviewMoney; personal: OverviewMoney };
}

/** A site the server could not read: its name, no figure, never zero (overview.py `_failed_row`). */
export interface CompanyOverviewFailedRow {
  id: string;
  name: string;
  status: "failed";
  budget: null;
  personal_spent: null;
  labor_unpaid: null;
  client_owed: null;
  refunds: null;
  purses: null;
}

export interface CompanyOverviewResponse {
  company_id: string;
  as_of: string;
  site_count: number;
  failed_sites: CompanyOverviewFailedSite[];
  /** null while a site is missing: no total anywhere. */
  totals: CompanyOverviewTotals | null;
  /** Every site, the failed ones included. The model still reads each field as unknown. */
  sites: (CompanyOverviewSiteRow | CompanyOverviewFailedRow)[];
}

export const getCompanyOverview = (companyId: string): Promise<CompanyOverviewResponse> =>
  api.get<CompanyOverviewResponse>(`/companies/${encodeURIComponent(companyId)}/overview`);

/**
 * `GET /companies/<id>/labor-days?month=YYYY-MM`: who worked on which site, on
 * which days (validated days). Company administrators only. A person with
 * rows on several sites is one entry.
 */
export interface CompanyLaborDay {
  /** "YYYY-MM-DD". */
  date: string;
  /** "full" | "half" | "overtime" | null (a supplement-only day). */
  shift: string | null;
  supplement_hours: number;
}

export interface CompanyLaborDaysSite {
  site_id: string;
  site_name: string;
  day_count: number;
  days: CompanyLaborDay[];
}

export interface CompanyLaborDaysPerson {
  key: string;
  name: string;
  day_count: number;
  sites: CompanyLaborDaysSite[];
}

export interface CompanyLaborDaysResponse {
  company_id: string;
  month: string;
  start: string;
  end: string;
  people: CompanyLaborDaysPerson[];
}

export const getCompanyLaborDays = (companyId: string, month: string): Promise<CompanyLaborDaysResponse> =>
  api.get<CompanyLaborDaysResponse>(`/companies/${encodeURIComponent(companyId)}/labor-days?month=${encodeURIComponent(month)}`);
