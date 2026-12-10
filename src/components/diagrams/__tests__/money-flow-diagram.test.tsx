import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";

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

const fetchInvoicesWithMeta = vi.fn();
const fetchRefundableExpenses = vi.fn();
vi.mock("@/lib/api/invoice-api", () => ({ fetchInvoicesWithMeta: (...a: unknown[]) => fetchInvoicesWithMeta(...a) }));
vi.mock("@/lib/api/billing/refundable-invoices", () => ({
  fetchRefundableExpenses: (...a: unknown[]) => fetchRefundableExpenses(...a),
}));

import { MoneyFlowDiagram } from "@/components/diagrams/money-flow-diagram";

const cell = (total: number, count: number) => ({ total, count });
const purse = (labor: [number, number], materials: [number, number], others: [number, number]) => ({
  total: 0,
  count: 0,
  by_type: { labor: cell(...labor), materials_services: cell(...materials), others: cell(...others) },
  credit_notes: cell(0, 0),
});

/** Vitry and Ivry, live on :5100 (GET, owner) at 23:18Z and 23:52Z. */
const VITRY = {
  money_flow: {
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
  },
  spent_by_purse_and_type: {
    company: purse([62202.5, 41], [25283.4, 38], [192.6, 4]),
    personal: purse([3600, 1], [1584.6, 3], [0, 0]),
    unassigned: purse([0, 0], [1861.2, 6], [0, 0]),
  },
};
const IVRY = {
  money_flow: {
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
    personal_left: "0.00",
    purses: { company: "-53878.77", personal: "-5972.13" },
    balanced: true,
  },
  spent_by_purse_and_type: {
    company: purse([52807.5, 37], [34473.17, 28], [198.1, 4]),
    personal: purse([2877.5, 3], [3367.63, 4], [0, 0]),
    unassigned: purse([0, 0], [1817.52, 4], [0, 0]),
  },
};
/** Vitry with the six fields of `a1f1291` + `f6cded4` (live on :5100 at 00:41Z). */
const VITRY6 = {
  money_flow: {
    ...VITRY.money_flow,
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
  },
  spent_by_purse_and_type: {
    company: { ...purse([62202.5, 41], [25283.4, 38], [192.6, 4]), total: 87678.5, count: 83 },
    personal: { ...purse([3600, 1], [1584.6, 3], [0, 0]), total: 5184.6, count: 4 },
    unassigned: { ...purse([0, 0], [1861.2, 6], [0, 0]), total: 1861.2, count: 6, credit_notes: cell(-94.8, 1) },
  },
};
const VITRY_REFUNDS = {
  items: [],
  total: 8,
  summary: { refundable_amount: 1584.6, refundable_count: 3, bank_outstanding: 1977.96, bank_outstanding_count: 5 },
};

let width = 0;
const text = (el: HTMLElement) => (el.textContent ?? "").replace(/\s+/g, " ");

beforeEach(() => {
  fetchInvoicesWithMeta.mockReset();
  fetchRefundableExpenses.mockReset();
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => width });
});
afterEach(() => {
  // jsdom's own clientWidth is 0: put it back for the other files.
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 0 });
});

