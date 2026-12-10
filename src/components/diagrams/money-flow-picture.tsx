"use client";

/**
 * S3-WEB-19 — the money-flow picture from 1 000 px of content width (approved drawing
 * `money-flow-1280`, D3 FIXED-2): three columns of nodes and their ribbons, in SVG, no chart
 * library. Every figure printed is one served field of the model ("the web adds nothing up");
 * "Dạng bảng" under it carries the same rows as its text alternative.
 */
import { useTranslations } from "next-intl";
import type { MoneyFlowRows, Purse } from "@/lib/diagrams/money-flow";
import { PICTURE, labelY, layoutMoneyFlow, type LinkTone } from "@/lib/diagrams/money-flow-layout";
import { formatCurrency } from "@/lib/utils/formatters";

const TONE: Record<LinkTone, { fill: string; opacity: number }> = {
  in: { fill: "var(--series-3)", opacity: 0.35 },
  labor: { fill: "var(--series-1)", opacity: 0.55 },
  materials_services: { fill: "var(--series-2)", opacity: 0.55 },
  others: { fill: "var(--series-3)", opacity: 0.55 },
  cash_advanced: { fill: "var(--line-strong)", opacity: 0.55 },
  company_left: { fill: "var(--line)", opacity: 0.55 },
  personal_left: { fill: "var(--line)", opacity: 0.55 },
};

function Label({ x, y, anchor, main, sub }: { x: number; y: number; anchor?: "end"; main: string; sub?: string }) {
  return (
    <>
      <text x={x} y={y} textAnchor={anchor} fontSize={14} fontWeight={600} fill="var(--ink)">
        {main}
      </text>
      {sub ? (
        <text x={x} y={y + 17} textAnchor={anchor} fontSize={12} fill="var(--muted)">
          {sub}
        </text>
      ) : null}
    </>
  );
}

