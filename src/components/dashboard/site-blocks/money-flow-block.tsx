"use client";
/**
 * S3-WEB-18 block 3, "Tiền của công trình đi đâu" (sprint-3/po.md §17.6;
 * sprint-4/po.md §6, §11.5 W3-5, §11.6 W4-1, W4-2, W4-9; drawing
 * sprint-4/design/site-blocks/: Vitry, Montreuil, Boulogne).
 *
 * The rows come from `buildFlowBlock` (one parser, WF's model): every amount
 * is one field of the server, printed by `formatMoney` as it comes; a row at
 * 0,00 € is absent. The identity line is the server's parts, left then "=" and
 * right. "Xem sơ đồ đầy đủ" opens WF's money flow page of the site (§17.6,
 * PO W6-1 (a)) and stands, as drawn, at the right of the card's head, only for
 * a caller that page lets in (a company administrator, its own guard): never a
 * link that sends someone back to the projects list. Whoever sees the site's
 * budget (index.tsx); the server's null or a 403 takes the block away.
 *
 * "đến {ngày}" is the server's `money_flow.as_of` when the answer has it, else
 * the calendar day in Paris, as blocks 1 and 2 (PO W3-9 (4)).
 */
import * as React from "react";
import { useTranslations } from "next-intl";
import { ArrowRight } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { ErrorState } from "@/components/ui/error-state";
import { ApiError } from "@/lib/api/http";
import {
  loadFlowBlock,
  type FlowBlockView,
  type FlowIdentityTerm,
  type FlowInRow,
  type FlowPurseRow,
  type FlowWhereRow,
} from "@/lib/dashboard/site-blocks-flow";
import { formatDate, formatMoney } from "@/lib/utils/formatters";
import { parisDayKey } from "@/lib/utils/paris-day";
import { cn } from "@/lib/utils";

type State =
  | { kind: "loading" }
  | { kind: "ready"; view: FlowBlockView; asOf: string }
  | { kind: "error"; offline: boolean }
  | { kind: "absent" };

export interface MoneyFlowBlockProps {
  projectId: string;
  /** May open the money flow page (`/projects/{id}/diagrams/money-flow`): its guard, a company administrator. */
  canOpenDiagram?: boolean;
  /** Called once when the block is not for this caller (no `money_flow`, or 403). */
  onAbsent?: () => void;
}

