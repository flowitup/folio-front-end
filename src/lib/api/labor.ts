// Labor API client functions

import type {
  Worker,
  WorkerListResponse,
  CreateWorkerPayload,
  UpdateWorkerPayload,
  LaborEntry,
  LaborEntryListResponse,
  LogAttendancePayload,
  UpdateAttendancePayload,
  BulkLogPayload,
  BulkLogResponse,
  ConflictsResponse,
  ConflictGroup,
  BulkConflictError,
  LaborSummaryResponse,
  LaborMonthlySummaryResponse,
  LaborPaymentsSummaryResponse,
  LaborEntryParams,
  SummaryParams,
  LaborExportFormat,
  LaborExportRange,
  LaborActivity,
  LaborActivityListResponse,
  CreateLaborActivityPayload,
  UpdateLaborActivityPayload,
  WorkerRateChange,
  WorkerRateChangeListResponse,
  CreateRateChangePayload,
  LaborDayDescription,
  LaborDayDescriptionListResponse,
  LaborPaymentNote,
  LaborPaymentNoteListResponse,
  LaborMonthClosure,
  LaborMonthClosureListResponse,
  OwedWorkersResponse,
  PayMonthPayload,
  PayMonthResponse,
  PayMonthConflict,
} from "@/types/labor";
import { api, ApiError } from "@/lib/api/http";
import { env } from "@/lib/config/env";
import { parseFilenameFromContentDisposition } from "@/lib/api/_helpers/content-disposition";
import { fetchWithRefresh } from "@/lib/api/refresh";
import { retryAfterOfResponse } from "@/lib/api/rate-limit";

// Build URL with optional query params
function buildUrl(basePath: string, params?: Record<string, string | undefined>): string {
  if (!params) return basePath;
  const searchParams = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value) searchParams.set(key, value);
  });
  const query = searchParams.toString();
  return query ? `${basePath}?${query}` : basePath;
}

// Worker API
/**
 * A project's workers: the active ones, or with `includeInactive` the
 * deactivated ones too (they can still be owed pay, be exported, be linked
 * to a payment or be reactivated).
 */
export async function fetchWorkers(
  projectId: string,
  options?: { includeInactive?: boolean }
): Promise<Worker[]> {
  const query = options?.includeInactive ? "?include_inactive=true" : "";
  const data = await api.get<WorkerListResponse>(`/projects/${encodeURIComponent(projectId)}/workers${query}`);
  return data.workers;
}

export async function reactivateWorker(projectId: string, workerId: string): Promise<Worker> {
  return updateWorker(projectId, workerId, { is_active: true });
}

export async function createWorker(projectId: string, payload: CreateWorkerPayload): Promise<Worker> {
  return api.post<Worker>(`/projects/${encodeURIComponent(projectId)}/workers`, payload);
}

export async function updateWorker(projectId: string, workerId: string, payload: UpdateWorkerPayload): Promise<Worker> {
  return api.put<Worker>(`/projects/${encodeURIComponent(projectId)}/workers/${encodeURIComponent(workerId)}`, payload);
}

export async function deleteWorker(projectId: string, workerId: string): Promise<void> {
  await api.delete(`/projects/${encodeURIComponent(projectId)}/workers/${encodeURIComponent(workerId)}`);
}

// Labor Entry API
export async function fetchLaborEntries(projectId: string, params?: LaborEntryParams): Promise<LaborEntry[]> {
  const url = buildUrl(`/projects/${encodeURIComponent(projectId)}/labor-entries`, {
    from: params?.from,
    to: params?.to,
    worker_id: params?.worker_id,
  });
  const data = await api.get<LaborEntryListResponse>(url);
  return data.entries;
}

