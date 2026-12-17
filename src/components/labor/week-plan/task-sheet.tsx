"use client";

/**
 * The task form: create a task or change one. Name, kind (the crew's work or
 * "Việc của tôi"), group, planned quantity with its unit, how many days it
 * should take, the first day, the workers. It slides up from the bottom on a
 * phone and in from the right on a desktop.
 *
 * The form is filled, then saved with one button: nothing is sent while
 * typing here (unlike the day cells), so "Lưu" means what it says.
 *
 * On Radix Dialog: focus is trapped while it is open, Escape closes it, and
 * focus goes back to the control that opened it.
 */

import { useState } from "react";
import { useTranslations } from "next-intl";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Check, Plus, Trash2, X } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { formatDayMonth, formatQuantity } from "@/lib/utils/formatters";
import { WEEK_PLAN_UNIT_SUGGESTIONS, groupColor, parseQty, toggleWorker } from "@/lib/labor/week-plan";
import { resolveDefaultRoleI18nKey } from "@/lib/utils/default-role-names";
import type { CreateWeekPlanItemPayload, WeekPlanItem, WeekPlanKind } from "@/types/labor-week-plan";
import { dowKey, useGroupLabel } from "./parts";
import type { PlanWorker } from "./use-week-plan";
import { useWeekPlanContext } from "./week-plan-context";
import styles from "./week-plan.module.css";

/** What the form is open on: a new task (with the day and kind it starts from) or an existing one. */
export type TaskFormTarget = { mode: "create"; kind: WeekPlanKind; day: string } | { mode: "edit"; item: WeekPlanItem };

interface TaskSheetProps {
  /** Null = closed. */
  target: TaskFormTarget | null;
  /** The workers a task can be given to (active ones). */
  roster: PlanWorker[];
  /** The groups to offer: defaults first, then the project's own. */
  groups: string[];
  onClose: () => void;
  /** Save the form. Resolves to false when the save failed (the form stays open). */
  onSubmit: (target: TaskFormTarget, payload: CreateWeekPlanItemPayload) => Promise<boolean>;
  onDelete: (item: WeekPlanItem) => void;
}

