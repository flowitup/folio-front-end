/**
 * DashboardPage — the Project / Company switch and the company view.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import enMessages from "@/messages/en.json";
import type { Project } from "@/types/project";
import { getCompanyOverview, type CompanyOverviewResponse } from "@/lib/api/company-overview-api";
import { wagesAnswer } from "@/lib/dashboard/__tests__/company-wages-fixture";
import { fetchInvoicesWithMeta } from "@/lib/api/invoice-api";
import { fetchLaborMonthClosures, fetchLaborMonthlySummary, fetchLaborPaymentsSummary } from "@/lib/api/labor";
import DashboardPage from "../page";

vi.mock("@/lib/api/invoice-api", () => ({
  fetchInvoicesWithMeta: vi.fn().mockResolvedValue({ invoices: [], funds_released_total: 0, company_spent_total: 0, personal_spent_total: 0 }),
}));
vi.mock("@/lib/api/task-api", () => ({ fetchTasks: vi.fn().mockResolvedValue([]) }));
// The site blocks (S3-WEB-18) fetch for themselves and link through
// next-intl's navigation; this page test is not about them.
vi.mock("@/components/dashboard/site-blocks", () => ({ SiteBlocks: () => null }));
vi.mock("@/lib/api/labor", () => ({
  fetchLaborMonthlySummary: vi.fn().mockResolvedValue({
    rows: [{ year: 2026, month: 7, total_days: 5, total_cost: 500, workers: [{ worker_id: "w1", worker_name: "Ân", days_worked: 5, total_cost: 500 }] }],
  }),
  fetchLaborPaymentsSummary: vi.fn().mockResolvedValue({ months: [] }),
  // The "Tháng đã chốt" chip left with the site cards: nothing may ask for closures any more.
  fetchLaborMonthClosures: vi.fn().mockResolvedValue([]),
}));
// The company page's top asks one route (S3-WEB-17); left pending, this test is about the switch.
// A caller who is not a company admin never asks it (PO W5-9).
vi.mock("@/lib/api/company-overview-api", () => ({ getCompanyOverview: vi.fn(() => new Promise(() => {})), getCompanyLaborDays: vi.fn(() => new Promise(() => {})) }));

const mockSelectProject = vi.fn();
const project = (id: string, name: string, budget: number | null, spent: number): Project =>
  ({ id, name, address: null, owner_id: "u", user_count: 1, created_at: "", company_id: "c-1", budget, spent, spent_invoiced: spent, spent_personal: 0, my_permissions: ["project:view_budget"] }) as Project;
const projects = [project("p-1", "Nhà 13", 100000, 40000), project("p-2", "Nhà số 1", 50000, 60000)];

vi.mock("@/context/ProjectContext", () => ({
  useProject: () => ({ selectedProject: projects[0], projects, selectProject: mockSelectProject, isLoading: false }),
}));
const ADMIN = { permissions: ["project:view_budget"], companies: [{ id: "c-1", legal_name: "AVN", role: "admin", is_primary: true }] };
const MEMBER = { permissions: ["project:view_budget"], companies: [{ id: "c-1", legal_name: "AVN", role: "member", is_primary: true }] };
let mockUser: typeof ADMIN = ADMIN;
vi.mock("@/context/AuthContext", () => ({
  useAuth: () => ({ user: mockUser }),
}));

function renderDashboard() {
  return render(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <DashboardPage />
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  mockUser = ADMIN;
});

describe("DashboardPage — company scope", () => {
  it("switches to the company view and back to a project", async () => {
    window.localStorage.setItem("folio.overview.scope", "project");
    renderDashboard();
    fireEvent.click(within(screen.getByTestId("overview-scope-toggle")).getByRole("button", { name: "Company" }));

    expect(await screen.findByTestId("company-overview")).toBeInTheDocument();
    expect(window.localStorage.getItem("folio.overview.scope")).toBe("company");
    expect(await screen.findByTestId("company-wages-by-site")).toBeInTheDocument();

    fireEvent.click(within(screen.getByTestId("overview-scope-toggle")).getByRole("button", { name: "Project" }));
    expect(window.localStorage.getItem("folio.overview.scope")).toBe("project");
    expect(screen.queryByTestId("company-overview")).toBeNull();
  });

  it("takes out what sprint-3 po.md §17.5 says leaves the page, and keeps the type chart and the wages by site", async () => {
    window.localStorage.setItem("folio.overview.scope", "company");
    renderDashboard();
    await screen.findByTestId("company-overview");
    // Kept: the page top from one answer, "Chi tiêu hàng tháng theo loại", "Lương chưa trả" by site and month.
    await waitFor(() => expect(getCompanyOverview).toHaveBeenCalledWith("c-1"));
    expect(within(screen.getByTestId("company-charts")).getByTestId("overview-type-minis")).toBeInTheDocument();
    // In this order: the page top, then the type chart with the wages by site and month after it (right of it from lg, D1 company-1280).
    const [top, charts, wages] = ["company-overview-a", "company-charts", "company-wages-by-site"].map((id) => screen.getByTestId(id));
    expect(top.compareDocumentPosition(charts) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(charts.compareDocumentPosition(wages) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Gone: the ink band and its tiles ("Tổng công" with the days), the footnote,
    // the month select, "Công & lương 6 tháng", "Chi theo công trình", the site cards, the attention rail.
    for (const id of [
      "company-overview-band",
      "company-kpis",
      "company-footnote",
      "company-month-select",
      "company-labor-chart",
      "company-project-chart",
      "company-project-card",
      "company-project-closed",
      "company-attention",
      // PO W6-16 (1): the wages list added up in the browser, its month, caption, "Xem cả" and partial line.
      "company-wages",
      "company-wages-month",
      "company-wages-caption",
      "company-wage-track",
    ]) {
      expect(screen.queryByTestId(id)).toBeNull();
    }
    expect(screen.queryByText("Days & wages:")).toBeNull();
    expect(screen.queryByText("Days & wages, last 6 months")).toBeNull();
    // The fetch only the closed-month chip used is not made any more, nor the per-site
    // labor answers the browser-made list added up (W6-16 (1)).
    expect(fetchLaborMonthClosures).not.toHaveBeenCalled();
    expect(fetchLaborMonthlySummary).not.toHaveBeenCalled();
    expect(fetchLaborPaymentsSummary).not.toHaveBeenCalled();
    expect(screen.queryByText("Wages to pay")).toBeNull();
  });

  it("opens on the company view when it was the last choice", async () => {
    window.localStorage.setItem("folio.overview.scope", "company");
    renderDashboard();
    expect(await screen.findByTestId("company-overview")).toBeInTheDocument();
    await waitFor(() => expect(getCompanyOverview).toHaveBeenCalledWith("c-1"));
  });

  it("opens an admin with several projects on the company view when nothing is stored", async () => {
    renderDashboard();
    expect(await screen.findByTestId("company-overview")).toBeInTheDocument();
  });

  it("keeps the project view once an admin picked it", async () => {
    renderDashboard();
    await screen.findByTestId("company-overview");
    fireEvent.click(within(screen.getByTestId("overview-scope-toggle")).getByRole("button", { name: "Project" }));
    expect(window.localStorage.getItem("folio.overview.scope")).toBe("project");
    expect(screen.queryByTestId("company-overview")).toBeNull();
  });

  it("gives a member no company switch and no company figures", async () => {
    mockUser = MEMBER;
    renderDashboard();
    expect(await screen.findByTestId("overview-member-finances")).toBeInTheDocument();
    expect(screen.queryByTestId("overview-scope-toggle")).toBeNull();
    expect(screen.queryByTestId("company-overview")).toBeNull();
    expect(screen.queryByText("All wages for this month are paid.")).toBeNull();
    expect(getCompanyOverview).not.toHaveBeenCalled();
  });

  it("falls back to the project view when a member has 'company' stored", async () => {
    mockUser = MEMBER;
    window.localStorage.setItem("folio.overview.scope", "company");
    renderDashboard();
    expect(await screen.findByTestId("overview-member-finances")).toBeInTheDocument();
    expect(screen.queryByTestId("company-overview")).toBeNull();
    expect(screen.queryByTestId("overview-scope-toggle")).toBeNull();
    expect(getCompanyOverview).not.toHaveBeenCalled();
  });

  it("opens the site named by ?project= (a site name of the company page opened in a new tab), then drops it from the URL", async () => {
    window.localStorage.setItem("folio.overview.scope", "company");
    window.history.pushState({}, "", "/en/dashboard?project=p-2");
    renderDashboard();
    await vi.waitFor(() => expect(mockSelectProject).toHaveBeenCalledWith("p-2"));
    // For this visit only: the stored choice stays.
    expect(window.localStorage.getItem("folio.overview.scope")).toBe("company");
    expect(window.location.search).toBe("");
    expect(screen.queryByTestId("company-overview")).toBeNull();
    window.history.pushState({}, "", "/");
  });

  it("ignores ?project= naming a site the user does not have", async () => {
    window.localStorage.setItem("folio.overview.scope", "company");
    window.history.pushState({}, "", "/en/dashboard?project=p-x");
    renderDashboard();
    expect(await screen.findByTestId("company-overview")).toBeInTheDocument();
    expect(mockSelectProject).not.toHaveBeenCalled();
    window.history.pushState({}, "", "/");
  });

  it("lists only the companies the user administers", async () => {
    mockUser = {
      permissions: ["project:view_budget"],
      companies: [
        { id: "c-1", legal_name: "AVN", role: "admin", is_primary: true },
        { id: "c-2", legal_name: "Other", role: "member", is_primary: false },
      ],
    };
    projects.push(project("p-3", "Nhà khác", null, 0));
    projects[2].company_id = "c-2";
    try {
      renderDashboard();
      expect(await screen.findByTestId("company-overview")).toBeInTheDocument();
      // One administered company: no company picker, and the other company's site is not added up.
      expect(screen.queryByRole("combobox", { name: "Company" })).toBeNull();
      await waitFor(() => expect(getCompanyOverview).toHaveBeenCalledWith("c-1"));
      expect(getCompanyOverview).not.toHaveBeenCalledWith("c-2");
      // The type chart reads the two sites of this company (the site view may also read its own site).
      expect(new Set(vi.mocked(fetchInvoicesWithMeta).mock.calls.map((c) => c[0]))).toEqual(new Set(["p-1", "p-2"]));
    } finally {
      projects.pop();
    }
  });

  it("prints the header line and 'Lương chưa trả' by site and month from the one answer", async () => {
    vi.mocked(getCompanyOverview).mockResolvedValueOnce(wagesAnswer as unknown as CompanyOverviewResponse);
    renderDashboard();
    // §17.5 item 1: "Tổng quan công ty" and "{weekday} {date} · {company} · {n} sites" from as_of and site_count.
    expect(await screen.findByTestId("company-context")).toHaveTextContent(/^Wednesday 09\/12\/2026 · AVN · 9 sites$/);
    expect(screen.getByRole("heading", { name: "Company overview" })).toBeInTheDocument();
    const wages = screen.getByTestId("company-wages-by-site");
    expect(wages.querySelectorAll("[data-wages-site]")).toHaveLength(8);
    // Beside the chart from 1280 (xl) only; stacked below, as D1 draws 1024.
    const band = wages.parentElement!.parentElement!;
    expect(band.className).toMatch(/(^| )xl:flex-row( |$)/);
    expect(band.className).not.toMatch(/(^| )lg:/);
    expect(wages.parentElement!.className).toMatch(/(^| )xl:flex-\[1_1_0%\]( |$)/);
    // "Mở Nhân công": the Nhân công page of the site open in the sidebar, which is of this company.
    expect(within(wages).getByRole("link", { name: "Open Labour" })).toHaveAttribute("href", "/en/projects/p-1/labor");
    // "Workers owed the most" on the served rows (PO W7-3): seven, the caption's counts, "Show all 60".
    const list = within(wages).getByTestId("company-owed-workers");
    expect(list.querySelectorAll("tbody tr")).toHaveLength(7);
    expect(within(list).getByTestId("company-owed-workers-caption")).toHaveTextContent("7 of 60 workers · one worker on several sites is added up.");
    expect(within(list).getByRole("button", { name: "Show all 60 workers" })).toBeInTheDocument();
    // Nothing added up in the browser: no labor answer is read for the page.
    expect(fetchLaborMonthlySummary).not.toHaveBeenCalled();
  });

  it("shows no wages block when the answer could not be read (the page top says so)", async () => {
    vi.mocked(getCompanyOverview).mockRejectedValueOnce(new Error("503"));
    renderDashboard();
    expect(await screen.findByTestId("company-overview-error")).toBeInTheDocument();
    // The page hears of the failure in an effect after the top's render.
    await waitFor(() => expect(screen.queryByTestId("company-wages-by-site")).toBeNull());
    expect(screen.queryByTestId("company-context")).toBeNull();
  });

  it("keeps one chart on the company view: spend by type", async () => {
    renderDashboard();
    const charts = await screen.findByTestId("company-charts");
    expect(within(charts).getByTestId("overview-type-minis")).toBeInTheDocument();
    expect(within(charts).queryByTestId("company-labor-chart")).toBeNull();
    expect(within(charts).queryByTestId("company-project-chart")).toBeNull();
  });
});
