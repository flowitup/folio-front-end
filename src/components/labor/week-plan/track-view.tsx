"use client";

/**
 * Tracking view ("Theo dõi"): the week strip, the day cards, and on the side
 * the unfinished jobs to carry over, next week, and why jobs were late.
 */

import { useTranslations } from "next-intl";
import { ArrowRight, CornerUpRight, Info, Pencil } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { formatDayMonth } from "@/lib/utils/formatters";
import { reasonTally, weekRel } from "@/lib/labor/week-plan";
import type { WeekPlanItem } from "@/types/labor-week-plan";
import { CarryList } from "./carry-list";
import { DayCard } from "./day-card";
import { REASON_ICON } from "./parts";
import { useWeekPlanContext } from "./week-plan-context";
import { WeekStrip } from "./week-strip";
import styles from "./week-plan.module.css";

export interface NextWeekInfo {
  weekStart: string;
  weekNumber: number;
  days: string[];
  /** How many jobs are already planned for it. */
  planned: number;
}

interface TrackViewProps {
  /** Phones show today first; wide screens show the week in order, all open. */
  wide: boolean;
  isOpen: (day: string) => boolean;
  isEditing: (day: string) => boolean;
  onToggleDay: (day: string) => void;
  onToggleAll: (open: boolean, skip: string | null) => void;
  onToggleEdit: (day: string) => void;
  onGoToDay: (day: string) => void;
  /** This week's unfinished jobs not carried over yet. */
  unfinished: WeekPlanItem[];
  /** How many of this week's jobs were already carried to next week. */
  movedCount: number;
  carryExcluded: Set<string>;
  onCarryToggle: (id: string, selected: boolean) => void;
  onCarry: () => void;
  carrying: boolean;
  nextWeek: NextWeekInfo;
  onPlanNextWeek: () => void;
  onEditPlan: () => void;
}

export function TrackView(props: TrackViewProps) {
  const t = useTranslations("labor.weekPlan");
  const { today, days, weekNumber } = useWeekPlanContext();
  const { wide, isOpen, isEditing, onToggleDay, onToggleAll, onToggleEdit, onGoToDay } = props;

  const rel = weekRel(days, today);
  const todayFirst = !wide && days.includes(today);
  const anyOpen = days.some((day) => !(todayFirst && day === today) && isOpen(day));

  const card = (day: string) => (
    <DayCard
      key={day}
      day={day}
      open={isOpen(day)}
      editing={isEditing(day)}
      onToggle={() => onToggleDay(day)}
      onToggleEdit={() => onToggleEdit(day)}
    />
  );
  const toggleAll = (
    <Button type="button" variant="ghost" size="sm" onClick={() => onToggleAll(!anyOpen, todayFirst ? today : null)}>
      {anyOpen ? t("list.collapseAll") : t("list.expandAll")}
    </Button>
  );

  return (
    <>
      <WeekStrip onGoToDay={onGoToDay} />
      <div className={styles.cols}>
        <div className={styles.daylist}>
          {rel === "future" && (
            <div className={styles.banner}>
              <Info size={16} aria-hidden />
              <span>{t("list.futureBanner", { week: weekNumber })}</span>
            </div>
          )}
          {todayFirst ? (
            <>
              {/* On a phone today comes first, to log it fast; the other days follow in order. */}
              <div className={styles.listbar}>
                <h2>{t("list.today")}</h2>
              </div>
              {card(today)}
              <div className={styles.listbar}>
                <h2>{t("list.others")}</h2>
                {toggleAll}
              </div>
              {days.filter((day) => day !== today).map(card)}
            </>
          ) : (
            <>
              <div className={styles.listbar}>
                <h2>{t("list.all")}</h2>
                {toggleAll}
              </div>
              {days.map(card)}
            </>
          )}
        </div>
        <aside className={styles.rail}>
          <TrackRail {...props} future={rel === "future"} />
        </aside>
      </div>
    </>
  );
}