export function TaskSheet({ target, ...rest }: TaskSheetProps) {
  return (
    <DialogPrimitive.Root open={target !== null} onOpenChange={(open) => !open && rest.onClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className={styles.scrim} />
        {target && <SheetPanel key={target.mode === "edit" ? target.item.id : "new"} target={target} {...rest} />}
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

function SheetPanel({ target, roster, groups, onClose, onSubmit, onDelete }: TaskSheetProps & { target: TaskFormTarget }) {
  const t = useTranslations("labor.weekPlan");
  const tRole = useTranslations("labor.role.defaults");
  const groupLabel = useGroupLabel();
  const { days, workersById } = useWeekPlanContext();
  const editing = target.mode === "edit" ? target.item : null;

  const [title, setTitle] = useState(editing?.title ?? "");
  const [kind, setKind] = useState<WeekPlanKind>(editing?.kind ?? (target.mode === "create" ? target.kind : "site"));
  const [group, setGroup] = useState<string | null>(editing?.group ?? null);
  const [ownGroups, setOwnGroups] = useState<string[]>([]);
  const [addingGroup, setAddingGroup] = useState(false);
  const [newGroup, setNewGroup] = useState("");
  const [qty, setQty] = useState(editing?.qty_planned != null ? formatQuantity(editing.qty_planned) : "");
  const [unit, setUnit] = useState(editing?.unit ?? "");
  const [plannedDays, setPlannedDays] = useState(editing?.planned_days != null ? String(editing.planned_days) : "");
  const [startDate, setStartDate] = useState(editing?.start_date ?? (target.mode === "create" ? target.day : days[0]));
  const [workerIds, setWorkerIds] = useState<string[]>(editing?.worker_ids ?? []);
  const [errors, setErrors] = useState<{ title?: boolean; qty?: boolean; days?: boolean }>({});
  const [saving, setSaving] = useState(false);

  const site = kind === "site";
  const groupChoices = [...groups, ...ownGroups.filter((g) => !groups.includes(g))];
  if (group && !groupChoices.includes(group)) groupChoices.push(group);
  const dayChoices = days.includes(startDate) ? days : [startDate, ...days];

  const rosterIds = roster.map((worker) => worker.id);
  const assigned = workerIds.map((id) => workersById.get(id)).filter((w): w is PlanWorker => Boolean(w));
  const workerList = [...roster, ...assigned.filter((worker) => !rosterIds.includes(worker.id))];
  const roleLabel = (worker: PlanWorker): string | null => {
    if (!worker.roleName) return null;
    const key = resolveDefaultRoleI18nKey({ id: worker.roleId, name: worker.roleName, slug: worker.roleSlug });
    return key ? tRole(key) : worker.roleName;
  };

  const confirmGroup = () => {
    const name = newGroup.trim().slice(0, 64);
    if (name) {
      setOwnGroups((prev) => (prev.includes(name) ? prev : [...prev, name]));
      setGroup(name);
    }
    setNewGroup("");
    setAddingGroup(false);
  };

  async function submit() {
    const parsedQty = site ? parseQty(qty) : null;
    const parsedDays = site && plannedDays.trim() ? Number(plannedDays) : null;
    const nextErrors = {
      title: !title.trim(),
      qty: parsedQty === undefined,
      days: parsedDays !== null && !(Number.isInteger(parsedDays) && parsedDays >= 1 && parsedDays <= 60),
    };
    setErrors(nextErrors);
    if (nextErrors.title || nextErrors.qty || nextErrors.days) return;
    setSaving(true);
    const ok = await onSubmit(target, {
      title: title.trim(),
      start_date: startDate,
      kind,
      group: site ? group : null,
      planned_days: parsedDays,
      qty_planned: parsedQty ?? null,
      unit: site ? unit.trim() || null : null,
      worker_ids: site ? workerIds : [],
    });
    setSaving(false);
    if (ok) onClose();
  }

  return (
    <DialogPrimitive.Content className={styles.panel} aria-describedby={undefined} data-testid="wp-task-form">
      <div className={styles.panelH}>
        <div className={styles.phT}>
          <DialogPrimitive.Title asChild>
            <h2>{editing ? t("form.editTitle") : t("form.createTitle")}</h2>
          </DialogPrimitive.Title>
        </div>
        <DialogPrimitive.Close asChild>
          <button type="button" className={styles.iconbtn} aria-label={t("form.close")}>
            <X size={16} aria-hidden />
          </button>
        </DialogPrimitive.Close>
      </div>

      <form
        className={styles.panelBody}
        id="wp-task-form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        {!editing && (
          <div className={styles.fld}>
            <span className={styles.lbl}>{t("form.kind")}</span>
            <div className={cn("seg", styles.kindSeg)} role="group" aria-label={t("form.kind")}>
              {(["site", "owner"] as const).map((k) => (
                <button key={k} type="button" className={kind === k ? "on" : ""} aria-pressed={kind === k} onClick={() => setKind(k)}>
                  {t(k === "site" ? "form.kindSite" : "form.kindOwner")}
                </button>
              ))}
            </div>
            {!site && <span className={styles.help}>{t("form.ownerHint")}</span>}
          </div>
        )}

        <div className={styles.fld}>
          <label className={styles.lbl} htmlFor="wp-form-title">
            {t("form.title")}
          </label>
          <input
            id="wp-form-title"
            type="text"
            className={styles.input}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder={t(site ? "form.titlePlaceholder" : "owner.addPlaceholder")}
            maxLength={500}
            autoComplete="off"
            aria-invalid={errors.title || undefined}
            aria-describedby={errors.title ? "wp-form-title-err" : undefined}
          />
          {errors.title && (
            <span className={styles.err} id="wp-form-title-err" role="alert">
              {t("form.errors.title")}
            </span>
          )}
        </div>

        {site && (
          <div className={styles.fld}>
            <span className={styles.lbl}>
              {t("group.label")} <span className={styles.opt}>{t("form.optional")}</span>
            </span>
            <div className={styles.gchips} role="group" aria-label={t("group.label")}>
              {groupChoices.map((g) => (
                <button
                  key={g}
                  type="button"
                  className={styles.gchipBtn}
                  style={{ "--g": groupColor(g) } as React.CSSProperties}
                  aria-pressed={group === g}
                  onClick={() => setGroup(group === g ? null : g)}
                >
                  <i aria-hidden />
                  {groupLabel(g)}
                </button>
              ))}
              {addingGroup ? (
                <span className={styles.gadd}>
                  <input
                    type="text"
                    className={styles.input}
                    value={newGroup}
                    onChange={(event) => setNewGroup(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        confirmGroup();
                      }
                    }}
                    placeholder={t("group.addPlaceholder")}
                    aria-label={t("group.addPlaceholder")}
                    maxLength={64}
                    autoFocus
                  />
                  <Button type="button" size="sm" variant="outline" onClick={confirmGroup}>
                    {t("group.addConfirm")}
                  </Button>
                </span>
              ) : (
                <button type="button" className={cn(styles.gchipBtn, styles.gchipAdd)} onClick={() => setAddingGroup(true)}>
                  <Plus size={12} aria-hidden />
                  {t("group.add")}
                </button>
              )}
            </div>
          </div>
        )}

        {site && (
          <div className={styles.fldRow}>
            <div className={styles.fld}>
              <label className={styles.lbl} htmlFor="wp-form-qty">
                {t("form.qty")} <span className={styles.opt}>{t("form.optional")}</span>
              </label>
              <input
                id="wp-form-qty"
                type="text"
                inputMode="decimal"
                className={cn(styles.input, styles.n)}
                value={qty}
                onChange={(event) => setQty(event.target.value)}
                placeholder={t("form.qtyPlaceholder")}
                autoComplete="off"
                aria-invalid={errors.qty || undefined}
                aria-describedby={errors.qty ? "wp-form-qty-err" : undefined}
              />
              {errors.qty && (
                <span className={styles.err} id="wp-form-qty-err" role="alert">
                  {t("form.errors.qty")}
                </span>
              )}
            </div>
            <div className={styles.fld}>
              <label className={styles.lbl} htmlFor="wp-form-unit">
                {t("form.unit")}
              </label>
              <input
                id="wp-form-unit"
                type="text"
                className={styles.input}
                value={unit}
                onChange={(event) => setUnit(event.target.value)}
                placeholder={t("form.unitPlaceholder")}
                maxLength={32}
                autoComplete="off"
              />
            </div>
            <div className={cn(styles.usugs, styles.fldWide)} role="group" aria-label={t("form.unitSuggestions")}>
              {WEEK_PLAN_UNIT_SUGGESTIONS.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  className={styles.chip}
                  aria-pressed={unit.trim() === suggestion}
                  onClick={() => setUnit(suggestion)}
                >
                  {suggestion}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className={styles.fldRow}>
          <div className={styles.fld}>
            <label className={styles.lbl} htmlFor="wp-form-start">
              {t(site ? "form.startDate" : "form.day")}
            </label>
            <select id="wp-form-start" className={styles.input} value={startDate} onChange={(event) => setStartDate(event.target.value)}>
              {dayChoices.map((day) => (
                <option key={day} value={day}>
                  {t(`dow.long.${dowKey(day)}`)} {formatDayMonth(day)}
                </option>
              ))}
            </select>
          </div>
          {site && (
            <div className={styles.fld}>
              <label className={styles.lbl} htmlFor="wp-form-days">
                {t("form.plannedDays")} <span className={styles.opt}>{t("form.optional")}</span>
              </label>
              <input
                id="wp-form-days"
                type="text"
                inputMode="numeric"
                className={cn(styles.input, styles.n)}
                value={plannedDays}
                onChange={(event) => setPlannedDays(event.target.value)}
                placeholder={t("form.plannedDaysPlaceholder")}
                autoComplete="off"
                aria-invalid={errors.days || undefined}
                aria-describedby="wp-form-days-help"
              />
            </div>
          )}
          {site && (
            <span className={cn(errors.days ? styles.err : styles.help, styles.fldWide)} id="wp-form-days-help" role={errors.days ? "alert" : undefined}>
              {errors.days ? t("form.errors.days") : editing ? t("form.daysHintEdit") : t("form.daysHint")}
            </span>
          )}
        </div>

        {site && (
          <div className={styles.fld}>
            <span className={styles.lbl}>
              {t("form.crew")} <span className={styles.opt}>{t("form.optional")}</span>
            </span>
            {workerList.length > 0 ? (
              <ul className={styles.wlist}>
                {workerList.map((worker) => {
                  const role = roleLabel(worker);
                  return (
                    <li key={worker.id}>
                      <button
                        type="button"
                        className={styles.wrow}
                        role="checkbox"
                        aria-checked={workerIds.includes(worker.id)}
                        onClick={() => setWorkerIds(toggleWorker(workerIds, worker.id, rosterIds))}
                      >
                        <span className={styles.av} style={{ "--c": worker.color } as React.CSSProperties} aria-hidden>
                          {worker.initials}
                        </span>
                        <span className={styles.wmain}>
                          <span className={styles.wn}>{worker.name}</span>
                          {role && <span className={styles.wr}>{role}</span>}
                        </span>
                        <span className={styles.box} aria-hidden>
                          <Check size={14} />
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <div className={styles.ro}>
                <span className={styles.muted}>{t("form.noWorkers")}</span>
              </div>
            )}
          </div>
        )}
      </form>

      <div className={styles.panelF}>
        {editing ? (
          <Button
            type="button"
            variant="ghost"
            className="text-[var(--negative-ink)] hover:bg-[var(--negative-tint)] hover:text-[var(--negative-ink)]"
            onClick={() => onDelete(editing)}
          >
            <Trash2 aria-hidden />
            {t("form.delete")}
          </Button>
        ) : (
          <Button type="button" variant="ghost" onClick={onClose}>
            {t("form.cancel")}
          </Button>
        )}
        <Button type="submit" form="wp-task-form" disabled={saving}>
          {editing ? t("form.save") : t("form.create")}
        </Button>
      </div>
    </DialogPrimitive.Content>
  );
}
