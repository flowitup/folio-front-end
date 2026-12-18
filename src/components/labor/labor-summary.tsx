"use client";

import { Fragment, useMemo, useState } from "react";
import Link from "next/link";
import { useTranslations, useLocale } from "next-intl";
import { formatBonusDays, formatDays } from "@/components/labor/format-days";
import { personInitials } from "@/lib/utils/person-color";
import { Calendar, ChevronRight, ChevronDown, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MonthPickerPopover } from "@/components/ui/month-picker";
import type {
  LaborSummaryResponse,
  LaborMonthlySummaryResponse,
  LaborPaymentsSummaryResponse,
  LaborPaymentsMonthBucket,
  MonthlySummaryRow,
  Worker,
} from "@/types/labor";
import { PaymentNote } from "@/components/labor/payment-note";
import { formatEUR } from "@/lib/api/labor";
import { LaborExportDialog } from "@/components/labor/labor-export-dialog";
import { capitalizeFirst } from "@/lib/utils/capitalize-first";
import { resolveDefaultRoleI18nKey } from "@/lib/utils/default-role-names";
import { findMonthBucket } from "@/components/labor/labor-payments-tab-state";
import { PaidSplitCaption } from "@/components/labor/paid-split-caption";
import { monthSettlement } from "@/lib/labor/month-settlement";
import { formatClosureMonth, unsettledPaymentCount } from "@/lib/labor/month-closure";
import { MonthClosurePanel } from "@/components/labor/month-closure-panel";
import { useLaborMonthClosures } from "@/components/labor/month-closure-context";
import { LaborPaymentNoteDialog } from "@/components/labor/labor-payment-note-dialog";
import { PaymentNoteButton } from "@/components/labor/labor-payment-note-parts";
import { paymentNoteKey, useProjectLaborPaymentNotes } from "@/components/labor/use-labor-payment-notes";

interface LaborSummaryProps {
  projectId: string;
  summary: LaborSummaryResponse | null;
  /** Per-month rollup. Used when no specific month filter is active. */
  monthlySummary: LaborMonthlySummaryResponse | null;
  /** Project workers — used to display each worker's true `daily_rate`
   *  in the per-worker sub-rows. Optional so the legacy two-prop call
   *  site (and tests) still type-check; sub-rows fall back to omitting
   *  the rate when this is empty. */
  workers?: Worker[];
  /** Count of workers with an entry dated today (local date). Computed by
   *  the page from a today-scoped summary fetch so it stays correct in both
   *  the all-history and single-month views. */
  onSiteToday?: number;
  /** Recorded-payments rollup (labor invoices), used to derive the Paid
   *  column in both table modes and Balance in single-month mode. Optional
   *  so legacy call sites/tests that don't share this fetch still render —
   *  Paid falls back to "—" and Balance to the full Total everywhere. */
  paymentsSummary?: LaborPaymentsSummaryResponse | null;
  isLoading: boolean;
  month: string;
  onMonthChange: (value: string) => void;
  /** Shows the add/edit button on each worker's monthly note (same
   *  permission as recording a payment). Notes are shown to everyone. */
  canEditNotes?: boolean;
  /** Whoever may open the site's wages diagram (manage_labor or view_pay,
   *  the page's own guard) gets the link to it (PO W8-4 (3)); no one else. */
  canOpenWagesDiagram?: boolean;
}

/** Format a (year, month) into a compact label like "Nov 2025".
 *  Compact (3-letter month) keeps each ledger row a single line even on
 *  narrow viewports — matches the editorial Folio mock. */
function formatYearMonthLabel(row: MonthlySummaryRow, locale: string): string {
  const d = new Date(row.year, row.month - 1, 1);
  return capitalizeFirst(
    d.toLocaleDateString(locale, { month: "short", year: "numeric" }),
    locale,
  );
}

function formatMonthLabel(month: string, locale: string): string {
  const [y, m] = month.split("-").map(Number);
  if (!y || !m) return month;
  return new Date(y, m - 1, 1).toLocaleDateString(locale, { month: "long", year: "numeric" });
}

/** Paid to workers in a bucket: the part that settles wages. */
function workerLinkedPaid(b: LaborPaymentsMonthBucket): number {
  return b.workers.reduce((sum, w) => sum + w.paid, 0);
}

interface SplitAcc {
  company: number;
  personal: number;
  /** False once a bucket's split also covers money outside this set. */
  exact: boolean;
}

function emptySplit(): SplitAcc {
  return { company: 0, personal: 0, exact: true };
}

/** Adds a bucket's company/personal split when it belongs wholly to the set. */
function addSplit(acc: SplitAcc, b: LaborPaymentsMonthBucket, wholeBucket: boolean) {
  const company = b.company_paid ?? 0;
  const personal = b.personal_paid ?? 0;
  if (!wholeBucket) {
    if (company > 0 || personal > 0) acc.exact = false;
    return;
  }
  acc.company += company;
  acc.personal += personal;
}

// Folio warm worker-accent palette, lifted from the Labor Summary
// design. Used to tint the per-worker avatar + the inline MiniBar so a
// reader can scan "who carried the cost" without reading the numbers.
const WORKER_PALETTE = ["#b96523", "#5a7a4a", "#c98e2b", "#8a5836", "#714c3e"];

function workerColor(workerId: string): string {
  let hash = 0;
  for (let i = 0; i < workerId.length; i += 1) {
    hash = (hash * 31 + workerId.charCodeAt(i)) >>> 0;
  }
  return WORKER_PALETTE[hash % WORKER_PALETTE.length];
}

