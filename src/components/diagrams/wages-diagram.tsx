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
 * Forms (D3 03:47Z, a rule on the diagram's own box, never the window): the
 * six boxes stand side by side when their card's content width R holds six
 * times the widest figure F plus a box's padding and border, and the five
 * arrows: R ≥ 6 × (F + 22) + 5 × 24. F is measured on hidden copies of the six
 * figures inside the box, so it never depends on the form shown. Otherwise the
 * list form of wages-list-390 under the same heading: the six steps as rows,
 * then the months with the table's own state text, then "Cộng {n} tháng".
 *
 * States (§17.2 rule 8): loading block, "Không tải được" (or offline) with
 * "Thử lại" when any of the answers fails or does not read; the empty case
 * in words.
 */
import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { ArrowRight, Lock } from "lucide-react";
import { api } from "@/lib/api/http";
import { fetchLaborMonthlySummary } from "@/lib/api/labor";
import { fetchClosedMonths, fetchLaborByMonth, type WagesMonthView } from "@/lib/dashboard/site-blocks";
import { buildWagesDiagram, type WagesDiagramModel, type WagesStrip } from "@/lib/diagrams/wages";
import { formatDate, formatMoney, formatCount } from "@/lib/utils/formatters";
import type { LaborEntryListResponse } from "@/types/labor";
import { DiagramError, DiagramHeading, DiagramLoading, useContentWidth } from "./diagram-shell";

/** A box's side padding (10 px each, D3 03:47Z) and its 1 px border on each side, in CSS px. */
const STEP_CHROME = 22;
/** The arrow column between two boxes, in CSS px. */
const ARROW = 24;
/** The card around the boxes: `p-6` and its 1 px border on each side, in CSS px. */
const CARD_CHROME = 50;

/** D3's rule: the six boxes stand side by side when the card's content width R holds them. */
export function wagesBoxesFit(contentWidth: number, widestFigure: number): boolean {
  return contentWidth >= 6 * (widestFigure + STEP_CHROME) + 5 * ARROW;
}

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
  const [boxRef, width] = useContentWidth();
  // F: the natural width (CSS px) of the widest of the six figures, measured on hidden copies.
  const [widest, setWidest] = useState<number | null>(null);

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
  // Without steps there is nothing to fit: the table stands alone from any width the card holds it.
  const measured = width !== null && (strip === null || widest !== null);
  const wide = measured && (strip === null || wagesBoxesFit(width - CARD_CHROME, widest ?? 0));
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
      <div ref={boxRef} className="relative" data-testid="wages-box" data-form={!measured ? "unmeasured" : wide ? "wide" : "list"}>
        {strip && <FigureProbe strip={strip} onMeasure={setWidest} />}
        {!measured ? null : wide ? (
          <section className="folio-card space-y-5 p-6" data-testid="wages-card">
            {strip && <WagesSteps strip={strip} />}
            <WagesTable model={model} currentPending={currentPending} />
          </section>
        ) : (
          <WagesList model={model} currentPending={currentPending} />
        )}
      </div>
    </>
  );
}

/**
 * Hidden copies of the six figures with the figure's own markup, inside the box (same zoom, same font):
 * their natural width is F. Measured again when the figures change and once the fonts are in.
 */
function FigureProbe({ strip, onMeasure }: { strip: WagesStrip; onMeasure: (width: number) => void }) {
  const values = useStepRows(strip).map((s) => s.value);
  const key = values.join("|");
  const ref = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    const measure = () => {
      const el = ref.current;
      if (!el) return;
      // getBoundingClientRect is on screen; the zoom of the content turns it back into CSS px.
      const box = el.parentElement;
      const zoom = box && box.clientWidth > 0 ? box.getBoundingClientRect().width / box.clientWidth : 1;
      const z = Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
      const widths = Array.from(el.children).map((c) => c.getBoundingClientRect().width / z);
      onMeasure(Math.max(0, ...widths));
    };
    measure();
    let live = true;
    void document.fonts?.ready.then(() => {
      if (live) measure();
    });
    return () => {
      live = false;
    };
  }, [key, onMeasure]);
  return (
    <div ref={ref} aria-hidden className="pointer-events-none invisible absolute top-0 left-0 h-0 w-max overflow-hidden" data-testid="wages-figure-probe">
      {values.map((v, i) => (
        <p key={i} className="w-max text-step-5 font-semibold whitespace-nowrap" data-figure-probe>
          <span className="num">{v}</span>
        </p>
      ))}
    </div>
  );
}

