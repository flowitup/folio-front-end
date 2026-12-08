/**
 * Unit tests for BankReleaseChart — the "Draw ledger" card (design 2b) shared
 * by the Overview dashboard and the Expense ledger.
 *
 * Covers the states the page tests don't: no credit recorded (with and
 * without draws), a normal draw-down, an over-drawn credit, the loading
 * placeholder, and the per-draw track / monthly bars / stats footer.
 */

import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { Invoice } from "@/types/invoice";
import type { BankCreditMeta } from "@/lib/dashboard/bank-release-metrics";
import { BankReleaseChart } from "../bank-release-chart";

/** The meta of an API from before the tick: today's funds_released_total, every release a draw. */
const before = (drawnTotal: number): BankCreditMeta => ({
  drawnTotal,
  ruleA: false,
  clientPayments: null,
  notBankMoney: null,
});

vi.mock("next-intl", () => ({
  useTranslations: (namespace?: string) => {
    const plain = (key: string, params?: Record<string, unknown>) => {
      const full = namespace ? `${namespace}.${key}` : key;
      return params ? `${full}(${JSON.stringify(params)})` : full;
    };
    // t.rich renders as the bare key — tag chunks are style-only here.
    return Object.assign(plain, {
      rich: (key: string) => (namespace ? `${namespace}.${key}` : key),
      markup: (key: string) => (namespace ? `${namespace}.${key}` : key),
    });
  },
  useLocale: () => "en",
}));

