/**
 * DashboardPage tells the Topbar which company its company view adds up, so the
 * breadcrumb stops naming the selected project over company figures (D1-013).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import enMessages from "@/messages/en.json";
import type { Project } from "@/types/project";
import { useOverviewCompanyCrumb } from "@/lib/dashboard/overview-company-crumb";
import DashboardPage from "../page";

vi.mock("@/lib/api/invoice-api", () => ({
  fetchInvoicesWithMeta: vi.fn().mockResolvedValue({ invoices: [], funds_released_total: 0, company_spent_total: 0, personal_spent_total: 0 }),
}));
vi.mock("@/lib/api/task-api", () => ({ fetchTasks: vi.fn().mockResolvedValue([]) }));
// The site blocks (S3-WEB-18) fetch for themselves and link through
// next-intl's navigation; this page test is not about them.
vi.mock("@/components/dashboard/site-blocks", () => ({ SiteBlocks: () => null }));
vi.mock("@/lib/api/labor", () => ({
  fetchLaborMonthlySummary: vi.fn().mockResolvedValue({ rows: [] }),
  fetchLaborPaymentsSummary: vi.fn().mockResolvedValue({ months: [] }),
  // The company view also reads each project's closed labor months (#353).
  fetchLaborMonthClosures: vi.fn().mockResolvedValue([]),
}));

const project = (id: string, name: string): Project =>
  ({ id, name, address: null, owner_id: "u", user_count: 1, created_at: "", company_id: "c-1", budget: 1000, spent: 0, spent_invoiced: 0, spent_personal: 0, my_permissions: ["project:view_budget"] }) as Project;
const projects = [project("p-1", "Nhà 5 – Vitry"), project("p-2", "Nhà số 1")];

vi.mock("@/context/ProjectContext", () => ({
  useProject: () => ({ selectedProject: projects[0], projects, selectProject: vi.fn(), isLoading: false }),
}));
vi.mock("@/context/AuthContext", () => ({
  useAuth: () => ({
    user: {
      permissions: ["project:view_budget"],
      companies: [{ id: "c-1", legal_name: "Xây Dựng Minh An", role: "admin", is_primary: true }],
    },
  }),
}));

/** What the Topbar reads. */
function CrumbProbe() {
  const crumb = useOverviewCompanyCrumb();
  return <output data-testid="crumb">{crumb === null ? "(project)" : crumb}</output>;
}

function renderDashboard() {
  return render(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <CrumbProbe />
      <DashboardPage />
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  window.localStorage.clear();
});

describe("DashboardPage — breadcrumb scope", () => {
  it("names the company while the company view is shown, and nothing once a project is picked", async () => {
    renderDashboard();
    expect(await screen.findByTestId("company-overview")).toBeInTheDocument();
    expect(screen.getByTestId("crumb")).toHaveTextContent("Xây Dựng Minh An");

    fireEvent.click(within(screen.getByTestId("overview-scope-toggle")).getByRole("button", { name: "Project" }));
    expect(screen.queryByTestId("company-overview")).toBeNull();
    expect(screen.getByTestId("crumb")).toHaveTextContent("(project)");
  });

  it("clears the company when the overview closes", async () => {
    window.localStorage.setItem("folio.overview.scope", "company");
    const { unmount } = renderDashboard();
    expect(await screen.findByTestId("company-overview")).toBeInTheDocument();
    unmount();

    render(<CrumbProbe />);
    expect(screen.getByTestId("crumb")).toHaveTextContent("(project)");
  });
});
