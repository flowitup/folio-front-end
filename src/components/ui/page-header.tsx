import * as React from "react";
import { cn } from "@/lib/utils";

export interface PageHeaderProps {
  /** The page title (Fraunces 600, 28 px on screen). */
  title: React.ReactNode;
  /**
   * One context line under the title (14 px, muted). Pages of the company
   * group name the company here (L15).
   */
  context?: React.ReactNode;
  /** The page's one primary action: a default <Button> (orange, L1). */
  primaryAction?: React.ReactNode;
  /** At most one outline action, such as the "Xuất" menu. */
  secondaryAction?: React.ReactNode;
  className?: string;
  "data-testid"?: string;
}

/**
 * The page header of design-spec §2.4 (L11): title, one context line, and on
 * the right one primary button and at most one outline action. The
 * breadcrumb, help, bell and avatar stay in the top bar. Sizes are px on
 * screen (divided by --zoom-here); 20 px under the header. On a phone the
 * actions go under the title. Texts come from the caller.
 */
export function PageHeader({
  title,
  context,
  primaryAction,
  secondaryAction,
  className,
  "data-testid": testId = "page-header",
}: PageHeaderProps) {
  const hasActions = Boolean(primaryAction || secondaryAction);
  return (
    <header
      data-slot="page-header"
      data-testid={testId}
      className={cn(
        "mb-[calc(20px/var(--zoom-here))] flex flex-col gap-[calc(12px/var(--zoom-here))] sm:flex-row sm:items-end sm:justify-between",
        className
      )}
    >
      <div className="min-w-0">
        <h1 className="font-display text-step-6 font-semibold text-[var(--ink)]">{title}</h1>
        {context ? (
          <p data-testid={`${testId}-context`} className="mt-[calc(4px/var(--zoom-here))] text-step-3 text-[var(--muted)]">
            {context}
          </p>
        ) : null}
      </div>
      {hasActions ? (
        <div data-testid={`${testId}-actions`} className="flex shrink-0 flex-wrap items-center gap-[calc(8px/var(--zoom-here))]">
          {secondaryAction}
          {primaryAction}
        </div>
      ) : null}
    </header>
  );
}
