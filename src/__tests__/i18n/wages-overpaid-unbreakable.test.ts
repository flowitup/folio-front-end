/**
 * Block 1 "Lương theo tháng": the overpaid label and its amount never split
 * across two lines (Design Lead re-check 2.l, D1 site-blocks: the month row
 * breaks only at "·"). The joins are no-break characters in the words.
 */
import { describe, it, expect } from "vitest";
import vi from "@/messages/vi.json";
import fr from "@/messages/fr.json";
import en from "@/messages/en.json";

const NBSP = " ";
const NB_HYPHEN = "‑";

describe("siteBlocks.wages.rowOverpaid keeps the label with its amount", () => {
  it("vi: trả dư 500,00 € is one unit", () => {
    expect(vi.siteBlocks.wages.rowOverpaid.startsWith(`trả${NBSP}dư${NBSP}{amount}`)).toBe(true);
  });

  it("fr: trop‑payé 500,00 € is one unit", () => {
    expect(fr.siteBlocks.wages.rowOverpaid.startsWith(`trop${NB_HYPHEN}payé${NBSP}{amount}`)).toBe(true);
  });

  it("en: overpaid 500,00 € is one unit", () => {
    expect(en.siteBlocks.wages.rowOverpaid.startsWith(`overpaid${NBSP}{amount}`)).toBe(true);
  });
});
