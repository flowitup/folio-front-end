"use client"

import * as React from "react"
import * as CheckboxPrimitive from "@radix-ui/react-checkbox"
import { Check, Minus } from "lucide-react"

import { cn } from "@/lib/utils"

/*
 * Checkbox (S3-WEB-22, sprint-4/po.md §7.1), Radix checkbox 1.3.3.
 *
 * - A <button role="checkbox">: Space toggles, Enter does not (WAI-ARIA),
 *   a <label htmlFor> toggles it, aria-checked is "true", "false" or "mixed".
 *   checked / defaultChecked / onCheckedChange / disabled / name pass through.
 * - Sizes in px on screen (divided by --zoom-here, like the Button): a 20 px
 *   box (today's h-5 w-5) with a 2 px edge and a 4 px corner, the native
 *   box's shape ("kiểu dáng không đổi"). The target is at least 24 px on
 *   the desktop and 44 px on a phone: an invisible ::before around the box
 *   (placed from the padding box, inside the 2 px edge: 16 + 2 × 4 = 24 and
 *   16 + 2 × 14 = 44).
 * - Colours are tokens only. Unticked: card fill, --line-strong edge (3.5:1
 *   on the card, over the 3:1 asked). Ticked or mixed: ink fill with a
 *   paper check or dash, so the state is never colour alone. Disabled:
 *   --paper-2 fill, --line-2 edge; ticked and disabled: --muted fill.
 * - Focus: the 2 px ink outline with a 2 px offset from globals.css (no
 *   outline-none here, so the base rule shows).
 * - Motion (lib/design-lead.md C.1): colour 120 ms; the mark scales 0.9 -> 1
 *   in 120 ms only without reduced motion.
 */
function Checkbox({
  className,
  ...props
}: React.ComponentProps<typeof CheckboxPrimitive.Root>) {
  return (
    <CheckboxPrimitive.Root
      data-slot="checkbox"
      className={cn(
        "peer relative inline-flex shrink-0 cursor-pointer items-center justify-center",
        "size-[calc(20px/var(--zoom-here))] rounded-[calc(4px/var(--zoom-here))] border-[length:calc(2px/var(--zoom-here))]",
        "border-[var(--line-strong)] bg-[var(--card-paper)] text-[var(--paper)]",
        "transition-[background-color,border-color] duration-[120ms] ease-out",
        "enabled:hover:border-[var(--ink)]",
        "data-[state=checked]:border-[var(--ink)] data-[state=checked]:bg-[var(--ink)]",
        "data-[state=indeterminate]:border-[var(--ink)] data-[state=indeterminate]:bg-[var(--ink)]",
        "disabled:cursor-default disabled:border-[var(--line-2)] disabled:bg-[var(--paper-2)]",
        "disabled:data-[state=checked]:border-[var(--muted)] disabled:data-[state=checked]:bg-[var(--muted)]",
        "disabled:data-[state=indeterminate]:border-[var(--muted)] disabled:data-[state=indeterminate]:bg-[var(--muted)]",
        "before:absolute before:-inset-[calc(4px/var(--zoom-here))] before:content-[''] max-sm:before:-inset-[14px]",
        className
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator
        data-slot="checkbox-indicator"
        className="group/mark flex items-center justify-center motion-safe:animate-in motion-safe:zoom-in-90 motion-safe:duration-[120ms]"
      >
        <Check
          aria-hidden
          strokeWidth={3}
          className="hidden size-[calc(14px/var(--zoom-here))] group-data-[state=checked]/mark:block"
        />
        <Minus
          aria-hidden
          strokeWidth={3}
          className="hidden size-[calc(14px/var(--zoom-here))] group-data-[state=indeterminate]/mark:block"
        />
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  )
}

export { Checkbox }
