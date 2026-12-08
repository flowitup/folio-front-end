/**
 * Unit tests for ExpensePursesSummary (design Expense Dataviz 1b).
 *
 * Covers the computation guards and interactions the page tests don't:
 * - released = 0 → dial/bars render 0-safe (no NaN)
 * - missing funds_released_company_total falls back to total − personal
 * - credit strip hidden without refund invoices, shown with count + net sum
 * - delegated data-tip tooltip shows on hover and hides on leave
 */

import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import type { Invoice } from "@/types/invoice";
import { ExpensePursesSummary } from "../expense-purses-summary";

/** A C6 amount as a number: "−1 234,50 €" → -1234.5. */
const euros = (text: string) =>
  Number(text.replace(/[^\d,\u2212-]/g, "").replace("\u2212", "-").replace(",", "."));

let mockLocale = "en";

vi.mock("next-intl", () => ({
  useTranslations: (namespace?: string) =>
    (key: string, params?: Record<string, unknown>) => {
      const full = namespace ? `${namespace}.${key}` : key;
      return params ? `${full}(${JSON.stringify(params)})` : full;
    },
  useLocale: () => mockLocale,
}));

function makeInvoice(overrides: Partial<Invoice> = {}): Invoice {
  return {
    id: "inv-1",
    project_id: "proj-1",
    invoice_number: "INV-2026-0001",
    type: "materials_services",
    issue_date: "2026-06-01",
    recipient_name: "Supplier",
    recipient_address: null,
    notes: null,
    items: [],
    total_amount: 1000,
    created_by: "user-1",
    created_at: "2026-06-01T00:00:00Z",
    updated_at: "2026-06-01T00:00:00Z",
    payment_method_id: null,
    payment_method_label: null,
    source_billing_document_id: null,
    is_auto_generated: false,
    refundable_status: null,
    service_month: null,
    ...overrides,
  };
}

const ZERO_META = {
  fundsReleasedTotal: 0,
  fundsReleasedCompanyTotal: 0,
  fundsReleasedPersonalTotal: 0,
  companySpentTotal: 0,
  personalSpentTotal: 0,
};

describe("ExpensePursesSummary — zero-released guard", () => {
  it("renders without NaN when nothing is released or spent", () => {
    const { container } = render(<ExpensePursesSummary invoices={[]} meta={ZERO_META} />);
    expect(container.textContent).not.toContain("NaN");
    // Both purse dials show a 0 € remainder.
    expect(container.textContent).toContain("invoices.summary.companyPurse");
    expect(container.textContent).toContain("invoices.summary.personalPurse");
  });
});

describe("ExpensePursesSummary — released split fallback", () => {
  it("derives company released as total − personal when the split is absent", () => {
    render(
      <ExpensePursesSummary
        invoices={[]}
        meta={{
          fundsReleasedTotal: 100000,
          fundsReleasedCompanyTotal: undefined,
          fundsReleasedPersonalTotal: 30000,
          companySpentTotal: 0,
          personalSpentTotal: 0,
        }}
      />
    );
    const card = screen
      .getByText("invoices.summary.companyPurse")
      .closest(".folio-card") as HTMLElement;
    expect(card.textContent).toMatch(/70[^\d]*000/);
    expect(card.textContent).not.toContain("NaN");
  });
});

describe("ExpensePursesSummary — credit strip", () => {
  it("is hidden when there are no refund invoices", () => {
    render(<ExpensePursesSummary invoices={[makeInvoice()]} meta={ZERO_META} />);
    expect(screen.queryByText("invoices.summary.credit")).toBeNull();
  });

  it("shows the refund count and net (negative) sum", () => {
    render(
      <ExpensePursesSummary
        invoices={[
          makeInvoice(),
          makeInvoice({ id: "ref-1", type: "return", total_amount: -3000 }),
          makeInvoice({ id: "ref-2", type: "return", total_amount: -1820 }),
        ]}
        meta={ZERO_META}
      />
    );
    expect(screen.getByText("invoices.summary.credit")).toBeDefined();
    expect(
      screen.getByText('invoices.summary.refundsReceived({"n":2})')
    ).toBeDefined();
    // Net −4 820 €, fr-FR formatted; match the digits only. Scoped to the
    // headline total testid — the per-purse split row below can carry the
    // same figure when every refund lands in one purse.
    expect(screen.getByTestId("credit-strip-total").textContent).toMatch(/4[^\d]*820/);
  });
});

