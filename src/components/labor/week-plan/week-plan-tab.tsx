"use client";

/**
 * "Kế hoạch tuần": the weekly labor plan of a project. A task is created
 * once and runs over several days; each day takes the quantity done that
 * day; the task is rated by hand, once. Two views: the board and the A4
 * landscape sheet.
 *
 * A manager (project:manage_labor) writes; a member only reads. Attendance is
 * shown (how many workers were on site) but never written from here.
 */

import { useCallback, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Tabs, TabsContent } from "@/components/ui/tabs";
import { ErrorState } from "@/components/ui/error-state";
import { ConfirmDeleteDialog } from "@/components/labor/confirm-delete-dialog";
import { useAuth } from "@/context/AuthContext";
import { useProject } from "@/context/ProjectContext";
import { rateLimitErrorMessage } from "@/lib/api/rate-limit";
import { userDisplayName } from "@/lib/auth/user-display";
import {
  NO_WEEK_FILTER,
  dayHasRecord,
  entryOn,
  groupOptions,
  isoWeekNumber,
  nextDayToAdd,
  siteTasksOnDay,
  sundayOf,
  tasksOfWeek,
  toggleWeekFilter,
  totalActual,
  weekDays,
  weekRel,
  weekStartOf,
  type WeekFilter,
  type WeekFilterClick,
} from "@/lib/labor/week-plan";
import { formatDayMonth } from "@/lib/utils/formatters";
import { addDaysToDayKey } from "@/lib/utils/paris-day";
import type { Worker } from "@/types/labor";
import type { CreateWeekPlanItemPayload, WeekPlanItem } from "@/types/labor-week-plan";
import { AddDayDialog, type AddDayQuestion } from "./add-day-dialog";
import { BoardView } from "./board-view";
import { dowKey, qtyLabel } from "./parts";
import type { PrintVariant } from "./print-sheet";
import { PrintRoot, PrintView } from "./print-view";
import { readSundayPrefs, writeSundayPrefs } from "./sunday-prefs";
import { TaskSheet, type TaskFormTarget } from "./task-sheet";
import { useWeekPlan } from "./use-week-plan";
import { WeekPlanProvider, type WeekPlanContextValue } from "./week-plan-context";
import { WeekToolbar, type WeekPlanView } from "./week-toolbar";
import styles from "./week-plan.module.css";

interface WeekPlanTabProps {
  projectId: string;
  /** Today in Paris (YYYY-MM-DD), computed on the server by the labor page. */
  today: string;
  /** May write the plan (project:manage_labor). */
  canEdit: boolean;
  /** Sees the whole site's labor (manage_labor or view_pay): all workers and attendance. */
  fullView: boolean;
  /** The labor page's workers; empty for a member, who cannot list them. */
  workers: Worker[];
}

