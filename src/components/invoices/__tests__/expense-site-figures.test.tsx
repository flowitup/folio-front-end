/**
 * The three site figures beside the purses of "Biểu đồ" (owner 09/12): "Còn
 * lại để chi", the bank credit's "Chưa giải ngân" and "Lương chưa trả". Each
 * is the figure Tổng quan prints, from the same function or server field, and
 * each opens Tổng quan.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import vi_messages from "@/messages/vi.json";
import type { Invoice } from "@/types/invoice";
import { ApiError } from "@/lib/api/http";
import {
  bankCardMetrics,
  type BankCreditMeta,
} from "@/lib/dashboard/bank-release-metrics";
import {
  computeBudgetMetrics,
  computeSpentTotal,
} from "@/lib/dashboard/overview-metrics";
import { formatEURExact } from "@/lib/utils/formatters";

const { fetchLaborByMonth } = vi.hoisted(() => ({
  fetchLaborByMonth: vi.fn(),
}));
vi.mock("@/lib/dashboard/site-blocks", async (original) => ({
  ...(await original<typeof import("@/lib/dashboard/site-blocks")>()),
  fetchLaborByMonth,
}));
vi.mock("@/components/explainer/bank-remaining-explainer", () => ({
  BankRemainingExplainer: ({
    figure,
    variant,
  }: {
    figure: string;
    variant?: string;
  }) => (
    <button
      type="button"
      data-testid="bank-explainer-trigger"
      data-figure={figure}
      data-variant={variant}
    />
  ),
}));

import {
  ExpenseSiteFigures,
  type ExpenseSiteFiguresProps,
} from "../expense-site-figures";

const plain = (el: Element | null) =>
  (el?.textContent ?? "").replace(/\s/g, " ");

function expense(
  id: string,
  type: Invoice["type"],
  total_amount: number,
): Invoice {
  return {
    id,
    project_id: "p1",
    invoice_number: id,
    type,
    issue_date: "2026-11-10",
    recipient_name: "Point P",
    recipient_address: null,
    notes: null,
    items: [],
    total_amount,
    created_by: "u1",
    created_at: "2026-11-10T00:00:00Z",
    updated_at: "2026-11-10T00:00:00Z",
    payment_method_id: null,
    payment_method_label: null,
    source_billing_document_id: null,
    is_auto_generated: false,
    service_month: null,
  };
}

// Vitry's own sums: budget 185 000, spent 94 724,30, drawn 1 500.
const INVOICES = [
  expense("a", "labor", 65802.5),
  expense("b", "materials_services", 28824),
  expense("c", "others", 192.6),
  expense("r", "return", -94.8),
];
const BANK = { drawnTotal: 1500, ruleA: true } as unknown as BankCreditMeta;
const WAGES = {
  as_of: "2026-12-09",
  by_month: [
    {
      month: "2026-11",
      earned: "20000.00",
      paid: "6250.00",
      owed: "13750.00",
      overpaid: "0.00",
    },
  ],
  totals: {
    earned: "20000.00",
    paid: "6250.00",
    owed: "13750.00",
    overpaid: "0.00",
  },
  total_owed: "13750.00",
};

function show(props: Partial<ExpenseSiteFiguresProps> = {}) {
  return render(
    <NextIntlClientProvider
      locale="vi"
      messages={vi_messages as unknown as Record<string, unknown>}
    >
      <ExpenseSiteFigures
        projectId="p1"
        invoices={INVOICES}
        budget={185000}
        fundsReleasedTotal={0}
        bankCredit={BANK}
        siteName="Nhà 5 – Vitry"
        overviewHref="/vi/dashboard?project=p1"
        listHref="/vi/projects/p1/invoices?view=ledger"
        {...props}
      />
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  fetchLaborByMonth.mockReset();
  fetchLaborByMonth.mockResolvedValue(WAGES);
});

describe("ExpenseSiteFigures", () => {
  it("prints the three figures of Tổng quan, from Tổng quan's own functions", async () => {
    show();
    expect(await screen.findByText("Lương chưa trả")).toBeInTheDocument();
    const remaining = computeBudgetMetrics(
      185000,
      computeSpentTotal(INVOICES),
      0,
    ).left;
    expect(remaining).toBe(90275.7);
    expect(plain(screen.getByTestId("site-figure-remaining-value"))).toBe(
      "90 275,70 €",
    );
    expect(screen.getByTestId("site-figure-remaining-value").textContent).toBe(
      formatEURExact(remaining),
    );
    expect(screen.getByTestId("site-figure-bank-value").textContent).toBe(
      formatEURExact(bankCardMetrics(185000, BANK).remaining),
    );
    expect(plain(screen.getByTestId("site-figure-bank-value"))).toBe(
      "183 500,00 €",
    );
    expect(plain(await screen.findByText(/13.750,00/))).toBe("13 750,00 €");
    expect(fetchLaborByMonth).toHaveBeenCalledWith("p1");
    expect(
      within(screen.getByTestId("site-figure-bank")).getByRole("heading"),
    ).toHaveTextContent("Tín dụng ngân hàng · Chưa giải ngân");
  });

  it("puts the whole after two figures: / budget, / credit; none after the wages (owner 10/12)", async () => {
    show();
    await screen.findByText(/13.750,00/);
    expect(plain(screen.getByTestId("site-figure-remaining-total"))).toBe(
      "/ 185 000,00 €",
    );
    expect(plain(screen.getByTestId("site-figure-bank-total"))).toBe(
      "/ 185 000,00 €",
    );
    // No whole after "Lương chưa trả" (owner, 10/12 00:12).
    expect(screen.queryByTestId("site-figure-wages-total")).toBeNull();
    expect(
      (
        screen
          .getByTestId("site-figure-bank-link")
          .getAttribute("aria-label") ?? ""
      ).replace(/\s/g, " "),
    ).toContain("183 500,00 € / 185 000,00 €");
  });

  it("each tile opens Tổng quan of the site; the bank tile keeps its (i), the icon alone, with the tile's figure", async () => {
    show();
    await screen.findByText(/13.750,00/);
    for (const key of ["remaining", "bank", "wages"]) {
      expect(screen.getByTestId(`site-figure-${key}-link`)).toHaveAttribute(
        "href",
        "/vi/dashboard?project=p1",
      );
    }
    const info = screen.getByTestId("bank-explainer-trigger");
    expect(info).toHaveAttribute("data-variant", "icon");
    expect(info.getAttribute("data-figure")).toBe(
      screen.getByTestId("site-figure-bank-value").textContent,
    );
    // The (i) is a button of its own, not inside the tile's link.
    expect(screen.getByTestId("site-figure-bank-link").contains(info)).toBe(
      false,
    );
  });

  it("a negative remainder is red; more drawn than the credit reads Vượt quá", async () => {
    show({
      budget: 50000,
      bankCredit: {
        drawnTotal: 60000,
        ruleA: true,
      } as unknown as BankCreditMeta,
    });
    await screen.findByText(/13.750,00/);
    expect(plain(screen.getByTestId("site-figure-remaining-value"))).toBe(
      "−44 724,30 €",
    );
    expect(screen.getByTestId("site-figure-remaining-value")).toHaveStyle({
      color: "var(--negative)",
    });
    expect(
      within(screen.getByTestId("site-figure-bank")).getByRole("heading"),
    ).toHaveTextContent("Vượt quá");
    expect(plain(screen.getByTestId("site-figure-bank-value"))).toBe(
      "10 000,00 €",
    );
  });

  it("without a budget: no bank tile; no released funds either: no remainder tile", async () => {
    show({ budget: null });
    await screen.findByText(/13.750,00/);
    expect(screen.queryByTestId("site-figure-bank")).toBeNull();
    expect(screen.queryByTestId("site-figure-remaining")).toBeNull();
    expect(screen.getByTestId("site-figure-wages")).toBeInTheDocument();
  });

  it("a caller the server refuses the wages to gets no wages tile; a failed load says so", async () => {
    fetchLaborByMonth.mockRejectedValueOnce(new ApiError("forbidden", 403));
    const first = show();
    await screen.findByTestId("site-figure-bank");
    await vi.waitFor(() =>
      expect(screen.queryByTestId("site-figure-wages")).toBeNull(),
    );
    first.unmount();
    fetchLaborByMonth.mockRejectedValueOnce(new Error("network"));
    show();
    expect(await screen.findByText(/Không tải được/)).toBeInTheDocument();
    expect(plain(screen.getByTestId("site-figure-wages-value"))).toBe("—");
  });
});