let seq = 0;
function makeRelease(overrides: Partial<Invoice> = {}): Invoice {
  seq += 1;
  return {
    id: `inv-${seq}`,
    project_id: "proj-1",
    invoice_number: `FR-2026-${String(seq).padStart(4, "0")}`,
    type: "released_funds",
    issue_date: "2026-06-01",
    recipient_name: "Bank",
    recipient_address: null,
    notes: null,
    items: [],
    total_amount: 20000,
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

describe("BankReleaseChart", () => {
  it("shows the remaining amount and headline meta when a credit is set", () => {
    render(
      <BankReleaseChart
        credit={200000}
        bankCredit={before(75000)}
        invoices={[makeRelease({ total_amount: 75000 })]}
      />
    );
    // 200 000 − 75 000, whole-euro fr-FR formatting (narrow no-break spaces).
    const remaining = screen.getByTestId("bank-release-remaining").textContent ?? "";
    expect(remaining.replace(/\s/g, "")).toBe("125000,00€");
    expect(screen.getByText("projects.bankRelease.headlineMeta")).toBeInTheDocument();
    expect(screen.queryByTestId("bank-release-no-credit")).not.toBeInTheDocument();
  });

  it("renders one track segment per draw plus the hatched remaining tail", () => {
    render(
      <BankReleaseChart
        credit={100000}
        bankCredit={before(30000)}
        invoices={[
          makeRelease({
            issue_date: "2026-01-10",
            total_amount: 20000,
            invoice_number: "FR-2026-0001",
          }),
          makeRelease({ issue_date: "2026-03-05", total_amount: 10000 }),
        ]}
      />
    );
    const track = screen.getByTestId("bank-release-track");
    // 2 draw segments + 1 remaining tail. Each segment gives back its 2px
    // flex gap so the hatched tail keeps its exact remaining share.
    expect(track.children).toHaveLength(3);
    expect((track.children[0] as HTMLElement).style.width).toBe("calc(20% - 2px)");
    expect((track.children[1] as HTMLElement).style.width).toBe("calc(10% - 2px)");
    // A tiny draw keeps a visible, tappable sliver.
    expect((track.children[1] as HTMLElement).style.minWidth).toBe("6px");
    // Each segment carries its draw's identity for the hover data-tip
    // (whitespace normalized — euro amounts use narrow no-break spaces).
    const tip = track.children[0].getAttribute("data-tip") ?? "";
    expect(tip.replace(/\s/g, "")).toBe("FR-2026-0001\u00b710/01/2026|20000,00\u20ac");
    expect(screen.getByText("projects.bankRelease.segmentHint")).toBeInTheDocument();
  });

  it("names every draw segment for screen readers", () => {
    render(
      <BankReleaseChart
        credit={200000}
        bankCredit={before(75000)}
        invoices={[makeRelease({ total_amount: 75000, invoice_number: "FR-1", issue_date: "2026-06-03" })]}
      />
    );
    const seg = screen.getByRole("img", { name: /FR-1 · 03\/06\/2026 · 75/ });
    expect(seg).toBeInTheDocument();
  });

  it("carries largest and last draw in the stats footer", () => {
    render(
      <BankReleaseChart
        credit={100000}
        bankCredit={before(30000)}
        invoices={[
          makeRelease({ issue_date: "2026-01-10", total_amount: 20000 }),
          makeRelease({ issue_date: "2026-03-05", total_amount: 10000 }),
        ]}
      />
    );
    const stats = screen.getByTestId("bank-release-stats");
    expect(stats).toHaveTextContent("projects.bankRelease.largestDraw");
    expect(stats).toHaveTextContent("projects.bankRelease.lastDraw");
    // Last draw shows its full DD/MM/YYYY date per the app-wide convention.
    expect(stats).toHaveTextContent("05/03/2026");
  });

  it("prompts for the credit when none is recorded", () => {
    render(
      <BankReleaseChart
        credit={null}
        bankCredit={before(0)}
        invoices={[]}
        settingsHref="/en/projects/proj-1/settings"
      />
    );
    expect(screen.getByTestId("bank-release-no-credit")).toBeInTheDocument();
    expect(screen.queryByTestId("bank-release-remaining")).not.toBeInTheDocument();
    expect(
      screen.getByText("projects.bankRelease.openSettings").getAttribute("href")
    ).toBe("/en/projects/proj-1/settings");
  });

  it("keeps the draws meta and footer when no credit is recorded", () => {
    render(
      <BankReleaseChart
        credit={null}
        bankCredit={before(20000)}
        invoices={[makeRelease({ issue_date: "2026-01-10", total_amount: 20000 })]}
      />
    );
    expect(screen.getByTestId("bank-release-no-credit")).toBeInTheDocument();
    // No track without a credit denominator, but the header meta and the
    // largest/last stats still describe the draws that exist.
    expect(screen.queryByTestId("bank-release-track")).not.toBeInTheDocument();
    expect(screen.getByTestId("bank-release-stats")).toBeInTheDocument();
  });

  it("labels an over-drawn credit, shows the absolute overrun and drops the tail", () => {
    render(
      <BankReleaseChart
        credit={100000}
        bankCredit={before(130000)}
        invoices={[makeRelease({ total_amount: 130000 })]}
      />
    );
    expect(screen.getByText("projects.bankRelease.overDrawn")).toBeInTheDocument();
    // The meta must not say "remaining of" under "Over-drawn by".
    expect(screen.getByText("projects.bankRelease.headlineMetaOver")).toBeInTheDocument();
    expect(screen.queryByText("projects.bankRelease.headlineMeta")).not.toBeInTheDocument();
    // A single month of draws is not written as a range.
    expect(screen.getByText(/projects\.bankRelease\.drawsMetaSingle/)).toBeInTheDocument();
    const remaining = screen.getByTestId("bank-release-remaining").textContent ?? "";
    expect(remaining.replace(/\s/g, "")).toBe("30000,00€");
    // Segment widths clamp to the pill; no hatched remaining tail.
    const track = screen.getByTestId("bank-release-track");
    expect(track.children).toHaveLength(1);
    expect((track.children[0] as HTMLElement).style.width).toBe("calc(100% - 2px)");
  });

  it("hides figures, track and stats while loading", () => {
    render(
      <BankReleaseChart
        credit={200000}
        bankCredit={before(75000)}
        invoices={[makeRelease({ total_amount: 75000 })]}
        loading
      />
    );
    expect(screen.getByTestId("bank-release-remaining")).toHaveTextContent("—");
    expect(screen.queryByTestId("bank-release-track")).not.toBeInTheDocument();
    expect(screen.queryByTestId("bank-release-stats")).not.toBeInTheDocument();
  });

  it("says so when a credit exists but nothing has been released", () => {
    render(<BankReleaseChart credit={200000} bankCredit={before(0)} invoices={[]} />);
    expect(screen.getByText("projects.bankRelease.noReleases")).toBeInTheDocument();
    // Track is a full-width hatch: no draw segments, only the remaining tail.
    expect(screen.getByTestId("bank-release-track").children).toHaveLength(1);
    expect(screen.queryByTestId("bank-release-stats")).not.toBeInTheDocument();
  });

  it("opens each draw's release and the released list, and keeps cents so the parts add up", () => {
    const a = makeRelease({ total_amount: 40000, issue_date: "2026-01-10" });
    const b = makeRelease({ total_amount: 25000.5, issue_date: "2026-02-10" });
    render(
      <BankReleaseChart
        credit={150000}
        bankCredit={before(65000.5)}
        invoices={[a, b]}
        expensesHref="/en/projects/p1/invoices"
      />
    );
    expect(screen.getByTestId(`bank-release-draw-${b.id}`).getAttribute("data-href")).toBe(
      `/en/projects/p1/invoices?invoice=${b.id}`
    );
    expect(screen.getByTestId("bank-release-drawn").getAttribute("data-href")).toBe(
      "/en/projects/p1/invoices?type=released_funds"
    );
    expect(screen.getByTestId("bank-release-remaining").textContent!.replace(/\s/g, "")).toBe("84999,50€");
    expect(screen.getByTestId("bank-release-stats").textContent!.replace(/\s/g, "")).toContain("25000,50€");
  });

  it("counts a paid facture as released funds and still shows it on its own line", () => {
    const d1 = makeRelease({ total_amount: 20000, issue_date: "2026-06-01" });
    const d2 = makeRelease({ total_amount: 10000, issue_date: "2026-07-01" });
    const fac = makeRelease({ total_amount: 3068.4, issue_date: "2026-08-01", source_billing_document_id: "fac-1", is_auto_generated: true });
    render(
      <BankReleaseChart
        credit={100000}
        bankCredit={before(33068.4)}
        invoices={[d1, d2, fac]}
        customerPaidHref="/en/projects/p1/billing"
      />
    );
    // 3 draws: the facture has its own segment.
    expect(screen.getByText(/projects\.bankRelease\.drawsMeta\(\{"count":3/)).toBeInTheDocument();
    expect(screen.getByTestId(`bank-release-draw-${fac.id}`)).toBeInTheDocument();
    // Remaining: 100 000 − 33 068,40 (the facture counts as released).
    expect(screen.getByTestId("bank-release-remaining").textContent!.replace(/\s/g, "")).toBe("66931,60€");
    const line = screen.getByTestId("bank-release-customer-paid");
    expect(line.textContent).toContain("dashboard.bankRelease.customerPaid");
    expect(line.textContent).toContain('"count":1');
    expect(line.querySelector("a")?.getAttribute("href")).toBe("/en/projects/p1/billing");
  });

  it("counts a paid facture alone as released", () => {
    const fac = makeRelease({ total_amount: 5000, source_billing_document_id: "fac-1" });
    render(<BankReleaseChart credit={100000} bankCredit={before(5000)} invoices={[fac]} />);
    expect(screen.getByText("projects.bankRelease.headlineMeta")).toBeInTheDocument();
    expect(screen.getByTestId("bank-release-remaining").textContent!.replace(/\s/g, "")).toBe("95000,00€");
    // No link without an href.
    expect(screen.getByTestId("bank-release-customer-paid").querySelector("a")).toBeNull();
  });
  describe("bank rule A (po.md §14, S3-BE-6 contract)", () => {
    const ruleA = (
      drawnTotal: number,
      clientPayments: BankCreditMeta["clientPayments"] = null,
      notBankMoney: BankCreditMeta["notBankMoney"] = null
    ): BankCreditMeta => ({ drawnTotal, ruleA: true, clientPayments, notBankMoney });
    // Nhà 5 – Vitry as seeded: one manual release, two client payments, nothing ticked.
    const vitryRows = (ticked = false, notBank = false) => [
      makeRelease({
        invoice_number: "VIT-2026-0093",
        total_amount: 1500,
        issue_date: "2026-09-22",
        bank_credit_kind: "manual",
        bank_credit_drawn: !notBank,
        bank_refunded_client_at: null,
        not_bank_money: notBank,
        not_bank_money_at: notBank ? "2026-12-08T14:40:00+00:00" : null,
        not_bank_money_by_name: notBank ? "Admin Demo" : null,
      }),
      makeRelease({
        invoice_number: "FR-2026-0001",
        total_amount: 46724.55,
        issue_date: "2026-08-28",
        is_auto_generated: true,
        source_billing_document_id: "fac-1",
        bank_credit_kind: "client_payment",
        bank_credit_drawn: false,
        bank_refunded_client_at: null,
      }),
      makeRelease({
        invoice_number: "FR-2026-0002",
        total_amount: 46337.13,
        issue_date: "2026-10-30",
        is_auto_generated: true,
        source_billing_document_id: "fac-2",
        bank_credit_kind: "client_payment",
        bank_credit_drawn: ticked,
        bank_refunded_client_at: ticked ? "2026-12-08T12:30:05+00:00" : null,
        bank_refunded_client_by_name: ticked ? "Admin Demo" : null,
      }),
    ];

    it("G1: Vitry reads 183 500,00 €; an unticked client payment is no segment", () => {
      const rows = vitryRows();
      render(
        <BankReleaseChart
          credit={185000}
          bankCredit={ruleA(1500, { total: 93061.68, count: 2, bankRefundedTotal: 0, bankRefundedCount: 0 })}
          invoices={rows}
          customerPaidHref="/vi/projects/p1/invoices?type=released_funds"
        />
      );
      expect(screen.getByTestId("bank-release-remaining").textContent).toBe("183\u202f500,00\u00a0€");
      expect(screen.queryByTestId(`bank-release-draw-${rows[1].id}`)).not.toBeInTheDocument();
      expect(screen.queryByTestId(`bank-release-draw-${rows[2].id}`)).not.toBeInTheDocument();
      // One draw: the manual release, named by its kind.
      expect(screen.getByText(/projects\.bankRelease\.drawsMetaSingle\(\{"count":1/)).toBeInTheDocument();
      expect(screen.getByTestId(`bank-release-draw-${rows[0].id}`).getAttribute("aria-label")).toBe(
        "projects.bankRelease.drawKind.manual · VIT-2026-0093 · 22/09/2026 · 1\u202f500,00\u00a0€"
      );
      // Every client payment stays on its own line, with the part the bank refunded (none yet).
      const line = screen.getByTestId("bank-release-customer-paid");
      expect(line.textContent).toContain('dashboard.bankRelease.customerPaid({"amount":"93\u202f061,68\u00a0€","count":2})');
      expect(line.textContent).toContain('dashboard.bankRelease.customerPaidBankRefunded({"amount":"0,00\u00a0€"})');
      expect(line.querySelector("a")?.getAttribute("href")).toBe("/vi/projects/p1/invoices?type=released_funds");
    });

    it("G2: a ticked client payment is a segment named for the tick, and the figure drops by it", () => {
      const rows = vitryRows(true);
      render(
        <BankReleaseChart
          credit={185000}
          bankCredit={ruleA(47837.13, { total: 93061.68, count: 2, bankRefundedTotal: 46337.13, bankRefundedCount: 1 })}
          invoices={rows}
        />
      );
      expect(screen.getByTestId("bank-release-remaining").textContent).toBe("137\u202f162,87\u00a0€");
      expect(screen.getByTestId(`bank-release-draw-${rows[2].id}`).getAttribute("aria-label")).toBe(
        "projects.bankRelease.drawKind.client_payment · FR-2026-0002 · 30/10/2026 · 46\u202f337,13\u00a0€"
      );
      expect(screen.getByTestId("bank-release-customer-paid").textContent).toContain(
        'customerPaidBankRefunded({"amount":"46\u202f337,13\u00a0€"})'
      );
      // Largest and last draw are taken over the drawn rows only.
      expect(screen.getByTestId("bank-release-stats").textContent).toContain("46\u202f337,13\u00a0€");
    });

    it("flag S3-BE-10: the 1 500,00 € release flagged \"Không phải tiền NH\" gives 185 000,00 € and is named under the bar", () => {
      const rows = vitryRows(false, true);
      render(
        <BankReleaseChart
          credit={185000}
          bankCredit={ruleA(0, { total: 93061.68, count: 2, bankRefundedTotal: 0, bankRefundedCount: 0 }, { total: 1500, count: 1 })}
          invoices={rows}
          expensesHref="/vi/projects/p1/invoices"
        />
      );
      expect(screen.getByTestId("bank-release-remaining").textContent).toBe("185 000,00 €");
      // The flagged release is no segment.
      expect(screen.queryByTestId(`bank-release-draw-${rows[0].id}`)).not.toBeInTheDocument();
      const line = screen.getByTestId("bank-release-not-bank");
      expect(line.textContent).toBe('dashboard.bankRelease.notBankMoney({"amount":"1 500,00 €","count":1})');
      expect(line.querySelector("a")?.getAttribute("href")).toBe("/vi/projects/p1/invoices?type=released_funds");
    });

    it("flag S3-BE-10: no line while nothing is flagged, and none on an API from before the flag", () => {
      const { unmount } = render(
        <BankReleaseChart credit={185000} bankCredit={ruleA(1500, null, { total: 0, count: 0 })} invoices={vitryRows()} />
      );
      expect(screen.queryByTestId("bank-release-not-bank")).not.toBeInTheDocument();
      unmount();
      render(<BankReleaseChart credit={185000} bankCredit={before(1500)} invoices={vitryRows(false, true)} />);
      expect(screen.queryByTestId("bank-release-not-bank")).not.toBeInTheDocument();
    });

    it("flag S3-BE-10: no line when the meta has no not-bank sum, even with a flagged row (no sum from the rows)", () => {
      render(<BankReleaseChart credit={185000} bankCredit={ruleA(0, null, null)} invoices={vitryRows(false, true)} />);
      expect(screen.queryByTestId("bank-release-not-bank")).not.toBeInTheDocument();
    });

    it("G19: 47 999,90 €, one draw and the line 1 234,56 € · 1 khoản; G21: the flagged row deleted, 47 999,90 € and no line", () => {
      const flagged = makeRelease({
        invoice_number: "DEMO-0001",
        total_amount: 1234.56,
        issue_date: "2026-11-04",
        bank_credit_kind: "manual",
        bank_credit_drawn: false,
        bank_refunded_client_at: null,
        not_bank_money: true,
        not_bank_money_at: "2026-12-08T14:40:00+00:00",
        not_bank_money_by_name: "Admin Demo",
      });
      const drawn = makeRelease({
        invoice_number: "DEMO-0002",
        total_amount: 2000.1,
        issue_date: "2026-11-05",
        bank_credit_kind: "manual",
        bank_credit_drawn: true,
        bank_refunded_client_at: null,
        not_bank_money: false,
        not_bank_money_at: null,
      });
      const { unmount } = render(
        <BankReleaseChart
          credit={50000}
          bankCredit={ruleA(2000.1, null, { total: 1234.56, count: 1 })}
          invoices={[flagged, drawn]}
          expensesHref="/vi/projects/p1/invoices"
        />
      );
      expect(screen.getByTestId("bank-release-remaining").textContent).toBe("47 999,90 €");
      expect(screen.getByText(/projects\.bankRelease\.drawsMetaSingle\(\{"count":1/)).toBeInTheDocument();
      expect(screen.queryByTestId(`bank-release-draw-${flagged.id}`)).not.toBeInTheDocument();
      expect(screen.getByTestId("bank-release-not-bank").textContent).toBe(
        'dashboard.bankRelease.notBankMoney({"amount":"1 234,56 €","count":1})'
      );
      unmount();
      render(<BankReleaseChart credit={50000} bankCredit={ruleA(2000.1, null, { total: 0, count: 0 })} invoices={[drawn]} />);
      expect(screen.getByTestId("bank-release-remaining").textContent).toBe("47 999,90 €");
      expect(screen.queryByTestId("bank-release-not-bank")).not.toBeInTheDocument();
    });

    it("never shows credit − funds_released_total: the figure is the API's drawn total", () => {
      // funds_released_total would be 94 561,68 → 90 438,32; rule A says 183 500,00.
      render(<BankReleaseChart credit={185000} bankCredit={ruleA(1500)} invoices={vitryRows()} />);
      expect(screen.queryByText(/90\u202f438,32/)).not.toBeInTheDocument();
      expect(screen.getByTestId("bank-release-remaining").textContent).toBe("183\u202f500,00\u00a0€");
    });
  });
});