describe("MoneyFlowDiagram (S3-WEB-19, money flow page; C8, C9, W3-2)", () => {
  it("from 1 000 px shows Dạng bảng with the server's rows, the two waiting rows and the line (Vitry)", async () => {
    width = 1145;
    fetchInvoicesWithMeta.mockResolvedValue(VITRY);
    fetchRefundableExpenses.mockResolvedValue(VITRY_REFUNDS);
    render(<MoneyFlowDiagram projectId="p1" siteName="Nhà 5 – Vitry" />);
    await waitFor(() => expect(screen.getByTestId("money-flow-table")).toBeTruthy());
    expect(fetchRefundableExpenses).toHaveBeenCalledWith({ projectId: "p1", limit: 1 });
    expect(screen.getByTestId("diagram-subtitle").textContent).toMatch(/^Nhà 5 – Vitry · từ đầu công trình đến \d\d\/\d\d\/\d{4} · đơn vị: euro$/);
    // The detail of a row into a purse stands under "Từ" (D3 01:58Z): "Giải ngân" / "1 lần".
    const [releasesFrom, releasesTo] = Array.from(screen.getByTestId("money-flow-in-releases").querySelectorAll("td"));
    expect(text(releasesFrom)).toBe("Giải ngân1 lần");
    expect(text(releasesTo)).toBe("Quỹ cá nhân");
    // The detail of a row going out stays under "Đến": "Nhân công" / "lương đã trả".
    const [laborFrom, laborTo] = Array.from(screen.getByTestId("money-flow-row-company-labor").querySelectorAll("td"));
    expect(text(laborFrom)).toBe("Quỹ công ty");
    expect(text(laborTo)).toBe("Nhân cônglương đã trả");
    expect(screen.queryByTestId("money-flow-below-zero-note")).toBeNull();
    expect(text(screen.getByTestId("money-flow-pending-company"))).toMatch(/^Chờ công ty hoàn 1\s584,60\s€ · 3 khoản · công ty còn nợ người đã chi$/);
    expect(text(screen.getByTestId("money-flow-identity"))).toMatch(/= 94\s724,30\s€ đã chi\+ 900,00\s€ tiền mặt ứng trước/);
    expect(screen.queryByTestId("money-flow-list")).toBeNull();
    // No picture on this API: none of the picture's own texts (PO W6-6).
    expect(screen.queryByTestId("money-flow-table-note")).toBeNull();
    expect(screen.queryByTestId("money-flow-legend")).toBeNull();
    expect(screen.queryByTestId("money-flow-read-how")).toBeNull();
  });

  it("prints the server's day (money_flow.as_of) in the heading once the answer is read, not the reader's clock", async () => {
    width = 1145;
    fetchInvoicesWithMeta.mockResolvedValue({ ...VITRY, money_flow: { ...VITRY.money_flow, as_of: "2026-11-30" } });
    fetchRefundableExpenses.mockResolvedValue(VITRY_REFUNDS);
    render(<MoneyFlowDiagram projectId="p1" siteName="Nhà 5 – Vitry" />);
    await waitFor(() => expect(screen.getByTestId("money-flow-table")).toBeTruthy());
    expect(screen.getByTestId("diagram-subtitle").textContent).toBe(
      "Nhà 5 – Vitry · từ đầu công trình đến 30/11/2026 · đơn vị: euro"
    );
  });

  it("draws the picture over Dạng bảng from 1 000 px when the six fields are served, and never in the list form", async () => {
    width = 1145;
    fetchInvoicesWithMeta.mockResolvedValue(VITRY6);
    fetchRefundableExpenses.mockResolvedValue(VITRY_REFUNDS);
    const { unmount } = render(<MoneyFlowDiagram projectId="p1" siteName="Nhà 5 – Vitry" />);
    await waitFor(() => expect(screen.getByTestId("money-flow-picture")).toBeTruthy());
    expect(screen.getByTestId("money-flow-table")).toBeTruthy();
    expect(screen.queryByTestId("money-flow-below-zero-note")).toBeNull();
    // One card as drawn (D3 01:58Z): the picture, "Dạng bảng", "Chờ hoàn tiền" and the legend.
    const card = screen.getByTestId("money-flow-picture").closest(".folio-card");
    expect(card).not.toBeNull();
    expect(screen.getByTestId("money-flow-table").closest(".folio-card")).toBe(card);
    expect(screen.getByTestId("money-flow-pending").closest(".folio-card")).toBe(card);
    expect(screen.getByTestId("money-flow-legend").closest(".folio-card")).toBe(card);
    // PO W6-6: the drawn texts that go with the picture, as D3 drew them.
    expect(screen.getByTestId("money-flow-table-note").textContent).toBe("Cùng các dòng tiền của hình.");
    const legend = screen.getByTestId("money-flow-legend");
    expect(legend.textContent).toMatch(/^Độ dày dải = số tiền, dải nhỏ nhất vẫn dày 2 px/);
    expect(Array.from(legend.querySelectorAll("[data-legend]")).map((el) => el.getAttribute("data-legend"))).toEqual([
      "labor",
      "materials_services",
      "others",
      "cash_advanced",
      "company_left",
    ]);
    expect(text(screen.getByTestId("money-flow-read-how"))).toBe(
      "Đọc thế nàoTrái: tiền vào quỹ từ đâu. Giữa: chi qua quỹ nào. Phải: tiền đi đâu."
    );
    expect(text(screen.getByTestId("money-flow-row-company-cash_advanced"))).toContain("2 lần · chưa thành khoản chi");
    expect(text(screen.getByTestId("money-flow-credit-notes"))).toBe("= đã trừ 1 khoản trả hàng 94,80 €");
    unmount();
    width = 862;
    render(<MoneyFlowDiagram projectId="p1" siteName="Nhà 5 – Vitry" />);
    await waitFor(() => expect(screen.getByTestId("money-flow-list")).toBeTruthy());
    expect(screen.queryByTestId("money-flow-picture")).toBeNull();
    // The list form keeps the served count and the credit-note line, without the picture's texts.
    expect(screen.queryByTestId("money-flow-legend")).toBeNull();
    expect(screen.queryByTestId("money-flow-read-how")).toBeNull();
    expect(screen.queryByTestId("money-flow-table-note")).toBeNull();
    expect(text(screen.getByTestId("money-flow-credit-notes"))).toBe("= đã trừ 1 khoản trả hàng 94,80 €");
  });

  it("puts the one W3-2 sentence over Dạng bảng while the company purse is below zero, from 1 000 px only (Ivry)", async () => {
    width = 1145;
    fetchInvoicesWithMeta.mockResolvedValue(IVRY);
    fetchRefundableExpenses.mockResolvedValue(VITRY_REFUNDS);
    render(<MoneyFlowDiagram projectId="p2" siteName="27 rue Marat, 94200 Ivry-sur-Seine" />);
    await waitFor(() => expect(screen.getByTestId("money-flow-table")).toBeTruthy());
    expect(screen.getByTestId("money-flow-below-zero-note").textContent).toBe(
      "Quỹ công ty đang âm nên sơ đồ không vẽ được: bảng dưới đây có đủ các dòng tiền."
    );
    expect(text(screen.getByTestId("money-flow-in-bank_refunds"))).toMatch(/Ngân hàng hoàn chi phí1 lầnQuỹ cá nhân273,00\s€/);
    expect(text(screen.getByTestId("money-flow-row-below-zero"))).toMatch(/Quỹ công ty đang âmQuỹ công ty53\s878,77\s€/);
    expect(screen.queryByTestId("money-flow-legend")).toBeNull();
    expect(screen.queryByTestId("money-flow-read-how")).toBeNull();
    expect(screen.queryByTestId("money-flow-table-note")).toBeNull();
  });

  it("shows the list form below 1 000 px of content width, with no sentence (C9, W3-2; Ivry at 1024)", async () => {
    width = 862;
    fetchInvoicesWithMeta.mockResolvedValue(IVRY);
    fetchRefundableExpenses.mockResolvedValue(VITRY_REFUNDS);
    render(<MoneyFlowDiagram projectId="p2" siteName="Ivry" />);
    await waitFor(() => expect(screen.getByTestId("money-flow-list")).toBeTruthy());
    expect(screen.queryByTestId("money-flow-table")).toBeNull();
    expect(screen.queryByTestId("money-flow-below-zero-note")).toBeNull();
    expect(screen.getByTestId("money-flow-box").getAttribute("data-form")).toBe("list");
  });

  it("gives the error state with Thử lại for a kind of money the web does not know, and for balanced false", async () => {
    width = 1145;
    const unknown = {
      ...VITRY,
      money_flow: {
        ...VITRY.money_flow,
        inflows: [...VITRY.money_flow.inflows, { source: "releases_not_bank_money", purse: "personal", total: "1.00", count: 1 }],
      },
    };
    fetchInvoicesWithMeta.mockResolvedValue(unknown);
    fetchRefundableExpenses.mockResolvedValue(VITRY_REFUNDS);
    const { unmount } = render(<MoneyFlowDiagram projectId="p1" siteName="Vitry" />);
    await waitFor(() => expect(screen.getByTestId("diagram-error")).toBeTruthy());
    expect(screen.getByRole("button", { name: "Thử lại" })).toBeTruthy();
    expect(screen.queryByTestId("money-flow-table")).toBeNull();
    unmount();

    fetchInvoicesWithMeta.mockResolvedValue({ ...VITRY, money_flow: { ...VITRY.money_flow, balanced: false } });
    render(<MoneyFlowDiagram projectId="p1" siteName="Vitry" />);
    await waitFor(() => expect(screen.getByTestId("diagram-error")).toBeTruthy());
    expect(screen.queryByText(/vào quỹ/)).toBeNull();
  });

  it("keeps the flow when only the refunds summary fails, and says the two rows could not load", async () => {
    width = 1145;
    fetchInvoicesWithMeta.mockResolvedValue(VITRY);
    fetchRefundableExpenses.mockRejectedValue(new Error("500"));
    render(<MoneyFlowDiagram projectId="p1" siteName="Vitry" />);
    await waitFor(() => expect(screen.getByTestId("money-flow-table")).toBeTruthy());
    expect(screen.getByTestId("money-flow-pending-error").textContent).toBe("Không tải được");
    expect(screen.queryByTestId("money-flow-pending-company")).toBeNull();
  });
});