export function WeekPlanTab({ projectId, today, canEdit, fullView, workers }: WeekPlanTabProps) {
  const t = useTranslations("labor.weekPlan");
  const tCommon = useTranslations("common");
  const tErrors = useTranslations("errors.unavailable");
  const { projects } = useProject();
  const { user } = useAuth();

  const thisWeek = weekStartOf(today);
  const [weekStart, setWeekStart] = useState(thisWeek);
  const [view, setView] = useState<WeekPlanView>("board");
  const [form, setForm] = useState<TaskFormTarget | null>(null);
  const [addDayQuestion, setAddDayQuestion] = useState<AddDayQuestion | null>(null);
  const [printVariant, setPrintVariant] = useState<PrintVariant | null>(null);
  const [pendingDelete, setPendingDelete] = useState<WeekPlanItem | null>(null);
  const [pendingRemoveDay, setPendingRemoveDay] = useState<{ item: WeekPlanItem; day: string } | null>(null);
  const [sundayPrefs, setSundayPrefs] = useState(() => readSundayPrefs(projectId));
  // What was clicked in the summary. It lives here only: nothing is saved or sent.
  const [filter, setFilter] = useState<WeekFilter>(NO_WEEK_FILTER);
  const toggleFilter = useCallback((click: WeekFilterClick) => setFilter((current) => toggleWeekFilter(current, click)), []);
  const clearFilter = useCallback(() => setFilter(NO_WEEK_FILTER), []);

  const onSaveError = useCallback(
    (err: unknown) => {
      toast.error(rateLimitErrorMessage(err, tCommon) ?? t("errors.saveFailed"));
    },
    [t, tCommon],
  );
  const data = useWeekPlan({ projectId, weekStart, today, fullView, workers, onSaveError });
  const { items, editItem, logEntry, commit, addItem, saveItem, removeItem, addDay, removeDay, shiftItem } = data;

  // ---- The week shown ----

  // Sunday shows when it was switched on, or when a task already has a day on it.
  const sunday =
    sundayPrefs[weekStart] ?? items.some((item) => item.entries.some((entry) => entry.date === sundayOf(weekStart)));
  const days = useMemo(() => weekDays(weekStart, sunday), [weekStart, sunday]);
  const weekNumber = isoWeekNumber(weekStart);
  const siteTasks = useMemo(() => tasksOfWeek(items, days, "site"), [items, days]);
  const ownerTasks = useMemo(() => tasksOfWeek(items, days, "owner"), [items, days]);
  const groups = useMemo(() => groupOptions(data.groups, items.map((item) => item.group)), [data.groups, items]);

  const dayLabel = useCallback(
    (day: string) => `${t(`dow.long.${dowKey(day)}`)} ${formatDayMonth(day)}`,
    [t],
  );

  // ---- Days of a task ----

  const addDayNow = useCallback(
    async (item: WeekPlanItem, day: string) => {
      if (await addDay(item.id, day)) toast.success(t("toast.dayAdded", { day: dayLabel(day), task: item.title }));
    },
    [addDay, t, dayLabel],
  );
  const askAddDay = useCallback(
    (item: WeekPlanItem) => {
      const day = nextDayToAdd(item, sunday);
      const others = siteTasksOnDay(items, day, item.id);
      // The day is free: nothing to ask. Otherwise ask once, for all the tasks on it.
      if (others.length === 0) void addDayNow(item, day);
      else setAddDayQuestion({ item, day, others });
    },
    [items, sunday, addDayNow],
  );
  const answerAddDay = async (question: AddDayQuestion, choice: "keep" | "push") => {
    setAddDayQuestion(null);
    if (choice === "push") {
      let pushed = 0;
      for (const other of question.others) {
        if (!(await shiftItem(other.id, question.day))) return;
        pushed += 1;
      }
      toast(t("toast.pushed", { count: pushed }));
    }
    await addDayNow(question.item, question.day);
  };
  const removeDayNow = useCallback(
    async (item: WeekPlanItem, day: string) => {
      if (await removeDay(item.id, day)) toast(t("toast.dayRemoved", { day: dayLabel(day) }));
    },
    [removeDay, t, dayLabel],
  );
  // A day with something written on it is not taken off on one click: what was
  // logged goes with it. An empty day goes at once.
  const askRemoveDay = useCallback(
    (item: WeekPlanItem, day: string) => {
      // The live task: what was just typed on that day counts too.
      const entry = entryOn(items.find((candidate) => candidate.id === item.id) ?? item, day);
      if (entry && dayHasRecord(entry)) setPendingRemoveDay({ item, day });
      else void removeDayNow(item, day);
    },
    [items, removeDayNow],
  );

  // ---- Create, change, delete ----

  const deleteNow = async (item: WeekPlanItem) => {
    if (form?.mode === "edit" && form.item.id === item.id) setForm(null);
    if (await removeItem(item.id)) toast.success(t("toast.deleted", { task: item.title }));
  };
  // A task with something logged on it is not deleted on one tap.
  const askDelete = useCallback(
    (item: WeekPlanItem) => {
      const logged = item.status !== "unrated" || totalActual(item) !== null || item.entries.length > 1;
      if (logged) setPendingDelete(item);
      else {
        setForm((current) => (current?.mode === "edit" && current.item.id === item.id ? null : current));
        void removeItem(item.id).then((ok) => ok && toast.success(t("toast.deleted", { task: item.title })));
      }
    },
    [removeItem, t],
  );
  const submitForm = async (target: TaskFormTarget, payload: CreateWeekPlanItemPayload): Promise<boolean> => {
    if (target.mode === "create") {
      const created = await addItem(payload);
      if (created) toast.success(t("toast.added", { task: created.title }));
      return created !== null;
    }
    // The kind of a task does not change once it exists.
    const changes: Omit<CreateWeekPlanItemPayload, "kind"> = { ...payload };
    delete (changes as CreateWeekPlanItemPayload).kind;
    const saved = await saveItem(target.item.id, changes);
    if (saved) toast.success(t("toast.saved", { task: saved.title }));
    return saved !== null;
  };
  const openForm = useCallback(
    (id: string) => {
      const item = items.find((candidate) => candidate.id === id);
      if (item) setForm({ mode: "edit", item });
    },
    [items],
  );

  const context = useMemo<WeekPlanContextValue>(
    () => ({
      today,
      canEdit,
      weekStart,
      weekNumber,
      days,
      siteTasks,
      ownerTasks,
      attendance: data.attendance,
      filter,
      toggleFilter,
      clearFilter,
      workersById: data.workersById,
      editItem,
      logEntry,
      commit,
      openForm,
      addDay: askAddDay,
      removeDay: askRemoveDay,
      deleteItem: askDelete,
    }),
    [
      today,
      canEdit,
      weekStart,
      weekNumber,
      days,
      siteTasks,
      ownerTasks,
      data.attendance,
      filter,
      toggleFilter,
      clearFilter,
      data.workersById,
      editItem,
      logEntry,
      commit,
      openForm,
      askAddDay,
      askRemoveDay,
      askDelete,
    ],
  );

  // ---- Week ----

  const goToWeek = (week: string) => {
    // What was typed in the week being left is saved before its cards go away.
    void data.flush();
    setForm(null);
    setPrintVariant(null);
    setPendingRemoveDay(null);
    // A choice made on one week's summary says nothing about another week.
    setFilter(NO_WEEK_FILTER);
    setWeekStart(week);
  };
  const changeSunday = (on: boolean) => {
    const next = { ...sundayPrefs, [weekStart]: on };
    setSundayPrefs(next);
    writeSundayPrefs(projectId, next);
    // Sunday goes away: so does a choice of that day.
    if (!on) setFilter((current) => (current.day === sundayOf(weekStart) ? { ...current, day: null } : current));
    toast(on ? t("toast.sundayOn", { week: weekNumber }) : t("toast.sundayOff"));
  };

  // ---- Print ----

  const project = projects.find((p) => p.id === projectId);
  const sheet = {
    variant: printVariant ?? (weekRel(days, today) === "future" ? "blank" : "compare"),
    projectName: project?.name ?? "",
    projectAddress: project?.address ?? null,
    author: userDisplayName(user),
  } as const;
  const print = () => {
    void data.flush();
    window.print();
  };

  // What the two confirmations say will be lost.
  const removeDayEntry = pendingRemoveDay
    ? entryOn(items.find((item) => item.id === pendingRemoveDay.item.id) ?? pendingRemoveDay.item, pendingRemoveDay.day)
    : undefined;
  const removeDayDescription = !pendingRemoveDay
    ? undefined
    : removeDayEntry && removeDayEntry.qty_actual !== null
      ? t("task.removeDayConfirmQty", {
          task: pendingRemoveDay.item.title,
          qty: qtyLabel(removeDayEntry.qty_actual, null, pendingRemoveDay.item.unit),
        })
      : t("task.removeDayConfirmNote", { task: pendingRemoveDay.item.title });
  const deleteTotal = pendingDelete ? totalActual(pendingDelete) : null;
  const deleteDescription = !pendingDelete
    ? undefined
    : deleteTotal !== null && deleteTotal > 0
      ? `${pendingDelete.title} · ${t("form.confirmDeleteQty", { qty: qtyLabel(deleteTotal, null, pendingDelete.unit) })}`
      : pendingDelete.title;

  return (
    <WeekPlanProvider value={context}>
      <Tabs value={view} onValueChange={(next) => setView(next as WeekPlanView)} className={styles.scope} data-testid="week-plan">
        <WeekToolbar
          isThisWeek={weekStart === thisWeek}
          onShiftWeek={(direction) => goToWeek(addDaysToDayKey(weekStart, 7 * direction))}
          onThisWeek={() => goToWeek(thisWeek)}
          onPrint={print}
        />
        <TabsContent value={view} className={styles.view}>
          {data.status === "loading" ? (
            <div className="folio-card flex items-center justify-center p-12" data-testid="wp-loading">
              <Loader2 size={20} className="animate-spin" style={{ color: "var(--muted)" }} />
            </div>
          ) : data.status === "error" ? (
            <div className="folio-card p-5">
              <ErrorState
                title={t("errors.loadFailed")}
                retryLabel={tErrors("retry")}
                onRetry={() => void data.reload()}
                data-testid="week-plan-load-failed"
              />
            </div>
          ) : view === "board" ? (
            <BoardView
              saving={data.saving}
              sunday={sunday}
              onSundayChange={changeSunday}
              onNewTask={() => setForm({ mode: "create", kind: "site", day: days.includes(today) ? today : days[0] })}
              onAddOwnerTask={addItem}
            />
          ) : (
            <PrintView {...sheet} onVariantChange={setPrintVariant} onPrint={print} />
          )}
        </TabsContent>
      </Tabs>

      <TaskSheet
        target={form}
        roster={data.roster}
        groups={groups}
        onClose={() => setForm(null)}
        onSubmit={submitForm}
        onDelete={askDelete}
      />
      <AddDayDialog question={addDayQuestion} onAnswer={(q, choice) => void answerAddDay(q, choice)} onCancel={() => setAddDayQuestion(null)} />
      <ConfirmDeleteDialog
        open={pendingDelete !== null}
        title={t("form.confirmDelete")}
        description={deleteDescription}
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (pendingDelete) void deleteNow(pendingDelete);
          setPendingDelete(null);
        }}
      />
      <ConfirmDeleteDialog
        open={pendingRemoveDay !== null}
        title={pendingRemoveDay ? t("task.removeDayConfirmTitle", { day: dayLabel(pendingRemoveDay.day) }) : ""}
        description={removeDayDescription}
        confirmLabel={t("task.removeDayConfirm")}
        onCancel={() => setPendingRemoveDay(null)}
        onConfirm={() => {
          if (pendingRemoveDay) void removeDayNow(pendingRemoveDay.item, pendingRemoveDay.day);
          setPendingRemoveDay(null);
        }}
      />
      {data.status === "ready" && <PrintRoot {...sheet} />}
    </WeekPlanProvider>
  );
}
