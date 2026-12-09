/**
 * The issue date of a new expense defaults to today in Paris, and an emptied
 * date is caught by the form with a translated message instead of the API's
 * raw "Invalid input: issue_date".
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { InvoiceForm } from "../invoice-form";

vi.mock("next-intl", () => ({
  useTranslations: (ns: string) => (key: string) => `${ns}.${key}`,
  useLocale: () => "en",
}));

afterEach(() => vi.useRealTimers());

function issueDateInput() {
  return screen.getByLabelText(/invoices\.issueDate/) as HTMLInputElement;
}

describe("InvoiceForm — issue date", () => {
  it("defaults a new expense to today in Paris, even just after midnight", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-09-26T22:30:00Z")); // 00:30 on the 27th in Paris

    render(<InvoiceForm onSubmit={vi.fn()} />);

    expect(issueDateInput().value).toBe("27/09/2026");
    expect(issueDateInput()).toHaveAttribute("aria-required", "true");
  });

  it("keeps an edited expense's own date", () => {
    render(
      <InvoiceForm
        onSubmit={vi.fn()}
        editingInvoiceId="inv-1"
        initialValues={{ issue_date: "2026-01-15" }}
      />
    );

    expect(issueDateInput().value).toBe("15/01/2026");
  });

  it("refuses to save without an issue date", () => {
    const onSubmit = vi.fn();
    const { container } = render(<InvoiceForm onSubmit={onSubmit} />);

    fireEvent.change(issueDateInput(), { target: { value: "" } });
    fireEvent.submit(container.querySelector("form")!);

    expect(screen.getByText("invoices.errorIssueDateRequired")).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("does not save while the box holds a text that is not a date, and goes back to it (S3-WEB-23)", () => {
    const onSubmit = vi.fn();
    // Everything else is valid: without the field's report the form would
    // send its last good day, 2026-09-01.
    const { container } = render(
      <InvoiceForm
        onSubmit={onSubmit}
        initialValues={{
          type: "others",
          issue_date: "2026-09-01",
          recipient_name: "Total",
          items: [{ description: "Gasoil", quantity: 1, unit_price: 5, vat_rate: 0 }],
        }}
      />
    );

    fireEvent.change(issueDateInput(), { target: { value: "31/02/2026" } });
    fireEvent.blur(issueDateInput());
    fireEvent.submit(container.querySelector("form")!);

    expect(onSubmit).not.toHaveBeenCalled();
    // The field's message alone (one message at a time); the banner counts it.
    expect(screen.getByText("dateField.errors.noSuchDay")).toBeInTheDocument();
    expect(screen.queryByText("invoices.errorIssueDateRequired")).toBeNull();
    expect(screen.getByText("invoices.errorFixFields")).toBeInTheDocument();
    expect(issueDateInput().value).toBe("31/02/2026");
    expect(document.activeElement).toBe(issueDateInput());
  });

  it("keeps one message under the box: a non-date typed over the form's year line replaces it (po.md §7.2)", () => {
    const onSubmit = vi.fn();
    const { container } = render(
      <InvoiceForm
        onSubmit={onSubmit}
        initialValues={{
          type: "others",
          issue_date: "2026-09-01",
          recipient_name: "Total",
          items: [{ description: "Gasoil", quantity: 1, unit_price: 5, vat_rate: 0 }],
        }}
      />
    );

    // A year outside 2000 to 2100: the save puts the form's own line under the box.
    fireEvent.change(issueDateInput(), { target: { value: "01/01/1999" } });
    fireEvent.blur(issueDateInput());
    fireEvent.submit(container.querySelector("form")!);
    expect(screen.getByText("invoices.errorDateOutOfRange")).toBeInTheDocument();

    // Typed over to a day that does not exist: the field's message alone.
    fireEvent.change(issueDateInput(), { target: { value: "31/02/2027" } });
    fireEvent.blur(issueDateInput());

    expect(screen.getByText("dateField.errors.noSuchDay")).toBeInTheDocument();
    expect(screen.queryByText("invoices.errorDateOutOfRange")).toBeNull();
    expect(issueDateInput().getAttribute("aria-describedby") ?? "").not.toContain("invoice-error-issue-date");
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