export function MoneyFlowBlock({ projectId, canOpenDiagram = false, onAbsent }: MoneyFlowBlockProps) {
  const [state, setState] = React.useState<State>({ kind: "loading" });
  const onAbsentRef = React.useRef(onAbsent);
  React.useEffect(() => {
    onAbsentRef.current = onAbsent;
  }, [onAbsent]);

  const load = React.useCallback(async () => {
    setState({ kind: "loading" });
    try {
      const result = await loadFlowBlock(projectId);
      if (result.kind === "absent") {
        setState({ kind: "absent" });
        onAbsentRef.current?.();
        return;
      }
      if (result.kind === "error") {
        setState({ kind: "error", offline: false });
        return;
      }
      setState({ kind: "ready", view: result.view, asOf: result.view.asOf ?? parisDayKey() });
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
    <FlowCard asOf={state.kind === "ready" ? state.asOf : null} diagramHref={canOpenDiagram ? `/projects/${projectId}/diagrams/money-flow` : null}>
      {state.kind === "loading" ? <FlowLoading /> : null}
      {state.kind === "error" ? <FlowError offline={state.offline} onRetry={() => void load()} /> : null}
      {state.kind === "ready" ? <FlowBody view={state.view} /> : null}
    </FlowCard>
  );
}

function FlowCard({
  asOf,
  diagramHref,
  children,
}: {
  asOf: string | null;
  diagramHref: string | null;
  children: React.ReactNode;
}) {
  const t = useTranslations("siteBlocks.flow");
  const titleId = React.useId();
  return (
    <section
      aria-labelledby={titleId}
      data-testid="site-block-flow"
      className="folio-card @container flex min-w-0 flex-col gap-[calc(12px/var(--zoom-here))] p-[calc(16px/var(--zoom-here))]"
    >
      <div className="flex flex-wrap items-start justify-between gap-[calc(8px/var(--zoom-here))]">
        <div className="min-w-0">
          <h3 id={titleId} className="text-step-4 font-semibold text-[var(--ink)]">
            {t("title")}
          </h3>
          {asOf ? (
            <p className="text-step-1 text-[var(--muted)]" data-testid="site-block-flow-subtitle">
              {t("subtitle", { date: formatDate(asOf) })}
            </p>
          ) : null}
        </div>
        {diagramHref ? (
          <Link
            href={diagramHref}
            className="inline-flex min-h-[calc(24px/var(--zoom-here))] items-center gap-[calc(4px/var(--zoom-here))] rounded-[calc(8px/var(--zoom-here))] text-step-2 font-medium text-[var(--ink)] underline-offset-4 hover:underline"
            data-testid="site-block-flow-open"
          >
            {t("open")}
            <ArrowRight aria-hidden className="size-[calc(14px/var(--zoom-here))]" />
          </Link>
        ) : null}
      </div>
      {children}
    </section>
  );
}

function FlowLoading() {
  const t = useTranslations("siteBlocks.flow");
  return (
    <div
      role="status"
      aria-label={t("loading")}
      data-testid="site-block-flow-loading"
      className="h-[calc(280px/var(--zoom-here))] w-full rounded-[calc(12px/var(--zoom-here))] bg-[var(--paper-2)] motion-safe:animate-pulse"
    />
  );
}

function FlowError({ offline, onRetry }: { offline: boolean; onRetry: () => void }) {
  const t = useTranslations("siteBlocks");
  return (
    <ErrorState
      title={offline ? t("offline") : t("loadError")}
      retryLabel={t("retry")}
      onRetry={onRetry}
      data-testid="site-block-flow-error"
    />
  );
}

const IDENTITY_KEY: Record<FlowIdentityTerm["key"], string> = {
  in_total: "idIn",
  unassigned: "idUnassigned",
  company_below_zero: "idBelowZero",
  spent: "idSpent",
  cash_advanced: "idCash",
  company_left: "idCompanyLeft",
  personal_left: "idPersonalLeft",
};

/**
 * One side of the identity line. A term (amount and words) is one inline box: it moves whole to the next line
 * and wraps inside only when it alone is wider than the line (390 px at 150 %); the line breaks around " + ".
 */
function IdentitySide({ terms, side }: { terms: FlowIdentityTerm[]; side: "left" | "right" }) {
  const t = useTranslations("siteBlocks.flow");
  return (
    <span className="block" data-testid={`site-block-flow-identity-${side}`}>
      {side === "right" ? "= " : null}
      {terms.map((term, i) => (
        <React.Fragment key={term.key}>
          {i > 0 ? " + " : null}
          <span className="inline-block max-w-full" data-testid="site-block-flow-identity-term">
            {t(IDENTITY_KEY[term.key], { amount: formatMoney(term.amount) })}
          </span>
        </React.Fragment>
      ))}
    </span>
  );
}

function inLabel(t: ReturnType<typeof useTranslations>, row: FlowInRow): string {
  const count = row.count ?? 0;
  switch (row.key) {
    case "client_payments":
      return count > 0 ? t("clientPayments", { count }) : t("clientPaymentsLabel");
    case "releases":
      return count > 0 ? t("releases", { count }) : t("releasesLabel");
    case "bank_refunds":
      return t("bankRefunds");
    case "personal_added":
      return t("personalAdded");
  }
}

const WHERE_KEY: Record<FlowWhereRow["key"], string> = {
  labor: "labor",
  materials_services: "materials",
  others: "others",
  spent: "spent",
  cash_advanced: "cashAdvanced",
  company_left: "companyLeft",
  personal_left: "personalLeft",
};

/** The drawing's swatches for the three types (`--s1` to `--s3`), as the site's month chart. */
const TYPE_FILL: Partial<Record<FlowWhereRow["key"], string>> = {
  labor: "bg-[var(--series-1)]",
  materials_services: "bg-[var(--series-2)]",
  others: "bg-[var(--series-3)]",
};

function Row({
  testId,
  label,
  note,
  amount,
  swatch,
}: {
  testId: string;
  label: React.ReactNode;
  note?: React.ReactNode;
  amount: number;
  swatch?: string;
}) {
  return (
    <li
      data-testid={testId}
      className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-[calc(12px/var(--zoom-here))] border-t border-[var(--line)] py-[calc(6px/var(--zoom-here))] first:border-t-0"
    >
      <span className="inline-flex min-w-0 items-baseline gap-[calc(6px/var(--zoom-here))] text-step-2 text-[var(--ink)]">
        {swatch ? (
          <span
            aria-hidden
            className={cn("inline-block size-[calc(10px/var(--zoom-here))] shrink-0 self-center rounded-[calc(3px/var(--zoom-here))]", swatch)}
          />
        ) : null}
        <span className="min-w-0">{label}</span>
      </span>
      <span className="whitespace-nowrap text-step-2 font-semibold tabular-nums text-[var(--ink)]">{formatMoney(amount)}</span>
      {note ? <span className="col-span-2 text-step-1 text-[var(--muted)]">{note}</span> : null}
    </li>
  );
}

function Column({ head, testId, children }: { head: string; testId: string; children: React.ReactNode }) {
  const headId = React.useId();
  return (
    <div
      role="group"
      aria-labelledby={headId}
      data-testid={testId}
      className="flex min-w-0 flex-1 flex-col rounded-[calc(12px/var(--zoom-here))] bg-[var(--paper-2)] px-[calc(14px/var(--zoom-here))] py-[calc(12px/var(--zoom-here))]"
    >
      <p id={headId} className="text-step-1 font-semibold text-[var(--muted)]">
        {head}
      </p>
      <ul className="flex flex-col">{children}</ul>
    </div>
  );
}

function Arrow() {
  return (
    <div aria-hidden className="flex shrink-0 items-center justify-center px-[calc(6px/var(--zoom-here))] py-[calc(4px/var(--zoom-here))] text-[var(--muted)] @min-[50em]:py-0">
      <ArrowRight className="size-[calc(20px/var(--zoom-here))] rotate-90 @min-[50em]:rotate-0" />
    </div>
  );
}

function purseRow(t: ReturnType<typeof useTranslations>, row: FlowPurseRow) {
  switch (row.key) {
    case "company":
      return (
        <Row
          key="company"
          testId="site-block-flow-purse-company"
          label={t("company")}
          amount={row.amount}
          note={
            row.cash !== null
              ? t.rich("cashIncluded", {
                  amount: formatMoney(row.cash),
                  nb: (chunks) => <span className="whitespace-nowrap">{chunks}</span>,
                })
              : undefined
          }
        />
      );
    case "personal":
      return <Row key="personal" testId="site-block-flow-purse-personal" label={t("personal")} amount={row.amount} />;
    case "unassigned":
      return (
        <Row
          key="unassigned"
          testId="site-block-flow-purse-unassigned"
          label={t("unassigned")}
          amount={row.amount}
          note={row.count !== null ? t("unassignedCount", { count: row.count }) : undefined}
        />
      );
  }
}

function FlowBody({ view }: { view: FlowBlockView }) {
  const t = useTranslations("siteBlocks.flow");
  return (
    <>
      <p className="text-step-2 text-[var(--ink)] [text-wrap:pretty]" data-testid="site-block-flow-identity">
        <IdentitySide terms={view.identity.left} side="left" />
        <IdentitySide terms={view.identity.right} side="right" />
      </p>
      <div className="flex flex-col items-stretch @min-[50em]:flex-row" data-testid="site-block-flow-columns">
        <div className="flex min-w-0 flex-1 basis-0 flex-col gap-[calc(12px/var(--zoom-here))]">
          <Column head={t("colIn")} testId="site-block-flow-col-in">
            {view.inflows.map((row) => (
              <Row key={row.key} testId={`site-block-flow-in-${row.key}`} label={inLabel(t, row)} amount={row.amount} />
            ))}
          </Column>
          {view.belowZero !== null ? (
            <div
              data-testid="site-block-flow-below-zero"
              className="rounded-[calc(12px/var(--zoom-here))] border border-dashed border-[var(--line-strong)] px-[calc(14px/var(--zoom-here))] py-[calc(10px/var(--zoom-here))]"
            >
              <ul className="flex flex-col">
                <Row testId="site-block-flow-below-zero-row" label={t("belowZero")} amount={view.belowZero} />
              </ul>
            </div>
          ) : null}
        </div>
        <Arrow />
        <div className="flex min-w-0 flex-1 basis-0 flex-col">
          <Column head={t("colPurse")} testId="site-block-flow-col-purse">
            {view.purses.map((row) => purseRow(t, row))}
          </Column>
        </div>
        <Arrow />
        <div className="flex min-w-0 flex-1 basis-0 flex-col">
          <Column head={t("colWhere")} testId="site-block-flow-col-where">
            {view.where.map((row) => (
              <Row
                key={row.key}
                testId={`site-block-flow-where-${row.key}`}
                label={t(WHERE_KEY[row.key])}
                amount={row.amount}
                swatch={TYPE_FILL[row.key]}
              />
            ))}
          </Column>
        </div>
      </div>
    </>
  );
}
