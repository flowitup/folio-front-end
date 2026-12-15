"use client";

/**
 * "Xem để in": pick the kind of sheet, see it as it will print, print it.
 * And the print-only copy of the sheet, which is all that reaches the paper.
 */

import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";
import { Printer } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { useHydrated } from "@/hooks/use-hydrated";
import { PrintSheet, type PrintVariant } from "./print-sheet";
import { useWeekPlanContext } from "./week-plan-context";
import styles from "./week-plan.module.css";

interface SheetInfo {
  variant: PrintVariant;
  projectName: string;
  projectAddress: string | null;
  author: string;
}

const VARIANTS = ["compare", "blank"] as const;

export function PrintView({
  onVariantChange,
  onPrint,
  ...sheet
}: SheetInfo & { onVariantChange: (variant: PrintVariant) => void; onPrint: () => void }) {
  const t = useTranslations("labor.weekPlan.printView");
  const { weekNumber } = useWeekPlanContext();
  const previewRef = useRef<HTMLDivElement>(null);

  // The sheet is 297 mm wide whatever the screen: scale it down to fit the preview.
  useEffect(() => {
    const preview = previewRef.current;
    if (!preview) return;
    const fit = () => {
      const page = preview.firstElementChild as HTMLElement | null;
      if (!page) return;
      page.style.zoom = "";
      const style = getComputedStyle(preview);
      const available = preview.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      const full = page.offsetWidth;
      if (full > 0 && available > 0) page.style.zoom = String(Math.min(1, available / full));
    };
    fit();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(fit);
    observer.observe(preview);
    return () => observer.disconnect();
  }, [sheet.variant]);

  return (
    <>
      <section className={cn("folio-card", styles.printbar)}>
        <div className={styles.pbL}>
          {/* Two exclusive choices, like the tabs above; pressed state says which one is on. */}
          <div className={cn("seg", styles.variantTabs)} role="group" aria-label={t("variantAria")}>
            {VARIANTS.map((variant) => (
              <button
                key={variant}
                type="button"
                className={sheet.variant === variant ? "on" : ""}
                aria-pressed={sheet.variant === variant}
                onClick={() => onVariantChange(variant)}
                data-testid={`wp-print-variant-${variant}`}
              >
                {t(variant)}
              </button>
            ))}
          </div>
          <p>{t("hint", { week: weekNumber })}</p>
        </div>
        <Button type="button" onClick={onPrint}>
          <Printer aria-hidden />
          {t("printOrPdf")}
        </Button>
      </section>
      <div className={styles.preview} ref={previewRef} data-testid="wp-print-preview">
        <PrintSheet {...sheet} />
      </div>
    </>
  );
}

/**
 * Page rules for printing the sheet. They live in a <style> inside the
 * print-only copy, so they exist only while the weekly plan is on screen and
 * no other page of the app prints in landscape because of them.
 */
const PRINT_CSS = `
@page { size: A4 landscape; margin: 8mm; }
@media print {
  html, body { background: #fff !important; background-image: none !important; height: auto !important; overflow: visible !important; }
  body > *:not([data-week-plan-print]) { display: none !important; }
}
`;

/** The copy that is printed: hidden on screen, the only thing on the page in print. */
export function PrintRoot(sheet: SheetInfo) {
  const hydrated = useHydrated();
  if (!hydrated) return null;
  return createPortal(
    <div className={styles.printRoot} data-week-plan-print="">
      <style>{PRINT_CSS}</style>
      <PrintSheet {...sheet} />
    </div>,
    document.body,
  );
}
