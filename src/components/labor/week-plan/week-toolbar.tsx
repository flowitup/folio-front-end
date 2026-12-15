"use client";

/**
 * Week toolbar: previous / next week, "Tuần N" with its dates, back to this
 * week, the view switch (Theo dõi | Lập kế hoạch | Xem để in) and Print.
 * It is the TabsList of the tab's <Tabs>.
 */

import { useTranslations } from "next-intl";
import { ChevronLeft, ChevronRight, Lock, Printer } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatDayRange } from "@/lib/utils/formatters";
import { useWeekPlanContext } from "./week-plan-context";
import styles from "./week-plan.module.css";

export type WeekPlanView = "track" | "plan" | "print";

interface WeekToolbarProps {
  isThisWeek: boolean;
  onShiftWeek: (direction: -1 | 1) => void;
  onThisWeek: () => void;
  onPrint: () => void;
}

export function WeekToolbar({ isThisWeek, onShiftWeek, onThisWeek, onPrint }: WeekToolbarProps) {
  const t = useTranslations("labor.weekPlan");
  const { canEdit, weekNumber, days } = useWeekPlanContext();
  return (
    <div className={styles.toolbar}>
      <div className={styles.weeknav}>
        <Button
          type="button"
          variant="outline"
          size="icon"
          className={styles.navBtn}
          onClick={() => onShiftWeek(-1)}
          aria-label={t("prevWeek")}
        >
          <ChevronLeft aria-hidden />
        </Button>
        <div className={styles.weeklabel} aria-live="polite">
          <span className={styles.wlNum} data-testid="wp-week-number">
            {t("weekNumber", { week: weekNumber })}
          </span>
          <span className={cn(styles.wlRange, styles.n)}>{formatDayRange(days[0], days[days.length - 1])}</span>
        </div>
        <Button
          type="button"
          variant="outline"
          size="icon"
          className={styles.navBtn}
          onClick={() => onShiftWeek(1)}
          aria-label={t("nextWeek")}
        >
          <ChevronRight aria-hidden />
        </Button>
        {isThisWeek ? (
          <span className={cn("stamp accent", styles.stamp)}>{t("thisWeek")}</span>
        ) : (
          <Button type="button" variant="ghost" size="sm" onClick={onThisWeek}>
            {t("backToThisWeek")}
          </Button>
        )}
      </div>
      <div className={styles.tbRight}>
        {!canEdit && (
          <span className={cn("stamp", styles.stamp, styles.stampMuted)} data-testid="wp-read-only">
            <Lock size={12} aria-hidden />
            {t("readOnly")}
          </span>
        )}
        <TabsList className={styles.modeTabs} aria-label={t("viewMode.aria")}>
          <TabsTrigger value="track" className={styles.modeTab}>
            {t("viewMode.track")}
          </TabsTrigger>
          {canEdit && (
            <TabsTrigger value="plan" className={styles.modeTab}>
              {t("viewMode.plan")}
            </TabsTrigger>
          )}
          <TabsTrigger value="print" className={styles.modeTab}>
            {t("viewMode.print")}
          </TabsTrigger>
        </TabsList>
        <Button type="button" variant="outline" className={styles.printBtn} onClick={onPrint} aria-label={t("print.aria")}>
          <Printer aria-hidden />
          <span className={styles.printLabel}>{t("print.button")}</span>
        </Button>
      </div>
    </div>
  );
}
