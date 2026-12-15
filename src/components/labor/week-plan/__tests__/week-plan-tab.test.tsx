/**
 * The weekly plan tab, with the app's real Vietnamese copy: what a labor
 * manager sees and saves, and what a member can only read.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import vi_messages from "@/messages/vi.json";
import type { Worker } from "@/types/labor";
import type { WeekPlanItem } from "@/types/labor-week-plan";
import { WeekPlanTab } from "../week-plan-tab";

const api = vi.hoisted(() => ({
  fetchWeekPlanItems: vi.fn(),
  createWeekPlanItem: vi.fn(),
  updateWeekPlanItem: vi.fn(),
  deleteWeekPlanItem: vi.fn(),
  fetchLaborEntries: vi.fn(),
  fetchWorkers: vi.fn(),
  fetchDayRosterAction: vi.fn(),
}));

vi.mock("@/lib/api/labor-week-plan", () => ({
  fetchWeekPlanItems: api.fetchWeekPlanItems,
  createWeekPlanItem: api.createWeekPlanItem,
  updateWeekPlanItem: api.updateWeekPlanItem,
  deleteWeekPlanItem: api.deleteWeekPlanItem,
}));
vi.mock("@/lib/api/labor", () => ({
  fetchLaborEntries: api.fetchLaborEntries,
  fetchWorkers: api.fetchWorkers,
}));
vi.mock("@/app/[locale]/(app)/projects/[id]/labor/actions", () => ({
  fetchDayRosterAction: api.fetchDayRosterAction,
}));
vi.mock("@/context/AuthContext", () => ({
  useAuth: () => ({ user: { id: "u-1", display_name: "Nguyễn Minh Anh", email: "a@example.com" } }),
}));
vi.mock("@/context/ProjectContext", () => ({
  useProject: () => ({ projects: [{ id: "proj-1", name: "14 rue des Tilleuls", address: "93100 Montreuil" }] }),
}));
vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() }),
}));

const TODAY = "2026-12-17"; // Thursday of ISO week 51

function item(over: Partial<WeekPlanItem> & Pick<WeekPlanItem, "id" | "date" | "planned">): WeekPlanItem {
  return {
    project_id: "proj-1",
    position: 0,
    actual: null,
    status: "planned",
    reason_code: null,
    reason_note: null,
    worker_ids: [],
    unplanned: false,
    carried_from: null,
    updated_at: "2026-12-14T08:00:00Z",
    ...over,
  };
}

const ITEMS: WeekPlanItem[] = [
  item({ id: "i-mon", date: "2026-12-14", planned: "Làm khung cửa tầng 1", actual: "2 cái", status: "done", worker_ids: ["w-1"] }),
  item({
    id: "i-vmc",
    date: TODAY,
    planned: "Lắp VMC tầng 1",
    actual: "Làm tiếp khung cửa",
    status: "skipped",
    reason_code: "materials",
    reason_note: "Ống gió chưa giao",
  }),
  item({ id: "i-paint", date: TODAY, planned: "Sơn lót phòng ngủ 1", position: 1 }),
  item({ id: "i-next", date: "2026-12-21", planned: "Lắp cánh cửa tầng 1" }),
];

const WORKERS = [
  { id: "w-1", project_id: "proj-1", name: "Nguyễn Văn Tuấn", phone: null, daily_rate: 160, is_active: true, created_at: "2026-01-01T00:00:00Z" },
  { id: "w-2", project_id: "proj-1", name: "Trần Quốc Hùng", phone: null, daily_rate: 160, is_active: true, created_at: "2026-01-01T00:00:00Z" },
] as Worker[];

function renderTab(props: { canEdit: boolean; fullView: boolean; workers?: Worker[] }) {
  return render(
    <NextIntlClientProvider locale="vi" messages={vi_messages} timeZone="Europe/Paris">
      <WeekPlanTab projectId="proj-1" today={TODAY} canEdit={props.canEdit} fullView={props.fullView} workers={props.workers ?? []} />
    </NextIntlClientProvider>,
  );
}

/** Today's card in the tracking view (the print sheet repeats the same jobs elsewhere). */
function todayCard(): HTMLElement {
  return document.getElementById(`wp-day-${TODAY}`)!;
}

