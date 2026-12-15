"use client";

/**
 * What every piece of the weekly plan reads: the week shown, its items by
 * day, who may edit, the workers, and the writes. Built once by WeekPlanTab.
 */

import { createContext, useContext } from "react";

import type { CreateWeekPlanItemPayload, UpdateWeekPlanItemPayload, WeekPlanItem } from "@/types/labor-week-plan";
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
  /** The items of each shown day, in order. */
  byDay: Record<string, WeekPlanItem[]>;
  /** The ISO week an item was carried from, when it was (null: from a week not loaded). */
  carriedFromWeek: (item: WeekPlanItem) => number | null;
  /** The ISO week an unfinished item was carried to, or null when it was not. */
  movedToWeek: (item: WeekPlanItem) => number | null;
  attendance: Attendance;
  workersById: Map<string, PlanWorker>;
  editItem: (id: string, changes: UpdateWeekPlanItemPayload, mode?: "now" | "typing") => void;
  commitItem: (id: string) => void;
  addItem: (payload: CreateWeekPlanItemPayload) => Promise<WeekPlanItem | null>;
  removeItem: (id: string) => Promise<boolean>;
  /** Open the detail panel (reason and workers) of an item. */
  openSheet: (id: string) => void;
}

const WeekPlanContext = createContext<WeekPlanContextValue | null>(null);

export const WeekPlanProvider = WeekPlanContext.Provider;

export function useWeekPlanContext(): WeekPlanContextValue {
  const value = useContext(WeekPlanContext);
  if (!value) throw new Error("useWeekPlanContext must be used inside WeekPlanTab");
  return value;
}
