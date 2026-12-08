/**
 * Every mark of the "Two purses" summary filters the expense list under it
 * (owner-dataviz-02), the highlighted month is the current one, never a
 * future-dated one (owner-dataviz-06), and an unfunded purse reads as spent,
 * not as "−X left" (dashboard-projects-14).
 */
import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { render, screen } from "@testing-library/react";
import type { Invoice } from "@/types/invoice";
import { ExpensePursesSummary } from "../expense-purses-summary";

vi.mock("next-intl", () => ({
  useTranslations: (namespace?: string) => {
    const plain = (key: string, params?: Record<string, unknown>) => {
      const full = namespace ? `${namespace}.${key}` : key;
      return params ? `${full}(${JSON.stringify(params)})` : full;
    };
    return plain;
  },
  useLocale: () => "en",
}));

function inv(overrides: Partial<Invoice>): Invoice {
  return {
    id: "x",
    project_id: "p1",
    invoice_number: "INV",
    type: "materials_services",
    issue_date: "2026-09-10",
    recipient_name: "S",
    recipient_address: null,
    notes: null,
    items: [],
    total_amount: 100,
    created_by: "u",
    created_at: "2026-09-10T00:00:00Z",
    updated_at: "2026-09-10T00:00:00Z",
    payment_method_id: null,
    payment_method_label: null,
    source_billing_document_id: null,
    is_auto_generated: false,
    refundable_status: null,
    service_month: null,
    ...overrides,
  };
}

const META = {
  fundsReleasedTotal: 1000,
  fundsReleasedCompanyTotal: 1000,
  fundsReleasedPersonalTotal: 0,
  companySpentTotal: 300,
  personalSpentTotal: 50,
};

const INVOICES = [
  inv({ id: "a", issue_date: "2026-09-10", total_amount: 300, paid_by_company: true }),
  inv({ id: "b", issue_date: "2026-10-03", total_amount: 50, paid_by_personal: true, type: "others" }),
  inv({ id: "c", issue_date: "2026-10-05", total_amount: 20 }),
  // Dated next month: listed as upcoming, never the highlighted month.
  inv({ id: "d", issue_date: "2026-11-20", total_amount: 900, paid_by_company: true }),
];

function renderSummary() {
  return render(
    <ExpensePursesSummary
      invoices={INVOICES}
      meta={META}
      listHref="/en/projects/p1/invoices"
      refundableHref="/en/billing/refundable-invoices?project=p1"
      referenceDate={new Date(2026, 9, 16)}
    />
  );
}

const href = (id: string) => screen.getByTestId(id).getAttribute("data-href");

describe("ExpensePursesSummary drill-downs", () => {
  it("filters the list by month, purse, type and purse+type", () => {
    renderSummary();
    expect(href("monthly-spend-bar-2026-09")).toBe("/en/projects/p1/invoices?month=2026-09");
    expect(href("purse-dial-company")).toBe("/en/projects/p1/invoices?purse=company");
    expect(href("purse-title-personal")).toBe("/en/projects/p1/invoices?purse=personal");
    expect(href("purse-type-row-personal-others")).toBe("/en/projects/p1/invoices?type=others&purse=personal");
    expect(href("purse-unassigned-spend")).toBe("/en/projects/p1/invoices?purse=none");
    expect(href("type-segment-company-materials_services")).toBe(
      "/en/projects/p1/invoices?type=materials_services&purse=company"
    );
    expect(screen.getByTestId("type-link-materials_services").getAttribute("href")).toBe(
      "/en/projects/p1/invoices?type=materials_services"
    );
  });

  it("opens the refundable list on each channel", () => {
    renderSummary();
    expect(href("refundable-by-company")).toBe("/en/billing/refundable-invoices?project=p1&channel=company");
    expect(href("refundable-by-bank")).toBe("/en/billing/refundable-invoices?project=p1&channel=bank");
  });

  it("names each refund row's count by its own channel in the tip [W5]", () => {
    renderSummary();
    expect(screen.getByTestId("refundable-by-company").getAttribute("data-tip")).toContain(
      "invoices.summary.refundableCountCompany(",
    );
    expect(screen.getByTestId("refundable-by-bank").getAttribute("data-tip")).toContain(
      "invoices.summary.refundableCountBank(",
    );
    for (const id of ["refundable-by-company", "refundable-by-bank"]) {
      expect(screen.getByTestId(id).getAttribute("data-tip")).not.toContain("invoices.summary.refundableCount(");
    }
  });

  it("highlights the current month and lists a future-dated month as upcoming", () => {
    renderSummary();
    expect(screen.getByTestId("monthly-spend-bar-2026-10").getAttribute("data-current")).toBe("true");
    expect(screen.getByTestId("monthly-spend-bar-2026-11").getAttribute("data-current")).toBeNull();
    expect(screen.getByTestId("monthly-spend-current").textContent).toMatch(/Oct 2026/);
    expect(screen.getByTestId("monthly-spend-current").textContent).toContain("vsMonthToDate");
    expect(screen.getByTestId("monthly-spend-upcoming").textContent).toMatch(/900/);
  });

  it("shows an unfunded purse as spent with a warning ring, and no arc at 0 %", () => {
    renderSummary();
    const dial = screen.getByTestId("purse-dial-personal");
    expect(dial.querySelector('[data-testid="purse-dial-unfunded"]')).not.toBeNull();
    expect(dial.querySelector('[data-testid="purse-dial-arc"]')).toBeNull();
    expect(dial.textContent).toContain("invoices.summary.spent");
    expect(dial.textContent).not.toContain("-");
  });
});

