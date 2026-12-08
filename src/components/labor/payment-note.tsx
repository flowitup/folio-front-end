"use client";

import { useState } from "react";
import { MessageSquareText } from "lucide-react";

/**
 * A worker's payment note as a soft callout: accent rail, tinted background,
 * speech-bubble icon. Clamped to three lines; tapping expands the full text
 * (touch screens have no tooltip). Read-only — edited on the Payments tab.
 */
export function PaymentNote({
  note,
  testId,
  className = "",
  workerName,
}: {
  note: string;
  testId: string;
  className?: string;
  /** Shown above the text on phones only, where the sticky note can scroll away from its row. */
  workerName?: string;
}) {
  const [expanded, setExpanded] = useState(false);
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        setExpanded((v) => !v);
      }}
      aria-expanded={expanded}
      title={note}
      data-testid={testId}
      className={`flex w-full max-w-[320px] items-start gap-2 rounded-md border-l-2 px-2 py-1.5 text-left text-[12px] font-normal leading-snug ${className}`}
      style={{
        background: "var(--accent-tint)",
        borderLeftColor: "var(--accent-ink)",
        color: "var(--ink-2)",
      }}
    >
      <MessageSquareText
        size={13}
        aria-hidden="true"
        style={{ flexShrink: 0, marginTop: 1, color: "var(--accent-ink)" }}
      />
      <span className="min-w-0">
        {workerName && (
          <span className="mb-0.5 block text-[11px] font-medium sm:hidden" style={{ color: "var(--accent-ink)" }}>
            {workerName}
          </span>
        )}
        {/* "block" and "line-clamp-3" both set display, and .block comes later in the built CSS:
            together the clamp never applied. Closed is the clamp alone, open is a plain block. */}
        <span className={`whitespace-pre-line break-words ${expanded ? "block" : "line-clamp-3"}`}>{note}</span>
      </span>
    </button>
  );
}