/** Inline horizontal bar — used for "scan the rhythm" per-row cost bar. */
function MiniBar({
  value,
  max,
  color = "var(--accent)",
  width = 96,
  height = 6,
}: {
  value: number;
  max: number;
  color?: string;
  width?: number;
  height?: number;
}) {
  const w = Math.max(2, (value / (max || 1)) * width);
  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      style={{ display: "inline-block", verticalAlign: "middle" }}
      aria-hidden="true"
    >
      <rect x="0" y="0" width={width} height={height} rx={height / 2} fill="var(--line)" />
      <rect x="0" y="0" width={w} height={height} rx={height / 2} fill={color} />
    </svg>
  );
}

export function LaborSummary({
  projectId,
  summary,
  monthlySummary,
  workers,
  onSiteToday = 0,
  paymentsSummary,
  isLoading,
  month,
  onMonthChange,
  canEditNotes = false,
  canOpenWagesDiagram = false,
}: LaborSummaryProps) {
  const t = useTranslations("labor");
  const tWages = useTranslations("diagrams.wages");
  const tRole = useTranslations("labor.role.defaults");
  const locale = useLocale();
  const { closureFor } = useLaborMonthClosures();
  const [exportOpen, setExportOpen] = useState(false);
  const { notes, saveNote } = useProjectLaborPaymentNotes(projectId);
  const [noteDialog, setNoteDialog] = useState<{
    open: boolean;
    workerId: string;
    workerName: string;
    month: string;
  }>({ open: false, workerId: "", workerName: "", month: "" });
  const openNoteDialog = (workerId: string, workerName: string, ym: string) =>
    setNoteDialog({ open: true, workerId, workerName, month: ym });
  // Year filter — null = "All years". Only meaningful when month filter
  // is unset (we're in the all-history monthly-rollup view).
  const [selectedYear, setSelectedYear] = useState<number | null>(null);

  // month === "" → unbounded "all history" summary. Switch labels + headers
  // to a localized "All history" string and hide the Clear button.
  const isAllHistory = month === "";
  const periodLabel = isAllHistory
    ? t("filterMonthAll")
    : formatMonthLabel(month, locale);

  // Year filter buttons — derived from the per-month rollup so we only
  // show years that actually have data. DESC.
  const availableYears = useMemo(() => {
    const ys = new Set<number>();
    monthlySummary?.rows.forEach((r) => ys.add(r.year));
    return Array.from(ys).sort((a, b) => b - a);
  }, [monthlySummary]);

  // Filtered monthly rows (apply year filter if one is selected).
  const filteredMonthlyRows = useMemo(() => {
    const rows = monthlySummary?.rows ?? [];
    return selectedYear == null ? rows : rows.filter((r) => r.year === selectedYear);
  }, [monthlySummary, selectedYear]);

  // Max cost across visible month rows — drives MiniBar width so each
  // row's bar reads as a fraction of the busiest month.
  const maxMonthCost = useMemo(() => {
    return filteredMonthlyRows.reduce((m, r) => Math.max(m, r.total_cost), 1);
  }, [filteredMonthlyRows]);

  // Distinct worker count across the visible months — drives the grand
  // total row's "N workers" caption in all-history mode (where the
  // single-month per-worker `summary` is null).
  const distinctWorkerCount = useMemo(() => {
    const ids = new Set<string>();
    filteredMonthlyRows.forEach((r) => r.workers.forEach((w) => ids.add(w.worker_id)));
    return ids.size;
  }, [filteredMonthlyRows]);

  // Lookup table: worker_id → Worker (role column, and the sub-row rate when
  // an older API sends no per-month rate). We must NOT derive the rate from
  // total_cost / days_worked — that blends full days, half days, and
  // overrides into a misleading "effective" rate.
  const workerById = useMemo(() => {
    const m = new Map<string, Worker>();
    for (const w of workers ?? []) m.set(w.id, w);
    return m;
  }, [workers]);

  // Per-month expand/collapse state. Default: all months open so the
  // table reads as a complete ledger on first load — the chevron lets
  // the user collapse what they don't need.
  const [openMonths, setOpenMonths] = useState<Set<string>>(() => new Set());
  // Seed openMonths with every visible key on first non-empty render —
  // and reseed only when the visible set genuinely changes (e.g. year
  // filter narrows the rows). Storing the last-seeded signature in
  // state (not a ref) lets us safely call setState during render: React
  // discards this render and re-runs with the new state. See the
  // "Storing information from previous renders" pattern in the React
  // docs for useState.
  const [seededKeys, setSeededKeys] = useState<string>("");
  const visibleKeys = filteredMonthlyRows
    .map((r) => `${r.year}-${String(r.month).padStart(2, "0")}`)
    .join("|");
  if (visibleKeys && visibleKeys !== seededKeys) {
    setSeededKeys(visibleKeys);
    setOpenMonths(new Set(visibleKeys.split("|")));
  }
  const toggleMonth = (key: string) => {
    setOpenMonths((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  // KPI numbers: in all-history mode they roll up the monthly buckets
  // (filtered by year if set). In month mode they come from the per-worker
  // summary (existing behavior).
  const totalCost = isAllHistory
    ? filteredMonthlyRows.reduce((sum, r) => sum + r.total_cost, 0)
    : summary?.total_cost ?? 0;
  const totalDays = isAllHistory
    ? filteredMonthlyRows.reduce((sum, r) => sum + r.total_days, 0)
    : summary?.total_days ?? 0;
  // "across N workers" caption: distinct workers over the visible months in
  // all-history mode; the month's worker rows when a month is selected.
  const workerCount = isAllHistory ? distinctWorkerCount : summary?.rows.length ?? 0;

  // Bonus KPIs follow the same rule: all-history sums the visible months
  // (the single-month `summary` is null there, or holds the last month viewed).
  const totalBankedHours = isAllHistory
    ? filteredMonthlyRows.reduce((sum, r) => sum + (r.total_banked_hours ?? 0), 0)
    : summary?.total_banked_hours ?? 0;
  const totalBonusDays = isAllHistory
    ? filteredMonthlyRows.reduce((sum, r) => sum + (r.total_bonus_days ?? 0), 0)
    : summary?.total_bonus_days ?? 0;
  const totalBonusCost = isAllHistory
    ? filteredMonthlyRows.reduce((sum, r) => sum + (r.total_bonus_cost ?? 0), 0)
    : summary?.total_bonus_cost ?? 0;

  // ── Paid/Balance lookups (labor-payments-summary) ──────────────────────
  // Single-month mode: the one bucket matching the viewed month (or null
  // when nothing has been paid that month yet, or the fetch wasn't shared).
  const monthBucket = useMemo(
    () => findMonthBucket(paymentsSummary ?? null, month),
    [paymentsSummary, month],
  );
  const paidByWorkerId = useMemo(() => {
    const m = new Map<string, number>();
    for (const w of monthBucket?.workers ?? []) m.set(w.worker_id, w.paid);
    return m;
  }, [monthBucket]);
  // Grand-total Paid/Balance for the single-month footer — summed from the
  // same per-worker matches as the rows above (NOT the bucket's total_paid,
  // which also folds in unassigned payments that aren't attributable to any
  // row here — see the all-history rule below for where that belongs).
  const footerPaid = useMemo(() => {
    if (!summary) return 0;
    return summary.rows.reduce((sum, r) => sum + (paidByWorkerId.get(r.worker_id) ?? 0), 0);
  }, [summary, paidByWorkerId]);
  // Footer Balance is settled worker by worker (as monthSettlement does for
  // the month rows): what is still owed, with overpayments totalled apart so
  // one worker's overpayment never hides another's debt.
  const { footerBalance, footerOverpay } = useMemo(() => {
    let owed = 0;
    let over = 0;
    for (const r of summary?.rows ?? []) {
      const diff = r.total_cost - (paidByWorkerId.get(r.worker_id) ?? 0);
      if (diff > 0) owed += diff;
      else over -= diff;
    }
    return { footerBalance: owed, footerOverpay: over };
  }, [summary, paidByWorkerId]);

  // All-history mode: every bucket keyed by "yyyy-mm" so each visible month
  // header/sub-row can look up its own Paid figure in O(1).
  const bucketByMonthKey = useMemo(() => {
    const m = new Map<string, LaborPaymentsMonthBucket>();
    for (const b of paymentsSummary?.months ?? []) {
      if (b.year != null && b.month != null) {
        m.set(`${b.year}-${String(b.month).padStart(2, "0")}`, b);
      }
    }
    return m;
  }, [paymentsSummary]);
  // One rule for "Paid", in both modes: the payments linked to a worker
  // (what settles wages). Payments with no worker (e.g. a subcontractor's
  // labor invoice) or no service month settle nobody, so they stay out of the
  // month rows and the grand total and get their own line under it.
  // Deliberately no Balance column in this mode: recorded payments aren't
  // tracked per bonus day, so subtracting Paid from this table's
  // bonus-inclusive Total would produce a figure that doesn't reconcile —
  // Balance only appears in single-month mode, where both sides are scoped
  // to the same worker+month.
  const { workerPaidAllHistory, workerSplitAllHistory, otherLaborPaid } = useMemo(() => {
    const paid = { total: 0, ...emptySplit() };
    const other = { total: 0, count: 0, ...emptySplit() };
    for (const b of paymentsSummary?.months ?? []) {
      if (b.year == null || b.month == null) {
        // No service month: everything in it, worker or not, settles no month.
        if (selectedYear != null) continue;
        other.total += b.total_paid;
        other.count += b.unassigned_count + b.workers.reduce((n, w) => n + w.invoice_count, 0);
        addSplit(other, b, true);
        continue;
      }
      if (selectedYear != null && b.year !== selectedYear) continue;
      const linked = workerLinkedPaid(b);
      paid.total += linked;
      if (linked > 0.004) addSplit(paid, b, b.unassigned_paid <= 0.004);
      if (b.unassigned_paid > 0.004) {
        other.total += b.unassigned_paid;
        other.count += b.unassigned_count;
        addSplit(other, b, linked <= 0.004);
      }
    }
    return { workerPaidAllHistory: paid.total, workerSplitAllHistory: paid, otherLaborPaid: other };
  }, [paymentsSummary, selectedYear]);
  const paymentsHref = `/${locale}/projects/${projectId}/labor?tab=payments`;

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-8">
        <Loader2 size={20} className="animate-spin" style={{ color: "var(--muted)" }} />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Supplement banner — only shown when there are banked hours */}
      {totalBankedHours > 0 && (
        <div className="rounded-lg bg-[var(--warning-tint)] p-4">
          <p className="text-[13px] font-medium">
            {t("supplement.banner", {
              banked: totalBankedHours,
              bonusDays: formatBonusDays(totalBonusDays, locale),
              count: totalBonusDays,
              bonusCost: formatEUR(totalBonusCost),
            })}
          </p>
          <p className="mt-1 text-[12px]" style={{ color: "var(--ink-2)" }} data-testid="supplement-banner-rule">
            {t("supplement.bannerRule")}
          </p>
        </div>
      )}

      {/* KPI Row — 3 base cards + bonus-cost card */}
      {/* KPI grid — total labor cost leads as a full-width hero on mobile, the
          rest sit in a compact 2-up grid so the summary isn't a tall stack. */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:gap-4">
        <div className="folio-card col-span-2 p-5 lg:col-span-1">
          <div className="label-cap">{t("totalLaborCost")}</div>
          <div className="font-display num mt-2 text-[28px] font-medium leading-none">
            {formatEUR(totalCost)}
          </div>
          <div className="num mt-2 text-[11px]" style={{ color: "var(--positive)" }}>
            {periodLabel}
          </div>
          <div className="mt-0.5 text-[11px]" style={{ color: "var(--muted)" }} data-testid="total-labor-cost-basis">
            {t("totalLaborCostBasis")}
          </div>
        </div>
        <div className="folio-card p-4 lg:p-5">
          <div className="label-cap">{t("workerDays")}</div>
          <div className="font-display num mt-2 text-[22px] font-medium leading-none lg:text-[28px]">
            {formatDays(totalDays, locale)}
          </div>
          <div className="num mt-2 text-[11px]" style={{ color: "var(--muted)" }}>
            {t("acrossWorkers", { n: workerCount })}
          </div>
        </div>
        <div className="folio-card p-4 lg:p-5">
          <div className="label-cap">{t("onSiteToday")}</div>
          <div className="font-display num mt-2 text-[22px] font-medium leading-none lg:text-[28px]">
            {onSiteToday}
          </div>
          <div className="num mt-2 text-[11px]" style={{ color: "var(--muted)" }}>
            {t("workersLogged", { n: onSiteToday })}
          </div>
        </div>
        {/* Bonus cost KPI — always rendered to keep grid stable; value is 0 when no supplements */}
        <div className="folio-card p-4 lg:p-5">
          <div className="label-cap">{t("supplement.bonusCost")}</div>
          <div
            className="font-display num mt-2 text-[22px] font-medium leading-none lg:text-[28px]"
            style={{ color: "var(--accent-ink)" }}
          >
            {formatEUR(totalBonusCost)}
          </div>
          <div className="num mt-2 text-[11px]" style={{ color: "var(--muted)" }}>
            {t("supplement.bonusDaysSubtitle", {
              days: formatBonusDays(totalBonusDays, locale),
              count: totalBonusDays,
            })}
          </div>
        </div>
      </div>

      {/* Year filter — only shown when no specific month filter is active.
          Buttons derived from the data; horizontal scroll on overflow so
          mobile stays clean even when there are many years. */}
      {isAllHistory && availableYears.length > 0 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1" data-testid="year-filter-row">
          <button
            type="button"
            onClick={() => setSelectedYear(null)}
            className={`stamp num shrink-0 ${selectedYear == null ? "on" : ""}`}
            aria-pressed={selectedYear == null}
          >
            {t("summaryAllYears")}
          </button>
          {availableYears.map((y) => (
            <button
              key={y}
              type="button"
              onClick={() => setSelectedYear(y)}
              className={`stamp num shrink-0 ${selectedYear === y ? "on" : ""}`}
              aria-pressed={selectedYear === y}
            >
              {y}
            </button>
          ))}
        </div>
      )}

      {/* "Chốt tháng" for the viewed month: close button + checklist, or the
          closed badge, reopen, and the changes made after closing. */}
      {!isAllHistory && (
        <MonthClosurePanel
          projectId={projectId}
          month={month}
          owed={summary ? footerBalance : null}
          unsettledPayments={unsettledPaymentCount(paymentsSummary, month)}
        />
      )}

      {/* Summary table */}
      <div className="folio-card overflow-hidden">
        <div
          className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4"
          style={{ borderColor: "var(--line)" }}
        >
          <div className="flex items-center gap-3">
            <h3 className="font-display text-[18px] font-medium tracking-tight">
              {isAllHistory
                ? selectedYear == null
                  ? t("summaryAllHistoryTitle")
                  : t("summaryYearTitle", { year: selectedYear })
                : t("monthlySummary", { month: periodLabel })}
            </h3>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2">
            {/* S3-WEB-19: the site's wages diagram, a page of its own. */}
            {canOpenWagesDiagram && (
              <Link
                href={`/${locale}/projects/${projectId}/diagrams/wages`}
                className="inline-flex min-h-11 items-center text-sm font-medium text-[var(--accent-ink)] underline-offset-4 hover:underline sm:min-h-6"
                data-testid="labor-wages-diagram-link"
              >
                {tWages("link")}
              </Link>
            )}
            {/* The app's own month picker: the hidden <input type="month"> +
                showPicker() did nothing in Firefox and Safari on macOS. */}
            <MonthPickerPopover value={month} onChange={onMonthChange}>
              <button type="button" className="folio-month-picker" aria-label={t("filterMonth")}>
                <Calendar size={14} aria-hidden="true" />
                <span className="num">
                  {isAllHistory ? t("summaryMonthPickerAll") : periodLabel}
                </span>
                <ChevronDown
                  size={14}
                  aria-hidden="true"
                  style={{ color: "var(--muted)", marginLeft: 2 }}
                />
              </button>
            </MonthPickerPopover>
            {!isAllHistory && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => onMonthChange("")}
                aria-label={t("filterMonthClear")}
                title={t("filterMonthClear")}
              >
                <X className="h-4 w-4" />
              </Button>
            )}
            {workerCount > 0 && !isAllHistory && (
              <span className="stamp num">{t("workersBadge", { n: workerCount })}</span>
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={() => setExportOpen(true)}
            >
              {t("export.button")}
            </Button>
          </div>
        </div>

        {/* Conditional body: month-grouped rows in all-history mode,
            per-worker table when a specific month is selected. */}
        {isAllHistory ? (
          filteredMonthlyRows.length === 0 ? (
            <div className="px-5 py-8 text-center text-[13px]" style={{ color: "var(--muted)" }}>
              {t("noEntries")}
            </div>
          ) : (
            <div className="overflow-x-auto">
              {/* Phones drop the crew avatars (3rd column); below 1280px the cost
                  bar (5th) goes too, so TOTAL and PAID fit without a sideways scroll
                  on tablets and small laptops. */}
              <table
                className="ledger [&_tr>*:nth-child(3)]:hidden [&_tr>*:nth-child(5)]:hidden sm:[&_tr>*:nth-child(3)]:table-cell xl:[&_tr>*:nth-child(5)]:table-cell"
                data-testid="labor-monthly-table"
              >
                <thead>
                  <tr>
                    <th style={{ width: 32 }} />
                    <th>{t("summaryMonthColumn")}</th>
                    <th>{t("summaryCrewColumn")}</th>
                    <th style={{ textAlign: "right" }}>{t("daysWorked")}</th>
                    <th>{t("summaryCostColumn")}</th>
                    <th style={{ textAlign: "right" }}>{t("totalCost")}</th>
                    <th style={{ textAlign: "right" }}>{t("payments.paid")}</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredMonthlyRows.flatMap((row) => {
                    const ym = `${row.year}-${String(row.month).padStart(2, "0")}`;
                    const open = openMonths.has(ym);
                    const bucket = bucketByMonthKey.get(ym);
                    const monthPaid = bucket ? workerLinkedPaid(bucket) : 0;
                    const monthUnassignedCount = bucket?.unassigned_count ?? 0;
                    // Warn on CLOSED months whose charges aren't fully settled.
                    // The current month is excluded — being mid-month unpaid is
                    // normal, not a problem to flag. Compares against the same
                    // total this table displays; 1-cent epsilon absorbs rounding.
                    const now = new Date();
                    const isPastMonth = row.year < now.getFullYear() || (row.year === now.getFullYear() && row.month < now.getMonth() + 1);
                    // Settled worker by worker: one worker's overpayment must
                    // not hide another's debt (so both stamps can show).
                    const { shortfall: monthShortfall, overpay: monthOverpay } =
                      monthSettlement(row.workers, bucket);
                    const showUnpaidWarning = isPastMonth && monthShortfall > 0.01;
                    // Warn on ANY month where a worker was paid more than
                    // their charges — unlike the unpaid case, overpaying is
                    // anomalous even mid-month, so the current month is not
                    // excluded. Same 1-cent epsilon as the shortfall check.
                    const showOverpaidWarning = monthOverpay > 0.01;
                    const closure = closureFor(ym);
                    const rows: React.ReactNode[] = [
                      <tr
                        key={`row-${ym}`}
                        onClick={() => onMonthChange(ym)}
                        title={t("summaryDrillDown")}
                        data-testid={`month-row-${ym}`}
                        className="month-row"
                        style={{ cursor: "pointer" }}
                      >
                        {/* Chevron — toggles per-worker breakdown. Stops
                            propagation so the row click still drills the
                            user into the single-month view. The whole cell
                            takes the mouse click; the button inside gives
                            keyboard and screen-reader users the same toggle
                            (its click, also from Enter or Space, bubbles to
                            the cell's handler). */}
                        <td
                          style={{ paddingRight: 0, color: "var(--muted)", width: 32 }}
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleMonth(ym);
                          }}
                        >
                          <button
                            type="button"
                            aria-expanded={open}
                            aria-label={t("summaryToggleBreakdown")}
                            title={t("summaryToggleBreakdown")}
                            data-testid={`month-toggle-${ym}`}
                            className="inline-flex rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            style={{ color: "inherit", cursor: "pointer" }}
                          >
                            <span
                              style={{
                                display: "inline-block",
                                transition: "transform 160ms ease",
                                transform: `rotate(${open ? 90 : 0}deg)`,
                              }}
                            >
                              <ChevronRight size={14} aria-hidden="true" />
                            </span>
                          </button>
                        </td>
                        <td className="font-display text-[14px] font-semibold tracking-tight">
                          {/* The row opens the month on click; this button
                              gives keyboard and screen-reader users the same. */}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onMonthChange(ym);
                            }}
                            title={t("summaryDrillDown")}
                            data-testid={`month-open-${ym}`}
                            className="rounded-sm text-left hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            style={{ color: "inherit", font: "inherit", cursor: "pointer" }}
                          >
                            {formatYearMonthLabel(row, locale)}
                          </button>
                          {closure && (
                            <span
                              className={`stamp num ml-2 whitespace-nowrap ${closure.edited_after_close > 0 ? "warning" : "positive"}`}
                              title={t("monthClose.closedBadge", { month: formatClosureMonth(ym) })}
                              data-testid={`month-closed-stamp-${ym}`}
                            >
                              {closure.edited_after_close > 0
                                ? t("monthClose.closedStampEdited", { count: closure.edited_after_close })
                                : t("monthClose.closedStamp")}
                            </span>
                          )}
                          {(showUnpaidWarning || showOverpaidWarning) && (
                            // Under the month on a phone, beside it from sm up; a stamp
                            // never wraps inside its pill.
                            <span className="mt-1 flex flex-wrap gap-2 sm:ml-2 sm:mt-0 sm:inline-flex sm:align-middle">
                              {showUnpaidWarning && (
                                <span
                                  className="stamp warning num whitespace-nowrap"
                                  title={t("summaryUnpaidWarningTitle")}
                                  data-testid={`month-unpaid-warning-${ym}`}
                                >
                                  {t("summaryUnpaidWarning", { amount: formatEUR(monthShortfall) })}
                                </span>
                              )}
                              {showOverpaidWarning && (
                                <span
                                  className="stamp negative num whitespace-nowrap"
                                  title={t("summaryOverpaidWarningTitle")}
                                  data-testid={`month-overpaid-warning-${ym}`}
                                >
                                  {t("summaryOverpaidWarning", { amount: formatEUR(monthOverpay) })}
                                </span>
                              )}
                            </span>
                          )}
                        </td>
                        {/* Avatar stack + "N workers" caption. The stack
                            previews who was on site that month so a
                            collapsed row still tells a story. */}
                        <td>
                          <div style={{ display: "inline-flex", alignItems: "center" }}>
                            {row.workers.map((w, i) => (
                              <span
                                key={w.worker_id}
                                className="avatar"
                                title={`${w.worker_name} · ${t("daysShort", { n: formatDays(w.days_worked, locale) })} · ${formatEUR(w.total_cost)}`}
                                style={{
                                  background: workerColor(w.worker_id),
                                  width: 22,
                                  height: 22,
                                  fontSize: 10,
                                  marginLeft: i ? -6 : 0,
                                  border: "2px solid var(--card-paper)",
                                }}
                              >
                                {personInitials(w.worker_name)}
                              </span>
                            ))}
                            <span
                              className="num text-[11px]"
                              style={{ color: "var(--muted)", alignSelf: "center", marginLeft: 8 }}
                            >
                              {t("workersBadge", { n: row.workers.length })}
                            </span>
                          </div>
                        </td>
                        {/* Days cell intentionally blank on the month row
                            — per-worker day counts live in the sub-rows
                            below; the header is kept only to keep the
                            sub-row numbers aligned in this column. */}
                        <td />
                        <td>
                          <MiniBar value={row.total_cost} max={maxMonthCost} width={96} height={6} />
                        </td>
                        <td
                          className="num text-[13px] font-semibold tabular-nums"
                          style={{ textAlign: "right" }}
                        >
                          {formatEUR(row.total_cost)}
                        </td>
                        <td
                          className="num text-[13px] font-medium tabular-nums"
                          style={{ textAlign: "right" }}
                        >
                          {monthPaid > 0 ? (
                            formatEUR(monthPaid)
                          ) : (
                            <span style={{ color: "var(--muted)" }}>—</span>
                          )}
                          {monthUnassignedCount > 0 && (
                            <span
                              className="num"
                              style={{ marginLeft: 6, fontSize: 10.5, color: "var(--muted)" }}
                            >
                              {t("summaryUnassignedHint", { n: monthUnassignedCount })}
                            </span>
                          )}
                          {/* The split covers the whole bucket: shown only when
                              the bucket holds no unassigned payment, so it never
                              adds up to more than the Paid figure above. */}
                          {(bucket?.unassigned_paid ?? 0) <= 0.004 && (
                            <PaidSplitCaption
                              company={bucket?.company_paid ?? 0}
                              personal={bucket?.personal_paid ?? 0}
                              testId={`month-paid-split-${ym}`}
                            />
                          )}
                        </td>
                      </tr>,
                    ];
                    if (open) {
                      for (const w of row.workers) {
                        const color = workerColor(w.worker_id);
                        // Configured daily rate — NOT total_cost / days_worked,
                        // which averages full + half + override shifts into
                        // a fractional value that doesn't match what the user
                        // actually pays per day. The rate in force that month
                        // (from the API: first and last day, "A → B" when it
                        // changed mid-month), never today's rate on a past
                        // month. An older API without it falls back to the
                        // worker's current rate.
                        const worker = workerById.get(w.worker_id);
                        const rate = w.daily_rate ?? (worker ? worker.current_daily_rate ?? worker.daily_rate : undefined);
                        const startRate = w.month_start_rate;
                        const rateLabel =
                          rate != null && startRate != null && startRate > 0 && Math.abs(startRate - rate) >= 0.005
                            ? `${formatEUR(startRate)} → ${formatEUR(rate)}`
                            : formatEUR(rate ?? 0);
                        const workerPaid =
                          bucket?.workers.find((wb) => wb.worker_id === w.worker_id)?.paid ?? 0;
                        rows.push(
                          <tr
                            key={`sub-${ym}-${w.worker_id}`}
                            data-testid={`worker-subrow-${ym}-${w.worker_id}`}
                            style={{ background: "rgba(0,0,0,.015)" }}
                          >
                            <td />
                            <td
                              style={{
                                paddingLeft: 16,
                                position: "relative",
                                border: "none",
                                paddingTop: 6,
                                paddingBottom: 6,
                              }}
                            >
                              {/* Tinted left rail keys each subrow to its
                                  worker color so the avatar + bar + name
                                  read as one unit. */}
                              <span
                                aria-hidden="true"
                                style={{
                                  position: "absolute",
                                  left: 4,
                                  top: 0,
                                  bottom: 0,
                                  width: 2,
                                  background: color,
                                  opacity: 0.45,
                                }}
                              />
                              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                                <span
                                  className="avatar"
                                  style={{ background: color, width: 20, height: 20, fontSize: 9.5 }}
                                >
                                  {personInitials(w.worker_name)}
                                </span>
                                <div
                                  className="text-[12.5px]"
                                  style={{ color: "var(--ink-2)", lineHeight: 1.2 }}
                                >
                                  {w.worker_name}
                                </div>
                                {canEditNotes && (
                                  <PaymentNoteButton
                                    hasNote={!!notes[paymentNoteKey(w.worker_id, ym)]}
                                    onClick={() => openNoteDialog(w.worker_id, w.worker_name, ym)}
                                    testId={`summary-note-button-${ym}-${w.worker_id}`}
                                  />
                                )}
                              </div>
                            </td>
                            <td
                              className="num text-[11.5px]"
                              style={{ color: "var(--muted)", border: "none", paddingTop: 6, paddingBottom: 6 }}
                            >
                              {rate != null && rate > 0 ? t("summaryPerDay", { rate: rateLabel }) : ""}
                            </td>
                            <td
                              className="num text-[12.5px] tabular-nums"
                              style={{ textAlign: "right", border: "none", paddingTop: 6, paddingBottom: 6 }}
                            >
                              {formatDays(w.days_worked, locale)}
                            </td>
                            <td style={{ border: "none", paddingTop: 6, paddingBottom: 6 }}>
                              <MiniBar
                                value={w.total_cost}
                                max={maxMonthCost}
                                width={96}
                                height={4}
                                color={color}
                              />
                            </td>
                            <td
                              className="num text-[12.5px] font-medium tabular-nums"
                              style={{ textAlign: "right", border: "none", paddingTop: 6, paddingBottom: 6 }}
                            >
                              {formatEUR(w.total_cost)}
                              {(w.bonus_cost ?? 0) > 0 && (
                                <div
                                  className="text-[10.5px] font-normal"
                                  style={{ color: "var(--muted)" }}
                                  data-testid={`worker-subrow-bonus-${ym}-${w.worker_id}`}
                                >
                                  {t("supplement.bonusLine", {
                                    cost: formatEUR(w.bonus_cost ?? 0),
                                    days: formatBonusDays(w.bonus_days ?? 0, locale),
                                    hours: w.banked_hours ?? 0,
                                  })}
                                </div>
                              )}
                            </td>
                            <td
                              className="num text-[12.5px] font-medium tabular-nums"
                              style={{ textAlign: "right", border: "none", paddingTop: 6, paddingBottom: 6 }}
                            >
                              {workerPaid > 0 ? (
                                formatEUR(workerPaid)
                              ) : (
                                <span style={{ color: "var(--muted)" }}>—</span>
                              )}
                            </td>
                          </tr>,
                        );
                        const subNote = notes[paymentNoteKey(w.worker_id, ym)];
                        if (subNote) {
                          // Own full-width row so the note never lives in the narrow name column.
                          rows.push(
                            <tr key={`note-${ym}-${w.worker_id}`} style={{ background: "rgba(0,0,0,.015)" }}>
                              <td />
                              <td colSpan={6} style={{ border: "none", paddingTop: 0, paddingBottom: 8, paddingLeft: 16 }}>
                                <PaymentNote
                                  note={subNote}
                                  workerName={w.worker_name}
                                  testId={`summary-payment-note-${ym}-${w.worker_id}`}
                                  className="sticky left-4 !max-w-none !w-[min(480px,calc(100vw-6rem))]"
                                />
                              </td>
                            </tr>,
                          );
                        }
                      }
                    }
                    return rows;
                  })}
                </tbody>
                <tfoot>
                  <tr style={{ background: "var(--paper-2)" }}>
                    <td />
                    <td className="font-medium">{t("grandTotal")}</td>
                    <td style={{ color: "var(--muted)" }}>
                      {t("workersBadge", { n: distinctWorkerCount })}
                    </td>
                    <td className="num font-medium" style={{ textAlign: "right" }}>
                      {formatDays(totalDays, locale)}
                    </td>
                    <td />
                    <td
                      className="num font-medium tabular-nums"
                      style={{ textAlign: "right", color: "var(--accent-ink)" }}
                    >
                      {formatEUR(totalCost)}
                    </td>
                    <td
                      className="num font-medium tabular-nums"
                      style={{ textAlign: "right" }}
                    >
                      {workerPaidAllHistory > 0 ? formatEUR(workerPaidAllHistory) : "—"}
                      {workerSplitAllHistory.exact && (
                        <PaidSplitCaption
                          company={workerSplitAllHistory.company}
                          personal={workerSplitAllHistory.personal}
                          testId="all-history-paid-split"
                        />
                      )}
                    </td>
                  </tr>
                  {otherLaborPaid.total > 0.004 && (
                    <tr data-testid="labor-unassigned-paid-row">
                      <td />
                      <td className="text-[12.5px]" style={{ color: "var(--ink-2)" }}>
                        <div>
                          {t("summaryUnassignedLabor", { n: otherLaborPaid.count })}
                        </div>
                        <Link
                          href={paymentsHref}
                          className="text-[12px] font-medium hover:underline"
                          style={{ color: "var(--accent-ink)" }}
                          data-testid="labor-unassigned-paid-assign"
                        >
                          {t("summaryUnassignedLaborAssign")}
                        </Link>
                      </td>
                      <td />
                      <td />
                      <td />
                      <td />
                      <td className="num tabular-nums" style={{ textAlign: "right" }}>
                        {formatEUR(otherLaborPaid.total)}
                        {otherLaborPaid.exact && (
                          <PaidSplitCaption
                            company={otherLaborPaid.company}
                            personal={otherLaborPaid.personal}
                            testId="labor-unassigned-paid-split"
                          />
                        )}
                      </td>
                    </tr>
                  )}
                </tfoot>
              </table>
            </div>
          )
        ) : !summary || summary.rows.length === 0 ? (
          <div className="px-5 py-8 text-center text-[13px]" style={{ color: "var(--muted)" }}>
            {t("noEntries")}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="ledger">
              <thead>
                <tr>
                  <th>{t("workerName")}</th>
                  <th>{t("role.label")}</th>
                  <th style={{ textAlign: "right" }}>{t("daysWorked")}</th>
                  <th style={{ textAlign: "right" }}>{t("totalCost")}</th>
                  <th style={{ textAlign: "right" }}>{t("payments.paid")}</th>
                  <th style={{ textAlign: "right" }}>{t("payments.balance")}</th>
                  <th style={{ textAlign: "right" }}>{t("supplement.bonusDays")}</th>
                </tr>
              </thead>
              <tbody>
                {summary.rows.map((row) => {
                  const initials = personInitials(row.worker_name);
                  // Role comes from the workers list (summary rows carry
                  // only id + name). Default seed roles resolve through
                  // the locale map, custom roles display their DB name.
                  const rowWorker = workerById.get(row.worker_id);
                  const rowRoleKey = rowWorker
                    ? resolveDefaultRoleI18nKey({ id: rowWorker.role_id, name: rowWorker.role_name, slug: rowWorker.role_slug })
                    : null;
                  const roleName = rowRoleKey ? tRole(rowRoleKey) : rowWorker?.role_name;
                  // Paid matched by worker_id within the viewed month's
                  // bucket; Balance is this row's already-rendered Total
                  // minus Paid — never recompute the cost side.
                  const rowPaid = paidByWorkerId.get(row.worker_id) ?? 0;
                  const rowBalance = row.total_cost - rowPaid;
                  const rowNote = notes[paymentNoteKey(row.worker_id, month)];
                  return (
                    <Fragment key={row.worker_id}>
                    <tr>
                      <td>
                        <div className="flex items-center gap-3">
                          <div className="avatar">{initials}</div>
                          <span>{row.worker_name}</span>
                          {canEditNotes && (
                            <PaymentNoteButton
                              hasNote={!!notes[paymentNoteKey(row.worker_id, month)]}
                              onClick={() => openNoteDialog(row.worker_id, row.worker_name, month)}
                              testId={`summary-note-button-${month}-${row.worker_id}`}
                            />
                          )}
                        </div>
                      </td>
                      <td style={{ color: "var(--muted)" }}>{roleName ?? "—"}</td>
                      <td className="num" style={{ textAlign: "right" }}>
                        {formatDays(row.days_worked, locale)}
                      </td>
                      <td className="num font-medium" style={{ textAlign: "right" }}>
                        {formatEUR(row.total_cost)}
                      </td>
                      <td className="num" style={{ textAlign: "right" }}>
                        {rowPaid > 0 ? (
                          formatEUR(rowPaid)
                        ) : (
                          <span style={{ color: "var(--muted)" }}>—</span>
                        )}
                      </td>
                      {/* Negative balance = this worker was paid more than the
                          month's charge — tint it as an overpay so it can't be
                          misread as money still owed. */}
                      <td
                        className="num font-medium"
                        style={{
                          textAlign: "right",
                          ...(rowBalance < -0.01
                            ? { color: "var(--negative)" }
                            : {}),
                        }}
                        title={rowBalance < -0.01 ? t("summaryOverpaidWarningTitle") : undefined}
                        data-testid={rowBalance < -0.01 ? `worker-overpaid-${row.worker_id}` : undefined}
                      >
                        {formatEUR(rowBalance)}
                      </td>
                      <td className="num" style={{ textAlign: "right" }}>
                        {row.banked_hours > 0 ? (
                          <div className="flex flex-col items-end">
                            <span>{row.bonus_full_days}F + {row.bonus_half_days}H</span>
                            <span className="text-xs text-muted-foreground">
                              {row.banked_hours}h · {formatEUR(row.bonus_cost)}
                            </span>
                          </div>
                        ) : (
                          <span style={{ color: "var(--muted)" }}>—</span>
                        )}
                      </td>
                    </tr>
                    {rowNote && (
                      <tr>
                        <td colSpan={7} style={{ borderTop: "none", paddingTop: 0 }}>
                          <PaymentNote
                            note={rowNote}
                            workerName={row.worker_name}
                            testId={`summary-payment-note-${month}-${row.worker_id}`}
                            className="sticky left-10 !max-w-none !w-[min(480px,calc(100vw-7rem))]"
                          />
                        </td>
                      </tr>
                    )}
                    </Fragment>
                  );
                })}
              </tbody>
              <tfoot>
                <tr style={{ background: "var(--paper-2)" }}>
                  <td colSpan={2} className="font-medium">
                    {t("grandTotal")}
                  </td>
                  <td className="num font-medium" style={{ textAlign: "right" }}>
                    {formatDays(summary.total_days, locale)}
                  </td>
                  <td className="num font-medium" style={{ textAlign: "right", color: "var(--accent-ink)" }}>
                    {formatEUR(summary.total_cost)}
                  </td>
                  <td className="num font-medium" style={{ textAlign: "right" }}>
                    {footerPaid > 0 ? formatEUR(footerPaid) : "—"}
                  </td>
                  <td className="num font-medium" style={{ textAlign: "right", color: "var(--accent-ink)" }}>
                    {formatEUR(footerBalance)}
                    {footerOverpay > 0.01 && (
                      <div style={{ marginTop: 4 }}>
                        <span
                          className="stamp negative num whitespace-nowrap"
                          title={t("summaryOverpaidWarningTitle")}
                          data-testid="footer-overpaid"
                        >
                          {t("summaryOverpaidWarning", { amount: formatEUR(footerOverpay) })}
                        </span>
                      </div>
                    )}
                  </td>
                  <td className="num font-medium" style={{ textAlign: "right", color: "var(--accent-ink)" }}>
                    {totalBonusCost > 0 ? formatEUR(totalBonusCost) : "—"}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>
      <LaborExportDialog
        projectId={projectId}
        open={exportOpen}
        onOpenChange={setExportOpen}
      />
      <LaborPaymentNoteDialog
        open={noteDialog.open}
        onOpenChange={(open) => setNoteDialog((prev) => ({ ...prev, open }))}
        workerName={noteDialog.workerName}
        periodLabel={noteDialog.month ? formatMonthLabel(noteDialog.month, locale) : ""}
        initialNote={notes[paymentNoteKey(noteDialog.workerId, noteDialog.month)] ?? ""}
        onSave={(note) => saveNote(noteDialog.workerId, noteDialog.month, note)}
      />
    </div>
  );
}
