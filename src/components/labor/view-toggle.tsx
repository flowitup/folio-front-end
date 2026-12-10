"use client";

/**
 * ViewToggle: the switch between the Calendar and the List view of the
 * attendance tab, on the shared tabs piece (S3-WEB-22, ui/tabs.tsx). It is
 * the TabsList of the attendance area: the page wraps the area in <Tabs>
 * (value / onValueChange, the state stays in LaborPage, default "calendar")
 * and each view in a <TabsContent>, so the tab names its panel, Left and
 * Right move between the two, and a tab is chosen on focus.
 *
 * Plan: 260512-2341-labor-calendar-and-bulk-log -> phase-02 (2d).
 */

import { CalendarDays, List } from "lucide-react";
import { useTranslations } from "next-intl";

import { TabsList, TabsTrigger } from "@/components/ui/tabs";

export type AttendanceViewMode = "calendar" | "list";

export function ViewToggle() {
  const t = useTranslations("labor.view");
  return (
    <TabsList aria-label={t("ariaLabel")}>
      <TabsTrigger value="calendar">
        <CalendarDays aria-hidden />
        {t("calendar")}
      </TabsTrigger>
      <TabsTrigger value="list">
        <List aria-hidden />
        {t("list")}
      </TabsTrigger>
    </TabsList>
  );
}
