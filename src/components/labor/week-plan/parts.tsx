"use client";

/**
 * Small shared pieces of the weekly plan: result and reason marks, the
 * result switch, the reason chips, worker chips, and the text field that
 * saves while typing.
 */

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import {
  Check,
  CircleDashed,
  CircleHelp,
  CloudRain,
  Contrast,
  Hourglass,
  Package,
  Ruler,
  UserX,
  X,
  type LucideIcon,
} from "lucide-react";

import { cn } from "@/lib/utils";
import { isoWeekday } from "@/lib/labor/week-plan";
import { WEEK_PLAN_REASONS } from "@/types/labor-week-plan";
import type { WeekPlanItem, WeekPlanReason, WeekPlanStatus } from "@/types/labor-week-plan";
import type { PlanWorker } from "./use-week-plan";
import styles from "./week-plan.module.css";

// ---- Days ----

const DOW_KEYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;

/** Message key of a day's weekday, under `labor.weekPlan.dow.long` / `.short`. */
export function dowKey(day: string): (typeof DOW_KEYS)[number] {
  return DOW_KEYS[isoWeekday(day) - 1];
}

// ---- Result ----

/** The key a status is shown under: "planned" reads as "not logged yet". */
export type StatusKey = "done" | "partial" | "skipped" | "todo";

export function statusKey(status: WeekPlanStatus): StatusKey {
  return status === "planned" ? "todo" : status;
}

export const STATUS_ICON: Record<StatusKey, LucideIcon> = {
  done: Check,
  partial: Contrast,
  skipped: X,
  todo: CircleDashed,
};

const STATUS_STAMP: Record<StatusKey, string> = {
  done: "positive",
  partial: "warning",
  skipped: "negative",
  todo: styles.stampMuted,
};

export function StatusStamp({ status }: { status: WeekPlanStatus }) {
  const t = useTranslations("labor.weekPlan.status");
  const key = statusKey(status);
  const Icon = STATUS_ICON[key];
  return (
    <span className={cn("stamp", styles.stamp, STATUS_STAMP[key])}>
      <Icon size={12} aria-hidden />
      {t(key)}
    </span>
  );
}

const RESULTS = ["done", "partial", "skipped"] as const;
const RESULT_CLASS = { done: styles.bDone, partial: styles.bPartial, skipped: styles.bSkipped } as const;

/** Done / partial / not done. Pressing the chosen one again clears the result. */
export function StatusSeg({
  status,
  onChange,
}: {
  status: WeekPlanStatus;
  onChange: (status: WeekPlanStatus) => void;
}) {
  const t = useTranslations("labor.weekPlan.status");
  return (
    <div className={styles.stseg} role="group" aria-label={t("group")}>
      {RESULTS.map((result) => {
        const Icon = STATUS_ICON[result];
        const pressed = status === result;
        return (
          <button
            key={result}
            type="button"
            className={RESULT_CLASS[result]}
            aria-pressed={pressed}
            onClick={() => onChange(pressed ? "planned" : result)}
          >
            <Icon size={14} aria-hidden />
            {t(result)}
          </button>
        );
      })}
    </div>
  );
}

// ---- Reasons ----

export const REASON_ICON: Record<WeekPlanReason, LucideIcon> = {
  materials: Package,
  weather: CloudRain,
  labor: UserX,
  drawings: Ruler,
  client: Hourglass,
  other: CircleHelp,
};

export function ReasonStamp({ item }: { item: Pick<WeekPlanItem, "status" | "reason_code"> }) {
  const t = useTranslations("labor.weekPlan.reason");
  if (!item.reason_code) return null;
  const Icon = REASON_ICON[item.reason_code];
  return (
    <span className={cn("stamp", styles.stamp, item.status === "skipped" ? "negative" : "warning")}>
      <Icon size={12} aria-hidden />
      {t(item.reason_code)}
    </span>
  );
}

/** One reason at most. Pressing the chosen one again clears it. */
export function ReasonChips({
  reason,
  disabled = false,
  onChange,
}: {
  reason: WeekPlanReason | null;
  disabled?: boolean;
  onChange: (reason: WeekPlanReason | null) => void;
}) {
  const t = useTranslations("labor.weekPlan.reason");
  return (
    <div className={styles.rsChips} role="group" aria-label={t("group")}>
      {WEEK_PLAN_REASONS.map((code) => {
        const Icon = REASON_ICON[code];
        const pressed = reason === code;
        return (
          <button
            key={code}
            type="button"
            className={styles.chip}
            aria-pressed={pressed}
            disabled={disabled}
            onClick={() => onChange(pressed ? null : code)}
          >
            <Icon size={14} aria-hidden />
            {t(code)}
          </button>
        );
      })}
    </div>
  );
}

// ---- Workers ----

/**
 * The workers of a job as overlapping chips. A worker whose name the viewer
 * cannot read (a member sees only today's crew) counts in "+N", never as an id.
 */
export function WorkerAvatars({
  ids,
  workersById,
  max = 3,
}: {
  ids: string[];
  workersById: Map<string, PlanWorker>;
  max?: number;
}) {
  const t = useTranslations("labor.weekPlan.row");
  if (ids.length === 0) return null;
  const known = ids.map((id) => workersById.get(id)).filter((w): w is PlanWorker => Boolean(w));
  const shown = known.slice(0, max);
  const more = ids.length - shown.length;
  const label =
    known.length === ids.length
      ? t("crewAria", { names: known.map((w) => w.name).join(", ") })
      : t("crewCountAria", { count: ids.length });
  return (
    <span className={styles.avs} role="img" aria-label={label}>
      {shown.map((worker) => (
        <span
          key={worker.id}
          className={styles.av}
          style={{ "--c": worker.color } as React.CSSProperties}
          title={worker.name}
        >
          {worker.initials}
        </span>
      ))}
      {more > 0 && <span className={styles.avMore}>+{more}</span>}
    </span>
  );
}

// ---- Text that saves while typing ----

type DraftFieldProps = {
  /** The saved text. */
  value: string;
  /** Each keystroke that leaves a text worth saving. */
  onEdit: (value: string) => void;
  /** The field was left: save now. */
  onCommit?: () => void;
  /** An empty text is never sent; leaving the field empty brings the last text back. */
  required?: boolean;
  multiline?: boolean;
  onEnter?: () => void;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "onBlur" | "onFocus">;

/**
 * A text field bound to a saved value. While it has focus it shows what is
 * being typed; when it is left it shows the saved value again.
 */
export function DraftField({
  value,
  onEdit,
  onCommit,
  required = false,
  multiline = false,
  onEnter,
  className,
  ...rest
}: DraftFieldProps) {
  const [draft, setDraft] = useState<string | null>(null);
  // The text when the field got focus: what an emptied required field goes back to.
  const startRef = useRef(value);
  const shared = {
    className: cn(styles.input, className),
    value: draft ?? value,
    autoComplete: "off",
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      const next = event.target.value;
      setDraft(next);
      if (!required || next.trim()) onEdit(next);
    },
    onFocus: () => {
      startRef.current = value;
    },
    onBlur: () => {
      if (required && draft !== null && !draft.trim()) onEdit(startRef.current);
      setDraft(null);
      onCommit?.();
    },
  };
  if (multiline) {
    return <textarea {...(rest as unknown as React.TextareaHTMLAttributes<HTMLTextAreaElement>)} {...shared} />;
  }
  return (
    <input
      type="text"
      {...rest}
      {...shared}
      onKeyDown={(event) => {
        if (event.key === "Enter" && onEnter) {
          event.preventDefault();
          onEnter();
        }
      }}
    />
  );
}
