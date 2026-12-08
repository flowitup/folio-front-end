"use client";

/**
 * WorkerTile — single selectable tile in the LogDayDialog tile grid
 * (Phase 3b).
 *
 * Visual states:
 *   - unchecked, unlocked: name + colored dot, neutral border
 *   - unchecked, locked (already logged this date): muted, "already
 *     logged" badge, click no-op
 *   - checked: filled background + primary border + reveals shift
 *     dropdown
 *
 * Uses the same workerColor helper as the calendar cell chips (role
 * colour first, then the person's hash colour), so a given worker's
 * color is identical across the dialog tile, the calendar chip, and the
 * worker list — recognition reinforced everywhere. The colour is a dot
 * beside the whole name (no initials avatar: J1-014, J2-021).
 *
 * Pure presentational. Parent (LogDayDialog, cook 3c) owns the
 * checked/shift_type/expanded state and supplies callbacks.
 *
 * Plan: 260512-2341-labor-calendar-and-bulk-log → phase-03 (3b).
 */

import { AlertTriangle, ChevronDown, ChevronUp } from "lucide-react";
import { useTranslations } from "next-intl";

import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { workerColor } from "@/lib/utils/person-color";
import type { ConflictGroup, ShiftType, Worker } from "@/types/labor";
import { MAX_DAILY_AMOUNT } from "@/lib/numeric-bounds";
import { MoneyInput } from "./money-input";
import { NOTE_MAX_LENGTH } from "./edit-attendance-dialog";

interface WorkerTileProps {
  worker: Worker;
  checked: boolean;
  shiftType: ShiftType;
  /** Set on tiles whose worker is already logged for the target date. */
  locked?: boolean;
  /** Expanded reveals override / note / supplement controls. */
  expanded?: boolean;
  /** Optional amount-override (EUR). Empty = use default rate. */
  amountOverride?: number;
  /** Optional supplement hours (0-12). */
  supplementHours?: number;
  /** Optional note. */
  note?: string;
  /** Phase 4: cross-project conflict group; renders ⚠ badge + tooltip. */
  conflict?: ConflictGroup;
  onToggle: (next: boolean) => void;
  onShiftChange: (next: ShiftType) => void;
  onToggleExpanded?: () => void;
  onAmountOverrideChange?: (next: number | undefined) => void;
  onSupplementHoursChange?: (next: number) => void;
  onNoteChange?: (next: string) => void;
}

