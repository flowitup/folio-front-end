"use client";

/**
 * The add/edit button for a labor payment note on a worker row, shared by the
 * Payments tab rows and the Summary tables. The note itself is PaymentNote.
 */

import { useTranslations } from "next-intl";
import { MessageSquarePlus, MessageSquareText } from "lucide-react";
import { Button } from "@/components/ui/button";

export function PaymentNoteButton({
  hasNote,
  onClick,
  testId,
}: {
  hasNote: boolean;
  onClick: () => void;
  testId?: string;
}) {
  const t = useTranslations("labor.payments");
  const label = t(hasNote ? "editNote" : "addNote");
  return (
    <Button
      type="button"
      size="sm"
      variant="ghost"
      onClick={(e) => {
        // Summary month rows drill down on click — keep the button local.
        e.stopPropagation();
        onClick();
      }}
      aria-label={label}
      title={label}
      data-testid={testId}
    >
      {hasNote ? (
        <MessageSquareText size={15} aria-hidden="true" style={{ color: "var(--accent-ink)" }} />
      ) : (
        <MessageSquarePlus size={15} aria-hidden="true" />
      )}
    </Button>
  );
}
