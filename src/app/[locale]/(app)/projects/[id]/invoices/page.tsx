"use client";

import { Fragment, useState, useEffect, useCallback, useMemo } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useParams, useRouter, useSearchParams, usePathname } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { useProject } from "@/context/ProjectContext";
import { can, isCompanyAdmin } from "@/lib/auth/permissions";
import { Loader2, Trash2, ChevronRight, ChevronDown, Download, Lock, X, Search, ArrowUp, ArrowDown, ArrowUpDown } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ExpenseCharts } from "@/components/invoices/expense-charts";
import type { SpentByPurse } from "@/lib/api/invoice-api";
import { ExpenseSiteFigures } from "@/components/invoices/expense-site-figures";
import { buildExpenseMonths, expenseChartRange, expenseYears, type ChartPeriod } from "@/lib/invoices/expense-charts";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ApiError } from "@/lib/api/http";
import type { Invoice, InvoiceType } from "@/types/invoice";
import { fetchInvoicesWithMeta, deleteInvoice } from "@/lib/api/invoice-api";
import {
  ExpensePursesSummary,
  type ExpenseSummaryMeta,
} from "@/components/invoices/expense-purses-summary";
import { BankReleaseChart } from "@/components/project/bank-release-chart";
import { readBankCreditMeta, type BankCreditMeta } from "@/lib/dashboard/bank-release-metrics";
import { InvoiceDetailRow } from "@/components/invoices/invoice-detail-row";
import { InvoiceMobileCard } from "@/components/invoices/invoice-mobile-card";
import { BankRefundedStamp } from "@/components/invoices/bank-refunded-stamp";
import { NotBankMoneyStamp } from "@/components/invoices/not-bank-money-stamp";
import { InvoiceHighlightPicker } from "@/components/invoices/invoice-highlight-picker";
import { highlightRowTint } from "@/lib/invoices/highlight-colors";
import { InvoiceExportDialog } from "@/components/invoices/invoice-export-dialog";
import { classifyActionError, invoiceValidationMessages } from "@/components/invoices/invoice-form";
import { LaborInvoicesByWorker } from "@/components/invoices/labor-invoices-by-worker";
import { TransferToCompanyPaymentAction } from "@/components/invoices/transfer-to-company-payment-action";
import { TruncatedStamp } from "@/components/invoices/truncated-stamp";
import { localizeMethodLabel } from "@/lib/payment-methods/localize-method-label";
import {
  REFUND_STATUS_STAMP,
  REFUND_STATUS_I18N,
  refundStatusI18nKey,
} from "@/lib/invoices/refundable-status-display";
import {
  countsTowardSpend,
  groupInvoicesByMonth,
  ledgerTypeOf,
  monthKeyForInvoice,
} from "@/lib/invoices/group-invoices-by-month";
import { isClientPayment } from "@/lib/invoices/client-payment";
import { expenseDeleteQuestion } from "@/lib/invoices/delete-confirm";
import { useConfirm } from "@/hooks/use-confirm";
import { invoiceTotals } from "@/lib/invoices/invoice-totals";
import {
  matchesExpenseFilters,
  matchesExpenseSearch,
  readExpenseListFilters,
} from "@/lib/invoices/expense-filters";
import { formatDate, formatEUR, formatMonthYear } from "@/lib/utils/formatters";
import { capitalizeFirst } from "@/lib/utils/capitalize-first";
import { parisDayKey } from "@/lib/utils/paris-day";

type TabType = "all" | InvoiceType;
/**
 * The page's two views (sprint 5, option B): the charts, which the bare address
 * opens for those who see them, and the ledger, as it was.
 */
type PageView = "ledger" | "charts";
// The view tabs as drawn in chi-phi-dash/B-1440: words on a line, the chosen
// one underlined, 44 px high. Radix keeps roles and keys (ui/tabs).
const VIEW_TAB_CLASS =
  "min-h-[calc(44px/var(--zoom-here))] -mb-px rounded-none border-b-2 border-transparent px-[calc(20px/var(--zoom-here))] text-step-4 " +
  "data-[state=active]:border-[var(--ink)] data-[state=active]:bg-transparent data-[state=active]:font-semibold data-[state=active]:shadow-none";
type SortKey = "date" | "payee" | "amount";

// Tabs that show a TVA column (computed from invoice items). Labor and "all" are excluded:
// labor expenses are typically time-based and VAT-exempt in construction;
// the "all" view groups multiple types and keeps a uniform layout.
const TVA_COLUMN_TABS: ReadonlySet<TabType> = new Set([
  "released_funds",
  "materials_services",
  "others",
]);

/** The invoice's VAT as its detail and print pages split it: TTC − the lines' rounded HT. */
function invoiceTva(invoice: Invoice): number {
  return invoiceTotals(invoice.items, invoice.total_amount).totalVat;
}

// Base column count without the TVA column.
const INVOICE_TABLE_COLUMN_COUNT_BASE = 7;
// Column count when the TVA column is shown.
const INVOICE_TABLE_COLUMN_COUNT_TVA = 8;

const TYPE_STAMP_CLASS: Record<InvoiceType, string> = {
  released_funds: "stamp",
  labor: "stamp accent",
  materials_services: "stamp positive",
  others: "stamp muted",
  return: "stamp warning",
};

/**
 * One render section of the ledger. The "all" tab emits one section per
 * (month, category) pair — `monthKey` on every section (drives collapse),
 * `monthHeader` set only on the month's first category so the month row
 * renders once. Type tabs emit a single flat section with no header and
 * no stamp.
 */
interface TableSection {
  key: string;
  monthKey: string | null;
  monthHeader: { monthKey: string; expenseSubtotal: number; count: number } | null;
  type: InvoiceType | null;
  /** Net Σ total_amount of the category inside its month (null on flat type tabs). */
  typeSubtotal: number | null;
  items: Invoice[];
}

