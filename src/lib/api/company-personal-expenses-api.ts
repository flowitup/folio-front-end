import { api } from "@/lib/api/http";

/**
 * `GET /companies/<id>/personal-expenses` (S5-BE-1): every expense of the
 * company that was paid with personal money and not reimbursed by the company,
 * grouped by site. Company administrators get 200, anyone else 403. Amounts
 * are strings with two decimals. `total` equals the tile "Chi bằng tiền cá
 * nhân" of the company page; a site without such an expense is absent.
 */
export interface CompanyPersonalExpense {
  id: string;
  invoice_number: string | null;
  type: string;
  /** "YYYY-MM-DD". */
  issue_date: string | null;
  recipient_name: string | null;
  payment_method_label: string | null;
  refundable_status: string | null;
  refunded_by: string | null;
  amount: string;
}

export interface CompanyPersonalExpenseSite {
  id: string;
  name: string;
  total: string;
  count: number;
  expenses: CompanyPersonalExpense[];
}

export interface CompanyPersonalExpensesResponse {
  company_id: string;
  total: string;
  count: number;
  sites: CompanyPersonalExpenseSite[];
}

export function fetchCompanyPersonalExpenses(companyId: string): Promise<CompanyPersonalExpensesResponse> {
  return api.get<CompanyPersonalExpensesResponse>(`/companies/${encodeURIComponent(companyId)}/personal-expenses`);
}
