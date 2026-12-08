"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  DndContext,
  type Announcements,
  DragEndEvent,
  DragOverlay,
  DragStartEvent,
  MouseSensor,
  TouchSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ApiError } from "@/lib/api/http";
import { BacklogBar } from "@/components/planning/backlog-bar";
import { KanbanColumn } from "@/components/planning/kanban-column";
import { TaskCard } from "@/components/planning/task-card";
import { TaskDetailDrawer } from "@/components/planning/task-detail-drawer";
import { TaskCreateDialog } from "@/components/planning/task-create-dialog";
import { WeekView } from "@/components/planning/week-view";
import { fetchTasks, moveTask } from "@/lib/api/task-api";
import { fetchProjectUsers } from "@/lib/api/projects";
import { memberLabel } from "@/lib/auth/user-display";
import { weekOffsetFromParam } from "@/lib/planning/week";
import { pointerFirstCollision } from "@/lib/planning/collision";
import { dropNeighbours } from "@/lib/planning/drop";
import { taskErrorKey } from "@/lib/planning/task-error";
import { assigneeNamesWithFallback } from "@/lib/planning/assignee-names";
import { BOARD_COLUMNS } from "@/types/task";
import { useAuth } from "@/context/AuthContext";
import { useProject } from "@/context/ProjectContext";
import { can } from "@/lib/auth/permissions";
import type { Task, TaskAssignee, TaskStatus } from "@/types/task";
import type { ProjectUser } from "@/types/project";

type PlanningView = "board" | "week";

/** Create-dialog seed: which lane + (optional) pre-filled due date. */
interface CreateState {
  status: TaskStatus;
  dueDate: string | null;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface KanbanBoardProps {
  projectId: string;
}

/**
 * Top-level Kanban orchestrator: manages task list, DnD, drawer + create dialog.
 *
 * State sync rules:
 * - URL `?task=<id>` is the source of truth for the open drawer (deep-linkable).
 * - Drag-drop applies optimistic UI + fires API; on error, says why and
 *   quietly refetches the board.
 */
export function KanbanBoard({ projectId }: KanbanBoardProps) {
  const t = useTranslations("planning");
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  // Only a task UUID selects a task: `?task=` ends up in an API path.
  const taskParam = searchParams.get("task");
  const selectedTaskId = taskParam && UUID_RE.test(taskParam) ? taskParam : null;
  const view: PlanningView = searchParams.get("view") === "week" ? "week" : "board";
  const weekOffset = weekOffsetFromParam(searchParams.get("week"));

  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // The project whose tasks loaded last: a failed FIRST load leaves no board
  // to act on, so the error replaces it (a failed refresh keeps the board).
  const [loadedProjectId, setLoadedProjectId] = useState<string | null>(null);
  const [activeTask, setActiveTask] = useState<Task | null>(null);
  const [createState, setCreateState] = useState<CreateState | null>(null);
  const tMembers = useTranslations("members");
  // The project team; the cards and the assignee picker show their names.
  // Without the list the board still works, nameless.
  const [team, setTeam] = useState<ProjectUser[]>([]);
  // Only a team that actually loaded can say an assignee is not on it.
  const [assigneesLoaded, setAssigneesLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetchProjectUsers(projectId)
      .then(({ users }) => {
        if (cancelled) return;
        setTeam(users);
        setAssigneesLoaded(true);
      })
      .catch(() => {
        if (!cancelled) {
          setTeam([]);
          setAssigneesLoaded(false);
        }
      });
    return () => { cancelled = true; };
  }, [projectId]);

  // People a task can be assigned to. A worker gets the others' e-mail and
  // phone as null (D1): someone without a name reads by their role word, not
  // as an empty option nor as "outside the team".
  const assignees = useMemo<TaskAssignee[]>(
    () => team.map((u) => ({ id: u.id, name: memberLabel(u, (role) => tMembers(`roles.${role}`)) })),
    [team, tMembers]
  );

