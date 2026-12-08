"use client";
/**
 * S3-WEB-18 block 2, "Khách hàng & hóa đơn", with the Q3 row "Chưa lập hóa
 * đơn" (sprint-3/po.md §17.6, PO ruling on Q3; drawing
 * sprint-4/design/site-blocks/, corrected 23:18Z).
 *
 * Every amount is one of the server's numbers, printed by `formatMoney` as it
 * comes (§17.2 rule 3). The view (`buildClientBlock`) checks the server's
 * not-yet-invoiced figures against its own buckets and gives the error state
 * when they do not hold. A company administrator only (index.tsx); a 403
 * takes the block away like block 1.
 *
 * "đến {ngày}" is the server's business day (`summary.as_of`) when the answer
 * has it, else the calendar day in Paris (`paris-day.ts`): never the reader's
 * own clock, so it is the day block 1 prints (TL should-fix 1, 23:38Z).
 */
import * as React from "react";
import { useTranslations } from "next-intl";
import { AlertTriangle, ArrowRight, Ban, Check, Pencil, Send } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { ErrorState } from "@/components/ui/error-state";
import { ApiError } from "@/lib/api/http";
import {
  buildClientBlock,
  fetchSiteBilling,
  type ClientBarSegment,
  type ClientBlockView,
  type ClientDocumentView,
  type ClientRowView,
} from "@/lib/dashboard/site-blocks-client";
import { formatDate, formatMoney } from "@/lib/utils/formatters";
import { parisDayKey } from "@/lib/utils/paris-day";
import { cn } from "@/lib/utils";

type ReadyView = Extract<ClientBlockView, { kind: "ready" }>;

type State =
  | { kind: "loading" }
  | { kind: "ready"; view: ReadyView; asOf: string }
  | { kind: "error"; offline: boolean }
  | { kind: "absent" };

export interface ClientInvoicesBlockProps {
  projectId: string;
  /** Called once when the server refuses the block to this caller (403). */
  onAbsent?: () => void;
}