export function MoneyFlowPicture({ model, site }: { model: MoneyFlowRows; site: string }) {
  const t = useTranslations("diagrams.moneyFlow");
  const layout = layoutMoneyFlow(model);
  if (!layout || !model.nodes) return null;
  const nodes = model.nodes;
  const sourceRight = PICTURE.sourceX + PICTURE.barWidth;

  const sourceSub = (key: string, count: number | null, purse: string) => {
    if (key === "client_payments") return t("detail.client_payments", { count: count ?? 0 });
    if (key === "personal_added") return t("detail.personal_added");
    const times = t("detail.times", { count: count ?? 0 });
    return purse === "personal" ? `${times} · ${t("picture.intoPersonal")}` : times;
  };
  const targetSub = (key: string) => {
    if (key === "labor") return t("detail.labor");
    if (key === "cash_advanced") return `${t("detail.times", { count: nodes.cashAdvancedCount })} · ${t("detail.cash_advanced")}`;
    if (key === "company_left" || key === "personal_left") return t("detail.company_left");
    return undefined;
  };

  return (
    <div className="overflow-x-auto" data-testid="money-flow-picture">
      <svg
        width={PICTURE.width}
        height={layout.height}
        viewBox={`0 0 ${PICTURE.width} ${layout.height}`}
        role="img"
        aria-label={t("picture.label", { site })}
        className="tabular-nums"
      >
        <text x={sourceRight} y={24} textAnchor="end" fontSize={13} fontWeight={600} fill="var(--muted)">
          {t("sections.in")}
        </text>
        <text x={PICTURE.purseX} y={24} fontSize={13} fontWeight={600} fill="var(--muted)">
          {t("picture.purses")}
        </text>
        <text x={PICTURE.targetX} y={24} fontSize={13} fontWeight={600} fill="var(--muted)">
          {t("picture.targets")}
        </text>

        {layout.links.map((link) => (
          <path
            key={`${link.from}>${link.to}`}
            d={link.d}
            fill={TONE[link.tone].fill}
            fillOpacity={TONE[link.tone].opacity}
            data-link={`${link.from}>${link.to}`}
          />
        ))}

        {layout.sources.map((source) => (
          <g key={`${source.key}:${source.purse}`} data-node={`source:${source.key}:${source.purse}`}>
            <rect x={PICTURE.sourceX} y={source.y} width={PICTURE.barWidth} height={source.h} rx={2} fill="var(--ink)" />
            <Label
              x={PICTURE.sourceX - 12}
              y={labelY(source.y, source.h)}
              anchor="end"
              main={`${t(`source.${source.key}`)} · ${formatCurrency(source.amount)}`}
              sub={sourceSub(source.key, source.count, source.purse)}
            />
          </g>
        ))}

        {layout.purses.map((purse) => (
          <g key={purse.key} data-node={`purse:${purse.key}`}>
            <rect
              x={PICTURE.purseX}
              y={purse.y}
              width={PICTURE.purseWidth}
              height={purse.h}
              rx={8}
              fill="var(--card-paper)"
              stroke="var(--ink)"
              strokeWidth={1.5}
            />
            <Label
              x={PICTURE.purseX + 12}
              y={purse.y + 20}
              main={t(`purse.${purse.key === "unassigned" ? "none" : purse.key}`)}
              sub={
                purse.key === "unassigned"
                  ? t("picture.unassigned", {
                      amount: formatCurrency(model.purseSpent.unassigned.amount),
                      count: model.purseSpent.unassigned.count,
                    })
                  : t("picture.purseIn", { amount: formatCurrency(nodes.purseIn[purse.key as Purse]) })
              }
            />
            {purse.key === "unassigned" ? (
              <text x={PICTURE.purseX + 12} y={purse.y + purse.h + 18} fontSize={12} fill="var(--muted)">
                {t("picture.unassignedNote")}
              </text>
            ) : null}
          </g>
        ))}

        {layout.targets.map((target) => (
          <g key={target.key} data-node={`target:${target.key}`}>
            <rect
              x={PICTURE.targetX}
              y={target.y}
              width={PICTURE.barWidth}
              height={target.h}
              rx={2}
              fill={TONE[target.key].fill}
              stroke={target.key === "company_left" || target.key === "personal_left" ? "var(--line-strong)" : "none"}
            />
            <Label
              x={PICTURE.targetX + 22}
              y={labelY(target.y, target.h)}
              main={`${t(`row.${target.key}`)} · ${formatCurrency(target.amount)}`}
              sub={targetSub(target.key)}
            />
          </g>
        ))}
      </svg>
    </div>
  );
}

/**
 * PO W6-6, D3's drawn legend at the foot of "Dạng bảng" (money-flow-1280): what a ribbon's width means,
 * then one colour key per target the picture draws, in its order; a target left out of the picture has
 * no key (D3's money-flow-empty-purse-1280). Only where the picture is drawn.
 */
export function MoneyFlowLegend({ model }: { model: MoneyFlowRows }) {
  const t = useTranslations("diagrams.moneyFlow");
  const layout = layoutMoneyFlow(model);
  if (!layout) return null;
  return (
    <div
      className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm"
      style={{ color: "var(--muted)" }}
      data-testid="money-flow-legend"
    >
      <span>{t("legend.scale")}</span>
      {layout.targets.map((target) => (
        <span key={target.key} className="inline-flex items-center gap-2" data-legend={target.key}>
          <span
            aria-hidden="true"
            className="inline-block h-3 w-3 rounded-sm"
            style={{
              background: TONE[target.key].fill,
              border:
                target.key === "company_left" || target.key === "personal_left"
                  ? "1px solid var(--line-strong)"
                  : undefined,
            }}
          />
          {t(`row.${target.key}`)}
        </span>
      ))}
    </div>
  );
}

/** PO W6-6, D3's drawn box beside "Cộng lại khớp từng xu" (money-flow-1280): how to read the three columns. */
export function MoneyFlowReadHow() {
  const t = useTranslations("diagrams.moneyFlow");
  return (
    <section className="folio-card space-y-1 p-4" data-testid="money-flow-read-how">
      <h2 className="text-step-3 font-semibold" style={{ color: "var(--ink)" }}>
        {t("readHow.title")}
      </h2>
      <p style={{ color: "var(--muted)" }}>{t("readHow.text")}</p>
    </section>
  );
}
