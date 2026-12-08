"use client";

import * as React from "react";
import { LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface OfflineNoteProps {
  /** The caller's "Chưa lưu được vì mất mạng" (po.md gives the exact text). */
  message: string;
  retryLabel: string;
  onRetry: () => void;
  /** While the save is retried: spinner, same label, cannot be pressed twice. */
  retrying?: boolean;
  className?: string;
  "data-testid"?: string;
}

/**
 * A save that failed for lack of network (design-spec §2.6, L12): a strip above
 * the form's button on the warning tint, the message in 13 / 500 warning text,
 * and an outline "Thử lại". The form keeps what was typed: this note never
 * clears it. Texts come from the caller, so the component adds no words.
 */
export function OfflineNote({
  message,
  retryLabel,
  onRetry,
  retrying = false,
  className,
  "data-testid": testId = "offline-note",
}: OfflineNoteProps) {
  return (
    <div
      role="alert"
      data-slot="offline-note"
      data-testid={testId}
      className={cn(
        "flex flex-wrap items-center justify-between gap-3 rounded-[calc(8px/var(--zoom-here))] bg-[var(--warning-tint)] px-3 py-2",
        className
      )}
    >
      <p className="text-step-2 font-medium text-[var(--warning-ink)]">{message}</p>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={onRetry}
        disabled={retrying}
        aria-busy={retrying || undefined}
        data-testid={`${testId}-retry`}
      >
        {retrying ? <LoaderCircle aria-hidden="true" className="animate-spin" /> : null}
        {retryLabel}
      </Button>
    </div>
  );
}