export function WorkerTile({
  worker,
  checked,
  shiftType,
  locked = false,
  expanded = false,
  amountOverride,
  supplementHours,
  note,
  conflict,
  onToggle,
  onShiftChange,
  onToggleExpanded,
  onAmountOverrideChange,
  onSupplementHoursChange,
  onNoteChange,
}: WorkerTileProps) {
  const t = useTranslations("labor");
  const tTile = useTranslations("labor.logDayDialog.tile");
  const displayName = worker.person_name ?? worker.name;
  const shiftLabels: Record<ShiftType, string> = {
    full: t("shiftFull"),
    half: t("shiftHalf"),
    overtime: t("shiftOvertime"),
  };

  return (
    <div
      className={cn(
        "flex flex-col gap-2 rounded-md border p-3 transition",
        checked
          ? "border-primary/60 bg-primary/5"
          : "border-border bg-background hover:border-primary/40",
        locked && "cursor-not-allowed opacity-60 hover:border-border",
      )}
    >
      <button
        type="button"
        onClick={() => !locked && onToggle(!checked)}
        disabled={locked}
        className={cn(
          "flex items-center justify-between gap-2 text-left",
          "focus:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        )}
        aria-pressed={checked}
        aria-disabled={locked}
      >
        <div className="flex items-center gap-2 min-w-0">
          {/* The worker's colour as a dot, the same colour as their calendar chip
              (role colour first). No initials in white on a bright fill: they were
              10 px at 2.5 to 3.5:1 (J1-014); the whole name is beside it. */}
          <span
            className="inline-block size-2.5 shrink-0 rounded-full"
            style={{ backgroundColor: workerColor(worker) }}
            aria-hidden="true"
            data-testid={`worker-tile-dot-${worker.id}`}
          />
          {/* The whole name, on two lines when the tile is narrow (390 px): never cut (J2-021). */}
          <span
            className="min-w-0 text-sm font-medium [overflow-wrap:anywhere]"
            data-testid={`worker-tile-name-${worker.id}`}
          >
            {displayName}
          </span>
        </div>
        {locked && (
          <Badge variant="outline" className="text-step-1 shrink-0">
            {tTile("alreadyLogged")}
          </Badge>
        )}
        {!locked && conflict && (
          <span
            className="text-[var(--warning)] inline-flex items-center gap-1 text-step-1 shrink-0"
            title={conflict.entries
              .map((e) =>
                `${e.project_name}: ${e.shift_type ? shiftLabels[e.shift_type] : t("supplement.standaloneShiftLabel")}`,
              )
              .join(", ")}
            aria-label={tTile("conflictBadge")}
          >
            <AlertTriangle className="h-3 w-3" />
            <span className="font-medium uppercase">
              {tTile("conflictBadge")}
            </span>
          </span>
        )}
        {checked && !locked && (
          <span className="text-primary text-xs font-semibold" aria-hidden="true">
            ✓
          </span>
        )}
      </button>

      {checked && !locked && (
        <div className="flex items-center gap-2">
          <Select
            value={shiftType}
            onValueChange={(v) => onShiftChange(v as ShiftType)}
          >
            <SelectTrigger className="h-8 flex-1">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(shiftLabels) as ShiftType[]).map((s) => (
                <SelectItem key={s} value={s}>
                  {shiftLabels[s]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {onToggleExpanded && (
            <button
              type="button"
              onClick={onToggleExpanded}
              className="text-muted-foreground hover:text-foreground inline-flex h-8 w-8 items-center justify-center rounded-md border"
              aria-label={expanded ? tTile("collapseOptions") : tTile("expandOptions")}
              aria-expanded={expanded}
            >
              {expanded ? (
                <ChevronUp className="h-4 w-4" />
              ) : (
                <ChevronDown className="h-4 w-4" />
              )}
            </button>
          )}
        </div>
      )}

      {checked && expanded && !locked && (
        <div className="space-y-2 border-t pt-2">
          {/* items-end: when one label takes two lines (French "Supplément (h)" at 12 px on screen, 390 px),
              the two inputs still stand on one line. */}
          <div className="grid grid-cols-2 items-end gap-2">
            <div className="space-y-1">
              <Label className="text-step-1" htmlFor={`override-${worker.id}`}>
                {tTile("overrideLabel")}
              </Label>
              <MoneyInput
                id={`override-${worker.id}`}
                value={amountOverride}
                onValueChange={(next) => onAmountOverrideChange?.(next)}
                placeholder={tTile("overridePlaceholder")}
                aria-invalid={
                  amountOverride !== undefined &&
                  (Number.isNaN(amountOverride) || amountOverride > MAX_DAILY_AMOUNT)
                    ? true
                    : undefined
                }
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-step-1" htmlFor={`supplement-${worker.id}`}>
                {tTile("supplementLabel")}
              </Label>
              <Input
                id={`supplement-${worker.id}`}
                type="number"
                min={0}
                max={12}
                step={1}
                inputMode="numeric"
                value={supplementHours ?? 0}
                onChange={(e) =>
                  onSupplementHoursChange?.(parseInt(e.target.value, 10) || 0)
                }
                className="h-8 text-xs"
              />
            </div>
          </div>
          <div className="space-y-1">
            <Label className="text-step-1" htmlFor={`note-${worker.id}`}>
              {tTile("noteLabel")}
            </Label>
            <Input
              id={`note-${worker.id}`}
              maxLength={NOTE_MAX_LENGTH}
              value={note ?? ""}
              onChange={(e) => onNoteChange?.(e.target.value)}
              placeholder={tTile("notePlaceholder")}
              className="h-8 text-xs"
            />
          </div>
        </div>
      )}
    </div>
  );
}
