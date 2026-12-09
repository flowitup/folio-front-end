"use client";

import type { RefObject } from "react";
import { Info } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Explainer, type ExplainerState, type ExplainerTerm } from "@/components/explainer/explainer";
import { buildLaborUnpaidExplainer } from "@/lib/dashboard/labor-unpaid-explainer";
import type { LaborByMonthResponse } from "@/lib/dashboard/site-blocks";
import { formatDate, formatMoney } from "@/lib/utils/formatters";

/**
 * The (i) "Số này tính thế nào: Lương chưa trả" at the end of "Cộng {n} tháng ·
 * còn nợ" in block 1 "Lương theo tháng" (S3-WEB-20, tl-plan §8.1 piece 1;
 * po.md §11.4 row 4; D3 image `web-explainers/luong-chua-tra-1280`):
 * month + month = the total owed, from `buildLaborUnpaidExplainer` (the
 * block's own answer). The result is `figure`, the footer's amount exactly as
 * printed, and it must be the same answer's `totals.owed`, else the error
 * state. Nothing owed: renders nothing; no answer yet: renders nothing (the
 * block mounts it in its ready state only).
 */
export interface LaborUnpaidExplainerProps {
  /** The block's own answer (`GET /projects/<id>/labor-owed-workers`); null while it loads: no (i). */
  input: LaborByMonthResponse | null;
  /** The footer's amount exactly as printed beside the (i) ("13 750,00 €"). */
  figure: string;
  siteName?: string | null;
  /** The site's Nhân công page, written as the block's own link (`/projects/{id}/labor`); null: no button. */
  laborHref?: string | null;
  onRetry?: () => void;
  /** The block of the figure: the dialog opens right of it (or under it). */
  anchorRef?: RefObject<HTMLElement | null>;
  className?: string;
}

/**
 * A part's name breaks only after a "·" (D3's gate change, PO 4b): the words
 * between two dots stay on one line, and a dot never starts a line.
 */
export function keepSegmentsWhole(text: string): string {
  return text
    .split(" · ")
    .map((segment) => segment.replace(/ /g, "\u00a0"))
    .join("\u00a0· ");
}

export function LaborUnpaidExplainer({
  input,
  figure,
  siteName,
  laborHref = null,
  onRetry,
  anchorRef,
  className,
}: LaborUnpaidExplainerProps) {
  const t = useTranslations("explainer.laborUnpaid");
  const tBank = useTranslations("explainer.bank");
  if (!input) return null;
  const model = buildLaborUnpaidExplainer(input);
  if (model.status === "none") return null;
  // The result printed is the footer's own string: it must be this answer's `totals.owed`.
  const ready = model.status === "ready" && formatMoney(model.total) === figure ? model : null;

  const state = (): ExplainerState => {
    if (!ready) return { status: "error" };
    const asOf = formatDate(ready.asOf);
    const months: ExplainerTerm[] = ready.parts.map((p) => ({
      key: `month-${p.month}`,
      amount: formatMoney(p.owed),
      label: keepSegmentsWhole(
        p.isCurrent ? t("monthOwedUntil", { month: p.label, date: asOf }) : t("monthOwed", { month: p.label })
      ),
    }));
    const [first, ...added] = months;
    if (!first) return { status: "error" };
    return {
      status: "ready",
      equation: {
        start: first,
        // `minus` holds the months added to the first (operator "+"); its rename waits for the freeze (TL 00:42Z).
        minus: added,
        operator: "+",
        result: { key: "result", amount: figure, label: t("figure") },
        reading: t("reading", {
          parts: ready.parts
            .map((p) => t("readingPart", { month: p.label, amount: formatMoney(p.owed) }))
            .join(` ${t("readingJoin")} `),
          result: figure,
        }),
      },
    };
  };

  const day = /^\d{4}-\d{2}-\d{2}$/.test(input.as_of ?? "") ? formatDate(input.as_of) : null;
  const context = day
    ? siteName
      ? tBank("context", { site: siteName, date: day })
      : tBank("contextNoSite", { date: day })
    : (siteName ?? null);

  return (
    <Explainer
      figure={t("figure")}
      context={context}
      state={state}
      onRetry={onRetry}
      variant="icon"
      placement="beside"
      anchorRef={anchorRef}
      className={className}
      data-testid="labor-explainer"
    >
      {(close) => {
        if (!ready) return null;
        const notes = ready.notInSum.map((n) =>
          n.kind === "overpaid"
            ? t("overpaid", { month: n.label, amount: formatMoney(n.amount) })
            : t("paidInFull", { month: n.label })
        );
        return (
          <>
            {notes.length > 0 ? (
              <div
                className="mt-3 flex items-start gap-2.5 rounded-[12px] border border-dashed border-[var(--line-strong)] px-3 py-2.5 text-step-2"
                data-testid="labor-explainer-not-in-sum"
              >
                <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                <p className="min-w-0">
                  <b>{t("notInSum")}</b> {notes.join(" ")}
                </p>
              </div>
            ) : null}
            {laborHref ? (
              <div className="mt-3.5 flex flex-wrap gap-2">
                <Link href={laborHref} onClick={close} className="btn btn-ghost" data-testid="labor-explainer-link-labor">
                  {t("openLabor")}
                </Link>
              </div>
            ) : null}
          </>
        );
      }}
    </Explainer>
  );
}
