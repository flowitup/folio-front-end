/**
 * The "Kế hoạch tuần" tab of the labor page.
 *
 * A labor manager gets it in the tab bar, right after attendance, and may
 * write the plan. The member persona keeps the day roster as its landing tab
 * and gets the weekly plan beside it, read only. `WeekPlanTab` itself is
 * stubbed: its own behaviour is covered in components/labor/week-plan.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { LaborPageClient } from "../labor-page-client";
import type { Worker } from "@/types/labor";

vi.mock("next-intl", () => ({
  useTranslations: (ns?: string) => (key: string) => (ns ? `${ns}.${key}` : key),
}));

const nav = vi.hoisted(() => ({ search: "" }));
vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "proj-1" }),
  usePathname: () => "/en/projects/proj-1/labor",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(nav.search),
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() },
}));

const { WORKERS } = vi.hoisted(() => ({
  WORKERS: [
    {
      id: "worker-1",
      project_id: "proj-1",
      name: "Jean Dupont",
      phone: null,
      daily_rate: 150,
      is_active: true,
      created_at: "2026-01-01T00:00:00Z",
    },
  ] as Worker[],
}));

// No global manage_labor permission — the grant, once it exists, is
// project-level only (D8 assignment), which is exactly the case the old
// code misclassified while `projects` was still empty.
vi.mock("@/context/AuthContext", () => ({
  useAuth: vi.fn(() => ({ user: { permissions: [] } })),
}));

const mockUseProject = vi.fn();
vi.mock("@/context/ProjectContext", () => ({
  useProject: () => mockUseProject(),
}));

vi.mock("@/lib/api/labor", () => ({
  fetchLaborMonthClosures: vi.fn().mockResolvedValue([]),
  closeLaborMonth: vi.fn(),
  reopenLaborMonth: vi.fn(),
  fetchWorkers: vi.fn().mockResolvedValue(WORKERS),
  createWorker: vi.fn(),
  updateWorker: vi.fn(),
  deleteWorker: vi.fn(),
  fetchLaborEntries: vi.fn().mockResolvedValue([]),
  updateAttendance: vi.fn(),
  deleteAttendance: vi.fn(),
  validateAttendance: vi.fn(),
  rejectAttendance: vi.fn(),
  fetchLaborSummary: vi.fn().mockResolvedValue({
    rows: [],
    total_days: 0,
    total_cost: 0,
    total_banked_hours: 0,
    total_bonus_days: 0,
    total_bonus_cost: 0,
  }),
  fetchLaborMonthlySummary: vi.fn().mockResolvedValue({ rows: [] }),
  fetchLaborPaymentsSummary: vi.fn().mockResolvedValue({ months: [] }),
  fetchLaborActivities: vi.fn().mockResolvedValue([]),
  createLaborActivity: vi.fn(),
  updateLaborActivity: vi.fn(),
  deleteLaborActivity: vi.fn(),
  fetchLaborDayDescriptions: vi.fn().mockResolvedValue([]),
  setLaborDayDescription: vi.fn(),
}));

vi.mock("@/lib/api/projects", () => ({
  fetchProjectById: vi.fn().mockResolvedValue({ company_id: null }),
}));

vi.mock("@/components/labor/labor-role-actions", () => ({
  fetchLaborRolesAction: vi.fn().mockResolvedValue({ success: true, data: { roles: [], palette: [] } }),
}));
vi.mock("../actions", () => ({
  fetchAttendanceChangeRequestsAction: vi.fn().mockResolvedValue({ success: true, data: [] }),
}));

vi.mock("@/components/labor/worker-list", () => ({ WorkerList: () => <div data-testid="worker-list" /> }));
vi.mock("@/components/labor/add-worker-dialog", () => ({ AddWorkerDialog: () => null }));
vi.mock("@/components/labor/attendance-table", () => ({ AttendanceTable: () => null }));
vi.mock("@/components/labor/attendance-calendar", () => ({ AttendanceCalendar: () => null }));
vi.mock("@/components/labor/view-toggle", () => ({ ViewToggle: () => null }));
vi.mock("@/components/labor/log-day-dialog", () => ({ LogDayDialog: () => null }));
vi.mock("@/components/labor/edit-attendance-dialog", () => ({ EditAttendanceDialog: () => null }));
vi.mock("@/components/labor/labor-summary", () => ({ LaborSummary: () => <div data-testid="labor-summary" /> }));
vi.mock("@/components/labor/labor-payments-tab", () => ({ LaborPaymentsTab: () => <div data-testid="labor-payments-tab" /> }));
vi.mock("@/components/labor/activity-dialog", () => ({ ActivityDialog: () => null }));
vi.mock("@/components/labor/labor-export-dialog", () => ({ LaborExportDialog: () => null }));
vi.mock("@/components/labor/day-roster", () => ({ DayRoster: () => <div data-testid="day-roster" /> }));
vi.mock("@/components/labor/week-plan/week-plan-tab", () => ({
  WeekPlanTab: (props: { projectId: string; today: string; canEdit: boolean; fullView: boolean; workers: unknown[] }) => (
    <div
      data-testid="week-plan-tab"
      data-project={props.projectId}
      data-today={props.today}
      data-can-edit={String(props.canEdit)}
      data-full-view={String(props.fullView)}
      data-workers={props.workers.length}
    />
  ),
}));

describe("LaborPage: weekly plan tab", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    nav.search = "";
  });

  it("puts the tab right after attendance for a labor manager, who may write the plan", async () => {
    mockUseProject.mockReturnValue({
      projects: [{ id: "proj-1", my_permissions: ["project:manage_labor"] }],
      isLoading: false,
    });
    render(<LaborPageClient initialDate="2026-12-17" />);

    await waitFor(() => expect(screen.getByTestId("labor-summary")).toBeInTheDocument());
    const tabs = screen.getByRole("button", { name: "labor.summary" }).parentElement!;
    const labels = Array.from(tabs.querySelectorAll("button")).map((button) => button.textContent);
    expect(labels).toEqual([
      "labor.summary",
      "labor.attendance",
      "labor.weekPlan.tab",
      "labor.workers",
      "labor.payments.tab",
    ]);
    expect(screen.queryByTestId("week-plan-tab")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "labor.weekPlan.tab" }));

    const plan = await screen.findByTestId("week-plan-tab");
    expect(plan).toHaveAttribute("data-project", "proj-1");
    expect(plan).toHaveAttribute("data-today", "2026-12-17");
    expect(plan).toHaveAttribute("data-can-edit", "true");
    expect(plan).toHaveAttribute("data-full-view", "true");
    expect(screen.getByRole("button", { name: "labor.weekPlan.tab" })).toHaveClass("on");
    expect(screen.queryByTestId("labor-summary")).not.toBeInTheDocument();
  });

  it("lets a pay viewer read the plan with the whole crew, without writing it", async () => {
    mockUseProject.mockReturnValue({
      projects: [{ id: "proj-1", my_permissions: ["project:read", "project:view_pay"] }],
      isLoading: false,
    });
    render(<LaborPageClient initialDate="2026-12-17" />);

    await waitFor(() => expect(screen.getByTestId("labor-summary")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "labor.weekPlan.tab" }));

    const plan = await screen.findByTestId("week-plan-tab");
    expect(plan).toHaveAttribute("data-can-edit", "false");
    expect(plan).toHaveAttribute("data-full-view", "true");
  });

  it("keeps a member on the roster and offers the plan beside it, read only", async () => {
    mockUseProject.mockReturnValue({
      projects: [{ id: "proj-1", my_permissions: ["project:read"] }],
      isLoading: false,
    });
    render(<LaborPageClient initialDate="2026-12-17" />);

    await waitFor(() => expect(screen.getByTestId("day-roster")).toBeInTheDocument());
    expect(screen.queryByTestId("week-plan-tab")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "labor.attendance" })).toHaveClass("on");
    // None of the manager tabs.
    for (const name of ["labor.summary", "labor.workers", "labor.payments.tab"]) {
      expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
    }

    fireEvent.click(screen.getByRole("button", { name: "labor.weekPlan.tab" }));

    const plan = await screen.findByTestId("week-plan-tab");
    expect(plan).toHaveAttribute("data-can-edit", "false");
    expect(plan).toHaveAttribute("data-full-view", "false");
    expect(screen.queryByTestId("day-roster")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "labor.weekPlan.tab" })).toHaveAttribute("aria-current", "page");

    fireEvent.click(screen.getByRole("button", { name: "labor.attendance" }));

    await waitFor(() => expect(screen.getByTestId("day-roster")).toBeInTheDocument());
    expect(screen.queryByTestId("week-plan-tab")).not.toBeInTheDocument();
  });
});
