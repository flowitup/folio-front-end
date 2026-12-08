/**
 * "Trả cả tháng" (C2, po.md §2.1): the block labor.payMonth carries the same
 * keys in vi, fr and en, and the Vietnamese reads exactly as po.md writes it.
 * French and English are working texts for the French reader.
 */

import { describe, it, expect } from "vitest";
import { createTranslator } from "next-intl";
import en from "../en.json";
import fr from "../fr.json";
import vi from "../vi.json";
import { formatMoney } from "@/lib/utils/formatters";

const amount = formatMoney("8717.50");
const words = { month: "11", year: "2026", monthName: "novembre", monthYear: "novembre 2026" };

describe("labor.payMonth words", () => {
  it("vi, fr and en have the same keys", () => {
    const keys = Object.keys(vi.labor.payMonth).sort();
    expect(Object.keys(fr.labor.payMonth).sort()).toEqual(keys);
    expect(Object.keys(en.labor.payMonth).sort()).toEqual(keys);
  });

  it("reads in Vietnamese as po.md §2.1 writes it", () => {
    const t = createTranslator({ locale: "vi", messages: vi, namespace: "labor.payMonth" });
    expect(t("button", words)).toBe("Trả cả tháng 11");
    expect(t("nothingOwed", words)).toBe("Tháng 11 đã trả đủ.");
    expect(t("title", { ...words, site: "Nhà 5 – Vitry" })).toBe("Trả cả tháng 11/2026 · Nhà 5 – Vitry");
    expect(t("totalLine", { count: 6, amount })).toBe(`6 thợ · ${amount}`);
    expect(t("submit", { count: 5, amount })).toBe(`Trả 5 thợ · ${amount}`);
    expect(t("doneToast", { ...words, count: 6, amount })).toBe(`Đã ghi 6 khoản trả lương tháng 11 · ${amount}`);
    expect(t("failed")).toBe("Chưa trả được. Không khoản nào được ghi.");
    // PO Q10 (wave 5): an answer that may not be Folio's own says only the first sentence.
    expect(t("failedUnsure")).toBe("Chưa trả được.");
    expect(t("stale")).toBe("Số liệu vừa thay đổi. Hãy xem lại.");
    expect(t("offline")).toBe("Chưa lưu được vì mất mạng");
    expect(amount).toBe("8 717,50 €");
  });

  it("French and English count one and several workers", () => {
    const tFr = createTranslator({ locale: "fr", messages: fr, namespace: "labor.payMonth" });
    const tEn = createTranslator({ locale: "en", messages: en, namespace: "labor.payMonth" });
    expect(tFr("submit", { count: 1, amount })).toBe(`Payer 1 ouvrier · ${amount}`);
    expect(tFr("submit", { count: 6, amount })).toBe(`Payer 6 ouvriers · ${amount}`);
    expect(tEn("totalLine", { count: 1, amount })).toBe(`1 worker · ${amount}`);
    expect(tEn("doneToast", { ...words, monthName: "November", count: 6, amount })).toBe(
      `Recorded 6 wage payments for November · ${amount}`,
    );
  });

  it("uses no retired word in Vietnamese", () => {
    const text = Object.values(vi.labor.payMonth).join(" ").toLowerCase();
    for (const word of ["dự án", "công nhân", "tổng tín dụng", "chờ hoàn ·", "không cộng"]) {
      expect(text).not.toContain(word);
    }
  });
});
