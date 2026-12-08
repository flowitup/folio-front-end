import * as React from "react"
import { Slot } from "@radix-ui/react-slot"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

/*
 * Buttons of design-spec §2.1 (L1). Sizes are px on screen: each one is
 * divided by --zoom-here, the zoom of the content the button sits in (0.9
 * inside the desktop content, 1 in the sidebar, dialogs and on phones), so a
 * default button is 40 px high wherever it is drawn.
 *
 * - default ("Primary"): orange fill with an ink label (6.5:1), never white.
 *   Inside the button "primary" means the action fill: the variant sets
 *   --primary and --primary-foreground on the button itself, so bg-primary
 *   draws orange here while the rest of the app keeps --primary as ink.
 * - outline: card fill, 1 px --line-strong edge (3.5:1 on a card), ink label.
 *   Same device: --background is the card colour inside the button, so the
 *   bg-background class the export dialogs look for stays.
 * - Hover mixes 6 % ink into the fill, press 10 %. Disabled: quiet fill,
 *   muted label. Focus: the 2 px ink outline with a 2 px offset from
 *   globals.css (no ring utility here, so the base rule shows).
 */
const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[calc(8px/var(--zoom-here))] text-step-3 font-medium transition-[color,background-color,border-color,box-shadow] disabled:pointer-events-none [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-[calc(16px/var(--zoom-here))] shrink-0 [&_svg]:shrink-0 aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive",
  {
    variants: {
      variant: {
        default:
          "[--primary:var(--accent)] [--primary-foreground:var(--on-accent)] bg-primary text-primary-foreground font-semibold hover:bg-[color-mix(in_srgb,var(--accent),var(--ink)_6%)] active:bg-[color-mix(in_srgb,var(--accent),var(--ink)_10%)] disabled:bg-[var(--paper-2)] disabled:text-[var(--muted)]",
        destructive:
          "bg-destructive text-white hover:bg-destructive/90 disabled:opacity-50 dark:bg-destructive/60",
        outline:
          "[--background:var(--card-paper)] border border-line-strong bg-background text-foreground hover:bg-[color-mix(in_srgb,var(--card-paper),var(--ink)_6%)] active:bg-[color-mix(in_srgb,var(--card-paper),var(--ink)_10%)] disabled:border-[var(--line)] disabled:bg-[var(--paper-2)] disabled:text-[var(--muted)] dark:bg-input/30 dark:border-input dark:hover:bg-input/50",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-secondary/80 disabled:opacity-50",
        ghost:
          "hover:bg-accent hover:text-accent-foreground disabled:opacity-50 dark:hover:bg-accent/50",
        link: "text-primary underline-offset-4 hover:underline disabled:opacity-50",
      },
      size: {
        default:
          "h-[calc(40px/var(--zoom-here))] px-[calc(14px/var(--zoom-here))] has-[>svg]:px-[calc(12px/var(--zoom-here))]",
        xs: "h-6 gap-1 px-2 text-step-1 has-[>svg]:px-1.5 [&_svg:not([class*='size-'])]:size-3",
        sm: "h-[calc(32px/var(--zoom-here))] gap-1.5 px-[calc(12px/var(--zoom-here))] has-[>svg]:px-[calc(10px/var(--zoom-here))]",
        lg: "h-[calc(44px/var(--zoom-here))] px-[calc(20px/var(--zoom-here))] has-[>svg]:px-[calc(16px/var(--zoom-here))]",
        icon: "size-[calc(40px/var(--zoom-here))]",
        "icon-xs": "size-6 [&_svg:not([class*='size-'])]:size-3",
        "icon-sm": "size-[calc(32px/var(--zoom-here))]",
        "icon-lg": "size-[calc(44px/var(--zoom-here))]",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
  }) {
  const Comp = asChild ? Slot : "button"

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
