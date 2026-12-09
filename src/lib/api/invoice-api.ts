import { api, ApiError, getCsrfHeader } from "@/lib/api/http";
import { retryAfterOfResponse } from "@/lib/api/rate-limit";
import { env } from "@/lib/config/env";
import { parseFilenameFromContentDisposition } from "@/lib/api/_helpers/content-disposition";
import { fetchWithRefresh, refreshAccessTokenViaCookie } from "@/lib/api/refresh";
import type {
  Invoice,
  CreateInvoicePayload,
  UpdateInvoicePayload,
  InvoiceAttachment,
  InvoiceExportFormat,
  InvoiceExportRange,
  InvoiceExportTypeFilter,
} from "@/types/invoice";
import type { MoneyFlow } from "@/lib/diagrams/money-flow";

/**
 * One purse of the invoice list's `spent_by_purse_and_type` (S3-BE-11, back
 * end `cf816d4`): what it spent and how many expenses, split by type, with
 * the credit notes already netted in; the server floors each total at 0.
 */
export interface SpentByPurse {
  total: number;
  count: number;
  by_type: Record<"labor" | "materials_services" | "others", { total: number; count: number }>;
  credit_notes: { total: number; count: number };
}

export interface InvoiceListResponse {
  invoices: Invoice[];
  total: number;
  funds_released_total: number;
  /**
   * Portion of funds_released_total paid via company-flagged (or unflagged/no-method)
   * payment methods. Optional: absent on an old BE build during a FE-deploys-first
   * window, when page.tsx falls back to `?? 0`.
   */
  funds_released_company_total?: number;
  /**
   * Portion of funds_released_total paid via personal-flagged payment methods.
   * Optional: same FE-before-BE deploy-ordering caveat as funds_released_company_total.
   */
  funds_released_personal_total?: number;
  /** Total amount spent directly by the company (via company-flagged payment methods) across this project. */
  company_spent_total: number;
  /**
   * Total amount spent personally (via personal-flagged payment methods) across this
   * project. Optional: same FE-before-BE deploy-ordering caveat as the split fields above.
   */
  personal_spent_total?: number;
  /**
   * Company money handed to a person (released_funds rows flagged is_cash_advance).
   * Kept OUT of the funds_released_* totals and of company_spent_total by the backend;
   * the company purse card adds it to its spend. Optional: same FE-before-BE
   * deploy-ordering caveat as the split fields above.
   */
  company_cash_advanced_total?: number;
  /**
   * Bank rule A (S3-BE-6 contract, dev/backend.md). "Chưa giải ngân" =
   * project.budget − bank_credit_drawn_total. Absent on an API from before
   * the tick; all 0 for a caller without project:view_budget.
   */
  bank_credit_drawn_total?: number;
  bank_credit_drawn_count?: number;
  bank_credit_manual_total?: number;
  bank_credit_manual_count?: number;
  bank_credit_bank_refund_total?: number;
  bank_credit_bank_refund_count?: number;
  /** Every client payment, ticked or not: "Khách đã trả (hóa đơn)". */
  bank_credit_client_payments_total?: number;
  bank_credit_client_payments_count?: number;
  /** The ticked client payments: "· ngân hàng đã hoàn {amount}". */
  bank_credit_client_payments_refunded_total?: number;
  bank_credit_client_payments_refunded_count?: number;
  /**
   * Flag "Không phải tiền NH" (dev/bank-flag-contract.md §7). The manual rows
   * not flagged (the "Giải ngân" part of the drawn total) and the flagged ones,
   * not deducted from "Chưa giải ngân". `bank_credit_manual_total` keeps every
   * manual row. Absent on an API from before the flag.
   */
  bank_credit_manual_drawn_total?: number;
  bank_credit_manual_drawn_count?: number;
  bank_credit_manual_not_bank_total?: number;
  bank_credit_manual_not_bank_count?: number;
  /**
   * "Đã chi" by purse ("company", "personal", "unassigned"), each with its
   * total, its number of expenses, the split by type and the credit notes
   * (S3-BE-11, back end `cf816d4`); the three totals add up to "Đã chi".
   * Absent on an API from before it.
   */
  spent_by_purse_and_type?: Record<"company" | "personal" | "unassigned", SpentByPurse>;
  /**
   * Where the site's money went (back end C6): inflow rows by source and
   * purse, and the parts of the identity in_total + unassigned +
   * company_below_zero = spent + cash_advanced + company_left + personal_left,
   * all decimal strings. Null without project:view_budget; absent on an API
   * from before it. Read by `buildMoneyFlow` only.
   */
  money_flow?: MoneyFlow | null;
  /** Name of the construction company associated with this project, if any. */
  company_name: string | null;
  /** True when the list holds only the caller's own payments (a member without expense rights). */
  restricted?: boolean;
}

