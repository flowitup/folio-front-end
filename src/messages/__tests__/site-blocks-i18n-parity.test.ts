/**
 * The block "siteBlocks" (S3-WEB-18, "Bảng số liệu của công trình"): the same
 * keys in vi, fr and en (fr and en are working texts), every value non-empty,
 * the same placeholders in the three languages, the Vietnamese texts with the
 * words of po.md §17.2 rule 6, and the sentence of gate change PO 2a.
 */
import { describe, it, expect } from "vitest";
import en from "../en.json";
import fr from "../fr.json";
import vi from "../vi.json";

type Tree = { [key: string]: string | Tree };
const leaves = (tree: Tree, prefix = ""): Record<string, string> =>
  Object.entries(tree).reduce<Record<string, string>>((acc, [key, value]) => {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === "string") acc[path] = value;
    else Object.assign(acc, leaves(value, path));
    return acc;
  }, {});

const blocks = {
  vi: leaves((vi as unknown as { siteBlocks: Tree }).siteBlocks),
  fr: leaves((fr as unknown as { siteBlocks: Tree }).siteBlocks),
  en: leaves((en as unknown as { siteBlocks: Tree }).siteBlocks),
};

/** "{amount}", "<lock>" — the names a text needs from the code. */
const slots = (text: string) =>
  [...text.matchAll(/\{(\w+)|<(\w+)>/g)].map((m) => m[1] ?? `<${m[2]}>`).sort();

describe("siteBlocks i18n", () => {
  it("vi, fr and en carry the same keys, none empty", () => {
    const keys = Object.keys(blocks.vi).sort();
    expect(keys.length).toBeGreaterThan(20);
    expect(Object.keys(blocks.fr).sort()).toEqual(keys);
    expect(Object.keys(blocks.en).sort()).toEqual(keys);
    for (const block of Object.values(blocks)) {
      for (const value of Object.values(block)) expect(value.trim().length).toBeGreaterThan(0);
    }
  });

  it("each text asks for the same values in the three languages", () => {
    for (const key of Object.keys(blocks.vi)) {
      expect([key, slots(blocks.fr[key])]).toEqual([key, slots(blocks.vi[key])]);
      expect([key, slots(blocks.en[key])]).toEqual([key, slots(blocks.vi[key])]);
    }
  });

  it("the footer keeps the approved label and the sentence of PO 2a", () => {
    expect(blocks.vi.heading).toBe("Bảng số liệu của công trình");
    expect(blocks.vi["wages.title"]).toBe("Lương theo tháng");
    expect(blocks.vi["wages.total"]).toBe("Cộng {count} tháng · còn nợ");
    expect(`${blocks.vi["wages.totalLine"]} ${blocks.vi["wages.why"]}`).toBe(
      "Phát sinh {earned} · đã trả {paid}. Còn nợ không bằng phát sinh trừ đã trả: {amount} trả dư của {months} không trừ vào tháng khác."
    );
  });

  it("the Vietnamese texts use the new words", () => {
    for (const value of Object.values(blocks.vi)) {
      for (const banned of ["dự án", "công nhân", "Tổng tín dụng", "Chờ hoàn ·", "không cộng", "tick"]) {
        expect(value).not.toContain(banned);
      }
    }
  });
});
