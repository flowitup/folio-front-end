/**
 * DashboardPage — the Project / Company switch and the company view.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import enMessages from "@/messages/en.json";
import type { Project } from "@/types/project";
import { getCompanyOverview } from "@/lib/api/company-overview-api";
import { fetchInvoicesWithMeta } from "@/lib/api/invoice-api";
import { fetchLaborMonthClosures, fetchLaborMonthlySummary } from "@/lib/api/labor";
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
vi.mock("@/lib/api/company-overview-api", () => ({ getCompanyOverview: vi.fn(() => new Promise(() => {})) }));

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
    expect(await within(screen.getByTestId("company-wages")).findByText("Ân")).toBeInTheDocument();

    fireEvent.click(within(screen.getByTestId("overview-scope-toggle")).getByRole("button", { name: "Project" }));
    expect(window.localStorage.getItem("folio.overview.scope")).toBe("project");
    expect(screen.queryByTestId("company-overview")).toBeNull();
  });

  it("takes out what sprint-3 po.md §17.5 says leaves the page, and keeps the type chart and the wages list", async () => {
    window.localStorage.setItem("folio.overview.scope", "company");
    renderDashboard();
    await screen.findByTestId("company-overview");
    // Kept: the page top from one answer, "Chi tiêu hàng tháng theo loại", today's wages list.
    await waitFor(() => expect(getCompanyOverview).toHaveBeenCalledWith("c-1"));
    expect(within(screen.getByTestId("company-charts")).getByTestId("overview-type-minis")).toBeInTheDocument();
    expect(await within(screen.getByTestId("company-wages")).findByText("Ân")).toBeInTheDocument();
    // In this order, top to bottom: the page top, the type chart, the wages list.
    const [top, charts, wages] = ["company-overview-a", "company-charts", "company-wages"].map((id) => screen.getByTestId(id));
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
    ]) {
      expect(screen.queryByTestId(id)).toBeNull();
    }
    expect(screen.queryByText("Days & wages:")).toBeNull();
    expect(screen.queryByText("Days & wages, last 6 months")).toBeNull();
    // The fetch only the closed-month chip used is not made any more.
    expect(fetchLaborMonthClosures).not.toHaveBeenCalled();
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
      await waitFor(() => expect(fetchLaborMonthlySummary).toHaveBeenCalledTimes(2));
      expect(vi.mocked(fetchLaborMonthlySummary).mock.calls.map((c) => c[0]).sort()).toEqual(["p-1", "p-2"]);
      // The type chart reads the two sites of this company (the site view may also read its own site).
      expect(new Set(vi.mocked(fetchInvoicesWithMeta).mock.calls.map((c) => c[0]))).toEqual(new Set(["p-1", "p-2"]));
    } finally {
      projects.pop();
    }
  });

  it("names the month of the wages list now that the month select is gone", async () => {
    renderDashboard();
    const wages = await screen.findByTestId("company-wages");
    // July 2026: Ân worked 5 days (500 €) on each site, nothing paid yet; the only month with labor.
    expect(within(wages).getByTestId("company-wages-month")).toHaveTextContent("July 2026");
    // Worker line: days and what was paid, not days alone.
    expect(await within(wages).findByText(/10 days · paid 0,00 €/)).toBeInTheDocument();
    expect(wages.textContent).toMatch(/1\s000,00\s€/);
    // Each worker's bar has its own full-width row: the tracks compare.
    for (const track of within(wages).getAllByTestId("company-wage-track")) {
      expect(track.parentElement!.className).toContain("flex-col");
    }
    // PO W6-8 (a): the caption of D1's drawing, both counts from the list (Ân on two sites is one worker).
    expect(within(wages).getByTestId("company-wages-caption")).toHaveTextContent("1 of 1 workers · one worker on several sites is added up.");
    expect(screen.queryByTestId("company-wages-partial")).toBeNull();
  });

  it("says when a site's labor could not be read, instead of counting it as nothing", async () => {
    vi.mocked(fetchLaborMonthlySummary).mockRejectedValueOnce(new Error("500"));
    renderDashboard();
    const partial = await screen.findByTestId("company-wages-partial");
    expect(partial).toHaveTextContent("1");
  });

  it("keeps one chart on the company view: spend by type", async () => {
    renderDashboard();
    const charts = await screen.findByTestId("company-charts");
    expect(within(charts).getByTestId("overview-type-minis")).toBeInTheDocument();
    expect(within(charts).queryByTestId("company-labor-chart")).toBeNull();
    expect(within(charts).queryByTestId("company-project-chart")).toBeNull();
  });
});
