import * as React from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export interface EmptyStateProps {
  icon: LucideIcon;
  /** Words, not "—" alone. */
  title: string;
  description?: string;
  /** At most one button. */
  action?: React.ReactNode;
  className?: string;
  "data-testid"?: string;
}

/**
 * Nothing to show yet (design-spec §2.6, L12): a 48 px tile on the quiet fill
 * with a 24 px muted icon, a 16 / 600 title, one muted line and at most one
 * button. Texts come from the caller, so the component adds no words.
 */
export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
  "data-testid": testId = "empty-state",
}: EmptyStateProps) {
  return (
    <div
      data-slot="empty-state"
      data-testid={testId}
      className={cn("flex flex-col items-center gap-2 py-8 text-center", className)}
    >
      <span
        aria-hidden="true"
        className="flex size-[calc(48px/var(--zoom-here))] items-center justify-center rounded-[calc(12px/var(--zoom-here))] bg-[var(--paper-2)] text-[var(--muted)]"
      >
        <Icon className="size-[calc(24px/var(--zoom-here))]" />
      </span>
      <p className="text-step-4 font-semibold text-[var(--ink)]">{title}</p>
      {description ? <p className="text-step-3 max-w-prose text-[var(--muted)]">{description}</p> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}
