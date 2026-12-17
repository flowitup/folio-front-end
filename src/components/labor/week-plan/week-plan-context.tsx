"use client";

/**
 * What every piece of the weekly plan reads: the week shown, its tasks, who
 * may edit, the workers, and the writes. Built once by WeekPlanTab.
 */

import { createContext, useContext } from "react";

import type { WeekFilter, WeekFilterClick } from "@/lib/labor/week-plan";
import type { UpdateWeekPlanItemPayload, WeekPlanEntryPayload, WeekPlanItem } from "@/types/labor-week-plan";
import type { Attendance, PlanWorker } from "./use-week-plan";

export interface WeekPlanContextValue {
  /** Today in Paris (YYYY-MM-DD). */
  today: string;
  /** May write the plan (project:manage_labor). A member only reads. */
  canEdit: boolean;
  /** Monday of the week shown, and its ISO number. */
  weekStart: string;
  weekNumber: number;
  /** The days shown: Monday to Saturday, and Sunday when it is switched on. */
  days: string[];
  /** The crew's tasks with a day in the week, by start date. */
  siteTasks: WeekPlanItem[];
  /** The owner's own tasks ("Việc của tôi") with a day in the week. */
  ownerTasks: WeekPlanItem[];
  attendance: Attendance;
  /**
   * What was clicked in the summary: it narrows the list of the crew's tasks
   * on screen, nothing else (not the summary's figures, not the owner's row,
   * not the printed sheet). Kept in the page only, never sent.
   */
  filter: WeekFilter;
  /** A click in the summary: chooses, or takes off what was chosen. */
  toggleFilter: (click: WeekFilterClick) => void;
  clearFilter: () => void;
  workersById: Map<string, PlanWorker>;
  /** Change or rate a task. */
  editItem: (id: string, changes: UpdateWeekPlanItemPayload, mode?: "now" | "typing") => void;
  /** Log one day of a task. */
  logEntry: (id: string, day: string, changes: WeekPlanEntryPayload, mode?: "now" | "typing") => void;
  /** Save now what was typed on a task, or on one of its days. */
  commit: (id: string, day?: string) => void;
  /** Open the task form on a task. */
  openForm: (id: string) => void;
  /** "Thêm ngày" on a task (asks first when the day already has another task). */
  addDay: (item: WeekPlanItem) => void;
  removeDay: (item: WeekPlanItem, day: string) => void;
  /** Delete a task (asks first when something was logged on it). */
  deleteItem: (item: WeekPlanItem) => void;
}

const WeekPlanContext = createContext<WeekPlanContextValue | null>(null);

export const WeekPlanProvider = WeekPlanContext.Provider;

export function useWeekPlanContext(): WeekPlanContextValue {
  const value = useContext(WeekPlanContext);
  if (!value) throw new Error("useWeekPlanContext must be used inside WeekPlanTab");
  return value;
}
