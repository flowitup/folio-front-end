/**
 * S3-WEB-19 — the money-flow picture (approved drawing `money-flow-1280`, D3 FIXED-2 00:57Z):
 * three columns (sources, purses, where the money went), each link a ribbon drawn as two cubic
 * curves. Geometry only: every figure printed beside it is one served field of the model; the
 * sums here place shapes, they are never printed. Drawn only when `model.picture` is true.
 */
import type {
  FlowRow,
  InflowSource,
  MoneyFlowNodes,
  MoneyFlowRows,
  OutflowKey,
  Purse,
  SpendPurse,
} from "@/lib/diagrams/money-flow";

export const PICTURE = {
  width: 1000,
  /** First node's top; the column titles sit above it. */
  top: 52,
  /** Height of the money of the identity line's left side (what came in + what no purse holds). */
  scale: 440,
  gap: 26,
  /** Two label lines: a node never starts closer than this to the one above it. */
  pitch: 56,
  minBand: 2,
  sourceX: 290,
  barWidth: 14,
  purseX: 440,
  purseWidth: 170,
  purseMinHeight: 48,
  /** 24 px left of the drawing's 744: a five-digit "Còn trong quỹ công ty · 25 058,… €" ran 10 px past 1 000 (live, 00:41Z). */
  targetX: 720,
} as const;

export type TargetKey = OutflowKey;
export type LinkTone = "in" | TargetKey;

export interface PictureSource {
  key: InflowSource;
  purse: Purse;
  amount: number;
  count: number | null;
  y: number;
  h: number;
}

export interface PicturePurse {
  key: SpendPurse;
  y: number;
  h: number;
}

export interface PictureTarget {
  key: TargetKey;
  amount: number;
  y: number;
  h: number;
}

export interface PictureLink {
  from: string;
  to: string;
  tone: LinkTone;
  width: number;
  d: string;
}

export interface MoneyFlowPictureLayout {
  height: number;
  sources: PictureSource[];
  purses: PicturePurse[];
  targets: PictureTarget[];
  links: PictureLink[];
}

/** A ribbon from (x0, y0) to (x1, y1), `w` tall, its two edges cubic curves through the middle x. */
export function ribbon(x0: number, y0: number, x1: number, y1: number, w: number): string {
  const xm = (x0 + x1) / 2;
  const f = (n: number) => n.toFixed(1);
  return (
    `M${f(x0)},${f(y0)} C${f(xm)},${f(y0)} ${f(xm)},${f(y1)} ${f(x1)},${f(y1)} ` +
    `L${f(x1)},${f(y1 + w)} C${f(xm)},${f(y1 + w)} ${f(xm)},${f(y0 + w)} ${f(x0)},${f(y0 + w)} Z`
  );
}

/**
 * D3 (01:45Z): a purse box is not drawn when its "vào" (`purse_in`) is 0,00 € and no ribbon leaves it
 * (a source row into that purse keeps the box too, so no ribbon is ever left without its box).
 * The picture draws only money that moves; "Dạng bảng" is unchanged.
 */
function emptyPurse(model: MoneyFlowRows, nodes: MoneyFlowNodes, key: Purse, rows: FlowRow<OutflowKey>[]): boolean {
  return (
    Math.round(nodes.purseIn[key] * 100) === 0 && rows.length === 0 && !model.inflows.some((row) => row.purse === key)
  );
}

const TARGET_ORDER: TargetKey[] = [
  "labor",
  "materials_services",
  "others",
  "cash_advanced",
  "company_left",
  "personal_left",
];

