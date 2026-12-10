/**
 * DashboardPage — "Ledger desk" overview (design Canvas 3a).
 *
 * System time is pinned to Wed 2026-07-15 so "this month" (July) and the
 * agenda's "this week" (Mon 2026-07-13 → Sun 2026-07-19) are deterministic.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import enMessages from "@/messages/en.json";
import type { Invoice } from "@/types/invoice";
import type { Task } from "@/types/task";
import type { Project } from "@/types/project";
import { formatEURWhole } from "@/lib/utils/formatters";
import DashboardPage from "../page";

// `formatEURWhole` uses fr-FR's narrow-no-break-space group/currency
// separators (U+202F / U+00A0); Testing Library's default text normalizer
// collapses the DOM's whitespace to plain spaces but does NOT touch the
// literal string passed to the matcher, so comparing the two directly always
// misses. Normalize both sides consistently instead.
const eur = (n: number) => formatEURWhole(n).replace(/[  ]/g, " ");

const mockFetchInvoicesWithMeta = vi.fn();
vi.mock("@/lib/api/invoice-api", () => ({
  fetchInvoicesWithMeta: (...args: unknown[]) => mockFetchInvoicesWithMeta(...args),
}));

const mockFetchTasks = vi.fn();
vi.mock("@/lib/api/task-api", () => ({
  fetchTasks: (...args: unknown[]) => mockFetchTasks(...args),
}));

// The site blocks (S3-WEB-18) fetch for themselves and link through
// next-intl's navigation: here only the mount line is under test, the
// rights it hands over.
const mockSiteBlocks = vi.fn();
vi.mock("@/components/dashboard/site-blocks", () => ({
  SiteBlocks: (props: Record<string, unknown>) => {
    mockSiteBlocks(props);
    return <div data-testid="site-blocks-mount" />;
  },
}));

const mockUseProject = vi.fn();
vi.mock("@/context/ProjectContext", () => ({
  useProject: () => mockUseProject(),
}));

// The caller holds project:view_budget and the labor/invoice rights — these
// specs are not about the financing gate, so they render the full money
// surface. The member specs below swap in a member's permissions.
const MANAGER_PERMS = ["project:view_budget", "project:manage_labor", "project:manage_invoices"];
let mockPermissions = MANAGER_PERMS;
let mockUser: { permissions: string[]; companies?: unknown[] } | null = null;
vi.mock("@/context/AuthContext", () => ({
  useAuth: () => ({ user: mockUser ?? { permissions: mockPermissions } }),
}));

function mkInvoice(partial: Partial<Invoice> & Pick<Invoice, "type" | "issue_date" | "total_amount">): Invoice {
  return {
    id: `inv-${Math.random()}`,
    project_id: "p-1",
    invoice_number: "INV-1",
    recipient_name: "Vendor",
    recipient_address: null,
    notes: null,
    items: [],
    created_by: "u-1",
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    payment_method_id: null,
    payment_method_label: null,
    source_billing_document_id: null,
    is_auto_generated: false,
    service_month: null,
    ...partial,
  };
}

function mkTask(partial: Partial<Task>): Task {
  return {
    id: `task-${Math.random()}`,
    project_id: "p-1",
    title: "Task",
    description: null,
    status: "todo",
    priority: "medium",
    assignee_id: null,
    due_date: null,
    position: 0,
    labels: [],
    created_by: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    ...partial,
  };
}

function renderDashboard() {
  return render(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <DashboardPage />
    </NextIntlClientProvider>
  );
}

beforeEach(() => {
  // Fake only `Date` — faking timers wholesale would also stub setTimeout,
  // which the Testing Library `waitFor`/`findBy*` polling below relies on.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 6, 15, 12, 0, 0)); // Wed 2026-07-15
  vi.clearAllMocks();
  mockPermissions = MANAGER_PERMS;
  mockUser = null;
  mockFetchInvoicesWithMeta.mockResolvedValue({ invoices: [], funds_released_total: 0, company_spent_total: 0, personal_spent_total: 0, company_name: null });
  mockFetchTasks.mockResolvedValue([]);
});

afterEach(() => {
  vi.useRealTimers();
});


/**
 * The hero's headline figure, under the label "Remaining to spend". Since the
 * (i) "Số này tính thế nào" sits beside the label (S3-WEB-20), the figure is
 * no longer the label's next sibling: it is found by its own test id.
 */
