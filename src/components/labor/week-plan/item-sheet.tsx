"use client";

/**
 * Detail panel of one job: the reason it was late or blocked and the workers
 * on it. It slides up from the bottom on a phone and in from the right on a
 * desktop. A manager edits there (planned text, day, what was done, result,
 * reason, workers, delete); a member reads.
 *
 * On Radix Dialog: focus is trapped while it is open, Escape closes it, and
 * focus goes back to the control that opened it. Radix portals it to
 * `document.body`, outside the app's zoomed content, so sizes are true.
 */

import { useTranslations } from "next-intl";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Check, HardHat, Info, Trash2, X } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { formatDayMonth } from "@/lib/utils/formatters";
import { dayRel, isUnfinished, toggleWorker } from "@/lib/labor/week-plan";
import { resolveDefaultRoleI18nKey } from "@/lib/utils/default-role-names";
import type { WeekPlanItem } from "@/types/labor-week-plan";
import { DraftField, ReasonChips, ReasonStamp, StatusSeg, StatusStamp, dowKey } from "./parts";
import { usePlannedLabel } from "./task-row";
import type { PlanWorker } from "./use-week-plan";
import { useWeekPlanContext } from "./week-plan-context";
import styles from "./week-plan.module.css";

interface ItemSheetProps {
  /** The job shown. Null = closed. */
  item: WeekPlanItem | null;
  /** The workers a job can be given to (active ones). */
  roster: PlanWorker[];
  onClose: () => void;
  onDelete: (item: WeekPlanItem) => void;
}

