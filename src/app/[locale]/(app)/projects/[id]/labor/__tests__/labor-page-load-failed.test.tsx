/**
 * LaborPage — a failed read never shows as the site's figures (J1-002,
 * po.md §7.1): the workers, the attendance and the summary each show
 * "Thử lại" in place of what the failed call feeds (no "0,00 €", no
 * "0 trên 0 công nhân", no empty calendar), and "Thử lại" reads again.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { LaborPageClient } from "../labor-page-client";
import type { Worker } from "@/types/labor";

vi.mock("next-intl", () => ({
  useTranslations: (ns?: string) => (key: string) => (ns ? `${ns}.${key}` : key),
}));

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "proj-1" }),
  usePathname: () => "/en/projects/proj-1/labor",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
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

vi.mock("@/context/AuthContext", () => ({
  useAuth: vi.fn(() => ({ user: { permissions: ["project:manage_labor"] } })),
}));

vi.mock("@/context/ProjectContext", () => ({
  useProject: () => ({ projects: [{ id: "proj-1", my_permissions: [] }] }),
}));

vi.mock("@/lib/api/labor", () => ({
  fetchLaborMonthClosures: vi.fn().mockResolvedValue([]),
  closeLaborMonth: vi.fn(),
  reopenLaborMonth: vi.fn(),
  fetchWorkers: vi.fn().mockResolvedValue(WORKERS),
  createWorker: vi.fn(),
  updateWorker: vi.fn(),
  deleteWorker: vi.fn(),
  reactivateWorker: vi.fn(),
  fetchLaborEntries: vi.fn().mockResolvedValue([]),
  updateAttendance: vi.fn(),
  deleteAttendance: vi.fn(),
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

vi.mock("@/components/labor/labor-role-actions", () => ({
  fetchLaborRolesAction: vi.fn().mockResolvedValue({ success: true, data: { roles: [], palette: [] } }),
}));
vi.mock("../actions", () => ({
  fetchAttendanceChangeRequestsAction: vi.fn().mockResolvedValue({ success: true, data: [] }),
}));

vi.mock("@/components/labor/add-worker-dialog", () => ({ AddWorkerDialog: () => null }));
vi.mock("@/components/labor/worker-list", () => ({
  WorkerList: () => <div data-testid="worker-list" />,
}));
vi.mock("@/components/labor/attendance-table", () => ({ AttendanceTable: () => null }));
vi.mock("@/components/labor/attendance-calendar", () => ({
  AttendanceCalendar: () => <div data-testid="attendance-calendar" />,
}));
vi.mock("@/components/labor/view-toggle", () => ({ ViewToggle: () => null }));
vi.mock("@/components/labor/log-day-dialog", () => ({ LogDayDialog: () => null }));
vi.mock("@/components/labor/edit-attendance-dialog", () => ({ EditAttendanceDialog: () => null }));
vi.mock("@/components/labor/labor-summary", () => ({
  LaborSummary: () => <div data-testid="labor-summary" />,
}));
vi.mock("@/components/labor/activity-dialog", () => ({ ActivityDialog: () => null }));
vi.mock("@/components/labor/labor-export-dialog", () => ({ LaborExportDialog: () => null }));
vi.mock("@/components/labor/labor-payments-tab", () => ({
  LaborPaymentsTab: () => <div data-testid="labor-payments-tab" />,
}));

const labor = await import("@/lib/api/labor");

async function renderPage() {
  render(<LaborPageClient initialDate="2026-09-27" />);
}

describe("LaborPage — a failed read shows Thử lại, never zeros (J1-002)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("summary: the block replaces the figures; Thử lại reads again and the figures come back", async () => {
    vi.mocked(labor.fetchLaborMonthlySummary).mockRejectedValueOnce(new Error("HTTP 500"));
    await renderPage();

    const block = await screen.findByTestId("labor-summary-load-failed");
    expect(block).toHaveAttribute("role", "alert");
    expect(block).toHaveTextContent("labor.errors.loadSummaryFailed");
    expect(screen.queryByTestId("labor-summary")).toBeNull();
    // One message, in the failing block only (no page banner on top of it).
    expect(screen.getAllByRole("alert")).toHaveLength(1);

    fireEvent.click(screen.getByTestId("labor-summary-load-failed-retry"));
    await waitFor(() => expect(labor.fetchLaborMonthlySummary).toHaveBeenCalledTimes(2));
    expect(await screen.findByTestId("labor-summary")).toBeInTheDocument();
    expect(screen.queryByTestId("labor-summary-load-failed")).toBeNull();
  });

  it("workers: the summary does not count from an empty list, the Workers tab shows the block; Thử lại reloads", async () => {
    vi.mocked(labor.fetchWorkers).mockRejectedValueOnce(new Error("HTTP 500"));
    await renderPage();

    const summaryBlock = await screen.findByTestId("labor-summary-load-failed");
    expect(summaryBlock).toHaveTextContent("labor.errors.loadWorkersFailed");
    expect(screen.queryByTestId("labor-summary")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "labor.workers" }));
    const workersBlock = await screen.findByTestId("labor-workers-load-failed");
    expect(workersBlock).toHaveTextContent("labor.errors.loadWorkersFailed");
    expect(workersBlock).toHaveTextContent("errors.unavailable.retry");
    expect(screen.queryByTestId("worker-list")).toBeNull();

    fireEvent.click(screen.getByTestId("labor-workers-load-failed-retry"));
    expect(await screen.findByTestId("worker-list")).toBeInTheDocument();
    expect(labor.fetchWorkers).toHaveBeenCalledTimes(2);
    expect(screen.queryByTestId("labor-workers-load-failed")).toBeNull();
  });

  it("workers: the Payments tab shows the block too, never \"no workers\"", async () => {
    vi.mocked(labor.fetchWorkers).mockRejectedValueOnce(new Error("HTTP 500"));
    await renderPage();
    await screen.findByTestId("labor-summary-load-failed");

    fireEvent.click(screen.getByRole("button", { name: "labor.payments.tab" }));
    expect(await screen.findByTestId("labor-workers-load-failed")).toBeInTheDocument();
    expect(screen.queryByTestId("labor-payments-tab")).toBeNull();
  });

  it("attendance: the block replaces the calendar; Thử lại reads the entries again", async () => {
    vi.mocked(labor.fetchLaborEntries).mockRejectedValueOnce(new Error("HTTP 500"));
    await renderPage();
    await screen.findByTestId("labor-summary");

    fireEvent.click(screen.getByRole("button", { name: "labor.attendance" }));
    const block = await screen.findByTestId("labor-entries-load-failed");
    expect(block).toHaveTextContent("labor.errors.loadEntriesFailed");
    expect(screen.queryByTestId("attendance-calendar")).toBeNull();

    fireEvent.click(screen.getByTestId("labor-entries-load-failed-retry"));
    expect(await screen.findByTestId("attendance-calendar")).toBeInTheDocument();
    expect(screen.queryByTestId("labor-entries-load-failed")).toBeNull();
  });
});