/** Places the nodes and ribbons of the picture; null when the model says it cannot be drawn. */
export function layoutMoneyFlow(model: MoneyFlowRows): MoneyFlowPictureLayout | null {
  if (!model.picture || !model.nodes) return null;
  const nodes = model.nodes;
  const total = model.identity.left.reduce((sum, part) => sum + part.amount, 0);
  if (!(total > 0)) return null;
  const k = PICTURE.scale / total;
  const band = (amount: number) => Math.max(amount * k, PICTURE.minBand);

  const outByPurse: [SpendPurse, FlowRow<OutflowKey>[]][] = [
    ["company", model.fromCompany],
    ["personal", model.fromPersonal],
    ["unassigned", model.unassigned as FlowRow<OutflowKey>[]],
  ];

  // Middle column: each purse as tall as the larger of what goes in and what goes out (at least 48).
  // An empty box is left out and the ones under it move up, in the same order (D3 01:45Z).
  const purses: PicturePurse[] = [];
  let y = PICTURE.top;
  for (const [key, rows] of outByPurse) {
    if (key === "unassigned" ? rows.length === 0 : emptyPurse(model, nodes, key, rows)) continue;
    const inH = model.inflows.filter((row) => row.purse === key).reduce((sum, row) => sum + band(row.amount), 0);
    const outH = rows.reduce((sum, row) => sum + band(row.amount), 0);
    const h = Math.max(inH, outH, PICTURE.purseMinHeight);
    purses.push({ key, y, h });
    y += h + PICTURE.gap;
  }
  const purseOf = (key: SpendPurse) => purses.find((p) => p.key === key);

  // Left column: the inflow rows, the company's first, each group starting no higher than its purse.
  const sources: PictureSource[] = [];
  let next = PICTURE.top;
  for (const purse of ["company", "personal"] as const) {
    const box = purseOf(purse);
    for (const row of model.inflows.filter((r) => r.purse === purse)) {
      const top = Math.max(next, box ? box.y : next);
      const h = band(row.amount);
      sources.push({ key: row.key, purse, amount: row.amount, count: row.count, y: top, h });
      next = top + Math.max(h + PICTURE.gap, PICTURE.pitch);
    }
  }

  // Right column: one node per kind, as tall as the ribbons into it.
  const targetH = new Map<TargetKey, number>();
  const targetAmount = new Map<TargetKey, number>();
  for (const [, rows] of outByPurse) {
    for (const row of rows) targetH.set(row.key, (targetH.get(row.key) ?? 0) + band(row.amount));
  }
  for (const row of nodes.types) targetAmount.set(row.key, row.amount);
  for (const row of [...model.fromCompany, ...model.fromPersonal]) {
    if (row.key === "cash_advanced" || row.key === "company_left" || row.key === "personal_left") {
      targetAmount.set(row.key, row.amount);
    }
  }
  const targets: PictureTarget[] = [];
  next = PICTURE.top;
  for (const key of TARGET_ORDER) {
    const h = targetH.get(key);
    const amount = targetAmount.get(key);
    if (h === undefined || amount === undefined) continue;
    targets.push({ key, amount, y: next, h });
    next += Math.max(h + PICTURE.gap, PICTURE.pitch);
  }

  // Ribbons: into each purse stacked in the order of the sources; out of it in the order of its rows;
  // into each target stacked company, personal, then no purse.
  const links: PictureLink[] = [];
  const purseIn = new Map<SpendPurse, number>();
  const sourceRight = PICTURE.sourceX + PICTURE.barWidth;
  for (const source of sources) {
    const box = purseOf(source.purse);
    if (!box) continue;
    const at = purseIn.get(source.purse) ?? box.y;
    links.push({
      from: `${source.key}:${source.purse}`,
      to: source.purse,
      tone: "in",
      width: source.h,
      d: ribbon(sourceRight, source.y, PICTURE.purseX, at, source.h),
    });
    purseIn.set(source.purse, at + source.h);
  }
  const targetIn = new Map<TargetKey, number>();
  const purseRight = PICTURE.purseX + PICTURE.purseWidth;
  for (const [key, rows] of outByPurse) {
    const box = purseOf(key);
    if (!box) continue;
    let at = box.y;
    for (const row of rows) {
      const target = targets.find((t) => t.key === row.key);
      if (!target) continue;
      const w = band(row.amount);
      const into = targetIn.get(row.key) ?? target.y;
      links.push({ from: key, to: row.key, tone: row.key, width: w, d: ribbon(purseRight, at, PICTURE.targetX, into, w) });
      targetIn.set(row.key, into + w);
      at += w;
    }
  }

  const bottoms = [
    ...sources.map((s) => s.y + Math.max(s.h, 40)),
    ...purses.map((p) => p.y + p.h + (p.key === "unassigned" ? 30 : 0)),
    ...targets.map((t) => t.y + Math.max(t.h, 40)),
  ];
  return { height: Math.ceil(Math.max(...bottoms) + 24), sources, purses, targets, links };
}

/** Where a node's first label line sits: its middle, never lower than 24 under its top. */
export function labelY(y: number, h: number): number {
  return y + Math.min(h / 2 + 2, 24);
}