export function ItemSheet({ item, roster, onClose, onDelete }: ItemSheetProps) {
  return (
    <DialogPrimitive.Root open={item !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className={styles.scrim} />
        {item && <SheetPanel item={item} roster={roster} onClose={onClose} onDelete={onDelete} />}
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

function SheetPanel({ item, roster, onClose, onDelete }: ItemSheetProps & { item: WeekPlanItem }) {
  const t = useTranslations("labor.weekPlan");
  const tRole = useTranslations("labor.role.defaults");
  const { today, canEdit, weekNumber, days, attendance, workersById, editItem, commitItem } = useWeekPlanContext();
  const plannedLabel = usePlannedLabel()(item);

  const rel = dayRel(item.date, today);
  const needsReason = isUnfinished(item.status);
  const dayName = t(`dow.long.${dowKey(item.date)}`);
  const present = attendance[item.date];

  // A manager picks among the active workers (and anyone already on the job);
  // a member sees who is on it, as far as they may read names.
  const rosterIds = roster.map((worker) => worker.id);
  const assigned = item.worker_ids.map((id) => workersById.get(id)).filter((w): w is PlanWorker => Boolean(w));
  const list = canEdit ? [...roster, ...assigned.filter((worker) => !rosterIds.includes(worker.id))] : assigned;
  const unnamed = item.worker_ids.length - assigned.length;

  const roleLabel = (worker: PlanWorker): string | null => {
    if (!worker.roleName) return null;
    const key = resolveDefaultRoleI18nKey({ id: worker.roleId, name: worker.roleName, slug: worker.roleSlug });
    return key ? tRole(key) : worker.roleName;
  };
  const presence = (worker: PlanWorker) =>
    present ? (
      present.includes(worker.id) ? (
        <span className={cn("stamp positive", styles.stamp)}>{t("sheet.present")}</span>
      ) : (
        <span className={cn("stamp", styles.stamp, styles.stampMuted)}>{t("sheet.absent")}</span>
      )
    ) : null;

  let attNote: string | null = null;
  if (present) attNote = t(rel === "today" ? "sheet.attTodayNote" : "sheet.attDayNote", { count: present.length });
  else if (present === null) attNote = t(rel === "future" ? "sheet.attFutureNote" : "sheet.attNoneNote");

  return (
    <DialogPrimitive.Content className={styles.panel} aria-describedby={undefined} data-testid="wp-sheet">
      <div className={styles.panelH}>
        <div className={styles.phT}>
          <div className={cn(styles.cap, styles.n)}>
            {dayName} {formatDayMonth(item.date)} · {t("weekNumber", { week: weekNumber })}
          </div>
          <DialogPrimitive.Title asChild>
            <h2>{plannedLabel}</h2>
          </DialogPrimitive.Title>
        </div>
        <DialogPrimitive.Close asChild>
          <button type="button" className={styles.iconbtn} aria-label={t("sheet.close")}>
            <X size={16} aria-hidden />
          </button>
        </DialogPrimitive.Close>
      </div>

      <div className={styles.panelBody}>
        {canEdit && (
          <div className={styles.fld}>
            <label className={styles.lbl} htmlFor="wp-sheet-plan">
              {t("sheet.planned")}
            </label>
            <DraftField
              id="wp-sheet-plan"
              value={item.planned}
              required={!item.unplanned}
              onEdit={(planned) => editItem(item.id, { planned }, "typing")}
              onCommit={() => commitItem(item.id)}
              maxLength={500}
            />
          </div>
        )}
        {canEdit && (
          <div className={styles.fld}>
            <label className={styles.lbl} htmlFor="wp-sheet-day">
              {t("sheet.day")}
            </label>
            <select
              id="wp-sheet-day"
              className={styles.input}
              value={item.date}
              onChange={(event) => editItem(item.id, { date: event.target.value })}
            >
              {(days.includes(item.date) ? days : [item.date, ...days]).map((day) => (
                <option key={day} value={day}>
                  {t(`dow.long.${dowKey(day)}`)} {formatDayMonth(day)}
                </option>
              ))}
            </select>
          </div>
        )}

        {rel === "future" ? (
          <div className={styles.banner}>
            <Info size={16} aria-hidden />
            <span>{t("sheet.futureNote", { day: dayName, date: formatDayMonth(item.date) })}</span>
          </div>
        ) : canEdit ? (
          <>
            <div className={styles.fld}>
              <label className={styles.lbl} htmlFor="wp-sheet-actual">
                {t("cols.actual")}
              </label>
              <DraftField
                id="wp-sheet-actual"
                multiline
                value={item.actual ?? ""}
                onEdit={(actual) => editItem(item.id, { actual }, "typing")}
                onCommit={() => commitItem(item.id)}
                placeholder={t("sheet.actualPlaceholder")}
                maxLength={1000}
              />
            </div>
            <div className={styles.fld}>
              <span className={styles.lbl}>{t("cols.result")}</span>
              <StatusSeg status={item.status} onChange={(status) => editItem(item.id, { status })} />
            </div>
            <div className={styles.fld}>
              <span className={styles.lbl}>{t("sheet.reason")}</span>
              <ReasonChips
                reason={item.reason_code}
                disabled={!needsReason}
                onChange={(reason_code) => editItem(item.id, { reason_code })}
              />
              {needsReason ? (
                <DraftField
                  value={item.reason_note ?? ""}
                  onEdit={(reason_note) => editItem(item.id, { reason_note }, "typing")}
                  onCommit={() => commitItem(item.id)}
                  placeholder={t("reason.notePlaceholder")}
                  aria-label={t("reason.noteAria")}
                  maxLength={1000}
                />
              ) : (
                <span className={styles.help}>{t("sheet.reasonHelp")}</span>
              )}
            </div>
          </>
        ) : (
          <>
            <div className={styles.fld}>
              <span className={styles.lbl}>{t("cols.actual")}</span>
              <div className={styles.ro}>{item.actual || <span className={styles.muted}>{t("status.todo")}</span>}</div>
            </div>
            <div className={styles.fld}>
              <span className={styles.lbl}>{t("cols.result")}</span>
              <div>
                <StatusStamp status={item.status} />
              </div>
            </div>
            {needsReason && (
              <div className={styles.fld}>
                <span className={styles.lbl}>{t("sheet.reason")}</span>
                <div className={styles.why}>
                  {item.reason_code ? <ReasonStamp item={item} /> : <span className={styles.muted}>{t("sheet.noReason")}</span>}
                  {item.reason_note && <span>{item.reason_note}</span>}
                </div>
              </div>
            )}
          </>
        )}

        <div className={styles.fld}>
          <span className={styles.lbl}>
            {t("sheet.crew")} <span className={styles.muted} style={{ fontWeight: 400 }}>{t("sheet.optional")}</span>
          </span>
          {list.length > 0 ? (
            <ul className={styles.wlist}>
              {list.map((worker) => {
                const on = item.worker_ids.includes(worker.id);
                const role = roleLabel(worker);
                const inner = (
                  <>
                    <span className={styles.av} style={{ "--c": worker.color } as React.CSSProperties} aria-hidden>
                      {worker.initials}
                    </span>
                    <span className={styles.wmain}>
                      <span className={styles.wn}>{worker.name}</span>
                      {role && <span className={styles.wr}>{role}</span>}
                    </span>
                    {presence(worker)}
                  </>
                );
                return (
                  <li key={worker.id}>
                    {canEdit ? (
                      <button
                        type="button"
                        className={styles.wrow}
                        role="checkbox"
                        aria-checked={on}
                        onClick={() =>
                          editItem(item.id, { worker_ids: toggleWorker(item.worker_ids, worker.id, rosterIds) })
                        }
                      >
                        {inner}
                        <span className={styles.box} aria-hidden>
                          <Check size={14} />
                        </span>
                      </button>
                    ) : (
                      <div className={styles.wrow}>{inner}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : unnamed === 0 ? (
            <div className={styles.ro}>
              <span className={styles.muted}>{canEdit ? t("sheet.noWorkers") : t("row.unassigned")}</span>
            </div>
          ) : null}
          {unnamed > 0 && <div className={styles.help}>{t(assigned.length === 0 ? "sheet.unnamedOnly" : "sheet.unnamedMore", { count: unnamed })}</div>}
          {attNote && (
            <div className={styles.attNote}>
              <HardHat size={14} aria-hidden />
              <span>{attNote}</span>
            </div>
          )}
        </div>
      </div>

      <div className={styles.panelF}>
        {canEdit ? (
          <>
            <Button
              type="button"
              variant="ghost"
              className="text-[var(--negative-ink)] hover:bg-[var(--negative-tint)] hover:text-[var(--negative-ink)]"
              onClick={() => onDelete(item)}
            >
              <Trash2 aria-hidden />
              {t("sheet.delete")}
            </Button>
            <Button type="button" onClick={onClose}>
              {t("sheet.done")}
            </Button>
          </>
        ) : (
          <>
            <span />
            <Button type="button" variant="outline" onClick={onClose}>
              {t("sheet.close")}
            </Button>
          </>
        )}
      </div>
    </DialogPrimitive.Content>
  );
}