export const fetchInvoicesWithMeta = (
  projectId: string,
  type?: string,
  /** Filter to labor invoices for a given "payment for month" (YYYY-MM-01). */
  serviceMonth?: string,
  /** Filter to labor invoices linked to a specific worker UUID. */
  workerId?: string
): Promise<InvoiceListResponse> => {
  const params = new URLSearchParams();
  if (type) params.set("type", type);
  if (serviceMonth) params.set("service_month", serviceMonth);
  if (workerId) params.set("worker_id", workerId);
  const qs = params.toString();
  return api.get<InvoiceListResponse>(
    `/projects/${encodeURIComponent(projectId)}/invoices${qs ? `?${qs}` : ""}`
  );
};

export const fetchInvoice =(projectId: string, invoiceId: string): Promise<Invoice> =>
  api.get<Invoice>(`/projects/${encodeURIComponent(projectId)}/invoices/${encodeURIComponent(invoiceId)}`);

export const createInvoice = (
  projectId: string,
  payload: CreateInvoicePayload
): Promise<Invoice> =>
  api.post<Invoice, CreateInvoicePayload>(`/projects/${encodeURIComponent(projectId)}/invoices`, payload);

export const updateInvoice = (
  projectId: string,
  invoiceId: string,
  payload: UpdateInvoicePayload
): Promise<Invoice> =>
  api.put<Invoice, UpdateInvoicePayload>(`/projects/${encodeURIComponent(projectId)}/invoices/${encodeURIComponent(invoiceId)}`, payload);

/**
 * Bank rule A: tick (or untick) "Ngân hàng đã hoàn cho khách" on a client
 * payment (S3-BE-6 contract). Answers the invoice as the detail route does;
 * the list meta is not in the answer, so the caller refetches the list.
 */
export const setBankRefundedClient = (projectId: string, invoiceId: string, refunded: boolean): Promise<Invoice> =>
  api.patch<Invoice, { refunded: boolean }>(
    `/projects/${encodeURIComponent(projectId)}/invoices/${encodeURIComponent(invoiceId)}/bank-refunded-client`,
    { refunded }
  );

/**
 * Flag "Không phải tiền NH" (dev/bank-flag-contract.md §6): set (or clear) it on
 * a manual release. The one-tap toggle is today's update route with a body
 * holding only the flag (no bell line for it); there is no route of its own.
 * Answers the invoice as the detail route does; the list meta is not in the
 * answer, so the caller refetches the list.
 */
export const setNotBankMoney = (projectId: string, invoiceId: string, notBankMoney: boolean): Promise<Invoice> =>
  updateInvoice(projectId, invoiceId, { not_bank_money: notBankMoney });

export const deleteInvoice = (projectId: string, invoiceId: string): Promise<void> =>
  api.delete<void>(`/projects/${encodeURIComponent(projectId)}/invoices/${encodeURIComponent(invoiceId)}`);

// ---------------------------------------------------------------------------
// Attachments
// ---------------------------------------------------------------------------

export const fetchAttachments = (projectId: string, invoiceId: string): Promise<InvoiceAttachment[]> =>
  api.get<InvoiceAttachment[]>(`/projects/${encodeURIComponent(projectId)}/invoices/${encodeURIComponent(invoiceId)}/attachments`);