export async function logAttendance(projectId: string, payload: LogAttendancePayload): Promise<LaborEntry> {
  const hours = payload.supplement_hours ?? 0;
  if (!Number.isInteger(hours) || hours < 0 || hours > 12) {
    throw new Error('supplement_hours must be an integer in [0, 12]');
  }
  if ((payload.shift_type == null) && hours === 0) {
    throw new Error('Either shift_type or supplement_hours must be set');
  }
  if ((payload.shift_type == null) && payload.amount_override != null) {
    throw new Error('amount_override requires a shift_type');
  }
  // Cross-site double-booking check: on by default for this client (the
  // server keeps it opt-in for older apps). A 409 is read with
  // `crossProjectConflictsOf` and resent with `acknowledge_conflicts: true`.
  return api.post<LaborEntry>(`/projects/${encodeURIComponent(projectId)}/labor-entries`, {
    check_conflicts: true,
    ...payload,
  });
}

/**
 * The conflict groups of a "worker already logged on another project that
 * day" 409, or null when `err` is any other error. Lets a caller show the
 * cross-project conflict modal instead of a generic failure.
 */
export function crossProjectConflictsOf(err: unknown): ConflictGroup[] | null {
  if (!(err instanceof ApiError) || err.status !== 409) return null;
  const body = err.data as Partial<BulkConflictError> | undefined;
  return body && Array.isArray(body.conflicts) && body.conflicts.length ? body.conflicts : null;
}

/**
 * Bulk-log attendance for N workers on a single date (Phase 3).
 *
 * Atomic on the server: all entries persisted in one transaction.
 * Workers already logged on `date` for this project are silently
 * skipped and reported back via `skipped_worker_ids`. The caller is
 * responsible for showing a toast summarising created + skipped counts.
 */
export async function bulkLogAttendance(
  projectId: string,
  payload: BulkLogPayload,
): Promise<BulkLogResponse> {
  return api.post<BulkLogResponse>(
    `/projects/${encodeURIComponent(projectId)}/labor-entries/bulk`,
    payload,
  );
}

/**
 * Fetch cross-project conflicts for a date (Phase 4).
 *
 * Returns conflict groups (one per Person) describing other-project
 * entries the same Person is logged against on the requested date.
 * Pass `personIds` to narrow the scan; otherwise the server checks
 * every active worker on the target project.
 */
export async function fetchCrossProjectConflicts(
  projectId: string,
  date: string,
  personIds?: string[],
): Promise<ConflictsResponse> {
  const params: Record<string, string> = { date };
  if (personIds && personIds.length > 0) {
    params.person_ids = personIds.join(",");
  }
  const url = buildUrl(
    `/projects/${encodeURIComponent(projectId)}/labor-entries/conflicts`,
    params,
  );
  return api.get<ConflictsResponse>(url);
}

export async function updateAttendance(projectId: string, entryId: string, payload: UpdateAttendancePayload): Promise<LaborEntry> {
  const hours = payload.supplement_hours;
  if (hours !== undefined && (!Number.isInteger(hours) || hours < 0 || hours > 12)) {
    throw new Error('supplement_hours must be an integer in [0, 12]');
  }
  return api.put<LaborEntry>(`/projects/${encodeURIComponent(projectId)}/labor-entries/${encodeURIComponent(entryId)}`, payload);
}

export async function deleteAttendance(projectId: string, entryId: string): Promise<void> {
  await api.delete(`/projects/${encodeURIComponent(projectId)}/labor-entries/${encodeURIComponent(entryId)}`);
}

/** Manager: validate a worker-submitted (pending) entry so it becomes priced. Idempotent. */
export async function validateAttendance(projectId: string, entryId: string): Promise<void> {
  await api.post(`/projects/${encodeURIComponent(projectId)}/labor-entries/${encodeURIComponent(entryId)}/validate`, {});
}

/** Manager: reject a pending entry — the row is deleted so the worker can log the day again. */
export async function rejectAttendance(projectId: string, entryId: string): Promise<void> {
  await api.post(`/projects/${encodeURIComponent(projectId)}/labor-entries/${encodeURIComponent(entryId)}/reject`, {});
}

/**
 * Manager: apply a worker's change request on a validated day — the proposed
 * shift, supplement hours and note replace the day's values (409 when no
 * request is open any more).
 */
