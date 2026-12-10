"use client";

/**
 * S3-WEB-19 "Tiền của công trình đi đâu" of one site (po.md §17.7 row 1;
 * gate C6, C8, C9; PO W3-2, W3-5, W3-6b). Reads two answers of the server:
 * the invoice list's `money_flow` + `spent_by_purse_and_type` (back end C6)
 * and the site's Hoàn tiền summary (`project_id`, gate C7) for the two
 * "Chờ hoàn tiền" rows. The web prints the server's figures and adds nothing.
 *
 * Forms (C9, a container rule): below 1 000 px of content width the list
 * form; from 1 000 px "Dạng bảng". While the company purse is below zero
 * there is no picture (C8) and, from 1 000 px only, the one sentence of W3-2
 * stands over "Dạng bảng". Otherwise, from 1 000 px, the ribbon picture opens
 * one card with "Dạng bảng", "Chờ hoàn tiền" and the legend (D3 01:58Z);
 * "Đọc thế nào" and "Cộng lại khớp từng xu" are the two cards under it.
 *
 * States (§17.2 rule 8): loading block, "Không tải được" (or offline) with
 * "Thử lại"; the server's `balanced: false`, an unknown kind of money or an
 * unreadable amount give the same error state (TL 23:15Z, 23:31Z; gate C13).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { fetchInvoicesWithMeta } from "@/lib/api/invoice-api";
import { fetchRefundableExpenses } from "@/lib/api/billing/refundable-invoices";
import { buildMoneyFlow, buildPendingRefunds, type MoneyFlowRows, type PendingRefunds } from "@/lib/diagrams/money-flow";
import { DiagramError, DiagramHeading, DiagramLoading } from "./diagram-shell";
import { MoneyFlowBelowZeroNote, MoneyFlowIdentity, MoneyFlowList, MoneyFlowPending, MoneyFlowTable } from "./money-flow-list";
import { MoneyFlowLegend, MoneyFlowPicture, MoneyFlowReadHow } from "./money-flow-picture";

/** C9: the list form replaces the picture below this content width (CSS px of the diagram's box). */
export const MONEY_FLOW_WIDE_MIN = 1000;

type LoadState =
  | { kind: "loading" }
  | { kind: "error"; offline: boolean }
  | { kind: "ready"; model: MoneyFlowRows; pending: PendingRefunds | null; pendingFailed: boolean };

/** The content width of an element, followed as it changes (null until measured). */
function useContentWidth(): [(el: HTMLDivElement | null) => void, number | null] {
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

export function MoneyFlowDiagram({ projectId, siteName }: { projectId: string; siteName: string }) {
  const t = useTranslations("diagrams.moneyFlow");
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [asOf] = useState(() => new Date());
  const [boxRef, width] = useContentWidth();

  const load = useCallback(async () => {
    setState({ kind: "loading" });
    const [flow, refunds] = await Promise.allSettled([
      fetchInvoicesWithMeta(projectId),
      fetchRefundableExpenses({ projectId, limit: 1 }),
    ]);
    if (flow.status === "rejected") {
      setState({ kind: "error", offline: typeof navigator !== "undefined" && navigator.onLine === false });
      return;
    }
    const model = buildMoneyFlow(flow.value.money_flow, flow.value.spent_by_purse_and_type);
    if (model.status !== "ok") {
      setState({ kind: "error", offline: false });
      return;
    }
    const pending = refunds.status === "fulfilled" ? buildPendingRefunds(refunds.value.summary) : null;
    setState({ kind: "ready", model, pending, pendingFailed: pending === null });
  }, [projectId]);

  useEffect(() => {
    // Load on mount and when the site changes; setState runs after the awaits.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  // The server's business day of the answer (`money_flow.as_of`) once loaded; the Paris day of the clock before.
  const heading = (
    <DiagramHeading
      title={t("title")}
      site={siteName}
      asOf={(state.kind === "ready" && state.model.asOf) || asOf}
      subtitle={(site, date) => t("subtitle", { site, date })}
    />
  );

  if (state.kind === "loading") return <DiagramLoading />;
  if (state.kind === "error") {
    return (
      <>
        {heading}
        <DiagramError offline={state.offline} onRetry={() => void load()} />
      </>
    );
  }

  const { model, pending, pendingFailed } = state;
  const wide = width !== null && width >= MONEY_FLOW_WIDE_MIN;
  return (
    <>
      {heading}
      <div ref={boxRef} data-testid="money-flow-box" data-form={width === null ? "unmeasured" : wide ? "wide" : "list"}>
        {width === null ? null : wide ? (
          <div className="space-y-6">
            {/* One card as drawn (D3 01:58Z): the picture when the model says it can be drawn, then "Dạng bảng",
                its text alternative, "Chờ hoàn tiền" and the legend. Without a picture "Dạng bảng" opens it. */}
            <div className="folio-card space-y-6 p-6">
              {model.picture && <MoneyFlowPicture model={model} site={siteName} />}
              {/* W3-2: the sentence names the company purse below zero only; other cases without a picture have none. */}
              {model.companyBelowZero !== null && <MoneyFlowBelowZeroNote />}
              <MoneyFlowTable model={model} withPicture={model.picture} />
              <MoneyFlowPending pending={pending} failed={pendingFailed} />
              {/* PO W6-6: the legend and "Đọc thế nào" go with the picture only (D3's money-flow-1280). */}
              {model.picture && <MoneyFlowLegend model={model} />}
            </div>
            {model.picture ? (
              <div className="grid grid-cols-2 gap-4">
                <MoneyFlowReadHow />
                <MoneyFlowIdentity model={model} />
              </div>
            ) : (
              <MoneyFlowIdentity model={model} />
            )}
          </div>
        ) : (
          <MoneyFlowList model={model} pending={pending} pendingFailed={pendingFailed} />
        )}
      </div>
    </>
  );
}
