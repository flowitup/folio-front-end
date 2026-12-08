/**
 * S3-WEB-16 (owner card A, 13:57Z; contract S3-BE-10): the flag "Không phải
 * tiền NH" on a manual "Giải ngân" row — its states, who may set it (whoever
 * may edit the row), where it is offered, and its stamp on the Chi phí card.
 * Built like the bank tick (invoice-detail-bank-tick.test.tsx).
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import type { Invoice } from "@/types/invoice";
import { ApiError } from "@/lib/api/http";
import { setNotBankMoney } from "@/lib/api/invoice-api";
import { toast } from "sonner";
import { NotBankMoneyFlag } from "../not-bank-money-flag";
import { NotBankMoneyStamp } from "../not-bank-money-stamp";
import { InvoiceDetailContent } from "../invoice-detail-content";
import { InvoiceMobileCard } from "../invoice-mobile-card";

vi.mock("next-intl", () => ({
  useTranslations: (namespace?: string) => (key: string, params?: Record<string, unknown>) => {
    const full = namespace ? `${namespace}.${key}` : key;
    return params ? `${full}(${JSON.stringify(params)})` : full;
  },
  useLocale: () => "vi",
}));

vi.mock("@/lib/payment-methods/localize-method-label", () => ({
  localizeMethodLabel: (label: string) => label,
}));
vi.mock("@/components/invoices/invoice-form", () => ({
  InvoiceForm: () => <div data-testid="invoice-form" />,
}));
vi.mock("@/components/invoices/invoice-attachments", () => ({
  InvoiceAttachments: () => <div data-testid="invoice-attachments" />,
}));
vi.mock("@/components/invoices/payment-method-select", () => ({
  PaymentMethodSelect: () => <div data-testid="payment-method-select" />,
}));
vi.mock("@/lib/api/invoice-api", () => ({
  fetchInvoice: vi.fn(),
  updateInvoice: vi.fn(),
  deleteInvoice: vi.fn(),
  setBankRefundedClient: vi.fn(),
  setNotBankMoney: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const patchMock = vi.mocked(setNotBankMoney);

/** Vitry's VIT-2026-0093: the 1 500,00 € "Giải ngân" typed by hand. */
function manualRelease(overrides: Partial<Invoice> = {}): Invoice {
  return {
    id: "inv-vit-93",
    project_id: "proj-vitry",
    invoice_number: "VIT-2026-0093",
    type: "released_funds",
    issue_date: "2026-09-22",
    recipient_name: "Ngân hàng",
    recipient_address: null,
    notes: null,
    items: [],
    total_amount: 1500,
    created_by: "u-1",
    created_at: "2026-09-22T00:00:00Z",
    updated_at: "2026-09-22T00:00:00Z",
    payment_method_id: null,
    payment_method_label: null,
    source_billing_document_id: null,
    is_auto_generated: false,
    refundable_status: null,
    service_month: null,
    bank_credit_kind: "manual",
    bank_credit_drawn: true,
    bank_refunded_client_at: null,
    not_bank_money: false,
    not_bank_money_at: null,
    not_bank_money_by: null,
    not_bank_money_by_name: null,
    ...overrides,
  };
}

const FLAGGED = {
  bank_credit_drawn: false,
  not_bank_money: true,
  not_bank_money_at: "2026-12-08T14:40:00+00:00",
  not_bank_money_by: "u-admin",
  not_bank_money_by_name: "Admin Demo",
} satisfies Partial<Invoice>;

beforeEach(() => vi.clearAllMocks());

