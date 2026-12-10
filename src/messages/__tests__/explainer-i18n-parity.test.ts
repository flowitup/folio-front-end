/**
 * The block "explainer" (S3-WEB-20, "Số này tính thế nào"): the same keys in
 * vi, fr and en (fr and en are working texts for the French reader), every
 * value non-empty, and the Vietnamese texts use the words of po.md §17.2
 * rule 6 (never "dự án", "công nhân", "Tổng tín dụng", "Chờ hoàn ·",
 * "không cộng"; "đánh dấu", never "tick").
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
  vi: leaves((vi as unknown as { explainer: Tree }).explainer),
  fr: leaves((fr as unknown as { explainer: Tree }).explainer),
  en: leaves((en as unknown as { explainer: Tree }).explainer),
};

describe("explainer i18n", () => {
  it("vi, fr and en carry the same keys, none empty", () => {
    const keys = Object.keys(blocks.vi).sort();
    expect(keys.length).toBeGreaterThan(20);
    expect(Object.keys(blocks.fr).sort()).toEqual(keys);
    expect(Object.keys(blocks.en).sort()).toEqual(keys);
    for (const block of Object.values(blocks)) {
      for (const value of Object.values(block)) expect(value.trim().length).toBeGreaterThan(0);
    }
  });

  it("the button's name and the title name the figure as po.md §17.2 rule 11 says", () => {
    expect(blocks.vi.triggerName).toBe("Số này tính thế nào: {name}");
    expect(blocks.vi["bank.figure"]).toBe("Chưa giải ngân");
    expect(blocks.vi["bank.reading"].startsWith("Đọc là: ")).toBe(true);
  });

  it("the Vietnamese texts use the new words", () => {
    for (const value of Object.values(blocks.vi)) {
      for (const banned of ["dự án", "công nhân", "Tổng tín dụng", "Chờ hoàn ·", "không cộng", "tick"]) {
        expect(value).not.toContain(banned);
      }
    }
  });
});
