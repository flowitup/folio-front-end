/**
 * The month cell of the four-figure strip. Above Sổ chi it stays as it was:
 * month, comparison and count in the label. On the "Biểu đồ" tab
 * (`comparisonPlacement="below"`) the label is "Tháng 12 · 7 chi phí" on one line
 * and the comparison a quieter line under the figure: the long label wrapped
 * over three lines at 1440.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import vi_messages from "@/messages/vi.json";
import type { Invoice } from "@/types/invoice";
import type { ComponentProps } from "react";
import { ExpensePursesSummary } from "../expense-purses-summary";

type ExpensePursesSummaryProps = ComponentProps<typeof ExpensePursesSummary>;

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

const plain = (el: Element | null) => (el?.textContent ?? "").replace(/\s/g, " ");

function expense(id: string, issue_date: string, total_amount: number): Invoice {
  return {
    id,
    project_id: "p1",
    invoice_number: id,
    type: "materials_services",
    issue_date,
    recipient_name: "Point P",
    recipient_address: null,
    notes: null,
    items: [],
    total_amount,
    created_by: "u1",
    created_at: `${issue_date}T00:00:00Z`,
    updated_at: `${issue_date}T00:00:00Z`,
    payment_method_id: null,
    payment_method_label: null,
    source_billing_document_id: null,
    is_auto_generated: false,
    service_month: null,
  };
}

// November 1–9: 1 000,00 €; December 1–9: 400,00 € (−60 %), two expenses.
const INVOICES = [
  expense("n1", "2026-11-03", 1000),
  expense("n2", "2026-11-20", 5000),
  expense("d1", "2026-12-02", 300),
  expense("d2", "2026-12-05", 100),
];
const META = {
  fundsReleasedTotal: 0,
  fundsReleasedCompanyTotal: 0,
  fundsReleasedPersonalTotal: 0,
  companySpentTotal: 0,
  personalSpentTotal: 0,
};

function strip(props: Partial<ExpensePursesSummaryProps> = {}) {
  return render(
    <NextIntlClientProvider locale="vi" messages={vi_messages as unknown as Record<string, unknown>}>
      <ExpensePursesSummary
        variant="strip"
        invoices={INVOICES}
        meta={META}
        listHref="/vi/projects/p1/invoices"
        referenceDate={new Date("2026-12-09T10:00:00Z")}
        {...props}
      />
    </NextIntlClientProvider>
  );
}

describe("Expense strip, the month cell", () => {
  it("above Sổ chi keeps month, comparison and count in the label (unchanged)", () => {
    strip();
    const label = screen.getByTestId("expense-strip-month-label");
    expect(plain(label)).toMatch(/^Tháng 12 · .* so với 1–9 Tháng 11 · 2 chi phí$/);
    expect(label).not.toHaveClass("truncate");
    expect(screen.queryByTestId("expense-strip-month-below")).toBeNull();
    expect(screen.getByTestId("expense-strip")).toHaveClass("items-center");
  });

  it("on the Biểu đồ tab keeps the label to one line and puts the comparison under the figure", () => {
    strip({ comparisonPlacement: "below" });
    const label = screen.getByTestId("expense-strip-month-label");
    expect(plain(label)).toBe("Tháng 12 · 2 chi phí");
    // One line: cut with "…" rather than wrapped, whatever the width.
    expect(label).toHaveClass("truncate");

    const below = screen.getByTestId("expense-strip-month-below");
    expect(plain(below)).toMatch(/^[−-]\d+ % so với 1–9 Tháng 11$/);
    expect(below).toHaveClass("text-step-1", "truncate");
    // Under the figure, inside the same link to the month's ledger.
    const cell = screen.getByTestId("expense-strip-month");
    expect(cell).toHaveAttribute("href", "/vi/projects/p1/invoices?month=2026-12");
    const parts = Array.from(cell.children);
    expect(parts.indexOf(below)).toBeGreaterThan(parts.indexOf(label) + 0);
    expect(parts[parts.length - 1]).toBe(below);
    // The four labels stay on one line of sight.
    expect(screen.getByTestId("expense-strip")).toHaveClass("items-stretch");
  });

  it("the same figures either way", () => {
    const a = strip();
    const before = ["total", "month", "company", "bank"].map((k) =>
      plain(screen.getByTestId(`expense-strip-${k}`).querySelector(".num"))
    );
    a.unmount();
    strip({ comparisonPlacement: "below" });
    const after = ["total", "month", "company", "bank"].map((k) =>
      plain(screen.getByTestId(`expense-strip-${k}`).querySelector(".num"))
    );
    expect(after).toEqual(before);
  });
});
