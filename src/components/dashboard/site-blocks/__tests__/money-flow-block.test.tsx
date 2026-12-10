/**
 * S3-WEB-18 block 3 "Tiền của công trình đi đâu" on screen: Vitry's words and
 * figures as the drawing prints them, the identity line in two halves, the
 * company purse below zero in its own dashed row (Ivry), the server's day or
 * the Paris day, the error state with "Thử lại", and no block without
 * `money_flow` or on a 403 (the other blocks keep the heading). "Xem sơ đồ đầy
 * đủ" opens the money flow page, for a company administrator only (PO W6-1 (a)).
 */
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import viMessages from "@/messages/vi.json";
import { ApiError } from "@/lib/api/http";
import type { InvoiceListResponse, SpentByPurse } from "@/lib/api/invoice-api";
import type { MoneyFlow } from "@/lib/diagrams/money-flow";

vi.mock("@/i18n/navigation", () => ({
  Link: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock("@/lib/api/invoice-api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/invoice-api")>();
  return { ...actual, fetchInvoicesWithMeta: vi.fn() };
});

vi.mock("@/lib/dashboard/site-blocks", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/dashboard/site-blocks")>();
  return { ...actual, fetchLaborByMonth: vi.fn(), fetchClosedMonths: vi.fn() };
});

vi.mock("@/lib/dashboard/site-blocks-client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/dashboard/site-blocks-client")>();
  return { ...actual, fetchSiteBilling: vi.fn() };
});

import { fetchInvoicesWithMeta } from "@/lib/api/invoice-api";
import { fetchClosedMonths, fetchLaborByMonth } from "@/lib/dashboard/site-blocks";
import { fetchSiteBilling } from "@/lib/dashboard/site-blocks-client";
import { MoneyFlowBlock } from "../money-flow-block";
import { SiteBlocks } from "../index";

const mockList = vi.mocked(fetchInvoicesWithMeta);
const mockByMonth = vi.mocked(fetchLaborByMonth);
const mockClosed = vi.mocked(fetchClosedMonths);
const mockBilling = vi.mocked(fetchSiteBilling);

const purse = (
  total: number,
  count: number,
  labor: [number, number],
  materials: [number, number],
  others: [number, number],
  notes: [number, number] = [0, 0]
): SpentByPurse => ({
  total,
  count,
  by_type: {
    labor: { total: labor[0], count: labor[1] },
    materials_services: { total: materials[0], count: materials[1] },
    others: { total: others[0], count: others[1] },
  },
  credit_notes: { total: notes[0], count: notes[1] },
});

/** Vitry, live on :5100 at 00:41Z (GET, owner). */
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

/** Ivry, the company purse below zero (live on :5100 at 00:41Z). */
const IVRY: MoneyFlow = {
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
  purse_in: { company: "33600.00", personal: "6245.13" },
  spent_by_type: {
    labor: { total: "55685.00", count: 40 },
    materials_services: { total: "39658.32", count: 36 },
    others: { total: "198.10", count: 4 },
  },
  credit_notes: { total: "-5.04", count: 1 },
  cash_advanced_count: 0,
  company_spent_with_cash: "87478.77",
  as_of: "2026-12-09",
};
const IVRY_SPENT = {
  company: purse(87478.77, 69, [52807.5, 37], [34473.17, 28], [198.1, 4]),
  personal: purse(6245.13, 7, [2877.5, 3], [3367.63, 4], [0, 0]),
  unassigned: purse(1817.52, 4, [0, 0], [1817.52, 4], [0, 0], [-5.04, 1]),
};

function answer(flow: MoneyFlow | null, spent = VITRY_SPENT): InvoiceListResponse {
  return {
    invoices: [],
    total: 0,
    funds_released_total: 0,
    money_flow: flow,
    spent_by_purse_and_type: spent,
  } as unknown as InvoiceListResponse;
}

/** Text as read: the formatters' no-break spaces as plain spaces. */
const plain = (text: string | null | undefined) => (text ?? "").replace(/\s+/g, " ").trim();

