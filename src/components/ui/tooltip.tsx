"use client"

import * as React from "react"
import * as TooltipPrimitive from "@radix-ui/react-tooltip"

import { cn } from "@/lib/utils"

/*
 * Tooltip (S3-WEB-22, sprint-4/po.md §7.1), Radix tooltip 1.2.8.
 *
 * - Opens on mouse hover (after 300 ms) and at once on keyboard focus;
 *   closes on Escape, on blur and when the pointer leaves. Radix opens
 *   nothing on touch, and a tap does not open it either.
 * - The content is portalled to <body>, outside .app-zoom, so --zoom-here is
 *   1 there and the sizes below are px on screen: 12 px text (step 1),
 *   padding 4 / 8, radius 8, at most 240 px wide, 8 px from the button.
 * - Ink fill with paper text (tokens only).
 * - In 200 ms ease-out, out 150 ms (lib/design-lead.md C.1); the 0.95 scale
 *   only without reduced motion, so reduced motion keeps a fade.
 *
 * NameTooltip is the piece for the icon-only buttons of the Topbar and the
 * Sidebar: it shows the button's own aria-label (no new word; nothing when
 * the button has no name), drops the button's title (never two bubbles) and
 * leaves aria-describedby off, so a screen reader reads the name once.
 */

function TooltipProvider({
  delayDuration = 300,
  ...props
}: React.ComponentProps<typeof TooltipPrimitive.Provider>) {
  return <TooltipPrimitive.Provider data-slot="tooltip-provider" delayDuration={delayDuration} {...props} />
}

function Tooltip(props: React.ComponentProps<typeof TooltipPrimitive.Root>) {
  return (
    <TooltipProvider>
      <TooltipPrimitive.Root data-slot="tooltip" {...props} />
    </TooltipProvider>
  )
}

function TooltipTrigger(props: React.ComponentProps<typeof TooltipPrimitive.Trigger>) {
  return <TooltipPrimitive.Trigger data-slot="tooltip-trigger" {...props} />
}

function TooltipContent({
  className,
  sideOffset = 8,
  children,
  ...props
}: React.ComponentProps<typeof TooltipPrimitive.Content>) {
  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Content
        data-slot="tooltip-content"
        sideOffset={sideOffset}
        className={cn(
          "z-50 max-w-[calc(240px/var(--zoom-here))] rounded-[calc(8px/var(--zoom-here))] bg-[var(--ink)] px-[calc(8px/var(--zoom-here))] py-[calc(4px/var(--zoom-here))] text-step-1 font-medium text-[var(--paper)]",
          "animate-in fade-in-0 duration-200 ease-out motion-safe:zoom-in-95",
          "data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:duration-150 motion-safe:data-[state=closed]:zoom-out-95",
          className
        )}
        {...props}
      >
        {children}
      </TooltipPrimitive.Content>
    </TooltipPrimitive.Portal>
  )
}

type NamedChild = React.ReactElement<{ "aria-label"?: unknown; title?: unknown }>

function NameTooltip({
  children,
  side = "bottom",
  align = "center",
}: {
  children: NamedChild
  side?: React.ComponentProps<typeof TooltipPrimitive.Content>["side"]
  align?: React.ComponentProps<typeof TooltipPrimitive.Content>["align"]
}) {
  const name = children.props["aria-label"]
  if (typeof name !== "string" || name.trim() === "") return children
  return (
    <Tooltip>
      <TooltipTrigger asChild aria-describedby={undefined}>
        {React.cloneElement(children, { title: undefined })}
      </TooltipTrigger>
      <TooltipContent side={side} align={align}>
        {name}
      </TooltipContent>
    </Tooltip>
  )
}

export { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider, NameTooltip }