const headlineOf = (panel: ReturnType<typeof within>) => {
  panel.getByText("Remaining to spend");
  return panel.getByTestId("overview-headline-figure");
};

describe("DashboardPage — no project selected", () => {
  it("offers to create a project instead of a dashboard of zeros", () => {
    mockUseProject.mockReturnValue({ selectedProject: null, isLoading: false });
    mockUser = { permissions: ["project:create"], companies: [{ id: "c-1", role: "admin" }] };
    renderDashboard();

    expect(mockFetchInvoicesWithMeta).not.toHaveBeenCalled();
    expect(mockFetchTasks).not.toHaveBeenCalled();
    expect(screen.getByTestId("overview-no-project")).toHaveTextContent(enMessages.projects.noProjectsYet);
    expect(screen.getByRole("link", { name: enMessages.projects.createFirst })).toHaveAttribute(
      "href",
      "/en/projects?new=1"
    );
    expect(screen.queryByTestId("overview-money-panel")).toBeNull();
    expect(screen.queryByText("Nothing on the agenda this week.")).toBeNull();
  });

  it("tells a member without projects to wait for an assignment", () => {
    mockUseProject.mockReturnValue({ selectedProject: null, isLoading: false });
    mockUser = { permissions: [], companies: [{ id: "c-1", role: "member" }] };
    renderDashboard();

    expect(screen.getByTestId("overview-no-project")).toHaveTextContent(
      enMessages.projects.waitingForAssignment.title
    );
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("names the company a member waits in", () => {
    mockUseProject.mockReturnValue({ selectedProject: null, isLoading: false });
    mockUser = {
      permissions: [],
      companies: [{ id: "c-1", role: "member", legal_name: "Bâti Sud", is_primary: true }],
    };
    renderDashboard();

    expect(screen.getByTestId("overview-waiting-company")).toHaveTextContent("Bâti Sud");
  });

  it("shows nothing final while the projects are still loading", () => {
    mockUseProject.mockReturnValue({ selectedProject: null, isLoading: true });
    renderDashboard();
    expect(screen.queryByTestId("overview-no-project")).toBeNull();
  });

  it("says the projects failed to load, with a retry, instead of inviting a first project", () => {
    const refetch = vi.fn().mockResolvedValue(undefined);
    mockUseProject.mockReturnValue({ selectedProject: null, isLoading: false, error: "load_failed", refetch });
    mockUser = { permissions: ["project:create"], companies: [{ id: "c-1", role: "admin" }] };
    renderDashboard();

    expect(screen.getByTestId("overview-projects-error")).toHaveTextContent(enMessages.projects.loadError);
    expect(screen.queryByTestId("overview-no-project")).toBeNull();
    expect(screen.queryByRole("link", { name: enMessages.projects.createFirst })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: enMessages.projects.retry }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });
});

describe("DashboardPage — company purse cash", () => {
  const project: Partial<Project> = { id: "p-1", name: "Villa", budget: 4000 };

  beforeEach(() => {
    mockUseProject.mockReturnValue({ selectedProject: project });
    mockFetchTasks.mockResolvedValue([]);
  });

  it("says how much of the company purse spend is cash handed out", async () => {
    mockFetchInvoicesWithMeta.mockResolvedValue({
      invoices: [],
      funds_released_total: 5000,
      funds_released_company_total: 5000,
      funds_released_personal_total: 0,
      company_spent_total: 500,
      personal_spent_total: 0,
      company_cash_advanced_total: 3000,
      company_name: "Acme Co",
    });
    renderDashboard();
    const line = await screen.findByTestId("overview-purse-cash-company");
    const norm = (s: string | null) => (s ?? "").replace(/\s/g, " ");
    await waitFor(() => expect(norm(line.textContent)).toBe(norm(`including ${eur(3000)} cash advance`)));
    expect(screen.queryByTestId("overview-purse-cash-personal")).toBeNull();
  });

  it("shows no cash line when nothing was advanced", async () => {
    mockFetchInvoicesWithMeta.mockResolvedValue({
      invoices: [],
      funds_released_total: 5000,
      company_spent_total: 500,
      personal_spent_total: 0,
      company_name: "Acme Co",
    });
    renderDashboard();
    await screen.findByTestId("overview-money-panel");
    expect(screen.queryByTestId("overview-purse-cash-company")).toBeNull();
  });
});

describe("DashboardPage — money panel figures", () => {
  const project: Partial<Project> = { id: "p-1", name: "Villa", budget: 4000 };

  beforeEach(() => {
    mockUseProject.mockReturnValue({ selectedProject: project });
    mockFetchInvoicesWithMeta.mockResolvedValue({
      invoices: [
        // July (current month) — company-paid labor.
        mkInvoice({ type: "labor", issue_date: "2026-07-05", total_amount: 500, paid_by_personal: false }),
        // June (previous month) — personal, still refundable.
        mkInvoice({
          type: "materials_services",
          issue_date: "2026-06-10",
          total_amount: 400,
          paid_by_personal: true,
          refundable_status: "refundable",
        }),
      ],
      funds_released_total: 5000,
      funds_released_company_total: 3500,
      funds_released_personal_total: 1500,
      company_spent_total: 500,
      personal_spent_total: 400,
      company_name: "Acme Co",
    });
    mockFetchTasks.mockResolvedValue([]);
  });

  it("shows credit remaining, this month's spend, and the purse figures", async () => {
    renderDashboard();
    const moneyPanel = within(await screen.findByTestId("overview-money-panel"));

    // spentTotal = 500 + 400 = 900; budget 4000 → left = 3100.
    await waitFor(() => expect(moneyPanel.getByText(eur(3100))).toBeInTheDocument());

    // Spent this month (July) = 500 — read via its label's sibling since the
    // company purse also happens to show "500 €" for its own spent figure.
    const spentThisMonthLabel = moneyPanel.getByText("Spent this month");
    expect(spentThisMonthLabel.nextElementSibling?.textContent).toBe(formatEURWhole(500));
    // +25 % vs June (400 → 500).
    expect(moneyPanel.getByText(/\+25\s% vs Jun/)).toBeInTheDocument();

    // "Cần xử lý" (L52): the single 400 € expense is owed back by BOTH
    // channels (company hasn't reimbursed, bank hasn't refunded), so it counts
    // in each row. The two rows are separate balances and are never summed;
    // the hero no longer carries them as pills.
    expect(moneyPanel.queryByTestId("dashboard-refundable-by-company")).toBeNull();
    // Normalize NBSP/narrow-NBSP from the currency formatter to plain spaces.
    const norm = (s: string | null) => (s ?? "").replace(/\s/g, " ");
    const needs = within(screen.getByTestId("overview-needs-action"));
    expect(needs.getByTestId("needs-action-company").textContent).toContain("Awaiting company refund");
    expect(norm(needs.getByTestId("needs-action-company-amount").textContent)).toBe(eur(400));
    expect(needs.getByTestId("needs-action-bank").textContent).toContain("Awaiting bank refund");
    expect(norm(needs.getByTestId("needs-action-bank-amount").textContent)).toBe(eur(400));
    expect(norm(screen.getByTestId("overview-needs-action").textContent)).not.toContain(eur(800));

    // Company purse: released 3500 (3500 = 5000 - 1500), spent 500 → left 3000.
    expect(moneyPanel.getByText(eur(3000))).toBeInTheDocument();
    // Personal purse: released 1500, spent 400 → left 1100.
    expect(moneyPanel.getByText(eur(1100))).toBeInTheDocument();
  });

  it("renders the per-type monthly totals on the shared-scale chart", async () => {
    renderDashboard();
    const typeMinis = within(await screen.findByTestId("overview-type-minis"));

    // Labor total (6-mo window) = 500, Materials & Services = 400. The
    // screen-reader tables repeat the figures, so look at the visible text.
    const visible = { ignore: "script, style, table, table *" };
    expect(await typeMinis.findByText(eur(500), visible)).toBeInTheDocument();
    expect(typeMinis.getByText(eur(400), visible)).toBeInTheDocument();
    expect(typeMinis.getByText("Labor", visible)).toBeInTheDocument();
    expect(typeMinis.getByText("Materials & Services", visible)).toBeInTheDocument();
  });

  it("attaches a month|amount|count hover tooltip payload to every chart column", async () => {
    renderDashboard();
    const card = await screen.findByTestId("overview-type-minis");

    // 3 type charts × 6 month columns each, delegated to the shared data-tip hook.
    // `referenceDate` is deliberately null until a post-mount effect sets it
    // (SSR clock-mismatch guard), so the card renders once with empty buckets
    // — every column at 0 — before the real data arrives. Awaiting the card
    // alone resolves on that first paint, which is why this has to poll for
    // the settled value like the sibling assertions above do.
    await waitFor(() => {
      const hits = card.querySelectorAll("[data-tip]");
      expect(hits.length).toBe(18);
      // July has the labor spend seeded in this suite (time pinned to 2026-07-15).
      const julyLabor = [...hits].find((el) => el.getAttribute("data-tip")?.startsWith("Jul 2026|"));
      expect(julyLabor).toBeTruthy();
      const [, value, meta] = julyLabor!.getAttribute("data-tip")!.split("|");
      expect(value.replace(/[\u202f\u00a0]/g, " ")).toBe(eur(500));
      expect(meta).toMatch(/expense/);
    });
  });
});

describe("DashboardPage — agenda grouping", () => {
  const project: Partial<Project> = { id: "p-1", name: "Villa" };

  it("opens the clicked task and dates an overdue task from another year with its year", async () => {
    mockUseProject.mockReturnValue({ selectedProject: project });
    mockFetchTasks.mockResolvedValue([
      mkTask({ id: "old-1", title: "Last year thing", due_date: "2025-01-07" }),
      mkTask({ id: "now-1", title: "Friday thing", due_date: "2026-07-17" }),
    ]);
    renderDashboard();

    const oldRow = (await screen.findByText("Last year thing")).closest("a")!;
    expect(oldRow).toHaveAttribute("href", "/en/projects/p-1/planning?task=old-1");
    expect(oldRow).toHaveTextContent("2025");
    const nowRow = screen.getByText("Friday thing").closest("a")!;
    expect(nowRow).not.toHaveTextContent("2026");
  });

  it("groups non-done tasks into Overdue / Today / This week and excludes done/undated tasks", async () => {
    mockUseProject.mockReturnValue({ selectedProject: project });
    mockFetchTasks.mockResolvedValue([
      mkTask({ title: "Overdue thing", due_date: "2026-07-10" }),
      mkTask({ title: "Today thing", due_date: "2026-07-15" }),
      mkTask({ title: "Friday thing", due_date: "2026-07-17" }),
      mkTask({ title: "Next week thing", due_date: "2026-07-20" }),
      mkTask({ title: "Done thing", due_date: "2026-07-15", status: "done" }),
      mkTask({ title: "Undated thing", due_date: null }),
    ]);

    renderDashboard();

    expect(await screen.findByText("Overdue thing")).toBeInTheDocument();
    expect(screen.getByText("Today thing")).toBeInTheDocument();
    expect(screen.getByText("Friday thing")).toBeInTheDocument();
    expect(screen.queryByText("Next week thing")).toBeNull();
    expect(screen.queryByText("Done thing")).toBeNull();
    expect(screen.queryByText("Undated thing")).toBeNull();

    // Overdue task carries the "Overdue" stamp; the other groups don't repeat it as a stamp.
    const overdueStamps = screen.getAllByText("Overdue");
    expect(overdueStamps.length).toBeGreaterThan(0);
  });
});

describe("DashboardPage — project switch race (H1)", () => {
  it("ignores a stale response that resolves after switching to another project", async () => {
    const projectA: Partial<Project> = { id: "p-a", name: "Project A", budget: 1000 };
    const projectB: Partial<Project> = { id: "p-b", name: "Project B", budget: 2000 };

    let resolveA: (value: unknown) => void = () => {};
    const pendingA = new Promise((resolve) => {
      resolveA = resolve;
    });

    mockUseProject.mockReturnValue({ selectedProject: projectA });
    mockFetchInvoicesWithMeta.mockImplementation((pid: string) => {
      if (pid === "p-a") return pendingA;
      return Promise.resolve({
        invoices: [
          mkInvoice({ type: "labor", issue_date: "2026-07-05", total_amount: 200, paid_by_personal: false }),
        ],
        funds_released_total: 2000,
        company_spent_total: 200,
        personal_spent_total: 0,
        company_name: null,
      });
    });
    mockFetchTasks.mockResolvedValue([]);

    const { rerender } = renderDashboard();

    // Switch to project B before A's fetch has resolved.
    mockUseProject.mockReturnValue({ selectedProject: projectB });
    rerender(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <DashboardPage />
      </NextIntlClientProvider>
    );

    // B's headline lands: budget 2000, spent 200 → left 1800. Read via the
    // "Remaining to spend" label's sibling — the raw figure also coincidentally
    // matches the company purse's "left" in this fixture.
    const moneyPanel = within(await screen.findByTestId("overview-money-panel"));
    const normalizeSpaces = (s: string) => s.replace(/[  ]/g, " ");
    const headlineValue = () =>
      normalizeSpaces(headlineOf(moneyPanel)?.textContent ?? "");
    await waitFor(() => expect(headlineValue()).toBe(eur(1800)));

    // A's stale response resolves late (budget 1000, spent 999 → left 1) — a
    // race would overwrite B's figures with A's; the cancelled-flag guard
    // must drop it instead.
    resolveA({
      invoices: [
        mkInvoice({ type: "labor", issue_date: "2026-07-05", total_amount: 999, paid_by_personal: false }),
      ],
      funds_released_total: 1000,
      company_spent_total: 999,
      personal_spent_total: 0,
      company_name: null,
    });
    // Let the (would-be) stale update's microtask chain fully drain before
    // asserting it never landed.
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(headlineValue()).toBe(eur(1800));
  });
});

describe("DashboardPage — load failures", () => {
  const project: Partial<Project> = { id: "p-1", name: "Villa", budget: 10000 };
  const headline = (panel: ReturnType<typeof within>) =>
    headlineOf(panel)?.textContent;

  beforeEach(() => {
    mockUseProject.mockReturnValue({ selectedProject: project });
  });

  it("shows no made-up figures when the expenses fail to load", async () => {
    mockFetchInvoicesWithMeta.mockRejectedValue(new Error("HTTP 500"));
    renderDashboard();

    expect(await screen.findByText(enMessages.dashboard.loadError)).toBeInTheDocument();
    const moneyPanel = within(screen.getByTestId("overview-money-panel"));
    expect(headline(moneyPanel)).toBe("—");
    expect(moneyPanel.queryByText(eur(10000))).toBeNull();
    const typeMinis = within(screen.getByTestId("overview-type-minis"));
    expect(typeMinis.queryByText(eur(0))).toBeNull();
  });

  it("keeps the expense figures when only the tasks fail to load", async () => {
    mockFetchInvoicesWithMeta.mockResolvedValue({
      invoices: [mkInvoice({ type: "labor", issue_date: "2026-07-05", total_amount: 500, paid_by_personal: false })],
      funds_released_total: 0,
      company_spent_total: 500,
      personal_spent_total: 0,
      company_name: null,
    });
    mockFetchTasks.mockRejectedValue(new Error("HTTP 500"));
    renderDashboard();

    expect(await screen.findByText(enMessages.dashboard.loadError)).toBeInTheDocument();
    const moneyPanel = within(screen.getByTestId("overview-money-panel"));
    await waitFor(() => expect(headline(moneyPanel)?.replace(/[\u202f\u00a0]/g, " ")).toBe(eur(9500)));
  });
});

describe("DashboardPage — member without project money rights", () => {
  it("does not present the member's own pay as the project's spending", async () => {
    mockPermissions = ["project:read"];
    mockUseProject.mockReturnValue({
      selectedProject: { id: "p-1", name: "Villa", my_permissions: ["project:read"] },
    });
    mockFetchInvoicesWithMeta.mockResolvedValue({
      invoices: [mkInvoice({ type: "labor", issue_date: "2026-07-05", total_amount: 450 })],
      funds_released_total: 0,
      company_spent_total: 0,
      personal_spent_total: 0,
      company_name: null,
    });
    renderDashboard();

    const note = await screen.findByTestId("overview-member-finances");
    expect(note).toHaveTextContent(enMessages.dashboard.memberFinances.title);
    expect(within(note).getByRole("link")).toHaveAttribute("href", "/en/projects/p-1/labor");
    expect(screen.queryByTestId("overview-money-panel")).toBeNull();
    expect(screen.queryByTestId("overview-type-minis")).toBeNull();
  });
});

describe("DashboardPage — project with no budget", () => {
  it("shows what was spent, not a negative 'remaining' and '0% spent'", async () => {
    mockUseProject.mockReturnValue({ selectedProject: { id: "p-1", name: "Villa", budget: null } });
    mockFetchInvoicesWithMeta.mockResolvedValue({
      invoices: [mkInvoice({ type: "labor", issue_date: "2026-07-05", total_amount: 750, paid_by_personal: false })],
      funds_released_total: 0,
      company_spent_total: 750,
      personal_spent_total: 0,
      company_name: null,
    });
    renderDashboard();

    const noBudget = await screen.findByTestId("overview-no-budget");
    expect(noBudget).toHaveTextContent(enMessages.projects.bankRelease.noCredit);
    const moneyPanel = within(screen.getByTestId("overview-money-panel"));
    expect(moneyPanel.queryByText("Remaining to spend")).toBeNull();
    expect(moneyPanel.queryByText(/% spent/)).toBeNull();
    expect(moneyPanel.queryByText(eur(-750))).toBeNull();
  });
});

describe("DashboardPage — remaining is the credit minus total expenses", () => {
  it("subtracts every expense, personal included", async () => {
    mockUseProject.mockReturnValue({
      selectedProject: { id: "p-1", name: "Villa", budget: 10000, spent_by_credits: 1000 },
    });
    mockFetchInvoicesWithMeta.mockResolvedValue({
      invoices: [
        mkInvoice({ type: "materials_services", issue_date: "2026-07-05", total_amount: 1000 }),
        mkInvoice({ type: "materials_services", issue_date: "2026-07-06", total_amount: 2500, paid_by_personal: true }),
      ],
      funds_released_total: 4000,
      company_spent_total: 1000,
      personal_spent_total: 2500,
      company_name: null,
    });
    renderDashboard();

    const moneyPanel = within(await screen.findByTestId("overview-money-panel"));
    const norm = (v: string | null | undefined) => (v ?? "").replace(/[\u202f\u00a0]/g, " ");
    await waitFor(() =>
      expect(norm(headlineOf(moneyPanel)?.textContent)).toBe(eur(6500))
    );
    expect(norm(moneyPanel.getByText(/of credit spent/).textContent)).toBe(`35 % of credit spent · ${eur(3500)} (all expenses)`);
  });

  it("shows a remaining that adds up with the spent and credit, to the cent", async () => {
    mockUseProject.mockReturnValue({
      selectedProject: { id: "p-1", name: "Villa", budget: 5000, spent_by_credits: 3368.5 },
    });
    mockFetchInvoicesWithMeta.mockResolvedValue({
      invoices: [mkInvoice({ type: "others", issue_date: "2026-07-05", total_amount: 3368.5 })],
      funds_released_total: 5000,
      company_spent_total: 3368.5,
      personal_spent_total: 0,
      company_name: null,
    });
    renderDashboard();

    const moneyPanel = within(await screen.findByTestId("overview-money-panel"));
    const norm = (v: string | null | undefined) => (v ?? "").replace(/[\u202f\u00a0]/g, " ");
    // 5 000 € − 3 368,50 € = 1 631,50 €, to the cent: never a rounded 1 632 €
    // (or a rounded-up credit).
    await waitFor(() =>
      expect(norm(headlineOf(moneyPanel)?.textContent)).toBe("1 631,50 €")
    );
    expect(norm(moneyPanel.getByText(/of credit spent/).textContent)).toContain("3 368,50 €");
  });
});

describe("DashboardPage — expenses in neither purse", () => {
  it("names them instead of counting them in the company purse", async () => {
    mockUseProject.mockReturnValue({ selectedProject: { id: "p-1", name: "Villa", budget: 10000 } });
    mockFetchInvoicesWithMeta.mockResolvedValue({
      invoices: [
        mkInvoice({ type: "materials_services", issue_date: "2026-07-05", total_amount: 1000 }),
        mkInvoice({ type: "others", issue_date: "2026-07-05", total_amount: 500, paid_by_company: true }),
      ],
      funds_released_total: 10000,
      company_spent_total: 500,
      personal_spent_total: 0,
      company_name: null,
    });
    renderDashboard();

    const line = await screen.findByTestId("overview-unassigned-spend");
    expect(line.textContent?.replace(/[\u202f\u00a0]/g, " ")).toContain(`1 expense · ${eur(1000)}`);
    const moneyPanel = within(screen.getByTestId("overview-money-panel"));
    expect(moneyPanel.getAllByText("1 expense").length).toBeGreaterThan(0);
  });
});

describe("DashboardPage — while loading", () => {
  it("shows no empty-state wording before the expenses and tasks arrive", async () => {
    mockUseProject.mockReturnValue({ selectedProject: { id: "p-1", name: "Villa", budget: 10000 } });
    mockFetchInvoicesWithMeta.mockReturnValue(new Promise(() => {}));
    mockFetchTasks.mockReturnValue(new Promise(() => {}));
    renderDashboard();

    expect(await screen.findByTestId("overview-agenda-loading")).toBeInTheDocument();
    expect(screen.queryByText("Nothing on the agenda this week.")).toBeNull();
    expect(screen.queryByText(/no expenses/i)).toBeNull();
  });
});

describe("DashboardPage — while the project list loads (D3-002)", () => {
  beforeEach(() => {
    mockUseProject.mockReturnValue({ selectedProject: null, projects: [], isLoading: true });
  });

  it("shows placeholders, not final-looking zeros or empty-state copy", () => {
    renderDashboard();

    expect(mockFetchInvoicesWithMeta).not.toHaveBeenCalled();
    // Every panel is in its loading state…
    expect(screen.getByTestId("overview-money-panel")).toBeInTheDocument();
    expect(screen.getByTestId("overview-agenda-loading")).toBeInTheDocument();
    // …so no amount at all ("0 €" read as the project's real spend)…
    expect(document.body.textContent).not.toContain("€");
    // …and none of the empty states, which are only true once the data says so.
    expect(screen.queryByText(enMessages.projects.bankRelease.noCredit)).toBeNull();
    expect(screen.queryByText(enMessages.projects.bankRelease.noReleases)).toBeNull();
    expect(screen.queryByText("Nothing on the agenda this week.")).toBeNull();
    expect(screen.queryByText(/no expenses/i)).toBeNull();
  });
});

describe("DashboardPage — retry after a failed load (J1-003)", () => {
  it("offers a retry that loads the expenses and tasks again", async () => {
    mockUseProject.mockReturnValue({ selectedProject: { id: "p-1", name: "Villa", budget: 10000 } });
    mockFetchInvoicesWithMeta.mockRejectedValueOnce(new Error("HTTP 500")).mockResolvedValue({
      invoices: [mkInvoice({ type: "labor", issue_date: "2026-07-05", total_amount: 500, paid_by_personal: false })],
      funds_released_total: 0,
      company_spent_total: 500,
      personal_spent_total: 0,
      company_name: null,
    });
    renderDashboard();

    const alert = await screen.findByTestId("overview-load-error");
    expect(alert).toHaveTextContent(enMessages.dashboard.loadError);
    fireEvent.click(within(alert).getByRole("button", { name: enMessages.projects.retry }));

    await waitFor(() => expect(screen.queryByTestId("overview-load-error")).toBeNull());
    expect(mockFetchInvoicesWithMeta).toHaveBeenCalledTimes(2);
    expect(mockFetchTasks).toHaveBeenCalledTimes(2);
    const moneyPanel = within(screen.getByTestId("overview-money-panel"));
    await waitFor(() =>
      expect(
        headlineOf(moneyPanel)?.textContent?.replace(/[  ]/g, " ")
      ).toBe(eur(9500))
    );
  });
});

describe("DashboardPage — (i) \"Chưa giải ngân\" follows the bank card (S3-WEB-20, po.md §17.2 rule 7)", () => {
  const TRIGGER = `${enMessages.explainer.trigger}: ${enMessages.explainer.bank.figure}`;
  const answer = {
    invoices: [
      mkInvoice({
        type: "released_funds",
        issue_date: "2026-07-02",
        total_amount: 1500,
        bank_credit_kind: "manual",
        bank_credit_drawn: true,
        not_bank_money: false,
      }),
    ],
    funds_released_total: 1500,
    company_spent_total: 0,
    personal_spent_total: 0,
    company_name: null,
    bank_credit_drawn_total: 1500,
    bank_credit_drawn_count: 1,
    bank_credit_manual_total: 1500,
    bank_credit_manual_count: 1,
    bank_credit_manual_drawn_total: 1500,
    bank_credit_manual_drawn_count: 1,
    bank_credit_bank_refund_total: 0,
    bank_credit_bank_refund_count: 0,
    bank_credit_client_payments_total: 0,
    bank_credit_client_payments_count: 0,
    bank_credit_client_payments_refunded_total: 0,
    bank_credit_client_payments_refunded_count: 0,
    bank_credit_manual_not_bank_total: 0,
    bank_credit_manual_not_bank_count: 0,
  };

  it("an administrator who sees the bank card gets its (i), named after the figure", async () => {
    mockUseProject.mockReturnValue({ selectedProject: { id: "p-1", name: "Villa", budget: 10000 } });
    mockFetchInvoicesWithMeta.mockResolvedValue(answer);
    renderDashboard();

    const card = await screen.findByTestId("bank-release-chart");
    await waitFor(() => expect(within(card).getByRole("button", { name: TRIGGER })).toBeInTheDocument());
    fireEvent.click(within(card).getByRole("button", { name: TRIGGER }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByTestId("bank-explainer-result-amount").textContent).toBe(
      within(card).getByTestId("bank-release-remaining").textContent
    );
  });

  it("a site manager without the budget has no bank card, so no (i)", async () => {
    mockPermissions = ["project:manage_labor", "project:manage_invoices"];
    mockUseProject.mockReturnValue({
      selectedProject: {
        id: "p-1",
        name: "Villa",
        budget: null,
        my_permissions: ["project:manage_labor", "project:manage_invoices"],
      },
    });
    mockFetchInvoicesWithMeta.mockResolvedValue({ ...answer, invoices: [], funds_released_total: 0 });
    renderDashboard();

    await screen.findByTestId("overview-money-panel");
    expect(screen.queryByTestId("bank-release-chart")).toBeNull();
    expect(screen.queryByRole("button", { name: TRIGGER })).toBeNull();
  });
});

describe("DashboardPage — the site blocks are mounted (S3-WEB-18)", () => {
  const site: Partial<Project> = { id: "p-1", name: "Villa", budget: 4000, company_id: "c-1" };
  const lastProps = () => mockSiteBlocks.mock.calls.at(-1)?.[0] as Record<string, unknown>;

  it("an administrator of the site's company gets the blocks for the selected site, every right on", async () => {
    mockUser = { permissions: MANAGER_PERMS, companies: [{ id: "c-1", role: "admin" }] };
    mockUseProject.mockReturnValue({ selectedProject: site });
    renderDashboard();

    await screen.findByTestId("site-blocks-mount");
    expect(lastProps()).toEqual({
      projectId: "p-1",
      // The site's name, for the context line of block 1's (i) "Lương chưa trả".
      siteName: "Villa",
      canViewBudget: true,
      canViewLabor: true,
      canViewClientInvoices: true,
    });
  });

  it("a member without wage rights gets no block 1 and no client invoices", async () => {
    mockUser = { permissions: [], companies: [{ id: "c-1", role: "member" }] };
    mockUseProject.mockReturnValue({ selectedProject: { ...site, my_permissions: [] } });
    renderDashboard();

    await screen.findByTestId("site-blocks-mount");
    expect(lastProps()).toMatchObject({ canViewBudget: false, canViewLabor: false, canViewClientInvoices: false });
  });

  it("a pay reader sees the wages in full (block 1) but is not an administrator (no blocks 2 and 3)", async () => {
    mockUser = { permissions: [], companies: [{ id: "c-1", role: "member" }] };
    mockUseProject.mockReturnValue({ selectedProject: { ...site, my_permissions: ["project:view_pay"] } });
    renderDashboard();

    await screen.findByTestId("site-blocks-mount");
    expect(lastProps()).toMatchObject({ canViewLabor: true, canViewClientInvoices: false });
  });

  it("an administrator of another company is not handed this site's client invoices", async () => {
    mockUser = { permissions: MANAGER_PERMS, companies: [{ id: "c-2", role: "admin" }] };
    mockUseProject.mockReturnValue({ selectedProject: site });
    renderDashboard();

    await screen.findByTestId("site-blocks-mount");
    expect(lastProps()).toMatchObject({ canViewClientInvoices: false });
  });
});
