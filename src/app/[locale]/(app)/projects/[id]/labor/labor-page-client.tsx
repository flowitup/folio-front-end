"use client";

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useTranslations } from "next-intl";
import { useParams, usePathname, useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { useProject } from "@/context/ProjectContext";
import { can, canManageLaborRoles } from "@/lib/auth/permissions";
import { Plus, Loader2, Download } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ErrorState } from "@/components/ui/error-state";

import { WorkerList } from "@/components/labor/worker-list";
import { AddWorkerDialog } from "@/components/labor/add-worker-dialog";
import { AttendanceTable } from "@/components/labor/attendance-table";
import { AttendanceCalendar } from "@/components/labor/attendance-calendar";
import { ViewToggle, type AttendanceViewMode } from "@/components/labor/view-toggle";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { LogDayDialog } from "@/components/labor/log-day-dialog";
import { EditAttendanceDialog } from "@/components/labor/edit-attendance-dialog";
import { LaborSummary } from "@/components/labor/labor-summary";
import { LaborPaymentsTab } from "@/components/labor/labor-payments-tab";

import { ActivityDialog } from "@/components/labor/activity-dialog";
import { ConfirmDeleteDialog } from "@/components/labor/confirm-delete-dialog";
import { LaborExportDialog } from "@/components/labor/labor-export-dialog";
import { ChangeRequestsPanel, RefuseChangeDialog, RejectEntryDialog } from "@/components/labor/change-requests-panel";
import type { ChangeRequestActions } from "@/components/labor/labor-entry-card";

import type { AttendanceChangeRequest, Worker, LaborEntry, LaborActivity, LaborDayDescription, LaborSummaryResponse, LaborMonthlySummaryResponse, LaborPaymentsSummaryResponse, CreateWorkerPayload, UpdateWorkerPayload, UpdateAttendancePayload } from "@/types/labor";
import type { LaborRole } from "@/types/labor-role";
import {
  fetchWorkers,
  createWorker,
  updateWorker,
  deleteWorker,
  reactivateWorker,
  fetchLaborEntries,
  updateAttendance,
  deleteAttendance,
  validateAttendance,
  rejectAttendance,
  fetchLaborSummary,
  fetchLaborMonthlySummary,
  fetchLaborPaymentsSummary,
  fetchLaborActivities,
  createLaborActivity,
  updateLaborActivity,
  deleteLaborActivity,
  fetchLaborDayDescriptions,
  setLaborDayDescription,
} from "@/lib/api/labor";
import { toDateKey } from "@/lib/utils/calendar-month";
import { rateLimitErrorMessage } from "@/lib/api/rate-limit";
import { fetchProjectById } from "@/lib/api/projects";
import { fetchLaborRolesAction } from "@/components/labor/labor-role-actions";
import { upsertLaborRole } from "@/components/labor/labor-role-helpers";
import { useAttendanceChangeRequests } from "./use-attendance-change-requests";
import { DayRoster } from "@/components/labor/day-roster";
import { WeekPlanTab } from "@/components/labor/week-plan/week-plan-tab";
import { LaborMonthClosureContext, useLaborMonthClosuresState } from "@/components/labor/month-closure-context";

type TabType = "workers" | "attendance" | "weekPlan" | "summary" | "payments" | "roster";

function monthToRange(month: string) {
  if (!month) return { from: undefined, to: undefined };
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  if (!match) return { from: undefined, to: undefined };
  const [, y, m] = match.map(Number);
  const lastDay = new Date(y, m, 0).getDate();
  return {
    from: `${month}-01`,
    to: `${month}-${String(lastDay).padStart(2, '0')}`,
  };
}

interface LaborPageClientProps {
  /**
   * "Today" as a YYYY-MM-DD string, computed server-side by page.tsx. Passed
   * down to DayRoster so its initial date never calls `new Date()` during
   * render — that would read the container's (often UTC) clock during SSR
   * and the browser's local clock during hydration, mismatching across
   * midnight (React #418 — see the FE hydration date-formatting note).
   */
  initialDate: string;
}

