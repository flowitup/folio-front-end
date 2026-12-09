/**
 * S3-WEB-16 (po.md §14.8, dev/bank-flag-contract.md §5-§6): the flag "Không
 * phải tiền NH" in the form that creates or edits a manual "Giải ngân".
 *
 * - offered on a new "Giải ngân", not ticked; not for a cash advance or any other type
 * - saved with the form: create sends `not_bank_money: true` only when ticked
 * - an edit sends the key only when the flag changed; a flagged row keeps it;
 *   a flagged row made a cash advance sends `not_bank_money: false`
 * - on edit it is offered only when the API sent the flag
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { InvoiceForm, notBankFlagChange } from "../invoice-form";

vi.mock("next-intl", () => ({
  // S3-WEB-23: the date field reads the locale for its grid words.
  useLocale: () => "vi",
  useTranslations: () => (key: string) => {
    const map: Record<string, string> = {
      type: "Type",
      "types.released_funds": "Released Funds",
      "types.labor": "Labor",
      "types.materials_services": "Materials & Services",
      "types.others": "Others",
      "types.return": "Return",
      recipient: "Recipient",
      description: "Description",
      save: "Save",
      "cashAdvance.label": "Company cash advance",
      "notBankMoney.label": "Không phải tiền NH",
      "notBankMoney.help": "Khi đánh dấu, khoản này không trừ vào “Chưa giải ngân”. Quỹ không đổi.",
    };
    return map[key] ?? key;
  },
}));

vi.mock("@/components/invoices/payment-method-select", () => ({
  PaymentMethodSelect: () => null,
}));

function fillRequired() {
  fireEvent.change(screen.getByPlaceholderText("Recipient"), { target: { value: "Ngân hàng" } });
  fireEvent.change(screen.getAllByPlaceholderText(/description/i)[0], { target: { value: "Giải ngân đợt 1" } });
}

const box = () => screen.queryByTestId("not-bank-money-form-checkbox") as HTMLInputElement | null;

describe("InvoiceForm — flag \"Không phải tiền NH\"", () => {
  const onSubmit = vi.fn();
  beforeEach(() => {
    onSubmit.mockReset();
    onSubmit.mockResolvedValue(undefined);
  });

  it("is offered on a new \"Giải ngân\", not ticked, with the PO's label and help line", () => {
    render(<InvoiceForm onSubmit={onSubmit} initialValues={{ type: "released_funds" }} />);
    expect(box()).not.toBeNull();
    expect(box()!.checked).toBe(false);
    expect(screen.getByText("Không phải tiền NH")).toBeDefined();
    expect(screen.getByText("Khi đánh dấu, khoản này không trừ vào “Chưa giải ngân”. Quỹ không đổi.")).toBeDefined();
  });

  it("is not offered for another type, nor once the row is a cash advance", () => {
    const { unmount } = render(<InvoiceForm onSubmit={onSubmit} initialValues={{ type: "others" }} />);
    expect(box()).toBeNull();
    unmount();
    render(<InvoiceForm onSubmit={onSubmit} initialValues={{ type: "released_funds" }} />);
    fireEvent.click(box()!);
    fireEvent.click(screen.getByTestId("cash-advance-checkbox"));
    expect(box()).toBeNull();
    // A cash advance is saved without the flag.
    fillRequired();
    fireEvent.click(screen.getByRole("button", { name: /save/i }));
    const payload = onSubmit.mock.calls[0][0];
    expect(payload.is_cash_advance).toBe(true);
    expect("not_bank_money" in payload).toBe(false);
  });

  it("is cleared when the type leaves \"Giải ngân\"", () => {
    render(<InvoiceForm onSubmit={onSubmit} initialValues={{ type: "released_funds" }} />);
    fireEvent.click(box()!);
    fireEvent.change(screen.getAllByRole("combobox")[0], { target: { value: "others" } });
    expect(box()).toBeNull();
    fireEvent.change(screen.getAllByRole("combobox")[0], { target: { value: "released_funds" } });
    expect(box()!.checked).toBe(false);
  });

  it("is saved with the form: a ticked new row sends not_bank_money: true", () => {
    render(<InvoiceForm onSubmit={onSubmit} initialValues={{ type: "released_funds" }} />);
    fillRequired();
    fireEvent.click(box()!);
    fireEvent.click(screen.getByRole("button", { name: /save/i }));
    expect(onSubmit.mock.calls[0][0]).toMatchObject({ type: "released_funds", is_cash_advance: false, not_bank_money: true });
  });

  it("an unticked new row sends no key about it (bank money, the default)", () => {
    render(<InvoiceForm onSubmit={onSubmit} initialValues={{ type: "released_funds" }} />);
    fillRequired();
    fireEvent.click(screen.getByRole("button", { name: /save/i }));
    expect("not_bank_money" in onSubmit.mock.calls[0][0]).toBe(false);
  });

  it("on edit, shows the row's flag and sends it only when it changed", () => {
    const { unmount } = render(
      <InvoiceForm
        onSubmit={onSubmit}
        editingInvoiceId="inv-93"
        initialValues={{
          type: "released_funds",
          issue_date: "2026-09-22",
          recipient_name: "Ngân hàng",
          items: [{ description: "Giải ngân", quantity: 1, unit_price: 1500, vat_rate: 0 }],
          not_bank_money: true,
        }}
      />
    );
    expect(box()!.checked).toBe(true);
    // An ordinary edit keeps the flag: no key sent.
    fireEvent.click(screen.getByRole("button", { name: /save/i }));
    expect("not_bank_money" in onSubmit.mock.calls[0][0]).toBe(false);
    // Unticked: the edit clears it.
    fireEvent.click(box()!);
    fireEvent.click(screen.getByRole("button", { name: /save/i }));
    expect(onSubmit.mock.calls[1][0].not_bank_money).toBe(false);
    unmount();
  });

  it("on edit, a flagged row made a cash advance sends not_bank_money: false with it", () => {
    render(
      <InvoiceForm
        onSubmit={onSubmit}
        editingInvoiceId="inv-93"
        initialValues={{
          type: "released_funds",
          issue_date: "2026-09-22",
          recipient_name: "Ngân hàng",
          items: [{ description: "Giải ngân", quantity: 1, unit_price: 1500, vat_rate: 0 }],
          not_bank_money: true,
        }}
      />
    );
    expect(box()!.checked).toBe(true);
    fireEvent.click(screen.getByTestId("cash-advance-checkbox"));
    // A cash advance carries no flag: the control goes away and the clear is sent.
    expect(box()).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /save/i }));
    expect(onSubmit.mock.calls[0][0]).toMatchObject({ is_cash_advance: true, not_bank_money: false });
  });

  it("on edit, is not offered when the API did not send the flag", () => {
    render(
      <InvoiceForm onSubmit={onSubmit} editingInvoiceId="inv-93" initialValues={{ type: "released_funds" }} />
    );
    expect(box()).toBeNull();
  });
});

describe("notBankFlagChange", () => {
  it("create: only a ticked flag is sent", () => {
    expect(notBankFlagChange(true, false, false)).toEqual({ not_bank_money: true });
    expect(notBankFlagChange(false, false, false)).toEqual({});
  });
  it("edit: only a change is sent", () => {
    expect(notBankFlagChange(true, true, true)).toEqual({});
    expect(notBankFlagChange(false, false, true)).toEqual({});
    expect(notBankFlagChange(false, true, true)).toEqual({ not_bank_money: false });
    expect(notBankFlagChange(true, false, true)).toEqual({ not_bank_money: true });
  });
});