describe("WeekPlanTab", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    api.fetchWeekPlanItems.mockResolvedValue(ITEMS);
    api.fetchLaborEntries.mockResolvedValue([
      { worker_id: "w-1", date: TODAY, status: "validated" },
      { worker_id: "w-2", date: TODAY, status: "validated" },
      { worker_id: "w-2", date: TODAY, status: "validated" },
    ]);
    api.fetchWorkers.mockResolvedValue([]);
    api.fetchDayRosterAction.mockResolvedValue({ success: false, error: "x" });
    api.updateWeekPlanItem.mockImplementation(async (_project: string, id: string, changes: Partial<WeekPlanItem>) => ({
      ...ITEMS.find((i) => i.id === id)!,
      ...changes,
    }));
  });

  it("reads the week around today and shows week 51 with its progress", async () => {
    renderTab({ canEdit: true, fullView: true, workers: WORKERS });

    expect(await screen.findByTestId("wp-week-number")).toHaveTextContent("Tuần 51");
    // The week before and the week after come with it (jobs to carry, next week's count).
    expect(api.fetchWeekPlanItems).toHaveBeenCalledWith("proj-1", "2026-12-07", "2026-12-27");
    await waitFor(() => expect(screen.getByTestId("wp-done-total")).toHaveTextContent("1/3"));
    // Monday to Saturday; Sunday is off unless switched on.
    expect(document.getElementById("wp-day-2026-12-19")).not.toBeNull();
    expect(document.getElementById("wp-day-2026-12-20")).toBeNull();
    // Attendance is read, each worker counted once.
    await waitFor(() => expect(todayCard()).toHaveTextContent("2 thợ có mặt"));
  });

  it("saves a result as soon as a manager picks it", async () => {
    renderTab({ canEdit: true, fullView: true, workers: WORKERS });
    await waitFor(() => expect(screen.getByTestId("wp-done-total")).toHaveTextContent("1/3"));

    const row = within(todayCard()).getByText("Sơn lót phòng ngủ 1").closest("[data-row]") as HTMLElement;
    const done = within(row).getByRole("button", { name: "Xong" });
    expect(done).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(done);

    await waitFor(() => expect(api.updateWeekPlanItem).toHaveBeenCalledWith("proj-1", "i-paint", { status: "done" }));
    await waitFor(() => expect(screen.getByTestId("wp-done-total")).toHaveTextContent("2/3"));
    expect(within(row).getByRole("button", { name: "Xong" })).toHaveAttribute("aria-pressed", "true");
  });

  it("offers the unfinished jobs to carry, and carries only when asked", async () => {
    api.createWeekPlanItem.mockImplementation(async (_project: string, payload: Partial<WeekPlanItem>) =>
      item({ id: "i-new", date: payload.date!, planned: payload.planned!, carried_from: payload.carried_from ?? null }),
    );
    renderTab({ canEdit: true, fullView: true, workers: WORKERS });

    const carry = await screen.findByTestId("wp-carry-next");
    expect(carry).toHaveTextContent("Chuyển 1 việc dở sang tuần 52");
    expect(api.createWeekPlanItem).not.toHaveBeenCalled();

    fireEvent.click(carry);

    await waitFor(() =>
      expect(api.createWeekPlanItem).toHaveBeenCalledWith(
        "proj-1",
        expect.objectContaining({ date: "2026-12-21", planned: "Lắp VMC tầng 1", carried_from: "i-vmc" }),
      ),
    );
    // The job of this week is kept as it was: nothing is edited or deleted.
    expect(api.updateWeekPlanItem).not.toHaveBeenCalled();
    expect(api.deleteWeekPlanItem).not.toHaveBeenCalled();
  });

  it("is read only for a member: no result buttons, no planning, no carry", async () => {
    renderTab({ canEdit: false, fullView: false });

    await waitFor(() => expect(screen.getByTestId("wp-done-total")).toHaveTextContent("1/3"));
    expect(screen.getByTestId("wp-read-only")).toBeInTheDocument();
    expect(within(todayCard()).getByText("Lắp VMC tầng 1")).toBeInTheDocument();
    expect(within(todayCard()).getByText("Thiếu vật tư")).toBeInTheDocument();

    expect(screen.queryByRole("tab", { name: "Lập kế hoạch" })).not.toBeInTheDocument();
    expect(screen.queryByTestId("wp-carry-next")).not.toBeInTheDocument();
    expect(screen.queryByTestId(`wp-edit-day-${TODAY}`)).not.toBeInTheDocument();
    expect(document.querySelector("[aria-pressed]")).toBeNull();
    expect(screen.queryByPlaceholderText(/Thêm việc ngoài kế hoạch/)).not.toBeInTheDocument();
    // A member cannot list the site's attendance: it is not asked for.
    expect(api.fetchLaborEntries).not.toHaveBeenCalled();
    expect(api.updateWeekPlanItem).not.toHaveBeenCalled();
  });
});
