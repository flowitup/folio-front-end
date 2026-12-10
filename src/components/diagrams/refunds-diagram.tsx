"use client";

/**
 * S3-WEB-19, "Hoàn tiền: hai đường riêng" at site scope (po.md §17.7 row 4,
 * image `dash/v2/diagram-process-refunds`). Read only: three GETs of the
 * refundable list for the site (all, `channel=company`, `channel=bank`),
 * laid out by buildRefundLanes. Two lanes side by side: no fork, no arrow
 * between the lanes, no total of the two waiting figures (§17.2 rule 5).
 * The drawing has role="img" with one sentence; the table under it is the
 * text alternative (rule 11).
 */
import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { ArrowRight, Building2, CircleCheck, Clock, Landmark, Wallet } from "lucide-react";
import { fetchRefundableExpenses } from "@/lib/api/billing/refundable-invoices";
import { buildRefundLanes, type LaneFigure, type LaneState, type RefundLanes, type WaitingFigure } from "@/lib/diagrams/refunds";
import { formatDate, formatEUR } from "@/lib/utils/formatters";
import { DiagramError, DiagramHeading, DiagramLoading } from "./diagram-shell";

type LoadState =
  | { kind: "loading" }
  | { kind: "error"; offline: boolean }
  | { kind: "ready"; lanes: RefundLanes };

export function RefundsDiagram({ projectId, siteName }: { projectId: string; siteName: string }) {
  const t = useTranslations("diagrams.refunds");
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [asOf] = useState(() => new Date());

  const load = useCallback(async () => {
    setState({ kind: "loading" });
    try {
      const [all, company, bank] = await Promise.all([
        fetchRefundableExpenses({ projectId }),
        fetchRefundableExpenses({ projectId, channel: "company" }),
        fetchRefundableExpenses({ projectId, channel: "bank" }),
      ]);
      const lanes = buildRefundLanes(all, company, bank);
      setState(lanes ? { kind: "ready", lanes } : { kind: "error", offline: false });
    } catch {
      setState({ kind: "error", offline: typeof navigator !== "undefined" && navigator.onLine === false });
    }
  }, [projectId]);

  useEffect(() => {
    // Load on mount and when the site changes; setState runs after the awaits.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  if (state.kind === "loading") return <DiagramLoading />;
  if (state.kind === "error") return <DiagramError offline={state.offline} onRetry={() => void load()} />;

  const { lanes } = state;
  if (lanes.count === 0) {
    return (
      <>
        <DiagramHeading title={t("title", { count: 0 })} site={siteName} asOf={asOf} />
        <p className="folio-card p-6" style={{ color: "var(--muted)" }} data-testid="refunds-diagram-empty">
          {t("empty")}
        </p>
      </>
    );
  }

  const companyRefundedCount = lanes.company.refunded.count;
  const bankRefundedCount = lanes.bank.refunded.count;
  const figures = {
    companyWaiting: formatEUR(lanes.company.waiting.amount),
    companyWaitingCount: lanes.company.waiting.count,
    companyRefunded: formatEUR(lanes.company.refunded.amount),
    bankWaiting: formatEUR(lanes.bank.waiting.amount),
    bankWaitingCount: lanes.bank.waiting.count,
    bankRefunded: formatEUR(lanes.bank.refunded.amount),
  };
  // A list cut to one page: the API's amounts stay, the counted "Đã hoàn" figures go (TL should-fix 1).
  const imgLabel =
    companyRefundedCount !== null && bankRefundedCount !== null
      ? t("imgLabel", { ...figures, companyRefundedCount, bankRefundedCount })
      : t("imgLabelNoCount", figures);

  return (
    <>
      <DiagramHeading title={t("title", { count: lanes.count })} site={siteName} asOf={asOf} />
      <section className="folio-card space-y-5 p-6" data-testid="refunds-diagram">
        <div role="img" aria-label={imgLabel} className="space-y-4" data-testid="refunds-diagram-drawing">
          <div className="space-y-3 rounded-[12px] p-4" style={{ background: "var(--paper-2)" }}>
            <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className="inline-flex items-center gap-1.5 font-semibold" style={{ color: "var(--ink)" }}>
                <Wallet size={16} aria-hidden />
                {t("itemsHeading", { count: lanes.count })}
              </span>
              {lanes.total !== null ? (
                <span className="num text-step-4 font-semibold" data-testid="refunds-diagram-total">
                  {formatEUR(lanes.total)}
                </span>
              ) : null}
              {lanes.rows.length < lanes.count ? (
                <span style={{ color: "var(--muted)" }} data-testid="refunds-diagram-incomplete">
                  {t("incomplete", { loaded: lanes.rows.length, total: lanes.count })}
                </span>
              ) : null}
            </p>
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-2">
              {lanes.rows.map((row) => (
                <li key={row.id} className="rounded-[8px] border bg-[var(--card)] px-3 py-2 text-sm" style={{ borderColor: "var(--line)" }}>
                  <span className="block break-words" style={{ color: "var(--muted)" }}>
                    {formatDate(row.issueDate)} · {row.recipient}
                  </span>
                  <span className="block font-mono text-xs">{row.number}</span>
                  <span className="num block font-semibold">{formatEUR(row.amount)}</span>
                </li>
              ))}
            </ul>
          </div>
          <Lane
            name={t("lane1Name")}
            scope={t("sameItems", { count: lanes.count })}
            icon={<Building2 size={16} aria-hidden />}
            waitingTitle={t("companyWaiting")}
            waiting={lanes.company.waiting}
            waitingNote={t("companyWaitingNote", { count: lanes.company.waiting.count })}
            doneTitle={t("companyRefunded")}
            done={lanes.company.refunded}
            doneNote={
              companyRefundedCount !== null
                ? t("companyRefundedNote", { count: companyRefundedCount })
                : t("companyRefundedNoteNoCount")
            }
            testId="refunds-lane-company"
          />
          <Lane
            name={t("lane2Name")}
            scope={
              companyRefundedCount !== null && companyRefundedCount > 0
                ? t("sameItemsWithCompany", { count: lanes.count, refunded: companyRefundedCount })
                : t("sameItems", { count: lanes.count })
            }
            icon={<Landmark size={16} aria-hidden />}
            waitingTitle={t("bankWaiting")}
            waiting={lanes.bank.waiting}
            waitingNote={t("bankWaitingNote", { count: lanes.bank.waiting.count })}
            doneTitle={t("bankRefunded")}
            done={lanes.bank.refunded}
            doneNote={
              bankRefundedCount !== null
                ? t("bankRefundedNoteRelease", { count: bankRefundedCount })
                : t("bankRefundedNoteReleaseNoCount")
            }
            testId="refunds-lane-bank"
          />
        </div>
        <RefundsTable lanes={lanes} />
      </section>
    </>
  );
}

export function Lane({
  name,
  scope,
  icon,
  waitingTitle,
  waiting,
  waitingNote,
  doneTitle,
  done,
  doneNote,
  testId,
}: {
  name: string;
  scope: string;
  icon: React.ReactNode;
  waitingTitle: string;
  waiting: WaitingFigure;
  waitingNote: string;
  doneTitle: string;
  done: LaneFigure;
  doneNote: string;
  testId: string;
}) {
  return (
    <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)_auto_minmax(0,1.6fr)] lg:items-stretch" data-testid={testId}>
      <div className="rounded-[12px] p-4" style={{ background: "var(--paper-2)" }}>
        <p className="font-semibold" style={{ color: "var(--ink)" }}>
          {name}
        </p>
        <p className="text-sm" style={{ color: "var(--muted)" }}>
          {scope}
        </p>
      </div>
      <div className="rounded-[12px] border p-4" style={{ borderColor: "var(--line)" }} data-testid={`${testId}-waiting`}>
        <p className="inline-flex items-center gap-1.5 font-semibold">
          {icon}
          {waitingTitle}
        </p>
        <p className="num text-step-4 mt-1 font-semibold">{formatEUR(waiting.amount)}</p>
        <p className="text-sm" style={{ color: "var(--muted)" }}>
          {waitingNote}
        </p>
      </div>
      <ArrowRight className="hidden self-center lg:block" size={20} aria-hidden style={{ color: "var(--muted)" }} />
      <div className="rounded-[12px] p-4" style={{ background: "var(--paper-2)" }} data-testid={`${testId}-done`}>
        <p className="inline-flex items-center gap-1.5 font-semibold">
          <CircleCheck size={16} aria-hidden />
          {doneTitle}
        </p>
        <p className="num text-step-4 mt-1 font-semibold">{formatEUR(done.amount)}</p>
        <p className="text-sm" style={{ color: "var(--muted)" }}>
          {doneNote}
        </p>
      </div>
    </div>
  );
}

