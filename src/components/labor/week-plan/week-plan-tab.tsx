"use client";

/**
 * "Kế hoạch tuần": the weekly labor plan of a project, day by day, planned
 * against actual. Three views: tracking (log each day), planning (type the
 * jobs of each day) and the A4 landscape sheet.
 *
 * A manager (project:manage_labor) writes; a member only reads. Attendance is
 * shown (how many workers were on site) but never written from here.
 */

import { useCallback, useMemo, useRef, useState } from "react";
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
  carriedTargets,
  groupByDay,
  isoWeekNumber,
  sundayOf,
  unfinishedItems,
  weekDays,
  weekRel,
  weekStartOf,
} from "@/lib/labor/week-plan";
import { formatDayMonth } from "@/lib/utils/formatters";
import { addDaysToDayKey } from "@/lib/utils/paris-day";
import type { Worker } from "@/types/labor";
import type { WeekPlanItem } from "@/types/labor-week-plan";
import { ItemSheet } from "./item-sheet";
import { dowKey } from "./parts";
import { PlanView } from "./plan-view";
import type { PrintVariant } from "./print-sheet";
import { PrintRoot, PrintView } from "./print-view";
import { readSundayPrefs, writeSundayPrefs } from "./sunday-prefs";
import { usePlannedLabel } from "./task-row";
import { TrackView } from "./track-view";
import { useIsWide } from "./use-is-wide";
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
  const plannedLabel = usePlannedLabel();
  const wide = useIsWide();
  const rootRef = useRef<HTMLDivElement>(null);

  const thisWeek = weekStartOf(today);
  const [weekStart, setWeekStart] = useState(thisWeek);
  const [view, setView] = useState<WeekPlanView>("track");
  // A member has no planning view.
  const shownView: WeekPlanView = !canEdit && view === "plan" ? "track" : view;
  // Days the user opened or closed by hand; the others follow the default (isOpen).
  const [openDays, setOpenDays] = useState<Record<string, boolean>>({});
  // Today starts in quick-entry mode: logging it is what the tab is opened for.
  const [editingDays, setEditingDays] = useState<Record<string, boolean>>({ [today]: true });
  const [sheetId, setSheetId] = useState<string | null>(null);
  const [carryExcluded, setCarryExcluded] = useState<Set<string>>(() => new Set());
  const [carrying, setCarrying] = useState(false);
  const [printVariant, setPrintVariant] = useState<PrintVariant | null>(null);
  const [pendingDelete, setPendingDelete] = useState<WeekPlanItem | null>(null);
  const [sundayPrefs, setSundayPrefs] = useState(() => readSundayPrefs(projectId));

  const onSaveError = useCallback(
    (err: unknown) => {
      toast.error(rateLimitErrorMessage(err, tCommon) ?? t("errors.saveFailed"));
    },
    [t, tCommon],
  );
  const data = useWeekPlan({ projectId, weekStart, today, fullView, workers, onSaveError });
  const { items, editItem, commitItem, addItem, removeItem } = data;

  // ---- The week shown and the weeks around it ----

  const hasSunday = useCallback(
    (week: string) => sundayPrefs[week] ?? items.some((item) => item.date === sundayOf(week)),
    [sundayPrefs, items],
  );
  const sunday = hasSunday(weekStart);
  const days = useMemo(() => weekDays(weekStart, sunday), [weekStart, sunday]);
  const weekNumber = isoWeekNumber(weekStart);
  const previousWeek = addDaysToDayKey(weekStart, -7);
  const nextWeek = addDaysToDayKey(weekStart, 7);
  const nextDays = weekDays(nextWeek, hasSunday(nextWeek));

  const byDay = useMemo(() => groupByDay(items, days), [items, days]);
  const itemsById = useMemo(() => new Map(items.map((item) => [item.id, item])), [items]);
  const carried = useMemo(() => carriedTargets(items), [items]);
  const unfinished = useMemo(() => unfinishedItems(items, days), [items, days]);
  const previousUnfinished = unfinishedItems(items, weekDays(previousWeek, hasSunday(previousWeek)));
  const movedCount = days.reduce((sum, day) => sum + byDay[day].filter((item) => carried.has(item.id)).length, 0);
  const nextPlanned = groupByDay(items, nextDays);

  const context = useMemo<WeekPlanContextValue>(
    () => ({
      today,
      canEdit,
      weekStart,
      weekNumber,
      days,
      byDay,
      carriedFromWeek: (item) => {
        const source = item.carried_from ? itemsById.get(item.carried_from) : undefined;
        return source ? isoWeekNumber(source.date) : null;
      },
      movedToWeek: (item) => {
        const target = carried.get(item.id);
        return target ? isoWeekNumber(target.date) : null;
      },
      attendance: data.attendance,
      workersById: data.workersById,
      editItem,
      commitItem,
      addItem,
      removeItem,
      openSheet: setSheetId,
    }),
    [
      today,
      canEdit,
      weekStart,
      weekNumber,
      days,
      byDay,
      itemsById,
      carried,
      data.attendance,
      data.workersById,
      editItem,
      commitItem,
      addItem,
      removeItem,
      setSheetId,
    ],
  );

  const dayLabel = (day: string) => `${t(`dow.long.${dowKey(day)}`)} ${formatDayMonth(day)}`;
  const scrollToTop = () => requestAnimationFrame(() => rootRef.current?.scrollIntoView({ block: "start" }));

  // ---- Week and view ----

  const goToWeek = (week: string) => {
    // What was typed in the week being left is saved before its lines go away.
    void data.flush();
    setSheetId(null);
    setPrintVariant(null);
    setWeekStart(week);
  };

  // ---- Days: open / close, quick entry ----

  const isOpen = (day: string) => {
    if (day in openDays) return openDays[day];
    if (wide) return true;
    // On a phone this week shows today open and the rest closed; another week shows all.
    return weekStart !== thisWeek || day === today;
  };
  const toggleAll = (open: boolean, skip: string | null) => {
    setOpenDays((prev) => ({ ...prev, ...Object.fromEntries(days.filter((day) => day !== skip).map((day) => [day, open])) }));
  };
  const goToDay = (day: string) => {
    setOpenDays((prev) => ({ ...prev, [day]: true }));
    requestAnimationFrame(() =>
      document.getElementById(`wp-day-${day}`)?.scrollIntoView({ behavior: "smooth", block: "start" }),
    );
  };
  const toggleEdit = (day: string) => {
    const editing = !editingDays[day];
    setEditingDays((prev) => ({ ...prev, [day]: editing }));
    setOpenDays((prev) => ({ ...prev, [day]: true }));
    if (!editing) void data.flush().then(() => toast.success(t("day.saved", { day: dayLabel(day) })));
  };

  // ---- Carry unfinished jobs over (only the ticked ones, only when asked) ----

  const toggleCarry = (id: string, selected: boolean) => {
    setCarryExcluded((prev) => {
      const next = new Set(prev);
      if (selected) next.delete(id);
      else next.add(id);
      return next;
    });
  };
  const carry = async (sources: WeekPlanItem[], targetWeek: string) => {
    const picked = sources.filter((item) => !carryExcluded.has(item.id));
    if (picked.length === 0 || carrying) return;
    setCarrying(true);
    const count = await data.carryItems(picked, targetWeek);
    setCarrying(false);
    if (count === 0) return;
    const day = dayLabel(targetWeek);
    const week = isoWeekNumber(targetWeek);
    if (targetWeek === weekStart) {
      toast.success(t("toast.carriedHere", { count, day }));
      return;
    }
    toast.success(t("toast.carriedNext", { count, day, week }), {
      duration: 6000,
      action: {
        label: t("toast.viewWeek", { week }),
        onClick: () => {
          goToWeek(targetWeek);
          setView("plan");
          scrollToTop();
        },
      },
    });
  };

  // ---- Planning ----

  const duplicate = async (item: WeekPlanItem) => {
    const next = days[days.indexOf(item.date) + 1];
    if (!next) {
      toast(t("toast.lastDay"));
      return;
    }
    const created = await addItem({ date: next, planned: item.planned, unplanned: item.unplanned, worker_ids: item.worker_ids });
    if (created) toast.success(t("toast.repeated", { day: dayLabel(next) }));
  };
  const deleteNow = async (item: WeekPlanItem) => {
    if (sheetId === item.id) setSheetId(null);
    if (await removeItem(item.id)) toast.success(t("toast.deleted", { task: plannedLabel(item) }));
  };
  // A job with something logged on it is not deleted on one tap.
  const askDelete = (item: WeekPlanItem) => {
    if (item.status !== "planned" || item.actual) setPendingDelete(item);
    else void deleteNow(item);
  };
  const savePlan = async () => {
    await data.flush();
    toast.success(t("toast.planSaved", { week: weekNumber }));
  };
  const changeSunday = (on: boolean) => {
    const next = { ...sundayPrefs, [weekStart]: on };
    setSundayPrefs(next);
    writeSundayPrefs(projectId, next);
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

  const sheetItem = sheetId ? (itemsById.get(sheetId) ?? null) : null;

  return (
    <WeekPlanProvider value={context}>
      <Tabs
        ref={rootRef}
        value={shownView}
        onValueChange={(next) => setView(next as WeekPlanView)}
        className={styles.scope}
        data-testid="week-plan"
      >
        <WeekToolbar
          isThisWeek={weekStart === thisWeek}
          onShiftWeek={(direction) => goToWeek(addDaysToDayKey(weekStart, 7 * direction))}
          onThisWeek={() => goToWeek(thisWeek)}
          onPrint={print}
        />
        <TabsContent value={shownView} className={styles.view}>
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
          ) : shownView === "track" ? (
            <TrackView
              wide={wide}
              isOpen={isOpen}
              isEditing={(day) => Boolean(editingDays[day])}
              onToggleDay={(day) => setOpenDays((prev) => ({ ...prev, [day]: !isOpen(day) }))}
              onToggleAll={toggleAll}
              onToggleEdit={toggleEdit}
              onGoToDay={goToDay}
              unfinished={unfinished}
              movedCount={movedCount}
              carryExcluded={carryExcluded}
              onCarryToggle={toggleCarry}
              onCarry={() => void carry(unfinished, nextWeek)}
              carrying={carrying}
              nextWeek={{
                weekStart: nextWeek,
                weekNumber: isoWeekNumber(nextWeek),
                days: nextDays,
                planned: nextDays.reduce((sum, day) => sum + nextPlanned[day].length, 0),
              }}
              onPlanNextWeek={() => {
                goToWeek(nextWeek);
                setView("plan");
                scrollToTop();
              }}
              onEditPlan={() => {
                setView("plan");
                scrollToTop();
              }}
            />
          ) : shownView === "plan" ? (
            <PlanView
              saving={data.saving}
              onSave={() => void savePlan()}
              sunday={sunday}
              onSundayChange={changeSunday}
              previousUnfinished={previousUnfinished}
              previousWeekNumber={isoWeekNumber(previousWeek)}
              carryExcluded={carryExcluded}
              onCarryToggle={toggleCarry}
              onCarry={() => void carry(previousUnfinished, weekStart)}
              carrying={carrying}
              onDuplicate={(item) => void duplicate(item)}
              onDelete={askDelete}
            />
          ) : (
            <PrintView {...sheet} onVariantChange={setPrintVariant} onPrint={print} />
          )}
        </TabsContent>
      </Tabs>

      <ItemSheet item={sheetItem} roster={data.roster} onClose={() => setSheetId(null)} onDelete={askDelete} />
      <ConfirmDeleteDialog
        open={pendingDelete !== null}
        title={t("sheet.confirmDelete")}
        description={pendingDelete ? plannedLabel(pendingDelete) : undefined}
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (pendingDelete) void deleteNow(pendingDelete);
          setPendingDelete(null);
        }}
      />
      {data.status === "ready" && <PrintRoot {...sheet} />}
    </WeekPlanProvider>
  );
}
