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
/** The identity block's printed lines, one per paragraph, in order. */
const lines = (el: HTMLElement) => Array.from(el.querySelectorAll("p")).map((p) => text(p).trim());

/** Vitry with the six fields of `a1f1291` + `f6cded4` (live on :5100 at 00:41Z). */
const VITRY6: MoneyFlow = {
  ...VITRY,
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
const SPENT6 = {
  company: { ...purse([62202.5, 41], [25283.4, 38], [192.6, 4]), total: 87678.5, count: 83 },
  personal: { ...purse([3600, 1], [1584.6, 3], [0, 0]), total: 5184.6, count: 4 },
  unassigned: { ...purse([0, 0], [1861.2, 6], [0, 0]), total: 1861.2, count: 6, credit_notes: { total: -94.8, count: 1 } },
};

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
    expect(lines(screen.getByTestId("money-flow-identity"))).toEqual([
      "98 246,28 € vào quỹ + 1 861,20 € chi không thuộc quỹ nào",
      "= 94 724,30 € đã chi",
      "+ 900,00 € tiền mặt ứng trước + 4 483,18 € còn trong quỹ công ty.",
    ]);
    // No `credit_notes` served by this API: no line under "đã chi" (W5-11).
    expect(screen.queryByTestId("money-flow-credit-notes")).toBeNull();
  });

  it("prints the cash advances' served count and, under 'đã chi', the served credit notes (PO W6-6, W5-11, D3 01:51Z)", () => {
    render(<MoneyFlowList model={ok(VITRY6, SPENT6)} pending={PENDING} pendingFailed={false} />);
    expect(text(screen.getByTestId("money-flow-row-company-cash_advanced"))).toContain("2 lần · chưa thành khoản chi");
    expect(lines(screen.getByTestId("money-flow-identity"))).toEqual([
      "98 246,28 € vào quỹ + 1 861,20 € chi không thuộc quỹ nào",
      "= 94 724,30 € đã chi",
      "= đã trừ 1 khoản trả hàng 94,80 €",
      "+ 900,00 € tiền mặt ứng trước + 4 483,18 € còn trong quỹ công ty.",
    ]);
    // The "= " before it only lines it up under the figure: hidden from screen readers, not printed.
    const notes = screen.getByTestId("money-flow-credit-notes");
    expect(notes.querySelector('[aria-hidden="true"]')?.className).toContain("invisible");
  });

  it("prints no credit-note line when the server counts none (absent at 0, W5-11)", () => {
    const none: MoneyFlow = { ...VITRY6, credit_notes: { total: "0.00", count: 0 } };
    const spent = { ...SPENT6, unassigned: { ...SPENT6.unassigned, credit_notes: { total: 0, count: 0 } } };
    render(<MoneyFlowList model={ok(none, spent)} pending={PENDING} pendingFailed={false} />);
    expect(screen.queryByTestId("money-flow-credit-notes")).toBeNull();
    expect(lines(screen.getByTestId("money-flow-identity"))).toHaveLength(3);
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
    expect(lines(screen.getByTestId("money-flow-identity"))).toEqual([
      "39 845,13 € vào quỹ + 1 817,52 € chi không thuộc quỹ nào + 53 878,77 € quỹ công ty đang âm",
      "= 95 541,42 € đã chi.",
    ]);
  });
});
