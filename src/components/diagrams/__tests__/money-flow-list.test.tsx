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

import { MoneyFlowList } from "@/components/diagrams/money-flow-list";
import { buildMoneyFlow, type MoneyFlow } from "@/lib/diagrams/money-flow";
import type { SpentByPurse } from "@/lib/api/invoice-api";

const purse = (labor: [number, number], materials: [number, number], others: [number, number]): SpentByPurse => ({
  total: 0,
  count: 0,
  by_type: {
    labor: { total: labor[0], count: labor[1] },
    materials_services: { total: materials[0], count: materials[1] },
    others: { total: others[0], count: others[1] },
  },
  credit_notes: { total: 0, count: 0 },
});

/** Vitry, live on :5100 at 23:18Z. */
const VITRY: MoneyFlow = {
  inflows: [
    { source: "client_payments", purse: "company", total: "93061.68", count: 2 },
    { source: "releases", purse: "personal", total: "1500.00", count: 1 },
    { source: "personal_added", purse: "personal", total: "3684.60", count: null },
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
};
const SPENT = {
  company: purse([62202.5, 41], [25283.4, 38], [192.6, 4]),
  personal: purse([3600, 1], [1584.6, 3], [0, 0]),
  unassigned: purse([0, 0], [1861.2, 6], [0, 0]),
};

const text = (el: HTMLElement) => (el.textContent ?? "").replace(/\s+/g, " ");

function ok(flow: MoneyFlow, spent: typeof SPENT = SPENT) {
  const model = buildMoneyFlow(flow, spent);
  if (model.status !== "ok") throw new Error(model.status);
  return model;
}

const PENDING = { company: { amount: 1584.6, count: 3 }, bank: { amount: 1977.96, count: 5 } };

describe("MoneyFlowList (S3-WEB-19 money flow, list form; C8, C9, W3-2)", () => {
  it("prints each row of D3's list with the server's figures and the identity line (Vitry)", () => {
    render(<MoneyFlowList model={ok(VITRY, SPENT)} pending={PENDING} pendingFailed={false} />);
    expect(text(screen.getByTestId("money-flow-in-client_payments"))).toMatch(/Khách trả →, Quỹ công ty2 hóa đơn đã trả93\s061,68\s€/);
    expect(text(screen.getByTestId("money-flow-in-personal_added"))).toContain("phần quỹ cá nhân đang âm");
    expect(text(screen.getByTestId("money-flow-row-company-labor"))).toContain("lương đã trả");
    expect(text(screen.getByTestId("money-flow-row-company-cash_advanced"))).toContain("chưa thành khoản chi");
    expect(text(screen.getByTestId("money-flow-row-none-materials_services"))).toContain("6 khoản · khoản chi chưa ghi quỹ nào");
    expect(screen.queryByTestId("money-flow-row-personal-others")).toBeNull();
    expect(screen.queryByTestId("money-flow-below-zero-note")).toBeNull();
    expect(text(screen.getByTestId("money-flow-identity"))).toMatch(
      /98\s246,28\s€ vào quỹ \+ 1\s861,20\s€ chi không thuộc quỹ nào = 94\s724,30\s€ đã chi \+ 900,00\s€ tiền mặt ứng trước \+ 4\s483,18\s€ còn trong quỹ công ty\./
    );
  });

  it("prints the two waiting rows apart, each with its own count, never added (Chờ hoàn tiền)", () => {
    render(<MoneyFlowList model={ok(VITRY, SPENT)} pending={PENDING} pendingFailed={false} />);
    expect(text(screen.getByTestId("money-flow-pending-company"))).toMatch(/Chờ công ty hoàn 3 khoản · công ty còn nợ người đã chi 1\s584,60\s€/);
    expect(text(screen.getByTestId("money-flow-pending-bank"))).toMatch(/Chờ ngân hàng hoàn 5 khoản · ngân hàng còn nợ 1\s977,96\s€/);
    expect(screen.getByTestId("money-flow-pending").textContent).not.toMatch(/3\s562,56/);
  });

  it("lists the company purse below zero with no sentence: the list is every site's form here (W3-2, Ivry)", () => {
    const ivry: MoneyFlow = {
      ...VITRY,
      inflows: [
        { source: "releases", purse: "company", total: "33600.00", count: 1 },
        { source: "bank_refunds", purse: "personal", total: "273.00", count: 1 },
        { source: "personal_added", purse: "personal", total: "5972.13", count: null },
      ],
      in_total: "39845.13",
      unassigned: "1817.52",
      company_below_zero: "53878.77",
      spent: "95541.42",
      cash_advanced: "0.00",
      company_left: "0.00",
    };
    render(<MoneyFlowList model={ok(ivry)} pending={null} pendingFailed={true} />);
    expect(screen.queryByTestId("money-flow-below-zero-note")).toBeNull();
    expect(screen.getByTestId("money-flow-pending-error").textContent).toBe("Không tải được");
    expect(text(screen.getByTestId("money-flow-row-below-zero"))).toMatch(/53\s878,77\s€/);
    expect(text(screen.getByTestId("money-flow-identity"))).toMatch(/\+ 53\s878,77\s€ quỹ công ty đang âm = 95\s541,42\s€ đã chi\./);
  });
});