export async function approveAttendanceChange(projectId: string, entryId: string): Promise<void> {
  await api.post(`/projects/${encodeURIComponent(projectId)}/labor-entries/${encodeURIComponent(entryId)}/change/validate`, {});
}

/** Manager: drop a worker's change request — the validated day stays as it is (409 when none is open). */
export async function rejectAttendanceChange(projectId: string, entryId: string): Promise<void> {
  await api.post(`/projects/${encodeURIComponent(projectId)}/labor-entries/${encodeURIComponent(entryId)}/change/reject`, {});
}

// Summary API
export async function fetchLaborSummary(projectId: string, params?: SummaryParams): Promise<LaborSummaryResponse> {
  const url = buildUrl(`/projects/${encodeURIComponent(projectId)}/labor-summary`, {
    from: params?.from,
    to: params?.to,
  });
  return api.get<LaborSummaryResponse>(url);
}

/**
 * Per-month rollup of labor totals across the whole project.
 *
 * Used by the Summary tab when no specific month filter is active —
 * displays one row per (year, month) ordered most-recent first.
 */
export async function fetchLaborMonthlySummary(
  projectId: string,
): Promise<LaborMonthlySummaryResponse> {
  return api.get<LaborMonthlySummaryResponse>(
    `/projects/${encodeURIComponent(projectId)}/labor-monthly-summary`,
  );
}

/**
 * Per-worker/per-month rollup of recorded labor payments (invoices of
 * type=labor), used by the Payments tab to derive each worker's "paid"
 * figure and the unassigned/no-month buckets. See LaborPaymentsSummaryResponse.
 */
export async function fetchLaborPaymentsSummary(
  projectId: string,
): Promise<LaborPaymentsSummaryResponse> {
  return api.get<LaborPaymentsSummaryResponse>(
    `/projects/${encodeURIComponent(projectId)}/labor-payments-summary`,
  );
}

// EUR formatter for French locale — canonical implementation lives in
// lib/utils/formatters; re-exported here for the many labor call sites.
export { formatEUR } from "@/lib/utils/formatters";

// ─── Labor Activities ────────────────────────────────────────────────────────

export async function fetchLaborActivities(
  projectId: string,
  params?: { from?: string; to?: string },
): Promise<LaborActivity[]> {
  const url = buildUrl(`/projects/${encodeURIComponent(projectId)}/labor-activities`, {
    from: params?.from,
    to: params?.to,
  });
  const data = await api.get<LaborActivityListResponse>(url);
  return data.activities;
}

export async function createLaborActivity(
  projectId: string,
  payload: CreateLaborActivityPayload,
): Promise<LaborActivity> {
  return api.post<LaborActivity>(`/projects/${encodeURIComponent(projectId)}/labor-activities`, payload);
}

export async function updateLaborActivity(
  projectId: string,
  activityId: string,
  payload: UpdateLaborActivityPayload,
): Promise<LaborActivity> {
  return api.put<LaborActivity>(`/projects/${encodeURIComponent(projectId)}/labor-activities/${encodeURIComponent(activityId)}`, payload);
}

export async function deleteLaborActivity(
  projectId: string,
  activityId: string,
): Promise<void> {
  await api.delete(`/projects/${encodeURIComponent(projectId)}/labor-activities/${encodeURIComponent(activityId)}`);
}

// ─── Labor day descriptions ──────────────────────────────────────────────────

export async function fetchLaborDayDescriptions(
  projectId: string,
  params?: { from?: string; to?: string },
): Promise<LaborDayDescription[]> {
  const url = buildUrl(`/projects/${encodeURIComponent(projectId)}/labor-day-descriptions`, {
    from: params?.from,
    to: params?.to,
  });
  const data = await api.get<LaborDayDescriptionListResponse>(url);
  return data.day_descriptions;
}

export async function setLaborDayDescription(
  projectId: string,
  payload: { date: string; description: string },
): Promise<void> {
  await api.put<unknown>(`/projects/${encodeURIComponent(projectId)}/labor-day-descriptions`, payload);
}

