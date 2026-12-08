"use client";

import * as React from "react";
import { CircleAlert, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface ErrorStateProps {
  /** What failed, in words ("Không tải được chi phí"). */
  title: string;
  /** One line under the title: what the user can do. */
  description?: string;
  /** The retry button's label, usually the caller's "Thử lại". */
  retryLabel: string;
  onRetry: () => void;
  /** While the retry runs the button keeps its label, shows a spinner and cannot be pressed twice. */
  retrying?: boolean;
  className?: string;
  "data-testid"?: string;
}

/**
 * Error with "Thử lại" (design-spec §2.6, L12), drawn inside the card that
 * failed so the rest of the page stays usable: a 32 px tile on the danger
 * tint with an alert icon, the title, one muted line and an outline retry
 * button. Show it in place of the figures: a failed call never reads as
 * "0,00 €". Texts come from the caller, so the component adds no words.
 */
export function ErrorState({
  title,
  description,
  retryLabel,
  onRetry,
  retrying = false,
  className,
  "data-testid": testId = "error-state",
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      data-slot="error-state"
      data-testid={testId}
      className={cn("flex items-start gap-3", className)}
    >
      <span
        aria-hidden="true"
        className="flex size-[calc(32px/var(--zoom-here))] shrink-0 items-center justify-center rounded-[calc(8px/var(--zoom-here))] bg-[var(--negative-tint)] text-[var(--negative-ink)]"
      >
        <CircleAlert className="size-[calc(16px/var(--zoom-here))]" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-step-3 font-semibold text-[var(--ink)]">{title}</p>
        {description ? <p className="text-step-2 text-[var(--muted)]">{description}</p> : null}
        <Button
          type="button"
          variant="outline"
          className="mt-3"
          onClick={onRetry}
          disabled={retrying}
          aria-busy={retrying || undefined}
          data-testid={`${testId}-retry`}
        >
          {retrying ? <LoaderCircle aria-hidden="true" className="animate-spin" /> : null}
          {retryLabel}
        </Button>
      </div>
    </div>
  );
}
