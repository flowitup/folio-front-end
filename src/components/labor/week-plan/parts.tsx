"use client";

/**
 * Small shared pieces of the weekly plan: the rating mark, the group chip,
 * the star, the progress bar, the "late" label, the reason chips, worker
 * chips, and the fields that save while typing.
 */

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import {
  Ban,
  Check,
  CircleDashed,
  CircleHelp,
  CloudRain,
  Contrast,
  Hourglass,
  Package,
  Ruler,
  TriangleAlert,
  UserX,
  X,
  type LucideIcon,
} from "lucide-react";

import { cn } from "@/lib/utils";
import { formatQuantity } from "@/lib/utils/formatters";
import {
  delayInfo,
  groupColor,
  isDefaultGroup,
  isOverPlan,
  isoWeekday,
  parseQty,
  progressRatio,
  totalActual,
} from "@/lib/labor/week-plan";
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

// ---- Rating ----

export const STATUS_ICON: Record<WeekPlanStatus, LucideIcon> = {
  achieved: Check,
  acceptable: Contrast,
  not_achieved: X,
  skipped: Ban,
  unrated: CircleDashed,
};

const STATUS_STAMP: Record<WeekPlanStatus, string> = {
  achieved: "positive",
  acceptable: "warning",
  not_achieved: "negative",
  skipped: styles.stampMuted,
  unrated: styles.stampMuted,
};

/** The rating of a task as a mark: icon and words, never colour alone. */
export function StatusStamp({ status }: { status: WeekPlanStatus }) {
  const t = useTranslations("labor.weekPlan.status");
  const Icon = STATUS_ICON[status];
  return (
    <span className={cn("stamp", styles.stamp, STATUS_STAMP[status])} data-status={status}>
      <Icon size={12} aria-hidden />
      {t(status)}
    </span>
  );
}

// ---- Groups ----

/** The name of a group: translated for the default ones, as typed for the others. */
export function useGroupLabel(): (group: string) => string {
  const t = useTranslations("labor.weekPlan.group");
  return (group) => (isDefaultGroup(group) ? t(group) : group);
}

export function GroupChip({ group }: { group: string | null }) {
  const label = useGroupLabel();
  if (!group) return null;
  return (
    <span className={styles.gchip} style={{ "--g": groupColor(group) } as React.CSSProperties}>
      <i aria-hidden />
      {label(group)}
    </span>
  );
}

// ---- Quantities: progress, star, late ----

/** "3/5 cửa", "6 m²", "3/5". */
export function qtyLabel(total: number | null, planned: number | null, unit: string | null): string {
  const figure = planned === null ? formatQuantity(total ?? 0) : `${formatQuantity(total ?? 0)}/${formatQuantity(planned)}`;
  return unit ? `${figure} ${unit}` : figure;
}

/**
 * The star of a task that did more than planned. A small friendly face in a
 * rounded star, with a dark outline: it reads the same on a black-and-white
 * print as on screen.
 */
export function StarIcon({ size = 20, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      className={cn(styles.star, className)}
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M16 3.2c.9 0 1.7.5 2.1 1.4l2.7 5.9 6.4.8c2 .2 2.8 2.7 1.3 4.1l-4.7 4.4 1.2 6.4c.4 2-1.7 3.5-3.5 2.5L16 25.6l-5.5 3.1c-1.8 1-3.9-.5-3.5-2.5l1.2-6.4-4.7-4.4c-1.5-1.4-.7-3.9 1.3-4.1l6.4-.8 2.7-5.9c.4-.9 1.2-1.4 2.1-1.4z"
        fill="#ffd34d"
        stroke="#1a1a1a"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <circle cx="12.6" cy="15.2" r="1.35" fill="#1a1a1a" />
      <circle cx="19.4" cy="15.2" r="1.35" fill="#1a1a1a" />
      <path d="M12.4 18.9c1 1.5 2.2 2.2 3.6 2.2s2.6-.7 3.6-2.2" fill="none" stroke="#1a1a1a" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="10.4" cy="18" r="1.1" fill="#ff9d8a" opacity="0.9" />
      <circle cx="21.6" cy="18" r="1.1" fill="#ff9d8a" opacity="0.9" />
    </svg>
  );
}

