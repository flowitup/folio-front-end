/**
 * Value labels on the Tổng quan bar charts ("Chi tiêu hàng tháng theo loại",
 * "Công & lương 6 tháng"): which ones print without touching a neighbour.
 * Every month used to print its value, so close months read "146 N €155 N €"
 * (J3-019, D1-031, D3-015).
 *
 * Rule: the current month (the last one) and the largest month always print;
 * any other label prints only if its box clears every label already placed,
 * largest values first. Should the largest month's label touch the current
 * month's, it moves up one line when there is room, and is left out
 * otherwise (the current month wins; the value stays in the tooltip).
 *
 * SVG text cannot be measured during the server render, so widths are
 * estimated from the characters, a little wider than Inter draws them.
 */

export interface ValueLabel {
  /** Centre of the text (text-anchor middle), in chart units. */
  x: number;
  /** Baseline, in chart units. */
  y: number;
  text: string;
  /** What the label prints; ranks the optional labels. */
  value: number;
}

export interface LabelBox {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

const NARROW = /[\s.,:;'’]/u;
const DIGIT = /\d/;
const UPPER = /\p{Lu}/u;
const LOWER = /\p{Ll}/u;

/** Approximate advance width of `text` at `fontSize`, in the same units. */
export function estimateTextWidth(text: string, fontSize: number): number {
  let em = 0;
  for (const ch of text) {
    if (NARROW.test(ch)) em += 0.3;
    else if (DIGIT.test(ch)) em += 0.62;
    else if (UPPER.test(ch)) em += 0.75;
    else if (LOWER.test(ch)) em += 0.6;
    else em += 0.68;
  }
  return em * fontSize;
}

/** The box a centred label covers: cap height above the baseline, a little below. */
export function labelBox(x: number, y: number, text: string, fontSize: number): LabelBox {
  const half = estimateTextWidth(text, fontSize) / 2;
  return { left: x - half, right: x + half, top: y - 0.8 * fontSize, bottom: y + 0.2 * fontSize };
}

export function boxesOverlap(a: LabelBox, b: LabelBox, gap = 0): boolean {
  return a.left < b.right + gap && b.left < a.right + gap && a.top < b.bottom + gap && b.top < a.bottom + gap;
}

export interface FitOptions {
  fontSize: number;
  /** Air kept between two labels, in chart units. */
  gap?: number;
  /** Highest a lifted label's top may go (the top of the chart). */
  minTop?: number;
  /** Other marks a label must not cover (e.g. the return markers). */
  obstacles?: readonly LabelBox[];
}

/**
 * Which labels to print, and where: label index → baseline y. `labels[i]` is
 * null for a month that prints no value.
 */
export function fitValueLabels(labels: readonly (ValueLabel | null)[], options: FitOptions): Map<number, number> {
  const { fontSize, gap = 2, minTop = 0, obstacles = [] } = options;
  const placed = new Map<number, number>();
  const boxes: LabelBox[] = [];
  const boxAt = (i: number, y: number) => labelBox(labels[i]!.x, y, labels[i]!.text, fontSize);
  const free = (box: LabelBox) => ![...boxes, ...obstacles].some((b) => boxesOverlap(box, b, gap));
  const place = (i: number, y: number) => {
    placed.set(i, y);
    boxes.push(boxAt(i, y));
  };

  const present = labels.flatMap((l, i) => (l ? [i] : []));
  if (present.length === 0) return placed;

  // The current month: always.
  const last = labels.length - 1;
  const lastLabel = labels[last];
  if (lastLabel) place(last, lastLabel.y);

  // The largest month: always, one line up if it would touch the current month's label.
  const max = present.reduce((best, i) => (labels[i]!.value >= labels[best]!.value ? i : best), present[0]);
  if (!placed.has(max)) {
    const y = labels[max]!.y;
    if (free(boxAt(max, y))) {
      place(max, y);
    } else {
      const lifted = y - (fontSize + gap);
      const box = boxAt(max, lifted);
      if (box.top >= minTop && free(box)) place(max, lifted);
    }
  }

  // The others, largest first, only where they fit.
  const rest = present
    .filter((i) => !placed.has(i) && i !== max)
    .sort((a, b) => labels[b]!.value - labels[a]!.value || b - a);
  for (const i of rest) {
    const y = labels[i]!.y;
    if (free(boxAt(i, y))) place(i, y);
  }
  return placed;
}
