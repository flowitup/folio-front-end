"use client";

import { useState, useEffect, useMemo } from "react";
import { useTranslations, useLocale } from "next-intl";
import { useProject } from "@/context/ProjectContext";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { fetchInvoicesWithMeta } from "@/lib/api/invoice-api";
import { fetchTasks } from "@/lib/api/task-api";
import type { Invoice } from "@/types/invoice";
import type { Task } from "@/types/task";
import {
  EXPENSE_TYPES,
  computeSpentTotal,
  buildMonthlySpendSeries,
  computeMonthDelta,
  computeMonthToDateDelta,
  computeBudgetMetrics,
  computePendingRefunds,
  computeBankOutstanding,
  buildPurseViews,
  computeUnassignedSpend,
  buildTypeMonthlyBuckets,
  type MonthDelta,
  type MonthlySpendPoint,
  type TypeMonthlyBucket,
} from "@/lib/dashboard/overview-metrics";
import { groupAgendaTasks } from "@/lib/dashboard/overview-agenda";
import { OverviewMoneyPanel } from "@/components/dashboard/overview-money-panel";
import { OverviewTypeMinis } from "@/components/dashboard/overview-type-minis";
import { OverviewAgenda } from "@/components/dashboard/overview-agenda";
import { OverviewNeedsAction } from "@/components/dashboard/overview-needs-action";
import { BankReleaseChart } from "@/components/project/bank-release-chart";
import { SiteRemainingExplainer } from "@/components/explainer/site-remaining-explainer";
import { SiteBlocks } from "@/components/dashboard/site-blocks";
import { pursesFromSpentByPurseAndType, type SiteRemainingInput } from "@/lib/dashboard/site-remaining-explainer";
import { readBankCreditMeta, type BankCreditMeta } from "@/lib/dashboard/bank-release-metrics";
import { expenseListHref } from "@/lib/invoices/expense-filters";
import Link from "next/link";
import { ArrowRight, Building2, Clock, Plus } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { can, canCreateProject, isCompanyAdmin } from "@/lib/auth/permissions";
import { parisDayKey } from "@/lib/utils/paris-day";
import { CompanyOverview } from "@/components/dashboard/company-overview";
import { OverviewScopeToggle, type OverviewScope } from "@/components/dashboard/overview-scope-toggle";
import { setOverviewCompanyCrumb } from "@/lib/dashboard/overview-company-crumb";

/** Remembers the Project / Company switch per browser. */
const SCOPE_KEY = "folio.overview.scope";

const MONTHS_BACK = 6;

interface OverviewMeta {
  fundsReleasedTotal: number;
  fundsReleasedCompanyTotal?: number;
  fundsReleasedPersonalTotal?: number;
  companySpentTotal: number;
  personalSpentTotal: number;
  /** Company money handed to a person (cash-advance releases); 0 on older BE. */
  companyCashAdvancedTotal?: number;
  /** Bank rule A: what the bank card counts as drawn (S3-BE-6 contract). */
  bankCredit: BankCreditMeta;
  /** "Đã chi" by purse and type (S3-BE-11 wave 2); absent on an older API. */
  spentByPurseAndType?: unknown;
}

const EMPTY_META: OverviewMeta = {
  fundsReleasedTotal: 0,
  companySpentTotal: 0,
  personalSpentTotal: 0,
  bankCredit: readBankCreditMeta({ funds_released_total: 0 }),
};
const EMPTY_INVOICES: Invoice[] = [];
const EMPTY_TASKS: Task[] = [];
const EMPTY_MONTHLY_SERIES: MonthlySpendPoint[] = [];
const EMPTY_MONTH_DELTA: MonthDelta = {
  current: { key: "", total: 0, count: 0, credited: 0, creditCount: 0 },
  previous: null,
  deltaPct: null,
};
// Same shape buildTypeMonthlyBuckets would return, minus any date-derived
// content — used before the reference date is mount-set (see M1 below).
const EMPTY_TYPE_BUCKETS: TypeMonthlyBucket[] = EXPENSE_TYPES.map((type) => ({
  type,
  monthly: [],
  total: 0,
  count: 0,
  deltaPct: null,
}));

