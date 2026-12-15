"use client";

/**
 * Data of the weekly plan tab: the items of the week shown and of the weeks
 * around it, who was on site (read from attendance, never written), and the
 * writes.
 *
 * Every change is saved as it is made: a click (result, reason, worker) at
 * once, typing after a short pause or when the field is left. The items on
 * screen change first; if a save fails the user is told and the server's
 * version is read again.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { fetchLaborEntries, fetchWorkers } from "@/lib/api/labor";
import {
  createWeekPlanItem,
  deleteWeekPlanItem,
  fetchWeekPlanItems,
  updateWeekPlanItem,
} from "@/lib/api/labor-week-plan";
import { fetchDayRosterAction } from "@/app/[locale]/(app)/projects/[id]/labor/actions";
import { fetchWindow, presentByDay, sundayOf, weekDays } from "@/lib/labor/week-plan";
import { personColor, personInitials, workerColor } from "@/lib/utils/person-color";
import type { Worker } from "@/types/labor";
import type { CreateWeekPlanItemPayload, UpdateWeekPlanItemPayload, WeekPlanItem } from "@/types/labor-week-plan";

/** A worker as the plan shows them: a name, a role, a colour. Never pay. */
export interface PlanWorker {
  id: string;
  name: string;
  roleId: string | null;
  roleName: string | null;
  roleSlug: string | null;
  color: string;
  initials: string;
  active: boolean;
}

/**
 * Who was on site, per day: the worker ids, `null` when attendance holds
 * nothing for that day, and no key at all when it is not known (still loading,
 * the read failed, or a member who only sees today's crew).
 */
export type Attendance = Record<string, string[] | null>;

/** How long after the last keystroke a typed change is sent. */
const TYPING_PAUSE_MS = 700;

interface Options {
  projectId: string;
  /** Monday (YYYY-MM-DD) of the week shown. */
  weekStart: string;
  /** Today in Paris (YYYY-MM-DD). */
  today: string;
  /** Sees the whole site's labor (project:manage_labor or project:view_pay). */
  fullView: boolean;
  /** The page's workers (full view only; empty for a member). */
  workers: Worker[];
  /** A write failed: tell the user. */
  onSaveError: (err: unknown) => void;
}

function toPlanWorker(worker: Worker): PlanWorker {
  const name = worker.person_name ?? worker.name;
  return {
    id: worker.id,
    name,
    roleId: worker.role_id ?? null,
    roleName: worker.role_name ?? null,
    roleSlug: worker.role_slug ?? null,
    color: workerColor(worker),
    initials: personInitials(name),
    active: worker.is_active,
  };
}