describe("ExpensePursesSummary — refund netting", () => {
  it("deducts refunds from the dark-card total so it equals company + personal spent", () => {
    render(
      <ExpensePursesSummary
        invoices={[
          makeInvoice({ id: "exp-1", total_amount: 10000 }), // company
          makeInvoice({ id: "exp-2", total_amount: 5000, paid_by_personal: true }),
          makeInvoice({
            id: "ref-1",
            type: "return",
            total_amount: -1000,
            refunds_invoice_id: "exp-1",
          }),
        ]}
        meta={ZERO_META}
      />
    );
    // Headline = 10 000 + 5 000 − 1 000 = 14 000 (net), not 15 000 (gross).
    const headline = screen.getByText("invoices.summary.totalExpenses")
      .nextElementSibling as HTMLElement;
    expect(headline.textContent).toMatch(/14[^\d]*000/);
    expect(headline.textContent).not.toMatch(/15[^\d]*000/);
  });

  it("deducts a linked refund from the refunded invoice's category and purse", () => {
    render(
      <ExpensePursesSummary
        invoices={[
          makeInvoice({ id: "exp-lab", type: "labor", total_amount: 2000, paid_by_company: true }),
          makeInvoice({ id: "exp-mat", total_amount: 3000, paid_by_company: true }),
          makeInvoice({
            id: "ref-lab",
            type: "return",
            total_amount: -500,
            refunds_invoice_id: "exp-lab",
            paid_by_company: true,
          }),
        ]}
        meta={ZERO_META}
      />
    );
    const card = screen
      .getByText("invoices.summary.companyPurse")
      .closest(".folio-card") as HTMLElement;
    // Labor row shows 2 000 − 500 = 1 500; materials stays 3 000.
    expect(card.textContent).toMatch(/1[^\d]*500/);
    expect(card.textContent).toMatch(/3[^\d]*000/);
    expect(card.textContent).not.toMatch(/2[^\d]*000/);
  });

  it("falls back to materials & services for unlinked refunds and follows paid_by for the purse", () => {
    render(
      <ExpensePursesSummary
        invoices={[
          makeInvoice({ id: "exp-p", total_amount: 4000, paid_by_personal: true }),
          makeInvoice({
            id: "ref-p",
            type: "return",
            total_amount: -250,
            paid_by_personal: true,
            refunds_invoice_id: null,
          }),
        ]}
        meta={ZERO_META}
      />
    );
    const card = screen
      .getByText("invoices.summary.personalPurse")
      .closest(".folio-card") as HTMLElement;
    // Personal materials row nets to 4 000 − 250 = 3 750.
    expect(card.textContent).toMatch(/3[^\d]*750/);
    expect(card.textContent).not.toMatch(/4[^\d]*000/);
  });

  it("never renders a negative-width bar when a category is over-refunded", () => {
    const { container } = render(
      <ExpensePursesSummary
        invoices={[
          makeInvoice({ id: "exp-oth", type: "others", total_amount: 100 }),
          makeInvoice({ id: "exp-mat2", total_amount: 1000 }),
          makeInvoice({
            id: "ref-oth",
            type: "return",
            total_amount: -300,
            refunds_invoice_id: "exp-oth",
          }),
        ]}
        meta={ZERO_META}
      />
    );
    const bars = Array.from(
      container.querySelectorAll<HTMLElement>(".folio-card span[data-tip]")
    );
    for (const bar of bars) {
      const width = parseFloat(bar.style.width || "0");
      expect(width).toBeGreaterThanOrEqual(0);
      expect(width).toBeLessThanOrEqual(100);
    }
  });
});

