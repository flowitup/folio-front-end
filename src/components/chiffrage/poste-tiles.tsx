"use client";

/**
 * Overview of the budget as a grid of section tiles: a progress ring (spend
 * against the estimate), the estimate, how many items are bought and the gap.
 * Opening a tile shows that section's items. Colours are derived from the
 * section's position so a section keeps its colour while it exists.
 */

import { useTranslations } from "next-intl";
import {
  DndContext,
  DragOverlay,
  MouseSensor,
  TouchSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { SortableContext, rectSortingStrategy, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useState } from "react";
import { GripHorizontal, Layers } from "lucide-react";

import { money } from "@/components/chiffrage/format";
import type { ChiffragePoste, PosteStatus } from "@/lib/api/chiffrage";

export const STATUS_ORDER: PosteStatus[] = ["doing", "wait", "todo", "done"];
export const STATUS_COLOR: Record<PosteStatus, string> = {
  doing: "#e8a317",
  wait: "#5b5bd6",
  todo: "#8d8d86",
  done: "#178a55",
};
export const STATUS_KEY = {
  doing: "statusDoing",
  wait: "statusWait",
  todo: "statusTodo",
  done: "statusDone",
} as const;

export const POSTE_COLORS = [
  "#0b8fd6",
  "#f76b15",
  "#30a46c",
  "#8e4ec6",
  "#d6409f",
  "#0f9d8a",
  "#e8a317",
  "#5b5bd6",
  "#a07553",
  "#e5484d",
];

/**
 * One colour per section, assigned by id order rather than display order so
 * reordering or moving a tile between groups never recolours it.
 */
export function posteColors(postes: { id: string }[]): Map<string, string> {
  return new Map(
    [...postes]
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
      .map((p, i) => [p.id, POSTE_COLORS[i % POSTE_COLORS.length]]),
  );
}

/** Spend minus estimate over the bought items of a section. */
export function posteGap(p: ChiffragePoste): number {
  const gap = p.articles
    .filter((a) => a.purchased && a.actual_ttc != null)
    .reduce((s, a) => s + ((a.actual_ttc ?? 0) - a.total_ttc), 0);
  return Math.round(gap * 100) / 100;
}

interface Props {
  postes: ChiffragePoste[];
  canManage: boolean;
  onOpen: (posteId: string) => void;
  /** Drop a tile on a group (overId null) or on another tile. */
  onMove: (posteId: string, status: PosteStatus, overId: string | null) => void;
}

const ZONE = "zone:";

function TileFace({
  poste: p,
  color,
  onOpen,
}: {
  poste: ChiffragePoste;
  color: string;
  onOpen: () => void;
}) {
  const t = useTranslations("chiffrage");
  const pct = p.subtotal_ttc > 0 ? Math.round((100 * p.actual_ttc) / p.subtotal_ttc) : 0;
  const gap = posteGap(p);
  const over = p.purchased_count > 0 && gap > 0;
  const ring = over ? "#d92d3a" : color;
  return (
    <button
      type="button"
      onClick={onOpen}
      data-testid="poste-tile"
      className="grid w-full grid-cols-[minmax(0,1fr)_auto] content-start gap-2 rounded-2xl p-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
    >
      <span
        className="grid h-10 w-10 place-items-center rounded-xl text-white"
        style={{ background: color }}
        aria-hidden="true"
      >
        <Layers className="h-5 w-5" />
      </span>
      <span
        className="grid h-11 w-11 place-items-center rounded-full text-[11px] font-extrabold tabular-nums"
        style={{
          background: `conic-gradient(${ring} ${Math.min(100, pct)}%, color-mix(in srgb, ${color} 18%, var(--card)) 0)`,
        }}
        aria-label={`${pct}%`}
      >
        <span
          className="grid h-8 w-8 place-items-center rounded-full"
          style={{ background: `color-mix(in srgb, ${color} 9%, var(--card))` }}
        >
          {pct}%
        </span>
      </span>
      <span className="col-span-2 line-clamp-2 text-base font-extrabold leading-tight">{p.name}</span>
      <span className="col-span-2 text-2xl font-extrabold leading-none tabular-nums">{money(p.subtotal_ttc)}</span>
      <span className="col-span-2 flex flex-wrap justify-between gap-x-2 text-xs text-muted-foreground">
        <span>
          {p.articles.length > 0
            ? t("boughtOf", { done: p.purchased_count, total: p.articles.length })
            : t("noArticlesShort")}
        </span>
        {p.purchased_count > 0 ? (
          <em className={`font-extrabold not-italic tabular-nums ${over ? "text-[var(--negative-ink)]" : "text-[var(--positive-ink)]"}`}>
            {gap > 0 ? "+" : ""}
            {money(gap)}
          </em>
        ) : null}
      </span>
      {p.status !== "todo" || p.progress_note ? (
        <span className="col-span-2 flex items-start gap-1.5 text-xs leading-snug">
          <b
            className="shrink-0 rounded-md px-2 py-px text-[11px] font-extrabold text-white"
            style={{ background: STATUS_COLOR[p.status] }}
          >
            {t(STATUS_KEY[p.status])}
          </b>
          {p.progress_note ? (
            <span className="line-clamp-2 text-muted-foreground">{p.progress_note}</span>
          ) : null}
        </span>
      ) : null}
    </button>
  );
}

function tileStyle(color: string): React.CSSProperties {
  return {
    background: `color-mix(in srgb, ${color} 9%, var(--card))`,
    borderColor: `color-mix(in srgb, ${color} 22%, var(--border))`,
  };
}

function Tile({
  poste,
  color,
  canManage,
  onOpen,
}: {
  poste: ChiffragePoste;
  color: string;
  canManage: boolean;
  onOpen: () => void;
}) {
  const t = useTranslations("chiffrage");
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: poste.id, disabled: !canManage });
  return (
    <div
      ref={setNodeRef}
      style={{
        ...tileStyle(color),
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.35 : 1,
      }}
      className="relative rounded-2xl border"
    >
      {canManage ? (
        <button
          type="button"
          ref={setActivatorNodeRef}
          {...attributes}
          {...listeners}
          aria-label={t("dragSection", { name: poste.name })}
          title={t("dragSection", { name: poste.name })}
          className="absolute left-1/2 top-2 grid h-7 w-11 -translate-x-1/2 cursor-grab touch-none place-items-center rounded-lg text-muted-foreground opacity-70 hover:opacity-100"
          style={{ background: `color-mix(in srgb, ${color} 14%, var(--card))` }}
        >
          <GripHorizontal className="h-4 w-4" />
        </button>
      ) : null}
      <TileFace poste={poste} color={color} onOpen={onOpen} />
    </div>
  );
}