export default function DashboardPage() {
  const {
    selectedProject,
    projects: allProjects,
    selectProject,
    isLoading: projectsLoading,
    error: projectsError,
    refetch: refetchProjects,
  } = useProject();
  const { user } = useAuth();
  const locale = useLocale();
  const t = useTranslations("dashboard");
  const tProjects = useTranslations("projects");
  const projectId = selectedProject?.id;

  // Project / Company switch. The stored choice is read after mount, so the
  // server render (always "project") and the first client paint agree:
  // undefined = not read yet, null = nothing stored.
  const [scopePref, setScopePref] = useState<OverviewScope | null | undefined>(undefined);
  const [companyId, setCompanyId] = useState<string | null>(null);
  useEffect(() => {
    let stored: OverviewScope | null = null;
    try {
      const raw = window.localStorage.getItem(SCOPE_KEY);
      if (raw === "company" || raw === "project") stored = raw;
    } catch {
      // storage blocked: no remembered choice
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- client-only preference, read after mount to avoid an SSR mismatch
    setScopePref(stored);
  }, []);
  const setScope = (s: OverviewScope) => {
    setScopePref(s);
    try {
      window.localStorage.setItem(SCOPE_KEY, s);
    } catch {
      // storage blocked: the choice lasts for this visit only
    }
  };
  const projectList = useMemo(() => allProjects ?? [], [allProjects]);
  // Company figures are for company admins only: a member's view of them is
  // all zeros ("all wages paid") while the company still owes wages.
  const companies = useMemo(() => {
    const ids = Array.from(new Set(projectList.map((p) => p.company_id).filter((c): c is string => !!c)));
    return ids
      .filter((id) => isCompanyAdmin(user?.companies, id, user?.permissions))
      .map((id) => ({ id, name: user?.companies?.find((c) => c.id === id)?.legal_name ?? "" }));
  }, [projectList, user?.companies, user?.permissions]);
  // The company shown: the one picked, else the selected project's, else the first.
  const activeCompanyId =
    (companyId && companies.some((c) => c.id === companyId) ? companyId : null) ??
    (selectedProject?.company_id && companies.some((c) => c.id === selectedProject.company_id)
      ? selectedProject.company_id
      : null) ??
    companies[0]?.id ??
    null;
  const companyProjects = useMemo(
    () => projectList.filter((p) => p.company_id === activeCompanyId),
    [projectList, activeCompanyId],
  );
  // Worth a switch only when there is more than one project to add up, and
  // only for an admin of the company shown.
  const canSeeCompany = projectList.length > 1 && activeCompanyId !== null;
  // An admin with several projects opens on the company view until they pick;
  // a stored "company" without the right falls back to the project view.
  const scope: OverviewScope =
    scopePref === undefined || !canSeeCompany ? "project" : (scopePref ?? "company");
  // A site name of "Tổng quan công ty" opened in a new tab (S3-WEB-17):
  // /dashboard?project=<id> opens that site, as a plain click does in place.
  // Read after mount like the stored scope; an id not in the list is ignored.
  const [linkedProject, setLinkedProject] = useState<string | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the URL is read after mount, as the stored scope is
    setLinkedProject(new URLSearchParams(window.location.search).get("project"));
  }, []);
  useEffect(() => {
    if (!linkedProject || !projectList.some((p) => p.id === linkedProject)) return;
    selectProject(linkedProject);
    // The site for this visit only: the stored choice is not written.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time hand-over from the link, then the URL is plain again
    setScopePref("project");
    setLinkedProject(null);
    // Next keeps its router in step with history.replaceState (no RSC round trip).
    window.history.replaceState(window.history.state, "", window.location.pathname);
  }, [linkedProject, projectList, selectProject]);
  // The Topbar breadcrumb names the company while the company view is shown,
  // not the selected project (D1-013). Same condition as the render below.
  const companyViewName =
    scope === "company" && (projectsLoading || selectedProject)
      ? (companies.find((c) => c.id === activeCompanyId)?.name ?? "")
      : null;
  useEffect(() => {
    setOverviewCompanyCrumb(companyViewName);
  }, [companyViewName]);
  useEffect(() => () => setOverviewCompanyCrumb(null), []);

  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [meta, setMeta] = useState<OverviewMeta>(EMPTY_META);
  const [tasks, setTasks] = useState<Task[]>([]);
  // The expenses and the tasks load independently: a failed task fetch must
  // not throw away expenses that loaded fine, and a failed expense fetch must
  // not leave the money panels computing "full budget left" from nothing.
  const [invoicesStatus, setInvoicesStatus] = useState<"loading" | "ok" | "error">("loading");
  const [tasksFailed, setTasksFailed] = useState(false);
  const [tasksLoading, setTasksLoading] = useState(true);
  // Bumped by "Retry" on the load-error block: runs the project fetches again.
  const [reloadKey, setReloadKey] = useState(0);

  // Reference "now" for month labels / agenda-week math is resolved once on
  // mount instead of at render time: this component is SSR-prerendered, and
  // calling `new Date()` directly in the render path would bake the server's
  // clock into the initial HTML — a client rendering a different local month
  // (timezone offset around a month boundary) then hydrates a text mismatch
  // (React #418). Staying `null` pre-mount keeps the first client paint
  // identical to the server output (both render the date-free empty state).
  const [referenceDate, setReferenceDate] = useState<Date | null>(null);
  useEffect(() => {
    // The Paris calendar day, as a local date: "this month" is the business's
    // month, not the device's (a phone set to Vietnam time showed November
    // on the evening of 31 October).
    const [y, m, d] = parisDayKey().split("-").map(Number);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional client-only value: must render after mount to avoid SSR clock mismatch
    setReferenceDate(new Date(y, m - 1, d));
  }, []);

  useEffect(() => {
    // The status doesn't need resetting when no project is selected:
    // showLoading below is gated on `projectId`.
    if (!projectId) return;
    let cancelled = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- resets loading/error state ahead of the fetches this effect kicks off for the (possibly new) projectId; the fetch is the "external system" being synchronized.
    setInvoicesStatus("loading");
    setTasksFailed(false);
    setTasksLoading(true);
    fetchInvoicesWithMeta(projectId)
      .then((invoiceRes) => {
        if (cancelled) return;
        setInvoices(invoiceRes.invoices);
        setMeta({
          fundsReleasedTotal: invoiceRes.funds_released_total ?? 0,
          fundsReleasedCompanyTotal: invoiceRes.funds_released_company_total,
          fundsReleasedPersonalTotal: invoiceRes.funds_released_personal_total,
          companySpentTotal: invoiceRes.company_spent_total ?? 0,
          personalSpentTotal: invoiceRes.personal_spent_total ?? 0,
          companyCashAdvancedTotal: invoiceRes.company_cash_advanced_total ?? 0,
          bankCredit: readBankCreditMeta(invoiceRes),
          spentByPurseAndType: invoiceRes.spent_by_purse_and_type,
        });
        setInvoicesStatus("ok");
      })
      .catch(() => {
        if (cancelled) return;
        // Drop the previous project's figures; the panels show "—".
        setInvoices(EMPTY_INVOICES);
        setMeta(EMPTY_META);
        setInvoicesStatus("error");
      });
    fetchTasks(projectId)
      .then((taskRes) => {
        if (cancelled) return;
        setTasks(taskRes);
        setTasksLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setTasks(EMPTY_TASKS);
        setTasksFailed(true);
        setTasksLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [projectId, reloadKey]);

  const error = projectId && (invoicesStatus === "error" || tasksFailed) ? t("loadError") : null;
  // The project list is still loading and no project is known yet: nothing
  // below has been fetched, so every panel shows its loading state instead of
  // final-looking zeros and empty-state copy ("0 €", "no bank credit", "nothing
  // this week") that are not facts yet.
  const projectPending = Boolean(projectsLoading) && !selectedProject;
  // No expense data to show: while loading, and after a failed load.
  const moneyUnavailable = projectPending || (Boolean(projectId) && invoicesStatus !== "ok");
  const moneyFailed = Boolean(projectId) && invoicesStatus === "error";

  // Overview is reachable with no selected project. Mask any previously
  // fetched data instead of resetting it from an effect (which would cause a
  // cascading render) — the underlying state is refetched anyway the moment
  // a project becomes selected.
  const activeInvoices = useMemo(
    () => (projectId ? invoices : EMPTY_INVOICES),
    [projectId, invoices]
  );
  const activeMeta = useMemo(() => (projectId ? meta : EMPTY_META), [projectId, meta]);
  const activeTasks = useMemo(() => (projectId ? tasks : EMPTY_TASKS), [projectId, tasks]);
  const showLoading = moneyUnavailable;

  const spentTotal = useMemo(() => computeSpentTotal(activeInvoices), [activeInvoices]);
  const monthlySeries = useMemo(
    () =>
      referenceDate ? buildMonthlySpendSeries(activeInvoices, MONTHS_BACK, referenceDate) : EMPTY_MONTHLY_SERIES,
    [activeInvoices, referenceDate]
  );
  const monthDelta = useMemo(() => {
    if (monthlySeries.length === 0 || !referenceDate) return EMPTY_MONTH_DELTA;
    // While the month runs, compare the same days of both months.
    const { deltaPct, toDay } = computeMonthToDateDelta(activeInvoices, referenceDate);
    return { ...computeMonthDelta(monthlySeries), deltaPct, toDay };
  }, [monthlySeries, activeInvoices, referenceDate]);
  // Remaining = credit (or funds released without one) minus the total expenses.
  const budgetMetrics = useMemo(
    () => computeBudgetMetrics(selectedProject?.budget, spentTotal, activeMeta.fundsReleasedTotal),
    [selectedProject?.budget, spentTotal, activeMeta.fundsReleasedTotal]
  );
  const pendingRefunds = useMemo(() => computePendingRefunds(activeInvoices), [activeInvoices]);
  const bankOutstanding = useMemo(() => computeBankOutstanding(activeInvoices), [activeInvoices]);
  const purses = useMemo(() => buildPurseViews(activeInvoices, activeMeta), [activeInvoices, activeMeta]);
  const unassigned = useMemo(() => computeUnassignedSpend(activeInvoices), [activeInvoices]);
  // The (i) "Còn lại để chi" (S3-WEB-20, po.md §17.8): the hero's own budget
  // figures, "Đã chi" by purse from the same answer, the cash advance of the
  // company purse tile, and the site's unpaid wages when the API gives them.
  const laborUnpaid = selectedProject?.labor_unpaid;
  const remainingInput = useMemo<SiteRemainingInput>(
    () => ({
      budget: budgetMetrics,
      purses: pursesFromSpentByPurseAndType(activeMeta.spentByPurseAndType),
      cashAdvanced: activeMeta.companyCashAdvancedTotal ?? null,
      // The company tile's own "Đã chi" (the figure the tile prints): quoted, not re-added.
      companyTileSpent: purses.find((purse) => purse.key === "company")?.spent ?? null,
      laborUnpaid: typeof laborUnpaid === "number" ? laborUnpaid : null,
    }),
    [budgetMetrics, activeMeta.spentByPurseAndType, activeMeta.companyCashAdvancedTotal, purses, laborUnpaid]
  );
  const typeBuckets = useMemo(
    () =>
      referenceDate ? buildTypeMonthlyBuckets(activeInvoices, MONTHS_BACK, referenceDate) : EMPTY_TYPE_BUCKETS,
    [activeInvoices, referenceDate]
  );
  const agendaGroups = useMemo(
    () => (referenceDate ? groupAgendaTasks(activeTasks, referenceDate) : []),
    [activeTasks, referenceDate]
  );

  // Financing side of the project. Without `project:view_budget` the backend
  // already withholds the budget and zeroes every released-funds total, so the
  // draw-down chart and the budget-relative parts of the money panel are hidden
  // rather than drawn against zeros.
  const canViewBudget = can("project:view_budget", user?.permissions, selectedProject?.my_permissions);
  // A member without labor, pay or invoice rights gets only their own labor
  // payments from the API, with the project totals zeroed. Drawn under
  // "Spent" / "Spent this month" / "Monthly spend by type" those read as the
  // project's spending, so a member sees a pointer to their own pay instead
  // (the labor page draws the same line).
  const seesProjectMoney =
    can("project:manage_labor", user?.permissions, selectedProject?.my_permissions) ||
    can("project:view_pay", user?.permissions, selectedProject?.my_permissions) ||
    can("project:manage_invoices", user?.permissions, selectedProject?.my_permissions);
  const showMemberNote = Boolean(projectId) && !seesProjectMoney;
  // "Bảng số liệu của công trình" (S3-WEB-18, po.md §17.2 rule 7). Block 1
  // "Lương theo tháng": whoever reads the site's wages in full, the server's
  // unrestricted labor scope (`labor_scope_for`: manage_labor or view_pay); a
  // member's own-pay scope gets no block. Blocks 2 and 3: an administrator of
  // the company that runs the site. The server still refuses what it refuses.
  const canViewLabor =
    can("project:manage_labor", user?.permissions, selectedProject?.my_permissions) ||
    can("project:view_pay", user?.permissions, selectedProject?.my_permissions);
  const canViewClientInvoices =
    Boolean(selectedProject?.company_id) &&
    isCompanyAdmin(user?.companies, selectedProject?.company_id, user?.permissions);

  // "Sổ chi": the list, not the charts the bare address opens (sprint 5).
  const viewExpenseHref = projectId ? `/${locale}/projects/${projectId}/invoices?view=ledger` : null;
  const planningHref = projectId ? `/${locale}/projects/${projectId}/planning` : null;
  const projectSettingsHref = projectId ? `/${locale}/projects/${projectId}/settings` : null;
  const laborHref = projectId ? `/${locale}/projects/${projectId}/labor` : null;
  // The two "chờ hoàn" rows open the refundable list on their own channel
  // (where the hero's pills went before L52).
  const refundHref = (channel: "company" | "bank") =>
    projectId ? `/${locale}/billing/refundable-invoices?project=${projectId}&channel=${channel}` : null;

  // The project list failed to load: say so with a retry, rather than the
  // "create your first project" state an account with projects must not see.
  if (!projectsLoading && !selectedProject && projectsError) {
    return (
      <div className="fade-up px-4 pb-12 lg:px-8">
        <Alert variant="destructive" data-testid="overview-projects-error">
          <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
            <span>{tProjects("loadError")}</span>
            <Button variant="outline" size="sm" onClick={() => void refetchProjects()}>
              {tProjects("retry")}
            </Button>
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  // No project at all: a money dashboard of zeros would read as real figures,
  // so point to creating one (or, without that right, say one is coming).
  if (!projectsLoading && !selectedProject) {
    const canCreate = canCreateProject(user?.permissions, user?.companies);
    // Name the company just joined, so the wait is not a mystery.
    const company = user?.companies?.find((c) => c.is_primary) ?? user?.companies?.[0];
    return (
      <div className="fade-up px-4 pb-12 lg:px-8">
        <div
          className="folio-card flex flex-col items-center justify-center py-16 text-center"
          data-testid="overview-no-project"
        >
          <div className="mb-4 rounded-xl p-4" style={{ background: "var(--paper-2)" }}>
            {canCreate ? (
              <Building2 size={36} style={{ color: "var(--muted)" }} />
            ) : (
              <Clock size={36} style={{ color: "var(--muted)" }} />
            )}
          </div>
          <h2 className="font-display text-[20px] font-medium tracking-tight">
            {canCreate ? tProjects("noProjectsYet") : tProjects("waitingForAssignment.title")}
          </h2>
          <p className="mt-1 max-w-sm text-[13px]" style={{ color: "var(--muted)" }}>
            {canCreate ? tProjects("getStarted") : tProjects("waitingForAssignment.description")}
          </p>
          {!canCreate && company && (
            <p className="mt-2 max-w-sm text-[13px] font-medium" data-testid="overview-waiting-company">
              {tProjects("waitingForAssignment.company", { company: company.legal_name })}
            </p>
          )}
          {canCreate && (
            <Link href={`/${locale}/projects?new=1`} className="btn btn-primary mt-4">
              <Plus size={14} />
              {tProjects("createFirst")}
            </Link>
          )}
        </div>
      </div>
    );
  }

  if (scope === "company") {
    return (
      <CompanyOverview
        projects={companyProjects}
        companies={companies}
        companyId={activeCompanyId}
        onCompanyChange={setCompanyId}
        onScopeChange={setScope}
        onOpenProject={(id) => {
          selectProject(id);
          setScope("project");
        }}
        canView={isCompanyAdmin(user?.companies, activeCompanyId, user?.permissions)}
        laborHref={selectedProject?.company_id === activeCompanyId ? laborHref : null}
      />
    );
  }

  return (
    <div className="fade-up space-y-5 px-4 pb-12 lg:px-8">
      {canSeeCompany && (
        <div className="flex justify-end">
          <OverviewScopeToggle scope="project" onChange={setScope} />
        </div>
      )}
      {error && (
        <Alert variant="destructive" data-testid="overview-load-error">
          <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
            <span>{error}</span>
            <Button variant="outline" size="sm" onClick={() => setReloadKey((k) => k + 1)}>
              {tProjects("retry")}
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {!showMemberNote && (
        <OverviewMoneyPanel
          spentTotal={spentTotal}
          budgetMetrics={budgetMetrics}
          monthlySeries={monthlySeries}
          monthDelta={monthDelta}
          pendingRefunds={pendingRefunds}
          purses={purses}
          unassigned={unassigned}
          loading={showLoading}
          canViewBudget={canViewBudget}
          settingsHref={projectSettingsHref}
          expensesHref={viewExpenseHref}
          renderRemainingInfo={(figure, block) => (
            <SiteRemainingExplainer
              input={remainingInput}
              figure={figure}
              siteName={selectedProject?.name ?? null}
              expensesHref={viewExpenseHref}
              onRetry={() => setReloadKey((k) => k + 1)}
              anchorRef={block}
            />
          )}
        />
      )}

      {canViewBudget && (
        <BankReleaseChart
          credit={selectedProject?.budget}
          bankCredit={activeMeta.bankCredit}
          invoices={activeInvoices}
          settingsHref={projectSettingsHref}
          loading={showLoading}
          expensesHref={viewExpenseHref}
          customerPaidHref={viewExpenseHref ? expenseListHref(viewExpenseHref, { type: "released_funds" }) : null}
          siteName={selectedProject?.name ?? null}
          onRetry={() => setReloadKey((k) => k + 1)}
        />
      )}

      <div className="grid grid-cols-1 items-stretch gap-5 lg:grid-cols-[minmax(0,1fr)_420px]">
        <div className="min-w-0">
          {showMemberNote ? (
            <div className="folio-card p-6" data-testid="overview-member-finances">
              <h2 className="font-display text-[18px] font-semibold tracking-tight">
                {t("memberFinances.title")}
              </h2>
              <p className="mt-1.5 text-[13px]" style={{ color: "var(--muted)" }}>
                {t("memberFinances.body")}
              </p>
              {laborHref && (
                <Link href={laborHref} className="mt-3 inline-flex items-center gap-1 text-[12.5px] font-medium">
                  {t("memberFinances.link")} <ArrowRight size={12} />
                </Link>
              )}
            </div>
          ) : (
            <OverviewTypeMinis
              buckets={moneyUnavailable ? EMPTY_TYPE_BUCKETS : typeBuckets}
              viewExpenseHref={viewExpenseHref}
              unavailable={moneyUnavailable}
            />
          )}
        </div>
        <div className="flex min-w-0 flex-col gap-5">
          {/* "Cần xử lý" (L52): the two refund rows, each its own figure and
              list, never added. Shown to whoever saw the hero's pills. */}
          {!showMemberNote && (
            <OverviewNeedsAction
              loading={showLoading && !moneyFailed}
              failed={moneyFailed}
              onRetry={() => setReloadKey((k) => k + 1)}
              companyRefunds={pendingRefunds}
              bankRefunds={bankOutstanding}
              companyHref={refundHref("company")}
              bankHref={refundHref("bank")}
            />
          )}
          <OverviewAgenda
            groups={agendaGroups}
            planningHref={planningHref}
            loading={projectPending || (Boolean(projectId) && tasksLoading)}
          />
        </div>
      </div>

      {projectId && (
        <SiteBlocks
          projectId={projectId}
          siteName={selectedProject?.name ?? null}
          canViewBudget={canViewBudget}
          canViewLabor={canViewLabor}
          canViewClientInvoices={canViewClientInvoices}
        />
      )}
    </div>
  );
}