export default function InvoicesPage() {
  const t = useTranslations("invoices");
  const tErrors = useTranslations("errors.unavailable");
  const tBuiltins = useTranslations("paymentMethods.builtins");
  const { ask, dialog: confirmDialog } = useConfirm();
  const locale = useLocale();
  // A month stamp or a month header starts its own line, so it starts with a
  // capital ("Tháng 11 năm 2026", "Novembre 2026"); the formatter keeps the
  // lower case it needs inside a sentence.
  const monthLabel = (month: string) => capitalizeFirst(formatMonthYear(month, locale), locale);
  const params = useParams();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const projectId = params.id as string;
  const { user } = useAuth();
  const { projects } = useProject();
  const project = projects.find((p) => p.id === projectId) ?? null;

  // The selected invoice id lives in `?invoice=<id>` so the modal is deep-linkable
  const selectedInvoiceId = searchParams.get("invoice");

  /**
   * URL strategy: use push() for the initial open (none → some) so the back
   * button closes the inline panel, matching modal-style expectations. Use
   * replace() for swaps and close to avoid history pollution from rapid toggling.
   */
  const setSelected = (next: string | null, isInitialOpen: boolean) => {
    const params = new URLSearchParams(searchParams.toString());
    keepLedger(params);
    if (next) params.set("invoice", next);
    else params.delete("invoice");
    const qs = params.toString();
    const url = qs ? `${pathname}?${qs}` : pathname;
    if (isInitialOpen) router.push(url, { scroll: false });
    else router.replace(url, { scroll: false });
  };

  /** Toggle: clicking the open row collapses it; clicking another swaps. */
  const toggleInvoice = (id: string) => {
    if (selectedInvoiceId === id) {
      setSelected(null, false);
    } else {
      // First-time open (no previous selection) gets a history entry; swap doesn't.
      setSelected(id, selectedInvoiceId === null);
    }
  };

  const closeInvoice = () => setSelected(null, false);

  // Effective per-project permissions (global role UNION this project's
  // membership-role perms) — not just the global JWT permissions.
  const currentProject = projects.find((p) => p.id === projectId);
  const projectPerms = currentProject?.my_permissions;
  const canManageInvoices = can("project:manage_invoices", user?.permissions, projectPerms);
  // Moving a personally paid expense to a company payment method changes the
  // company's refunds: the backend allows it to the project company's admins only.
  const canTransferToCompany =
    canManageInvoices &&
    isCompanyAdmin(user?.companies, currentProject?.company_id ?? null, user?.permissions);
  // Financing side of the project: the released-funds tab, the two-purses card
  // and the bank draw-down all read money the backend now withholds without
  // `project:view_budget` (it strips the rows and zeroes the totals), so they
  // are hidden rather than rendered empty.
  const canViewBudget = can("project:view_budget", user?.permissions, projectPerms);
  // The whole-project export is closed to restricted members: the API asks for
  // project:manage_labor or project:view_pay (require_full_project_view).
  const canExport =
    can("project:manage_labor", user?.permissions, projectPerms) ||
    can("project:view_pay", user?.permissions, projectPerms);

  // A plain member (no labor, pay, budget or invoice rights) only gets their
  // own labor payments from the API, so the category tabs could only ever be
  // empty: show a "my payments" view instead.
  const isRestrictedMember = !canExport && !canViewBudget && !canManageInvoices;

  // Filters a chart or a summary figure opened the list with (?type=, ?month=,
  // ?purse=). The tab follows ?type= when the URL changes (a new drill-down);
  // a tab click writes it back, so the URL always says what is shown.
  const urlFilters = readExpenseListFilters(searchParams);
  const urlTab: TabType =
    urlFilters.type && (urlFilters.type !== "released_funds" || canViewBudget) ? urlFilters.type : "all";
  const [activeTab, setActiveTabState] = useState<TabType>(urlTab);
  const [tabFromUrl, setTabFromUrl] = useState<TabType>(urlTab);
  if (urlTab !== tabFromUrl) {
    setTabFromUrl(urlTab);
    setActiveTabState(urlTab);
  }
  const replaceQuery = (update: (params: URLSearchParams) => void) => {
    const next = new URLSearchParams(searchParams.toString());
    keepLedger(next);
    update(next);
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };
  const setActiveTab = (tab: TabType) => {
    setActiveTabState(tab);
    replaceQuery((p) => (tab === "all" ? p.delete("type") : p.set("type", tab)));
  };
  const clearFilters = () =>
    replaceQuery((p) => {
      p.delete("month");
      p.delete("year");
      p.delete("purse");
    });
  const hasRowFilter = Boolean(urlFilters.month || urlFilters.year || urlFilters.purse);
  // "Biểu đồ" | "Sổ chi" for those who see the totals strip today (project:view_budget):
  // a manager and a member keep the page as it was, with no tab. The bare
  // address (the menu's "Chi phí") opens "Biểu đồ". The ledger opens when the
  // address asks for it: ?view=ledger, or anything that only the ledger can
  // show (a type, a month, a purse, a search, an expense to open), so a chart's
  // click and every filtered link of the other pages land in "Sổ chi".
  const viewParam = searchParams.get("view");
  const asksLedger =
    viewParam === "ledger" ||
    (viewParam !== "charts" &&
      Boolean(
        urlFilters.type || urlFilters.month || urlFilters.year || urlFilters.purse || urlFilters.q || selectedInvoiceId
      ));
  const view: PageView = canViewBudget && !asksLedger ? "charts" : "ledger";
  // A change made in the ledger (a chip, a filter cleared, a row closed) can
  // leave the address bare: it then says "ledger" itself, or the page would
  // jump to the charts. Never written for a reader without the tabs.
  function keepLedger(params: URLSearchParams) {
    if (canViewBudget && view === "ledger" && params.get("view") !== "ledger") params.set("view", "ledger");
  }
  const setView = (next: string) =>
    replaceQuery((p) => {
      if (next !== "charts") p.set("view", "ledger");
      // The charts need saying only when a ledger filter stays in the address.
      else if (p.has("type") || p.has("month") || p.has("year") || p.has("purse") || p.has("q") || p.has("invoice"))
        p.set("view", "charts");
      else p.delete("view");
    });
  // Every link of this page into the list says "ledger", filter or not.
  const listHref = `/${locale}/projects/${projectId}/invoices?view=ledger`;
  const [exportOpen, setExportOpen] = useState(false);
  // The period of "Biểu đồ" ("all" or a year) and the day its months run to.
  const [chartPeriod, setChartPeriod] = useState<ChartPeriod>("all");
  const [chartToday] = useState(() => parisDayKey());
  // Collapsed month sections on the "all" tab (keys "YYYY-MM"). Default empty
  // = every month expanded; collapsing is opt-in, session-only state.
  const [collapsedMonths, setCollapsedMonths] = useState<Set<string>>(new Set());
  const [summary, setSummary] = useState<{
    invoices: Invoice[];
    meta: ExpenseSummaryMeta;
    /** Bank rule A: what the bank card counts as drawn (S3-BE-6 contract). */
    bankCredit: BankCreditMeta;
    /** The server's type × purse table for the "Biểu đồ" view; null on an older API. */
    spentByPurse: Record<"company" | "personal" | "unassigned", SpentByPurse> | null;
  } | null>(null);
  // The table's rows are derived from the one unfiltered list, so switching tabs
  // never refetches and a slow response can never land under the wrong tab. Tabs
  // filter by ledger category: a cash advance is stored as released_funds but
  // listed under "Others".
  const filterMonth = urlFilters.month;
  const filterYear = urlFilters.year;
  const filterPurse = urlFilters.purse;
  // L46: the search box filters the list (payee, code, amount). The strip
  // above and the export ignore it, as they ignore the tab and the filters.
  // A supplier row of the "Biểu đồ" view opens the list with ?q=<name>: the
  // box starts on it, and follows it when the URL brings another one.
  const urlQuery = urlFilters.q ?? "";
  const [query, setQuery] = useState(urlQuery);
  const [queryFromUrl, setQueryFromUrl] = useState(urlQuery);
  if (urlQuery !== queryFromUrl) {
    setQueryFromUrl(urlQuery);
    setQuery(urlQuery);
  }
  const searching = query.trim() !== "";
  // Rows of every type that pass the URL filters and the search: the chips
  // count them per tab, the table shows the active tab's share.
  const matchingRows = useMemo(
    () =>
      (summary?.invoices ?? []).filter(
        (inv) =>
          matchesExpenseFilters(inv, { month: filterMonth, year: filterYear, purse: filterPurse }) &&
          matchesExpenseSearch(inv, query)
      ),
    [summary, filterMonth, filterYear, filterPurse, query]
  );
  const invoices = useMemo(
    () => (activeTab === "all" ? matchingRows : matchingRows.filter((inv) => ledgerTypeOf(inv) === activeTab)),
    [matchingRows, activeTab]
  );
  const searchSpend = useMemo(() => {
    const spend = invoices.filter((inv) => countsTowardSpend(inv.type));
    return { n: spend.length, sum: spend.reduce((total, inv) => total + inv.total_amount, 0) };
  }, [invoices]);
  const tabCounts = useMemo(() => {
    const counts = new Map<TabType, number>([["all", matchingRows.length]]);
    for (const inv of matchingRows) {
      const type = ledgerTypeOf(inv);
      counts.set(type, (counts.get(type) ?? 0) + 1);
    }
    return counts;
  }, [matchingRows]);
  // "Chi tiết quỹ & loại": the purse cards, the types and the bank card, folded
  // by default so the list is on the first screen (L45).
  const [detailsOpen, setDetailsOpen] = useState(false);
  // L48: sort by date (default, newest first), payee or amount. Months and
  // their type bands stay; the rows inside them follow the sort.
  const [sort, setSort] = useState<{ key: SortKey; dir: "asc" | "desc" }>({ key: "date", dir: "desc" });
  const sortRows = useCallback(
    (rows: Invoice[]): Invoice[] => {
      if (sort.key === "date" && sort.dir === "desc") return rows;
      const sign = sort.dir === "asc" ? 1 : -1;
      const compare = (a: Invoice, b: Invoice): number => {
        if (sort.key === "amount") return a.total_amount - b.total_amount;
        if (sort.key === "payee") return (a.recipient_name ?? "").localeCompare(b.recipient_name ?? "", locale);
        return a.issue_date.localeCompare(b.issue_date);
      };
      return [...rows].sort(
        (a, b) => sign * compare(a, b) || b.invoice_number.localeCompare(a.invoice_number)
      );
    },
    [sort, locale]
  );
  const toggleSort = (key: SortKey) =>
    setSort((current) =>
      current.key === key
        ? { key, dir: current.dir === "asc" ? "desc" : "asc" }
        : { key, dir: key === "payee" ? "asc" : "desc" }
    );
  const sortHeader = (key: SortKey, label: string, alignRight = false) => {
    const active = sort.key === key;
    const Icon = !active ? ArrowUpDown : sort.dir === "asc" ? ArrowUp : ArrowDown;
    return (
      <th
        style={alignRight ? { textAlign: "right" } : undefined}
        aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}
      >
        <button
          type="button"
          onClick={() => toggleSort(key)}
          className="inline-flex items-center gap-1 rounded-[6px] hover:underline"
          style={{ font: "inherit", color: "inherit", textTransform: "inherit", letterSpacing: "inherit" }}
          data-testid={`invoices-sort-${key}`}
        >
          {label}
          <Icon size={12} aria-hidden style={active ? undefined : { opacity: 0.5 }} />
        </button>
      </th>
    );
  };

  const toggleMonth = (monthKey: string) => {
    const isCollapsing = !collapsedMonths.has(monthKey);
    setCollapsedMonths((prev) => {
      const next = new Set(prev);
      if (next.has(monthKey)) next.delete(monthKey);
      else next.add(monthKey);
      return next;
    });
    // Collapsing the month that holds the open ?invoice= detail also closes
    // the detail — the URL never points at unmounted UI, and the deep-link
    // guard below can't re-expand a month the user just closed when a
    // refetch gives `invoices` a new identity.
    if (isCollapsing && selectedInvoiceId) {
      const selected = invoices.find((inv) => inv.id === selectedInvoiceId);
      if (selected && monthKeyForInvoice(selected) === monthKey) closeInvoice();
    }
  };
  const [companyName, setCompanyName] = useState<string | null>(null);
  // A member without expense rights gets only their own payments.
  const [restricted, setRestricted] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // J1-003: a list that failed to load (not a 403/404) can be asked again.
  const [loadFailed, setLoadFailed] = useState(false);

  const loadInvoices = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    setLoadFailed(false);
    try {
      // One UNFILTERED fetch serves both the project-level purses summary and
      // the table (see `invoices` above) — a server `?type=` filter would put a
      // cash advance under the wrong tab.
      const sum = await fetchInvoicesWithMeta(projectId);
      setCompanyName(sum.company_name ?? null);
      setRestricted(sum.restricted === true);
      setSummary({
        invoices: sum.invoices,
        meta: {
          fundsReleasedTotal: sum.funds_released_total ?? 0,
          fundsReleasedCompanyTotal: sum.funds_released_company_total,
          fundsReleasedPersonalTotal: sum.funds_released_personal_total,
          companySpentTotal: sum.company_spent_total ?? 0,
          personalSpentTotal: sum.personal_spent_total ?? 0,
          companyCashAdvancedTotal: sum.company_cash_advanced_total ?? 0,
        },
        bankCredit: readBankCreditMeta(sum),
        spentByPurse: sum.spent_by_purse_and_type ?? null,
      });
    } catch (err) {
      // 403/404: a project the caller cannot open (not on it, or another
      // company's) — say so rather than a generic retry-able failure.
      const noAccess = err instanceof ApiError && (err.status === 403 || err.status === 404);
      setError(noAccess ? t("loadForbidden") : t("loadListFailed"));
      setLoadFailed(!noAccess);
    } finally {
      setIsLoading(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- t only formats the error text; a new t must not refetch
  }, [projectId]);

  useEffect(() => {
    loadInvoices();
  }, [loadInvoices]);

  // Deep-link guard: a ?invoice=<id> selection landing in a collapsed month
  // (URL paste, back button) re-expands that month so the inline detail is
  // reachable. It can't fight a user's collapse because toggleMonth clears
  // the selection when collapsing the selected invoice's month — a live
  // selection never points into a collapsed month, so refetches (which give
  // `invoices` a new identity and re-run this effect) find nothing to expand.
  useEffect(() => {
    if (!selectedInvoiceId) return;
    const selected = invoices.find((inv) => inv.id === selectedInvoiceId);
    if (!selected) return;
    const monthKey = monthKeyForInvoice(selected);
    setCollapsedMonths((prev) => {
      if (!prev.has(monthKey)) return prev;
      const next = new Set(prev);
      next.delete(monthKey);
      return next;
    });
  }, [selectedInvoiceId, invoices]);

  // A deep link to an expense (?invoice=<id>, from a chart, a notification or
  // an e-mail) opens it in place: bring its row into view once the list is in,
  // or say it is gone rather than showing the top of the list.
  const listLoaded = summary !== null;
  // A chart or a summary figure opened the list on a month or a purse: bring the
  // filtered rows into view instead of leaving them below the summary cards.
  const rowFilterKey = hasRowFilter ? `${urlFilters.month ?? ""}|${urlFilters.year ?? ""}|${urlFilters.purse ?? ""}` : null;
  useEffect(() => {
    if (!rowFilterKey || !listLoaded || selectedInvoiceId) return;
    document
      .querySelector('[data-testid="expense-filter-chips"]')
      ?.scrollIntoView?.({ block: "start", behavior: "smooth" });
  }, [rowFilterKey, listLoaded, selectedInvoiceId]);
  useEffect(() => {
    if (!selectedInvoiceId || !summary) return;
    if (!summary.invoices.some((inv) => inv.id === selectedInvoiceId)) {
      toast.error(t("invoiceNotFound"));
      const next = new URLSearchParams(searchParams.toString());
      next.delete("invoice");
      const qs = next.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
      return;
    }
    const frame = requestAnimationFrame(() => {
      const target = [
        document.getElementById(`invoice-detail-${selectedInvoiceId}`),
        document.getElementById(`invoice-detail-mobile-${selectedInvoiceId}`),
      ].find((el) => el && el.offsetParent !== null);
      if (!target) return;
      // A row opened by a click is already on screen: only a link scrolls.
      const { top, bottom } = target.getBoundingClientRect();
      if (top < 0 || bottom > window.innerHeight) {
        target.scrollIntoView?.({ block: "center", behavior: "smooth" });
      }
    });
    return () => cancelAnimationFrame(frame);
    // Once per opened id and loaded list; a refetch must not scroll again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedInvoiceId, listLoaded]);

  const handleDelete = async (invoice: Invoice) => {
    if (!(await ask(expenseDeleteQuestion(t, invoice)))) return;
    try {
      await deleteInvoice(projectId, invoice.id);
      await loadInvoices();
    } catch (err) {
      setError(classifyActionError(err, invoiceValidationMessages(t), t("deleteInvoiceFailed")));
    }
  };

  const tabs: TabType[] = canViewBudget
    ? ["all", "released_funds", "labor", "materials_services", "others", "return"]
    : ["all", "labor", "materials_services", "others", "return"];

  // Month → category sections for the "all" tab, computed client-side over
  // whatever the fetch returned (tag filters compose for free). Labor buckets
  // by service_month (fallback issue_date), everything else by issue_date.
  // "Ngày" ascending lists the months oldest first too, so the whole list is
  // in date order, as its header says.
  const monthGroups = activeTab === "all" ? groupInvoicesByMonth(invoices) : [];
  if (sort.key === "date" && sort.dir === "asc") monthGroups.reverse();
  const sections: TableSection[] =
    activeTab === "all"
      ? monthGroups.flatMap((mg) =>
          mg.categories.map((c, idx) => ({
            key: `${mg.monthKey}-${c.type}`,
            monthKey: mg.monthKey,
            monthHeader:
              idx === 0
                ? {
                    monthKey: mg.monthKey,
                    expenseSubtotal: mg.expenseSubtotal,
                    count: mg.categories.reduce((n, cat) => n + cat.items.length, 0),
                  }
                : null,
            type: c.type,
            typeSubtotal: c.subtotal,
            items: sortRows(c.items),
          }))
        )
      : [
          {
            key: "flat",
            monthKey: null,
            monthHeader: null,
            type: null,
            typeSubtotal: null,
            items: sortRows(invoices),
          },
        ];

  const ledger = (
    <>
      {/* List first (L45): four figures in one strip — project-level, fed by
          the unfiltered fetch so the tab, the filters and the search below never
          change them — then the list. Every figure of the former summary is
          under "Chi tiết quỹ & loại". */}
      {summary && canViewBudget && (
        <ExpensePursesSummary
          variant="strip"
          invoices={summary.invoices}
          meta={summary.meta}
          listHref={listHref}
          refundableHref={`/${locale}/billing/refundable-invoices?project=${projectId}`}
          detailsToggle={
            <button
              type="button"
              className="text-step-2 inline-flex min-h-10 items-center gap-1.5 whitespace-nowrap rounded-[8px] px-2 font-medium hover:underline"
              style={{ color: "var(--accent-ink)" }}
              aria-expanded={detailsOpen}
              aria-controls="expense-details"
              onClick={() => setDetailsOpen((open) => !open)}
              data-testid="expense-details-toggle"
            >
              {t("listFirst.details")}
              {detailsOpen ? <ChevronDown size={14} aria-hidden /> : <ChevronRight size={14} aria-hidden />}
            </button>
          }
        />
      )}

      {summary && canViewBudget && detailsOpen && (
        <div id="expense-details" className="space-y-6" data-testid="expense-details">
          {/* "Two purses" summary (design Expense Dataviz 1b). */}
          <ExpensePursesSummary
            invoices={summary.invoices}
            meta={summary.meta}
            listHref={listHref}
            refundableHref={`/${locale}/billing/refundable-invoices?project=${projectId}`}
          />
          {/* Bank draw-down — what the bank still holds of the project's credit.
              Same figures the Overview shows, so the two pages never disagree. */}
          <BankReleaseChart
            credit={project?.budget}
            bankCredit={summary.bankCredit}
            invoices={summary.invoices}
            settingsHref={`/${locale}/projects/${projectId}/settings`}
            expensesHref={listHref}
            siteName={project?.name ?? null}
            onRetry={() => void loadInvoices()}
          />
        </div>
      )}

      {/* Tabs, export and list need a loaded list: after a failed first load
          the error alert below is the whole page, not an empty ledger. */}
      {isRestrictedMember && (isLoading || summary) && (
        <div data-testid="member-payments-heading">
          <h2 className="text-[17px] font-semibold">{t("memberView.title")}</h2>
        </div>
      )}

      {!isRestrictedMember && (isLoading || summary) && (
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center">
        <label className="relative block w-full sm:w-[280px]" data-testid="expense-search">
          <span className="sr-only">{t("listFirst.searchLabel")}</span>
          <Search
            size={15}
            aria-hidden
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
            style={{ color: "var(--muted)" }}
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("listFirst.searchLabel")}
            className="text-step-3 h-10 w-full rounded-[8px] border bg-[var(--card)] pl-9 pr-3 outline-none focus-visible:outline-2"
            style={{ borderColor: "var(--line-strong, var(--line))" }}
            data-testid="expense-search-input"
          />
        </label>
        <div className="seg" data-testid="expense-type-chips">
          {tabs.map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveTab(tab)}
              className={activeTab === tab ? "on" : ""}
              aria-pressed={activeTab === tab}
            >
              {tab === "all" ? t("all") : t(`types.${tab}`)}
              {/* The count after a real space: read "Khác 2", not "Khác2". */}
              {summary ? (
                <>
                  {" "}
                  <span className="num" style={{ opacity: 0.7 }} data-testid={`expense-chip-count-${tab}`}>
                    {tabCounts.get(tab) ?? 0}
                  </span>
                </>
              ) : null}
            </button>
          ))}
        </div>
        </div>
        {canExport && (
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={() => setExportOpen(true)}>
              <Download className="mr-2 h-4 w-4" />
              {t("export.trigger")}
            </Button>
          </div>
        )}
      </div>
      )}

      {/* What a chart or a summary figure opened the list on, and a way back to everything. */}
      {summary && hasRowFilter && (
        <div className="flex flex-wrap items-center gap-2 text-[12.5px]" data-testid="expense-filter-chips">
          <span style={{ color: "var(--muted)" }}>{t("filters.label")}</span>
          {urlFilters.month && <span className="stamp">{monthLabel(urlFilters.month)}</span>}
          {urlFilters.year && !urlFilters.month && (
            <span className="stamp" data-testid="expense-filter-year">
              {t("charts.period.year", { year: urlFilters.year })}
            </span>
          )}
          {urlFilters.purse && <span className="stamp">{t(`filters.purse.${urlFilters.purse}`)}</span>}
          {/* What a chart counted and what the list holds, side by side: the
              list also has returns, fund releases and cash advances. */}
          <span className="num" style={{ color: "var(--muted)" }} data-testid="expense-filter-counts">
            {t("filterCounts", {
              expenses: invoices.filter((inv) => inv.type !== "released_funds" && inv.type !== "return").length,
              rows: invoices.length,
            })}
          </span>
          <button
            type="button"
            onClick={clearFilters}
            className="inline-flex items-center gap-1 font-medium hover:underline"
          >
            <X size={12} aria-hidden /> {t("filters.clear")}
          </button>
        </div>
      )}

      {/* What the search found: count and sum of the expenses among the rows
          shown, by the month headers' rule (releases and cash advances are money
          in, never added to spend; returns net it down). A search that found no
          expense (only releases) shows no line rather than "0 khoản chi". */}
      {summary && searching && searchSpend.n > 0 && (
        <p className="text-[13px]" style={{ color: "var(--muted)" }} role="status" data-testid="expense-search-result">
          {t("listFirst.searchResult", { n: searchSpend.n, sum: formatEUR(searchSpend.sum) })}
        </p>
      )}

      {canExport && (
        <InvoiceExportDialog
          projectId={projectId}
          open={exportOpen}
          onOpenChange={setExportOpen}
          initialType={activeTab}
          canViewBudget={canViewBudget}
        />
      )}

      {error && (
        <Alert variant="destructive">
          <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
            <span>{error}</span>
            {loadFailed && !isLoading && (
              <Button type="button" variant="outline" size="sm" onClick={() => void loadInvoices()}>
                {tErrors("retry")}
              </Button>
            )}
          </AlertDescription>
        </Alert>
      )}

      {isLoading && (
        <div className="folio-card flex items-center justify-center p-12">
          <Loader2 size={20} className="animate-spin" style={{ color: "var(--muted)" }} />
        </div>
      )}

      {/* The server says the list is scoped to the caller's own payments. A plain
          member already has the "My payments" view above, which says the same. */}
      {!isLoading && summary && restricted && !isRestrictedMember && (
        <div
          className="rounded-[10px] px-4 py-3 text-[13px]"
          style={{ background: "var(--paper-2)", color: "var(--ink-2)" }}
          data-testid="restricted-expenses-banner"
        >
          {t("restricted.banner")}
        </div>
      )}

      {!isLoading && summary && (
        <>
        {invoices.length === 0 ? (
          <div className="folio-card overflow-hidden">
            <div
              className="flex items-center justify-center py-12 text-[13px]"
              style={{ color: "var(--muted)" }}
            >
              {searching ? (
                // WA's empty piece (L12): words and one way out.
                <div role="status" className="w-full">
                  <EmptyState
                    icon={Search}
                    title={t("listFirst.searchEmpty", { q: query.trim() })}
                    action={
                      <Button type="button" variant="outline" size="sm" onClick={() => setQuery("")}>
                        {t("listFirst.searchClear")}
                      </Button>
                    }
                    data-testid="expense-search-empty"
                  />
                </div>
              ) : hasRowFilter
                ? t("filters.empty")
                : isRestrictedMember
                  ? t("memberView.empty")
                  : restricted
                    ? t("restricted.empty")
                    : t("noInvoices")}
            </div>
          </div>
        ) : (
          <>
          {/* Mobile card list */}
          <div className="space-y-3 xl:hidden">
            {activeTab === "labor" ? (
              <LaborInvoicesByWorker
                invoices={invoices}
                projectId={projectId}
                variant="mobile"
                canManage={canManageInvoices}
                companyName={companyName}
                selectedInvoiceId={selectedInvoiceId}
                onToggleInvoice={toggleInvoice}
                onCloseInvoice={closeInvoice}
                onMutated={loadInvoices}
              />
            ) : (
              sections.map(({ key, monthKey, monthHeader, type: groupType, typeSubtotal, items }) => {
                  const isCollapsed = monthKey !== null && collapsedMonths.has(monthKey);
                  return (
                  <Fragment key={key}>
                    {monthHeader && (
                      <div
                        className="flex items-baseline justify-between gap-3 pt-4"
                        data-testid={`invoices-month-header-mobile-${monthHeader.monthKey}`}
                      >
                        {/* Disclosure pattern: the h3 WRAPS the toggle button so
                            heading navigation survives (role=button children are
                            presentational — a button wrapping the h3 would eat it). */}
                        <h3>
                          <button
                            type="button"
                            onClick={() => toggleMonth(monthHeader.monthKey)}
                            aria-expanded={!isCollapsed}
                            className="label-cap -mx-2 -my-2 flex cursor-pointer items-center gap-1.5 px-2 py-2"
                            style={{ fontSize: 12, color: "var(--ink)" }}
                          >
                            {isCollapsed ? (
                              <ChevronRight size={14} style={{ color: "var(--muted)" }} aria-hidden="true" />
                            ) : (
                              <ChevronDown size={14} style={{ color: "var(--muted)" }} aria-hidden="true" />
                            )}
                            {monthLabel(monthHeader.monthKey)}
                          </button>
                        </h3>
                        {/* Expenses-only figure: released-funds rows sit in the
                            section below but never in this total, so the label
                            keeps it from reading as "sum of everything here". */}
                        <span className="flex items-baseline gap-1.5">
                          <span className="label-cap" style={{ fontSize: 10, color: "var(--muted)" }}>
                            {t("monthExpensesLabel")}
                          </span>
                          <span className="num text-[13px] font-medium">
                            {formatEUR(monthHeader.expenseSubtotal)}
                          </span>
                        </span>
                      </div>
                    )}
                    {!isCollapsed && groupType && (
                      <div className="flex items-center justify-between gap-2 pt-3">
                        <span className={TYPE_STAMP_CLASS[groupType]}>
                          {t(`types.${groupType}`)}
                        </span>
                        {typeSubtotal !== null && (
                          <span
                            className="num text-[12px]"
                            style={{ color: "var(--muted)" }}
                            data-testid={`invoices-type-subtotal-mobile-${monthKey}-${groupType}`}
                          >
                            {formatEUR(typeSubtotal)}
                          </span>
                        )}
                      </div>
                    )}
                    {!isCollapsed && items.map((invoice) => {
                        const isOpen = selectedInvoiceId === invoice.id;
                        return (
                          <InvoiceMobileCard
                            key={invoice.id}
                            invoice={invoice}
                            isOpen={isOpen}
                            onToggle={() => toggleInvoice(invoice.id)}
                            formatAmount={formatEUR}
                            companyName={companyName}
                          >
                            <InvoiceDetailRow
                              projectId={projectId}
                              invoiceId={invoice.id}
                              canManage={canManageInvoices}
                              canTransferToCompany={canTransferToCompany}
                              colSpan={1}
                              regionId={`invoice-detail-mobile-${invoice.id}`}
                              onMutated={loadInvoices}
                              onCollapse={closeInvoice}
                              companyName={companyName}
                              asCard
                            />
                          </InvoiceMobileCard>
                        );
                      })}
                  </Fragment>
                  );
              })
            )}
          </div>

          {/* Desktop table. The card must NOT clip (overflow-hidden) on the
              ledger tabs: the sticky thead + month bands pin against the page
              scroll area, and any overflow ancestor between them and the
              scroller kills position:sticky. The labor tab renders its own
              nested layout with no sticky parts, so it keeps corner clipping. */}
          <div
            className={`folio-card hidden xl:block${activeTab === "labor" ? " overflow-hidden" : ""}`}
            data-testid="invoices-table-desktop"
          >
            {activeTab === "labor" ? (
              <LaborInvoicesByWorker
                invoices={invoices}
                projectId={projectId}
                variant="desktop"
                canManage={canManageInvoices}
                companyName={companyName}
                selectedInvoiceId={selectedInvoiceId}
                onToggleInvoice={toggleInvoice}
                onCloseInvoice={closeInvoice}
                onMutated={loadInvoices}
              />
            ) : (
              (() => {
                const showTvaCol = TVA_COLUMN_TABS.has(activeTab);
                const colCount = showTvaCol
                  ? INVOICE_TABLE_COLUMN_COUNT_TVA
                  : INVOICE_TABLE_COLUMN_COUNT_BASE;
                return (
                <table className="ledger ledger-sticky">
                  <thead>
                    <tr>
                      <th style={{ width: 32 }}></th>
                      <th>{t("invoiceNumber")}</th>
                      {sortHeader("date", t("issueDate"))}
                      {sortHeader("payee", t("recipient"))}
                      <th>{t("paymentMethod.label")}</th>
                      {showTvaCol && (
                        <th style={{ textAlign: "right" }}>{t("colTva")}</th>
                      )}
                      {sortHeader("amount", t("totalAmount"), true)}
                      <th style={{ textAlign: "right" }}>{t("actions")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sections.map(({ key, monthKey, monthHeader, type: groupType, typeSubtotal, items }) => {
                        const isCollapsed = monthKey !== null && collapsedMonths.has(monthKey);
                        return (
                        <Fragment key={key}>
                          {monthHeader && (
                            <tr data-testid={`invoices-month-header-desktop-${monthHeader.monthKey}`}>
                              {/* Ledger band (design "Expense Table Month Style"): a full-width
                                  paper-2 strip that pins just below the sticky thead. top:36
                                  overlaps the thead's ~37px box by 1px so no sub-pixel seam of
                                  scrolled rows can bleed between the two sticky layers. */}
                              <td
                                colSpan={colCount}
                                style={{
                                  position: "sticky",
                                  top: 36,
                                  zIndex: 2,
                                  background: "var(--paper-2)",
                                  borderTop: "1px solid var(--line)",
                                  borderBottom: "1px solid var(--line)",
                                  padding: "10px 16px",
                                }}
                              >
                                <div className="flex items-center justify-between gap-3">
                                  {/* Disclosure pattern: h3 wraps the toggle button — the
                                      heading keeps screen-reader section navigation (a
                                      button wrapping the h3 would flatten it to
                                      presentational), the button carries expand state. */}
                                  <h3>
                                    <button
                                      type="button"
                                      onClick={() => toggleMonth(monthHeader.monthKey)}
                                      aria-expanded={!isCollapsed}
                                      className="label-cap -mx-2 -my-2 flex cursor-pointer items-center gap-1.5 px-2 py-2"
                                      style={{ fontSize: 12, fontWeight: 600, color: "var(--ink)" }}
                                    >
                                      {isCollapsed ? (
                                        <ChevronRight size={14} style={{ color: "var(--muted)" }} aria-hidden="true" />
                                      ) : (
                                        <ChevronDown size={14} style={{ color: "var(--muted)" }} aria-hidden="true" />
                                      )}
                                      {monthLabel(monthHeader.monthKey)}
                                      <span style={{ fontWeight: 500, color: "var(--muted)" }}>
                                        · {t("monthEntries", { n: monthHeader.count })}
                                      </span>
                                    </button>
                                  </h3>
                                  {/* Expenses-only figure — see the mobile header note. */}
                                  <span className="flex items-baseline gap-1.5">
                                    <span
                                      className="label-cap"
                                      style={{ fontSize: 10, fontWeight: 500, color: "var(--muted)" }}
                                    >
                                      {t("monthExpensesLabel")}
                                    </span>
                                    <span className="num text-[14px] font-semibold">
                                      {formatEUR(monthHeader.expenseSubtotal)}
                                    </span>
                                  </span>
                                </div>
                              </td>
                            </tr>
                          )}
                          {!isCollapsed && groupType && (
                            <tr>
                              <td
                                colSpan={colCount}
                                className="label-cap"
                                style={{
                                  paddingTop: 14,
                                  paddingBottom: 8,
                                  borderBottom: "1px solid var(--line)",
                                }}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className={TYPE_STAMP_CLASS[groupType]}>
                                    {t(`types.${groupType}`)}
                                  </span>
                                  {typeSubtotal !== null && (
                                    <span
                                      className="num text-[12px]"
                                      style={{ color: "var(--muted)" }}
                                      data-testid={`invoices-type-subtotal-desktop-${monthKey}-${groupType}`}
                                    >
                                      {formatEUR(typeSubtotal)}
                                    </span>
                                  )}
                                </div>
                              </td>
                            </tr>
                          )}
                          {!isCollapsed && items.map((invoice) => {
                            const isOpen = selectedInvoiceId === invoice.id;
                            const detailId = `invoice-detail-${invoice.id}`;
                            const tvaAmount = showTvaCol ? invoiceTva(invoice) : 0;
                            return (
                              <Fragment key={invoice.id}>
                                <tr
                                  className="cursor-pointer"
                                  style={
                                    isOpen
                                      ? { background: "var(--paper-2)" }
                                      : highlightRowTint(invoice.highlight_color)
                                        ? { background: highlightRowTint(invoice.highlight_color) }
                                        : undefined
                                  }
                                  // A click anywhere on the row still opens it; the
                                  // keyboard and screen readers use the button (J1-015:
                                  // the row is not a button holding other buttons).
                                  onClick={() => toggleInvoice(invoice.id)}
                                >
                                  <td style={{ color: "var(--muted)" }}>
                                    <button
                                      type="button"
                                      className="-m-1.5 inline-flex h-7 w-7 items-center justify-center rounded-[6px]"
                                      aria-expanded={isOpen}
                                      aria-controls={detailId}
                                      aria-label={t("listFirst.rowDetails", { number: invoice.invoice_number })}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        toggleInvoice(invoice.id);
                                      }}
                                      data-testid={`invoice-row-toggle-${invoice.id}`}
                                    >
                                      {isOpen ? <ChevronDown size={14} aria-hidden /> : <ChevronRight size={14} aria-hidden />}
                                    </button>
                                  </td>
                                  <td className="num text-[12.5px]">
                                    {invoice.invoice_number}
                                    {invoice.is_auto_generated && (
                                      <span
                                        className="stamp ml-2"
                                        title={t("autoGenerated")}
                                        style={{ fontSize: 10, verticalAlign: "middle" }}
                                      >
                                        <Lock size={10} className="mr-0.5 inline" />
                                        {isClientPayment(invoice) ? t("clientPaidAuto") : t("auto")}
                                      </span>
                                    )}
                                    <BankRefundedStamp
                                      invoice={invoice}
                                      className="ml-2"
                                      data-testid={`bank-refunded-stamp-${invoice.id}`}
                                    />
                                    <NotBankMoneyStamp
                                      invoice={invoice}
                                      className="ml-2"
                                      data-testid={`not-bank-money-stamp-${invoice.id}`}
                                    />
                                    {invoice.type === "released_funds" && invoice.is_cash_advance && (
                                      <span
                                        className="stamp accent ml-2"
                                        title={t("cashAdvance.hint")}
                                        style={{ fontSize: 10, verticalAlign: "middle" }}
                                        data-testid="cash-advance-badge-desktop"
                                      >
                                        {t("cashAdvance.badgeOutsideTotal")}
                                      </span>
                                    )}
                                    {/* On the month-grouped all tab a labor row can sit under a
                                        month ≠ its issue month — the service-month stamp says
                                        which month the payment is FOR (mirrors the mobile card). */}
                                    {invoice.type === "labor" && invoice.service_month && (
                                      <span
                                        className="stamp ml-2"
                                        style={{ fontSize: 10, verticalAlign: "middle" }}
                                        data-testid="labor-service-month-desktop"
                                      >
                                        {monthLabel(invoice.service_month)}
                                      </span>
                                    )}
                                    {/* A return row always sits under its type's stamp (month
                                        group or Return tab), so it carries none of its own; the
                                        settlement badge is skipped where it reads the same as that
                                        type (fr: both "Avoir"). Unapplied, the "outstanding avoir"
                                        stamp says it all. */}
                                    {invoice.type === "return" &&
                                      invoice.settled_via === "avoir" &&
                                      invoice.applied_to_invoice_id &&
                                      t("settledVia.avoirBadge") !== t("types.return") && (
                                      <span
                                        className="stamp accent ml-2"
                                        style={{ fontSize: 10, verticalAlign: "middle" }}
                                        data-testid="avoir-badge-desktop"
                                      >
                                        {t("settledVia.avoirBadge")}
                                      </span>
                                    )}
                                    {invoice.type === "return" && invoice.refunds_invoice_number && (
                                      <span
                                        className="ml-2 text-[11px]"
                                        style={{ color: "var(--muted)" }}
                                      >
                                        {t("refundOf", { number: invoice.refunds_invoice_number })}
                                      </span>
                                    )}
                                    {invoice.type === "return" && invoice.applied_to_invoice_number && (
                                      <span
                                        className="ml-2 text-[11px]"
                                        style={{ color: "var(--muted)" }}
                                        data-testid="applied-to-label-desktop"
                                      >
                                        {t("appliedTo", { number: invoice.applied_to_invoice_number })}
                                      </span>
                                    )}
                                    {invoice.type === "return" &&
                                      invoice.settled_via === "avoir" &&
                                      !invoice.applied_to_invoice_id && (
                                        <span
                                          className="stamp ml-2"
                                          style={{ fontSize: 10, verticalAlign: "middle" }}
                                          data-testid="outstanding-avoir-stamp-desktop"
                                        >
                                          {t("settledVia.outstanding")}
                                        </span>
                                      )}
                                  </td>
                                  <td className="num" style={{ color: "var(--muted)" }}>
                                    {formatDate(invoice.issue_date)}
                                  </td>
                                  <td>{invoice.recipient_name}</td>
                                  <td>
                                    <div className="flex flex-wrap items-center gap-1">
                                      {invoice.refundable_status != null && companyName ? (
                                        <TruncatedStamp
                                          className="max-w-[180px]"
                                          label={
                                            invoice.payment_method_label?.trim()
                                              ? `${localizeMethodLabel(invoice.payment_method_label, tBuiltins)} → ${companyName}`
                                              : `→ ${companyName}`
                                          }
                                        />
                                      ) : invoice.payment_method_label?.trim() ? (
                                        <span className="stamp">
                                          {localizeMethodLabel(invoice.payment_method_label, tBuiltins)}
                                        </span>
                                      ) : (
                                        <span style={{ color: "var(--muted)" }}>—</span>
                                      )}
                                      {invoice.refundable_status != null && (
                                        <span className={REFUND_STATUS_STAMP[invoice.refundable_status]}>
                                          {t(
                                            refundStatusI18nKey(invoice) ??
                                              REFUND_STATUS_I18N[invoice.refundable_status]
                                          )}
                                        </span>
                                      )}
                                    </div>
                                  </td>
                                  {showTvaCol && (
                                    <td className="num" style={{ textAlign: "right", color: "var(--muted)" }}>
                                      {tvaAmount > 0 ? formatEUR(tvaAmount) : "—"}
                                    </td>
                                  )}
                                  <td
                                    className={`num font-medium${invoice.total_amount < 0 ? " text-destructive" : ""}`}
                                    style={{ textAlign: "right" }}
                                  >
                                    {formatEUR(invoice.total_amount)}
                                  </td>
                                  <td
                                    style={{ textAlign: "right" }}
                                    onClick={(e) => {
                                      // The cell's empty area opens the row like any
                                      // other cell; its buttons (and the popovers and
                                      // dialogs they open) keep their clicks.
                                      const el = e.target as HTMLElement;
                                      if (el !== e.currentTarget && el.parentElement !== e.currentTarget) {
                                        e.stopPropagation();
                                      }
                                    }}
                                  >
                                    <div className="flex items-center justify-end gap-1">
                                      {canManageInvoices && !invoice.is_auto_generated && (
                                        <InvoiceHighlightPicker
                                          invoice={invoice}
                                          onUpdated={loadInvoices}
                                        />
                                      )}
                                      {canTransferToCompany &&
                                        invoice.type === "materials_services" &&
                                        invoice.refundable_status == null &&
                                        // Only a positive purchase can be paid back (the API refuses the rest).
                                        invoice.total_amount > 0 &&
                                        !invoice.paid_by_company && (
                                          <TransferToCompanyPaymentAction
                                            invoiceId={invoice.id}
                                            onSuccess={loadInvoices}
                                          />
                                        )}
                                      {canManageInvoices && !invoice.is_auto_generated &&
                                        (invoice.refundable_status === "refunded" ? (
                                          // Locked by the API until its refund status is cleared:
                                          // say so instead of a delete that can only fail.
                                          <span
                                            role="img"
                                            className="inline-flex h-7 w-7 items-center justify-center"
                                            style={{ color: "var(--muted)" }}
                                            aria-label={t("errorRefundedLocked")}
                                            title={t("errorRefundedLocked")}
                                            data-testid="refunded-locked-desktop"
                                          >
                                            <Lock size={13} aria-hidden />
                                          </span>
                                        ) : (
                                          <Button
                                            variant="ghost"
                                            size="sm"
                                            className="h-7 w-7 p-0"
                                            style={{ color: "var(--muted)" }}
                                            aria-label={t("deleteExpense", { number: invoice.invoice_number })}
                                            title={t("deleteExpense", { number: invoice.invoice_number })}
                                            onClick={() => handleDelete(invoice)}
                                          >
                                            <Trash2 size={13} aria-hidden />
                                          </Button>
                                        ))}
                                    </div>
                                  </td>
                                </tr>
                                {isOpen && (
                                  <InvoiceDetailRow
                                    projectId={projectId}
                                    invoiceId={invoice.id}
                                    canManage={canManageInvoices}
                                    canTransferToCompany={canTransferToCompany}
                                    colSpan={colCount}
                                    regionId={detailId}
                                    onMutated={loadInvoices}
                                    onCollapse={closeInvoice}
                                    companyName={companyName}
                                  />
                                )}
                              </Fragment>
                            );
                          })}
                        </Fragment>
                        );
                    })}
                  </tbody>
                </table>
                );
              })()
            )}
          </div>
          </>
        )}
        </>
      )}
    </>
  );

  // What "Biểu đồ" covers: the whole site from its first expense (the default)
  // or one of the years that hold an expense. A year that left the list (the
  // site changed) falls back to the whole site.
  const chartYears = summary ? expenseYears(summary.invoices) : [];
  const period: ChartPeriod = chartPeriod !== "all" && chartYears.includes(chartPeriod) ? chartPeriod : "all";
  const chartRange =
    view === "charts" && summary
      ? expenseChartRange(buildExpenseMonths(summary.invoices, { period, today: chartToday }))
      : null;

  return (
    <div className="fade-up space-y-6 px-4 pb-12 lg:px-8">
      {confirmDialog}
      {canViewBudget ? (
        <Tabs value={view} onValueChange={setView} className="gap-6">
          <div
            className="flex flex-wrap items-end justify-between gap-x-4 border-b"
            style={{ borderColor: "var(--line-2)" }}
          >
            <TabsList
              aria-label={t("viewTabs.label")}
              className="gap-0 rounded-none bg-transparent p-0"
              data-testid="expense-view-tabs"
            >
              <TabsTrigger value="charts" className={VIEW_TAB_CLASS}>
                {t("viewTabs.charts")}
              </TabsTrigger>
              <TabsTrigger value="ledger" className={VIEW_TAB_CLASS}>
                {t("viewTabs.ledger")}
              </TabsTrigger>
            </TabsList>
            {/* What the charts cover: from the first expense entered, or one year. */}
            {view === "charts" && chartRange ? (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1.5" data-testid="expense-charts-period">
                <div className="seg" role="group" aria-label={t("charts.period.label")}>
                  {(["all", ...chartYears] as ChartPeriod[]).map((option) => (
                    <button
                      key={option}
                      type="button"
                      className={period === option ? "on" : ""}
                      aria-pressed={period === option}
                      onClick={() => setChartPeriod(option)}
                      data-testid={`expense-charts-period-${option}`}
                    >
                      {option === "all" ? t("charts.period.all") : t("charts.period.year", { year: option })}
                    </button>
                  ))}
                </div>
                <span className="text-step-2 num" style={{ color: "var(--muted)" }} data-testid="expense-charts-range">
                  {chartRange}
                </span>
              </div>
            ) : null}
          </div>
          <TabsContent value="charts" className="space-y-5">
            {/* The same four figures as above the ledger, then the two purses
                (money in, spent, balance: the figures of "Chi tiết quỹ & loại"),
                then the charts. Here the month's label keeps to one line and its
                comparison goes under the figure. One fetch serves both views: a
                failed load says so here too. */}
            {summary ? (
              <>
                <ExpensePursesSummary
                  variant="strip"
                  invoices={summary.invoices}
                  meta={summary.meta}
                  listHref={listHref}
                  refundableHref={`/${locale}/billing/refundable-invoices?project=${projectId}`}
                  comparisonPlacement="below"
                />
                <ExpensePursesSummary
                  variant="purses"
                  invoices={summary.invoices}
                  meta={summary.meta}
                  listHref={listHref}
                />
                {/* The site's three other figures, as Tổng quan prints them. */}
                <ExpenseSiteFigures
                  projectId={projectId}
                  invoices={summary.invoices}
                  budget={project?.budget}
                  fundsReleasedTotal={summary.meta.fundsReleasedTotal}
                  bankCredit={summary.bankCredit}
                  siteName={project?.name ?? null}
                  overviewHref={`/${locale}/dashboard?project=${projectId}`}
                  listHref={listHref}
                  onRetry={() => void loadInvoices()}
                />
              </>
            ) : null}
            {error && !summary ? (
              <Alert variant="destructive">
                <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
                  <span>{error}</span>
                  {loadFailed && !isLoading && (
                    <Button type="button" variant="outline" size="sm" onClick={() => void loadInvoices()}>
                      {tErrors("retry")}
                    </Button>
                  )}
                </AlertDescription>
              </Alert>
            ) : (
              <ExpenseCharts
                invoices={summary ? summary.invoices : null}
                spentByPurse={summary?.spentByPurse}
                period={period}
                today={chartToday}
                listHref={listHref}
                refundableHref={`/${locale}/billing/refundable-invoices?project=${projectId}`}
                newExpenseHref={canManageInvoices ? `/${locale}/projects/${projectId}/invoices/new` : null}
                overviewHref={`/${locale}/dashboard?project=${projectId}`}
                moneyFlowHref={isCompanyAdmin(user?.companies, currentProject?.company_id ?? null, user?.permissions) ? `/${locale}/projects/${projectId}/diagrams/money-flow` : null}
              />
            )}
          </TabsContent>
          <TabsContent value="ledger" className="space-y-6">
            {ledger}
          </TabsContent>
        </Tabs>
      ) : (
        ledger
      )}
    </div>
  );
}