function StatePill({ state }: { state: LaneState }) {
  const t = useTranslations("diagrams.refunds");
  if (state === "waiting") {
    return (
      <span className="stamp warning inline-flex items-center gap-1">
        <Clock size={12} aria-hidden />
        {t("stateWaiting")}
      </span>
    );
  }
  if (state === "refunded") {
    return (
      <span className="stamp positive inline-flex items-center gap-1">
        <CircleCheck size={12} aria-hidden />
        {t("stateRefunded")}
      </span>
    );
  }
  return <span style={{ color: "var(--muted)" }}>{t("stateNone")}</span>;
}

function RefundsTable({ lanes }: { lanes: RefundLanes }) {
  const t = useTranslations("diagrams.refunds");
  return (
    <div className="space-y-2">
      <h2 className="font-semibold" id="refunds-diagram-table-title" style={{ color: "var(--ink)" }}>
        {t("tableTitle", { count: lanes.count })}
      </h2>
      <table className="w-full text-sm" aria-labelledby="refunds-diagram-table-title" data-testid="refunds-diagram-table">
        <thead>
          <tr className="border-b text-left" style={{ color: "var(--muted)" }}>
            <th className="pb-2 pr-3 font-medium">{t("colItem")}</th>
            <th className="pb-2 pr-3 text-right font-medium">{t("colAmount")}</th>
            {lanes.statesKnown ? (
              <>
                <th className="pb-2 pr-3 font-medium">{t("colLane1")}</th>
                <th className="pb-2 font-medium">{t("colLane2")}</th>
              </>
            ) : null}
          </tr>
        </thead>
        <tbody>
          {lanes.rows.map((row) => (
            <tr key={row.id} className="border-b last:border-0" data-testid="refunds-diagram-row">
              <td className="py-2.5 pr-3">
                {formatDate(row.issueDate)} · {row.recipient} · <span className="font-mono text-xs">{row.number}</span>
              </td>
              <td className="num whitespace-nowrap py-2.5 pr-3 text-right">{formatEUR(row.amount)}</td>
              {lanes.statesKnown ? (
                <>
                  <td className="py-2.5 pr-3" data-testid="refunds-diagram-row-company">
                    <StatePill state={row.company} />
                  </td>
                  <td className="py-2.5" data-testid="refunds-diagram-row-bank">
                    <StatePill state={row.bank} />
                  </td>
                </>
              ) : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