type ProgressFields = Pick<WeekPlanItem, "entries" | "qty_planned" | "unit">;

/**
 * Total done against the plan ("3/5 cửa") with its bar; the star when more
 * was done than planned. A task without a planned quantity shows what was
 * done, without a bar.
 */
export function TaskProgress({ item }: { item: ProgressFields }) {
  const t = useTranslations("labor.weekPlan.task");
  const total = totalActual(item);
  const ratio = progressRatio(item);
  const over = isOverPlan(item);
  if (ratio === null) {
    if (total === null) return <span className={cn(styles.prog, styles.progNone)}>{t("noPlannedQty")}</span>;
    return (
      <span className={styles.prog} data-testid="wp-progress">
        <b className={styles.n}>{t("totalOnly", { total: qtyLabel(total, null, item.unit) })}</b>
      </span>
    );
  }
  const label = qtyLabel(total, item.qty_planned, item.unit);
  return (
    <span className={cn(styles.prog, over && styles.progOver)} data-testid="wp-progress">
      <span
        className={styles.bar}
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={item.qty_planned ?? 0}
        aria-valuenow={total ?? 0}
        aria-valuetext={label}
        aria-label={t("progressAria", { label })}
      >
        <i style={{ width: `${Math.round(ratio * 100)}%` }} />
      </span>
      <b className={styles.n}>{label}</b>
      {over && (
        <span className={styles.starWrap} title={t("overPlan")} data-testid="wp-star">
          <StarIcon />
          <span className="sr-only">{t("overPlan")}</span>
        </span>
      )}
    </span>
  );
}

/** The sentence of a late task: "Trễ so với dự tính: thứ 4 mới 3/5 cửa, thiếu vật tư". Null when it is not late. */
export function useDelayLabel(): (item: WeekPlanItem, today: string) => string | null {
  const t = useTranslations("labor.weekPlan");
  return (item, today) => {
    const info = delayInfo(item, today);
    if (!info) return null;
    const values = { day: t(`dow.inline.${dowKey(info.day)}`), qty: qtyLabel(info.total, info.planned, info.unit) };
    return info.reason
      ? t("delay.labelReason", { ...values, reason: t(`reasonInline.${info.reason}`) })
      : t("delay.label", values);
  };
}

export function DelayLabel({ item, today }: { item: WeekPlanItem; today: string }) {
  const label = useDelayLabel()(item, today);
  if (!label) return null;
  return (
    <p className={styles.late} data-testid="wp-delay">
      <TriangleAlert size={14} aria-hidden />
      <span>{label}</span>
    </p>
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
  const t = useTranslations("labor.weekPlan.task");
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

// ---- Fields that save while typing ----

type QtyFieldProps = {
  /** The saved quantity. */
  value: number | null;
  /** Each keystroke that leaves a quantity worth saving (null = emptied). */
  onEdit: (value: number | null) => void;
  /** The field was left: save now. */
  onCommit?: () => void;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "onBlur">;

/**
 * A quantity typed by hand ("3", "2,5"). While it has focus it shows what is
 * being typed; something that is not a quantity is marked and never sent.
 */
export function QtyField({ value, onEdit, onCommit, className, ...rest }: QtyFieldProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const invalid = draft !== null && parseQty(draft) === undefined;
  return (
    <input
      type="text"
      inputMode="decimal"
      autoComplete="off"
      {...rest}
      className={cn(styles.input, styles.qty, className)}
      value={draft ?? (value === null ? "" : formatQuantity(value))}
      aria-invalid={invalid || undefined}
      onChange={(event) => {
        const next = event.target.value;
        setDraft(next);
        const parsed = parseQty(next);
        if (parsed !== undefined) onEdit(parsed);
      }}
      onBlur={() => {
        setDraft(null);
        onCommit?.();
      }}
    />
  );
}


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