  const assigneeNames = useMemo(() => {
    const names = new Map(assignees.map((a) => [a.id, a.name]));
    return assigneesLoaded ? assigneeNamesWithFallback(names, t("assigneeOtherShort")) : names;
  }, [assignees, assigneesLoaded, t]);

  // Deleting a task needs project write access (members may edit, not delete).
  const { user } = useAuth();
  const { selectedProject } = useProject();
  const canDeleteTasks = can(
    "project:update",
    user?.permissions,
    selectedProject?.id === projectId ? selectedProject.my_permissions : undefined
  );

  const sensors = useSensors(
    // Slight activation distance prevents click-without-drag from being treated
    // as a drag — this lets `onClick` on the card still fire to open the drawer.
    useSensor(MouseSensor, { activationConstraint: { distance: 4 } }),
    // Touch: a short press picks the card up, so a plain swipe still scrolls
    // the board. (PointerSensor alone never activated on touch: the browser
    // claimed the gesture for scrolling and cancelled the pointer.)
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 5 } }),
    // Space picks a focused card up (and drops it); Enter is left to open
    // the task, as it does on the week view's chips.
    useSensor(KeyboardSensor, {
      keyboardCodes: { start: ["Space"], cancel: ["Escape"], end: ["Space", "Enter", "Tab"] },
    }),
  );

  const reload = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const data = await fetchTasks(projectId);
      setTasks(data);
      setLoadedProjectId(projectId);
      setError(null);
    } catch (err) {
      // 403/404: a project the caller cannot open (not on it, or another company's).
      const noAccess = err instanceof ApiError && (err.status === 403 || err.status === 404);
      setError(noAccess ? t("loadForbidden") : t("loadError"));
    } finally {
      if (!silent) setLoading(false);
    }
  }, [projectId, t]);

  useEffect(() => { reload(); }, [reload]);

  // Topbar "+ New task" hands off via ?new=1 — open the create dialog and
  // strip the param so refresh / back-button doesn't re-open it.
  useEffect(() => {
    if (searchParams.get("new") !== "1") return;
    // The dialog's Status field shows (and lets the user change) the lane;
    // "À faire" puts it on the board, where the user expects to find it.
    setCreateState({ status: "todo", dueDate: null });
    const params = new URLSearchParams(searchParams.toString());
    params.delete("new");
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }, [searchParams, router, pathname]);

  // dnd-kit's built-in screen-reader instructions and live announcements are
  // English; name the task and the lane in the app language instead.
  const dndAccessibility = useMemo(() => {
    const titleOf = (active: { data: { current?: Record<string, unknown> } }) =>
      (active.data.current?.task as Task | undefined)?.title ?? "";
    const laneOf = (over: { data: { current?: Record<string, unknown> } } | null) => {
      const data = over?.data.current;
      const status =
        data?.type === "column" ? (data.status as TaskStatus) : (data?.task as Task | undefined)?.status;
      if (!status) return null;
      return status === "backlog" ? t("backlog") : t(`column.${status}`);
    };
    const announcements: Announcements = {
      onDragStart: ({ active }) => t("dnd.pickedUp", { title: titleOf(active) }),
      onDragOver: ({ active, over }) => {
        const target = laneOf(over);
        return target ? t("dnd.over", { title: titleOf(active), target }) : undefined;
      },
      onDragEnd: ({ active, over }) => {
        const target = laneOf(over);
        return target
          ? t("dnd.dropped", { title: titleOf(active), target })
          : t("dnd.cancelled", { title: titleOf(active) });
      },
      onDragCancel: ({ active }) => t("dnd.cancelled", { title: titleOf(active) }),
    };
    return { announcements, screenReaderInstructions: { draggable: t("dnd.instructions") } };
  }, [t]);

  // Silent variant for mutation-triggered refreshes — avoids whole-board
  // spinner flash after a card create / edit / delete.
  const silentReload = useCallback(() => reload(true), [reload]);

  // Group tasks by status (ordered by position).
  const tasksByStatus = useMemo(() => {
    const groups: Record<TaskStatus, Task[]> = {
      backlog: [], todo: [], in_progress: [], blocked: [], done: [],
    };
    for (const task of tasks) groups[task.status].push(task);
    for (const list of Object.values(groups)) list.sort((a, b) => a.position - b.position);
    return groups;
  }, [tasks]);

  const setSelected = (id: string | null) => {
    const params = new URLSearchParams(searchParams.toString());
    if (id) params.set("task", id);
    else params.delete("task");
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };

  const setView = (next: PlanningView) => {
    const params = new URLSearchParams(searchParams.toString());
    if (next === "week") params.set("view", "week");
    else {
      params.delete("view");
      params.delete("week"); // week offset is meaningless on the board
    }
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };

  const setWeekOffset = (n: number) => {
    const params = new URLSearchParams(searchParams.toString());
    if (n === 0) params.delete("week");
    else params.set("week", String(n));
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };

  const onDragStart = (event: DragStartEvent) => {
    const t = event.active.data.current?.task as Task | undefined;
    if (t) setActiveTask(t);
  };

  const onDragEnd = async (event: DragEndEvent) => {
    setActiveTask(null);
    const { active, over } = event;
    if (!over) return;

    const draggedTask = active.data.current?.task as Task | undefined;
    if (!draggedTask) return;

    // Determine drop target + compute the neighbours that bracket the new
    // position. We send BOTH `before_id` (card immediately above the drop) and
    // `after_id` (card immediately below) so the backend can sandwich the new
    // position between them deterministically — not just nudge by POSITION_STEP.
    let targetStatus: TaskStatus | null = null;
    let beforeId: string | undefined;
    let afterId: string | undefined;

    const overData = over.data.current;
    if (overData?.type === "column") {
      // Dropped onto empty column space — append to end (no neighbours).
      targetStatus = overData.status as TaskStatus;
    } else if (overData?.type === "task") {
      const overTask = overData.task as Task;
      targetStatus = overTask.status;
      // Neighbours in the column the user is dropping into, where the
      // sortable preview showed the card.
      ({ beforeId, afterId } = dropNeighbours(tasksByStatus[targetStatus], draggedTask, overTask));
    } else {
      return;
    }

    // No-op when dropping on the same task.
    if (targetStatus === draggedTask.status && active.id === over.id) return;

    // Optimistic update: move the task in local state immediately so the user
    // sees the drop land. We DO NOT snapshot+rollback on error: concurrent
    // drags would interleave snapshots and lose changes. Instead, on any
    // failure we reload authoritative state from the server.
    setTasks((curr) =>
      curr.map((tk) => (tk.id === draggedTask.id ? { ...tk, status: targetStatus! } : tk))
    );

    try {
      const updated = await moveTask(draggedTask.id, {
        status: targetStatus,
        before_id: beforeId,
        after_id: afterId,
      });
      // Sync with server-truth (position is now correct).
      setTasks((curr) => curr.map((tk) => (tk.id === updated.id ? updated : tk)));
    } catch (err) {
      // Say why the card is going back (or away, when it was deleted), then
      // redraw from the server without blanking the board.
      toast.error(t(`errors.${taskErrorKey(err, "save")}`));
      void reload(true);
    }
  };

  if (loading) {
    return (
      <div className="folio-card flex items-center justify-center p-12">
        <Loader2 size={20} className="animate-spin" style={{ color: "var(--muted)" }} />
      </div>
    );
  }

  if (error && loadedProjectId !== projectId) {
    return (
      <Alert variant="destructive">
        <AlertDescription>{error}</AlertDescription>
      </Alert>
    );
  }

  const totalCount = tasks.length;

  return (
    <div className="space-y-4">
      {/* Header: Board|Week toggle + task count. */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-0.5 rounded-[8px] p-0.5" style={{ background: "var(--paper-2)", border: "1px solid var(--line)" }}>
          {(["board", "week"] as const).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setView(v)}
              aria-pressed={view === v}
              className="rounded-[6px] px-2.5 py-1 text-[12px] font-medium transition-colors"
              style={
                view === v
                  ? { background: "var(--paper)", color: "var(--ink)", boxShadow: "0 1px 2px rgba(0,0,0,0.05)" }
                  : { background: "transparent", color: "var(--muted)" }
              }
            >
              {t(`view.${v}`)}
            </button>
          ))}
        </div>
        <span className="num text-[11.5px]" style={{ color: "var(--muted)" }}>
          {t("taskCount", { n: totalCount })}
        </span>
      </div>

      {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}

      {view === "board" ? (
        <DndContext
          sensors={sensors}
          collisionDetection={pointerFirstCollision}
          accessibility={dndAccessibility}
          onDragStart={onDragStart}
          onDragEnd={onDragEnd}
        >
          {/* Backlog row across the top */}
          <BacklogBar
            tasks={tasksByStatus.backlog}
            assigneeNames={assigneeNames}
            onAdd={() => setCreateState({ status: "backlog", dueDate: null })}
            onTaskClick={(t) => setSelected(t.id)}
          />

          {/* 4 columns */}
          <div className="flex gap-3 overflow-x-auto pb-2">
            {BOARD_COLUMNS.map((status) => (
              <KanbanColumn
                key={status}
                status={status}
                title={t(`column.${status}`)}
                tasks={tasksByStatus[status]}
                assigneeNames={assigneeNames}
                onAdd={() => setCreateState({ status, dueDate: null })}
                onTaskClick={(t) => setSelected(t.id)}
              />
            ))}
          </div>

          {/* Drag overlay — floating card while dragging. Portaled to <body>:
              inside the app's zoomed (--app-zoom) content and the page's transformed
              .fade-up wrapper, its position:fixed viewport coordinates would
              be rescaled/re-anchored and the card would drift away from the
              pointer. The inner zoom keeps it the size of the zoomed board.
              The board only renders client-side (after the task fetch). */}
          {typeof document !== "undefined" &&
            createPortal(
              <DragOverlay>
                {activeTask && (
                  <div className="app-zoom">
                    <TaskCard
                      task={activeTask}
                      assigneeName={activeTask.assignee_id ? assigneeNames.get(activeTask.assignee_id) : null}
                      onClick={() => {}}
                    />
                  </div>
                )}
              </DragOverlay>,
              document.body,
            )}
        </DndContext>
      ) : (
        <WeekView
          tasks={tasks}
          assigneeNames={assigneeNames}
          weekOffset={weekOffset}
          onWeekOffsetChange={setWeekOffset}
          onTaskClick={(t) => setSelected(t.id)}
          // Per-day "+" lands the task on that day, in the actionable "todo" lane.
          // Empty string (Unscheduled "+") → no due date.
          onAddForDate={(dateKey) => setCreateState({ status: "todo", dueDate: dateKey || null })}
        />
      )}

      {/* Detail drawer (right slide-in) — shared by both views */}
      <TaskDetailDrawer
        taskId={selectedTaskId}
        seed={tasks.find((t) => t.id === selectedTaskId) ?? null}
        onClose={() => setSelected(null)}
        onMutated={silentReload}
        canDelete={canDeleteTasks}
        assignees={assignees}
      />

      {/* Create dialog — shared by both views */}
      <TaskCreateDialog
        open={createState !== null}
        projectId={projectId}
        defaultStatus={createState?.status ?? "backlog"}
        defaultDueDate={createState?.dueDate ?? null}
        assignees={assignees}
        onOpenChange={(open) => { if (!open) setCreateState(null); }}
        onCreated={silentReload}
      />
    </div>
  );
}
