// Labor management types

export type ShiftType = 'full' | 'half' | 'overtime';

export interface Worker {
  id: string;
  project_id: string;
  name: string;
  phone: string | null;
  daily_rate: number;
  is_active: boolean;
  created_at: string;
  // Joined Person identity (cook 1d-ii-a). Optional during the Phase 1c
  // backfill rollout — older workers may not yet have a linked Person.
  // The legacy ``name`` and ``phone`` fields above remain populated for
  // back-compat; FE consumers should prefer person_name / person_phone
  // when present and fall back to the legacy fields otherwise.
  person_id?: string | null;
  person_name?: string | null;
  person_phone?: string | null;
  // Labor role assignment. role_color drives the avatar chip color when set;
  // falls back to the deterministic personColor hash otherwise.
  role_id?: string | null;
  role_name?: string | null;
  role_color?: string | null;
  /** Slug of a default role ("tho_chinh" / "tho_phu"), to translate role_name. */
  role_slug?: string | null;
  // Rate in effect today: latest rate_change with effective_date <= today,
  // else the base daily_rate. Optional for back-compat with older API responses.
  current_daily_rate?: number;
}

export interface WorkerListResponse {
  workers: Worker[];
  total: number;
}

export interface CreateWorkerPayload {
  name: string;
  daily_rate: number;
  phone?: string;
  // When set, link the new Worker to an existing Person picked via the
  // PersonTypeahead (cook 1d-ii-b). Server skips inline Person creation
  // and uses this id instead. When omitted, the BE creates a Person
  // from name+phone (legacy behavior).
  person_id?: string;
  role_id?: string;
}

export interface UpdateWorkerPayload {
  name?: string;
  phone?: string;
  role_id?: string | null;
  /** true reactivates a deactivated worker (deactivation is DELETE). */
  is_active?: true;
}

/** Worker-submitted rows stay `pending` (unpriced) until a manager validates them. */
export type AttendanceStatus = "pending" | "validated";

export interface LaborEntry {
  id: string;
  worker_id: string;
  worker_name: string;
  date: string;
  amount_override: number | null;
  effective_cost: number;
  note: string | null;
  shift_type: ShiftType | null;
  supplement_hours: number;
  created_at: string;
  role_color?: string | null;
  tag_id?: string | null;
  // Validation workflow — absent on older API responses means validated.
  status?: AttendanceStatus;
  submitted_by_user_id?: string | null;
  validated_by_user_id?: string | null;
  validated_at?: string | null;
  // Open worker change request on a validated day (proposed from the mobile
  // app); all null/absent when there is none. The day keeps its priced values
  // until a manager applies the proposal.
  change_requested_at?: string | null;
  proposed_shift_type?: ShiftType | null;
  proposed_supplement_hours?: number | null;
  proposed_note?: string | null;
}

/** True for a worker-submitted day a manager has not validated yet. */
export function isPendingEntry(entry: Pick<LaborEntry, "status">): boolean {
  return entry.status === "pending";
}

/** True for a validated day the worker has asked to change (awaiting a manager). */
export function hasChangeRequest(entry: Pick<LaborEntry, "change_requested_at">): boolean {
  return Boolean(entry.change_requested_at);
}

/**
 * A worker's open change request on a validated day, as a manager reviews it:
 * the day's current values next to the proposed ones. Built from a labor
 * entry or from the bell feed's `attendance_change` items.
 */
export interface AttendanceChangeRequest {
  entry_id: string;
  worker_id: string;
  worker_name: string;
  /** YYYY-MM-DD */
  date: string;
  shift_type: ShiftType | null;
  supplement_hours: number;
  note: string | null;
  proposed_shift_type: ShiftType | null;
  proposed_supplement_hours: number;
  proposed_note: string | null;
  /** When the worker asked (ISO datetime), when known. */
  requested_at: string | null;
}

export interface LaborEntryListResponse {
  entries: LaborEntry[];
  total: number;
}

