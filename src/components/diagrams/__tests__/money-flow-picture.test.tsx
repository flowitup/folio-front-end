import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("next-intl", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const vi_ = require("../../../messages/vi.json") as Record<string, unknown>;
  function resolve(obj: Record<string, unknown>, path: string): string {
    return (path.split(".").reduce<unknown>((acc, k) => {
      if (acc && typeof acc === "object") return (acc as Record<string, unknown>)[k];
      return undefined;
    }, obj) as string) ?? path;
  }
  const makeT = (ns: string) => (key: string, params?: Record<string, unknown>) => {
    let str = resolve(vi_, `${ns}.${key}`);
    if (params) for (const [k, v] of Object.entries(params)) str = str.replace(new RegExp(`\\{${k}\\}`, "g"), String(v));
    return str;
  };
  return { useLocale: () => "vi", useTranslations: (ns: string) => makeT(ns) };
});

import { MoneyFlowPicture } from "@/components/diagrams/money-flow-picture";
import { buildMoneyFlow, type MoneyFlow } from "@/lib/diagrams/money-flow";

const cell = (total: number, count: number) => ({ total, count });
const purse = (total: number, count: number, labor: [number, number], materials: [number, number], others: [number, number], notes: [number, number] = [0, 0]) => ({
  total,
  count,
  by_type: { labor: cell(...labor), materials_services: cell(...materials), others: cell(...others) },
  credit_notes: cell(...notes),
});

/** Vitry, live on :5100 at 00:41Z. */
const VITRY: MoneyFlow = {
  inflows: [
    { source: "personal_added", purse: "personal", total: "3684.60", count: null },
    { source: "client_payments", purse: "company", total: "93061.68", count: 2 },
    { source: "releases", purse: "personal", total: "1500.00", count: 1 },
  ],
  in_total: "98246.28",
  unassigned: "1861.20",
  company_below_zero: "0.00",
  spent: "94724.30",
  cash_advanced: "900.00",
  company_left: "4483.18",
  personal_left: "0.00",
  purses: { company: "4483.18", personal: "-3684.60" },
  balanced: true,
  purse_in: { company: "93061.68", personal: "5184.60" },
  spent_by_type: {
    labor: { total: "65802.50", count: 42 },
    materials_services: { total: "28729.20", count: 47 },
    others: { total: "192.60", count: 4 },
  },
  credit_notes: { total: "-94.80", count: 1 },
  cash_advanced_count: 2,
  company_spent_with_cash: "88578.50",
  as_of: "2026-12-09",
};
const VITRY_SPENT = {
  company: purse(87678.5, 83, [62202.5, 41], [25283.4, 38], [192.6, 4]),
  personal: purse(5184.6, 4, [3600, 1], [1584.6, 3], [0, 0]),
  unassigned: purse(1861.2, 6, [0, 0], [1861.2, 6], [0, 0], [-94.8, 1]),
};
const text = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ");

describe("MoneyFlowPicture (S3-WEB-19, approved money-flow-1280)", () => {
  it("draws Vitry's 11 ribbons and names each node with its served figure", () => {
    const model = buildMoneyFlow(VITRY, VITRY_SPENT);
    if (model.status !== "ok") throw new Error(model.status);
    const { container } = render(<MoneyFlowPicture model={model} site="Nhà 5 – Vitry" />);
    const svg = screen.getByRole("img");
    expect(svg.getAttribute("aria-label")).toBe("Sơ đồ tiền của Nhà 5 – Vitry, đơn vị euro; bảng bên dưới có cùng các dòng");
    expect(container.querySelectorAll("path[data-link]")).toHaveLength(11);
    // Each <text> of a node, joined by one space (the SVG lines are separate elements).
    const node = (id: string) =>
      Array.from(container.querySelector(`[data-node="${id}"]`)?.querySelectorAll("text") ?? [])
        .map((el) => text(el))
        .join(" ");
    expect(node("source:client_payments:company")).toMatch(/^Khách trả · 93 061,68 € 2 hóa đơn đã trả$/);
    expect(node("source:releases:personal")).toMatch(/^Giải ngân · 1 500,00 € 1 lần · ghi vào quỹ cá nhân$/);
    expect(node("source:personal_added:personal")).toMatch(/^Tiền cá nhân bỏ thêm · 3 684,60 € phần quỹ cá nhân đang âm$/);
    expect(node("purse:company")).toMatch(/^Quỹ công ty vào 93 061,68 €$/);
    expect(node("purse:personal")).toMatch(/^Quỹ cá nhân vào 5 184,60 €$/);
    expect(node("purse:unassigned")).toMatch(/^Không thuộc quỹ nào 1 861,20 € · 6 khoản không có tiền vào: khoản chi chưa ghi quỹ nào$/);
    expect(node("target:labor")).toMatch(/^Nhân công · 65 802,50 € lương đã trả$/);
    expect(node("target:materials_services")).toMatch(/^Vật tư & dịch vụ · 28 729,20 €$/);
    expect(node("target:others")).toMatch(/^Khác · 192,60 €$/);
    expect(node("target:cash_advanced")).toMatch(/^Tiền mặt ứng trước · 900,00 € 2 lần · chưa thành khoản chi$/);
    expect(node("target:company_left")).toMatch(/^Còn trong quỹ công ty · 4 483,18 € chưa chi$/);
    expect(container.querySelector('[data-node="target:personal_left"]')).toBeNull();
  });

  it("draws nothing when the model has no picture", () => {
    const model = buildMoneyFlow({ ...VITRY, company_below_zero: "10.00", company_left: "0.00", purses: { company: "-10.00", personal: "-3684.60" }, cash_advanced: "900.00" }, VITRY_SPENT);
    const { container } = render(model.status === "ok" ? <MoneyFlowPicture model={{ ...model, picture: false }} site="Vitry" /> : <p />);
    expect(container.querySelector("svg")).toBeNull();
  });
});
