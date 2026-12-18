/**
 * i18n parity for labor.weekPlan ("Kế hoạch tuần" v2): vi / fr / en carry the
 * same keys, none empty, the same placeholders, and the copy the owner asked
 * for word for word (the four ratings, the "late" sentence, the default
 * groups, "Việc của tôi", "Thêm ngày").
 */

import { describe, it, expect } from "vitest";
import { createTranslator } from "next-intl";
import en from "../en.json";
import fr from "../fr.json";
import vi from "../vi.json";

type Tree = { [key: string]: string | Tree };

function flatten(tree: Tree, prefix = ""): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(tree)) {
    if (typeof v === "string") out[prefix + k] = v;
    else Object.assign(out, flatten(v, `${prefix}${k}.`));
  }
  return out;
}

const locales = {
  en: flatten(en.labor.weekPlan as Tree),
  fr: flatten(fr.labor.weekPlan as Tree),
  vi: flatten(vi.labor.weekPlan as Tree),
};

/** The argument names of a message: "{day}", "{count, plural, …}" → ["count", "day"]. */
function placeholders(message: string): string[] {
  const names = new Set<string>();
  for (const match of message.matchAll(/\{\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*[,}]/g)) names.add(match[1]);
  return [...names].sort();
}

describe("labor.weekPlan i18n parity", () => {
  it("fr and vi have exactly the keys of en", () => {
    const enKeys = Object.keys(locales.en).sort();
    expect(Object.keys(locales.fr).sort()).toEqual(enKeys);
    expect(Object.keys(locales.vi).sort()).toEqual(enKeys);
  });

  it("no message is empty", () => {
    for (const [locale, messages] of Object.entries(locales)) {
      for (const [key, value] of Object.entries(messages)) {
        expect(value.trim(), `${locale}: ${key}`).not.toBe("");
      }
    }
  });

  it("every message takes the same arguments in every locale", () => {
    for (const key of Object.keys(locales.vi)) {
      // French and English need the count to choose a plural; Vietnamese has none.
      const wanted = placeholders(locales.en[key]);
      expect(placeholders(locales.fr[key]), `fr: ${key}`).toEqual(wanted);
      const viArgs = placeholders(locales.vi[key]);
      for (const arg of viArgs) expect(wanted, `vi: ${key} uses {${arg}}`).toContain(arg);
      for (const arg of wanted) {
        if (arg !== "count") expect(viArgs, `vi: ${key} lacks {${arg}}`).toContain(arg);
      }
    }
  });

  it("no v1 wording is left (one job per day, done / partial, carry over)", () => {
    for (const messages of Object.values(locales)) {
      for (const key of Object.keys(messages)) {
        expect(key).not.toMatch(/^(rail|plan|strip|unplanned|list|row|cols)\./);
        expect(key).not.toMatch(/^status\.(done|partial|todo)$/);
      }
    }
  });

  it("names the four ratings as the owner asked", () => {
    const t = createTranslator({ locale: "vi", messages: vi, namespace: "labor.weekPlan" });
    expect(t("status.achieved")).toBe("Đạt yêu cầu");
    expect(t("status.acceptable")).toBe("Tạm được");
    expect(t("status.not_achieved")).toBe("Chưa đạt");
    expect(t("status.skipped")).toBe("Không làm");
    expect(t("owner.title")).toBe("Việc của tôi");
    expect(t("task.addDay")).toBe("Thêm ngày");
    expect(t("addDay.keep")).toBe("Giữ cả hai");
  });

  it("names the default groups", () => {
    const t = createTranslator({ locale: "vi", messages: vi, namespace: "labor.weekPlan.group" });
    expect((["doors", "plumbing_electric", "paint", "finishing", "other"] as const).map((group) => t(group))).toEqual([
      "Cửa",
      "Điện nước",
      "Sơn",
      "Hoàn thiện",
      "Khác",
    ]);
  });

  it("builds the late sentence of the spec", () => {
    const t = createTranslator({ locale: "vi", messages: vi, namespace: "labor.weekPlan" });
    expect(t("delay.labelReason", { day: t("dow.inline.wed"), qty: "3/5 cửa", reason: t("reasonInline.materials") })).toBe(
      "Trễ so với dự tính: thứ 4 mới 3/5 cửa, thiếu vật tư",
    );
    expect(t("delay.label", { day: t("dow.inline.wed"), qty: "3/5 cửa" })).toBe("Trễ so với dự tính: thứ 4 mới 3/5 cửa");
  });

  it("says '1 task behind plan' / '2 tasks behind plan' in English and French", () => {
    const tEn = createTranslator({ locale: "en", messages: en, namespace: "labor.weekPlan" });
    expect(tEn("summary.delayed", { count: 1 })).toBe("1 task behind plan");
    expect(tEn("summary.delayed", { count: 2 })).toBe("2 tasks behind plan");
    const tFr = createTranslator({ locale: "fr", messages: fr, namespace: "labor.weekPlan" });
    expect(tFr("summary.delayed", { count: 1 })).toBe("1 tâche en retard sur le prévu");
    expect(tFr("summary.delayed", { count: 3 })).toBe("3 tâches en retard sur le prévu");
  });

  it("names the summary's filter: 'Bỏ lọc', and how many tasks are left", () => {
    const tVi = createTranslator({ locale: "vi", messages: vi, namespace: "labor.weekPlan" });
    expect(tVi("filter.clear")).toBe("Bỏ lọc");
    expect(tVi("filter.count", { count: 2 })).toBe("2 việc");
    expect(tVi("filter.unit", { unit: "m²" })).toBe("Đơn vị: m²");
    const tEn = createTranslator({ locale: "en", messages: en, namespace: "labor.weekPlan" });
    expect(tEn("filter.count", { count: 1 })).toBe("1 task");
    expect(tEn("filter.count", { count: 0 })).toBe("0 tasks");
    const tFr = createTranslator({ locale: "fr", messages: fr, namespace: "labor.weekPlan" });
    expect(tFr("filter.count", { count: 1 })).toBe("1 tâche");
    expect(tFr("filter.count", { count: 2 })).toBe("2 tâches");
    expect(Object.keys(en.labor.weekPlan.filter).sort()).toEqual(Object.keys(vi.labor.weekPlan.filter).sort());
  });
});
