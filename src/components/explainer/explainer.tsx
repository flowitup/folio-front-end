"use client";

import { useId, useState, type ReactNode } from "react";
import * as PopoverPrimitive from "@radix-ui/react-popover";
import { Info, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/**
 * "Số này tính thế nào" (S3-WEB-20, po.md §17.8 and §17.2 rule 11): the (i)
 * beside a figure and the calculation it opens.
 *
 * - The (i) is a button named "Số này tính thế nào: {tên số}". Only it opens
 *   the calculation: the figure, its rows and tiles keep the taps they had.
 * - The calculation is a dialog anchored to its button (a Radix popover in
 *   modal mode: `role="dialog"`, portalled to the body, so it is drawn at
 *   zoom 1 while the button sits in the 0.9 content), with a close button;
 *   focus stays inside while it is open and goes back to the (i) when it
 *   closes; Escape closes it.
 * - Each equation is also one sentence ("Đọc là: …"), given by the caller.
 * - The parts come from the caller, already formatted from the same API
 *   answer as the figure ("không tính lại"). The caller decides whether the
 *   parts are complete; when one is missing it passes the error state and
 *   the dialog shows "Không tải được", never an equation with a gap.
 *
 * Sizes are px on screen (the content is at zoom 1; the button divides by
 * `--zoom-here`, as the pieces of S3-WEB-2 do).
 */

/** One box of the equation: an amount as shown, its name, one muted line. */
export interface ExplainerTerm {
  key: string;
  /** The amount, formatted as everywhere ("185 000,00 €"). */
  amount: string;
  label: string;
  detail?: string | null;
}

export interface ExplainerEquation {
  /** What the figure starts from (the credit, the budget). */
  start: ExplainerTerm;
  /** The parts taken away from it, in order. */
  minus: ExplainerTerm[];
  /** The figure itself: its amount is the same string as the figure beside the (i). */
  result: ExplainerTerm;
  /** The equation as one sentence, "Đọc là: …". */
  reading: string;
}

export type ExplainerState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; equation: ExplainerEquation };

export interface ExplainerProps {
  /** The figure's name ("Chưa giải ngân"): the button's name and the dialog's title. */
  figure: string;
  /** One muted line under the title ("Nhà 5 – Vitry · đến 08/12/2026"). */
  context?: string | null;
  /**
   * What the dialog shows. A function is called only while the dialog is
   * open, so a closed (i) costs nothing.
   */
  state: ExplainerState | (() => ExplainerState);
  /** "Thử lại" in the error state; without it the error has no button. */
  onRetry?: () => void;
  /** "labelled": (i) and "Số này tính thế nào" (a card header); "icon": a 32 px (i) beside a label. */
  variant?: "labelled" | "icon";
  /** Notes and links under the equation; drawn only with a ready equation. Gets a closer for links that navigate. */
  children?: ReactNode | ((close: () => void) => ReactNode);
  className?: string;
  "data-testid"?: string;
}

