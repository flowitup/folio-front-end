import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * A block that stands for text or a figure while it loads (design-spec §2.6,
 * L12): quiet fill, radius 8, as high as what it stands for, and laid out like
 * the loaded card. It pulses 1 → 0.55 → 1 in 1.2 s and stays still when the
 * user asks for reduced motion (`.folio-skeleton` in globals.css).
 *
 * While a figure loads, show this, never "0,00 €" or an empty chart. The block
 * is hidden from screen readers: mark the loading region `aria-busy` instead.
 */
export function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      aria-hidden="true"
      data-slot="skeleton"
      className={cn(
        "folio-skeleton rounded-[calc(8px/var(--zoom-here))] bg-[var(--paper-2)]",
        className
      )}
      {...props}
    />
  );
}
