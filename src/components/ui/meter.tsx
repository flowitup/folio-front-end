import * as React from "react";
import { cn } from "@/lib/utils";

export interface MeterSegment {
  /** Stable key (a purse id, for example). */
  key: string;
  /** Amount of this part, in the same unit as `max`. */
  value: number;
  /** Fill colour of the part: a token such as "var(--ink)" or "var(--series-1)". */
  color: string;
  /** Legend text written by the caller, share included ("Quỹ công ty 47 %"). */
  legend: string;
}

export interface MeterProps {
  /** The whole (the budget). A meter with max <= 0 draws an empty track. */
  max: number;
  /** One fill: the amount used. Ignored when `segments` is given. */
  value?: number;
  /** A fill split by purse, drawn in order with a 2 px gap. */
  segments?: MeterSegment[];
  /** "light" on a card (default) or "hero" on the dark money band. */
  tone?: "light" | "hero";
  /** The sentence a screen reader reads ("Đã dùng 47 % ngân sách"), from the caller. */
  valueText: string;
  /** Accessible name of the meter, from the caller. */
  label: string;
  /** Legend for a single fill; for segments each part's own legend is used. */
  legend?: string;
  className?: string;
  "data-testid"?: string;
}

const TICKS = [10, 20, 30, 40, 50, 60, 70, 80, 90];

function share(part: number, whole: number): number {
  if (!(whole > 0) || !(part > 0)) return 0;
  return (part / whole) * 100;
}

/** A CSS width in % without float noise (28.000000000000004% → 28%). */
function pct(n: number): string {
  return `${Number(n.toFixed(4))}%`;
}

/**
 * The "thước dây" meter of design-spec §2.2 (L9): one way to show "used of
 * the whole". A 10 px track with a tick every 10 %, an ink fill (orange on
 * the hero, danger when over the whole), or parts split by purse, and a
 * legend in words under it, always, so the share is never colour alone.
 * Rings, donuts and hatched bars give way to it. No words are added here:
 * every text comes from the caller.
 */
export function Meter({
  max,
  value = 0,
  segments,
  tone = "light",
  valueText,
  label,
  legend,
  className,
  "data-testid": testId = "meter",
}: MeterProps) {
  const parts = segments?.filter((s) => s.value > 0) ?? [];
  const total = segments ? parts.reduce((sum, s) => sum + s.value, 0) : Math.max(0, value);
  const over = max > 0 && total > max;
  // Over the whole, the parts are scaled so they still fill the track.
  const scale = over ? max / total : 1;
  const onHero = tone === "hero";
  const singleFill = over ? "var(--negative)" : onHero ? "var(--accent)" : "var(--ink)";

  const legendItems: { key: string; color: string; text: string }[] = segments
    ? parts.map((s) => ({ key: s.key, color: s.color, text: s.legend }))
    : legend
      ? [{ key: "used", color: singleFill, text: legend }]
      : [];

  return (
    <div data-slot="meter" data-testid={testId} data-over={over || undefined} className={cn("w-full", className)}>
      <div
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={Math.max(0, max)}
        aria-valuenow={Math.min(total, Math.max(0, max))}
        aria-valuetext={valueText}
        className={cn(
          "relative h-[calc(10px/var(--zoom-here))] w-full overflow-hidden rounded-[calc(5px/var(--zoom-here))]",
          onHero ? "bg-[var(--hero-track)]" : "bg-[var(--paper-2)]"
        )}
      >
        <div className="absolute inset-0 flex gap-[calc(2px/var(--zoom-here))]">
          {segments
            ? parts.map((s) => (
                <span
                  key={s.key}
                  data-testid={`${testId}-part`}
                  className="h-full min-w-[calc(4px/var(--zoom-here))] shrink-0"
                  style={{ width: pct(share(s.value * scale, max)), background: s.color }}
                />
              ))
            : total > 0 && (
                <span
                  data-testid={`${testId}-fill`}
                  className="h-full min-w-[calc(4px/var(--zoom-here))] shrink-0"
                  style={{ width: pct(Math.min(100, share(total, max))), background: singleFill }}
                />
              )}
        </div>
        {TICKS.map((at) => (
          <span
            key={at}
            aria-hidden="true"
            data-testid={`${testId}-tick`}
            className={cn(
              "absolute inset-y-0 w-px",
              onHero ? "bg-[rgba(26,26,26,0.5)]" : "bg-[rgba(255,255,255,0.55)]"
            )}
            style={{ left: `${at}%` }}
          />
        ))}
      </div>
      {legendItems.length > 0 && (
        <ul
          className={cn(
            "mt-[calc(8px/var(--zoom-here))] flex flex-wrap gap-x-[calc(16px/var(--zoom-here))] gap-y-[calc(4px/var(--zoom-here))] text-step-1",
            onHero ? "text-[var(--hero-muted)]" : "text-[var(--muted)]"
          )}
        >
          {legendItems.map((item) => (
            <li key={item.key} className="inline-flex items-center gap-[calc(6px/var(--zoom-here))]">
              <span
                aria-hidden="true"
                className="size-[calc(8px/var(--zoom-here))] shrink-0 rounded-[calc(2px/var(--zoom-here))]"
                style={{ background: item.color }}
              />
              <span className="num">{item.text}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