// ─── Labor payment notes ─────────────────────────────────────────────────────

/** The project's notes, only those of `month` ("YYYY-MM") when given. */
export async function fetchLaborPaymentNotes(
  projectId: string,
  month?: string,
): Promise<LaborPaymentNote[]> {
  const url = buildUrl(`/projects/${encodeURIComponent(projectId)}/labor-payment-notes`, { month });
  const data = await api.get<LaborPaymentNoteListResponse>(url);
  return data.notes;
}

/** Upsert a worker's note for `month` ("YYYY-MM"); a blank note clears it. */
export async function setLaborPaymentNote(
  projectId: string,
  payload: { worker_id: string; month: string; note: string },
): Promise<void> {
  await api.put<unknown>(`/projects/${encodeURIComponent(projectId)}/labor-payment-notes`, payload);
}

// ─── Closed labor months ("Chốt tháng") ──────────────────────────────────────

/** The project's closed months, newest first, each with the edits made after closing. */
export async function fetchLaborMonthClosures(projectId: string): Promise<LaborMonthClosure[]> {
  const data = await api.get<LaborMonthClosureListResponse>(
    `/projects/${encodeURIComponent(projectId)}/labor-month-closures`,
  );
  return data.closures;
}

/** Close `month` ("YYYY-MM"). Closing an already closed month returns it unchanged. */
export async function closeLaborMonth(projectId: string, month: string): Promise<LaborMonthClosure> {
  return api.post<LaborMonthClosure>(`/projects/${encodeURIComponent(projectId)}/labor-month-closures`, { month });
}

/** Reopen (undo the closure of) `month` ("YYYY-MM"). */
export async function reopenLaborMonth(projectId: string, month: string): Promise<void> {
  await api.delete(
    `/projects/${encodeURIComponent(projectId)}/labor-month-closures/${encodeURIComponent(month)}`,
  );
}

// ─── Worker rate changes ─────────────────────────────────────────────────────

export async function fetchWorkerRateChanges(
  projectId: string,
  workerId: string,
): Promise<WorkerRateChange[]> {
  const data = await api.get<WorkerRateChangeListResponse>(
    `/projects/${encodeURIComponent(projectId)}/workers/${encodeURIComponent(workerId)}/rate-changes`,
  );
  return data.rate_changes;
}

export async function createWorkerRateChange(
  projectId: string,
  workerId: string,
  payload: CreateRateChangePayload,
): Promise<WorkerRateChange> {
  return api.post<WorkerRateChange>(
    `/projects/${encodeURIComponent(projectId)}/workers/${encodeURIComponent(workerId)}/rate-changes`,
    payload,
  );
}

export async function deleteWorkerRateChange(
  projectId: string,
  workerId: string,
  rcId: string,
): Promise<void> {
  await api.delete(
    `/projects/${encodeURIComponent(projectId)}/workers/${encodeURIComponent(workerId)}/rate-changes/${encodeURIComponent(rcId)}`,
  );
}

// ─── Export ───────────────────────────────────────────────────────────────────

const YEAR_MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const VALID_FORMATS: readonly LaborExportFormat[] = ['xlsx', 'pdf'];

function assertValidExportArgs(range: LaborExportRange, format: LaborExportFormat): void {
  if (!YEAR_MONTH_RE.test(range.from)) {
    throw new Error("Invalid 'from' month format (expected YYYY-MM)");
  }
  if (!YEAR_MONTH_RE.test(range.to)) {
    throw new Error("Invalid 'to' month format (expected YYYY-MM)");
  }
  if (range.from > range.to) {
    throw new Error("'from' must be <= 'to'");
  }
  const [fy, fm] = range.from.split('-').map(Number);
  const [ty, tm] = range.to.split('-').map(Number);
  const span = (ty - fy) * 12 + (tm - fm) + 1;
  if (span > 24) {
    throw new Error('Range must be <= 24 months');
  }
  if (!VALID_FORMATS.includes(format)) {
    throw new Error(`Invalid format '${format}' — must be xlsx or pdf`);
  }
}