function Group({
  status,
  children,
  count,
  amount,
  empty,
}: {
  status: PosteStatus;
  children: React.ReactNode;
  count: number;
  amount: number;
  empty: boolean;
}) {
  const t = useTranslations("chiffrage");
  const { setNodeRef, isOver } = useDroppable({ id: ZONE + status });
  return (
    <section data-testid={`poste-group-${status}`}>
      <h2 className="mb-2 flex items-center gap-2 text-lg font-extrabold">
        <span className="h-3 w-3 rounded-full" style={{ background: STATUS_COLOR[status] }} />
        {t(STATUS_KEY[status])}
        <span className="text-sm font-semibold text-muted-foreground">
          {t("groupCount", { count, amount: money(amount) })}
        </span>
      </h2>
      <div
        ref={setNodeRef}
        className="grid min-h-16 grid-cols-2 gap-3 rounded-2xl md:grid-cols-3 xl:grid-cols-4"
        style={isOver ? { outline: "3px solid var(--primary)", outlineOffset: 2 } : undefined}
      >
        {children}
        {empty ? (
          <p
            className="col-span-full grid min-h-16 place-items-center rounded-2xl border-2 border-dashed text-sm font-semibold text-muted-foreground"
            style={{ borderColor: STATUS_COLOR[status] }}
          >
            {t("dropHere")}
          </p>
        ) : null}
      </div>
    </section>
  );
}

export function PosteTiles({ postes, canManage, onOpen, onMove }: Props) {
  const colors = posteColors(postes);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 5 } }),
  );
  const [activeId, setActiveId] = useState<string | null>(null);
  const active = postes.find((p) => p.id === activeId) ?? null;

  const onDragEnd = (e: DragEndEvent) => {
    setActiveId(null);
    if (!e.over) return;
    const overId = String(e.over.id);
    const dragged = String(e.active.id);
    if (overId.startsWith(ZONE)) {
      onMove(dragged, overId.slice(ZONE.length) as PosteStatus, null);
      return;
    }
    const target = postes.find((p) => p.id === overId);
    if (target && target.id !== dragged) onMove(dragged, target.status, target.id);
  };

  return (
    <DndContext
      id="poste-tiles"
      sensors={sensors}
      collisionDetection={closestCorners}
      onDragStart={(e) => setActiveId(String(e.active.id))}
      onDragCancel={() => setActiveId(null)}
      onDragEnd={onDragEnd}
    >
      <div className="space-y-6" data-testid="poste-tiles">
        {STATUS_ORDER.map((status) => {
          const inGroup = postes.filter((p) => p.status === status);
          return (
            <Group
              key={status}
              status={status}
              count={inGroup.length}
              amount={inGroup.reduce((s, p) => s + p.subtotal_ttc, 0)}
              empty={inGroup.length === 0 && (canManage || false)}
            >
              <SortableContext items={inGroup.map((p) => p.id)} strategy={rectSortingStrategy}>
                {inGroup.map((p) => (
                  <Tile
                    key={p.id}
                    poste={p}
                    color={colors.get(p.id) ?? POSTE_COLORS[0]}
                    canManage={canManage}
                    onOpen={() => onOpen(p.id)}
                  />
                ))}
              </SortableContext>
            </Group>
          );
        })}
      </div>
      <DragOverlay>
        {active ? (
          <div
            className="rounded-2xl border shadow-xl"
            style={tileStyle(colors.get(active.id) ?? POSTE_COLORS[0])}
          >
            <TileFace
              poste={active}
              color={colors.get(active.id) ?? POSTE_COLORS[0]}
              onOpen={() => undefined}
            />
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