describe("NotBankMoneyFlag", () => {
  it("is unset by default: label and help line, no caption", () => {
    render(<NotBankMoneyFlag invoice={manualRelease()} canFlag onUpdated={vi.fn()} />);
    const box = screen.getByRole("checkbox", { name: "invoices.notBankMoney.label" });
    expect(box).not.toBeChecked();
    expect(box).toBeEnabled();
    expect(screen.getByText("invoices.notBankMoney.help")).toBeInTheDocument();
    expect(screen.queryByTestId("not-bank-money-caption")).not.toBeInTheDocument();
  });

  it("says who set it and when, dated in the device's local time", () => {
    const tz = process.env.TZ;
    process.env.TZ = "Europe/Paris";
    try {
      render(
        <NotBankMoneyFlag
          invoice={manualRelease({ ...FLAGGED, not_bank_money_at: "2026-12-08T23:30:00+00:00" })}
          canFlag
          onUpdated={vi.fn()}
        />
      );
      expect(screen.getByRole("checkbox")).toBeChecked();
      expect(screen.getByTestId("not-bank-money-caption").textContent).toBe(
        'invoices.notBankMoney.caption({"name":"Admin Demo","date":"09/12/2026"})'
      );
    } finally {
      process.env.TZ = tz;
    }
  });

  it("writes the caption without a name when the user who set it is gone", () => {
    render(
      <NotBankMoneyFlag
        invoice={manualRelease({ ...FLAGGED, not_bank_money_by: null, not_bank_money_by_name: null })}
        canFlag
        onUpdated={vi.fn()}
      />
    );
    expect(screen.getByTestId("not-bank-money-caption").textContent).toBe(
      'invoices.notBankMoney.captionNoName({"date":"08/12/2026"})'
    );
  });

  it("sets in one tap, waits for the server (no optimistic tick), ignores a second tap, then hands the answer back", async () => {
    let answer!: (inv: Invoice) => void;
    patchMock.mockReturnValueOnce(new Promise<Invoice>((resolve) => (answer = resolve)));
    const onUpdated = vi.fn();
    render(<NotBankMoneyFlag invoice={manualRelease()} canFlag onUpdated={onUpdated} />);

    const box = screen.getByRole("checkbox");
    fireEvent.click(box);
    expect(patchMock).toHaveBeenCalledWith("proj-vitry", "inv-vit-93", true);
    expect(box).toBeDisabled();
    expect(box).toHaveAttribute("aria-busy", "true");
    expect(box).not.toBeChecked();
    fireEvent.click(box);
    expect(patchMock).toHaveBeenCalledTimes(1);

    const flagged = manualRelease(FLAGGED);
    answer(flagged);
    await waitFor(() => expect(onUpdated).toHaveBeenCalledWith(flagged));
    expect(toast.success).toHaveBeenCalledWith("invoices.notBankMoney.flagged");
  });

  it("clears with the same tap", async () => {
    patchMock.mockResolvedValueOnce(manualRelease());
    render(<NotBankMoneyFlag invoice={manualRelease(FLAGGED)} canFlag onUpdated={vi.fn()} />);
    fireEvent.click(screen.getByRole("checkbox"));
    expect(patchMock).toHaveBeenCalledWith("proj-vitry", "inv-vit-93", false);
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("invoices.notBankMoney.unflagged"));
  });

  it("on a server error says 'Chưa lưu được.' with 'Thử lại' and keeps the old state", async () => {
    patchMock.mockRejectedValueOnce(new ApiError("boom", 500));
    patchMock.mockResolvedValueOnce(manualRelease(FLAGGED));
    const onUpdated = vi.fn();
    render(<NotBankMoneyFlag invoice={manualRelease()} canFlag onUpdated={onUpdated} />);
    fireEvent.click(screen.getByRole("checkbox"));

    const alert = await screen.findByTestId("not-bank-money-error");
    expect(alert.textContent).toContain("invoices.notBankMoney.saveFailed");
    expect(screen.getByRole("checkbox")).not.toBeChecked();
    expect(onUpdated).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "errors.unavailable.retry" }));
    expect(patchMock).toHaveBeenLastCalledWith("proj-vitry", "inv-vit-93", true);
    await waitFor(() => expect(onUpdated).toHaveBeenCalled());
    expect(screen.queryByTestId("not-bank-money-error")).not.toBeInTheDocument();
  });

  it("offline says 'Chưa lưu được vì mất mạng'", async () => {
    patchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    render(<NotBankMoneyFlag invoice={manualRelease()} canFlag onUpdated={vi.fn()} />);
    fireEvent.click(screen.getByRole("checkbox"));
    expect((await screen.findByTestId("not-bank-money-error")).textContent).toContain(
      "invoices.notBankMoney.offline"
    );
  });

  it("is read-only for a user who may not edit the row: state shown, no call", () => {
    render(<NotBankMoneyFlag invoice={manualRelease(FLAGGED)} canFlag={false} onUpdated={vi.fn()} />);
    const box = screen.getByRole("checkbox");
    expect(box).toBeChecked();
    expect(box).toBeDisabled();
    fireEvent.click(box);
    expect(patchMock).not.toHaveBeenCalled();
    expect(screen.getByTestId("not-bank-money-caption")).toBeInTheDocument();
  });
});

