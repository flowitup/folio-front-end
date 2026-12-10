/**
 * The block "dateField" (S3-WEB-23, the typed date box with its calendar):
 * the same keys in vi, fr and en (fr and en are working texts), every value
 * non-empty, the same {placeholders} in each language, and the Vietnamese
 * texts as the PO wrote them.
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
  vi: leaves((vi as unknown as { dateField: Tree }).dateField),
  fr: leaves((fr as unknown as { dateField: Tree }).dateField),
  en: leaves((en as unknown as { dateField: Tree }).dateField),
};

const placeholders = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();

describe("dateField i18n", () => {
  it("vi, fr and en carry the same keys, none empty", () => {
    const keys = Object.keys(blocks.vi).sort();
    expect(keys.length).toBe(12);
    expect(Object.keys(blocks.fr).sort()).toEqual(keys);
    expect(Object.keys(blocks.en).sort()).toEqual(keys);
    for (const block of Object.values(blocks)) {
      for (const value of Object.values(block)) expect(value.trim().length).toBeGreaterThan(0);
    }
  });

  it("every language fills the same {placeholders}", () => {
    for (const [key, value] of Object.entries(blocks.vi)) {
      expect(placeholders(blocks.fr[key]), key).toEqual(placeholders(value));
      expect(placeholders(blocks.en[key]), key).toEqual(placeholders(value));
    }
  });

  it("the Vietnamese texts are the PO's", () => {
    expect(blocks.vi.placeholder).toBe("ngày/tháng/năm");
    expect(blocks.vi.openCalendar).toBe("Mở lịch");
    expect(blocks.vi["errors.noSuchDay"]).toBe("Ngày không có: tháng {month} chỉ có {days} ngày.");
    expect(blocks.vi["errors.untilToday"]).toBe("Chọn ngày đến {max} (hôm nay).");
    expect(blocks.vi["errors.between"]).toBe("Chọn ngày từ {min} đến {max}.");
  });
});
