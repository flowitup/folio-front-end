// Weekly labor plan API client ("Kế hoạch tuần" v2).
//
// Reads need project:read, writes project:manage_labor. One list call spans
// at most 31 days and returns every task with a day in the range, each with
// ALL its days (so totals are right for a task that started another week).
// There is no "summary" endpoint: the week's figures are counted on the
// client (src/lib/labor/week-plan.ts).

import type {
  CreateWeekPlanItemPayload,
  UpdateWeekPlanItemPayload,
  WeekPlanEntryPayload,
  WeekPlanItem,
  WeekPlanListResponse,
} from "@/types/labor-week-plan";
import { api } from "@/lib/api/http";

const base = (projectId: string) => `/projects/${encodeURIComponent(projectId)}/labor-week-plan`;
const one = (projectId: string, itemId: string) => `${base(projectId)}/${encodeURIComponent(itemId)}`;
const day = (projectId: string, itemId: string, date: string) =>
  `${one(projectId, itemId)}/entries/${encodeURIComponent(date)}`;

/** The tasks with a day in `from`..`to` (YYYY-MM-DD, both included), and the groups in use. */
export async function fetchWeekPlan(projectId: string, from: string, to: string): Promise<WeekPlanListResponse> {
  const query = new URLSearchParams({ from, to }).toString();
  const data = await api.get<WeekPlanListResponse>(`${base(projectId)}?${query}`);
  return { items: data.items, groups: data.groups ?? [] };
}

export async function createWeekPlanItem(projectId: string, payload: CreateWeekPlanItemPayload): Promise<WeekPlanItem> {
  return api.post<WeekPlanItem>(base(projectId), payload);
}

/** Change a task, or rate it (status + reason). */
export async function updateWeekPlanItem(
  projectId: string,
  itemId: string,
  payload: UpdateWeekPlanItemPayload,
): Promise<WeekPlanItem> {
  return api.patch<WeekPlanItem>(one(projectId, itemId), payload);
}

export async function deleteWeekPlanItem(projectId: string, itemId: string): Promise<void> {
  await api.delete(one(projectId, itemId));
}

/** Log a day of a task. A date the task does not have yet is added to it ("Thêm ngày"). */
export async function putWeekPlanEntry(
  projectId: string,
  itemId: string,
  date: string,
  payload: WeekPlanEntryPayload = {},
): Promise<WeekPlanItem> {
  return api.put<WeekPlanItem>(day(projectId, itemId, date), payload);
}

/** Take a day off a task (a task keeps at least one). */
export async function deleteWeekPlanEntry(projectId: string, itemId: string, date: string): Promise<WeekPlanItem> {
  return api.delete<WeekPlanItem>(day(projectId, itemId, date));
}

/** Push the days of a task dated `fromDate` or later one working day forward. */
export async function shiftWeekPlanItem(projectId: string, itemId: string, fromDate: string): Promise<WeekPlanItem> {
  return api.post<WeekPlanItem>(`${one(projectId, itemId)}/shift`, { from_date: fromDate });
}
