"use client"

import * as React from "react"
import * as TabsPrimitive from "@radix-ui/react-tabs"

import { cn } from "@/lib/utils"

/*
 * Tabs (S3-WEB-22, sprint-4/po.md §7.1), Radix tabs 1.1.13.
 *
 * - Roles tablist / tab / tabpanel, aria-selected and aria-controls are
 *   Radix's. Left and Right move between tabs (and wrap), Home and End go
 *   to the first and the last; a tab is chosen when it gets focus. The
 *   caller keeps value / onValueChange, so a tab kept in the address stays
 *   there.
 * - A panel that must keep what was typed in it: give it forceMount; it then
 *   stays mounted and is only hidden while another tab is chosen.
 * - The look is today's segmented switch (labor/view-toggle.tsx) on tokens,
 *   sizes in px on screen (divided by --zoom-here): the list is --paper-2
 *   with radius 8 and 2 px inside; a tab is 12 px / 500 text (step 1),
 *   at least 24 px high, padding 0 8, radius 6 (8 minus the 2 px inside);
 *   the chosen tab is a card with ink text and a soft shadow, the others
 *   are --muted and turn ink on hover. Focus: the 2 px ink outline of
 *   globals.css.
 * - No motion: tab switches never slide or fade (lib/design-lead.md C.1).
 */

function Tabs({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Root>) {
  return <TabsPrimitive.Root data-slot="tabs" className={cn("flex flex-col gap-[calc(8px/var(--zoom-here))]", className)} {...props} />
}

function TabsList({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.List>) {
  return (
    <TabsPrimitive.List
      data-slot="tabs-list"
      className={cn(
        "inline-flex w-fit items-center gap-[calc(4px/var(--zoom-here))] rounded-[calc(8px/var(--zoom-here))] bg-[var(--paper-2)] p-[calc(2px/var(--zoom-here))]",
        className
      )}
      {...props}
    />
  )
}

function TabsTrigger({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      data-slot="tabs-trigger"
      className={cn(
        "inline-flex min-h-[calc(24px/var(--zoom-here))] cursor-pointer items-center justify-center gap-[calc(6px/var(--zoom-here))] whitespace-nowrap rounded-[calc(6px/var(--zoom-here))] px-[calc(8px/var(--zoom-here))] text-step-1 font-medium",
        "text-[var(--muted)] hover:text-[var(--ink)]",
        "data-[state=active]:bg-[var(--card-paper)] data-[state=active]:text-[var(--ink)] data-[state=active]:shadow-[var(--shadow-task)]",
        "disabled:cursor-default disabled:text-[var(--line-strong)] disabled:hover:text-[var(--line-strong)]",
        "[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-[calc(14px/var(--zoom-here))]",
        className
      )}
      {...props}
    />
  )
}

function TabsContent({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Content>) {
  return (
    <TabsPrimitive.Content
      data-slot="tabs-content"
      className={cn("flex-1 data-[state=inactive]:hidden", className)}
      {...props}
    />
  )
}

export { Tabs, TabsList, TabsTrigger, TabsContent }