function TrackRail({
  future,
  unfinished,
  movedCount,
  carryExcluded,
  onCarryToggle,
  onCarry,
  carrying,
  nextWeek,
  onPlanNextWeek,
  onEditPlan,
}: TrackViewProps & { future: boolean }) {
  const t = useTranslations("labor.weekPlan");
  const { canEdit, weekNumber, days, byDay } = useWeekPlanContext();

  if (future) {
    return (
      <section className={cn("folio-card", styles.rc)}>
        <div>
          <h3>{t("rail.futureTitle", { week: weekNumber })}</h3>
          <p className={styles.hint}>{t("rail.futureHint")}</p>
        </div>
        {canEdit && (
          <Button type="button" variant="outline" className={styles.block} onClick={onEditPlan}>
            <Pencil aria-hidden />
            {t("rail.editPlan")}
          </Button>
        )}
      </section>
    );
  }

  const selected = unfinished.filter((item) => !carryExcluded.has(item.id)).length;
  const tally = reasonTally(days.flatMap((day) => byDay[day] ?? []));
  const max = Math.max(1, ...tally.map((row) => row.count));

  return (
    <>
      <section className={cn("folio-card", styles.rc)} aria-label={t("rail.unfinishedTitle", { week: weekNumber })}>
        <div>
          <h3>{t("rail.unfinishedTitle", { week: weekNumber })}</h3>
          <p className={styles.hint}>{t("rail.unfinishedHint")}</p>
        </div>
        {unfinished.length > 0 ? (
          <CarryList items={unfinished} excluded={carryExcluded} onToggle={onCarryToggle} />
        ) : (
          <p className={cn(styles.muted, styles.small)}>
            {movedCount > 0
              ? t("rail.allMoved", { count: movedCount, week: nextWeek.weekNumber })
              : t("rail.noneUnfinished")}
          </p>
        )}
        {unfinished.length > 0 && canEdit && (
          <Button
            type="button"
            variant="outline"
            className={styles.block}
            onClick={onCarry}
            disabled={selected === 0 || carrying}
            data-testid="wp-carry-next"
          >
            <CornerUpRight aria-hidden />
            {t("rail.carry", { count: selected, week: nextWeek.weekNumber })}
          </Button>
        )}
        {canEdit && (
          <>
            <div className={styles.rcSep} />
            <div className={styles.nextwk}>
              <div>
                <div className={cn(styles.cap, styles.n)}>
                  {t("rail.nextWeek", {
                    week: nextWeek.weekNumber,
                    from: formatDayMonth(nextWeek.days[0]),
                    to: formatDayMonth(nextWeek.days[nextWeek.days.length - 1]),
                  })}
                </div>
                <div className={styles.small}>{t("rail.nextWeekPlanned", { count: nextWeek.planned })}</div>
              </div>
              <Button type="button" variant="outline" className={styles.block} onClick={onPlanNextWeek}>
                {t("rail.planNextWeek", { week: nextWeek.weekNumber })}
                <ArrowRight aria-hidden />
              </Button>
            </div>
          </>
        )}
      </section>
      <section className={cn("folio-card", styles.rc)} aria-label={t("rail.reasonsAria")}>
        <h3>{t("rail.reasonsTitle")}</h3>
        {tally.length > 0 ? (
          tally.map(({ reason, count }) => {
            const Icon = REASON_ICON[reason];
            return (
              <div key={reason} className={styles.rbar}>
                <span className={styles.rl}>
                  <Icon size={14} aria-hidden />
                  {t(`reason.${reason}`)}
                </span>
                <span className={styles.n}>{t("rail.reasonCount", { count })}</span>
                <span className={styles.track}>
                  <i style={{ width: `${Math.round((count / max) * 100)}%` }} />
                </span>
              </div>
            );
          })
        ) : (
          <p className={cn(styles.muted, styles.small)}>{t("rail.noReasons")}</p>
        )}
      </section>
    </>
  );
}
