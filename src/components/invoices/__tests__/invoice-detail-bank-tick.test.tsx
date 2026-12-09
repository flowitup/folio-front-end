/**
 * Bank rule A (po.md §14.4, S3-BE-6 contract): the tick "Ngân hàng đã hoàn cho
 * khách" on a client payment's detail — its states, who may tick (the web part
 * of G9), and where it is not offered.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Invoice } from "@/types/invoice";
import { ApiError } from "@/lib/api/http";
import { setBankRefundedClient } from "@/lib/api/invoice-api";
import { toast } from "sonner";
import { BankRefundedClientTick } from "../bank-refunded-client-tick";
import { InvoiceDetailContent } from "../invoice-detail-content";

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
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const patchMock = vi.mocked(setBankRefundedClient);

function clientPayment(overrides: Partial<Invoice> = {}): Invoice {
  return {
    id: "inv-fac-2",
    project_id: "proj-vitry",
    invoice_number: "FR-2026-0002",
    type: "released_funds",
    issue_date: "2026-10-30",
    recipient_name: "Client",
    recipient_address: null,
    notes: null,
    items: [],
    total_amount: 46337.13,
    created_by: "u-1",
    created_at: "2026-10-30T00:00:00Z",
    updated_at: "2026-10-30T00:00:00Z",
    payment_method_id: null,
    payment_method_label: null,
    source_billing_document_id: "fac-2",
    is_auto_generated: true,
    refundable_status: null,
    service_month: null,
    bank_credit_kind: "client_payment",
    bank_credit_drawn: false,
    bank_refunded_client_at: null,
    bank_refunded_client_by: null,
    bank_refunded_client_by_name: null,
    ...overrides,
  };
}

const TICKED = {
  bank_credit_drawn: true,
  bank_refunded_client_at: "2026-12-08T12:30:05+00:00",
  bank_refunded_client_by: "u-admin",
  bank_refunded_client_by_name: "Admin Demo",
} satisfies Partial<Invoice>;

beforeEach(() => vi.clearAllMocks());

describe("BankRefundedClientTick", () => {
  it("shows the label and help line, unticked, with no caption", () => {
    render(<BankRefundedClientTick invoice={clientPayment()} canTick onUpdated={vi.fn()} />);
    const box = screen.getByRole("checkbox", { name: "invoices.bankTick.label" });
    expect(box).not.toBeChecked();
    expect(box).toBeEnabled();
    expect(screen.getByText("invoices.bankTick.help")).toBeInTheDocument();
    expect(screen.queryByTestId("bank-refunded-client-caption")).not.toBeInTheDocument();
  });

  it("says who ticked and when", () => {
    render(<BankRefundedClientTick invoice={clientPayment(TICKED)} canTick onUpdated={vi.fn()} />);
    expect(screen.getByRole("checkbox")).toBeChecked();
    expect(screen.getByTestId("bank-refunded-client-caption").textContent).toBe(
      'invoices.bankTick.caption({"name":"Admin Demo","date":"08/12/2026"})'
    );
  });

  it("dates the caption in the device's local time: 23:30 UTC is the next day in Paris", () => {
    const tz = process.env.TZ;
    process.env.TZ = "Europe/Paris";
    try {
      render(
        <BankRefundedClientTick
          invoice={clientPayment({ ...TICKED, bank_refunded_client_at: "2026-12-08T23:30:00+00:00" })}
          canTick
          onUpdated={vi.fn()}
        />
      );
      expect(screen.getByTestId("bank-refunded-client-caption").textContent).toBe(
        'invoices.bankTick.caption({"name":"Admin Demo","date":"09/12/2026"})'
      );
    } finally {
      process.env.TZ = tz;
    }
  });

  it("writes the caption without a name when the user who ticked is gone", () => {
    render(
      <BankRefundedClientTick
        invoice={clientPayment({ ...TICKED, bank_refunded_client_by: null, bank_refunded_client_by_name: null })}
        canTick
        onUpdated={vi.fn()}
      />
    );
    expect(screen.getByTestId("bank-refunded-client-caption").textContent).toBe(
      'invoices.bankTick.captionNoName({"date":"08/12/2026"})'
    );
  });

  it("ticks in one tap, waits for the server, then hands the answer back with a toast", async () => {
    let answer!: (inv: Invoice) => void;
    patchMock.mockReturnValueOnce(new Promise<Invoice>((resolve) => (answer = resolve)));
    const onUpdated = vi.fn();
    render(<BankRefundedClientTick invoice={clientPayment()} canTick onUpdated={onUpdated} />);

    const box = screen.getByRole("checkbox");
    fireEvent.click(box);
    expect(patchMock).toHaveBeenCalledWith("proj-vitry", "inv-fac-2", true);
    // While saving: disabled, busy, and still the server's state (no optimistic tick).
    expect(box).toBeDisabled();
    expect(box).toHaveAttribute("aria-busy", "true");
    expect(box).not.toBeChecked();
    // A second tap while saving does nothing.
    fireEvent.click(box);
    expect(patchMock).toHaveBeenCalledTimes(1);

    const ticked = clientPayment(TICKED);
    answer(ticked);
    await waitFor(() => expect(onUpdated).toHaveBeenCalledWith(ticked));
    expect(toast.success).toHaveBeenCalledWith("invoices.bankTick.ticked");
  });

  it("unticks with the same tap", async () => {
    patchMock.mockResolvedValueOnce(clientPayment());
    render(<BankRefundedClientTick invoice={clientPayment(TICKED)} canTick onUpdated={vi.fn()} />);
    fireEvent.click(screen.getByRole("checkbox"));
    expect(patchMock).toHaveBeenCalledWith("proj-vitry", "inv-fac-2", false);
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("invoices.bankTick.unticked"));
  });

  it("on a server error says 'Chưa lưu được.' with 'Thử lại', and keeps the old state", async () => {
    patchMock.mockRejectedValueOnce(new ApiError("boom", 500));
    patchMock.mockResolvedValueOnce(clientPayment(TICKED));
    const onUpdated = vi.fn();
    render(<BankRefundedClientTick invoice={clientPayment()} canTick onUpdated={onUpdated} />);
    fireEvent.click(screen.getByRole("checkbox"));

    const alert = await screen.findByTestId("bank-refunded-client-error");
    expect(alert.textContent).toContain("invoices.bankTick.saveFailed");
    expect(screen.getByRole("checkbox")).not.toBeChecked();
    expect(onUpdated).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "errors.unavailable.retry" }));
    expect(patchMock).toHaveBeenLastCalledWith("proj-vitry", "inv-fac-2", true);
    await waitFor(() => expect(onUpdated).toHaveBeenCalled());
    expect(screen.queryByTestId("bank-refunded-client-error")).not.toBeInTheDocument();
  });

  it("offline says 'Chưa lưu được vì mất mạng'", async () => {
    patchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    render(<BankRefundedClientTick invoice={clientPayment()} canTick onUpdated={vi.fn()} />);
    fireEvent.click(screen.getByRole("checkbox"));
    expect((await screen.findByTestId("bank-refunded-client-error")).textContent).toContain(
      "invoices.bankTick.offline"
    );
  });

  it("is read-only for a user without the right (G9, web part): state shown, no call", () => {
    render(<BankRefundedClientTick invoice={clientPayment(TICKED)} canTick={false} onUpdated={vi.fn()} />);
    const box = screen.getByRole("checkbox");
    expect(box).toBeChecked();
    expect(box).toBeDisabled();
    fireEvent.click(box);
    expect(patchMock).not.toHaveBeenCalled();
    expect(screen.getByTestId("bank-refunded-client-caption")).toBeInTheDocument();
  });
});

describe("InvoiceDetailContent — where the tick is offered", () => {
  const renderDetail = (invoice: Invoice, canManage = true) =>
    render(
      <InvoiceDetailContent
        invoice={invoice}
        canManage={canManage}
        companyId="co-1"
        onUpdated={vi.fn()}
        onDeleted={vi.fn()}
        printUrl="/vi/projects/proj-vitry/invoices/inv-fac-2/print"
      />
    );

  it("on a client payment", () => {
    renderDetail(clientPayment());
    expect(screen.getByTestId("bank-refunded-client-tick")).toBeInTheDocument();
  });

  it("read-only for a user who sees the budget without the edit right", () => {
    renderDetail(clientPayment(TICKED), false);
    expect(screen.getByRole("checkbox", { name: "invoices.bankTick.label" })).toBeDisabled();
  });

  it("not on a manual release, a bank refund or a cash advance", () => {
    const { unmount } = renderDetail(
      clientPayment({ source_billing_document_id: null, is_auto_generated: false, bank_credit_kind: "manual", bank_credit_drawn: true })
    );
    expect(screen.queryByTestId("bank-refunded-client-tick")).not.toBeInTheDocument();
    unmount();
    renderDetail(clientPayment({ is_cash_advance: true, source_billing_document_id: null, bank_credit_kind: null }));
    expect(screen.queryByTestId("bank-refunded-client-tick")).not.toBeInTheDocument();
  });

  it("not on an API from before the tick", () => {
    const old = clientPayment();
    delete old.bank_credit_kind;
    delete old.bank_credit_drawn;
    delete old.bank_refunded_client_at;
    renderDetail(old);
    expect(screen.queryByTestId("bank-refunded-client-tick")).not.toBeInTheDocument();
  });
});

describe("BankRefundedClientTick on the shared box (S3-WEB-22)", () => {
  it("is the Radix box: Space ticks it, a click on its label too, with the same request as before", async () => {
    const user = userEvent.setup();
    patchMock.mockResolvedValue(clientPayment(TICKED));
    render(<BankRefundedClientTick invoice={clientPayment()} canTick onUpdated={vi.fn()} />);
    const box = screen.getByRole("checkbox", { name: "invoices.bankTick.label" });
    expect(box.tagName).toBe("BUTTON");
    expect(box).toHaveAttribute("aria-checked", "false");
    expect(box).toHaveAccessibleDescription("invoices.bankTick.help");

    box.focus();
    await user.keyboard(" ");
    await waitFor(() => expect(patchMock).toHaveBeenCalledWith("proj-vitry", "inv-fac-2", true));

    patchMock.mockClear();
    await waitFor(() => expect(box).toBeEnabled());
    await user.click(screen.getByText("invoices.bankTick.label"));
    await waitFor(() => expect(patchMock).toHaveBeenCalledWith("proj-vitry", "inv-fac-2", true));
    expect(patchMock).toHaveBeenCalledTimes(1);
  });
});