export function LaborPageClient({ initialDate }: LaborPageClientProps) {
  const t = useTranslations("labor");
  const tCommon = useTranslations("common");
  const tErrors = useTranslations("errors.unavailable");
  const params = useParams();
  const projectId = params.id as string;
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { user } = useAuth();
  const { projects, isLoading: isProjectContextLoading } = useProject();

  // Permission check — use EFFECTIVE per-project permissions (global role UNION
  // this project's membership-role perms), not just the global JWT permissions,
  // so a user invited as a project admin/manager can manage labor here.
  //
  // `projects` starts empty while ProjectContext is still fetching, so
  // `projectPerms` (and therefore every `can(...)` below) would read as
  // false for EVERY persona — including a manager — until it resolves.
  // Anything derived from these must wait for `isProjectContextLoading` to
  // go false before it's trusted (see the persona/tab effect below).
  const projectPerms = projects.find((p) => p.id === projectId)?.my_permissions;
  const canManageLabor = can("project:manage_labor", user?.permissions, projectPerms);
  // Payments tab mutations are invoice writes (record payment, quick-assign
  // worker/month), so they're gated on the invoices permission — same flag
  // the Invoices page uses — not the labor-entry permission above.
  const canManageInvoices = can("project:manage_invoices", user?.permissions, projectPerms);
  const canViewPay = can("project:view_pay", user?.permissions, projectPerms);
  // Member persona (D3): no manage_labor and no view_pay in my_permissions —
  // sees only the day roster (name, presence, hours, day type), never money.
  // Manager/admin (or a D8 grantee with view_pay) keeps the full tab set.
  // Also excludes a D8 grantee with manage_invoices-only (no manage_labor,
  // no view_pay): they were explicitly granted invoice rights and still need
  // the Payments tab, even without labor visibility.
  const isMemberPersona = !canManageLabor && !canViewPay && !canManageInvoices;

  // Closed months ("Chốt tháng", QĐ-10): readable by whoever sees the whole
  // project's labor; closing / reopening needs manage_labor. Every save into a
  // closed month below asks "Tháng X đã chốt. Vẫn lưu?" first.
  const monthClosures = useLaborMonthClosuresState({
    projectId,
    enabled: !isProjectContextLoading && (canManageLabor || canViewPay),
    canManage: canManageLabor,
  });
  const { confirmWrite: confirmClosedMonthWrite, refresh: refreshClosures } = monthClosures.api;

  // State. `activeTab` is seeded with a placeholder and corrected by the
  // persona effect below the FIRST time ProjectContext resolves — never
  // derived from `isMemberPersona` here, since that reads as true (member)
  // for every persona before `projects` has loaded, and a `useState`
  // initializer only runs once (it would latch a manager onto "roster").
  const [activeTab, setActiveTab] = useState<TabType>("summary");
  // Tracks the last persona the tab was reconciled against — undefined
  // until ProjectContext resolves for the first time. Lets the effect tell
  // "still loading" apart from "persona genuinely flipped".
  const reconciledMemberPersonaRef = useRef<boolean | undefined>(undefined);
  useEffect(() => {
    if (isProjectContextLoading) return;
    if (reconciledMemberPersonaRef.current === isMemberPersona) return;
    reconciledMemberPersonaRef.current = isMemberPersona;
    // A member starts on the roster (their other tab is the read-only weekly
    // plan). Anyone else keeps a tab already chosen (a ?tab= deep link consumed
    // while the projects were still loading) and only leaves the member-only
    // roster.
    setActiveTab((prev) => (isMemberPersona ? "roster" : prev === "roster" ? "summary" : prev));
  }, [isProjectContextLoading, isMemberPersona]);

  const [isLoading, setIsLoading] = useState(true);
  const [isTabLoading, setIsTabLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A failed read shows "Thử lại" in place of what it feeds, never empty lists
  // or "0,00 €" as if they were the site's figures (J1-002, po.md §7.1).
  const [workersFailed, setWorkersFailed] = useState(false);
  const [entriesFailed, setEntriesFailed] = useState(false);
  const [summaryFailed, setSummaryFailed] = useState(false);

  // Workers state
  const [workers, setWorkers] = useState<Worker[]>([]);
  // Set after the first successful worker load: "no workers yet" is never shown while loading.
  const [workersLoaded, setWorkersLoaded] = useState(false);
  const [showAddWorker, setShowAddWorker] = useState(false);
  const [editWorker, setEditWorker] = useState<Worker | null>(null);

  // The project's company id — gates the payment-method picker in the
  // Payments tab's record dialog (methods are company-scoped). The projects
  // LIST doesn't carry company_id, so resolve it from the single-project GET
  // (same precedent as invoices/new). Non-fatal: null just hides the picker.
  const [fetchedCompanyId, setFetchedCompanyId] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    fetchProjectById(projectId)
      .then((p) => {
        if (!cancelled) setFetchedCompanyId(p.company_id ?? null);
      })
      .catch(() => {
        if (!cancelled) setFetchedCompanyId(null);
      });
    return () => {
      cancelled = true;
    };
  }, [projectId]);
  const companyId =
    projects.find((p) => p.id === projectId)?.company_id ?? fetchedCompanyId ?? null;

  // Creating, renaming or deleting a labor role is a company-level write:
  // admin or manager of THIS project's company (whose roles are listed here),
  // not of the user's primary company, and not a project permission.
  const canEditLaborRoles =
    companyId !== null && canManageLaborRoles(user?.permissions, user?.companies, companyId);

  // Roles state — always the project's company's roles: a worker of this
  // project only accepts a role of its company (the primary company's roles
  // look identical, "Ouvrier principal", but every save with one fails).
  const [roles, setRoles] = useState<LaborRole[]>([]);
  const [palette, setPalette] = useState<string[]>([]);
  const companyIdRef = useRef<string | null>(null);
  companyIdRef.current = companyId;
  const refreshRoles = useCallback(async (): Promise<LaborRole[] | null> => {
    const forCompany = companyIdRef.current;
    if (!forCompany) return null;
    const result = await fetchLaborRolesAction(forCompany);
    // A late answer for a company the page no longer shows must not land.
    if (!result.success || companyIdRef.current !== forCompany) return null;
    setRoles(result.data.roles);
    setPalette(result.data.palette);
    return result.data.roles;
  }, []);
  useEffect(() => {
    if (isProjectContextLoading || isMemberPersona || !companyId) return;
    // Non-fatal: roles are enhancement only; missing roles doesn't prevent the page from loading.
    void refreshRoles();
  }, [companyId, isProjectContextLoading, isMemberPersona, refreshRoles]);

  // Only active workers can be logged for a day.
  const activeWorkers = useMemo(() => workers.filter((w) => w.is_active), [workers]);
  // People already on the roster (deactivated included): Add worker cannot pick them again.
  const workerPersonIds = useMemo(
    () => workers.map((w) => w.person_id).filter((id): id is string => Boolean(id)),
    [workers],
  );

  // Worker lookup map for role-aware chip colors in calendar cells.
  const workerMap = useMemo(
    () => Object.fromEntries(workers.map((w) => [w.id, w])),
    [workers],
  );

  // Entries state
  const [entries, setEntries] = useState<LaborEntry[]>([]);
  const [showLogDay, setShowLogDay] = useState(false);
  // Date pre-fill for the bulk-log dialog (YYYY-MM-DD). Set when the
  // user clicks an empty calendar cell or "Log more" inside the sheet.
  const [logDayDate, setLogDayDate] = useState<string | undefined>(undefined);
  // Active entry for the edit dialog. Null when closed.
  const [editEntry, setEditEntry] = useState<LaborEntry | null>(null);
  // Attendance PDF export dialog state.
  const [showAttendanceExport, setShowAttendanceExport] = useState(false);
  // Activities state.
  const [activities, setActivities] = useState<LaborActivity[]>([]);
  // Day descriptions state — one per (project, date).
  const [dayDescriptions, setDayDescriptions] = useState<LaborDayDescription[]>([]);
  const [showActivityDialog, setShowActivityDialog] = useState(false);
  const [activityDate, setActivityDate] = useState<string | undefined>(undefined);
  const [editActivity, setEditActivity] = useState<LaborActivity | null>(null);
  // Default: "" → no month filter → all-history view (BE caps the response,
  // see GET /labor-entries default limit). The month picker is opt-in.
  const [entriesMonth, setEntriesMonth] = useState("");
  const [entriesWorkerFilter, setEntriesWorkerFilter] = useState("all");
  // Calendar default per plan; list view stays available as fallback for
  // power users who want "all history" scroll (cook 2d).
  const [attendanceView, setAttendanceView] = useState<AttendanceViewMode>(
    "calendar",
  );

  // Summary state. Default: "" → unbounded (all history). The month picker
  // is opt-in; clearing it returns to the all-history aggregate. Mirrors the
  // attendance default (PR #44). When summaryMonth is empty we render the
  // per-month rollup (monthlySummary); when set we render the existing
  // per-worker breakdown (summary).
  const [summary, setSummary] = useState<LaborSummaryResponse | null>(null);
  const [monthlySummary, setMonthlySummary] = useState<LaborMonthlySummaryResponse | null>(null);
  const [summaryMonth, setSummaryMonth] = useState("");
  // Workers with an entry dated today — feeds the "On site today" KPI.
  // Fetched via a today-scoped summary so it is correct regardless of the
  // month filter (the filtered summary describes the period, not today).
  const [onSiteToday, setOnSiteToday] = useState(0);

  // Recorded-payments rollup (labor invoices) — fetched once here (not
  // per-tab) so both the Summary tab's Paid/Balance columns and the
  // Payments tab share one fetch instead of each re-fetching on every tab
  // switch. `loadPaymentsSummary` is also handed to the Payments tab so its
  // mutations (record payment, quick-assign) refresh this shared state.
  const [paymentsSummary, setPaymentsSummary] = useState<LaborPaymentsSummaryResponse | null>(null);
  const loadPaymentsSummary = useCallback(async (): Promise<LaborPaymentsSummaryResponse> => {
    const data = await fetchLaborPaymentsSummary(projectId);
    setPaymentsSummary(data);
    return data;
  }, [projectId]);

  // Load workers
  const loadWorkers = useCallback(async () => {
    try {
      // Deactivated workers too: the Workers tab offers Reactivate, and a
      // deactivated worker can still be owed pay (Summary, Payments, export).
      const data = await fetchWorkers(projectId, { includeInactive: true });
      setWorkers(data);
      setWorkersLoaded(true);
      setWorkersFailed(false);
    } catch {
      setWorkersFailed(true);
    }
  }, [projectId]);

  // Load entries.
  // entriesMonth === "" means "all history" — fetch unbounded (BE caps the
  // response). When a month is picked, narrow with from/to.
  const loadEntries = useCallback(async () => {
    setIsTabLoading(true);
    try {
      const { from, to } = monthToRange(entriesMonth);
      const data = await fetchLaborEntries(projectId, {
        from,
        to,
        worker_id: entriesWorkerFilter !== "all" ? entriesWorkerFilter : undefined,
      });
      setEntries(data);
      setEntriesFailed(false);
    } catch {
      setEntriesFailed(true);
    } finally {
      setIsTabLoading(false);
    }
  }, [projectId, entriesMonth, entriesWorkerFilter]);

  const loadActivities = useCallback(async () => {
    try {
      const { from, to } = monthToRange(entriesMonth);
      const data = await fetchLaborActivities(projectId, { from, to });
      setActivities(data);
    } catch {
      // Non-fatal: activities are enhancement; entries still render.
    }
  }, [projectId, entriesMonth]);

  const loadDayDescriptions = useCallback(async () => {
    try {
      const { from, to } = monthToRange(entriesMonth);
      const data = await fetchLaborDayDescriptions(projectId, { from, to });
      setDayDescriptions(data);
    } catch {
      // Non-fatal: day descriptions are enhancement; entries still render.
    }
  }, [projectId, entriesMonth]);

  // Load summary.
  // - summaryMonth === ""  → fetch the per-month rollup (LaborSummary
  //   renders month rows + year filter buttons).
  // - summaryMonth !== "" → fetch the per-worker summary scoped to that
  //   month (existing behavior).
  const loadSummary = useCallback(async () => {
    setIsTabLoading(true);
    try {
      // Today-scoped fetch for the "On site today" KPI — runs alongside the
      // period fetch. Non-fatal: the KPI falls back to 0 if it fails.
      const today = toDateKey(new Date());
      const todayPromise = fetchLaborSummary(projectId, { from: today, to: today })
        .then((d) => setOnSiteToday(d.rows.length))
        .catch(() => setOnSiteToday(0));
      if (summaryMonth === "") {
        const data = await fetchLaborMonthlySummary(projectId);
        setMonthlySummary(data);
      } else {
        const { from, to } = monthToRange(summaryMonth);
        const data = await fetchLaborSummary(projectId, { from, to });
        setSummary(data);
      }
      await todayPromise;
      setSummaryFailed(false);
    } catch {
      setSummaryFailed(true);
    } finally {
      setIsTabLoading(false);
    }
  }, [projectId, summaryMonth]);

  // Initial load — workers + roles + payments summary in parallel. Member
  // persona (D3, no manage_labor/view_pay) skips all of this: those reads
  // are manager-facing (rate/cost) and would 403 for a member, and the
  // roster tab (their only tab) fetches its own member-safe data. Waits for
  // ProjectContext to resolve first — otherwise `isMemberPersona` reads as
  // true for every persona (see the field's comment above) and a manager
  // would incorrectly skip the fetch.
  useEffect(() => {
    if (isProjectContextLoading) return;
    if (isMemberPersona) {
      setIsLoading(false);
      return;
    }
    const load = async () => {
      setIsLoading(true);
      setError(null);
      await Promise.all([
        loadWorkers(),
        loadPaymentsSummary().catch(() => {
          // Non-fatal: the Paid/Balance columns and the Payments tab's
          // default-month pick degrade gracefully (dashes / current month)
          // when this fails; the rest of the page still loads.
        }),
      ]);
      setIsLoading(false);
    };
    load();
  }, [loadWorkers, loadPaymentsSummary, isMemberPersona, isProjectContextLoading]);

  useEffect(() => {
    if (activeTab === "attendance") {
      loadEntries();
      loadActivities();
      loadDayDescriptions();
    }
  }, [activeTab, loadEntries, loadActivities, loadDayDescriptions]);

  useEffect(() => {
    if (activeTab === "summary") loadSummary();
  }, [activeTab, loadSummary]);

  // The Summary tab shows "changed after closing": refresh it whenever the tab opens.
  useEffect(() => {
    if (activeTab === "summary") void refreshClosures();
  }, [activeTab, refreshClosures]);

  // Worker change requests on validated days (proposed from the mobile app).
  // Managers only — the same permission the backend checks on the decide routes.
  const changeRequests = useAttendanceChangeRequests({
    projectId,
    enabled: canManageLabor && !isProjectContextLoading,
    entries,
    onDecided: loadEntries,
  });
  const reloadChangeRequests = changeRequests.reload;
  // Applying a worker's change rewrites a validated day: ask first when its month is closed.
  const approveRequest = changeRequests.approve;
  const approveChangeRequest = useCallback(
    (request: AttendanceChangeRequest) => {
      void (async () => {
        if (await confirmClosedMonthWrite([request.date])) await approveRequest(request);
      })();
    },
    [approveRequest, confirmClosedMonthWrite],
  );
  const changeRequestActions = useMemo<ChangeRequestActions | undefined>(
    () =>
      canManageLabor
        ? {
            onApprove: approveChangeRequest,
            onRefuse: changeRequests.requestRefuse,
            busyIds: changeRequests.settlingIds,
          }
        : undefined,
    [canManageLabor, approveChangeRequest, changeRequests.requestRefuse, changeRequests.settlingIds],
  );
  const changeRequestCount = changeRequests.requests.length;

  // The list also loads with the page (for the tab count); refresh it whenever
  // the attendance tab is opened so a request sent meanwhile shows up.
  useEffect(() => {
    if (activeTab === "attendance") void reloadChangeRequests();
  }, [activeTab, reloadChangeRequests]);

  // Deep links (the bell's "attendance to validate" rows) pick a tab via ?tab=.
  // An effect, not a state initializer: the manager may already be on this page
  // when the URL changes, and Next does not remount the client page then.
  // Strip the param after consuming so a later manual tab switch survives reloads.
  useEffect(() => {
    const requested = searchParams.get("tab");
    if (requested !== "workers" && requested !== "attendance" && requested !== "payments") return;
    // A member only has the roster; while the projects load the persona is
    // unknown, and the persona effect sends a member back to the roster.
    if (isProjectContextLoading || !isMemberPersona) setActiveTab(requested);
    const params = new URLSearchParams(searchParams.toString());
    params.delete("tab");
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }, [searchParams, router, pathname, isProjectContextLoading, isMemberPersona]);

  // Topbar "+ Log day" hands off via ?logDay=1 — jump to the attendance tab
  // and open the bulk-log dialog. Strip the param after consuming.
  useEffect(() => {
    if (searchParams.get("logDay") !== "1") return;
    // Wait for the projects: only a labor manager may log days.
    if (isProjectContextLoading) return;
    if (canManageLabor) {
      setActiveTab("attendance");
      setLogDayDate(undefined);
      setShowLogDay(true);
    }
    const params = new URLSearchParams(searchParams.toString());
    params.delete("logDay");
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }, [searchParams, router, pathname, isProjectContextLoading, canManageLabor]);

  // Handlers
  // A failed save throws on to AddWorkerDialog, which stays open with the
  // typed values and shows the error itself (no page-level banner).
  const handleCreateWorker = async (payload: CreateWorkerPayload | UpdateWorkerPayload) => {
    const created = await createWorker(projectId, payload as CreateWorkerPayload);
    setError(null);
    toast.success(t("workerAdded", { name: created.person_name ?? created.name }));
    await loadWorkers();
  };

  const handleUpdateWorker = async (payload: CreateWorkerPayload | UpdateWorkerPayload) => {
    if (editWorker) {
      const updated = await updateWorker(projectId, editWorker.id, payload as UpdateWorkerPayload);
      setError(null);
      toast.success(t("workerUpdated", { name: updated.person_name ?? updated.name }));
      await loadWorkers();
      setEditWorker(null);
    }
  };

  const handleDeactivateWorker = async (worker: Worker) => {
    try {
      await deleteWorker(projectId, worker.id);
      toast.success(t("workerDeactivated", { name: worker.person_name ?? worker.name }));
      await loadWorkers();
    } catch {
      setError(t("errors.deactivateWorkerFailed"));
    }
  };

  const handleReactivateWorker = async (worker: Worker) => {
    try {
      await reactivateWorker(projectId, worker.id);
      toast.success(t("workerReactivated", { name: worker.person_name ?? worker.name }));
      await loadWorkers();
    } catch {
      toast.error(t("errors.reactivateWorkerFailed"));
    }
  };

  // A failed save throws on to EditAttendanceDialog, which shows the error.
  const handleUpdateAttendance = async (payload: UpdateAttendancePayload) => {
    if (!editEntry) return;
    await updateAttendance(projectId, editEntry.id, payload);
    await loadEntries();
    setEditEntry(null);
  };

  const handleOpenLogDay = (date?: string) => {
    setLogDayDate(date);
    setShowLogDay(true);
  };

  const handleDeleteEntry = async (entry: LaborEntry) => {
    if (!(await confirmClosedMonthWrite([entry.date]))) return;
    try {
      await deleteAttendance(projectId, entry.id);
      toast.success(t("entryDeleted"));
      // A deleted day takes its open change request with it.
      await Promise.all([loadEntries(), reloadChangeRequests()]);
    } catch {
      setError(t("errors.deleteEntryFailed"));
    }
  };

  // Worker-submitted days: validating prices the row; rejecting removes it so
  // the worker can log the day again. Entries reload here; the summary tab
  // reloads itself when opened (see the activeTab effect above). A second
  // click on the same row while the first request is in flight is ignored.
  const settlingEntryIds = useRef(new Set<string>());

  const handleValidateEntry = async (entry: LaborEntry) => {
    if (settlingEntryIds.current.has(entry.id)) return;
    if (!(await confirmClosedMonthWrite([entry.date]))) return;
    if (settlingEntryIds.current.has(entry.id)) return;
    settlingEntryIds.current.add(entry.id);
    try {
      await validateAttendance(projectId, entry.id);
      toast.success(t("status.validated", { worker: entry.worker_name }));
      await loadEntries();
    } catch (err) {
      toast.error(rateLimitErrorMessage(err, tCommon) ?? t("status.validateFailed"));
    } finally {
      settlingEntryIds.current.delete(entry.id);
    }
  };

  // Refusing a self-logged day asks first, in an in-app dialog.
  const [rejectingEntry, setRejectingEntry] = useState<LaborEntry | null>(null);
  const handleRejectEntry = async (entry: LaborEntry) => {
    if (settlingEntryIds.current.has(entry.id)) return;
    setRejectingEntry(entry);
  };
  const confirmRejectEntry = async (entry: LaborEntry) => {
    setRejectingEntry(null);
    if (settlingEntryIds.current.has(entry.id)) return;
    settlingEntryIds.current.add(entry.id);
    try {
      await rejectAttendance(projectId, entry.id);
      toast.success(t("status.rejected", { worker: entry.worker_name }));
      await loadEntries();
    } catch (err) {
      toast.error(rateLimitErrorMessage(err, tCommon) ?? t("status.rejectFailed"));
    } finally {
      settlingEntryIds.current.delete(entry.id);
    }
  };

  const handleOpenAddActivity = (date: string) => {
    setActivityDate(date);
    setEditActivity(null);
    setShowActivityDialog(true);
  };

  const handleOpenEditActivity = (activity: LaborActivity) => {
    setEditActivity(activity);
    setActivityDate(undefined);
    setShowActivityDialog(true);
  };

  const handleSaveActivity = async (data: { date: string; title: string }) => {
    if (editActivity) {
      await updateLaborActivity(projectId, editActivity.id, {
        title: data.title,
      });
    } else {
      await createLaborActivity(projectId, data);
    }
    await loadActivities();
  };

  // Activity awaiting the "Delete this activity?" confirmation.
  const [pendingActivityDelete, setPendingActivityDelete] = useState<LaborActivity | null>(null);

  const handleDeleteActivity = async (activity: LaborActivity) => {
    try {
      await deleteLaborActivity(projectId, activity.id);
      toast.success(t("activity.deleted"));
      await loadActivities();
    } catch {
      setError(t("activity.deleteFailed"));
    }
  };

  const handleSaveDayDescription = async (date: string, description: string) => {
    try {
      await setLaborDayDescription(projectId, { date, description });
      await loadDayDescriptions();
    } catch (e) {
      // Surface the failure (the inline field leaves its draft intact so the
      // user can retry) and re-throw so the field keeps savedRef un-advanced.
      toast.error(t("dayDescription.saveFailed"));
      throw e;
    }
  };

  // Gate ALL persona-derived rendering on ProjectContext too, not just the
  // page's own `isLoading` — a manager must never see the member-persona
  // roster (or the loader flip straight to it) while `projects` is still
  // resolving my_permissions (see the H1 comments above).
  const showContent = !isLoading && !isProjectContextLoading;

  // Workers carry their role's name and color (the summary reads them from
  // the workers list), and so do attendance entries (`role_color` on each
  // card), so a rename or delete in the role picker reloads both — a deleted
  // role is cleared from its workers by the backend, and nothing may keep
  // showing it. Entries only reload when their tab is open: opening it later
  // fetches them anyway.
  const reloadRoleHolders = () => {
    void loadWorkers();
    if (activeTab === "attendance") void loadEntries();
  };
  const handleRoleCreated = (role: LaborRole) => {
    setRoles((prev) => upsertLaborRole(prev, role));
  };
  const handleRoleUpdated = (role: LaborRole) => {
    setRoles((prev) => upsertLaborRole(prev, role));
    reloadRoleHolders();
  };
  const handleRoleDeleted = (roleId: string) => {
    setRoles((prev) => prev.filter((r) => r.id !== roleId));
    reloadRoleHolders();
  };

  return (
    <LaborMonthClosureContext.Provider value={monthClosures.api}>
    <div className="fade-up flex min-h-full flex-col gap-4 px-4 pb-12 lg:gap-6 lg:px-8">
      {/* Segmented tabs. The member persona (D3) has two: the day roster (as
          before) and the weekly plan, read only. */}
      {!isProjectContextLoading && isMemberPersona && (
        <div className="flex items-center">
          <div className="seg w-full sm:w-auto" role="group" aria-label={t("title")}>
            {(["roster", "weekPlan"] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => {
                  setError(null);
                  setActiveTab(tab);
                }}
                className={(tab === "weekPlan") === (activeTab === "weekPlan") ? "on" : ""}
                aria-current={(tab === "weekPlan") === (activeTab === "weekPlan") ? "page" : undefined}
              >
                {tab === "weekPlan" ? t("weekPlan.tab") : t("attendance")}
              </button>
            ))}
          </div>
        </div>
      )}
      {!isProjectContextLoading && !isMemberPersona && (
        <div className="flex items-center">
          <div className="seg hide-scrollbar w-full overflow-x-auto sm:w-auto [&>button]:shrink-0 [&>button]:whitespace-nowrap">
            {(["summary", "attendance", "weekPlan", "workers", "payments"] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => {
                  // A banner from one tab's failed action must not follow the
                  // user to the next tab; the new tab's own load sets a fresh one.
                  setError(null);
                  setActiveTab(tab);
                }}
                className={activeTab === tab ? "on" : ""}
              >
                {tab === "payments" ? t("payments.tab") : tab === "weekPlan" ? t("weekPlan.tab") : t(tab)}
                {tab === "attendance" && changeRequestCount > 0 && (
                  <span
                    className="ml-1.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--warning)] px-1 text-[10px] font-semibold leading-none text-[var(--ink)]"
                    title={t("changeRequest.tabCount", { count: changeRequestCount })}
                    data-testid="attendance-change-count"
                  >
                    <span aria-hidden="true">{changeRequestCount}</span>
                    <span className="sr-only">{t("changeRequest.tabCount", { count: changeRequestCount })}</span>
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>
      )}

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {!showContent && (
        <div className="folio-card flex items-center justify-center p-12">
          <Loader2 size={20} className="animate-spin" style={{ color: "var(--muted)" }} />
        </div>
      )}

      {/* A new project's first site: nothing can be logged or summed before workers exist. */}
      {showContent && !isMemberPersona && canManageLabor && workersLoaded && workers.length === 0 && activeTab !== "workers" && (
        <div className="folio-card flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
          <p>{t("logDayDialog.addWorkersFirst")}</p>
          <Button size="sm" onClick={() => setShowAddWorker(true)}>
            <Plus className="mr-1 h-4 w-4" />
            {t("addWorker")}
          </Button>
        </div>
      )}

      {/* Tab Content */}
      {showContent && isMemberPersona && activeTab !== "weekPlan" && (
        <DayRoster projectId={projectId} initialDate={initialDate} />
      )}

      {/* Weekly plan: planned vs actual, day by day. A labor manager writes it;
          everyone else on the project (the member persona too) reads it. */}
      {showContent && activeTab === "weekPlan" && (
        <WeekPlanTab
          projectId={projectId}
          today={initialDate}
          canEdit={canManageLabor}
          fullView={canManageLabor || canViewPay}
          workers={workers}
        />
      )}

      {/* Workers and Payments both list the workers: a failed read shows the block, never "no workers". */}
      {showContent && !isMemberPersona && (activeTab === "workers" || activeTab === "payments") && workersFailed && (
        <div className="folio-card p-5">
          <ErrorState
            title={t("errors.loadWorkersFailed")}
            retryLabel={tErrors("retry")}
            onRetry={() => void loadWorkers()}
            data-testid="labor-workers-load-failed"
          />
        </div>
      )}

      {showContent && !isMemberPersona && activeTab === "workers" && !workersFailed && (
        <WorkerList
          workers={workers}
          canManage={canManageLabor}
          projectId={projectId}
          onAdd={() => setShowAddWorker(true)}
          onEdit={(worker) => setEditWorker(worker)}
          onDeactivate={handleDeactivateWorker}
          onReactivate={handleReactivateWorker}
          onWorkerRateChanged={loadWorkers}
        />
      )}

      {showContent && !isMemberPersona && activeTab === "attendance" && (
        // The area is the view switch's Tabs (S3-WEB-22): the switch is its
        // TabsList, each view a TabsContent; only the chosen view is mounted,
        // as before (nothing typed in a view is kept across a switch today).
        <Tabs
          value={attendanceView}
          onValueChange={(next) => {
            if (next === "calendar" || next === "list") setAttendanceView(next);
          }}
          className={attendanceView === "calendar" ? "gap-4 lg:min-h-0 lg:flex-1" : "gap-4"}
        >
          {(() => {
            // Export defaults to the month being viewed (falling back to the
            // current month); the worker is chosen inside the dialog, NOT taken
            // from the attendance filter. Pre-select the filtered worker if any.
            const now = new Date();
            const exportMonth =
              entriesMonth ||
              `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
            const preselectWorkerId =
              entriesWorkerFilter !== "all" ? entriesWorkerFilter : undefined;
            return (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <ViewToggle />
                </div>
                <div className="flex items-center gap-2">
                  {/* Export PDF — opens a dialog to pick the worker + month range. */}
                  <Button
                    variant="outline"
                    disabled={workers.length === 0}
                    aria-label={t("export.attendanceButton")}
                    title={workers.length === 0 ? t("export.noWorkers") : undefined}
                    onClick={() => setShowAttendanceExport(true)}
                  >
                    <Download className="h-4 w-4" />
                    <span className="hidden sm:inline">{t("export.attendanceButton")}</span>
                  </Button>
                  {canManageLabor && (
                    <Button onClick={() => handleOpenLogDay()} aria-label={t("logDay")}>
                      <Plus className="h-4 w-4" />
                      <span className="hidden sm:inline">{t("logDay")}</span>
                    </Button>
                  )}
                </div>
                {/* Attendance PDF export — pick the worker + range inside the dialog. */}
                <LaborExportDialog
                  projectId={projectId}
                  open={showAttendanceExport}
                  onOpenChange={setShowAttendanceExport}
                  workers={workers}
                  initialWorkerId={preselectWorkerId}
                  initialFrom={exportMonth}
                  initialTo={exportMonth}
                  initialFormat="pdf"
                />
              </div>
            );
          })()}
          {canManageLabor && (
            <ChangeRequestsPanel
              requests={changeRequests.requests}
              isLoading={changeRequests.isLoading}
              loadFailed={changeRequests.loadFailed}
              settlingIds={changeRequests.settlingIds}
              onApprove={approveChangeRequest}
              onRefuse={changeRequests.requestRefuse}
              onRetry={() => void reloadChangeRequests()}
            />
          )}
          <ConfirmDeleteDialog
            open={!!pendingActivityDelete}
            title={t("activity.confirmDelete")}
            onCancel={() => setPendingActivityDelete(null)}
            onConfirm={() => {
              if (pendingActivityDelete) void handleDeleteActivity(pendingActivityDelete);
              setPendingActivityDelete(null);
            }}
          />
          <TabsContent value="calendar" className="flex min-h-0 flex-col">
            {entriesFailed ? (
              <div className="folio-card p-5">
                <ErrorState
                  title={t("errors.loadEntriesFailed")}
                  retryLabel={tErrors("retry")}
                  onRetry={() => void loadEntries()}
                  retrying={isTabLoading}
                  data-testid="labor-entries-load-failed"
                />
              </div>
            ) : (
              <AttendanceCalendar
                entries={entries}
                workers={workers}
                activities={activities}
                dayDescriptions={dayDescriptions}
                isLoading={isTabLoading}
                canManage={canManageLabor}
                month={entriesMonth}
                workerFilter={entriesWorkerFilter}
                onMonthChange={setEntriesMonth}
                onWorkerFilterChange={setEntriesWorkerFilter}
                onDelete={handleDeleteEntry}
                onValidate={canManageLabor ? handleValidateEntry : undefined}
                onReject={canManageLabor ? handleRejectEntry : undefined}
                changeRequestActions={changeRequestActions}
                onLogDay={canManageLabor ? handleOpenLogDay : undefined}
                onEditEntry={canManageLabor ? setEditEntry : undefined}
                workerMap={workerMap}
                onAddActivity={canManageLabor ? handleOpenAddActivity : undefined}
                onEditActivity={canManageLabor ? handleOpenEditActivity : undefined}
                onDeleteActivity={canManageLabor ? setPendingActivityDelete : undefined}
                onSaveDayDescription={canManageLabor ? handleSaveDayDescription : undefined}
              />
            )}
          </TabsContent>
          <TabsContent value="list">
            {entriesFailed ? (
              <div className="folio-card p-5">
                <ErrorState
                  title={t("errors.loadEntriesFailed")}
                  retryLabel={tErrors("retry")}
                  onRetry={() => void loadEntries()}
                  retrying={isTabLoading}
                  data-testid="labor-entries-load-failed"
                />
              </div>
            ) : (
              <AttendanceTable
                entries={entries}
                workers={workers}
                activities={activities}
                dayDescriptions={dayDescriptions}
                isLoading={isTabLoading}
                canManage={canManageLabor}
                month={entriesMonth}
                workerFilter={entriesWorkerFilter}
                onMonthChange={setEntriesMonth}
                onWorkerFilterChange={setEntriesWorkerFilter}
                onDelete={handleDeleteEntry}
                onValidate={canManageLabor ? handleValidateEntry : undefined}
                onReject={canManageLabor ? handleRejectEntry : undefined}
                changeRequestActions={changeRequestActions}
                onAddActivity={canManageLabor ? handleOpenAddActivity : undefined}
                onEditActivity={canManageLabor ? handleOpenEditActivity : undefined}
                onDeleteActivity={canManageLabor ? setPendingActivityDelete : undefined}
                onSaveDayDescription={canManageLabor ? handleSaveDayDescription : undefined}
              />
            )}
          </TabsContent>
        </Tabs>
      )}

      {/* The summary's figures need both reads: either failing shows the block, not zeros. */}
      {showContent && !isMemberPersona && activeTab === "summary" && (summaryFailed || workersFailed) && (
        <div className="folio-card p-5">
          <ErrorState
            title={t(summaryFailed ? "errors.loadSummaryFailed" : "errors.loadWorkersFailed")}
            retryLabel={tErrors("retry")}
            onRetry={() => {
              if (workersFailed) void loadWorkers();
              if (summaryFailed) void loadSummary();
            }}
            retrying={isTabLoading}
            data-testid="labor-summary-load-failed"
          />
        </div>
      )}

      {showContent && !isMemberPersona && activeTab === "summary" && !summaryFailed && !workersFailed && (
        <LaborSummary
          projectId={projectId}
          summary={summary}
          monthlySummary={monthlySummary}
          workers={workers}
          onSiteToday={onSiteToday}
          paymentsSummary={paymentsSummary}
          isLoading={isTabLoading}
          month={summaryMonth}
          onMonthChange={setSummaryMonth}
          canEditNotes={canManageInvoices}
          canOpenWagesDiagram={canManageLabor || canViewPay}
        />
      )}

      {showContent && !isMemberPersona && activeTab === "payments" && !workersFailed && (
        <LaborPaymentsTab
          projectId={projectId}
          canManage={canManageInvoices}
          workers={workers}
          companyId={companyId}
          projectName={projects.find((p) => p.id === projectId)?.name ?? ""}
          paymentsSummary={paymentsSummary}
          onReloadPaymentsSummary={loadPaymentsSummary}
        />
      )}

      {/* Dialogs */}
      <AddWorkerDialog
        open={showAddWorker}
        onOpenChange={setShowAddWorker}
        onSave={handleCreateWorker}
        existingPersonIds={workerPersonIds}
        roles={roles}
        palette={palette}
        onRoleCreated={handleRoleCreated}
        canManageRoles={canEditLaborRoles}
        onRoleUpdated={handleRoleUpdated}
        onRoleDeleted={handleRoleDeleted}
        companyId={companyId}
        onRefreshRoles={refreshRoles}
      />

      <AddWorkerDialog
        open={!!editWorker}
        onOpenChange={(open) => !open && setEditWorker(null)}
        onSave={handleUpdateWorker}
        editWorker={editWorker}
        roles={roles}
        palette={palette}
        onRoleCreated={handleRoleCreated}
        canManageRoles={canEditLaborRoles}
        onRoleUpdated={handleRoleUpdated}
        onRoleDeleted={handleRoleDeleted}
        companyId={companyId}
        onRefreshRoles={refreshRoles}
      />

      <LogDayDialog
        open={showLogDay}
        onOpenChange={(open) => {
          setShowLogDay(open);
          if (!open) setLogDayDate(undefined);
        }}
        projectId={projectId}
        workers={activeWorkers}
        entries={entries}
        initialDate={logDayDate}
        onLogNextDay={(next) => handleOpenLogDay(next)}
        onSaved={loadEntries}
        onAddWorker={canManageLabor ? () => setShowAddWorker(true) : undefined}
      />

      <EditAttendanceDialog
        open={editEntry !== null}
        onOpenChange={(open) => {
          if (!open) setEditEntry(null);
        }}
        entry={editEntry}
        onSave={handleUpdateAttendance}
      />

      <RejectEntryDialog
        entry={rejectingEntry}
        onConfirm={() => rejectingEntry && void confirmRejectEntry(rejectingEntry)}
        onCancel={() => setRejectingEntry(null)}
      />

      <RefuseChangeDialog
        request={changeRequests.refusing}
        busy={
          changeRequests.refusing !== null &&
          changeRequests.settlingIds.has(changeRequests.refusing.entry_id)
        }
        onConfirm={() => void changeRequests.confirmRefuse()}
        onCancel={changeRequests.cancelRefuse}
      />

      <ActivityDialog
        open={showActivityDialog}
        onOpenChange={(open) => {
          setShowActivityDialog(open);
          if (!open) {
            setEditActivity(null);
            setActivityDate(undefined);
          }
        }}
        initialDate={activityDate}
        editActivity={editActivity}
        onSave={handleSaveActivity}
      />
      {monthClosures.dialog}
    </div>
    </LaborMonthClosureContext.Provider>
  );
}