async function fetchExportFile(
  url: string,
  range: LaborExportRange,
  format: LaborExportFormat,
): Promise<{ blob: Blob; filename: string }> {
  assertValidExportArgs(range, format);
  const response = await fetchWithRefresh(url);

  if (!response.ok) {
    let body: unknown;
    try { body = await response.json(); } catch { body = await response.text().catch(() => response.statusText); }
    throw new ApiError(
      `Export failed: ${response.status}`,
      response.status,
      body,
      response.status === 429 ? retryAfterOfResponse(response, body) : null,
    );
  }

  const cd = response.headers.get('Content-Disposition');
  const filename = parseFilenameFromContentDisposition(
    cd,
    `labor-export-${range.from}-to-${range.to}.${format}`,
  );

  const blob = await response.blob();
  return { blob, filename };
}

/** Languages the labor export renders labels and month names in. */
const EXPORT_LOCALES: readonly string[] = ['en', 'fr', 'vi'];

function exportQuery(range: LaborExportRange, format: LaborExportFormat, locale?: string): string {
  const lang = locale && EXPORT_LOCALES.includes(locale) ? `&locale=${locale}` : '';
  return `?from=${range.from}&to=${range.to}&format=${format}${lang}`;
}

export async function fetchLaborExport(
  projectId: string,
  range: LaborExportRange,
  format: LaborExportFormat,
  /** UI language of the file (en / fr / vi); the API uses English without it. */
  locale?: string,
): Promise<{ blob: Blob; filename: string }> {
  const url =
    `${env.apiBaseUrl}/projects/${encodeURIComponent(projectId)}/labor-export` +
    exportQuery(range, format, locale);
  return fetchExportFile(url, range, format);
}

export async function fetchWorkerLaborExport(
  projectId: string,
  workerId: string,
  range: LaborExportRange,
  format: LaborExportFormat,
  /** UI language of the file (en / fr / vi); the API uses English without it. */
  locale?: string,
): Promise<{ blob: Blob; filename: string }> {
  const url =
    `${env.apiBaseUrl}/projects/${encodeURIComponent(projectId)}` +
    `/workers/${encodeURIComponent(workerId)}/labor-export` +
    exportQuery(range, format, locale);
  return fetchExportFile(url, range, format);
}

// ─── "Trả cả tháng" (C2, S3-BE-2) ────────────────────────────────────────────

/**
 * Who is still owed for one month on this site (S3-BE-1, `?month=YYYY-MM`):
 * the lines the "Trả cả tháng" confirmation is built from. Amounts are the
 * server's strings; the confirmation sends them back unchanged.
 */
export async function fetchOwedWorkersForMonth(projectId: string, month: string): Promise<OwedWorkersResponse> {
  return api.get<OwedWorkersResponse>(
    buildUrl(`/projects/${encodeURIComponent(projectId)}/labor-owed-workers`, { month })
  );
}

/**
 * Pay the ticked workers of one month in one transaction (S3-BE-2,
 * tl-be2-decision.md §4). 201 written; 200 `replayed` for the same key again.
 * A 409 is read with `payMonthConflictOf`. Nothing is written by any other
 * answer.
 */
export async function payMonth(projectId: string, payload: PayMonthPayload): Promise<PayMonthResponse> {
  return api.post<PayMonthResponse>(`/projects/${encodeURIComponent(projectId)}/labor-payments/bulk`, payload);
}

/** The body of a 409 `stale_preview`, `nothing_to_pay` or `idempotency_key_reused`; null for any other error. */
export function payMonthConflictOf(err: unknown): PayMonthConflict | null {
  if (!(err instanceof ApiError) || err.status !== 409) return null;
  const body = err.data as Partial<PayMonthConflict> | undefined;
  const code = body?.error;
  if (code !== "stale_preview" && code !== "nothing_to_pay" && code !== "idempotency_key_reused") return null;
  return { ...body, error: code } as PayMonthConflict;
}

