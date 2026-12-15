// Weekly labor plan API client ("Kế hoạch tuần").
//
// Reads need project:read, writes project:manage_labor. One list call spans
// at most 31 days. There is no "summary" endpoint: the week's figures are
// counted on the client (src/lib/labor/week-plan.ts).

import type {
  CreateWeekPlanItemPayload,
  UpdateWeekPlanItemPayload,
  WeekPlanItem,
  WeekPlanItemListResponse,
} from "@/types/labor-week-plan";
import { api } from "@/lib/api/http";

const base = (projectId: string) => `/projects/${encodeURIComponent(projectId)}/labor-week-plan`;

/** The plan items dated `from`..`to` (YYYY-MM-DD, both included). */
export async function fetchWeekPlanItems(projectId: string, from: string, to: string): Promise<WeekPlanItem[]> {
  const query = new URLSearchParams({ from, to }).toString();
  const data = await api.get<WeekPlanItemListResponse>(`${base(projectId)}?${query}`);
  return data.items;
}

export async function createWeekPlanItem(projectId: string, payload: CreateWeekPlanItemPayload): Promise<WeekPlanItem> {
  return api.post<WeekPlanItem>(base(projectId), payload);
}

export async function updateWeekPlanItem(
  projectId: string,
  itemId: string,
  payload: UpdateWeekPlanItemPayload,
): Promise<WeekPlanItem> {
  return api.patch<WeekPlanItem>(`${base(projectId)}/${encodeURIComponent(itemId)}`, payload);
}

export async function deleteWeekPlanItem(projectId: string, itemId: string): Promise<void> {
  await api.delete(`${base(projectId)}/${encodeURIComponent(itemId)}`);
}
