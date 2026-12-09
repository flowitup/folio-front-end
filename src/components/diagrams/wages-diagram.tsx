"use client";

/**
 * S3-WEB-19 "Lương: từ chấm công đến đã trả" of one site (sprint-3/po.md
 * §17.7 row 3; D3's wages-1280; po.md §11.3 ruling 10). The heading is the
 * steps' title "Lương tháng {n}: Chấm công → Duyệt → Phát sinh → Đã trả →
 * Còn nợ" over the last finished month; one card holds the six steps of that
 * month and the table of the months, which is block 1's (same months, the
 * served totals, the same "why" sentence). Every figure is a served field
 * (`lib/diagrams/wages.ts`); nothing is added up here. No month switch, and
 * nothing says when a month closes.
 *
 * States (§17.2 rule 8): loading block, "Không tải được" (or offline) with
 * "Thử lại" when any of the answers fails or does not read; the empty case
 * in words.
 */
import { Fragment, useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { ArrowRight, Lock } from "lucide-react";
import { api } from "@/lib/api/http";
import { fetchLaborMonthlySummary } from "@/lib/api/labor";
import { fetchClosedMonths, fetchLaborByMonth, type WagesMonthView } from "@/lib/dashboard/site-blocks";
import { buildWagesDiagram, type WagesDiagramModel, type WagesStrip } from "@/lib/diagrams/wages";
import { formatDate, formatMoney, formatCount } from "@/lib/utils/formatters";
import type { LaborEntryListResponse } from "@/types/labor";
import { DiagramError, DiagramHeading, DiagramLoading } from "./diagram-shell";

/** The `labor-entries` answer is capped (1–1000 rows); a count at the cap is not a count. */
const PENDING_LIMIT = 1000;

/** The served count of days waiting for validation in one month ("YYYY-MM"), null at the cap. */
export async function fetchPendingDays(projectId: string, month: string): Promise<number | null> {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const q = new URLSearchParams({ from: `${month}-01`, to: `${month}-${String(last).padStart(2, "0")}`, status: "pending", limit: String(PENDING_LIMIT) });
  const data = await api.get<LaborEntryListResponse>(`/projects/${encodeURIComponent(projectId)}/labor-entries?${q.toString()}`);
  return typeof data.total === "number" && data.total < PENDING_LIMIT ? data.total : null;
}

type LoadState =
  | { kind: "loading" }
  | { kind: "error"; offline: boolean }
  | { kind: "ready"; model: Extract<WagesDiagramModel, { status: "ok" | "empty" }> };

export function WagesDiagram({ projectId, siteName }: { projectId: string; siteName: string }) {
  const t = useTranslations("diagrams.wages");
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [clock] = useState(() => new Date());

  const load = useCallback(async () => {
    setState({ kind: "loading" });
    const offline = () => typeof navigator !== "undefined" && navigator.onLine === false;
    try {
      const [owed, monthly, closed] = await Promise.all([
        fetchLaborByMonth(projectId),
        fetchLaborMonthlySummary(projectId),
        fetchClosedMonths(projectId),
      ]);
      // The two months whose waiting days are printed: the strip's and the running one.
      const first = buildWagesDiagram({ owed, monthly, closedMonths: closed, pending: {} });
      const months = first.status === "ok" ? [first.strip?.month, owed.as_of.slice(0, 7)].filter((m): m is string => Boolean(m)) : [];
      const counts = await Promise.all(months.map((m) => fetchPendingDays(projectId, m)));
      const pending = Object.fromEntries(months.map((m, i) => [m, counts[i]]));
      const model = buildWagesDiagram({ owed, monthly, closedMonths: closed, pending });
      if (model.status === "invalid") {
        setState({ kind: "error", offline: false });
        return;
      }
      setState({ kind: "ready", model });
    } catch {
      setState({ kind: "error", offline: offline() });
    }
  }, [projectId]);

  useEffect(() => {
    // Load on mount and when the site changes; setState runs after the awaits.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  if (state.kind === "loading") return <DiagramLoading height={480} />;
  if (state.kind === "error") {
    return (
      <>
        <DiagramHeading title={t("title")} site={siteName} asOf={clock} />
        <DiagramError offline={state.offline} onRetry={() => void load()} />
      </>
    );
  }
  const { model } = state;
  if (model.status === "empty") {
    return (
      <>
        <DiagramHeading title={t("title")} site={siteName} asOf={clock} />
        <p className="folio-card p-6 text-step-2" style={{ color: "var(--muted)" }} data-testid="wages-empty">
          {t("empty")}
        </p>
      </>
    );
  }
  const { table, strip, currentPending } = model;
  const count = table.months.length;
  return (
    <>
      <DiagramHeading
        title={strip ? t("stepsTitle", { month: strip.monthNumber }) : t("title")}
        site={siteName}
        asOf={table.asOf}
        subtitle={(site) =>
          strip ? t("subtitle", { site, month: strip.label, count }) : t("subtitleNoSteps", { site, count })
        }
      />
      <section className="folio-card space-y-5 p-6" data-testid="wages-box">
        {strip && <WagesSteps strip={strip} />}
        <WagesTable model={model} currentPending={currentPending} />
      </section>
    </>
  );
}

function WagesSteps({ strip }: { strip: WagesStrip }) {
  const t = useTranslations("diagrams.wages");
  const month = strip.monthNumber;
  const steps: { key: string; title: string; value: string; sub: string }[] = [
    {
      key: "attendance",
      title: t("steps.attendance"),
      value: strip.days === null ? "" : t("days", { days: formatCount(strip.days, 1) }),
      sub: strip.workers === null ? t("subMonth", { month }) : t("subWorkers", { month, workers: strip.workers }),
    },
    {
      key: "approval",
      title: t("steps.approval"),
      value: strip.pendingDays === null ? "" : t("waiting", { count: strip.pendingDays }),
      sub: strip.pendingDays === 0 ? t("subApproved", { month }) : t("subMonth", { month }),
    },
    { key: "earned", title: t("steps.earned"), value: formatMoney(strip.earned), sub: t("subEarned", { month }) },
    { key: "paid", title: t("steps.paid"), value: formatMoney(strip.paid), sub: t("subMonth", { month }) },
    { key: "owed", title: t("steps.owed"), value: formatMoney(strip.owed), sub: t("subOwed") },
    {
      key: "closure",
      title: t("steps.closure"),
      value: strip.closed ? t("closed") : t("open"),
      sub: strip.closed ? t("subClosed", { month }) : t("subOpen", { month }),
    },
  ];
  return (
    <div data-testid="wages-steps">
      <p className="mb-2.5 text-step-1 font-semibold" style={{ color: "var(--muted)" }}>
        {t("monthCaption", { month: strip.label })}
      </p>
      {/* One grid for the six steps and the five arrows; each step spans the three rows (title, figure,
          line) through a subgrid, so the figures stand on one line even where a title takes two. */}
      <ol
        className="grid"
        style={{ gridTemplateColumns: "repeat(5, minmax(0, 1fr) 24px) minmax(0, 1fr)", gridTemplateRows: "auto auto auto" }}
        aria-label={t("stepsTitle", { month })}
      >
        {steps.map((s, i) => (
          <Fragment key={s.key}>
            {i > 0 && (
              <li aria-hidden className="row-span-3 flex items-center justify-center" style={{ color: "var(--muted)" }}>
                <ArrowRight className="size-[18px]" />
              </li>
            )}
            <li
              className="row-span-3 grid min-w-0 grid-rows-subgrid rounded-[14px] border px-3 py-3.5"
              style={{ background: "var(--card)", borderColor: "var(--line)" }}
              data-testid={`wages-step-${s.key}`}
            >
              <p className="flex items-start gap-2 text-step-4 font-semibold" style={{ color: "var(--ink)" }}>
                <span
                  aria-hidden
                  className="inline-flex size-[22px] flex-none items-center justify-center rounded-full text-step-1 font-semibold"
                  style={{ background: "var(--ink)", color: "var(--paper)" }}
                >
                  {i + 1}
                </span>
                <span className="min-w-0">{s.title}</span>
              </p>
              {/* `num` sits on the span: on desktop globals.css sets any `.num` inside the zoomed content to
                  max(13.5px, 1em), above the step class; the span's 1em is the paragraph's 20 px. */}
              <p className="mt-1.5 text-step-5 font-semibold whitespace-nowrap" style={{ color: "var(--ink)" }}>
                <span className="num">{s.value}</span>
              </p>
              <p className="mt-0.5 text-step-1" style={{ color: "var(--muted)" }}>
                {s.sub}
              </p>
            </li>
          </Fragment>
        ))}
      </ol>
    </div>
  );
}

function WagesTable({
  model,
  currentPending,
}: {
  model: Extract<WagesDiagramModel, { status: "ok" }>;
  currentPending: number | null;
}) {
  const t = useTranslations("diagrams.wages");
  const { table } = model;
  const anyClosed = table.months.some((m) => m.closed);
  const state = (m: WagesMonthView) => {
    if (m.isCurrent) {
      const date = formatDate(table.asOf);
      return currentPending !== null && currentPending > 0 ? t("state.runningPending", { date, count: currentPending }) : t("state.running", { date });
    }
    if (m.state === "owed") return t("state.owed");
    if (m.hasOverpaid) return t("state.overpaid", { amount: formatMoney(m.overpaid) });
    return t("state.paidInFull");
  };
  const why =
    table.needsWhy && table.overpaidMonths.length > 0
      ? t("why", { amount: formatMoney(table.totals.overpaid), months: table.overpaidMonths.map((m) => m.label).join(", ") })
      : "";
  const th = "pb-2 pl-2.5 text-right align-bottom text-step-1 font-medium";
  const thLeft = "pb-2 text-left align-bottom text-step-1 font-medium";
  const td = "num py-2.5 pl-2.5 text-right align-top whitespace-nowrap";
  const tdLeft = "num py-2.5 text-left align-top whitespace-nowrap";
  return (
    <div>
      <table className="w-full table-fixed border-collapse text-step-2" data-testid="wages-table">
        <caption className="sr-only">{t("tableCaption")}</caption>
        <colgroup>
          <col style={{ width: "12%" }} />
          <col style={{ width: "15%" }} />
          <col style={{ width: "15%" }} />
          <col style={{ width: "15%" }} />
          <col />
        </colgroup>
        <thead>
          <tr className="border-b" style={{ borderColor: "var(--line)", color: "var(--muted)" }}>
            <th scope="col" className={thLeft}>{t("table.month")}</th>
            <th scope="col" className={th}>{t("table.earned")}</th>
            <th scope="col" className={th}>{t("table.paid")}</th>
            <th scope="col" className={th}>{t("table.owed")}</th>
            <th scope="col" className={`${thLeft} pl-6`}>{t("table.state")}</th>
          </tr>
        </thead>
        <tbody style={{ color: "var(--ink)" }}>
          {table.months.map((m) => (
            <tr key={m.month} className="border-b" style={{ borderColor: "var(--line)" }} data-testid="wages-month">
              <td className={tdLeft}>
                <span className="inline-flex items-center gap-1">
                  {m.label}
                  {m.closed && (
                    <>
                      <Lock aria-hidden className="size-3" style={{ color: "var(--muted)" }} />
                      <span className="sr-only">{t("closedMark")}</span>
                    </>
                  )}
                </span>
              </td>
              <td className={td}>{formatMoney(m.earned)}</td>
              <td className={td}>{formatMoney(m.paid)}</td>
              <td className={`${td} font-semibold`}>{formatMoney(m.owed)}</td>
              <td className="py-2.5 pl-6 text-left align-top" data-testid="wages-month-state">{state(m)}</td>
            </tr>
          ))}
          <tr className="font-semibold" data-testid="wages-total">
            <td className={tdLeft}>{t("total")}</td>
            <td className={td}>{formatMoney(table.totals.earned)}</td>
            <td className={td}>{formatMoney(table.totals.paid)}</td>
            <td className={td}>{formatMoney(table.totals.owed)}</td>
            <td className="py-2.5 pl-6 text-left align-top font-normal" data-testid="wages-why">{why}</td>
          </tr>
        </tbody>
      </table>
      <p className="mt-2 text-step-2" style={{ color: "var(--muted)" }} data-testid="wages-closed-note">
        {anyClosed ? t("someClosed") : t("noneClosed")}
      </p>
    </div>
  );
}