export function useWeekPlan({ projectId, weekStart, today, fullView, workers, onSaveError }: Options) {
  const [items, setItems] = useState<WeekPlanItem[]>([]);
  // The week the items on screen were read for, and the week whose read failed.
  const [loadedWeek, setLoadedWeek] = useState<string | null>(null);
  const [failedWeek, setFailedWeek] = useState<string | null>(null);
  const requestRef = useRef(0);

  const onSaveErrorRef = useRef(onSaveError);
  useEffect(() => {
    onSaveErrorRef.current = onSaveError;
  }, [onSaveError]);

  const load = useCallback(async () => {
    const request = ++requestRef.current;
    const { from, to } = fetchWindow(weekStart);
    try {
      const data = await fetchWeekPlanItems(projectId, from, to);
      if (request !== requestRef.current) return;
      setItems(data);
      setLoadedWeek(weekStart);
      setFailedWeek(null);
    } catch {
      if (request !== requestRef.current) return;
      setFailedWeek(weekStart);
    }
  }, [projectId, weekStart]);

  useEffect(() => {
    void load();
  }, [load]);

  const status: "loading" | "ready" | "error" =
    loadedWeek === weekStart ? "ready" : failedWeek === weekStart ? "error" : "loading";

  // ---- Attendance and names (read only) ----

  const [entryPresence, setEntryPresence] = useState<{ week: string; byDay: Record<string, string[]> } | null>(null);
  const [todayRoster, setTodayRoster] = useState<{ present: string[]; names: Record<string, string> } | null>(null);
  const [ownWorkers, setOwnWorkers] = useState<Worker[]>([]);

  useEffect(() => {
    if (!fullView) return;
    let cancelled = false;
    fetchLaborEntries(projectId, { from: weekStart, to: sundayOf(weekStart) })
      .then((entries) => {
        if (!cancelled) setEntryPresence({ week: weekStart, byDay: presentByDay(entries) });
      })
      .catch(() => {
        // Attendance is a courtesy here: without it the plan still works, the counts are just not shown.
      });
    return () => {
      cancelled = true;
    };
  }, [projectId, weekStart, fullView]);

  // A member only gets today's crew from the roster, and their own worker row.
  useEffect(() => {
    if (fullView) return;
    let cancelled = false;
    void fetchDayRosterAction(projectId, today).then((result) => {
      if (cancelled || !result.success) return;
      setTodayRoster({
        present: result.data.rows.filter((row) => row.status === "present").map((row) => row.worker_id),
        names: Object.fromEntries(result.data.rows.map((row) => [row.worker_id, row.name])),
      });
    });
    fetchWorkers(projectId)
      .then((own) => {
        if (!cancelled) setOwnWorkers(own);
      })
      .catch(() => {
        // Not linked to a worker of this site, or not allowed: names simply stay unknown.
      });
    return () => {
      cancelled = true;
    };
  }, [projectId, today, fullView]);

  const attendance = useMemo<Attendance>(() => {
    if (fullView) {
      if (entryPresence?.week !== weekStart) return {};
      return Object.fromEntries(weekDays(weekStart, true).map((day) => [day, entryPresence.byDay[day] ?? null]));
    }
    if (!todayRoster) return {};
    return { [today]: todayRoster.present.length > 0 ? todayRoster.present : null };
  }, [fullView, entryPresence, todayRoster, weekStart, today]);

  const workersById = useMemo(() => {
    const map = new Map<string, PlanWorker>();
    if (!fullView) {
      for (const [id, name] of Object.entries(todayRoster?.names ?? {})) {
        map.set(id, {
          id,
          name,
          roleId: null,
          roleName: null,
          roleSlug: null,
          color: personColor(id),
          initials: personInitials(name),
          active: true,
        });
      }
    }
    for (const worker of fullView ? workers : ownWorkers) map.set(worker.id, toPlanWorker(worker));
    return map;
  }, [fullView, workers, ownWorkers, todayRoster]);

  /** The workers a job can be given to: the active ones, in the roster's order. */
  const roster = useMemo(
    () => (fullView ? workers.filter((w) => w.is_active).map(toPlanWorker) : []),
    [fullView, workers],
  );

  // ---- Writes ----

  const pendingRef = useRef(new Map<string, UpdateWeekPlanItemPayload>());
  const timersRef = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const chainsRef = useRef(new Map<string, Promise<void>>());
  const inFlightRef = useRef(0);
  const [unsaved, setUnsaved] = useState(0);
  const syncUnsaved = useCallback(() => setUnsaved(pendingRef.current.size + inFlightRef.current), []);

  const failed = useCallback(
    (err: unknown) => {
      onSaveErrorRef.current(err);
      void load();
    },
    [load],
  );

  /** Send what is waiting for one item, after any save of that item still on its way. */
  const send = useCallback(
    (id: string): Promise<void> => {
      const timer = timersRef.current.get(id);
      if (timer) {
        clearTimeout(timer);
        timersRef.current.delete(id);
      }
      const previous = chainsRef.current.get(id) ?? Promise.resolve();
      const next = previous.then(async () => {
        const body = pendingRef.current.get(id);
        if (!body) return;
        pendingRef.current.delete(id);
        inFlightRef.current += 1;
        syncUnsaved();
        try {
          await updateWeekPlanItem(projectId, id, body);
        } catch (err) {
          failed(err);
        } finally {
          inFlightRef.current -= 1;
          syncUnsaved();
        }
      });
      chainsRef.current.set(id, next);
      return next;
    },
    [projectId, failed, syncUnsaved],
  );

  /**
   * Change an item: on screen at once, then saved. `typing` waits for a pause
   * (or for `commit`), so a sentence is one request, not one per letter.
   */
  const editItem = useCallback(
    (id: string, changes: UpdateWeekPlanItemPayload, mode: "now" | "typing" = "now") => {
      setItems((prev) => prev.map((item) => (item.id === id ? { ...item, ...changes } : item)));
      pendingRef.current.set(id, { ...pendingRef.current.get(id), ...changes });
      syncUnsaved();
      if (mode === "now") {
        void send(id);
        return;
      }
      const timer = timersRef.current.get(id);
      if (timer) clearTimeout(timer);
      timersRef.current.set(
        id,
        setTimeout(() => void send(id), TYPING_PAUSE_MS),
      );
    },
    [send, syncUnsaved],
  );

  /** Save now what was typed on one item (the field was left). */
  const commitItem = useCallback(
    (id: string) => {
      if (pendingRef.current.has(id)) void send(id);
    },
    [send],
  );

  /** Save everything still waiting, and wait for the saves on their way. */
  const flush = useCallback(async () => {
    await Promise.all([...pendingRef.current.keys()].map((id) => send(id)));
    await Promise.all([...chainsRef.current.values()]);
  }, [send]);

  // Leaving the tab: what was typed in the last instant is still sent.
  useEffect(() => {
    const pending = pendingRef.current;
    return () => {
      for (const id of [...pending.keys()]) void send(id);
    };
  }, [send]);

  const addItem = useCallback(
    async (payload: CreateWeekPlanItemPayload): Promise<WeekPlanItem | null> => {
      inFlightRef.current += 1;
      syncUnsaved();
      try {
        const created = await createWeekPlanItem(projectId, payload);
        setItems((prev) => [...prev, created]);
        return created;
      } catch (err) {
        failed(err);
        return null;
      } finally {
        inFlightRef.current -= 1;
        syncUnsaved();
      }
    },
    [projectId, failed, syncUnsaved],
  );

  const removeItem = useCallback(
    async (id: string): Promise<boolean> => {
      const timer = timersRef.current.get(id);
      if (timer) clearTimeout(timer);
      timersRef.current.delete(id);
      pendingRef.current.delete(id);
      setItems((prev) => prev.filter((item) => item.id !== id));
      inFlightRef.current += 1;
      syncUnsaved();
      try {
        // A save of this item still on its way must land before the delete.
        await chainsRef.current.get(id);
        await deleteWeekPlanItem(projectId, id);
        return true;
      } catch (err) {
        failed(err);
        return false;
      } finally {
        inFlightRef.current -= 1;
        syncUnsaved();
      }
    },
    [projectId, failed, syncUnsaved],
  );

  /**
   * Carry unfinished jobs to another day: one new item each, linked to the old
   * one by `carried_from`. The old items are left as they are. Returns how
   * many were created.
   */
  const carryItems = useCallback(
    async (sources: WeekPlanItem[], date: string): Promise<number> => {
      let created = 0;
      // One after the other, so they keep their order on the day.
      for (const source of sources) {
        const item = await addItem({
          date,
          planned: source.planned,
          // In the new week it is a planned job; only one without a text stays "unplanned" (the API asks for a text otherwise).
          unplanned: !source.planned.trim(),
          worker_ids: source.worker_ids,
          carried_from: source.id,
        });
        if (!item) break;
        created += 1;
      }
      return created;
    },
    [addItem],
  );

  return {
    items,
    status,
    reload: load,
    attendance,
    workersById,
    roster,
    saving: unsaved > 0,
    editItem,
    commitItem,
    flush,
    addItem,
    removeItem,
    carryItems,
  };
}

export type WeekPlanData = ReturnType<typeof useWeekPlan>;
