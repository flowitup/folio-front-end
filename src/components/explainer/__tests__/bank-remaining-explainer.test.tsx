/**
 * The (i) "Số này tính thế nào: Chưa giải ngân" in the bank card header
 * (S3-WEB-20, po.md §17.8), rendered in Vietnamese with the real messages:
 * the result line is the card's figure string, the parts are the card's
 * answer, the sentence "Đọc là: …", the "Không trừ" paragraph, the links to
 * today's lists, the case "Không phải tiền NH", the dialog's focus and
 * Escape, and the error state when a part is missing.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import viMessages from "@/messages/vi.json";
import type { Invoice } from "@/types/invoice";
import { readBankCreditMeta, type BankCreditMetaSource } from "@/lib/dashboard/bank-release-metrics";
import { formatEURExact } from "@/lib/utils/formatters";
import { BankReleaseChart } from "@/components/project/bank-release-chart";

let seq = 0;
function mk(partial: Partial<Invoice> & Pick<Invoice, "issue_date" | "total_amount">): Invoice {
  seq += 1;
  return {
    id: `inv-${seq}`,
    project_id: "p-1",
    invoice_number: `INV-${String(seq).padStart(3, "0")}`,
    type: "released_funds",
    recipient_name: "Bank",
    recipient_address: null,
    notes: null,
    items: [],
    created_by: "u-1",
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    payment_method_id: null,
    payment_method_label: null,
    source_billing_document_id: null,
    is_auto_generated: false,
    service_month: null,
    ...partial,
  };
}
const manual = (amount: number, date = "2026-09-22", notBank = false) =>
  mk({ issue_date: date, total_amount: amount, bank_credit_kind: "manual", bank_credit_drawn: !notBank, not_bank_money: notBank });
const bankRefund = (amount: number) =>
  mk({
    issue_date: "2026-11-03",
    total_amount: amount,
    is_auto_generated: true,
    refunds_invoice_id: "exp-1",
    bank_credit_kind: "bank_refund",
    bank_credit_drawn: true,
  });
const cashAdvance = (amount: number) =>
  mk({ issue_date: "2026-10-02", total_amount: amount, is_cash_advance: true, bank_credit_kind: null, bank_credit_drawn: false });
const clientPayment = (amount: number, ticked: boolean, date: string) =>
  mk({
    issue_date: date,
    total_amount: amount,
    is_auto_generated: true,
    source_billing_document_id: `fac-${date}`,
    bank_credit_kind: "client_payment",
    bank_credit_drawn: ticked,
    bank_refunded_client_at: ticked ? "2026-12-08T10:00:00Z" : null,
  });

function metaOf(rows: Invoice[]): BankCreditMetaSource {
  const pick = (f: (inv: Invoice) => boolean) => rows.filter(f);
  const sum = (f: (inv: Invoice) => boolean) =>
    Math.round(pick(f).reduce((s, inv) => s + inv.total_amount, 0) * 100) / 100;
  const isClient = (inv: Invoice) => inv.bank_credit_kind === "client_payment";
  const isManualDrawn = (inv: Invoice) => inv.bank_credit_kind === "manual" && inv.not_bank_money !== true;
  const isNotBank = (inv: Invoice) => inv.bank_credit_kind === "manual" && inv.not_bank_money === true;
  const isBankRefund = (inv: Invoice) => inv.bank_credit_kind === "bank_refund";
  const isTicked = (inv: Invoice) => isClient(inv) && inv.bank_credit_drawn === true;
  return {
    funds_released_total: sum((inv) => inv.bank_credit_kind != null),
    bank_credit_drawn_total: sum((inv) => inv.bank_credit_drawn === true),
    bank_credit_manual_drawn_total: sum(isManualDrawn),
    bank_credit_manual_drawn_count: pick(isManualDrawn).length,
    bank_credit_bank_refund_total: sum(isBankRefund),
    bank_credit_bank_refund_count: pick(isBankRefund).length,
    bank_credit_client_payments_total: sum(isClient),
    bank_credit_client_payments_count: pick(isClient).length,
    bank_credit_client_payments_refunded_total: sum(isTicked),
    bank_credit_client_payments_refunded_count: pick(isTicked).length,
    bank_credit_manual_not_bank_total: sum(isNotBank),
    bank_credit_manual_not_bank_count: pick(isNotBank).length,
  };
}

const vitry = (flagManual = false) => [
  manual(1500, "2026-09-22", flagManual),
  clientPayment(46_724.55, false, "2026-08-28"),
  clientPayment(46_337.13, false, "2026-10-30"),
  cashAdvance(400),
  cashAdvance(500),
];

const LIST = "/vi/projects/p-1/invoices";
const TRIGGER = "Số này tính thế nào: Chưa giải ngân";
const e = (n: number) => formatEURExact(n);

function renderCard(
  credit: number,
  rows: Invoice[],
  meta: BankCreditMetaSource = metaOf(rows),
  extra: { onRetry?: () => void } = {}
) {
  return render(
    <NextIntlClientProvider locale="vi" messages={viMessages}>
      <BankReleaseChart
        credit={credit}
        bankCredit={readBankCreditMeta(meta)}
        invoices={rows}
        expensesHref={LIST}
        customerPaidHref={`${LIST}?type=released_funds`}
        siteName="Nhà 5 – Vitry"
        onRetry={extra.onRetry}
      />
    </NextIntlClientProvider>
  );
}

async function open() {
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: TRIGGER }));
  const dialog = await screen.findByRole("dialog", { name: TRIGGER });
  return { user, dialog };
}

describe("(i) Chưa giải ngân — golden cases", () => {
  it("W3-7: the dialog is named with the colon, its visible title keeps the middle dot", async () => {
    renderCard(185_000, vitry());
    const { dialog } = await open();
    expect(within(dialog).getByRole("heading", { level: 2 }).textContent).toBe("Số này tính thế nào · Chưa giải ngân");
    expect(dialog.getAttribute("aria-label")).toBe(TRIGGER);
  });

  it("G1: the result line is the card's figure string; parts, reading, not deducted, links", async () => {
    renderCard(185_000, vitry());
    const figure = screen.getByTestId("bank-release-remaining").textContent;
    expect(figure).toBe(e(183_500));
    const { dialog } = await open();

    expect(within(dialog).getByTestId("bank-explainer-result-amount").textContent).toBe(figure);
    expect(within(dialog).getByTestId("bank-explainer-result")).toHaveTextContent("Chưa giải ngân");
    expect(within(dialog).getByTestId("bank-explainer-part-credit")).toHaveTextContent("Tín dụng ngân hàng");
    expect(within(dialog).getByTestId("bank-explainer-part-credit").textContent).toContain(e(185_000));
    expect(within(dialog).getByTestId("bank-explainer-part-manual").textContent).toBe(
      `${e(1500)}Giải ngân1 lần · 22/09/2026`
    );
    expect(within(dialog).getByTestId("bank-explainer-part-bank-refund").textContent).toBe(
      `${e(0)}Ngân hàng hoàn chi phíchưa có lần nào`
    );
    expect(within(dialog).getByTestId("bank-explainer-part-client-ticked").textContent).toBe(
      `${e(0)}Khách trả, đã đánh dấu “Ngân hàng đã hoàn cho khách”0 trên 2 khoản`
    );
    expect(within(dialog).getByTestId("bank-explainer-reading").textContent).toBe(
      `Đọc là: tín dụng ${e(185_000)} trừ giải ngân ${e(1500)}, trừ ngân hàng hoàn chi phí ${e(0)}, ` +
        `trừ khách trả đã đánh dấu ${e(0)}, bằng ${e(183_500)}. ` +
        "Tiền mặt ứng trước không phải giải ngân nên không bị trừ."
    );
    expect(within(dialog).getByTestId("bank-explainer-not-deducted").textContent).toBe(
      `Không trừ: ${e(93_061.68)} khách đã trả (2 hóa đơn, 28/08/2026 và 30/10/2026), vì chưa khoản nào được đánh dấu ` +
        "“Ngân hàng đã hoàn cho khách”. Đánh dấu một khoản thì số này giảm đúng bằng khoản đó; bỏ đánh dấu thì số trở lại."
    );
    expect(within(dialog).queryByTestId("bank-explainer-not-bank")).toBeNull();
    expect(within(dialog).getByRole("link", { name: "Xem 1 lần giải ngân" })).toHaveAttribute(
      "href",
      `${LIST}?type=released_funds`
    );
    expect(within(dialog).getByRole("link", { name: "Xem 2 khoản khách trả" })).toHaveAttribute(
      "href",
      `${LIST}?type=released_funds`
    );
    expect(dialog).toHaveTextContent("Nhà 5 – Vitry · đến");
  });

  it("G6 marked: 69 000,00 €, the client payment is a part and nothing is left to name", async () => {
    renderCard(100_000, [manual(10_000), cashAdvance(500), bankRefund(1_000), clientPayment(20_000, true, "2026-11-20")]);
    const { dialog } = await open();
    expect(within(dialog).getByTestId("bank-explainer-result-amount").textContent).toBe(
      screen.getByTestId("bank-release-remaining").textContent
    );
    expect(within(dialog).getByTestId("bank-explainer-result-amount").textContent).toBe(e(69_000));
    expect(within(dialog).getByTestId("bank-explainer-part-bank-refund").textContent).toBe(
      `${e(1000)}Ngân hàng hoàn chi phí1 lần`
    );
    expect(within(dialog).getByTestId("bank-explainer-part-client-ticked").textContent).toContain("1 trên 1 khoản");
    expect(within(dialog).queryByTestId("bank-explainer-not-deducted")).toBeNull();
  });

  it("G8: over-drawn, the result reads \"Vượt quá\" with the card's figure, the sentence says −2 000,00 €", async () => {
    renderCard(10_000, [manual(12_000)]);
    const { dialog } = await open();
    const result = within(dialog).getByTestId("bank-explainer-result");
    expect(within(dialog).getByTestId("bank-explainer-result-amount").textContent).toBe(
      screen.getByTestId("bank-release-remaining").textContent
    );
    expect(within(dialog).getByTestId("bank-explainer-result-amount").textContent).toBe(e(2000));
    expect(result).toHaveTextContent("Vượt quá");
    expect(within(dialog).getByTestId("bank-explainer-reading").textContent).toContain(
      `bằng ${e(-2000)}, tức là vượt quá ${e(2000)}.`
    );
  });

  it("G11: the manual row flagged \"Không phải tiền NH\" is not a part; the paragraph names it", async () => {
    renderCard(185_000, vitry(true));
    const { dialog } = await open();
    expect(within(dialog).getByTestId("bank-explainer-result-amount").textContent).toBe(e(185_000));
    expect(within(dialog).getByTestId("bank-explainer-result-amount").textContent).toBe(
      screen.getByTestId("bank-release-remaining").textContent
    );
    expect(within(dialog).getByTestId("bank-explainer-part-manual").textContent).toBe(`${e(0)}Giải ngânchưa có lần nào`);
    expect(within(dialog).getByTestId("bank-explainer-not-bank").textContent).toBe(
      `Không phải tiền NH: ${e(1500)} · 1 khoản`
    );
    expect(within(dialog).queryByRole("link", { name: /lần giải ngân/ })).toBeNull();
  });

  it("G19: 47 999,90 € with \"Không phải tiền NH: 1 234,56 € · 1 khoản\"", async () => {
    renderCard(50_000, [manual(1_234.56, "2026-10-01", true), manual(2_000.1, "2026-10-15")]);
    const { dialog } = await open();
    expect(within(dialog).getByTestId("bank-explainer-result-amount").textContent).toBe(e(47_999.9));
    expect(within(dialog).getByTestId("bank-explainer-result-amount").textContent).toBe(
      screen.getByTestId("bank-release-remaining").textContent
    );
    expect(within(dialog).getByTestId("bank-explainer-part-manual").textContent).toBe(
      `${e(2000.1)}Giải ngân1 lần · 15/10/2026`
    );
    expect(within(dialog).getByTestId("bank-explainer-part-client-ticked").textContent).toContain(
      "chưa có khoản khách trả nào"
    );
    expect(within(dialog).getByTestId("bank-explainer-not-deducted").textContent).toBe(
      `Không trừKhông phải tiền NH: ${e(1234.56)} · 1 khoản`
    );
  });
});

describe("(i) Chưa giải ngân — dialog and states", () => {
  it("keeps focus inside, closes on Escape and gives focus back to the (i)", async () => {
    renderCard(185_000, vitry());
    const { user, dialog } = await open();
    expect(dialog.contains(document.activeElement)).toBe(true);
    for (let i = 0; i < 6; i += 1) {
      await user.tab();
      expect(dialog.contains(document.activeElement)).toBe(true);
    }
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: TRIGGER }));
  });

  it("closes with its close button", async () => {
    renderCard(185_000, vitry());
    const { user, dialog } = await open();
    await user.click(within(dialog).getByRole("button", { name: "Đóng" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("shows the error state, never an equation with a gap, when a part is missing", async () => {
    const rows = vitry();
    const meta = metaOf(rows);
    delete meta.bank_credit_bank_refund_total;
    const onRetry = vi.fn();
    renderCard(185_000, rows, meta, { onRetry });
    const { user, dialog } = await open();
    expect(within(dialog).getByRole("alert")).toHaveTextContent("Không tải được");
    expect(within(dialog).queryByTestId("bank-explainer-equation")).toBeNull();
    expect(within(dialog).queryByTestId("bank-explainer-reading")).toBeNull();
    await user.click(within(dialog).getByRole("button", { name: "Thử lại" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("has no (i) when no bank credit is recorded (no figure to explain)", () => {
    renderCard(0, vitry());
    expect(screen.getByTestId("bank-release-no-credit")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: TRIGGER })).toBeNull();
  });

  it("does not take over the figure: only the (i) opens the calculation", async () => {
    renderCard(185_000, vitry());
    const user = userEvent.setup();
    await user.click(screen.getByTestId("bank-release-remaining"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