function renderVi(ui: React.ReactElement) {
  return render(
    <NextIntlClientProvider locale="vi" messages={viMessages}>
      {ui}
    </NextIntlClientProvider>
  );
}

beforeEach(() => {
  mockList.mockReset();
  mockByMonth.mockReset();
  mockClosed.mockReset();
  mockClosed.mockResolvedValue([]);
  mockBilling.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("MoneyFlowBlock (S3-WEB-18 block 3)", () => {
  it("prints Vitry as drawn: title, the server's day, the identity line and the three columns", async () => {
    mockList.mockResolvedValue(answer(VITRY));
    renderVi(<MoneyFlowBlock projectId="vitry" />);
    const columns = await screen.findByTestId("site-block-flow-columns");
    expect(mockList).toHaveBeenCalledWith("vitry");
    expect(screen.getByRole("heading", { level: 3, name: "Tiền của công trình đi đâu" })).toBeTruthy();
    expect(plain(screen.getByTestId("site-block-flow-subtitle").textContent)).toBe(
      "Từ đầu công trình đến 09/12/2026 · đơn vị: euro"
    );
    expect(plain(screen.getByTestId("site-block-flow-identity-left").textContent)).toBe(
      "98 246,28 € vào quỹ + 1 861,20 € chi không thuộc quỹ nào"
    );
    expect(plain(screen.getByTestId("site-block-flow-identity-right").textContent)).toBe(
      "= 94 724,30 € đã chi + 900,00 € tiền mặt ứng trước + 4 483,18 € còn trong quỹ công ty"
    );

    const income = within(columns).getByRole("group", { name: "Tiền vào quỹ" });
    expect(plain(within(income).getByTestId("site-block-flow-in-client_payments").textContent)).toBe(
      "Khách trả (2 hóa đơn)93 061,68 €"
    );
    expect(plain(within(income).getByTestId("site-block-flow-in-releases").textContent)).toBe(
      "Giải ngân (1 lần)1 500,00 €"
    );
    expect(plain(within(income).getByTestId("site-block-flow-in-personal_added").textContent)).toBe(
      "Tiền cá nhân bỏ thêm3 684,60 €"
    );
    expect(within(income).queryByTestId("site-block-flow-in-bank_refunds")).toBeNull();

    const purses = within(columns).getByRole("group", { name: "Chi qua quỹ nào" });
    expect(plain(within(purses).getByTestId("site-block-flow-purse-company").textContent)).toBe(
      "Quỹ công ty88 578,50 €gồm 900,00 € tiền mặt ứng trước"
    );
    expect(plain(within(purses).getByTestId("site-block-flow-purse-personal").textContent)).toBe("Quỹ cá nhân5 184,60 €");
    expect(plain(within(purses).getByTestId("site-block-flow-purse-unassigned").textContent)).toBe(
      "Không thuộc quỹ nào1 861,20 €6 khoản"
    );

    const where = within(columns).getByRole("group", { name: "Tiền đi đâu" });
    expect(within(where).getAllByRole("listitem").map((item) => plain(item.textContent))).toEqual([
      "Nhân công65 802,50 €",
      "Vật tư & dịch vụ28 729,20 €",
      "Khác192,60 €",
      "Tiền mặt ứng trước900,00 €",
      "Còn trong quỹ công ty4 483,18 €",
    ]);
    expect(within(where).queryByTestId("site-block-flow-where-personal_left")).toBeNull();
    expect(screen.queryByTestId("site-block-flow-below-zero")).toBeNull();
    // No link to the full drawing until the money flow page is in the build (§17.6).
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("keeps 'tiền mặt ứng trước' whole on one line (DL-recheck 2.m)", async () => {
    mockList.mockResolvedValue(answer(VITRY));
    renderVi(<MoneyFlowBlock projectId="vitry" />);
    const company = await screen.findByTestId("site-block-flow-purse-company");
    const nb = within(company).getByText("tiền mặt ứng trước");
    expect(nb.className).toContain("whitespace-nowrap");
  });

  it("keeps each identity term in one box that wraps inside only when it alone is wider than the line (390 at 150 %)", async () => {
    mockList.mockResolvedValue(answer(VITRY));
    renderVi(<MoneyFlowBlock projectId="vitry" />);
    await screen.findByTestId("site-block-flow-identity");
    const terms = screen.getAllByTestId("site-block-flow-identity-term");
    expect(terms.map((term) => plain(term.textContent))).toEqual([
      "98 246,28 € vào quỹ",
      "1 861,20 € chi không thuộc quỹ nào",
      "94 724,30 € đã chi",
      "900,00 € tiền mặt ứng trước",
      "4 483,18 € còn trong quỹ công ty",
    ]);
    for (const term of terms) {
      expect(term.className).toContain("inline-block");
      expect(term.className).toContain("max-w-full");
      // nowrap let a term wider than the line run past the card (260 px wide: 390 at 150 %).
      expect(term.className).not.toContain("whitespace-nowrap");
    }
  });

  it("puts the company purse below zero in its own dashed row outside the income column (W4-1, Ivry)", async () => {
    mockList.mockResolvedValue(answer(IVRY, IVRY_SPENT));
    renderVi(<MoneyFlowBlock projectId="ivry" />);
    const below = await screen.findByTestId("site-block-flow-below-zero");
    expect(plain(below.textContent)).toBe("Quỹ công ty đang âm53 878,77 €");
    expect(within(screen.getByTestId("site-block-flow-col-in")).queryByTestId("site-block-flow-below-zero")).toBeNull();
    expect(plain(screen.getByTestId("site-block-flow-in-bank_refunds").textContent)).toBe("Ngân hàng hoàn chi phí273,00 €");
    expect(plain(screen.getByTestId("site-block-flow-identity-left").textContent)).toBe(
      "39 845,13 € vào quỹ + 1 817,52 € chi không thuộc quỹ nào + 53 878,77 € quỹ công ty đang âm"
    );
    expect(plain(screen.getByTestId("site-block-flow-identity-right").textContent)).toBe("= 95 541,42 € đã chi");
    // No cash advanced on Ivry: no "gồm …" line, no cash row.
    expect(plain(screen.getByTestId("site-block-flow-purse-company").textContent)).toBe("Quỹ công ty87 478,77 €");
    expect(screen.queryByTestId("site-block-flow-where-cash_advanced")).toBeNull();
  });

  it("prints the Paris day when the answer has no as_of", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-08T23:30:00Z"));
    const flow: MoneyFlow = { ...VITRY };
    delete flow.as_of;
    mockList.mockResolvedValue(answer(flow));
    renderVi(<MoneyFlowBlock projectId="vitry" />);
    const subtitle = await screen.findByTestId("site-block-flow-subtitle");
    expect(plain(subtitle.textContent)).toBe("Từ đầu công trình đến 09/12/2026 · đơn vị: euro");
  });

  it("shows the error state, never a figure, when the server's parts do not balance, and 'Thử lại' asks again", async () => {
    mockList.mockResolvedValueOnce(answer({ ...VITRY, balanced: false })).mockResolvedValueOnce(answer(VITRY));
    renderVi(<MoneyFlowBlock projectId="vitry" />);
    const error = await screen.findByTestId("site-block-flow-error");
    expect(within(error).getByText("Không tải được")).toBeTruthy();
    expect(screen.queryByTestId("site-block-flow-columns")).toBeNull();
    expect(screen.queryByText(/€/)).toBeNull();
    fireEvent.click(within(error).getByRole("button", { name: "Thử lại" }));
    expect(await screen.findByTestId("site-block-flow-columns")).toBeTruthy();
    expect(mockList).toHaveBeenCalledTimes(2);
  });

  it("opens the money flow page from 'Xem sơ đồ đầy đủ' at the right of the card's head, only when that page lets the caller in", async () => {
    mockList.mockResolvedValue(answer(VITRY));
    const { unmount } = renderVi(<MoneyFlowBlock projectId="vitry" canOpenDiagram />);
    const link = await screen.findByRole("link", { name: "Xem sơ đồ đầy đủ" });
    expect(link.getAttribute("href")).toBe("/projects/vitry/diagrams/money-flow");
    const title = screen.getByRole("heading", { level: 3, name: "Tiền của công trình đi đâu" });
    const head = title.parentElement?.parentElement;
    expect(head?.contains(link)).toBe(true);
    expect(head?.contains(screen.getByTestId("site-block-flow-columns"))).toBe(false);
    unmount();

    renderVi(<MoneyFlowBlock projectId="vitry" />);
    expect(await screen.findByTestId("site-block-flow-columns")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Xem sơ đồ đầy đủ" })).toBeNull();
  });

  it("is absent without money_flow and on a 403, and says so once", async () => {
    const onAbsent = vi.fn();
    mockList.mockResolvedValue(answer(null));
    const { unmount } = renderVi(<MoneyFlowBlock projectId="vitry" onAbsent={onAbsent} />);
    await vi.waitFor(() => expect(onAbsent).toHaveBeenCalledTimes(1));
    expect(screen.queryByTestId("site-block-flow")).toBeNull();
    unmount();

    const onAbsent403 = vi.fn();
    mockList.mockRejectedValue(new ApiError("HTTP 403", 403));
    renderVi(<MoneyFlowBlock projectId="vitry" onAbsent={onAbsent403} />);
    await vi.waitFor(() => expect(onAbsent403).toHaveBeenCalledTimes(1));
    expect(screen.queryByTestId("site-block-flow")).toBeNull();
  });
});

describe("SiteBlocks with block 3", () => {
  it("asks for block 3 only with the budget right", async () => {
    mockByMonth.mockResolvedValue({ as_of: "2026-12-08", by_month: [], totals: { earned: "0.00", paid: "0.00", owed: "0.00", overpaid: "0.00" }, total_owed: "0.00" });
    renderVi(<SiteBlocks projectId="vitry" canViewBudget={false} canViewLabor canViewClientInvoices={false} />);
    await screen.findByTestId("site-block-wages");
    expect(mockList).not.toHaveBeenCalled();
    expect(screen.queryByTestId("site-block-flow")).toBeNull();
  });

  it("keeps the heading for block 3 alone, and drops the whole section when block 3 is absent too", async () => {
    mockList.mockResolvedValue(answer(VITRY));
    const { unmount } = renderVi(
      <SiteBlocks projectId="vitry" canViewBudget canViewLabor={false} canViewClientInvoices={false} />
    );
    expect(await screen.findByTestId("site-block-flow-columns")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2, name: "Bảng số liệu của công trình" })).toBeTruthy();
    unmount();

    mockList.mockResolvedValue(answer(null));
    const { container } = renderVi(
      <SiteBlocks projectId="vitry" canViewBudget canViewLabor={false} canViewClientInvoices={false} />
    );
    await vi.waitFor(() => expect(container.querySelector('[data-testid="site-block-flow"]')).toBeNull());
    await vi.waitFor(() => expect(screen.queryByRole("heading", { level: 2 })).toBeNull());
  });

  it("gives 'Xem sơ đồ đầy đủ' to a company administrator only, the money flow page's own guard", async () => {
    mockList.mockResolvedValue(answer(VITRY));
    mockBilling.mockRejectedValue(new ApiError("HTTP 403", 403));
    const { unmount } = renderVi(
      <SiteBlocks projectId="vitry" canViewBudget canViewLabor={false} canViewClientInvoices />
    );
    const link = await screen.findByRole("link", { name: "Xem sơ đồ đầy đủ" });
    expect(link.getAttribute("href")).toBe("/projects/vitry/diagrams/money-flow");
    unmount();

    renderVi(<SiteBlocks projectId="vitry" canViewBudget canViewLabor={false} canViewClientInvoices={false} />);
    expect(await screen.findByTestId("site-block-flow-columns")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Xem sơ đồ đầy đủ" })).toBeNull();
    expect(mockBilling).toHaveBeenCalledTimes(1);
  });
});
