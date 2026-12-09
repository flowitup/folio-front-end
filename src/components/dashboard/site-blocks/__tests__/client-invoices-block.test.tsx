/**
 * S3-WEB-18 block 2 "Khách hàng & hóa đơn" with the Q3 row "Chưa lập hóa đơn"
 * (PO ruling on Q3, drawing corrected 23:18Z): Vitry's rows in the PO's
 * order with the server's numbers, the rule line word for word, the four
 * invoices, the error state when the server's figures do not hold, no row
 * and no rule line without an accepted quote, and the roles (403 and no
 * right: no block; block 1 alone keeps the heading).
 */
import * as React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import viMessages from "@/messages/vi.json";
import { ApiError } from "@/lib/api/http";
import type { SiteBillingDocument, SiteBillingResponse } from "@/lib/dashboard/site-blocks-client";

vi.mock("@/i18n/navigation", () => ({
  Link: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock("@/lib/dashboard/site-blocks-client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/dashboard/site-blocks-client")>();
  return { ...actual, fetchSiteBilling: vi.fn() };
});

// Block 3 (same budget right) is not under test here: no money flow, so it stays away and asks no server.
vi.mock("@/lib/dashboard/site-blocks-flow", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/dashboard/site-blocks-flow")>();
  return { ...actual, loadFlowBlock: vi.fn().mockResolvedValue({ kind: "absent" }) };
});

vi.mock("@/lib/dashboard/site-blocks", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/dashboard/site-blocks")>();
  return { ...actual, fetchLaborByMonth: vi.fn(), fetchClosedMonths: vi.fn() };
});

import { fetchSiteBilling } from "@/lib/dashboard/site-blocks-client";
import { fetchClosedMonths, fetchLaborByMonth } from "@/lib/dashboard/site-blocks";
import { ClientInvoicesBlock } from "../client-invoices-block";
import { SiteBlocks } from "../index";

const mockBilling = vi.mocked(fetchSiteBilling);
const mockByMonth = vi.mocked(fetchLaborByMonth);
const mockClosed = vi.mocked(fetchClosedMonths);

function doc(p: Partial<SiteBillingDocument> & Pick<SiteBillingDocument, "id" | "document_number">): SiteBillingDocument {
  return {
    kind: "facture",
    status: "paid",
    issue_date: "2026-08-28",
    recipient_name: "M. et Mme Garnier",
    total_ht: 0,
    total_ttc: 0,
    payment_due_date: null,
    overdue_days: null,
    ...p,
  };
}

function vitry(): SiteBillingResponse {
  return {
    billing_documents: [
      doc({ id: "f16", document_number: "XDMA-FAC-2026-016", status: "draft", issue_date: "2026-12-07", total_ttc: 27802.27, payment_due_date: "2027-01-06" }),
      doc({ id: "f14", document_number: "XDMA-FAC-2026-014", status: "sent", issue_date: "2026-12-02", total_ttc: 37069.69, payment_due_date: "2027-01-01" }),
      doc({ id: "f09", document_number: "XDMA-FAC-2026-009", status: "paid", issue_date: "2026-10-30", total_ttc: 46337.13, payment_due_date: "2026-11-29" }),
      doc({ id: "d12", document_number: "XDMA-DEV-2026-012", kind: "devis", status: "accepted", issue_date: "2026-10-12", total_ttc: 29600 }),
      doc({ id: "f02", document_number: "XDMA-FAC-2026-002", status: "paid", issue_date: "2026-08-28", total_ttc: 46724.55, payment_due_date: "2026-09-27" }),
      doc({ id: "d05", document_number: "XDMA-DEV-2026-005", kind: "devis", status: "accepted", issue_date: "2026-08-20", total_ttc: 155400 }),
    ],
    summary: {
      accepted_quotes: { count: 2, total: 185000 },
      cancelled: { count: 0, total: 0 },
      draft: { count: 1, total: 27802.27 },
      overdue: { count: 0, total: 0 },
      paid: { count: 2, total: 93061.68 },
      sent_not_due: { count: 1, total: 37069.69 },
    },
    not_yet_invoiced: { accepted_total: 185000, amount: 27066.36, invoiced_total: 157933.64 },
  };
}

/** Amounts are written with U+202F / U+00A0: compare with plain spaces. */
const plain = (text: string | null | undefined) => (text ?? "").replace(/[  ]/g, " ");

function renderVi(ui: React.ReactElement) {
  return render(
    <NextIntlClientProvider locale="vi" messages={viMessages}>
      {ui}
    </NextIntlClientProvider>
  );
}