export interface LogAttendancePayload {
  worker_id: string;
  date: string;
  amount_override?: number;
  note?: string;
  shift_type?: ShiftType | null;
  supplement_hours?: number;
  /** Ask the server to refuse (409) a worker already logged on another of
   *  the company's projects that day. `logAttendance` sends true by default;
   *  the server keeps it opt-in for older clients. */
  check_conflicts?: boolean;
  /** The user saw the 409's conflicts and logs anyway. */
  acknowledge_conflicts?: boolean;
}

export interface UpdateAttendancePayload {
  /** null = clear the override (revert to the worker's daily rate).
   *  Omit the field to leave it unchanged. */
  amount_override?: number | null;
  /** null = clear the note. Omit to leave unchanged. */
  note?: string | null;
  shift_type?: ShiftType | null;
  supplement_hours?: number;
}

// ─── Bulk log (Phase 3) ──────────────────────────────────────────────────────

export interface BulkLogEntry {
  worker_id: string;
  shift_type: ShiftType | null;
  supplement_hours?: number;
  amount_override?: number;
  note?: string;
}

export interface BulkLogPayload {
  /** ISO YYYY-MM-DD */
  date: string;
  entries: BulkLogEntry[];
  /** Phase 4: when true, the user has seen the cross-project conflict
   * modal and chooses to proceed. The server still re-runs the check
   * inside the transaction; a stale-dialog race still surfaces 409. */
  acknowledge_conflicts?: boolean;
}

export interface BulkLogResponse {
  /** IDs of newly-created labor entries. */
  created: string[];
  /** Workers silently skipped because they already have an entry on `date`. */
  skipped_worker_ids: string[];
}

// ─── Phase 4: cross-project conflict warn ────────────────────────────────────

interface ConflictEntry {
  project_id: string;
  project_name: string;
  shift_type: ShiftType | null;
  supplement_hours: number;
}

/** Conflict group: one Person logged in N other projects on the date. */
export interface ConflictGroup {
  person_id: string;
  person_name: string;
  entries: ConflictEntry[];
}

export interface ConflictsResponse {
  conflicts: ConflictGroup[];
}

/** Server payload on 409 from the bulk and single-entry endpoints. */
export interface BulkConflictError {
  error: "Conflict";
  /** Set on the single-entry 409 so it reads apart from a duplicate entry. */
  reason?: "cross_project_conflict";
  message: string;
  conflicts: ConflictGroup[];
}

interface WorkerSummaryRow {
  worker_id: string;
  worker_name: string;
  days_worked: number;
  total_cost: number;
  banked_hours: number;
  bonus_full_days: number;
  bonus_half_days: number;
  bonus_cost: number;
}

export interface LaborSummaryResponse {
  rows: WorkerSummaryRow[];
  total_days: number;
  total_cost: number;
  total_banked_hours: number;
  total_bonus_days: number;
  total_bonus_cost: number;
}

interface MonthlyWorkerSubRow {
  worker_id: string;
  worker_name: string;
  /** Priced shifts (supplement-only excluded) */
  days_worked: number;
  /** EUR */
  total_cost: number;
  /** Share of total_cost earned by banked supplement hours (EUR). */
  bonus_cost?: number;
  /** Supplement hours banked this month. */
  banked_hours?: number;
  /** Bonus days those hours earned (a half day counts 0.5). */
  bonus_days?: number;
  /** Daily rate on the month's last day (EUR). Optional: an older API omits it. */
  daily_rate?: number;
  /** Daily rate on the month's first day; differs from daily_rate when the
   *  rate changed during the month. */
  month_start_rate?: number;
}