describe("ExpensePursesSummary — overspent purse", () => {
  it("shows the true negative balance instead of clamping to 0 €", () => {
    render(
      <ExpensePursesSummary
        invoices={[
          makeInvoice({ total_amount: 15310, paid_by_personal: true }),
        ]}
        meta={{
          fundsReleasedTotal: 10919,
          fundsReleasedCompanyTotal: 0,
          fundsReleasedPersonalTotal: 10919,
          companySpentTotal: 0,
          personalSpentTotal: 15310,
        }}
      />
    );
    // Personal purse dial center: 10 919 − 15 310 = −4 391 €, in the negative color.
    const personalCard = screen
      .getByText("invoices.summary.personalPurse")
      .closest(".folio-card") as HTMLElement;
    const dialValue = Array.from(
      personalCard.querySelectorAll<HTMLElement>(".num")
    ).find((el) => /\u22124[^\d]*391/.test(el.textContent ?? ""));
    expect(dialValue).toBeDefined();
    expect(dialValue?.style.color).toBe("var(--negative)");
  });

  it("keeps the dial ring capped at full when spending exceeds released", () => {
    const { container } = render(
      <ExpensePursesSummary
        invoices={[]}
        meta={{
          fundsReleasedTotal: 1000,
          fundsReleasedCompanyTotal: 0,
          fundsReleasedPersonalTotal: 1000,
          companySpentTotal: 0,
          personalSpentTotal: 2000,
        }}
      />
    );
    // Every dial arc's dash length stays ≤ the full circumference (2π·44).
    const circumference = 2 * Math.PI * 44;
    const arcs = Array.from(
      container.querySelectorAll<SVGCircleElement>("circle[stroke-dasharray]")
    );
    expect(arcs.length).toBeGreaterThan(0);
    for (const arc of arcs) {
      const filled = parseFloat(arc.getAttribute("stroke-dasharray") ?? "0");
      expect(filled).toBeLessThanOrEqual(circumference + 0.001);
    }
  });
});

