/**
 * Expense detail line table (review W-1): the "before / incl. VAT" words go on
 * the unit price and line total columns only when the table shows a VAT
 * column. A document without VAT (a wage row, for one) keeps the plain words.
 */

import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { InvoiceDetailContent } from "../invoice-detail-content";
import type { Invoice } from "@/types/invoice";

vi.mock("next-intl", () => ({
  useTranslations: (namespace?: string) =>
    (key: string) =>
      namespace ? `${namespace}.${key}` : key,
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

vi.mock("@/lib/api/invoice-api", () => ({
  fetchInvoice: vi.fn(),
  updateInvoice: vi.fn(),
  deleteInvoice: vi.fn(),
}));

vi.mock("@/lib/api/projects", () => ({
  fetchProjectById: vi.fn().mockResolvedValue({ company_id: "co-1" }),
}));

vi.mock("@/lib/api/billing/refundable-invoices", () => ({
  setRefundableStatus: vi.fn(),
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

function makeInvoice(overrides: Partial<Invoice> = {}): Invoice {
  return {
    id: "inv-vat-1",
    project_id: "proj-1",
    invoice_number: "VIN-2026-0033",
    type: "labor",
    issue_date: "2026-11-30",
    recipient_name: "Worker",
    recipient_address: null,
    notes: null,
    items: [{ description: "Lương tháng 11", quantity: 1, unit_price: 2400, total: 2400 }],
    total_amount: 2400,
    created_by: "user-1",
    created_at: "2026-11-30T00:00:00Z",
    updated_at: "2026-11-30T00:00:00Z",
    payment_method_id: null,
    payment_method_label: null,
    source_billing_document_id: null,
    is_auto_generated: false,
    refundable_status: null,
    service_month: null,
    ...overrides,
  };
}

function renderDetail(invoice: Invoice) {
  render(
    <InvoiceDetailContent
      invoice={invoice}
      canManage={false}
      onUpdated={vi.fn()}
      onDeleted={vi.fn()}
      printUrl={`/vi/projects/proj-1/invoices/${invoice.id}/print`}
    />,
  );
  return screen.getAllByRole("columnheader").map((th) => th.textContent);
}

describe("InvoiceDetailContent — line column labels and VAT", () => {
  it("keeps the plain words on a document without VAT (wage row)", () => {
    const headers = renderDetail(makeInvoice());

    expect(headers).toEqual([
      "invoices.description",
      "invoices.quantity",
      "invoices.unitPrice",
      "invoices.total",
    ]);
    expect(headers).not.toContain("invoices.unitPriceExclVat");
    expect(headers).not.toContain("invoices.totalInclVat");
  });

  it("says before / incl. VAT beside the VAT column when a line carries VAT", () => {
    const headers = renderDetail(
      makeInvoice({
        type: "materials_services",
        items: [
          { description: "Tile", quantity: 2, unit_price: 100, vat_rate: 20, total: 240 },
          { description: "Delivery", quantity: 1, unit_price: 30, total: 30 },
        ],
        total_amount: 270,
      }),
    );

    expect(headers).toEqual([
      "invoices.description",
      "invoices.quantity",
      "invoices.unitPriceExclVat",
      "invoices.vatRate",
      "invoices.totalInclVat",
    ]);
  });
});