export interface MonthlySummaryRow {
  /** 4-digit calendar year (e.g. 2026) */
  year: number;
  /** 1-12 month-of-year */
  month: number;
  /** Priced shifts in this month (supplement-only rows excluded) */
  total_days: number;
  /** Total cost in EUR for this month (bonus included) */
  total_cost: number;
  /** Share of total_cost earned by banked supplement hours (EUR). */
  total_bonus_cost?: number;
  /** Supplement hours banked this month. */
  total_banked_hours?: number;
  /** Bonus days those hours earned (a half day counts 0.5). */
  total_bonus_days?: number;
  /** Per-worker breakdown for this month, sorted ASC by name. */
  workers: MonthlyWorkerSubRow[];
}

export interface LaborMonthlySummaryResponse {
  /** Ordered most-recent first (year DESC, month DESC) */
  rows: MonthlySummaryRow[];
}

export interface LaborEntryParams {
  from?: string;
  to?: string;
  worker_id?: string;
}

export interface SummaryParams {
  from?: string;
  to?: string;
}

// ─── Export types ────────────────────────────────────────────────────────────

export type LaborExportFormat = 'xlsx' | 'pdf';

export interface LaborExportRange {
  /** YYYY-MM */
  from: string;
  /** YYYY-MM */
  to: string;
}

// ─── Labor activities (project-level daily log) ─────────────────────────────

