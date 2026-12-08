/**
 * S3-WEB-6, "Cần xử lý" on a site's Tổng quan (L52, po.md §6):
 * - two rows, "Chờ công ty hoàn" and "Chờ ngân hàng hoàn", each with its own
 *   amount, count and list; no element shows their sum;
 * - a row at zero is hidden (as the pill was); no row, no card;
 * - loading: a skeleton per row, never 0,00 €;
 * - load failed: each row says "Không tải được" with "Thử lại".
 */

import { describe, it, expect, vi } from "vitest";
import { render, screen, within, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import vi_messages from "@/messages/vi.json";
import { OverviewNeedsAction, type OverviewNeedsActionProps } from "../overview-needs-action";
import { formatMoney } from "@/lib/utils/formatters";

const COMPANY_HREF = "/vi/billing/refundable-invoices?project=p1&channel=company";
const BANK_HREF = "/vi/billing/refundable-invoices?project=p1&channel=bank";

function renderCard(overrides: Partial<OverviewNeedsActionProps> = {}) {
  const props: OverviewNeedsActionProps = {
    loading: false,
    failed: false,
    onRetry: vi.fn(),
    // Vitry, as seeded: 3 expenses the company owes back, 5 the bank owes back.
    companyRefunds: { count: 3, total: 1584.6 },
    bankRefunds: { count: 5, total: 1977.96 },
    companyHref: COMPANY_HREF,
    bankHref: BANK_HREF,
    ...overrides,
  };
  render(
    <NextIntlClientProvider locale="vi" messages={vi_messages}>
      <OverviewNeedsAction {...props} />
    </NextIntlClientProvider>,
  );
  return props;
}

describe("OverviewNeedsAction", () => {
  it("shows both refund rows with their own figure, count and list", () => {
    renderCard();
    const card = screen.getByTestId("overview-needs-action");
    expect(within(card).getByRole("heading", { level: 2 }).textContent).toBe("Cần xử lý");

    const company = screen.getByTestId("needs-action-company");
    expect(company.textContent).toContain("Chờ công ty hoàn");
    expect(company.textContent).toContain("3 khoản");
    expect(screen.getByTestId("needs-action-company-amount").textContent).toBe(formatMoney(1584.6));
    expect(screen.getByTestId("needs-action-company-link").getAttribute("href")).toBe(COMPANY_HREF);

    const bank = screen.getByTestId("needs-action-bank");
    expect(bank.textContent).toContain("Chờ ngân hàng hoàn");
    expect(bank.textContent).toContain("5 khoản");
    expect(screen.getByTestId("needs-action-bank-amount").textContent).toBe(formatMoney(1977.96));
    expect(screen.getByTestId("needs-action-bank-link").getAttribute("href")).toBe(BANK_HREF);
  });

  it("never shows the sum of the two figures, nor a line under them", () => {
    renderCard();
    const card = screen.getByTestId("overview-needs-action");
    // 1 584,60 + 1 977,96 = 3 562,56, which is neither figure. Read the
    // whole card's digits, so no number form (3 562,56 · 3.562,56 ·
    // 3,562.56 · 3562.56) can hide it.
    expect(card.textContent).not.toContain(formatMoney(3562.56));
    expect((card.textContent ?? "").replace(/\D/g, "")).not.toContain("356256");
    expect(card.textContent).not.toMatch(/không cộng/i);
    // Two rows, nothing else under them.
    expect(within(card).getAllByRole("listitem")).toHaveLength(2);
  });

  it("hides a row at zero, and the card when both are zero", () => {
    renderCard({ companyRefunds: { count: 0, total: 0 } });
    expect(screen.queryByTestId("needs-action-company")).not.toBeInTheDocument();
    expect(screen.getByTestId("needs-action-bank")).toBeInTheDocument();
  });

  it("draws no card when nothing waits", () => {
    renderCard({ companyRefunds: { count: 0, total: 0 }, bankRefunds: { count: 0, total: 0 } });
    expect(screen.queryByTestId("overview-needs-action")).not.toBeInTheDocument();
  });

  it("shows a skeleton per row while loading, never 0,00 €", () => {
    renderCard({ loading: true, companyRefunds: { count: 0, total: 0 }, bankRefunds: { count: 0, total: 0 } });
    expect(screen.getByTestId("needs-action-company-skeleton")).toBeInTheDocument();
    expect(screen.getByTestId("needs-action-bank-skeleton")).toBeInTheDocument();
    expect(screen.getByTestId("overview-needs-action").textContent).not.toContain(formatMoney(0));
  });

  it("says each row could not load, with Thử lại, never 0,00 €", () => {
    const props = renderCard({ failed: true, companyRefunds: { count: 0, total: 0 }, bankRefunds: { count: 0, total: 0 } });
    for (const key of ["company", "bank"]) {
      const row = screen.getByTestId(`needs-action-${key}-failed`);
      expect(row.textContent).toContain("Không tải được");
      fireEvent.click(within(row).getByRole("button", { name: "Thử lại" }));
    }
    expect(props.onRetry).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId("overview-needs-action").textContent).not.toContain(formatMoney(0));
  });
});
