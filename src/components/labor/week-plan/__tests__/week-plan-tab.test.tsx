/**
 * The weekly plan tab (v2), with the app's real Vietnamese copy: tasks that
 * run over several days, what a labor manager sees and saves, and what a
 * member can only read.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, within, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import vi_messages from "@/messages/vi.json";
import type { Worker } from "@/types/labor";
import type { WeekPlanEntry, WeekPlanItem } from "@/types/labor-week-plan";
import { WeekPlanTab } from "../week-plan-tab";

const api = vi.hoisted(() => ({
  fetchWeekPlan: vi.fn(),
  createWeekPlanItem: vi.fn(),
  updateWeekPlanItem: vi.fn(),
  deleteWeekPlanItem: vi.fn(),
  putWeekPlanEntry: vi.fn(),
  deleteWeekPlanEntry: vi.fn(),
  shiftWeekPlanItem: vi.fn(),
  fetchLaborEntries: vi.fn(),
  fetchWorkers: vi.fn(),
  fetchDayRosterAction: vi.fn(),
}));

vi.mock("@/lib/api/labor-week-plan", () => ({
  fetchWeekPlan: api.fetchWeekPlan,
  createWeekPlanItem: api.createWeekPlanItem,
  updateWeekPlanItem: api.updateWeekPlanItem,
  deleteWeekPlanItem: api.deleteWeekPlanItem,
  putWeekPlanEntry: api.putWeekPlanEntry,
  deleteWeekPlanEntry: api.deleteWeekPlanEntry,
  shiftWeekPlanItem: api.shiftWeekPlanItem,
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

const MON = "2026-12-14";
const TUE = "2026-12-15";
const TODAY = "2026-12-16"; // Wednesday of ISO week 51
const THU = "2026-12-17";

let seq = 0;
function entries(...days: [string, (number | null)?, WeekPlanEntry["reason_code"]?][]): WeekPlanEntry[] {
  return days.map(([date, qty_actual = null, reason_code = null]) => ({
    id: `e-${++seq}`,
    date,
    qty_actual,
    reason_code,
    reason_note: null,
    note: null,
  }));
}

function task(over: Partial<WeekPlanItem> & Pick<WeekPlanItem, "id" | "title" | "entries">): WeekPlanItem {
  return {
    project_id: "proj-1",
    kind: "site",
    group: null,
    start_date: over.entries[0].date,
    planned_days: null,
    qty_planned: null,
    unit: null,
    worker_ids: [],
    status: "unrated",
    reason_code: null,
    reason_note: null,
    position: 0,
    updated_at: "2026-12-14T08:00:00Z",
    ...over,
  };
}

function items(): WeekPlanItem[] {
  return [
    // 5 doors foreseen in 2 days; a third day was added and only 3 are done.
    task({
      id: "t-doors",
      title: "Lắp cửa tầng 1",
      group: "doors",
      planned_days: 2,
      qty_planned: 5,
      unit: "cửa",
      worker_ids: ["w-1"],
      entries: entries([MON, 2], [TUE, 1, "materials"], [TODAY]),
    }),
    // More than planned: the star.
    task({
      id: "t-paint",
      title: "Sơn phòng khách",
      group: "paint",
      planned_days: 2,
      qty_planned: 40,
      unit: "m²",
      status: "achieved",
      entries: entries([MON, 22], [TUE, 23.5]),
    }),
    task({ id: "t-vmc", title: "Lắp VMC", entries: entries([THU]) }),
    task({ id: "o-stock", title: "Đi stock đồ", kind: "owner", entries: entries([TODAY]) }),
    task({ id: "o-tile", title: "Đặt gạch", kind: "owner", status: "achieved", entries: entries([MON]) }),
  ];
}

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

/** The card of a task on the board (the print sheet repeats the same tasks elsewhere). */
function card(id: string): HTMLElement {
  return document.querySelector(`[data-task="${id}"]`) as HTMLElement;
}

/** Waits for the list of cards (below 1024 px) and opens every card, like a user pressing each one. */
async function ready() {
  await waitFor(() => expect(card("t-doors")).not.toBeNull());
  document.querySelectorAll<HTMLElement>('[data-testid^="wp-toggle-"][aria-expanded="false"]').forEach((toggle) => fireEvent.click(toggle));
}

