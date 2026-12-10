"use client";
/**
 * S3-WEB-18 block 1, "Lương theo tháng" (sprint-3/po.md §17.6; drawing
 * sprint-4/design/site-blocks/, gate changes PO 2a / 4a, DL 2.2 / 2.3, TL C3).
 *
 * One row per service month: the month, a bar (earned box, paid fill,
 * overpaid tail; decoration only, every figure is in the text), the line
 * "Phát sinh … · đã trả …" and one pill ("Đã trả đủ" or "Còn nợ …") that
 * never wraps; the pill column takes the width of its longest pill. The
 * footer is "Cộng {n} tháng · còn nợ" with `totals.owed`, then "Phát sinh … ·
 * đã trả …." and, when the two do not subtract to what is owed, the reason
 * (the money overpaid in a month is never set off against another month).
 * Earned minus paid is never printed. Every amount is a server string.
 * BE's (i) "Lương chưa trả" (S3-WEB-20 piece 1) ends "Cộng {n} tháng · còn
 * nợ": it reads the block's own answer, its result is the footer's amount as
 * printed, and it opens against the footer row.
 *
 * States (§17.2 rule 8): a grey block of the final size while loading,
 * "Không tải được" (or "… vì mất mạng") with "Thử lại" inside the card, the
 * empty case in words. A 403 means the caller may not see wages: the block is
 * absent and tells its parent so.
 */
import * as React from "react";
import { useTranslations } from "next-intl";
import { ArrowRight, Check, HandCoins, Lock } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { ErrorState } from "@/components/ui/error-state";
import { LaborUnpaidExplainer } from "@/components/explainer/labor-unpaid-explainer";
import { ApiError } from "@/lib/api/http";
import {
  buildWagesBlock,
  fetchClosedMonths,
  fetchLaborByMonth,
  type LaborByMonthResponse,
  type WagesBlockView,
  type WagesMonthView,
} from "@/lib/dashboard/site-blocks";
import { formatDate, formatMoney } from "@/lib/utils/formatters";
import { cn } from "@/lib/utils";

type State =
  | { kind: "loading" }
  | { kind: "ready"; view: WagesBlockView; closedKnown: boolean; data: LaborByMonthResponse }
  | { kind: "error"; offline: boolean }
  | { kind: "absent" };

export interface WagesByMonthBlockProps {
  projectId: string;
  /** The site's name, for the context line of the (i) "Lương chưa trả". */
  siteName?: string | null;
  /** Called once when the block has nothing to show to this caller (403, or no month table). */
  onAbsent?: () => void;
}

export function WagesByMonthBlock({ projectId, siteName = null, onAbsent }: WagesByMonthBlockProps) {
  const [state, setState] = React.useState<State>({ kind: "loading" });
  const onAbsentRef = React.useRef(onAbsent);
  React.useEffect(() => {
    onAbsentRef.current = onAbsent;
  }, [onAbsent]);

  const load = React.useCallback(async () => {
    setState({ kind: "loading" });
    try {
      const [data, closed] = await Promise.all([
        fetchLaborByMonth(projectId),
        // The closed months only add the lock mark: without them the block still shows.
        fetchClosedMonths(projectId).catch(() => null),
      ]);
      const view = buildWagesBlock(data, closed ?? []);
      if (!view) {
        setState({ kind: "absent" });
        onAbsentRef.current?.();
        return;
      }
      setState({ kind: "ready", view, closedKnown: closed !== null, data });
    } catch (error) {
      if (error instanceof ApiError && error.status === 403) {
        setState({ kind: "absent" });
        onAbsentRef.current?.();
        return;
      }
      setState({ kind: "error", offline: typeof navigator !== "undefined" && navigator.onLine === false });
    }
  }, [projectId]);

  React.useEffect(() => {
    void load();
  }, [load]);

  if (state.kind === "absent") return null;
  return (
    <WagesCard projectId={projectId} view={state.kind === "ready" ? state.view : null}>
      {state.kind === "loading" ? <WagesLoading /> : null}
      {state.kind === "error" ? <WagesError offline={state.offline} onRetry={() => void load()} /> : null}
      {state.kind === "ready" ? (
        <WagesBody
          view={state.view}
          closedKnown={state.closedKnown}
          unpaid={{
            input: state.data,
            siteName,
            laborHref: `/projects/${projectId}/labor`,
            onRetry: () => void load(),
          }}
        />
      ) : null}
    </WagesCard>
  );
}