export interface LaborActivity {
  id: string;
  project_id: string;
  /** ISO YYYY-MM-DD */
  date: string;
  title: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface LaborActivityListResponse {
  activities: LaborActivity[];
  total: number;
}

export interface CreateLaborActivityPayload {
  /** ISO YYYY-MM-DD */
  date: string;
  title: string;
}

export interface UpdateLaborActivityPayload {
  title?: string;
}

// ─── Labor day descriptions (one per project+date) ──────────────────────────

export interface LaborDayDescription {
  id: string;
  project_id: string;
  /** ISO YYYY-MM-DD */
  date: string;
  description: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface LaborDayDescriptionListResponse {
  day_descriptions: LaborDayDescription[];
}

// ─── Labor payment notes (one per worker per month, Payments tab) ───────────

export interface LaborPaymentNote {
  id: string;
  project_id: string;
  worker_id: string;
  /** YYYY-MM */
  month: string;
  note: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface LaborPaymentNoteListResponse {
  notes: LaborPaymentNote[];
}

// ─── Worker rate changes ─────────────────────────────────────────────────────

export interface WorkerRateChange {
  id: string;
  worker_id: string;
  /** ISO YYYY-MM-DD */
  effective_date: string;
  daily_rate: number;
  created_at: string;
}

export interface WorkerRateChangeListResponse {
  rate_changes: WorkerRateChange[];
}

export interface CreateRateChangePayload {
  /** ISO YYYY-MM-DD */
  effective_date: string;
  daily_rate: number;
}

// ─── Labor payments summary ──────────────────────────────────────────────────

/** Per-worker paid total within a single month bucket. */
export interface LaborPaymentsWorkerBucket {
  worker_id: string;
  worker_name: string;
  /** Sum of labor invoice totals for this worker within the bucket's month. */
  paid: number;
  /** Count of labor invoices contributing to `paid`. */
  invoice_count: number;
}

/**
 * One month's aggregate of recorded labor payments (invoices of type=labor).
 * `year`/`month` are both null for the special "no service_month" bucket,
 * which holds labor invoices that were never assigned a payment month.
 */
export interface LaborPaymentsMonthBucket {
  year: number | null;
  month: number | null;
  total_paid: number;
  workers: LaborPaymentsWorkerBucket[];
  /** Sum of this bucket's labor invoices that have no worker_id. */
  unassigned_paid: number;
  /** Count of this bucket's labor invoices that have no worker_id. */
  unassigned_count: number;
  /**
   * Flagged-method split of the bucket's paid total (company/personal
   * payment-method flags, worker-linked + unassigned alike). Invoices with
   * no method or an unflagged one count in neither figure, so
   * company_paid + personal_paid <= total_paid. Optional: a not-yet-redeployed
   * BE omits them (FE and BE deploys are not ordered) — treat missing as 0.
   */
  company_paid?: number;
  personal_paid?: number;
}

export interface LaborPaymentsSummaryResponse {
  /**
   * Sorted most-recent first (year DESC, month DESC). A bucket with
   * year=null and month=null (if present) holds labor invoices without a
   * service_month.
   */
  months: LaborPaymentsMonthBucket[];
}

// ─── Closed labor months ("Chốt tháng", QĐ-10) ───────────────────────────────

/** What kind of write landed in a closed month (see the API's EDIT_KINDS). */
export type LaborMonthClosureEditKind =
  | "entry_created"
  | "entry_updated"
  | "entry_deleted"
  | "entry_self_logged"
  | "entry_self_edited"
  | "entry_validated"
  | "entry_rejected"
  | "change_approved"
  | "payment_created"
  | "payment_updated"
  | "payment_deleted"
  | "rate_changed"
  | "rate_change_deleted";

export interface LaborMonthClosureEdit {
  kind: LaborMonthClosureEditKind | string;
  edited_at: string | null;
  user_id: string | null;
  user_name: string | null;
  entry_id: string | null;
  worker_id: string | null;
  worker_name: string | null;
  /** The attendance day or the rate's effective date; null for a payment. */
  entry_date: string | null;
}

/** A closed (project, month). Closing locks nothing: later writes are recorded in `edits`. */
export interface LaborMonthClosure {
  project_id: string;
  /** "YYYY-MM" */
  month: string;
  closed_at: string | null;
  closed_by_user_id: string | null;
  closed_by_name: string | null;
  edited_after_close: number;
  last_edited_at: string | null;
  last_edited_by_user_id: string | null;
  last_edited_by_name: string | null;
  /** Newest first. */
  edits: LaborMonthClosureEdit[];
}

export interface LaborMonthClosureListResponse {
  closures: LaborMonthClosure[];
}

// ─── "Trả cả tháng" (C2, S3-BE-2; po.md §2.1; tl-be2-decision.md §4) ─────────

/** One month of one worker in the owed list (amounts: strings with 2 decimals). */
export interface OwedMonth {
  /** "YYYY-MM". */
  month: string;
  earned: string;
  paid: string;
  remaining: string;
}

/** One worker still owed (GET /projects/<id>/labor-owed-workers). */
export interface OwedWorker {
  worker_id: string;
  name: string;
  is_active: boolean;
  /** What the worker is owed, as the server wrote it: sent back unchanged. */
  owed: string;
  overpaid: string;
  unassigned_paid: string;
  months: OwedMonth[];
}

export interface OwedWorkersResponse {
  as_of: string;
  workers: OwedWorker[];
  total_owed: string;
}

/** One line of the bulk payment: the worker and the server's owed string, untouched. */
export interface PayMonthLine {
  worker_id: string;
  amount: string;
  /** The line text the single dialog writes ("<Tên> — tháng 11 2026"). */
  description?: string;
}

export interface PayMonthPayload {
  /** "YYYY-MM-01". */
  service_month: string;
  /** "YYYY-MM-DD", one date for all rows. */
  issue_date: string;
  payment_method_id: string | null;
  /** One uuid per opening of the confirmation; the same one on a retry. */
  idempotency_key: string;
  expected: PayMonthLine[];
}

export interface PayMonthResponse {
  batch_id: string;
  service_month: string;
  count: number;
  total: string;
  invoices: unknown[];
  /** Only on a replay of the same key (200). */
  replayed?: boolean;
  month_closed?: boolean;
  closed_months?: string[];
}

/** The 409 answers of the bulk route that the confirmation handles. */
export type PayMonthConflictCode = "stale_preview" | "nothing_to_pay" | "idempotency_key_reused";

export interface PayMonthConflict {
  error: PayMonthConflictCode;
  message?: string;
  /** The fresh owed list for that month (stale_preview), empty for nothing_to_pay. */
  workers?: OwedWorker[];
  total_owed?: string;
}

