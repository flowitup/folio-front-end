/**
 * S3-WEB-12 (po.md §14.4): the stamp "NH đã hoàn cho khách" on a client
 * payment the bank refunded to the client — on the Chi phí card (here) and on
 * the desktop row (invoices-page tests). Ink on a quiet tint, never orange;
 * unticked rows and other rows carry no stamp.
 */

import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { InvoiceMobileCard } from "../invoice-mobile-card";
import { BankRefundedStamp } from "../bank-refunded-stamp";
import type { Invoice } from "@/types/invoice";

vi.mock("next-intl", () => ({
  useTranslations: (namespace?: string) => (key: string) => (namespace ? `${namespace}.${key}` : key),
  useLocale: () => "vi",
}));

vi.mock("@/lib/payment-methods/localize-method-label", () => ({
  localizeMethodLabel: (label: string) => label,
}));

function makeInvoice(overrides: Partial<Invoice> = {}): Invoice {
  return {
    id: "cp-1",
    project_id: "proj-1",
    invoice_number: "FR-2026-0002",
    type: "released_funds",
    issue_date: "2026-11-20",
    recipient_name: "Client",
    recipient_address: null,
    notes: null,
    items: [],
    total_amount: 46337.13,
    created_by: "user-1",
    created_at: "2026-11-20T00:00:00Z",
    updated_at: "2026-11-20T00:00:00Z",
    payment_method_id: null,
    payment_method_label: null,
    source_billing_document_id: "fact-2",
    is_auto_generated: true,
    refundable_status: null,
    service_month: null,
    bank_credit_kind: "client_payment",
    bank_credit_drawn: false,
    bank_refunded_client_at: null,
    ...overrides,
  };
}

const TICKED = { bank_credit_drawn: true, bank_refunded_client_at: "2026-12-08T10:02:00Z" };
const formatAmount = (n: number) => `${n.toFixed(2)} €`;

describe("BankRefundedStamp", () => {
  it("shows on a ticked client payment, ink on a tint, not orange", () => {
    render(<BankRefundedStamp invoice={makeInvoice(TICKED)} />);
    const stamp = screen.getByTestId("bank-refunded-stamp");
    expect(stamp.textContent).toBe("invoices.bankTick.stamp");
    expect(stamp.className).toBe("stamp");
    expect(stamp.className).not.toMatch(/accent/);
    expect(stamp.style.background).toBe("var(--paper-2)");
    expect(stamp.style.color).toBe("var(--ink)");
  });

  it("is absent on an unticked client payment", () => {
    render(<BankRefundedStamp invoice={makeInvoice()} />);
    expect(screen.queryByTestId("bank-refunded-stamp")).toBeNull();
  });

  it("is absent on a bank release or a cash advance, whatever the field says", () => {
    const { rerender } = render(
      <BankRefundedStamp invoice={makeInvoice({ ...TICKED, source_billing_document_id: null })} />,
    );
    expect(screen.queryByTestId("bank-refunded-stamp")).toBeNull();
    rerender(<BankRefundedStamp invoice={makeInvoice({ ...TICKED, is_cash_advance: true })} />);
    expect(screen.queryByTestId("bank-refunded-stamp")).toBeNull();
  });
});

describe("InvoiceMobileCard — bank stamp", () => {
  it("carries the stamp beside the type when the client payment is ticked", () => {
    render(
      <InvoiceMobileCard invoice={makeInvoice(TICKED)} isOpen={false} onToggle={() => {}} formatAmount={formatAmount} />,
    );
    expect(screen.getByTestId("bank-refunded-stamp").textContent).toBe("invoices.bankTick.stamp");
    expect(screen.getByText("invoices.clientPaidAuto")).toBeInTheDocument();
  });

  it("has no stamp when the payment is not ticked", () => {
    render(<InvoiceMobileCard invoice={makeInvoice()} isOpen={false} onToggle={() => {}} formatAmount={formatAmount} />);
    expect(screen.queryByTestId("bank-refunded-stamp")).toBeNull();
  });
});