function WagesCard({
  projectId,
  view,
  children,
}: {
  projectId: string;
  view: WagesBlockView | null;
  children: React.ReactNode;
}) {
  const t = useTranslations("siteBlocks.wages");
  const titleId = React.useId();
  return (
    <section
      aria-labelledby={titleId}
      data-testid="site-block-wages"
      className="folio-card flex min-w-0 flex-col gap-[calc(12px/var(--zoom-here))] p-[calc(16px/var(--zoom-here))]"
    >
      <div className="flex flex-wrap items-start justify-between gap-[calc(8px/var(--zoom-here))]">
        <div className="min-w-0">
          <h3 id={titleId} className="text-step-4 font-semibold text-[var(--ink)]">
            {t("title")}
          </h3>
          {view && view.firstLabel ? (
            <p className="text-step-1 text-[var(--muted)]" data-testid="site-block-wages-subtitle">
              {t("subtitle", { from: view.firstLabel, to: formatDate(view.asOf) })}
            </p>
          ) : null}
        </div>
        <Link
          href={`/projects/${projectId}/labor`}
          className="inline-flex min-h-[calc(24px/var(--zoom-here))] items-center gap-[calc(4px/var(--zoom-here))] rounded-[calc(8px/var(--zoom-here))] text-step-2 font-medium text-[var(--ink)] underline-offset-4 hover:underline"
        >
          {t("open")}
          <ArrowRight aria-hidden className="size-[calc(14px/var(--zoom-here))]" />
        </Link>
      </div>
      {children}
    </section>
  );
}

function WagesLoading() {
  const t = useTranslations("siteBlocks.wages");
  return (
    <div
      role="status"
      aria-label={t("loading")}
      data-testid="site-block-wages-loading"
      className="h-[calc(320px/var(--zoom-here))] w-full rounded-[calc(12px/var(--zoom-here))] bg-[var(--paper-2)] motion-safe:animate-pulse"
    />
  );
}

function WagesError({ offline, onRetry }: { offline: boolean; onRetry: () => void }) {
  const t = useTranslations("siteBlocks");
  return (
    <ErrorState
      title={offline ? t("offline") : t("loadError")}
      retryLabel={t("retry")}
      onRetry={onRetry}
      data-testid="site-block-wages-error"
    />
  );
}

function WagesBody({
  view,
  closedKnown,
  unpaid,
}: {
  view: WagesBlockView;
  closedKnown: boolean;
  /** The (i) after "Cộng {n} tháng · còn nợ": the block's own answer; its result is the footer's amount as printed. */
  unpaid?: { input: LaborByMonthResponse; siteName: string | null; laborHref: string; onRetry: () => void };
}) {
  const t = useTranslations("siteBlocks.wages");
  const totalRef = React.useRef<HTMLDivElement>(null);
  if (view.months.length === 0) {
    return (
      <p className="text-step-2 text-[var(--muted)]" data-testid="site-block-wages-empty">
        {t("empty")}
      </p>
    );
  }
  const lock = () => (
    <Lock aria-hidden className="inline size-[calc(12px/var(--zoom-here))] align-[-0.1em] text-[var(--muted)]" />
  );
  const anyClosed = view.months.some((m) => m.closed);
  const owed = formatMoney(view.totals.owed);
  const why =
    view.needsWhy && view.overpaidMonths.length > 0
      ? ` ${t("why", {
          amount: formatMoney(view.totals.overpaid),
          months: view.overpaidMonths.map((m) => m.label).join(", "),
        })}`
      : "";
  return (
    <>
      <ul
        aria-hidden
        className="flex flex-wrap gap-x-[calc(16px/var(--zoom-here))] gap-y-[calc(4px/var(--zoom-here))] text-step-1 text-[var(--muted)]"
      >
        <li className="inline-flex items-center gap-[calc(6px/var(--zoom-here))]">
          <i className="size-[calc(10px/var(--zoom-here))] rounded-[calc(2px/var(--zoom-here))] bg-[var(--ink)]" />
          {t("legendPaid")}
        </li>
        <li className="inline-flex items-center gap-[calc(6px/var(--zoom-here))]">
          <i className="size-[calc(10px/var(--zoom-here))] rounded-[calc(2px/var(--zoom-here))] border border-[var(--line-strong)] bg-[var(--paper-2)]" />
          {t("legendEarned")}
        </li>
        <li className="inline-flex items-center gap-[calc(6px/var(--zoom-here))]">
          <i className="size-[calc(10px/var(--zoom-here))] rounded-[calc(2px/var(--zoom-here))] bg-[var(--series-3)]" />
          {t("legendOverpaid")}
        </li>
      </ul>
      <ol
        data-testid="site-block-wages-months"
        className="grid grid-cols-[5em_minmax(0,1fr)_max-content] gap-x-[calc(12px/var(--zoom-here))] @max-[30em]:grid-cols-[5em_minmax(0,1fr)]"
      >
        {view.months.map((m) => (
          <MonthRow key={m.month} month={m} asOf={view.asOf} />
        ))}
      </ol>
      <div
        ref={totalRef}
        className="border-t border-[var(--line)] pt-[calc(8px/var(--zoom-here))]"
        data-testid="site-block-wages-total"
      >
        <p className="flex flex-wrap items-baseline justify-between gap-x-[calc(12px/var(--zoom-here))] text-step-2 font-semibold text-[var(--ink)]">
          <span className="inline-flex items-center gap-x-[calc(4px/var(--zoom-here))]">
            <span>{t("total", { count: view.months.length })}</span>
            {unpaid ? <LaborUnpaidExplainer {...unpaid} figure={owed} anchorRef={totalRef} /> : null}
          </span>
          <span className="num whitespace-nowrap">{owed}</span>
        </p>
        <p className="mt-[calc(2px/var(--zoom-here))] text-step-1 text-[var(--muted)]" data-testid="site-block-wages-why">
          {t("totalLine", { earned: formatMoney(view.totals.earned), paid: formatMoney(view.totals.paid) })}
          {why}
        </p>
      </div>
      {closedKnown ? (
        <p className="text-step-1 text-[var(--muted)]" data-testid="site-block-wages-closed-note">
          {anyClosed ? t.rich("someClosed", { lock }) : t.rich("noneClosed", { lock })}
        </p>
      ) : null}
    </>
  );
}