/** Words as axe's label-content-name-mismatch compares them: letters and digits only. */
function words(s: string): string[] {
  return s
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
}

/** True when `text`'s words appear, in order and side by side, in `name`. */
function nameHoldsText(name: string, text: string): boolean {
  const n = words(name);
  const t = words(text);
  for (let i = 0; i + t.length <= n.length; i++) {
    if (t.every((w, j) => n[i + j] === w)) return true;
  }
  return false;
}

describe("ExpensePursesSummary link names (L0-14 f)", () => {
  it("each type row and refund row is named with the text it shows, read without layout", () => {
    renderSummary();
    const rows = [
      ...screen.getAllByTestId(/^purse-type-row-/),
      screen.getByTestId("refundable-by-company"),
      screen.getByTestId("refundable-by-bank"),
    ];
    expect(rows.length).toBeGreaterThan(2);
    for (const row of rows) {
      const name = row.getAttribute("aria-label") ?? "";
      // textContent ignores layout, as axe does: the label and the amount must
      // not run together into one word ("labor300").
      expect(nameHoldsText(name, row.textContent ?? ""), `${name} vs ${row.textContent}`).toBe(true);
    }
  });
});

/** WCAG contrast ratio of two #rrggbb colours. */
function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe("ExpensePursesSummary bank stamp contrast (L0-14 c)", () => {
  it("prints the bank stamp in an ink that reaches 4.5:1 on white and on paper", () => {
    render(
      <ExpensePursesSummary
        invoices={[
          ...INVOICES,
          inv({ id: "r", total_amount: 40, paid_by_personal: true, refundable_status: "refundable" }),
        ]}
        meta={META}
        listHref="/en/projects/p1/invoices"
        refundableHref="/en/billing/refundable-invoices?project=p1"
        referenceDate={new Date(2026, 9, 16)}
      />
    );
    const stamp = screen.getByTestId("personal-purse-refundable-bank");
    // The bank ink is a token (S3-WEB-21); its value comes from globals.css.
    expect(stamp.style.color).toBe("var(--series-2)");
    const css = readFileSync(path.resolve(__dirname, "../../../app/globals.css"), "utf8");
    const hex = css.match(/:root\s*\{[\s\S]*?\s--series-2:\s*(#[0-9a-f]{6});/i)![1].toLowerCase();
    expect(hex).toBe("#3b6ea5");
    expect(contrast(hex, "#ffffff")).toBeGreaterThanOrEqual(4.5);
    expect(contrast(hex, "#f5f1ea")).toBeGreaterThanOrEqual(4.5);
  });
});

describe("ExpensePursesSummary empty month and empty base (L0-18)", () => {
  function renderWith(invoices: Invoice[]) {
    return render(
      <ExpensePursesSummary
        invoices={invoices}
        meta={META}
        listHref="/en/projects/p1/invoices"
        refundableHref="/en/billing/refundable-invoices?project=p1"
        referenceDate={new Date(2026, 9, 16)}
      />
    );
  }

  it("says in words that the current month has no spend yet, never −100 %", () => {
    // September spent, October empty so far, November booked ahead.
    renderWith([
      inv({ id: "a", issue_date: "2026-09-10", total_amount: 300 }),
      inv({ id: "d", issue_date: "2026-11-20", total_amount: 900 }),
    ]);
    const line = screen.getByTestId("monthly-spend-current");
    expect(line.textContent).toMatch(/Oct 2026/);
    expect(screen.getByTestId("monthly-spend-no-spend").textContent).toContain(
      'invoices.summary.noSpendMonthInline({"m":10,"month":"October"})'
    );
    expect(line.textContent).not.toContain("vsMonth");
    expect(line.textContent).not.toMatch(/[−-]100/);
  });

  it("shows — for an empty base, heard as 'nothing to compare with'", () => {
    // The project's first month: nothing before it to compare with.
    renderWith([inv({ id: "c", issue_date: "2026-10-05", total_amount: 20 })]);
    const slot = screen.getByTestId("monthly-spend-no-base");
    expect(slot.querySelector('[aria-hidden="true"]')?.textContent).toBe("—");
    expect(slot.querySelector(".sr-only")?.textContent).toBe("invoices.summary.noComparison");
    expect(screen.getByTestId("monthly-spend-current").textContent).not.toContain("vsMonth");
  });

  it("uses the words, never a bare —, when the month and its base are both empty", () => {
    renderWith([
      inv({ id: "a", issue_date: "2026-08-10", total_amount: 300 }),
      inv({ id: "d", issue_date: "2026-11-20", total_amount: 900 }),
    ]);
    expect(screen.getByTestId("monthly-spend-no-spend")).toBeInTheDocument();
    expect(screen.queryByTestId("monthly-spend-no-base")).toBeNull();
  });
});