describe("InvoiceDetailContent — where the flag is offered", () => {
  const renderDetail = (invoice: Invoice, canManage = true) =>
    render(
      <InvoiceDetailContent
        invoice={invoice}
        canManage={canManage}
        companyId="co-1"
        onUpdated={vi.fn()}
        onDeleted={vi.fn()}
        printUrl="/vi/projects/proj-vitry/invoices/inv-vit-93/print"
      />
    );

  it("on a manual release, editable by whoever may edit the row", () => {
    renderDetail(manualRelease());
    expect(screen.getByRole("checkbox", { name: "invoices.notBankMoney.label" })).toBeEnabled();
    // Not the bank tick: that one is for client payments.
    expect(screen.queryByTestId("bank-refunded-client-tick")).not.toBeInTheDocument();
  });

  it("read-only for a user who sees the row without the edit right", () => {
    renderDetail(manualRelease(FLAGGED), false);
    expect(screen.getByRole("checkbox", { name: "invoices.notBankMoney.label" })).toBeDisabled();
  });

  it("not on a cash advance, a client payment or a bank refund", () => {
    const { unmount } = renderDetail(manualRelease({ is_cash_advance: true, bank_credit_kind: null, bank_credit_drawn: false }));
    expect(screen.queryByTestId("not-bank-money-flag")).not.toBeInTheDocument();
    unmount();
    const second = renderDetail(
      manualRelease({ is_auto_generated: true, source_billing_document_id: "fac-2", bank_credit_kind: "client_payment", bank_credit_drawn: false })
    );
    expect(screen.queryByTestId("not-bank-money-flag")).not.toBeInTheDocument();
    second.unmount();
    renderDetail(manualRelease({ is_auto_generated: true, refunds_invoice_id: "exp-1", bank_credit_kind: "bank_refund" }));
    expect(screen.queryByTestId("not-bank-money-flag")).not.toBeInTheDocument();
  });

  it("not on an API from before the flag", () => {
    const old = manualRelease();
    delete old.not_bank_money;
    delete old.not_bank_money_at;
    delete old.not_bank_money_by;
    delete old.not_bank_money_by_name;
    renderDetail(old);
    expect(screen.queryByTestId("not-bank-money-flag")).not.toBeInTheDocument();
  });
});

describe("NotBankMoneyStamp", () => {
  const formatAmount = (n: number) => `${n.toFixed(2)} €`;

  it("shows on a flagged manual release, ink on a tint, not orange", () => {
    render(<NotBankMoneyStamp invoice={manualRelease(FLAGGED)} />);
    const stamp = screen.getByTestId("not-bank-money-stamp");
    expect(stamp.textContent).toBe("invoices.notBankMoney.stamp");
    expect(stamp.className).toBe("stamp");
    expect(stamp.style.background).toBe("var(--paper-2)");
    expect(stamp.style.color).toBe("var(--ink)");
  });

  it("is absent on an unflagged release, and on any other row whatever the field says", () => {
    const { rerender } = render(<NotBankMoneyStamp invoice={manualRelease()} />);
    expect(screen.queryByTestId("not-bank-money-stamp")).toBeNull();
    rerender(<NotBankMoneyStamp invoice={manualRelease({ ...FLAGGED, is_cash_advance: true, bank_credit_kind: null })} />);
    expect(screen.queryByTestId("not-bank-money-stamp")).toBeNull();
    rerender(<NotBankMoneyStamp invoice={manualRelease({ ...FLAGGED, source_billing_document_id: "fac-2", is_auto_generated: true, bank_credit_kind: "client_payment" })} />);
    expect(screen.queryByTestId("not-bank-money-stamp")).toBeNull();
    // An automatic release left without its facture: "manual" on the credit, but nobody may edit it.
    rerender(<NotBankMoneyStamp invoice={manualRelease({ ...FLAGGED, is_auto_generated: true })} />);
    expect(screen.queryByTestId("not-bank-money-stamp")).toBeNull();
  });

  it("sits on the Chi phí card of a flagged release", () => {
    const { unmount } = render(
      <InvoiceMobileCard invoice={manualRelease(FLAGGED)} isOpen={false} onToggle={() => {}} formatAmount={formatAmount} />
    );
    expect(screen.getByTestId("not-bank-money-stamp").textContent).toBe("invoices.notBankMoney.stamp");
    unmount();
    render(<InvoiceMobileCard invoice={manualRelease()} isOpen={false} onToggle={() => {}} formatAmount={formatAmount} />);
    expect(screen.queryByTestId("not-bank-money-stamp")).toBeNull();
  });
});