export function ClientInvoicesBlock({ projectId, onAbsent }: ClientInvoicesBlockProps) {
  const [state, setState] = React.useState<State>({ kind: "loading" });
  const onAbsentRef = React.useRef(onAbsent);
  React.useEffect(() => {
    onAbsentRef.current = onAbsent;
  }, [onAbsent]);

  const load = React.useCallback(async () => {
    setState({ kind: "loading" });
    try {
      const view = buildClientBlock(await fetchSiteBilling(projectId));
      if (view.kind === "error") {
        setState({ kind: "error", offline: false });
        return;
      }
      setState({ kind: "ready", view, asOf: view.asOf ?? parisDayKey() });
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
    <ClientCard projectId={projectId} ready={state.kind === "ready" ? state : null}>
      {state.kind === "loading" ? <ClientLoading /> : null}
      {state.kind === "error" ? <ClientError offline={state.offline} onRetry={() => void load()} /> : null}
      {state.kind === "ready" ? <ClientBody view={state.view} /> : null}
    </ClientCard>
  );
}

function ClientCard({
  projectId,
  ready,
  children,
}: {
  projectId: string;
  ready: { view: ReadyView; asOf: string } | null;
  children: React.ReactNode;
}) {
  const t = useTranslations("siteBlocks.client");
  const titleId = React.useId();
  return (
    <section
      aria-labelledby={titleId}
      data-testid="site-block-client"
      className="folio-card flex min-w-0 flex-col gap-[calc(12px/var(--zoom-here))] p-[calc(16px/var(--zoom-here))]"
    >
      <div className="flex flex-wrap items-start justify-between gap-[calc(8px/var(--zoom-here))]">
        <div className="min-w-0">
          <h3 id={titleId} className="text-step-4 font-semibold text-[var(--ink)]">
            {t("title")}
          </h3>
          {ready ? (
            <p className="text-step-1 text-[var(--muted)]" data-testid="site-block-client-subtitle">
              {ready.view.clientName
                ? t("subtitle", { client: ready.view.clientName, date: formatDate(ready.asOf) })
                : t("subtitleNoClient", { date: formatDate(ready.asOf) })}
            </p>
          ) : null}
        </div>
        <Link
          href={`/projects/${projectId}/billing`}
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

function ClientLoading() {
  const t = useTranslations("siteBlocks.client");
  return (
    <div
      role="status"
      aria-label={t("loading")}
      data-testid="site-block-client-loading"
      className="h-[calc(320px/var(--zoom-here))] w-full rounded-[calc(12px/var(--zoom-here))] bg-[var(--paper-2)] motion-safe:animate-pulse"
    />
  );
}

function ClientError({ offline, onRetry }: { offline: boolean; onRetry: () => void }) {
  const t = useTranslations("siteBlocks");
  return (
    <ErrorState
      title={offline ? t("offline") : t("loadError")}
      retryLabel={t("retry")}
      onRetry={onRetry}
      data-testid="site-block-client-error"
    />
  );
}

function rowLabel(t: ReturnType<typeof useTranslations>, row: ClientRowView): string {
  // A count shows from 1 only: a row at 0,00 € is its label and amount (PO W3-9 (2)).
  const count = row.count ?? 0;
  switch (row.key) {
    case "paid":
      return count > 0 ? t("paid", { count }) : t("paidLabel");
    case "sent":
      if (count === 0) return t("sentLabel");
      return row.dueDate ? t("sentDue", { count, date: formatDate(row.dueDate) }) : t("sent", { count });
    case "draft":
      return count > 0 ? t("draft", { count }) : t("draftLabel");
    case "notInvoiced":
      return t("notInvoiced");
    case "overdue":
      return count > 0 ? t("overdueCount", { count }) : t("overdue");
  }
}

/** The drawing's colour per part (`site-1280.html`): ink, series 2, series 3, negative; "not yet invoiced" is paper with an edge. */
const PART_FILL: Record<ClientBarSegment["key"], string> = {
  paid: "bg-[var(--ink)]",
  sent: "bg-[var(--series-2)]",
  overdue: "bg-[var(--negative)]",
  draft: "bg-[var(--series-3)]",
  notInvoiced: "border border-[var(--line-strong)] bg-[var(--paper-2)]",
};

function Swatch({ part }: { part: ClientBarSegment["key"] }) {
  return (
    <i
      aria-hidden
      data-testid={`site-block-client-swatch-${part}`}
      className={cn("inline-block size-[calc(10px/var(--zoom-here))] shrink-0 rounded-[calc(3px/var(--zoom-here))]", PART_FILL[part])}
    />
  );
}

/**
 * The stacked bar: one part per server bucket, its width that bucket's share
 * of the parts' sum (the accepted total while the invoices stay under it).
 * No percentage is printed; its text is the rows under it (`labelledBy`).
 */
function ClientBar({ parts, labelledBy }: { parts: ClientBarSegment[]; labelledBy: string }) {
  const sum = parts.reduce((acc, p) => acc + p.cents, 0);
  if (parts.length === 0 || !(sum > 0)) return null;
  return (
    <div
      role="img"
      aria-labelledby={labelledBy}
      data-testid="site-block-client-bar"
      className="flex h-[calc(14px/var(--zoom-here))] w-full gap-[2px] overflow-hidden rounded-[calc(4px/var(--zoom-here))]"
    >
      {parts.map((p) => (
        <i
          key={p.key}
          data-testid={`site-block-client-bar-${p.key}`}
          className={cn("block h-full min-w-[2px]", PART_FILL[p.key])}
          style={{ width: `${(p.cents * 100) / sum}%` }}
        />
      ))}
    </div>
  );
}

function ClientBody({ view }: { view: ReadyView }) {
  const t = useTranslations("siteBlocks.client");
  const rowsId = React.useId();
  if (!view.accepted && view.documents.length === 0) {
    return (
      <p className="text-step-2 text-[var(--muted)]" data-testid="site-block-client-empty">
        {t("empty")}
      </p>
    );
  }
  return (
    <>
      <div data-testid="site-block-client-accepted" className="flex flex-col gap-[calc(2px/var(--zoom-here))]">
        <p className="text-step-1 text-[var(--muted)]">
          {view.accepted ? <AcceptedLine accepted={view.accepted} /> : t("acceptedNone")}
        </p>
        {view.accepted ? (
          <p className="text-step-5 font-semibold tabular-nums text-[var(--ink)]">{formatMoney(view.accepted.total)}</p>
        ) : null}
      </div>
      <ClientBar parts={view.bar} labelledBy={rowsId} />
      <ul id={rowsId} data-testid="site-block-client-rows" className="flex flex-col">
        {view.rows.map((row) => {
          const danger = row.key === "overdue" && (row.count ?? 0) > 0;
          return (
            <li
              key={row.key}
              data-testid={`site-block-client-row-${row.key}`}
              className="flex items-baseline justify-between gap-[calc(12px/var(--zoom-here))] border-t border-[var(--line)] py-[calc(8px/var(--zoom-here))]"
            >
              <span
                className={cn(
                  "inline-flex min-w-0 items-center gap-[calc(4px/var(--zoom-here))] text-step-2",
                  danger ? "text-[var(--negative-ink)]" : "text-[var(--ink)]"
                )}
              >
                {row.key === "overdue" ? (
                  <AlertTriangle
                    aria-hidden
                    className={cn(
                      "size-[calc(14px/var(--zoom-here))] shrink-0",
                      danger ? "text-[var(--negative-ink)]" : "text-[var(--muted)]"
                    )}
                  />
                ) : null}
                {row.key !== "overdue" || danger ? <Swatch part={row.key} /> : null}
                {rowLabel(t, row)}
              </span>
              <span
                className={cn(
                  "shrink-0 whitespace-nowrap text-step-2 font-medium tabular-nums",
                  danger ? "text-[var(--negative-ink)]" : "text-[var(--ink)]"
                )}
              >
                {formatMoney(row.total)}
              </span>
            </li>
          );
        })}
      </ul>
      {view.notInvoiced ? (
        <p className="text-step-1 text-[var(--muted)]" data-testid="site-block-client-rule">
          {t("rule", {
            accepted: formatMoney(view.notInvoiced.accepted_total),
            invoiced: formatMoney(view.notInvoiced.invoiced_total),
            zero: formatMoney(0),
          })}
        </p>
      ) : null}
      {view.documents.length > 0 ? <ClientDocuments documents={view.documents} /> : null}
    </>
  );
}

/** Stands for the quote list inside the sentence, so each quote can be its own unbreakable piece. */
const LIST_SLOT = "\u2063";

function AcceptedLine({ accepted }: { accepted: NonNullable<ReadyView["accepted"]> }) {
  const t = useTranslations("siteBlocks.client");
  // "XDMA-DEV-2026-012 · 29 600,00 €" never breaks at its hyphens or its space.
  const [before, after = ""] = t("accepted", { count: accepted.count, list: LIST_SLOT }).split(LIST_SLOT);
  return (
    <>
      {before}
      {accepted.quotes.map((q, i) => (
        <React.Fragment key={q.number}>
          {i > 0 ? ", " : null}
          <span className="whitespace-nowrap" data-testid="site-block-client-quote">
            {t("acceptedItem", { number: q.number, amount: formatMoney(q.total) })}
          </span>
        </React.Fragment>
      ))}
      {after}
    </>
  );
}

/**
 * The status pill is the shared `stamp`, as block 1's pills: tone and icon
 * per status, as drawn. A status the web does not know gets no pill: its raw
 * key is never printed (TL should-fix 3, 23:38Z).
 */
const STATUS_STAMP: Record<string, { tone: string; Icon: typeof Check; stroke?: number }> = {
  draft: { tone: "", Icon: Pencil },
  sent: { tone: "accent", Icon: Send },
  paid: { tone: "positive", Icon: Check, stroke: 2.6 },
  overdue: { tone: "negative", Icon: AlertTriangle },
  cancelled: { tone: "", Icon: Ban },
};

function StatusStamp({ status, testId = "site-block-client-status" }: { status: string; testId?: string }) {
  const tStatus = useTranslations("billing.facture.status");
  const stamp = Object.prototype.hasOwnProperty.call(STATUS_STAMP, status) ? STATUS_STAMP[status] : null;
  if (!stamp) return null;
  const { tone, Icon, stroke } = stamp;
  return (
    <span className={cn("stamp num whitespace-nowrap", tone)} data-testid={testId}>
      <Icon aria-hidden strokeWidth={stroke ?? 2} className="size-[calc(13px/var(--zoom-here))]" />
      {tStatus(status)}
    </span>
  );
}

/**
 * The pill and, under it, the due date of a sent or overdue invoice, as drawn
 * ("hạn 29/11/2026"). The server's `overdue_days` only says which invoices are
 * overdue; no number of days is printed and the browser counts none (PO W4-5).
 */
function StatusCell({ doc: d, testId }: { doc: ClientDocumentView; testId?: string }) {
  const t = useTranslations("siteBlocks.client");
  const late = (d.overdueDays ?? 0) > 0;
  return (
    <>
      <StatusStamp status={late ? "overdue" : d.status} testId={testId} />
      {(late || d.status === "sent") && d.dueDate ? (
        <span className="block whitespace-nowrap text-step-1 text-[var(--muted)]">{t("due", { date: formatDate(d.dueDate) })}</span>
      ) : null}
    </>
  );
}

/**
 * The invoices. A document number never breaks at its hyphens (D1 reflow
 * rules); in a narrow section (phone, under 30em) the status column goes and
 * its pill stands under the amount, so the three never fight for 324 px.
 */
function ClientDocuments({ documents }: { documents: ClientDocumentView[] }) {
  const t = useTranslations("siteBlocks.client");
  return (
    <table data-testid="site-block-client-docs" className="w-full border-collapse text-step-2">
      <thead>
        <tr className="text-left text-step-1 text-[var(--muted)]">
          <th scope="col" className="py-[calc(6px/var(--zoom-here))] pr-[calc(12px/var(--zoom-here))] font-medium">
            {t("colDocument")}
          </th>
          <th scope="col" className="py-[calc(6px/var(--zoom-here))] text-right font-medium">
            {t("colAmount")}
          </th>
          <th scope="col" className="py-[calc(6px/var(--zoom-here))] pl-[calc(12px/var(--zoom-here))] font-medium @max-[30em]:hidden">
            {t("colStatus")}
          </th>
        </tr>
      </thead>
      <tbody>
        {documents.map((d) => {
          return (
            <tr key={d.id} className="border-t border-[var(--line)] align-top">
              <td className="py-[calc(8px/var(--zoom-here))] pr-[calc(12px/var(--zoom-here))]">
                <span className="block whitespace-nowrap font-medium text-[var(--ink)]">{d.number}</span>
                <span className="block text-step-1 text-[var(--muted)]">
                  {t("invoiceLine", { date: formatDate(d.issueDate) })}
                </span>
              </td>
              <td className="whitespace-nowrap py-[calc(8px/var(--zoom-here))] text-right tabular-nums text-[var(--ink)]">
                {formatMoney(d.total)}
                <span className="mt-[calc(4px/var(--zoom-here))] hidden flex-col items-end @max-[30em]:flex">
                  <StatusCell doc={d} testId="site-block-client-status-narrow" />
                </span>
              </td>
              <td className="py-[calc(8px/var(--zoom-here))] pl-[calc(12px/var(--zoom-here))] @max-[30em]:hidden">
                <StatusCell doc={d} />
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