beforeEach(() => {
  mockBilling.mockReset();
  mockByMonth.mockReset();
  mockClosed.mockReset();
  mockClosed.mockResolvedValue([]);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("ClientInvoicesBlock — Vitry", () => {
  it("prints the rows in the PO's order with the server's numbers, and the rule line word for word", async () => {
    mockBilling.mockResolvedValue(vitry());
    renderVi(<ClientInvoicesBlock projectId="vitry" />);
    const rows = await screen.findByTestId("site-block-client-rows");
    const items = within(rows).getAllByRole("listitem").map((li) => plain(li.textContent));
    expect(items).toEqual([
      "Khách đã trả · 2 hóa đơn93 061,68 €",
      "Đã gửi, chờ trả · 1 hóa đơn · hạn 01/01/202737 069,69 €",
      "Nháp · 1 hóa đơn27 802,27 €",
      "Chưa lập hóa đơn27 066,36 €",
      "Quá hạn0,00 €",
    ]);
    expect(plain(screen.getByTestId("site-block-client-rule").textContent)).toBe(
      "“Chưa lập hóa đơn” = báo giá đã chấp nhận 185 000,00 € − hóa đơn đã lập 157 933,64 € (nháp, đã gửi, đã trả; không tính hóa đơn đã hủy). Không bao giờ dưới 0,00 €."
    );
    expect(plain(screen.getByTestId("site-block-client-accepted").textContent)).toContain(
      "Báo giá đã chấp nhận: 2 (XDMA-DEV-2026-005 · 155 400,00 €, XDMA-DEV-2026-012 · 29 600,00 €)185 000,00 €"
    );
    expect(plain(screen.getByTestId("site-block-client-subtitle").textContent)).toMatch(
      /^M\. et Mme Garnier · đơn vị: euro, có thuế \(TTC\) · đến \d{2}\/\d{2}\/\d{4}$/
    );
    expect(screen.getByRole("link", { name: /Mở Báo giá & hóa đơn/ }).getAttribute("href")).toBe("/projects/vitry/billing");
  });

  it("keeps each accepted quote on one line (number and amount unbroken)", async () => {
    mockBilling.mockResolvedValue(vitry());
    renderVi(<ClientInvoicesBlock projectId="vitry" />);
    const quotes = await screen.findAllByTestId("site-block-client-quote");
    expect(quotes.map((q) => plain(q.textContent))).toEqual([
      "XDMA-DEV-2026-005 · 155 400,00 €",
      "XDMA-DEV-2026-012 · 29 600,00 €",
    ]);
    for (const q of quotes) expect(q.className).toContain("whitespace-nowrap");
  });

  it("lists the four invoices, newest first, with the due date under the sent one", async () => {
    mockBilling.mockResolvedValue(vitry());
    renderVi(<ClientInvoicesBlock projectId="vitry" />);
    const table = await screen.findByTestId("site-block-client-docs");
    const body = within(table).getAllByRole("row").slice(1).map((tr) => plain(tr.textContent));
    expect(body).toHaveLength(4);
    expect(body[0]).toContain("XDMA-FAC-2026-016");
    expect(body[1]).toContain("37 069,69 €");
    expect(body[1]).toContain("hạn 01/01/2027");
    expect(body[3]).toContain("XDMA-FAC-2026-002");
  });
});

describe("ClientInvoicesBlock — states", () => {
  it("shows the error state, not a figure, when the server's not-yet-invoiced amount does not hold", async () => {
    const r = vitry();
    r.not_yet_invoiced = { accepted_total: 185000, amount: 27066.35, invoiced_total: 157933.64 };
    mockBilling.mockResolvedValue(r);
    renderVi(<ClientInvoicesBlock projectId="vitry" />);
    expect(await screen.findByTestId("site-block-client-error")).toBeTruthy();
    expect(screen.queryByTestId("site-block-client-rows")).toBeNull();
  });

  it("drops the row and the rule line without an accepted quote", async () => {
    const r = vitry();
    r.billing_documents = r.billing_documents.filter((d) => d.kind === "facture");
    r.summary!.accepted_quotes = { count: 0, total: 0 };
    r.not_yet_invoiced = null;
    mockBilling.mockResolvedValue(r);
    renderVi(<ClientInvoicesBlock projectId="vitry" />);
    await screen.findByTestId("site-block-client-rows");
    expect(screen.queryByTestId("site-block-client-row-notInvoiced")).toBeNull();
    expect(screen.queryByTestId("site-block-client-rule")).toBeNull();
    expect(plain(screen.getByTestId("site-block-client-accepted").textContent)).toBe("Báo giá đã chấp nhận: chưa có");
  });

  it("is gone on a 403, and block 1 alone keeps the heading", async () => {
    mockBilling.mockRejectedValue(new ApiError("HTTP 403", 403));
    mockByMonth.mockResolvedValue({ as_of: "2026-12-08", by_month: [], totals: { earned: "0.00", paid: "0.00", owed: "0.00", overpaid: "0.00" }, total_owed: "0.00" });
    renderVi(<SiteBlocks projectId="vitry" canViewBudget canViewLabor canViewClientInvoices />);
    await screen.findByTestId("site-block-wages");
    await vi.waitFor(() => expect(screen.queryByTestId("site-block-client")).toBeNull());
    expect(screen.getByRole("heading", { level: 2, name: "Bảng số liệu của công trình" })).toBeTruthy();
  });

  it("is not asked for without the right", async () => {
    mockByMonth.mockResolvedValue({ as_of: "2026-12-08", by_month: [], totals: { earned: "0.00", paid: "0.00", owed: "0.00", overpaid: "0.00" }, total_owed: "0.00" });
    renderVi(<SiteBlocks projectId="vitry" canViewBudget={false} canViewLabor canViewClientInvoices={false} />);
    await screen.findByTestId("site-block-wages");
    expect(mockBilling).not.toHaveBeenCalled();
    expect(screen.queryByTestId("site-block-client")).toBeNull();
  });

  it("shows the block and the heading for an administrator without the labor right", async () => {
    mockBilling.mockResolvedValue(vitry());
    renderVi(<SiteBlocks projectId="vitry" canViewBudget canViewLabor={false} canViewClientInvoices />);
    expect(await screen.findByTestId("site-block-client-rows")).toBeTruthy();
    expect(mockByMonth).not.toHaveBeenCalled();
    expect(screen.getByRole("heading", { level: 2, name: "Bảng số liệu của công trình" })).toBeTruthy();
  });
});

describe("ClientInvoicesBlock — wave 4 (TL should-fix 23:38Z, stacked bar, PO W3-9)", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("prints the Paris day, not the reader's clock: 23:30Z on the 8th reads 09/12/2026", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-08T23:30:00Z"));
    mockBilling.mockResolvedValue(vitry());
    renderVi(<ClientInvoicesBlock projectId="vitry" />);
    const sub = await screen.findByTestId("site-block-client-subtitle");
    expect(plain(sub.textContent)).toBe("M. et Mme Garnier · đơn vị: euro, có thuế (TTC) · đến 09/12/2026");
  });

  it("prints the server's business day when the answer carries one", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-08T23:30:00Z"));
    const r = vitry();
    r.summary!.as_of = "2026-12-09";
    mockBilling.mockResolvedValue(r);
    renderVi(<ClientInvoicesBlock projectId="vitry" />);
    const sub = await screen.findByTestId("site-block-client-subtitle");
    expect(plain(sub.textContent)).toMatch(/đến 09\/12\/2026$/);
  });

  it("puts each status on the shared stamp with its tone", async () => {
    const r = vitry();
    r.billing_documents.push(
      doc({ id: "f08", document_number: "XDMA-FAC-2026-008", status: "sent", issue_date: "2026-10-30", total_ttc: 100, payment_due_date: "2026-11-29", overdue_days: 10 })
    );
    mockBilling.mockResolvedValue(r);
    renderVi(<ClientInvoicesBlock projectId="vitry" />);
    const table = await screen.findByTestId("site-block-client-docs");
    const stamps = within(table).getAllByTestId("site-block-client-status");
    const byText = Object.fromEntries(stamps.map((s) => [plain(s.textContent), s.className]));
    expect(byText["Nháp"]).toMatch(/\bstamp\b/);
    expect(byText["Nháp"]).not.toMatch(/\b(accent|positive|negative)\b/);
    expect(byText["Đã gửi"]).toMatch(/\bstamp\b.*\baccent\b|\baccent\b.*\bstamp\b/);
    expect(byText["Đã thanh toán"]).toMatch(/\bpositive\b/);
    expect(byText["Quá hạn"]).toMatch(/\bnegative\b/);
    for (const s of stamps) expect(s.className).not.toMatch(/rounded-full|bg-\[var\(--paper-2\)\]/);
    // PO W4-5: under the overdue pill, its due date as drawn; no number of days.
    const late = within(table).getAllByRole("row").find((tr) => tr.textContent?.includes("XDMA-FAC-2026-008"))!;
    expect(plain(late.textContent)).toContain("hạn 29/11/2026");
    expect(plain(late.textContent)).not.toMatch(/ngày/);
  });

  it("never prints a raw status key: an unknown status gets no pill", async () => {
    const r = vitry();
    r.billing_documents.push(
      doc({ id: "fx", document_number: "XDMA-FAC-2026-099", status: "partially_paid" as never, issue_date: "2026-12-01", total_ttc: 10 })
    );
    mockBilling.mockResolvedValue(r);
    renderVi(<ClientInvoicesBlock projectId="vitry" />);
    const table = await screen.findByTestId("site-block-client-docs");
    expect(table.textContent).not.toContain("partially_paid");
    const row = within(table).getAllByRole("row").find((tr) => tr.textContent?.includes("XDMA-FAC-2026-099"))!;
    expect(within(row).queryByTestId("site-block-client-status")).toBeNull();
  });

  it("shows a row at 0,00 € without '· 0 hóa đơn' (Montreuil)", async () => {
    const r: SiteBillingResponse = {
      billing_documents: [
        doc({ id: "f08", document_number: "XDMA-FAC-2026-008", status: "sent", issue_date: "2026-10-30", total_ttc: 27600, payment_due_date: "2026-11-29", overdue_days: 10 }),
        doc({ id: "d10", document_number: "XDMA-DEV-2026-010", kind: "devis", status: "accepted", issue_date: "2026-09-01", total_ttc: 92000 }),
      ],
      summary: {
        accepted_quotes: { count: 1, total: 92000 },
        cancelled: { count: 0, total: 0 },
        draft: { count: 0, total: 0 },
        overdue: { count: 1, total: 27600 },
        paid: { count: 0, total: 0 },
        sent_not_due: { count: 0, total: 0 },
      },
      not_yet_invoiced: { accepted_total: 92000, amount: 64400, invoiced_total: 27600 },
    };
    mockBilling.mockResolvedValue(r);
    renderVi(<ClientInvoicesBlock projectId="montreuil" />);
    const rows = await screen.findByTestId("site-block-client-rows");
    expect(within(rows).getAllByRole("listitem").map((li) => plain(li.textContent))).toEqual([
      "Khách đã trả0,00 €",
      "Đã gửi, chờ trả0,00 €",
      "Nháp0,00 €",
      "Chưa lập hóa đơn64 400,00 €",
      "Quá hạn · 1 hóa đơn27 600,00 €",
    ]);
    const bar = screen.getByTestId("site-block-client-bar");
    const parts = within(bar).getAllByTestId(/^site-block-client-bar-/);
    expect(parts.map((p) => p.getAttribute("data-testid"))).toEqual(["site-block-client-bar-overdue", "site-block-client-bar-notInvoiced"]);
    expect(parts.map((p) => p.style.width)).toEqual(["30%", "70%"]);
  });

  it("draws the stacked bar from the server's buckets, hidden from screen readers (the rows say it) (Vitry)", async () => {
    mockBilling.mockResolvedValue(vitry());
    renderVi(<ClientInvoicesBlock projectId="vitry" />);
    const bar = await screen.findByTestId("site-block-client-bar");
    expect(bar.getAttribute("aria-hidden")).toBe("true");
    expect(bar.getAttribute("role")).toBeNull();
    expect(bar.getAttribute("aria-labelledby")).toBeNull();
    const parts = within(bar).getAllByTestId(/^site-block-client-bar-/);
    expect(parts.map((p) => p.getAttribute("data-testid")?.replace("site-block-client-bar-", ""))).toEqual([
      "paid",
      "sent",
      "draft",
      "notInvoiced",
    ]);
    const widths = parts.map((p) => Number.parseFloat(p.style.width).toFixed(2));
    expect(widths).toEqual(["50.30", "20.04", "15.03", "14.63"]);
    expect(bar.textContent).toBe("");
  });

  it("never breaks a document number, and gives a narrow section the pill under the amount", async () => {
    mockBilling.mockResolvedValue(vitry());
    renderVi(<ClientInvoicesBlock projectId="vitry" />);
    const table = await screen.findByTestId("site-block-client-docs");
    const first = within(table).getAllByRole("row")[1];
    expect(within(first).getByText("XDMA-FAC-2026-016").className).toContain("whitespace-nowrap");
    const narrow = within(first).getByTestId("site-block-client-status-narrow");
    expect(narrow.parentElement?.className).toMatch(/\bhidden\b.*@max-\[30em\]:flex/);
    expect(within(first).getAllByRole("cell")[2].className).toContain("@max-[30em]:hidden");
  });

  it("has no bar without an accepted quote", async () => {
    const r = vitry();
    r.billing_documents = r.billing_documents.filter((d) => d.kind === "facture");
    r.summary!.accepted_quotes = { count: 0, total: 0 };
    r.not_yet_invoiced = null;
    mockBilling.mockResolvedValue(r);
    renderVi(<ClientInvoicesBlock projectId="vitry" />);
    await screen.findByTestId("site-block-client-rows");
    expect(screen.queryByTestId("site-block-client-bar")).toBeNull();
  });
});