/** The six steps of the strip's month, the same rows in both forms. */
function useStepRows(strip: WagesStrip): { key: string; title: string; value: string; sub: string }[] {
  const t = useTranslations("diagrams.wages");
  const month = strip.monthNumber;
  return [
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
}

function WagesSteps({ strip }: { strip: WagesStrip }) {
  const t = useTranslations("diagrams.wages");
  const month = strip.monthNumber;
  const steps = useStepRows(strip);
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
              className="row-span-3 grid min-w-0 grid-rows-subgrid rounded-[14px] border px-2.5 py-3.5"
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

/** A month's state, the same words in the table and in the list form (D3 03:47Z: no pills on the web). */
function monthState(
  t: ReturnType<typeof useTranslations<"diagrams.wages">>,
  m: WagesMonthView,
  asOf: string,
  currentPending: number | null
): string {
  if (m.isCurrent) {
    const date = formatDate(asOf);
    return currentPending !== null && currentPending > 0 ? t("state.runningPending", { date, count: currentPending }) : t("state.running", { date });
  }
  if (m.state === "owed") return t("state.owed");
  if (m.hasOverpaid) return t("state.overpaid", { amount: formatMoney(m.overpaid) });
  return t("state.paidInFull");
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
  const state = (m: WagesMonthView) => monthState(t, m, table.asOf, currentPending);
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

/**
 * The list form (D3 03:47Z on wages-list-390): under the same heading, card 1 "Tháng {m}/{yyyy}" with the
 * six steps as rows, card 2 "Lương theo tháng" with one row per month (the table's own state text, no
 * pill) and "Cộng {n} tháng" with its sentence, then the note on closed months. The same served figures
 * as the boxes and the table; a label and its amount never break apart, a line breaks only after " · ".
 */
function WagesList({
  model,
  currentPending,
}: {
  model: Extract<WagesDiagramModel, { status: "ok" }>;
  currentPending: number | null;
}) {
  const t = useTranslations("diagrams.wages");
  const { table, strip } = model;
  const anyClosed = table.months.some((m) => m.closed);
  const why = table.needsWhy && table.overpaidMonths.length > 0;
  const totals = { earned: formatMoney(table.totals.earned), paid: formatMoney(table.totals.paid) };
  return (
    <div className="space-y-4" data-testid="wages-list">
      {strip && (
        <ListCard title={t("monthCaption", { month: strip.label })} testId="wages-list-steps">
          <ListStepRows strip={strip} />
        </ListCard>
      )}
      <ListCard title={t("tableCaption")} testId="wages-list-months">
        {table.months.map((m) => (
          <ListRow key={m.month} testId="wages-list-month" amount={m.owed} caption={t("list.owedCaption")}>
            <span className="inline-flex items-center gap-1 text-step-3 font-semibold" style={{ color: "var(--ink)" }}>
              {m.label}
              {m.closed && (
                <>
                  <Lock aria-hidden className="size-3" style={{ color: "var(--muted)" }} />
                  <span className="sr-only">{t("closedMark")}</span>
                </>
              )}
            </span>
            <span className="block text-step-2" style={{ color: "var(--muted)" }}>
              {t("list.monthLine", { earned: formatMoney(m.earned), paid: formatMoney(m.paid) })}
            </span>
            <span className="block text-step-2" style={{ color: "var(--ink)" }} data-testid="wages-list-state">
              {monthState(t, m, table.asOf, currentPending)}
            </span>
          </ListRow>
        ))}
        <ListRow testId="wages-list-total" amount={table.totals.owed} caption={t("list.owedCaption")} total>
          <span className="block text-step-3 font-semibold" style={{ color: "var(--ink)" }}>
            {t("list.total", { count: table.months.length })}
          </span>
          <span className="block text-step-2" style={{ color: "var(--muted)" }} data-testid="wages-list-why">
            {why
              ? t("list.totalLineWhy", {
                  ...totals,
                  amount: formatMoney(table.totals.overpaid),
                  months: table.overpaidMonths.map((m) => m.label).join(", "),
                })
              : t("list.monthLine", totals)}
          </span>
        </ListRow>
      </ListCard>
      <p className="text-step-2" style={{ color: "var(--muted)" }} data-testid="wages-closed-note">
        {anyClosed ? t("someClosed") : t("noneClosed")}
      </p>
    </div>
  );
}

/** The six steps as rows: the step disc as built, the title over its line, the figure on the right. */
function ListStepRows({ strip }: { strip: WagesStrip }) {
  const steps = useStepRows(strip);
  return steps.map((s, i) => (
    <li
      key={s.key}
      className="flex min-h-[calc(48px/var(--zoom-here))] items-start gap-3 px-4 py-3"
      style={{ borderColor: "var(--line)" }}
      data-testid={`wages-row-${s.key}`}
    >
      <span
        aria-hidden
        className="mt-px inline-flex size-[22px] flex-none items-center justify-center rounded-full text-step-1 font-semibold"
        style={{ background: "var(--ink)", color: "var(--paper)" }}
      >
        {i + 1}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-step-3 font-semibold" style={{ color: "var(--ink)" }}>
          {s.title}
        </span>
        <span className="block text-step-2" style={{ color: "var(--muted)" }}>
          {s.sub}
        </span>
      </span>
      <span className="shrink-0 text-right text-step-3 font-semibold whitespace-nowrap" style={{ color: "var(--ink)" }}>
        <span className="num">{s.value}</span>
      </span>
    </li>
  ));
}

/** A card of the list form, as the money-flow list's. */
function ListCard({ title, testId, children }: { title: string; testId: string; children: ReactNode }) {
  return (
    <section className="folio-card overflow-hidden" data-testid={testId}>
      <h2 className="px-4 pt-4 pb-2 text-step-3 font-semibold" style={{ color: "var(--ink)" }}>
        {title}
      </h2>
      <ul className="divide-y border-t" style={{ borderColor: "var(--line)" }}>
        {children}
      </ul>
    </section>
  );
}

/** A row of card 2: the text on the left, the owed figure on the right with "còn nợ" under it. */
function ListRow({
  testId,
  amount,
  caption,
  total = false,
  children,
}: {
  testId: string;
  amount: string;
  caption: string;
  total?: boolean;
  children: ReactNode;
}) {
  return (
    <li
      className="flex min-h-[calc(48px/var(--zoom-here))] items-start justify-between gap-3 px-4 py-3"
      style={{ borderColor: "var(--line)", background: total ? "var(--paper-2)" : undefined }}
      data-testid={testId}
    >
      <span className="min-w-0 flex-1">{children}</span>
      <span className="shrink-0 text-right">
        <span className="block text-step-3 font-semibold whitespace-nowrap" style={{ color: "var(--ink)" }}>
          <span className="num">{formatMoney(amount)}</span>
        </span>
        <span className="block text-step-2" style={{ color: "var(--muted)" }}>
          {caption}
        </span>
      </span>
    </li>
  );
}
