"use client";

/**
 * S3-WEB-19 shell, shared by the four diagrams (po.md §17.7): the page frame,
 * the heading block (title, "{site} · đến {date} · đơn vị: euro") and the
 * three states of §17.2 rule 8 (loading block of the final size, never
 * "0,00 €"; "Không tải được" or "Không tải được vì mất mạng" with "Thử lại";
 * the owner's notes of the v2 images are not built, rule 1).
 */
import { useCallback, useRef, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/utils/formatters";
import { parisDayKey } from "@/lib/utils/paris-day";

/**
 * The content width of an element in CSS px, followed as it changes (null until measured): the
 * container rule of the list forms (C9) reads the diagram's own box, not the window.
 */
export function useContentWidth(): [(el: HTMLDivElement | null) => void, number | null] {
  const [width, setWidth] = useState<number | null>(null);
  const observer = useRef<ResizeObserver | null>(null);
  const ref = useCallback((el: HTMLDivElement | null) => {
    observer.current?.disconnect();
    observer.current = null;
    if (!el) return;
    setWidth(el.clientWidth);
    if (typeof ResizeObserver !== "undefined") {
      observer.current = new ResizeObserver(() => setWidth(el.clientWidth));
      observer.current.observe(el);
    }
  }, []);
  return [ref, width];
}

export function DiagramShell({ children }: { children: ReactNode }) {
  return (
    <div className="space-y-6 p-6" data-testid="diagram-shell">
      {children}
    </div>
  );
}

export function DiagramHeading({
  title,
  site,
  asOf,
  subtitle,
}: {
  title: string;
  site: string;
  /** The reader's clock (printed as its day in France), or the server's business day "YYYY-MM-DD", printed as it is. */
  asOf: Date | string;
  /** A diagram's own line under the title (the money flow says "từ đầu công trình đến"); default: the shell's. */
  subtitle?: (site: string, date: string) => string;
}) {
  const t = useTranslations("diagrams.shell");
  // The server's day when it gives one; else the day in France, never the reader's clock (TL 00:00Z):
  // at 23:30Z on the 8th the heading says the 9th.
  const date = formatDate(typeof asOf === "string" ? asOf : parisDayKey(asOf));
  return (
    <header className="space-y-1">
      <h1 className="font-serif text-step-6 font-semibold" style={{ color: "var(--ink)" }}>
        {title}
      </h1>
      <p className="text-step-2" style={{ color: "var(--muted)" }} data-testid="diagram-subtitle">
        {subtitle ? subtitle(site, date) : t("subtitle", { site, date })}
      </p>
    </header>
  );
}

/** Loading: a grey block of the diagram's size, no figure, no shimmer under reduced motion. */
export function DiagramLoading({ height = 560 }: { height?: number }) {
  const t = useTranslations("diagrams.shell");
  return (
    <div
      role="status"
      aria-label={t("loading")}
      className="w-full rounded-[16px] motion-safe:animate-pulse"
      style={{ height, background: "var(--muted-bg)" }}
      data-testid="diagram-loading"
    />
  );
}

export function DiagramError({ offline, onRetry }: { offline: boolean; onRetry: () => void }) {
  const t = useTranslations("diagrams.shell");
  return (
    <div className="folio-card flex flex-wrap items-center gap-3 p-6" role="alert" data-testid="diagram-error">
      <span style={{ color: "var(--ink)" }}>{offline ? t("offline") : t("loadError")}</span>
      <Button variant="outline" size="sm" onClick={onRetry}>
        {t("retry")}
      </Button>
    </div>
  );
}