describe("ExpensePursesSummary — dark-card KPIs", () => {
  it("sums what the company still owes: refundable, requested and bank-only refunded", () => {
    render(
      <ExpensePursesSummary
        invoices={[
          makeInvoice({ id: "a", paid_by_personal: true, refundable_status: "refundable", total_amount: 1200 }),
          makeInvoice({ id: "b", paid_by_personal: true, refundable_status: "refund_pending", total_amount: 800 }),
          // Refunded by the bank alone: the company still owes it.
          makeInvoice({ id: "c", paid_by_personal: true, refundable_status: "refunded", refunded_by: "bank", total_amount: 500 }),
          // Company-refunded and company-paid rows don't count.
          makeInvoice({ id: "e", paid_by_personal: true, refundable_status: "refunded", refunded_by: "company", total_amount: 400 }),
          makeInvoice({ id: "d", paid_by_personal: false, total_amount: 900 }),
        ]}
        meta={ZERO_META}
      />
    );
    const amount = within(screen.getByTestId("refundable-by-company"))
      .getByText(/\d/) as HTMLElement;
    expect(amount.textContent).toMatch(/2[^\d]*500/);
    expect(amount.style.color).toBe("color-mix(in srgb, var(--accent) 50%, var(--hero-ink))");
    // The personal-purse company stamp carries the same total next to the count.
    const stamp = screen.getByTestId("personal-purse-refundable-company");
    expect(stamp.textContent).toMatch(/·\s*2[^\d]*500/);
  });

  it("tracks the bank channel independently of refundable_status", () => {
    render(
      <ExpensePursesSummary
        invoices={[
          // Neither side settled — counts in BOTH balances.
          makeInvoice({ id: "a", paid_by_personal: true, refundable_status: "refundable", total_amount: 1200 }),
          // Company reimbursed, bank has not — company balance only drops this
          // one; the bank still owes it. This is the row the old single
          // "pending refunds" figure silently lost.
          makeInvoice({ id: "b", paid_by_personal: true, refundable_status: "refunded", refunded_by: "company", total_amount: 500 }),
          // Both settled — in neither balance.
          makeInvoice({ id: "c", paid_by_personal: true, refundable_status: "refunded", refunded_by: "both", total_amount: 300 }),
          // Bank settled, company did not reimburse — out of the bank balance.
          makeInvoice({ id: "d", paid_by_personal: true, refundable_status: "refunded", refunded_by: "bank", total_amount: 700 }),
          // Not refund-tracked at all.
          makeInvoice({ id: "e", paid_by_personal: false, total_amount: 900 }),
        ]}
        meta={ZERO_META}
      />
    );
    const companyAmount = within(screen.getByTestId("refundable-by-company"))
      .getByText(/\d/) as HTMLElement;
    const bankAmount = within(screen.getByTestId("refundable-by-bank"))
      .getByText(/\d/) as HTMLElement;
    // Company: "a" + "d" (refunded by the bank alone) = 1 900.
    expect(companyAmount.textContent).toMatch(/1[^\d]*900/);
    // Bank: "a" + "b" = 1 700 — deliberately overlapping the company figure
    // and larger than it, so the two must never be summed or stacked.
    expect(bankAmount.textContent).toMatch(/1[^\d]*700/);
    expect(bankAmount.style.color).toBe("color-mix(in srgb, var(--series-2) 50%, var(--hero-ink))");
  });

  it("counts a bank-outstanding expense regardless of which purse holds it", () => {
    // A company-reimbursed expense is reassigned to the COMPANY purse by
    // isPersonalExpense, yet the bank still owes it — the bank balance must
    // not be gated on the personal purse.
    render(
      <ExpensePursesSummary
        invoices={[
          makeInvoice({ id: "b", paid_by_personal: true, refundable_status: "refunded", refunded_by: "company", total_amount: 640 }),
        ]}
        meta={ZERO_META}
      />
    );
    const companyAmount = within(screen.getByTestId("refundable-by-company"))
      .getByText(/\d/) as HTMLElement;
    const bankAmount = within(screen.getByTestId("refundable-by-bank"))
      .getByText(/\d/) as HTMLElement;
    expect(companyAmount.textContent).toMatch(/0/);
    expect(bankAmount.textContent).toMatch(/640/);
  });

  it("renders one bar per month from project start, filling gap months", () => {
    render(
      <ExpensePursesSummary
        invoices={[
          makeInvoice({ id: "mar", issue_date: "2026-03-10", total_amount: 1000 }),
          // April has no expense — still gets a (stub) bar.
          makeInvoice({ id: "may", issue_date: "2026-05-05", total_amount: 3000 }),
        ]}
        meta={ZERO_META}
      />
    );
    const bars = screen.getByTestId("monthly-spend-bars").children;
    expect(bars.length).toBe(3); // Mar, Apr (gap), May
    expect((bars[2] as HTMLElement).style.background).toBe("var(--accent)");
  });

  it("shows the latest month total with a delta vs the previous month", () => {
    render(
      <ExpensePursesSummary
        invoices={[
          makeInvoice({ id: "jun", issue_date: "2026-06-01", total_amount: 2000 }),
          makeInvoice({ id: "jul", issue_date: "2026-07-01", total_amount: 1000 }),
        ]}
        meta={ZERO_META}
      />
    );
    // 1 000 vs 2 000 → −50 % (C6 in every language); mocked t() interpolates the raw params.
    expect(
      screen.getByText(/vsMonth\(\{"delta":"\u221250\s%","month":"Jun"\}\)/)
    ).toBeDefined();
  });

  it("formats the delta the French way in French (\"-50 %\")", () => {
    mockLocale = "fr";
    try {
      render(
        <ExpensePursesSummary
          invoices={[
            makeInvoice({ id: "jun", issue_date: "2026-06-01", total_amount: 2000 }),
            makeInvoice({ id: "jul", issue_date: "2026-07-01", total_amount: 1000 }),
          ]}
          meta={ZERO_META}
        />
      );
      expect(screen.getByText(/vsMonth\(\{"delta":"\u221250\s%"/)).toBeDefined();
    } finally {
      mockLocale = "en";
    }
  });

  it("buckets labor by service_month instead of issue_date", () => {
    render(
      <ExpensePursesSummary
        invoices={[
          makeInvoice({ id: "w", type: "labor", issue_date: "2026-07-03", service_month: "2026-06-01", total_amount: 500 }),
        ]}
        meta={ZERO_META}
      />
    );
    const bars = screen.getByTestId("monthly-spend-bars").children;
    expect(bars.length).toBe(1); // single June bucket, no July bar
    expect((bars[0] as HTMLElement).dataset.tip).toContain("Jun 2026");
  });
});

describe("ExpensePursesSummary — data-tip tooltip", () => {
  it("shows the tooltip on hover over a mark and hides it on leave", () => {
    render(
      <ExpensePursesSummary
        invoices={[makeInvoice({ type: "labor", total_amount: 500, paid_by_personal: false })]}
        meta={{ ...ZERO_META, fundsReleasedTotal: 1000, companySpentTotal: 500 }}
      />
    );
    const root = screen.getByTestId("expense-purses-summary");
    const mark = root.querySelector("[data-tip]") as HTMLElement;
    expect(mark).not.toBeNull();

    fireEvent.mouseMove(mark);
    // Tooltip splits "label|value|meta" — the label line is rendered.
    const label = (mark.dataset.tip ?? "").split("|")[0];
    expect(screen.getAllByText(label).length).toBeGreaterThanOrEqual(1);

    fireEvent.mouseLeave(root);
    // The fixed overlay is gone (only the original mark text can remain).
    expect(root.querySelector(".fixed.z-50")).toBeNull();
  });
});

describe("ExpensePursesSummary — avoir returns (per-purse rows, strip split, outstanding chip)", () => {
  // Fixture: one company M&S expense + one personal M&S expense, each with a
  // return netted against it; the personal return is an outstanding avoir
  // (settled_via='avoir', no applied_to_invoice_id yet), the company return is
  // a plain cash return.
  const invoices: Invoice[] = [
    makeInvoice({ id: "exp-company", total_amount: 10000, paid_by_company: true }),
    makeInvoice({ id: "exp-personal", total_amount: 8000, paid_by_personal: true }),
    makeInvoice({
      id: "ref-company",
      type: "return",
      total_amount: -1500,
      refunds_invoice_id: "exp-company",
      settled_via: "cash",
      paid_by_company: true,
    }),
    makeInvoice({
      id: "ref-personal",
      type: "return",
      total_amount: -2000,
      paid_by_personal: true,
      refunds_invoice_id: "exp-personal",
      settled_via: "avoir",
      applied_to_invoice_id: null,
    }),
  ];

  const META = {
    fundsReleasedTotal: 30000,
    fundsReleasedCompanyTotal: 20000,
    fundsReleasedPersonalTotal: 10000,
    companySpentTotal: 8500,
    personalSpentTotal: 6000,
  };

  it("renders a 'Returns received' row on each purse card with the netted count + amount", () => {
    render(<ExpensePursesSummary invoices={invoices} meta={META} />);

    const companyRow = screen.getByTestId("purse-returns-row-company");
    expect(companyRow.textContent).toContain('invoices.summary.returnsIncluded({"n":1})');
    expect(companyRow.textContent).toMatch(/1[^\d]*500/);

    const personalRow = screen.getByTestId("purse-returns-row-personal");
    expect(personalRow.textContent).toContain('invoices.summary.returnsIncluded({"n":1})');
    expect(personalRow.textContent).toMatch(/2[^\d]*000/);
  });

  it("omits the 'Returns received' row when a purse has no returns", () => {
    render(
      <ExpensePursesSummary
        invoices={[makeInvoice({ id: "exp-1", total_amount: 500 })]}
        meta={ZERO_META}
      />
    );
    expect(screen.queryByTestId("purse-returns-row-company")).toBeNull();
    expect(screen.queryByTestId("purse-returns-row-personal")).toBeNull();
  });

  it("splits the credit strip into company/personal totals", () => {
    render(<ExpensePursesSummary invoices={invoices} meta={META} />);

    const split = screen.getByTestId("credit-strip-split");
    expect(split.textContent).toMatch(/1[^\d]*500/);
    expect(split.textContent).toMatch(/2[^\d]*000/);
  });

  it("shows the outstanding-avoirs chip when an avoir return has no applied_to_invoice_id", () => {
    render(<ExpensePursesSummary invoices={invoices} meta={META} />);

    const chip = screen.getByTestId("outstanding-avoirs-chip");
    expect(chip.textContent).toContain('invoices.summary.outstandingAvoirs({"n":1})');
    expect(chip.textContent).toMatch(/2[^\d]*000/);
  });

  it("hides the outstanding-avoirs chip when every avoir return is applied", () => {
    render(
      <ExpensePursesSummary
        invoices={[
          makeInvoice({ id: "exp-1", total_amount: 5000 }),
          makeInvoice({
            id: "ref-1",
            type: "return",
            total_amount: -800,
            settled_via: "avoir",
            applied_to_invoice_id: "exp-1",
          }),
        ]}
        meta={ZERO_META}
      />
    );
    expect(screen.queryByTestId("outstanding-avoirs-chip")).toBeNull();
  });

  it("hides the outstanding-avoirs chip when returns are cash-settled", () => {
    render(
      <ExpensePursesSummary
        invoices={[
          makeInvoice({ id: "exp-1", total_amount: 5000 }),
          makeInvoice({
            id: "ref-1",
            type: "return",
            total_amount: -800,
            settled_via: "cash",
          }),
        ]}
        meta={ZERO_META}
      />
    );
    expect(screen.queryByTestId("outstanding-avoirs-chip")).toBeNull();
  });

  it("keeps the purse Spent headers equal to the BE meta values (netting not double-applied client-side)", () => {
    render(<ExpensePursesSummary invoices={invoices} meta={META} />);

    // Spent header reads the raw meta.companySpentTotal / meta.personalSpentTotal
    // verbatim — the client-side return netting only feeds the type bars/rows,
    // never the header figure itself.
    const companyCard = screen
      .getByText("invoices.summary.companyPurse")
      .closest(".folio-card") as HTMLElement;
    const spentLine = within(companyCard)
      .getByText("invoices.summary.spent")
      .closest("div") as HTMLElement;
    expect(spentLine.textContent).toMatch(/8[^\d]*500/);

    const personalCard = screen
      .getByText("invoices.summary.personalPurse")
      .closest(".folio-card") as HTMLElement;
    const personalSpentLine = within(personalCard)
      .getByText("invoices.summary.spent")
      .closest("div") as HTMLElement;
    expect(personalSpentLine.textContent).toMatch(/6[^\d]*000/);
  });
});

describe("ExpensePursesSummary — type-first breakdown wiring", () => {
  // Same shape as the avoir fixture above: company M&S 10 000 − 1 500 return,
  // personal M&S 8 000 − 2 000 return → 8 500 / 6 000 net, 14 500 combined.
  const invoices: Invoice[] = [
    makeInvoice({ id: "exp-company", total_amount: 10000, paid_by_company: true }),
    makeInvoice({ id: "exp-personal", total_amount: 8000, paid_by_personal: true }),
    makeInvoice({
      id: "ref-company",
      type: "return",
      total_amount: -1500,
      refunds_invoice_id: "exp-company",
      settled_via: "cash",
      paid_by_company: true,
    }),
    makeInvoice({
      id: "ref-personal",
      type: "return",
      total_amount: -2000,
      paid_by_personal: true,
      refunds_invoice_id: "exp-personal",
      settled_via: "avoir",
    }),
  ];

  const META = {
    fundsReleasedTotal: 30000,
    fundsReleasedCompanyTotal: 20000,
    fundsReleasedPersonalTotal: 10000,
    companySpentTotal: 8500,
    personalSpentTotal: 6000,
  };

  it("renders the breakdown fed by the same netted figures as the purse cards", () => {
    render(<ExpensePursesSummary invoices={invoices} meta={META} />);

    const block = screen.getByTestId("expense-type-breakdown");
    // Only the type both purses spent on survives the zero-row filter.
    expect(within(block).getByTestId("type-row-materials_services")).toBeTruthy();
    expect(within(block).queryByTestId("type-row-labor")).toBeNull();

    // Net of returns on both sides. Since the redesign the per-purse amounts
    // live on the segment tooltips rather than as a text sub-line, so assert
    // them where a user actually reads them.
    const tipFor = (purse: "company" | "personal") =>
      within(block)
        .getByTestId(`type-segment-${purse}-materials_services`)
        .getAttribute("data-tip")!;
    expect(tipFor("company")).toMatch(/8[^\d]*500/);
    expect(tipFor("personal")).toMatch(/6[^\d]*000/);
    expect(
      within(block).getByTestId("type-total-materials_services").textContent!.replace(/[^0-9]/g, "")
    ).toBe("1450000"); // 14 500,00 €
  });

  it("reconciles its footer total with the dark card's total expenses", () => {
    const { container } = render(<ExpensePursesSummary invoices={invoices} meta={META} />);

    const digits = (el: Element) => el.textContent!.replace(/[^0-9]/g, "");
    const footer = digits(screen.getByTestId("type-breakdown-total"));
    // The dark card renders the same client-summed figure at 34px.
    const darkTotal = container.querySelector(".text-\\[34px\\]") as HTMLElement;
    expect(footer).toContain(digits(darkTotal));
    expect(digits(darkTotal)).toBe("1450000"); // 14 500,00 €
  });
});

describe("ExpensePursesSummary — company cash advance", () => {
  const meta = {
    fundsReleasedTotal: 108295,
    fundsReleasedCompanyTotal: 97376,
    fundsReleasedPersonalTotal: 10919,
    companySpentTotal: 54329,
    personalSpentTotal: 26948,
    companyCashAdvancedTotal: 3000,
  };

  it("adds the advance to the company purse spent and shows the 'incl.' sub-line", () => {
    render(<ExpensePursesSummary invoices={[]} meta={meta} />);
    const line = screen.getByTestId("purse-cash-advance-company");
    expect(line.textContent).toContain("invoices.summary.cashAdvance");
    expect(line.textContent).toMatch(/3[^\d]*000/);

    const companyCard = screen
      .getByText("invoices.summary.companyPurse")
      .closest(".folio-card") as HTMLElement;
    // Spent = 54 329 + 3 000 = 57 329; left = 97 376 − 57 329 = 40 047.
    const nums = Array.from(companyCard.querySelectorAll<HTMLElement>(".num")).map(
      (el) => el.textContent ?? ""
    );
    expect(nums.some((txt) => /57[^\d]*329/.test(txt))).toBe(true);
    expect(nums.some((txt) => /40[^\d]*047/.test(txt))).toBe(true);
  });

  it("adds a Cash row to the company purse breakdown with the advanced amount", () => {
    render(<ExpensePursesSummary invoices={[]} meta={meta} />);
    const row = screen.getByTestId("purse-cash-row-company");
    expect(row.textContent).toContain("invoices.summary.cash");
    expect(row.textContent).toMatch(/3[^\d]*000/);
    expect(screen.queryByTestId("purse-cash-row-personal")).toBeNull();
  });

  it("has no Cash row when nothing was advanced", () => {
    render(<ExpensePursesSummary invoices={[]} meta={{ ...meta, companyCashAdvancedTotal: 0 }} />);
    expect(screen.queryByTestId("purse-cash-row-company")).toBeNull();
  });

  it("never touches the personal purse", () => {
    render(<ExpensePursesSummary invoices={[]} meta={meta} />);
    expect(screen.queryByTestId("purse-cash-advance-personal")).toBeNull();
    const personalCard = screen
      .getByText("invoices.summary.personalPurse")
      .closest(".folio-card") as HTMLElement;
    const nums = Array.from(personalCard.querySelectorAll<HTMLElement>(".num")).map(
      (el) => el.textContent ?? ""
    );
    // Released stays 10 919 — the advance is not a reimbursement of a personal expense.
    expect(nums.some((txt) => /10[^\d]*919/.test(txt))).toBe(true);
  });

  it("hides the sub-line when the meta field is absent or zero (older BE)", () => {
    const { companyCashAdvancedTotal: _omit, ...withoutAdvance } = meta;
    void _omit;
    const { unmount } = render(<ExpensePursesSummary invoices={[]} meta={withoutAdvance} />);
    expect(screen.queryByTestId("purse-cash-advance-company")).toBeNull();
    unmount();
    render(<ExpensePursesSummary invoices={[]} meta={{ ...meta, companyCashAdvancedTotal: 0 }} />);
    expect(screen.queryByTestId("purse-cash-advance-company")).toBeNull();
    const companyCard = screen
      .getByText("invoices.summary.companyPurse")
      .closest(".folio-card") as HTMLElement;
    const nums = Array.from(companyCard.querySelectorAll<HTMLElement>(".num")).map(
      (el) => el.textContent ?? ""
    );
    expect(nums.some((txt) => /54[^\d]*329/.test(txt))).toBe(true);
  });
});


describe("ExpensePursesSummary — purse rows follow the backend's purse rule", () => {
  // Company-method 600, no-method 80, unflagged-method 30, method-less return -10.
  const invoices: Invoice[] = [
    makeInvoice({ id: "co", type: "labor", total_amount: 600, paid_by_company: true }),
    makeInvoice({ id: "none", total_amount: 80 }),
    makeInvoice({ id: "unflagged", type: "others", total_amount: 30, payment_method_id: "pm-x" }),
    makeInvoice({ id: "ret", type: "return", total_amount: -10 }),
  ];
  const META = { ...ZERO_META, fundsReleasedTotal: 5000, fundsReleasedCompanyTotal: 5000, companySpentTotal: 600 };

  it("keeps expenses with no or an unflagged method out of the company rows", () => {
    render(<ExpensePursesSummary invoices={invoices} meta={META} />);
    const companyCard = screen
      .getByText("invoices.summary.companyPurse")
      .closest(".folio-card") as HTMLElement;
    // Company rows now add up to its Spent (600): no 80/30/-10 in them.
    const amounts = Array.from(companyCard.querySelectorAll<HTMLElement>(".num.w-\\[72px\\]")).map(
      (el) => euros(el.textContent!)
    );
    expect(amounts.reduce((a, b) => a + b, 0)).toBe(600);
    expect(screen.getByTestId("purse-unassigned-spend").textContent).toContain('"n":2');
  });

  it("still counts them in Total expenses", () => {
    render(<ExpensePursesSummary invoices={invoices} meta={META} />);
    const headline = screen.getByText("invoices.summary.totalExpenses").nextElementSibling as HTMLElement;
    expect(euros(headline.textContent!)).toBe(700); // 600 + 80 + 30 − 10
  });

  it("nets returns out of the month figures", () => {
    render(
      <ExpensePursesSummary
        invoices={[
          makeInvoice({ id: "a", total_amount: 1000, paid_by_company: true, issue_date: "2026-06-03" }),
          makeInvoice({ id: "r", type: "return", total_amount: -200, paid_by_company: true, issue_date: "2026-06-20" }),
        ]}
        meta={ZERO_META}
      />
    );
    const bar = screen.getByTestId("monthly-spend-bars").querySelector("[data-tip]") as HTMLElement;
    expect(bar.dataset.tip).toMatch(/\|800\s*€|\|800/);
  });
});

describe("ExpensePursesSummary — refunded expenses stay with their refund", () => {
  it("keeps bank-only refunds personal and moves every company refund to the company rows", () => {
    // The bank-only refund (700) is a personal release, so it stays personal;
    // anything the company reimbursed (300 with the bank, 500 alone) is company spend.
    render(
      <ExpensePursesSummary
        invoices={[
          makeInvoice({ id: "bank", paid_by_personal: true, refundable_status: "refunded", refunded_by: "bank", total_amount: 700 }),
          makeInvoice({ id: "both", paid_by_personal: true, refundable_status: "refunded", refunded_by: "both", total_amount: 300 }),
          makeInvoice({ id: "co", paid_by_personal: true, refundable_status: "refunded", refunded_by: "company", total_amount: 500 }),
        ]}
        meta={{ ...ZERO_META, fundsReleasedTotal: 1000, fundsReleasedPersonalTotal: 700, personalSpentTotal: 700, companySpentTotal: 800 }}
      />
    );
    const rowSum = (title: string) =>
      Array.from(
        (screen.getByText(title).closest(".folio-card") as HTMLElement).querySelectorAll<HTMLElement>(
          ".num.w-\\[72px\\]"
        )
      ).reduce((sum, el) => sum + euros(el.textContent!), 0);
    expect(rowSum("invoices.summary.personalPurse")).toBe(700);
    expect(rowSum("invoices.summary.companyPurse")).toBe(800);
  });
});

describe("ExpensePursesSummary — totals to the cent match the Overview (C6)", () => {
  it("shows 100,10 + 100,10 + 33,30 as 233,50 €, not a drifted 233,49 €", () => {
    // In this order the float sum is 233.49999999999997.
    render(
      <ExpensePursesSummary
        invoices={[
          makeInvoice({ id: "a", type: "others", total_amount: 33.3 }),
          makeInvoice({ id: "b", type: "others", total_amount: 100.1 }),
          makeInvoice({ id: "c", type: "others", total_amount: 100.1 }),
        ]}
        meta={ZERO_META}
      />
    );
    const text = document.body.textContent!.replace(/[  ]/g, " ");
    expect(text).not.toMatch(/233,49 €/);
    // Headline, month bar, neither-purse line and type rows all read 233,50 €.
    expect(screen.getByText("invoices.summary.totalExpenses").parentElement!.textContent).toMatch(/233,50\s€/);
    const bar = screen.getByTestId("monthly-spend-bars").querySelector("[data-tip]") as HTMLElement;
    expect(bar.dataset.tip).toMatch(/\|233,50\s*€\|/);
    expect(screen.getByTestId("purse-unassigned-spend").textContent).toMatch(/"amount":"233,50\s*€"/);
    expect(screen.getByTestId("type-breakdown-total").textContent).toMatch(/233,50\s*€/);
  });
});

describe("ExpensePursesSummary — month timeline bound", () => {
  it("draws at most 60 month bars, ending at the latest month", () => {
    render(
      <ExpensePursesSummary
        invoices={[
          makeInvoice({ id: "old", issue_date: "1900-01-01", total_amount: 10 }),
          makeInvoice({ id: "new", issue_date: "2026-06-15", total_amount: 20 }),
        ]}
        meta={ZERO_META}
      />
    );
    const bars = screen.getByTestId("monthly-spend-bars").children;
    expect(bars.length).toBe(60);
    expect((bars[0] as HTMLElement).dataset.tip).toContain("Jul 2021");
    expect((bars[59] as HTMLElement).dataset.tip).toContain("Jun 2026");
  });

  it("keeps every month of a project shorter than the cap", () => {
    render(
      <ExpensePursesSummary
        invoices={[
          makeInvoice({ id: "a", issue_date: "2022-07-01", total_amount: 10 }),
          makeInvoice({ id: "b", issue_date: "2027-06-30", total_amount: 20 }),
        ]}
        meta={ZERO_META}
      />
    );
    expect(screen.getByTestId("monthly-spend-bars").children.length).toBe(60);
  });
});
