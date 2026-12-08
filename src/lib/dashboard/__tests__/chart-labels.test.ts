import { describe, it, expect } from "vitest";
import {
  boxesOverlap,
  estimateTextWidth,
  fitValueLabels,
  labelBox,
  type ValueLabel,
} from "../chart-labels";

/** Six months, 34 units apart, as on the "Chi tiêu hàng tháng theo loại" minis. */
const midX = (i: number) => 20 + i * 34;
const label = (i: number, y: number, text: string, value: number): ValueLabel => ({ x: midX(i), y, text, value });
const shown = (m: Map<number, number>) => [...m.keys()].sort((a, b) => a - b);

describe("estimateTextWidth", () => {
  it("is a little wider than Inter draws the labels (measured in Chromium)", () => {
    // Measured: "158,4 N €" 38.3, "146 N €" 31, "825 €" 23.5 at 8.5; "1.039,5 công" 60.3 at 10.
    expect(estimateTextWidth("158,4 N €", 8.5)).toBeGreaterThan(38.3);
    expect(estimateTextWidth("146 N €", 8.5)).toBeGreaterThan(31);
    expect(estimateTextWidth("825 €", 8.5)).toBeGreaterThan(23.5);
    expect(estimateTextWidth("1 039,5 công", 10)).toBeGreaterThan(60.3 * 0.95);
    // ...but not so wide that well separated labels get dropped.
    expect(estimateTextWidth("158,4 N €", 8.5)).toBeLessThan(38.3 * 1.15);
  });
});

describe("boxesOverlap", () => {
  it("needs both a horizontal and a vertical overlap", () => {
    const a = labelBox(100, 20, "146 N €", 8.5);
    expect(boxesOverlap(a, labelBox(120, 20, "146 N €", 8.5))).toBe(true);
    expect(boxesOverlap(a, labelBox(120, 40, "146 N €", 8.5))).toBe(false);
    expect(boxesOverlap(a, labelBox(160, 20, "146 N €", 8.5))).toBe(false);
  });
});

describe("fitValueLabels", () => {
  it("drops a neighbour that would touch the largest month (the '146 N €155 N €' case)", () => {
    // Owner's Nhân công, Sep–Nov at almost the same height, December empty.
    const labels = [null, null, label(2, 21.3, "146 N €", 146000), label(3, 20, "158,4 N €", 158400), label(4, 47, "94,9 N €", 94900), null];
    const placed = fitValueLabels(labels, { fontSize: 8.5 });
    expect(shown(placed)).toEqual([3, 4]);
    expect(placed.get(3)).toBe(20);
  });

  it("always keeps the current month and the largest, then whatever still fits", () => {
    // Owner's Vật tư: Sep and Oct touch; Nov and Dec clear their neighbours.
    const labels = [null, null, label(2, 67.1, "55,3 N €", 55300), label(3, 61.2, "66,8 N €", 66800), label(4, 67.2, "55 N €", 55000), label(5, 79.1, "31,5 N €", 31500)];
    expect(shown(fitValueLabels(labels, { fontSize: 8.5 }))).toEqual([3, 4, 5]);
  });

  it("keeps every label when none touches another", () => {
    const labels = [label(0, 93, "370 €", 370), label(1, 93, "310 €", 310), label(2, 93, "245 €", 245), label(3, 93, "124 €", 124)];
    expect(shown(fitValueLabels(labels, { fontSize: 8.5 }))).toEqual([0, 1, 2, 3]);
  });

  it("never leaves two printed labels touching", () => {
    const labels = [0, 1, 2, 3, 4, 5].map((i) => label(i, 20 + (i % 2), "158,4 N €", 150000 + i * 1000));
    const placed = fitValueLabels(labels, { fontSize: 8.5 });
    const boxes = [...placed].map(([i, y]) => labelBox(labels[i]!.x, y, labels[i]!.text, 8.5));
    for (let a = 0; a < boxes.length; a++)
      for (let b = a + 1; b < boxes.length; b++) expect(boxesOverlap(boxes[a], boxes[b])).toBe(false);
    // The current month and the largest (the same month here) are among them.
    expect(placed.has(5)).toBe(true);
  });

  it("lifts the largest month one line when it would touch the current month", () => {
    const labels = [null, null, null, null, label(4, 40, "158,4 N €", 158400), label(5, 42, "150 N €", 150000)];
    const placed = fitValueLabels(labels, { fontSize: 8.5, gap: 2 });
    expect(placed.get(5)).toBe(42);
    expect(placed.get(4)).toBeCloseTo(40 - 10.5);
  });

  it("leaves the largest month out when there is no room above (the current month wins)", () => {
    const labels = [null, null, null, null, label(4, 20, "158,4 N €", 158400), label(5, 21, "150 N €", 150000)];
    // A return marker sits above the largest month.
    const marker = { left: midX(4) - 4, right: midX(4) + 4, top: 5, bottom: 10 };
    const placed = fitValueLabels(labels, { fontSize: 8.5, gap: 2, obstacles: [marker] });
    expect(shown(placed)).toEqual([5]);
  });

  it("prints nothing when no month has a value", () => {
    expect(fitValueLabels([null, null, null], { fontSize: 10 }).size).toBe(0);
  });
});