export function Explainer({
  figure,
  context,
  state,
  onRetry,
  variant = "labelled",
  children,
  className,
  "data-testid": testId = "explainer",
}: ExplainerProps) {
  const t = useTranslations("explainer");
  const tCommon = useTranslations("common");
  const [open, setOpen] = useState(false);
  const titleId = useId();
  const readingId = useId();
  const close = () => setOpen(false);
  const current = open ? (typeof state === "function" ? state() : state) : null;

  return (
    <PopoverPrimitive.Root open={open} onOpenChange={setOpen} modal>
      <PopoverPrimitive.Trigger asChild>
        <button
          type="button"
          aria-label={t("triggerName", { name: figure })}
          data-testid={`${testId}-trigger`}
          className={cn(
            "inline-flex shrink-0 items-center justify-center rounded-[calc(8px/var(--zoom-here))] text-[var(--accent-ink)] outline-none transition-colors hover:bg-[var(--accent-tint)] focus-visible:ring-2 focus-visible:ring-[var(--accent-ink)] data-[state=open]:ring-2 data-[state=open]:ring-[var(--ink)]",
            variant === "labelled"
              ? "h-[calc(32px/var(--zoom-here))] gap-[calc(6px/var(--zoom-here))] px-[calc(10px/var(--zoom-here))] text-step-2 font-medium whitespace-nowrap"
              : "size-[calc(32px/var(--zoom-here))]",
            className
          )}
        >
          <Info aria-hidden="true" className="size-[calc(16px/var(--zoom-here))]" />
          {variant === "labelled" ? <span>{t("trigger")}</span> : null}
        </button>
      </PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          side="bottom"
          align="end"
          sideOffset={8}
          collisionPadding={16}
          aria-labelledby={titleId}
          aria-describedby={current?.status === "ready" ? readingId : undefined}
          data-testid={testId}
          className="z-50 w-[min(900px,calc(100vw-32px))] max-h-[var(--radix-popover-content-available-height)] overflow-y-auto rounded-[12px] border border-[var(--line)] bg-[var(--card-paper)] p-5 text-[var(--ink)] shadow-[0_18px_50px_-20px_rgba(26,26,26,.45)] outline-none"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 id={titleId} className="text-step-4 font-semibold">
                {t("title", { name: figure })}
              </h2>
              {context ? <p className="text-step-1 text-[var(--muted)]">{context}</p> : null}
            </div>
            <PopoverPrimitive.Close
              aria-label={tCommon("close")}
              data-testid={`${testId}-close`}
              className="inline-flex size-8 shrink-0 items-center justify-center rounded-full text-[var(--ink)] outline-none hover:bg-[var(--paper-2)] focus-visible:ring-2 focus-visible:ring-[var(--accent-ink)]"
            >
              <X aria-hidden="true" className="size-[18px]" />
            </PopoverPrimitive.Close>
          </div>

          {current?.status === "ready" ? (
            <>
              <EquationRow equation={current.equation} testId={testId} />
              <p id={readingId} className="mt-2 text-step-1 text-[var(--muted)]" data-testid={`${testId}-reading`}>
                {current.equation.reading}
              </p>
              {typeof children === "function" ? children(close) : children}
            </>
          ) : current?.status === "error" ? (
            onRetry ? (
              <ErrorState
                className="mt-4"
                title={t("errorTitle")}
                description={t("errorBody")}
                retryLabel={t("retry")}
                onRetry={onRetry}
                data-testid={`${testId}-error`}
              />
            ) : (
              <div role="alert" className="mt-4" data-testid={`${testId}-error`}>
                <p className="text-step-3 font-semibold">{t("errorTitle")}</p>
                <p className="text-step-2 text-[var(--muted)]">{t("errorBody")}</p>
              </div>
            )
          ) : current?.status === "loading" ? (
            <div aria-busy="true" aria-label={t("loading")} className="mt-3.5 flex gap-3" data-testid={`${testId}-loading`}>
              {[0, 1, 2, 3, 4].map((i) => (
                <Skeleton key={i} className="h-[84px] flex-1" />
              ))}
            </div>
          ) : null}
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}

/** The boxes: start − part − part … = result. The operators are drawn, the sentence says them. */
function EquationRow({ equation, testId }: { equation: ExplainerEquation; testId: string }) {
  const boxes: { term: ExplainerTerm; op: "−" | "=" | null; result?: boolean }[] = [
    { term: equation.start, op: null },
    ...equation.minus.map((term) => ({ term, op: "−" as const })),
    { term: equation.result, op: "=" as const, result: true },
  ];
  return (
    <div className="mt-3.5 flex flex-col items-stretch lg:flex-row" data-testid={`${testId}-equation`}>
      {boxes.map(({ term, op, result }) => (
        <div
          key={term.key}
          className={cn(
            "flex flex-col items-stretch lg:flex-row",
            // The result never shrinks below its own amount: a figure is never cut.
            result ? "lg:min-w-max lg:flex-[1.3_1_0%]" : "lg:min-w-0 lg:flex-1"
          )}
        >
          {op ? (
            <span
              aria-hidden="true"
              className="self-center px-2 py-1 text-step-5 font-semibold text-[var(--muted)]"
            >
              {op}
            </span>
          ) : null}
          <div
            className={cn(
              "min-w-0 flex-1 rounded-[12px] p-3",
              result ? "bg-[var(--hero)] text-[var(--hero-ink)]" : "bg-[var(--paper-2)] text-[var(--ink)]"
            )}
            data-testid={result ? `${testId}-result` : `${testId}-part-${term.key}`}
          >
            <div
              className={cn("num whitespace-nowrap font-semibold", result ? "text-step-5" : "text-step-4")}
              data-testid={result ? `${testId}-result-amount` : undefined}
            >
              {term.amount}
            </div>
            <div
              className={cn(
                "mt-0.5 text-step-2 font-medium",
                result ? "text-[var(--hero-muted)]" : "text-[var(--ink)]"
              )}
            >
              {term.label}
            </div>
            {term.detail ? <div className="text-step-1 text-[var(--muted)]">{term.detail}</div> : null}
          </div>
        </div>
      ))}
    </div>
  );
}