describe("WeekPlanTab", () => {
  let current: WeekPlanItem[];

  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    current = items();
    api.fetchWeekPlan.mockImplementation(async () => ({ items: current, groups: ["doors", "paint", "Mái tôn"] }));
    api.fetchLaborEntries.mockResolvedValue([
      { worker_id: "w-1", date: TODAY, status: "validated" },
      { worker_id: "w-2", date: TODAY, status: "validated" },
      { worker_id: "w-2", date: TODAY, status: "validated" },
    ]);
    api.fetchWorkers.mockResolvedValue([]);
    api.fetchDayRosterAction.mockResolvedValue({ success: false, error: "x" });
    const find = (id: string) => current.find((i) => i.id === id)!;
    api.updateWeekPlanItem.mockImplementation(async (_p: string, id: string, changes: Partial<WeekPlanItem>) => ({
      ...find(id),
      ...changes,
    }));
    api.putWeekPlanEntry.mockImplementation(async (_p: string, id: string, date: string, changes: Partial<WeekPlanEntry> = {}) => {
      const item = find(id);
      const has = item.entries.some((e) => e.date === date);
      const next = has
        ? item.entries.map((e) => (e.date === date ? { ...e, ...changes } : e))
        : [...item.entries, { ...entries([date])[0], ...changes }];
      return { ...item, entries: next };
    });
    api.shiftWeekPlanItem.mockImplementation(async (_p: string, id: string) => find(id));
  });

  it("reads the week shown and sums it up: ratings, late tasks, stars, planned and done per unit", async () => {
    renderTab({ canEdit: true, fullView: true, workers: WORKERS });

    expect(await screen.findByTestId("wp-week-number")).toHaveTextContent("Tuần 51");
    expect(api.fetchWeekPlan).toHaveBeenCalledWith("proj-1", "2026-12-14", "2026-12-20");
    await ready();

    expect(screen.getByTestId("wp-task-total")).toHaveTextContent("3");
    expect(screen.getByTestId("wp-count-achieved")).toHaveTextContent("1");
    expect(screen.getByTestId("wp-count-unrated")).toHaveTextContent("2");
    expect(screen.getByTestId("wp-count-not_achieved")).toHaveTextContent("0");
    expect(screen.getByTestId("wp-count-delayed")).toHaveTextContent("1 việc trễ so với dự tính");
    expect(screen.getByTestId("wp-count-stars")).toHaveTextContent("1 việc vượt kế hoạch");
    // One row per unit: doors and square metres are never added together.
    const units = screen.getAllByTestId("wp-unit-row").map((row) => row.textContent);
    expect(units).toHaveLength(2);
    expect(units[0]).toContain("cửa");
    expect(units[0]).toContain("Thực tế 3 / kế hoạch 5");
    expect(units[1]).toContain("m²");
    expect(units[1]).toContain("Thực tế 45,5 / kế hoạch 40");
    // The day tiles total each day per unit.
    const monday = screen.getByTestId(`wp-day-totals-${MON}`);
    expect(within(monday).getByText("2 cửa")).toBeInTheDocument();
    expect(within(monday).getByText("22 m²")).toBeInTheDocument();
    // Attendance is read, each worker counted once.
    await waitFor(() =>
      expect(document.querySelector(`[data-testid="wp-summary"] [data-day="${TODAY}"]`)).toHaveTextContent("2 thợ có mặt"),
    );
  });

  it("shows a multi-day task with its progress and the late label, and the star on a task over plan", async () => {
    renderTab({ canEdit: true, fullView: true, workers: WORKERS });
    await ready();

    const doors = card("t-doors");
    expect(within(doors).getByTestId("wp-progress")).toHaveTextContent("3/5 cửa");
    expect(within(doors).getByRole("progressbar")).toHaveAttribute("aria-valuetext", "3/5 cửa");
    expect(within(doors).getByTestId("wp-delay")).toHaveTextContent("Trễ so với dự tính: thứ 4 mới 3/5 cửa, thiếu vật tư");
    // One cell per day of the task: Monday, Tuesday and the added Wednesday.
    expect([...doors.querySelectorAll("[data-day]")].map((cell) => cell.getAttribute("data-day"))).toEqual([MON, TUE, TODAY]);
    expect(within(doors).getByText("3 ngày / dự tính 2 ngày")).toBeInTheDocument();
    expect(within(doors).queryByTestId("wp-star")).not.toBeInTheDocument();

    const paint = card("t-paint");
    expect(within(paint).getByTestId("wp-progress")).toHaveTextContent("45,5/40 m²");
    expect(within(paint).getByTestId("wp-star")).toHaveTextContent("Vượt kế hoạch");
    expect(within(paint).queryByTestId("wp-delay")).not.toBeInTheDocument();
  });

  it("saves the quantity typed for a day and updates the total at once", async () => {
    renderTab({ canEdit: true, fullView: true, workers: WORKERS });
    await ready();

    const field = within(card("t-doors")).getByRole("textbox", { name: "Số lượng Thứ 4: Lắp cửa tầng 1" });
    fireEvent.change(field, { target: { value: "3" } });
    expect(within(card("t-doors")).getByTestId("wp-progress")).toHaveTextContent("6/5 cửa");
    // Over plan now: the star appears, and the task is no longer late. It is still not rated.
    expect(within(card("t-doors")).getByTestId("wp-star")).toBeInTheDocument();
    expect(within(card("t-doors")).queryByTestId("wp-delay")).not.toBeInTheDocument();
    expect(within(card("t-doors")).getByRole("button", { name: "Đạt yêu cầu" })).toHaveAttribute("aria-pressed", "false");

    fireEvent.blur(field);
    await waitFor(() => expect(api.putWeekPlanEntry).toHaveBeenCalledWith("proj-1", "t-doors", TODAY, { qty_actual: 3 }));
    expect(api.updateWeekPlanItem).not.toHaveBeenCalled();

    // Something that is not a quantity is marked and never sent.
    api.putWeekPlanEntry.mockClear();
    fireEvent.change(field, { target: { value: "ba" } });
    expect(field).toHaveAttribute("aria-invalid", "true");
    fireEvent.blur(field);
    expect(api.putWeekPlanEntry).not.toHaveBeenCalled();
  });

  it("rates with four buttons; 'Chưa đạt' is saved only with a reason", async () => {
    renderTab({ canEdit: true, fullView: true, workers: WORKERS });
    await ready();

    const doors = card("t-doors");
    const group = within(doors).getByRole("group", { name: "Đánh giá việc" });
    expect(within(group).getAllByRole("button").map((b) => b.textContent)).toEqual([
      "Đạt yêu cầu",
      "Tạm được",
      "Chưa đạt",
      "Không làm",
    ]);

    fireEvent.click(within(group).getByRole("button", { name: "Chưa đạt" }));
    // Nothing is saved until a reason is chosen.
    expect(api.updateWeekPlanItem).not.toHaveBeenCalled();
    expect(within(doors).getByRole("status")).toHaveTextContent("Chọn một lý do để lưu đánh giá «Chưa đạt».");

    const reasons = within(within(doors).getByTestId("wp-rate-reason")).getByRole("group", { name: "Lý do" });
    fireEvent.click(within(reasons).getByRole("button", { name: "Thiếu vật tư" }));
    await waitFor(() =>
      expect(api.updateWeekPlanItem).toHaveBeenCalledWith("proj-1", "t-doors", { status: "not_achieved", reason_code: "materials" }),
    );
    expect(within(group).getByRole("button", { name: "Chưa đạt" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("wp-count-not_achieved")).toHaveTextContent("1");

    // "Đạt yêu cầu" needs no reason and drops the one given.
    fireEvent.click(within(group).getByRole("button", { name: "Đạt yêu cầu" }));
    await waitFor(() =>
      expect(api.updateWeekPlanItem).toHaveBeenLastCalledWith("proj-1", "t-doors", {
        status: "achieved",
        reason_code: null,
        reason_note: null,
      }),
    );
  });

  it("asks for a note when the reason is 'Khác'", async () => {
    renderTab({ canEdit: true, fullView: true, workers: WORKERS });
    await ready();

    const vmc = card("t-vmc");
    fireEvent.click(within(vmc).getByRole("button", { name: "Tạm được" }));
    fireEvent.click(within(within(vmc).getByTestId("wp-rate-reason")).getByRole("button", { name: "Khác" }));
    expect(api.updateWeekPlanItem).not.toHaveBeenCalled();

    const save = within(vmc).getByRole("button", { name: "Lưu đánh giá" });
    expect(save).toBeDisabled();
    fireEvent.change(within(vmc).getByRole("textbox", { name: "Ghi chú lý do" }), { target: { value: "Chờ thợ điện" } });
    fireEvent.click(save);
    await waitFor(() =>
      expect(api.updateWeekPlanItem).toHaveBeenCalledWith("proj-1", "t-vmc", {
        status: "acceptable",
        reason_code: "other",
        reason_note: "Chờ thợ điện",
      }),
    );
  });

  it("keeps the owner's tasks in their own row, done or not done only", async () => {
    renderTab({ canEdit: true, fullView: true, workers: WORKERS });
    await ready();

    const owner = screen.getByTestId("wp-owner");
    expect(within(owner).getByRole("heading", { name: "Việc của tôi" })).toBeInTheDocument();
    expect(within(owner).getByText("1/2 xong")).toBeInTheDocument();
    // No quantity, no four-level rating in that row; and no card among the crew's tasks.
    expect(within(owner).queryByRole("group", { name: "Đánh giá việc" })).not.toBeInTheDocument();
    expect(within(owner).queryByRole("textbox", { name: /Số lượng/ })).not.toBeInTheDocument();
    expect(card("o-stock")).toBeNull();

    const stock = within(owner).getByRole("checkbox", { name: /Đi stock đồ/ });
    expect(stock).toHaveAttribute("aria-checked", "false");
    expect(stock).toHaveTextContent("Chưa xong");
    fireEvent.click(stock);
    await waitFor(() => expect(api.updateWeekPlanItem).toHaveBeenCalledWith("proj-1", "o-stock", { status: "achieved" }));
    expect(within(owner).getByRole("checkbox", { name: /Đi stock đồ/ })).toHaveAttribute("aria-checked", "true");
    expect(within(owner).getByText("2/2 xong")).toBeInTheDocument();

    api.createWeekPlanItem.mockImplementation(async (_p: string, payload: Partial<WeekPlanItem>) =>
      task({ id: "o-new", title: payload.title!, kind: "owner", entries: entries([payload.start_date!]) }),
    );
    fireEvent.change(within(owner).getByRole("textbox", { name: "Thêm việc của tôi" }), { target: { value: "Chuẩn bị xi măng" } });
    fireEvent.click(within(owner).getByRole("button", { name: "Thêm" }));
    await waitFor(() =>
      expect(api.createWeekPlanItem).toHaveBeenCalledWith("proj-1", { title: "Chuẩn bị xi măng", start_date: TODAY, kind: "owner" }),
    );
  });

  it("'Thêm ngày' asks once when the day already has another task, and keeps both by default", async () => {
    renderTab({ canEdit: true, fullView: true, workers: WORKERS });
    await ready();

    // Thursday already holds "Lắp VMC".
    fireEvent.click(screen.getByTestId("wp-add-day-t-doors"));
    const dialog = await screen.findByTestId("wp-add-day-dialog");
    expect(dialog).toHaveTextContent("Thứ 5 17/12 đã có 1 việc khác: Lắp VMC.");
    expect(api.putWeekPlanEntry).not.toHaveBeenCalled();

    const keep = within(dialog).getByRole("button", { name: "Giữ cả hai" });
    expect(keep).toHaveFocus();
    fireEvent.click(keep);
    await waitFor(() => expect(api.putWeekPlanEntry).toHaveBeenCalledWith("proj-1", "t-doors", THU));
    expect(api.shiftWeekPlanItem).not.toHaveBeenCalled();
    await waitFor(() => expect(card("t-doors").querySelector(`[data-day="${THU}"]`)).not.toBeNull());
  });

  it("'Thêm ngày' can push the other task instead, and does not ask when the day is free", async () => {
    renderTab({ canEdit: true, fullView: true, workers: WORKERS });
    await ready();

    fireEvent.click(screen.getByTestId("wp-add-day-t-doors"));
    fireEvent.click(within(await screen.findByTestId("wp-add-day-dialog")).getByRole("button", { name: "Đẩy việc kia" }));
    await waitFor(() => expect(api.shiftWeekPlanItem).toHaveBeenCalledWith("proj-1", "t-vmc", THU));
    await waitFor(() => expect(api.putWeekPlanEntry).toHaveBeenCalledWith("proj-1", "t-doors", THU));

    // Friday holds no other task: adding it to "Lắp VMC" asks nothing.
    api.putWeekPlanEntry.mockClear();
    fireEvent.click(screen.getByTestId("wp-add-day-t-vmc"));
    await waitFor(() => expect(api.putWeekPlanEntry).toHaveBeenCalledWith("proj-1", "t-vmc", "2026-12-18"));
    expect(screen.queryByTestId("wp-add-day-dialog")).not.toBeInTheDocument();
  });

  it("creates a task from the form: group, quantity, unit, planned days", async () => {
    api.createWeekPlanItem.mockImplementation(async (_p: string, payload: Partial<WeekPlanItem>) =>
      task({ id: "t-new", title: payload.title!, entries: entries([payload.start_date!]), ...payload } as WeekPlanItem),
    );
    renderTab({ canEdit: true, fullView: true, workers: WORKERS });
    await ready();

    fireEvent.click(screen.getByTestId("wp-new-task"));
    const form = await screen.findByTestId("wp-task-form");
    // The default groups, then the project's own.
    const groups = within(form).getByRole("group", { name: "Nhóm việc" });
    expect(within(groups).getAllByRole("button").map((b) => b.textContent)).toEqual([
      "Cửa",
      "Điện nước",
      "Sơn",
      "Hoàn thiện",
      "Khác",
      "Mái tôn",
      "Thêm nhóm",
    ]);
    // Unit suggestions, and any other text can be typed.
    const units = within(form).getByRole("group", { name: "Gợi ý đơn vị" });
    expect(within(units).getAllByRole("button").map((b) => b.textContent)).toEqual(["cái", "m", "m²", "m³", "ca", "giờ", "bộ"]);

    // An empty name is refused before anything is sent.
    fireEvent.click(within(form).getByRole("button", { name: "Thêm việc" }));
    expect(await within(form).findByRole("alert")).toHaveTextContent("Nhập tên việc.");
    expect(api.createWeekPlanItem).not.toHaveBeenCalled();

    fireEvent.change(within(form).getByLabelText("Tên việc"), { target: { value: "Ốp gạch bếp" } });
    fireEvent.click(within(groups).getByRole("button", { name: "Hoàn thiện" }));
    fireEvent.change(within(form).getByLabelText(/Khối lượng kế hoạch/), { target: { value: "12,5" } });
    fireEvent.click(within(units).getByRole("button", { name: "m²" }));
    fireEvent.change(within(form).getByLabelText(/Số ngày dự tính/), { target: { value: "3" } });
    fireEvent.click(within(form).getByRole("button", { name: "Thêm việc" }));

    await waitFor(() =>
      expect(api.createWeekPlanItem).toHaveBeenCalledWith("proj-1", {
        title: "Ốp gạch bếp",
        start_date: TODAY,
        kind: "site",
        group: "finishing",
        planned_days: 3,
        qty_planned: 12.5,
        unit: "m²",
        worker_ids: [],
      }),
    );
    await waitFor(() => expect(card("t-new")).not.toBeNull());
  });

  it("prints the progress, each day's quantity and the star", async () => {
    renderTab({ canEdit: true, fullView: true, workers: WORKERS });
    await ready();

    const sheet = document.querySelector("[data-week-plan-print]") as HTMLElement;
    const doors = sheet.querySelector('[data-print-task="t-doors"]') as HTMLElement;
    expect(doors).toHaveTextContent("3/5 cửa");
    expect(doors).toHaveTextContent("Trễ so với dự tính: thứ 4 mới 3/5 cửa, thiếu vật tư");
    // Monday 2, Tuesday 1 (with its reason), Wednesday not logged; the other days are hatched out.
    const cells = [...doors.querySelectorAll("td")].slice(2, 8).map((td) => td.textContent);
    expect(cells).toEqual(["2", "1Thiếu vật tư", "", "", "", ""]);
    expect(doors.querySelector("svg rect")).not.toBeNull();

    const paint = sheet.querySelector('[data-print-task="t-paint"]') as HTMLElement;
    expect(paint).toHaveTextContent("45,5/40 m²");
    expect(paint).toHaveTextContent("Vượt kế hoạch");
    expect(paint).toHaveTextContent("Đạt yêu cầu");
    expect(sheet).toHaveTextContent("Việc của tôi");
    expect(sheet).toHaveTextContent("1 việc trễ");
  });

  describe("taking a day off a task", () => {
    beforeEach(() => {
      api.deleteWeekPlanEntry.mockImplementation(async (_p: string, id: string, date: string) => {
        const item = current.find((i) => i.id === id)!;
        return { ...item, entries: item.entries.filter((e) => e.date !== date) };
      });
    });
    const removeButton = (day: string) =>
      within(card("t-doors")).getByRole("button", { name: `Bỏ ${day} khỏi việc: Lắp cửa tầng 1` });

    it("removes an empty day at once", async () => {
      renderTab({ canEdit: true, fullView: true, workers: WORKERS });
      await ready();

      fireEvent.click(removeButton("Thứ 4"));

      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
      await waitFor(() => expect(api.deleteWeekPlanEntry).toHaveBeenCalledWith("proj-1", "t-doors", TODAY));
    });

    it("asks first when the day has a quantity, naming the day and what would be lost", async () => {
      renderTab({ canEdit: true, fullView: true, workers: WORKERS });
      await ready();

      fireEvent.click(removeButton("Thứ 2"));

      const dialog = await screen.findByRole("alertdialog");
      expect(within(dialog).getByText("Bỏ Thứ 2 14/12?")).toBeInTheDocument();
      expect(within(dialog).getByText("Việc «Lắp cửa tầng 1»: số lượng đã ghi ngày này (2 cửa) sẽ mất.")).toBeInTheDocument();
      expect(api.deleteWeekPlanEntry).not.toHaveBeenCalled();

      // Cancelled: nothing is removed.
      fireEvent.click(within(dialog).getByRole("button", { name: "Hủy" }));
      await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
      expect(api.deleteWeekPlanEntry).not.toHaveBeenCalled();
      expect(within(card("t-doors")).getByTestId("wp-progress")).toHaveTextContent("3/5 cửa");

      // Confirmed with the destructive button: the day goes.
      fireEvent.click(removeButton("Thứ 2"));
      fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Bỏ ngày" }));
      await waitFor(() => expect(api.deleteWeekPlanEntry).toHaveBeenCalledWith("proj-1", "t-doors", MON));
      await waitFor(() => expect(within(card("t-doors")).getByTestId("wp-progress")).toHaveTextContent("1/5 cửa"));
    });

    it("asks too when the day only has a reason, or a quantity of 0", async () => {
      current = [
        task({ id: "t-doors", title: "Lắp cửa tầng 1", unit: "cửa", entries: entries([MON, null, "weather"], [TUE, 0], [TODAY]) }),
      ];
      renderTab({ canEdit: true, fullView: true, workers: WORKERS });
      await ready();

      fireEvent.click(removeButton("Thứ 2"));
      const dialog = await screen.findByRole("alertdialog");
      expect(within(dialog).getByText("Việc «Lắp cửa tầng 1»: lý do và ghi chú đã ghi ngày này sẽ mất.")).toBeInTheDocument();
      fireEvent.click(within(dialog).getByRole("button", { name: "Hủy" }));
      await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());

      fireEvent.click(removeButton("Thứ 3"));
      expect(within(await screen.findByRole("alertdialog")).getByText(/\(0 cửa\)/)).toBeInTheDocument();
      expect(api.deleteWeekPlanEntry).not.toHaveBeenCalled();
    });
  });

  it("says how much was recorded when asking to delete a task", async () => {
    renderTab({ canEdit: true, fullView: true, workers: WORKERS });
    await ready();

    fireEvent.click(within(card("t-doors")).getByRole("button", { name: "Sửa việc: Lắp cửa tầng 1" }));
    fireEvent.click(within(await screen.findByTestId("wp-task-form")).getByRole("button", { name: "Xóa việc" }));

    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText("Xóa việc này?")).toBeInTheDocument();
    expect(within(dialog).getByText(/Lắp cửa tầng 1 · Đã ghi 3 cửa\. Số lượng này sẽ mất\./)).toBeInTheDocument();
    expect(api.deleteWeekPlanItem).not.toHaveBeenCalled();
  });

  it("is read only for a member: no inputs, no rating buttons, no add", async () => {
    renderTab({ canEdit: false, fullView: false });
    await ready();

    expect(screen.getByTestId("wp-read-only")).toBeInTheDocument();
    const doors = card("t-doors");
    expect(within(doors).getByTestId("wp-progress")).toHaveTextContent("3/5 cửa");
    expect(within(doors).getByTestId("wp-delay")).toBeInTheDocument();
    expect(within(doors).getByText("Chưa chấm")).toBeInTheDocument();
    expect(within(card("t-paint")).getByText("Đạt yêu cầu")).toBeInTheDocument();

    const board = screen.getByTestId("week-plan");
    expect(within(board).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(board).queryByRole("group", { name: "Đánh giá việc" })).not.toBeInTheDocument();
    expect(within(board).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.queryByTestId("wp-new-task")).not.toBeInTheDocument();
    expect(screen.queryByTestId("wp-add-day-t-doors")).not.toBeInTheDocument();
    // The owner's row is still shown, as text.
    expect(within(screen.getByTestId("wp-owner")).getByText("Đi stock đồ")).toBeInTheDocument();
    // A member cannot list the site's attendance: it is not asked for.
    expect(api.fetchLaborEntries).not.toHaveBeenCalled();
    expect(api.updateWeekPlanItem).not.toHaveBeenCalled();
  });

  describe("clicking the summary", () => {
    const summary = () => screen.getByTestId("wp-summary");
    const shown = () => [...document.querySelectorAll("[data-task]")].map((element) => element.getAttribute("data-task"));

    it("narrows the list to a rating, says how many are left, and comes back on a second click", async () => {
      renderTab({ canEdit: true, fullView: true, workers: WORKERS });
      await ready();
      expect(shown()).toEqual(["t-doors", "t-paint", "t-vmc"]);
      expect(screen.queryByTestId("wp-filter-bar")).not.toBeInTheDocument();

      const chips = within(summary()).getByRole("list", { name: "Số việc theo đánh giá" });
      const names = within(chips).getAllByRole("button").map((chip) => chip.textContent);
      expect(names).toEqual(["1Đạt yêu cầu", "0Tạm được", "0Chưa đạt", "0Không làm", "2Chưa chấm"]);
      const unrated = screen.getByTestId("wp-count-unrated");
      expect(unrated).toHaveAttribute("aria-pressed", "false");

      fireEvent.click(unrated);
      expect(unrated).toHaveAttribute("aria-pressed", "true");
      expect(shown()).toEqual(["t-doors", "t-vmc"]);
      const bar = screen.getByTestId("wp-filter-bar");
      expect(screen.getByTestId("wp-filter-count")).toHaveTextContent("2 việc");
      expect(within(bar).getByText("Chưa chấm")).toBeInTheDocument();
      // The summary still counts the whole week, and the owner's row is as it was.
      expect(screen.getByTestId("wp-task-total")).toHaveTextContent("3");
      expect(screen.getByTestId("wp-count-achieved")).toHaveTextContent("1");
      expect(within(screen.getByTestId("wp-owner")).getByText("Đi stock đồ")).toBeInTheDocument();
      expect(within(screen.getByTestId("wp-owner")).getByText("Đặt gạch")).toBeInTheDocument();

      // Another rating replaces the first.
      fireEvent.click(screen.getByTestId("wp-count-achieved"));
      expect(unrated).toHaveAttribute("aria-pressed", "false");
      expect(shown()).toEqual(["t-paint"]);
      expect(screen.getByTestId("wp-filter-count")).toHaveTextContent("1 việc");

      fireEvent.click(screen.getByTestId("wp-count-achieved"));
      expect(shown()).toEqual(["t-doors", "t-paint", "t-vmc"]);
      expect(screen.queryByTestId("wp-filter-bar")).not.toBeInTheDocument();
      // Nothing was sent: the choice only lives on the page.
      expect(api.updateWeekPlanItem).not.toHaveBeenCalled();
      expect(api.fetchWeekPlan).toHaveBeenCalledTimes(1);
    });

    it("says so when nothing matches, and 'Bỏ lọc' brings every task back", async () => {
      renderTab({ canEdit: true, fullView: true, workers: WORKERS });
      await ready();

      fireEvent.click(screen.getByTestId("wp-count-skipped"));
      expect(shown()).toEqual([]);
      expect(screen.getByTestId("wp-filter-count")).toHaveTextContent("0 việc");
      expect(screen.getByTestId("wp-filter-empty")).toHaveTextContent("Không có việc nào khớp với lựa chọn này.");
      // Not the "no task this week" box: the week has tasks.
      expect(screen.queryByTestId("wp-empty")).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "Bỏ lọc" }));
      expect(shown()).toEqual(["t-doors", "t-paint", "t-vmc"]);
      expect(screen.queryByTestId("wp-filter-empty")).not.toBeInTheDocument();
      expect(screen.getByTestId("wp-count-skipped")).toHaveAttribute("aria-pressed", "false");
    });

    it("shows only the late tasks from the late line", async () => {
      renderTab({ canEdit: true, fullView: true, workers: WORKERS });
      await ready();

      const late = within(summary()).getByRole("button", { name: "1 việc trễ so với dự tính" });
      fireEvent.click(late);
      expect(late).toHaveAttribute("aria-pressed", "true");
      expect(shown()).toEqual(["t-doors"]);
      expect(within(screen.getByTestId("wp-filter-bar")).getByText("Việc trễ")).toBeInTheDocument();
      fireEvent.click(late);
      expect(shown()).toHaveLength(3);
    });

    it("keeps the tasks of a unit from its row, and adds it to a rating", async () => {
      renderTab({ canEdit: true, fullView: true, workers: WORKERS });
      await ready();

      const [doorsRow, paintRow] = screen.getAllByTestId("wp-unit-row");
      fireEvent.click(paintRow);
      expect(paintRow).toHaveAttribute("aria-pressed", "true");
      expect(doorsRow).toHaveAttribute("aria-pressed", "false");
      expect(shown()).toEqual(["t-paint"]);
      expect(within(screen.getByTestId("wp-filter-bar")).getByText("Đơn vị: m²")).toBeInTheDocument();

      // Square metres that are not rated yet: none.
      fireEvent.click(screen.getByTestId("wp-count-unrated"));
      expect(shown()).toEqual([]);
      expect(screen.getByTestId("wp-filter-empty")).toBeInTheDocument();
      fireEvent.click(doorsRow);
      expect(shown()).toEqual(["t-doors"]);
    });

    it("points at a day's tasks: scrolls to the first, rings them and dims the others", async () => {
      const scrollIntoView = vi.fn();
      Element.prototype.scrollIntoView = scrollIntoView;
      renderTab({ canEdit: true, fullView: true, workers: WORKERS });
      await ready();

      const tile = summary().querySelector(`button[data-day="${THU}"]`) as HTMLElement;
      expect(tile).toHaveAttribute("aria-pressed", "false");
      fireEvent.click(tile);
      expect(tile).toHaveAttribute("aria-pressed", "true");
      // Nothing is hidden.
      expect(shown()).toEqual(["t-doors", "t-paint", "t-vmc"]);
      expect(card("t-vmc")).toHaveAttribute("data-hit");
      expect(card("t-vmc")).not.toHaveAttribute("data-dimmed");
      expect(card("t-vmc").querySelector(`[data-day="${THU}"]`)).toHaveAttribute("data-hit");
      expect(card("t-doors")).toHaveAttribute("data-dimmed");
      expect(card("t-paint")).toHaveAttribute("data-dimmed");
      expect(screen.getByTestId("wp-filter-count")).toHaveTextContent("1 việc");
      expect(within(screen.getByTestId("wp-filter-bar")).getByText("Ngày: Thứ 5 17/12")).toBeInTheDocument();
      await waitFor(() => expect(scrollIntoView).toHaveBeenCalledTimes(1));
      expect(scrollIntoView.mock.contexts[0]).toBe(card("t-vmc"));

      fireEvent.click(tile);
      expect(card("t-doors")).not.toHaveAttribute("data-dimmed");
      expect(card("t-vmc")).not.toHaveAttribute("data-hit");
      expect(screen.queryByTestId("wp-filter-bar")).not.toBeInTheDocument();
    });

    it("is reachable from the keyboard: every figure is a button", async () => {
      renderTab({ canEdit: false, fullView: false });
      await ready();

      for (const element of [
        screen.getByTestId("wp-count-achieved"),
        screen.getByTestId("wp-count-delayed"),
        screen.getAllByTestId("wp-unit-row")[0],
        summary().querySelector(`[data-day="${MON}"]`) as HTMLElement,
      ]) {
        expect(element.tagName).toBe("BUTTON");
        expect(element).toHaveAttribute("type", "button");
        expect(element).toHaveAttribute("aria-pressed");
        expect(element).not.toHaveAttribute("tabindex", "-1");
      }
      // A member reads only, and may still narrow what they read.
      fireEvent.click(screen.getByTestId("wp-count-achieved"));
      expect(shown()).toEqual(["t-paint"]);
    });

    it("leaves the printed sheet whole, and forgets the choice on another week", async () => {
      renderTab({ canEdit: true, fullView: true, workers: WORKERS });
      await ready();

      fireEvent.click(screen.getByTestId("wp-count-achieved"));
      expect(shown()).toEqual(["t-paint"]);
      const sheet = document.querySelector("[data-week-plan-print]") as HTMLElement;
      expect([...sheet.querySelectorAll("[data-print-task]")].map((row) => row.getAttribute("data-print-task"))).toEqual(
        expect.arrayContaining(["t-doors", "t-paint", "t-vmc"]),
      );

      fireEvent.click(screen.getByRole("button", { name: "Tuần sau" }));
      fireEvent.click(await screen.findByRole("button", { name: "Về tuần này" }));
      await ready();
      expect(shown()).toEqual(["t-doors", "t-paint", "t-vmc"]);
      expect(screen.getByTestId("wp-count-achieved")).toHaveAttribute("aria-pressed", "false");
    });
  });
  describe("the list of cards (below 1024 px)", () => {
    it("keeps every card closed until it is pressed: name, progress, late label and rating only", async () => {
      renderTab({ canEdit: true, fullView: true, workers: WORKERS });
      await waitFor(() => expect(card("t-doors")).not.toBeNull());

      const doors = card("t-doors");
      const toggle = within(doors).getByRole("button", { name: "Lắp cửa tầng 1" });
      expect(toggle).toHaveAttribute("aria-expanded", "false");
      expect(within(doors).getByTestId("wp-progress")).toHaveTextContent("3/5 cửa");
      expect(within(doors).getByTestId("wp-delay")).toHaveTextContent("Trễ so với dự tính");
      expect(within(doors).getByText("Chưa chấm")).toBeInTheDocument();
      expect(within(doors).queryByRole("textbox")).not.toBeInTheDocument();
      expect(within(doors).queryByRole("button", { name: "Đạt yêu cầu" })).not.toBeInTheDocument();
      expect(screen.queryByTestId("wp-gantt")).not.toBeInTheDocument();

      fireEvent.click(toggle);
      expect(toggle).toHaveAttribute("aria-expanded", "true");
      expect(within(doors).getAllByRole("textbox").length).toBeGreaterThanOrEqual(3);
      expect(within(doors).getByRole("button", { name: "Đạt yêu cầu" })).toBeInTheDocument();
      expect(within(doors).getByRole("button", { name: "Sửa việc: Lắp cửa tầng 1" })).toBeInTheDocument();
      expect(within(doors).getByRole("button", { name: "Xóa việc: Lắp cửa tầng 1" })).toBeInTheDocument();
      // The other cards stay as they were.
      expect(within(card("t-paint")).queryByRole("textbox")).not.toBeInTheDocument();

      fireEvent.click(toggle);
      expect(within(doors).queryByRole("textbox")).not.toBeInTheDocument();
    });
  });

  describe("the week as a grid (from 1024 px)", () => {
    const row = (id: string) => screen.getByTestId(`wp-row-${id}`);
    const bar = (id: string) => screen.getByTestId(`wp-bar-${id}`);

    beforeEach(() => {
      vi.stubGlobal(
        "matchMedia",
        vi.fn((query: string) => ({
          matches: query === "(min-width: 1024px)",
          media: query,
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
        })),
      );
    });
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    async function grid() {
      await screen.findByTestId("wp-gantt");
    }

    it("shows one row per task with its bar over its days, the quantity, the star and the late mark", async () => {
      renderTab({ canEdit: true, fullView: true, workers: WORKERS });
      await grid();

      expect([...document.querySelectorAll("[data-task]")].map((element) => element.getAttribute("data-task"))).toEqual([
        "t-doors",
        "t-paint",
        "t-vmc",
      ]);
      // No card, and nothing to type until a row is opened.
      expect(document.querySelector("article[data-task]")).toBeNull();
      expect(screen.queryByTestId("wp-detail")).not.toBeInTheDocument();

      // Monday to Wednesday: columns 1 to 3, filled to 3/5.
      expect(bar("t-doors")).toHaveAttribute("data-start", "1");
      expect(bar("t-doors")).toHaveAttribute("data-end", "3");
      expect(bar("t-doors")).toHaveStyle({ gridColumn: "1 / 4" });
      expect(bar("t-doors")).toHaveTextContent("3/5 cửa");
      expect(within(bar("t-doors")).getByTestId("wp-bar-fill")).toHaveStyle({ width: "60%" });
      expect(within(bar("t-doors")).getByTestId("wp-delay-mark")).toHaveAttribute(
        "title",
        "Trễ so với dự tính: thứ 4 mới 3/5 cửa, thiếu vật tư",
      );
      // Over plan: a full bar and the star.
      expect(bar("t-paint")).toHaveStyle({ gridColumn: "1 / 3" });
      expect(within(bar("t-paint")).getByTestId("wp-bar-fill")).toHaveStyle({ width: "100%" });
      expect(bar("t-paint").querySelector("svg")).not.toBeNull();
      expect(within(bar("t-paint")).queryByTestId("wp-delay-mark")).not.toBeInTheDocument();
      // One day, on Thursday.
      expect(bar("t-vmc")).toHaveStyle({ gridColumn: "4 / 5" });

      // The row says it all to a screen reader, and carries the rating.
      expect(row("t-doors")).toHaveAccessibleName(
        "Lắp cửa tầng 1, Cửa, 3/5 cửa, từ Thứ 2 14/12 đến Thứ 4 16/12, Trễ so với dự tính: thứ 4 mới 3/5 cửa, thiếu vật tư, Chưa chấm",
      );
      expect(row("t-paint")).toHaveAccessibleName(expect.stringContaining("Vượt kế hoạch, Đạt yêu cầu"));
      expect(within(row("t-paint")).getByText("Đạt yêu cầu")).toBeInTheDocument();
    });

    it("leaves a bar open where the task began before the week or goes on after it", async () => {
      current = [
        ...current,
        task({ id: "t-long", title: "Trát tường", entries: entries(["2026-12-12"], [MON], ["2026-12-19"], ["2026-12-21"]) }),
      ];
      renderTab({ canEdit: true, fullView: true, workers: WORKERS });
      await grid();

      expect(bar("t-long")).toHaveStyle({ gridColumn: "1 / 7" });
      expect(bar("t-long")).toHaveAttribute("data-open-start");
      expect(bar("t-long")).toHaveAttribute("data-open-end");
      expect(row("t-long")).toHaveAccessibleName(expect.stringContaining("Bắt đầu từ 12/12, Còn tiếp đến 21/12"));
      expect(bar("t-doors")).not.toHaveAttribute("data-open-start");
      expect(bar("t-doors")).not.toHaveAttribute("data-open-end");
    });

    it("opens a row on everything that is typed on the task, one row at a time", async () => {
      renderTab({ canEdit: true, fullView: true, workers: WORKERS });
      await grid();

      expect(row("t-doors")).toHaveAttribute("aria-expanded", "false");
      fireEvent.click(row("t-doors"));
      expect(row("t-doors")).toHaveAttribute("aria-expanded", "true");
      const detail = screen.getByTestId("wp-detail");
      expect(detail).toHaveAccessibleName("Chi tiết việc: Lắp cửa tầng 1");
      expect(within(detail).getByTestId("wp-delay")).toHaveTextContent("Trễ so với dự tính: thứ 4 mới 3/5 cửa, thiếu vật tư");
      expect(within(detail).getByRole("button", { name: "Sửa việc: Lắp cửa tầng 1" })).toBeInTheDocument();
      expect(within(detail).getByRole("button", { name: "Xóa việc: Lắp cửa tầng 1" })).toBeInTheDocument();
      expect(within(detail).getByRole("button", { name: "Thêm ngày cho việc: Lắp cửa tầng 1" })).toBeInTheDocument();
      for (const rating of ["Đạt yêu cầu", "Tạm được", "Chưa đạt", "Không làm"]) {
        expect(within(detail).getByRole("button", { name: rating })).toBeInTheDocument();
      }

      // A day's quantity is typed there and saved; the bar follows at once.
      const wednesday = within(detail).getByRole("textbox", { name: "Số lượng Thứ 4: Lắp cửa tầng 1" });
      fireEvent.change(wednesday, { target: { value: "2" } });
      fireEvent.blur(wednesday);
      await waitFor(() => expect(api.putWeekPlanEntry).toHaveBeenCalledWith("proj-1", "t-doors", TODAY, { qty_actual: 2 }));
      expect(bar("t-doors")).toHaveTextContent("5/5 cửa");

      // A rating that needs a reason is saved only with one.
      fireEvent.click(within(detail).getByRole("button", { name: "Chưa đạt" }));
      expect(api.updateWeekPlanItem).not.toHaveBeenCalled();
      fireEvent.click(within(detail).getByRole("button", { name: "Thiếu thợ" }));
      await waitFor(() =>
        expect(api.updateWeekPlanItem).toHaveBeenCalledWith("proj-1", "t-doors", { status: "not_achieved", reason_code: "labor" }),
      );

      // Another row takes its place.
      fireEvent.click(row("t-vmc"));
      expect(row("t-doors")).toHaveAttribute("aria-expanded", "false");
      expect(screen.getByTestId("wp-detail")).toHaveAccessibleName("Chi tiết việc: Lắp VMC");
      // And closes from its own button.
      fireEvent.click(within(screen.getByTestId("wp-detail")).getByRole("button", { name: "Đóng" }));
      expect(screen.queryByTestId("wp-detail")).not.toBeInTheDocument();
    });

    it("keeps the summary on one line, with the same filters", async () => {
      renderTab({ canEdit: true, fullView: true, workers: WORKERS });
      await grid();

      expect(screen.getByTestId("wp-task-total")).toHaveTextContent("3");
      expect(screen.getByTestId("wp-count-delayed")).toHaveTextContent("1 việc trễ");
      expect(screen.getByTestId("wp-count-stars")).toHaveTextContent("1 việc vượt kế hoạch");
      const units = screen.getAllByTestId("wp-unit-row");
      expect(units.map((unit) => unit.textContent)).toEqual([
        expect.stringContaining("cửa: thực tế 3, kế hoạch 5"),
        expect.stringContaining("m²: thực tế 45,5, kế hoạch 40"),
      ]);
      expect(within(screen.getByTestId(`wp-day-totals-${MON}`)).getByText("22 m²")).toBeInTheDocument();

      const shown = () => [...document.querySelectorAll("[data-task]")].map((element) => element.getAttribute("data-task"));
      fireEvent.click(screen.getByTestId("wp-count-unrated"));
      expect(shown()).toEqual(["t-doors", "t-vmc"]);
      expect(screen.getByTestId("wp-filter-count")).toHaveTextContent("2 việc");
      fireEvent.click(screen.getByTestId("wp-count-delayed"));
      expect(shown()).toEqual(["t-doors"]);
      fireEvent.click(screen.getByTestId("wp-filter-clear"));
      fireEvent.click(units[1]);
      expect(shown()).toEqual(["t-paint"]);
      fireEvent.click(screen.getByTestId("wp-filter-clear"));

      // A day is chosen on the grid's header: its tasks stay, the others dim.
      const thursday = screen.getByTestId("wp-gantt").querySelector(`button[data-day="${THU}"]`) as HTMLElement;
      fireEvent.click(thursday);
      expect(thursday).toHaveAttribute("aria-pressed", "true");
      expect(shown()).toEqual(["t-doors", "t-paint", "t-vmc"]);
      expect(document.querySelector('[data-task="t-vmc"]')).toHaveAttribute("data-hit");
      expect(document.querySelector('[data-task="t-doors"]')).toHaveAttribute("data-dimmed");
      // Today is said, not only coloured.
      expect(screen.getByRole("button", { name: "Thứ 4 16/12, Hôm nay" })).toHaveAttribute("aria-current", "date");
    });

    it("keeps the owner's tasks on one line that opens", async () => {
      renderTab({ canEdit: true, fullView: true, workers: WORKERS });
      await grid();

      const owner = screen.getByTestId("wp-owner");
      const toggle = within(owner).getByTestId("wp-owner-toggle");
      expect(toggle).toHaveAttribute("aria-expanded", "false");
      expect(toggle).toHaveTextContent("1/2 xong");
      expect(toggle).toHaveTextContent("Đi stock đồ");
      expect(within(owner).queryByRole("checkbox")).not.toBeInTheDocument();

      fireEvent.click(toggle);
      const boxes = within(owner).getAllByRole("checkbox");
      expect(boxes).toHaveLength(2);
      fireEvent.click(boxes.find((box) => box.textContent?.includes("Đi stock đồ"))!);
      await waitFor(() => expect(api.updateWeekPlanItem).toHaveBeenCalledWith("proj-1", "o-stock", { status: "achieved" }));
      expect(within(owner).getByRole("textbox", { name: "Thêm việc của tôi" })).toBeInTheDocument();
    });

    it("is read only for a member: the row opens, with nothing to change", async () => {
      renderTab({ canEdit: false, fullView: false });
      await grid();

      fireEvent.click(row("t-doors"));
      const detail = screen.getByTestId("wp-detail");
      expect(within(detail).queryByRole("textbox")).not.toBeInTheDocument();
      expect(within(detail).queryByRole("button", { name: "Đạt yêu cầu" })).not.toBeInTheDocument();
      expect(within(detail).queryByRole("button", { name: /Sửa việc/ })).not.toBeInTheDocument();
      expect(within(detail).queryByRole("button", { name: /Xóa việc/ })).not.toBeInTheDocument();
    });
  });
});
