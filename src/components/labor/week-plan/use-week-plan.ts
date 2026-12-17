"use client";

/**
 * Data of the weekly plan tab: the tasks with a day in the week shown (each
 * with all its days), who was on site (read from attendance, never written),
 * and the writes.
 *
 * Every change is saved as it is made: a click (rating, reason, done) at
 * once, a typed quantity or note after a short pause or when the field is
 * left. The tasks on screen change first; if a save fails the user is told
 * and the server's version is read again.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { fetchLaborEntries, fetchWorkers } from "@/lib/api/labor";
import {
  createWeekPlanItem,
  deleteWeekPlanEntry,
  deleteWeekPlanItem,
  fetchWeekPlan,
  putWeekPlanEntry,
  shiftWeekPlanItem,
  updateWeekPlanItem,
} from "@/lib/api/labor-week-plan";
import { fetchDayRosterAction } from "@/app/[locale]/(app)/projects/[id]/labor/actions";
import { fetchWindow, presentByDay, sundayOf, weekDays } from "@/lib/labor/week-plan";
import { personColor, personInitials, workerColor } from "@/lib/utils/person-color";
import type { Worker } from "@/types/labor";
import type {
  CreateWeekPlanItemPayload,
  UpdateWeekPlanItemPayload,
  WeekPlanEntryPayload,
  WeekPlanItem,
} from "@/types/labor-week-plan";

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
  // Every group in use on the project, so one the user added is offered again.
  const [groups, setGroups] = useState<string[]>([]);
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
      const data = await fetchWeekPlan(projectId, from, to);
      if (request !== requestRef.current) return;
      setItems(data.items);
      setGroups(data.groups);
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

  // What waits to be sent, per target: a task ("<id>") or one day of it ("<id>@<day>").
  const pendingRef = useRef(new Map<string, UpdateWeekPlanItemPayload | WeekPlanEntryPayload>());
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

  /** Run one write, counted as "saving"; a failure tells the user and reads the server again. */
  const run = useCallback(
    async <T,>(write: () => Promise<T>): Promise<T | null> => {
      inFlightRef.current += 1;
      syncUnsaved();
      try {
        return await write();
      } catch (err) {
        failed(err);
        return null;
      } finally {
        inFlightRef.current -= 1;
        syncUnsaved();
      }
    },
    [failed, syncUnsaved],
  );

  /** Send what is waiting for one target, after any save of that target still on its way. */
  const send = useCallback(
    (key: string): Promise<void> => {
      const timer = timersRef.current.get(key);
      if (timer) {
        clearTimeout(timer);
        timersRef.current.delete(key);
      }
      const previous = chainsRef.current.get(key) ?? Promise.resolve();
      const next = previous.then(async () => {
        const body = pendingRef.current.get(key);
        if (!body) return;
        pendingRef.current.delete(key);
        const [id, day] = key.split("@");
        await run(() =>
          day
            ? putWeekPlanEntry(projectId, id, day, body as WeekPlanEntryPayload)
            : updateWeekPlanItem(projectId, id, body as UpdateWeekPlanItemPayload),
        );
      });
      chainsRef.current.set(key, next);
      return next;
    },
    [projectId, run],
  );

  const queue = useCallback(
    (key: string, changes: UpdateWeekPlanItemPayload | WeekPlanEntryPayload, mode: "now" | "typing") => {
      pendingRef.current.set(key, { ...pendingRef.current.get(key), ...changes });
      syncUnsaved();
      if (mode === "now") {
        void send(key);
        return;
      }
      const timer = timersRef.current.get(key);
      if (timer) clearTimeout(timer);
      timersRef.current.set(
        key,
        setTimeout(() => void send(key), TYPING_PAUSE_MS),
      );
    },
    [send, syncUnsaved],
  );

  /** Change or rate a task: on screen at once, then saved. */
  const editItem = useCallback(
    (id: string, changes: UpdateWeekPlanItemPayload, mode: "now" | "typing" = "now") => {
      setItems((prev) => prev.map((item) => (item.id === id ? { ...item, ...changes } : item)));
      queue(id, changes, mode);
    },
    [queue],
  );

  /**
   * Log one day of a task (quantity, reason, note): on screen at once, then
   * saved. `typing` waits for a pause (or for `commit`), so a number is one
   * request, not one per digit.
   */
  const logEntry = useCallback(
    (id: string, day: string, changes: WeekPlanEntryPayload, mode: "now" | "typing" = "now") => {
      setItems((prev) =>
        prev.map((item) =>
          item.id === id
            ? { ...item, entries: item.entries.map((entry) => (entry.date === day ? { ...entry, ...changes } : entry)) }
            : item,
        ),
      );
      queue(`${id}@${day}`, changes, mode);
    },
    [queue],
  );

  /** Save now what was typed on a task or on one of its days (the field was left). */
  const commit = useCallback(
    (id: string, day?: string) => {
      const key = day ? `${id}@${day}` : id;
      if (pendingRef.current.has(key)) void send(key);
    },
    [send],
  );

  /** Save everything still waiting, and wait for the saves on their way. */
  const flush = useCallback(async () => {
    await Promise.all([...pendingRef.current.keys()].map((key) => send(key)));
    await Promise.all([...chainsRef.current.values()]);
  }, [send]);

  // Leaving the tab: what was typed in the last instant is still sent.
  useEffect(() => {
    const pending = pendingRef.current;
    return () => {
      for (const key of [...pending.keys()]) void send(key);
    };
  }, [send]);

  /** Put the server's version of a task on screen (after a write that changes its days). */
  const replace = useCallback((next: WeekPlanItem | null): WeekPlanItem | null => {
    if (next) setItems((prev) => prev.map((item) => (item.id === next.id ? next : item)));
    return next;
  }, []);

  const rememberGroup = useCallback((group: string | null | undefined) => {
    if (group) setGroups((prev) => (prev.includes(group) ? prev : [...prev, group]));
  }, []);

  const addItem = useCallback(
    async (payload: CreateWeekPlanItemPayload): Promise<WeekPlanItem | null> => {
      const created = await run(() => createWeekPlanItem(projectId, payload));
      if (created) {
        setItems((prev) => [...prev, created]);
        rememberGroup(created.group);
      }
      return created;
    },
    [projectId, run, rememberGroup],
  );

  /** Save the task form: one request, and the server's version comes back on screen. */
  const saveItem = useCallback(
    async (id: string, changes: UpdateWeekPlanItemPayload): Promise<WeekPlanItem | null> => {
      await chainsRef.current.get(id);
      const saved = replace(await run(() => updateWeekPlanItem(projectId, id, changes)));
      rememberGroup(saved?.group);
      return saved;
    },
    [projectId, run, replace, rememberGroup],
  );

  const removeItem = useCallback(
    async (id: string): Promise<boolean> => {
      const keys = [...pendingRef.current.keys()].filter((key) => key === id || key.startsWith(`${id}@`));
      for (const key of keys) {
        const timer = timersRef.current.get(key);
        if (timer) clearTimeout(timer);
        timersRef.current.delete(key);
        pendingRef.current.delete(key);
      }
      setItems((prev) => prev.filter((item) => item.id !== id));
      const done = await run(async () => {
        // Saves of this task still on their way must land before the delete.
        await Promise.all([...chainsRef.current.entries()].filter(([key]) => key.split("@")[0] === id).map(([, p]) => p));
        await deleteWeekPlanItem(projectId, id);
        return true;
      });
      return done === true;
    },
    [projectId, run],
  );

  /** "Thêm ngày": add a day to a task. */
  const addDay = useCallback(
    async (id: string, day: string) => replace(await run(() => putWeekPlanEntry(projectId, id, day))),
    [projectId, run, replace],
  );

  /** Take a day off a task (what was logged on it goes with it). */
  const removeDay = useCallback(
    async (id: string, day: string) => {
      await chainsRef.current.get(`${id}@${day}`);
      return replace(await run(() => deleteWeekPlanEntry(projectId, id, day)));
    },
    [projectId, run, replace],
  );

  /** Push the days of a task dated `fromDay` or later one working day on. */
  const shiftItem = useCallback(
    async (id: string, fromDay: string) => {
      await flush();
      return replace(await run(() => shiftWeekPlanItem(projectId, id, fromDay)));
    },
    [projectId, run, replace, flush],
  );

  return {
    items,
    groups,
    status,
    reload: load,
    attendance,
    workersById,
    roster,
    saving: unsaved > 0,
    editItem,
    logEntry,
    commit,
    flush,
    addItem,
    saveItem,
    removeItem,
    addDay,
    removeDay,
    shiftItem,
  };
}

export type WeekPlanData = ReturnType<typeof useWeekPlan>;
