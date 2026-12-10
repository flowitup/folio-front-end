/**
 * J1-042: the expenses page mounts an open row twice, the phone card and the
 * desktop table row, one of them hidden by CSS. The tick "Ngân hàng đã hoàn
 * cho khách" and the flag "Không phải tiền NH" used one id per invoice, so
 * both copies shared it and each label named the first copy, the hidden one:
 * the visible checkbox had no accessible name. Here the first copy is hidden
 * the way assistive tech sees it, and the visible one must be named by its
 * own label and described by its own help line.
 */

import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { Invoice } from "@/types/invoice";
import { BankRefundedClientTick } from "../bank-refunded-client-tick";
import { NotBankMoneyFlag } from "../not-bank-money-flag";

vi.mock("next-intl", () => ({
  useTranslations: (namespace?: string) => (key: string, params?: Record<string, unknown>) => {
    const full = namespace ? `${namespace}.${key}` : key;
    return params ? `${full}(${JSON.stringify(params)})` : full;
  },
  useLocale: () => "vi",
}));
vi.mock("@/lib/api/invoice-api", () => ({
  setBankRefundedClient: vi.fn(),
  setNotBankMoney: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

function release(overrides: Partial<Invoice>): Invoice {
  return {
    id: "inv-1",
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
    source_billing_document_id: null,
    is_auto_generated: false,
    refundable_status: null,
    service_month: null,
    bank_credit_drawn: false,
    bank_refunded_client_at: null,
    bank_refunded_client_by: null,
    bank_refunded_client_by_name: null,
    not_bank_money: false,
    not_bank_money_at: null,
    not_bank_money_by: null,
    not_bank_money_by_name: null,
    ...overrides,
  };
}

/** No id appears twice in the document. */
function duplicateIds(): string[] {
  const ids = Array.from(document.querySelectorAll("[id]")).map((el) => el.id);
  return ids.filter((id, i) => ids.indexOf(id) !== i);
}

describe("the bank tick and the flag, rendered twice like the expenses page [J1-042]", () => {
  it("names the visible tick by its own label and describes it by its own help line", () => {
    const invoice = release({ bank_credit_kind: "client_payment", is_auto_generated: true });
    render(
      <>
        <div hidden data-testid="phone-copy">
          <BankRefundedClientTick invoice={invoice} canTick onUpdated={vi.fn()} />
        </div>
        <BankRefundedClientTick invoice={invoice} canTick onUpdated={vi.fn()} />
      </>
    );
    // Only the visible copy is in the accessibility tree, and it has a name.
    const visible = screen.getByRole("checkbox", { name: "invoices.bankTick.label" });
    expect(visible).toHaveAccessibleDescription("invoices.bankTick.help");
    const hidden = screen.getByTestId("phone-copy").querySelector("[role=checkbox]")!;
    expect(visible.id).not.toBe(hidden.id);
    expect(visible.id).toContain(invoice.id);
    expect(duplicateIds()).toEqual([]);
  });

  it("names the visible flag by its own label and describes it by its own help line", () => {
    const invoice = release({ bank_credit_kind: "manual", bank_credit_drawn: true });
    render(
      <>
        <div hidden data-testid="phone-copy">
          <NotBankMoneyFlag invoice={invoice} canFlag onUpdated={vi.fn()} />
        </div>
        <NotBankMoneyFlag invoice={invoice} canFlag onUpdated={vi.fn()} />
      </>
    );
    const visible = screen.getByRole("checkbox", { name: "invoices.notBankMoney.label" });
    expect(visible).toHaveAccessibleDescription("invoices.notBankMoney.help");
    const hidden = screen.getByTestId("phone-copy").querySelector("[role=checkbox]")!;
    expect(visible.id).not.toBe(hidden.id);
    expect(visible.id).toContain(invoice.id);
    expect(duplicateIds()).toEqual([]);
  });
});