function MonthRow({ month: m, asOf }: { month: WagesMonthView; asOf: string }) {
  const t = useTranslations("siteBlocks.wages");
  const extra = [
    m.hasOverpaid ? t("rowOverpaid", { amount: formatMoney(m.overpaid) }) : null,
    m.isCurrent ? t("rowUntil", { date: formatDate(asOf) }) : null,
  ].filter(Boolean);
  return (
    <li
      data-testid="site-block-wages-month"
      className="col-span-3 grid grid-cols-subgrid items-center border-t border-[var(--line)] py-[calc(8px/var(--zoom-here))] @max-[30em]:col-span-2"
    >
      <span className="inline-flex items-center gap-[calc(4px/var(--zoom-here))] text-step-2 font-medium text-[var(--ink)] @max-[30em]:row-span-2">
        <span className="num">{m.label}</span>
        {m.closed ? (
          <>
            <Lock aria-hidden className="size-[calc(12px/var(--zoom-here))] text-[var(--muted)]" />
            <span className="sr-only">{t("closed")}</span>
          </>
        ) : null}
      </span>
      <div className="min-w-0">
        <div aria-hidden className="relative h-[calc(12px/var(--zoom-here))]">
          <div
            className="absolute inset-y-0 left-0 rounded-[calc(3px/var(--zoom-here))] border border-[var(--line-strong)] bg-[var(--paper-2)]"
            style={{ width: `${m.bar.earned}%` }}
          />
          <div
            className="absolute inset-y-0 left-0 rounded-l-[calc(3px/var(--zoom-here))] bg-[var(--ink)]"
            style={{ width: `${m.bar.paid}%` }}
          />
          {m.hasOverpaid ? (
            <div
              className="absolute inset-y-0 rounded-r-[calc(3px/var(--zoom-here))] bg-[var(--series-3)]"
              style={{ left: `${m.bar.earned}%`, width: `${m.bar.overpaid}%` }}
            />
          ) : null}
        </div>
        <p className="mt-[calc(4px/var(--zoom-here))] text-step-1 text-[var(--muted)]">
          {t("row", { earned: formatMoney(m.earned), paid: formatMoney(m.paid) })}
          {extra.map((part) => ` · ${part}`).join("")}
        </p>
      </div>
      {/* In a narrow card (phone) the pill goes under the text, in the text column,
          so the text keeps a readable width; the pill still never wraps. */}
      <span className="justify-self-end @max-[30em]:col-start-2 @max-[30em]:mt-[calc(6px/var(--zoom-here))] @max-[30em]:justify-self-start">
        {m.state === "paid" ? (
          <span className={cn("stamp positive num whitespace-nowrap")} data-testid="site-block-wages-pill">
            <Check aria-hidden strokeWidth={2.6} className="size-[calc(14px/var(--zoom-here))]" />
            {t("paidInFull")}
          </span>
        ) : (
          <span className="stamp num whitespace-nowrap" data-testid="site-block-wages-pill">
            <HandCoins aria-hidden className="size-[calc(14px/var(--zoom-here))]" />
            {t("owed", { amount: formatMoney(m.owed) })}
          </span>
        )}
      </span>
    </li>
  );
}
