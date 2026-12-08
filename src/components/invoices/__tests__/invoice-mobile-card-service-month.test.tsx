/**
 * The pay row's month stamp on the phone-width card starts with a capital,
 * as on the desktop row ("Tháng 6 năm 2026", not "tháng 6 năm 2026").
 * TL review wave 2, S3-WEB-5 must-fix 2.
 */

import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { InvoiceMobileCard } from "../invoice-mobile-card";
import type { Invoice } from "@/types/invoice";

vi.mock("next-intl", () => ({
  useTranslations: (namespace?: string) => (key: string) => (namespace ? `${namespace}.${key}` : key),
  useLocale: () => "vi",
}));

vi.mock("@/lib/payment-methods/localize-method-label", () => ({
  localizeMethodLabel: (label: string) => label,
}));

const labor: Invoice = {
  id: "inv-pay",
  project_id: "proj-1",
  invoice_number: "VIT-2026-0040",
  type: "labor",
  issue_date: "2026-07-02",
  recipient_name: "Vũ Đình Khánh",
  recipient_address: null,
  notes: null,
  items: [],
  total_amount: 1110,
  created_by: "user-1",
  created_at: "2026-07-02T00:00:00Z",
  updated_at: "2026-07-02T00:00:00Z",
  payment_method_id: null,
  payment_method_label: null,
  source_billing_document_id: null,
  is_auto_generated: false,
  refundable_status: null,
  service_month: "2026-06-01",
};

describe("InvoiceMobileCard — service month stamp", () => {
  it("starts with a capital in Vietnamese", () => {
    render(<InvoiceMobileCard invoice={labor} isOpen={false} onToggle={vi.fn()} formatAmount={(n) => String(n)} />);
    expect(screen.getByTestId("mobile-card-service-month").textContent).toBe("Tháng 6 năm 2026");
  });
});
