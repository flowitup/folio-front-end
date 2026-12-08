"use client";

import * as React from "react";
import { LoaderCircle } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

export interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The question, from the caller ("Chuyển báo giá thành hóa đơn?"). */
  title: string;
  /** One line under it ("Sẽ tạo một hóa đơn mới từ báo giá {số}."). */
  description?: string;
  /** The action ("Chuyển thành hóa đơn", "Rời đi"). */
  confirmLabel: string;
  /** The safe answer ("Hủy", "Ở lại"). Focus starts on it. */
  cancelLabel: string;
  /**
   * Runs on confirm. A returned promise keeps the dialog open and busy until
   * it settles: it closes when the promise resolves and stays open when it
   * rejects (the caller shows its error).
   */
  onConfirm: () => void | Promise<unknown>;
  /** "danger" for a delete or a discard: the action is red. */
  tone?: "default" | "danger";
  /** Busy from the caller (for example a mutation's isPending). */
  busy?: boolean;
  "data-testid"?: string;
}

/**
 * One confirmation before an action (B11; design-spec §2.1 buttons): the
 * question, one line, the safe button (outline) and the action (orange, or red
 * for a delete). Focus starts on the safe button; Escape and the safe button
 * answer "no" and run nothing. While the action runs, its button keeps its
 * label with a spinner, both buttons are disabled and Escape does nothing.
 * Texts come from the caller, so the component adds no words.
 *
 * For a promise-style call (`if (await ask(...))`) see `useConfirm` in
 * `src/hooks/use-confirm.tsx`.
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  cancelLabel,
  onConfirm,
  tone = "default",
  busy = false,
  "data-testid": testId = "confirm-dialog",
}: ConfirmDialogProps) {
  const [pending, setPending] = React.useState(false);
  const working = busy || pending;

  const handleConfirm = (event: React.MouseEvent<HTMLButtonElement>) => {
    if (working) {
      event.preventDefault();
      return;
    }
    const result = onConfirm();
    if (result && typeof (result as Promise<unknown>).then === "function") {
      // Keep the dialog open while the action runs.
      event.preventDefault();
      setPending(true);
      (result as Promise<unknown>).then(
        () => {
          setPending(false);
          onOpenChange(false);
        },
        () => setPending(false)
      );
    }
  };

  return (
    <AlertDialog open={open} onOpenChange={(next) => (working && !next ? undefined : onOpenChange(next))}>
      <AlertDialogContent
        data-testid={testId}
        aria-busy={working || undefined}
        onEscapeKeyDown={(event) => {
          if (working) event.preventDefault();
        }}
      >
        <AlertDialogHeader>
          <AlertDialogTitle className="text-step-4 font-semibold text-[var(--ink)]">{title}</AlertDialogTitle>
          {/* Always rendered: Radix warns when an alert dialog has no description. */}
          <AlertDialogDescription
            className={description ? "text-step-3 text-[var(--muted)]" : "sr-only"}
          >
            {description ?? title}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={working} data-testid={`${testId}-cancel`}>
            {cancelLabel}
          </AlertDialogCancel>
          <AlertDialogAction
            variant={tone === "danger" ? "destructive" : "default"}
            disabled={working}
            aria-busy={working || undefined}
            onClick={handleConfirm}
            data-testid={`${testId}-confirm`}
          >
            {working ? <LoaderCircle aria-hidden="true" className="animate-spin" /> : null}
            {confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