export const uploadAttachment = async (
  projectId: string,
  invoiceId: string,
  file: File
): Promise<InvoiceAttachment> => {
  // Rebuilt per attempt: the CSRF header is read again after a refresh (the
  // refresh rotates csrf_access_token), and a FormData body is not reused.
  const send = () => {
    const formData = new FormData();
    formData.append("file", file);
    return fetch(`${env.apiBaseUrl}/projects/${encodeURIComponent(projectId)}/invoices/${encodeURIComponent(invoiceId)}/attachments`, {
      method: "POST",
      headers: {
        ...getCsrfHeader("POST"),
      },
      credentials: "include",
      body: formData,
    });
  };

  // A raw fetch skips the `api` wrapper's refresh-on-401: an access token that
  // expired while the expense sat open would fail the upload of a live session.
  let response = await send();
  if (response.status === 401 && (await refreshAccessTokenViaCookie())) {
    response = await send();
  }

  if (!response.ok) {
    let data: unknown;
    try { data = await response.json(); } catch { data = await response.text(); }
    throw new ApiError(`Upload failed: ${response.status}`, response.status, data);
  }
  return response.json();
};

export const deleteAttachment = (attachmentId: string): Promise<void> =>
  api.delete<void>(`/attachments/${encodeURIComponent(attachmentId)}`);

/**
 * Rename an attachment's display filename. The extension must be preserved
 * (the backend rejects an extension change). Returns the updated metadata.
 */
export const renameAttachment = (attachmentId: string, filename: string): Promise<InvoiceAttachment> =>
  api.patch<InvoiceAttachment, { filename: string }>(`/attachments/${encodeURIComponent(attachmentId)}/rename`, { filename });

/**
 * Fetch attachment as a raw Blob.
 */
export const fetchAttachmentBlob = async (attachmentId: string): Promise<Blob> => {
  const response = await fetchWithRefresh(`${env.apiBaseUrl}/attachments/${encodeURIComponent(attachmentId)}/download`);
  if (!response.ok) {
    throw new ApiError(`Download failed: ${response.status}`, response.status);
  }
  return response.blob();
};

/**
 * Fetch attachment as a Blob URL for inline preview.
 * Caller must URL.revokeObjectURL() when done.
 */
export const fetchAttachmentBlobUrl = async (attachmentId: string): Promise<string> => {
  const blob = await fetchAttachmentBlob(attachmentId);
  return URL.createObjectURL(blob);
};

// ---------------------------------------------------------------------------
// Invoice Export
// ---------------------------------------------------------------------------

const INVOICE_YEAR_MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const VALID_INVOICE_EXPORT_FORMATS: readonly InvoiceExportFormat[] = ["xlsx", "pdf"];
/** Languages the export endpoints render labels in. */
const EXPORT_LOCALES: readonly string[] = ["en", "fr", "vi"];


export async function fetchInvoiceExport(
  projectId: string,
  range: InvoiceExportRange,
  format: InvoiceExportFormat,
  typeFilter?: InvoiceExportTypeFilter,
  /** UI language of the file's labels (en / fr / vi); the API uses English without it. */
  locale?: string,
): Promise<{ blob: Blob; filename: string }> {
  // Sync input guards — throw before any fetch
  if (!projectId) throw new Error("projectId is required");
  if (!INVOICE_YEAR_MONTH_RE.test(range.from)) throw new Error("Invalid 'from' month format (expected YYYY-MM)");
  if (!INVOICE_YEAR_MONTH_RE.test(range.to)) throw new Error("Invalid 'to' month format (expected YYYY-MM)");
  if (range.from > range.to) throw new Error("'from' must be <= 'to'");
  if (!VALID_INVOICE_EXPORT_FORMATS.includes(format)) throw new Error(`Invalid format '${format}' — must be xlsx or pdf`);

  const params = new URLSearchParams({ from: range.from, to: range.to, format });
  if (typeFilter) params.set("type", typeFilter);
  if (locale && EXPORT_LOCALES.includes(locale)) params.set("locale", locale);

  const url = `${env.apiBaseUrl}/projects/${encodeURIComponent(projectId)}/invoices-export?${params.toString()}`;
  const res = await fetchWithRefresh(url);

  if (!res.ok) {
    let body: unknown;
    try { body = await res.json(); } catch { body = await res.text().catch(() => res.statusText); }
    throw new ApiError(
      `Export failed: ${res.status}`,
      res.status,
      body,
      res.status === 429 ? retryAfterOfResponse(res, body) : null,
    );
  }

  const cd = res.headers.get("Content-Disposition");
  const filename = parseFilenameFromContentDisposition(
    cd,
    `invoices-${range.from}-to-${range.to}.${format}`,
  );

  const blob = await res.blob();
  return { blob, filename };
}
