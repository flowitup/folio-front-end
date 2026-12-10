/**
 * The (i) "Số này tính thế nào: Lương chưa trả" (S3-WEB-20, tl-plan §8.1
 * piece 1), rendered in Vietnamese with the real messages on Vitry's answer
 * (D3 image `luong-chua-tra-1280`): 8 717,50 € + 5 032,50 € = 13 750,00 €,
 * the result = the footer's string, the note "Không có trong phép cộng:", the
 * link; the error state when the parts or the figure disagree; no (i) at
 * 0,00 € or without an answer.
 */
import * as React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import viMessages from "@/messages/vi.json";
import { formatMoney } from "@/lib/utils/formatters";
import type { LaborByMonthResponse, LaborByMonthRow } from "@/lib/dashboard/site-blocks";
import { LaborUnpaidExplainer, keepSegmentsWhole } from "@/components/explainer/labor-unpaid-explainer";

vi.mock("@/i18n/navigation", () => ({
  Link: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const row = (month: string, earned: string, paid: string, owed: string, overpaid = "0.00"): LaborByMonthRow => ({
  month,
  earned,
  paid,
  owed,
  overpaid,
});

const vitry: LaborByMonthResponse = {
  as_of: "2026-12-08",
  by_month: [
    row("2026-09", "25212.50", "25212.50", "0.00"),
    row("2026-10", "26145.00", "26645.00", "0.00", "500.00"),
    row("2026-11", "22662.50", "13945.00", "8717.50"),
    row("2026-12", "5032.50", "0.00", "5032.50"),
  ],
  totals: { earned: "79052.50", paid: "65802.50", owed: "13750.00", overpaid: "500.00" },
  total_owed: "13750.00",
};

function renderIt(input: LaborByMonthResponse | null, figure = formatMoney("13750.00"), onRetry?: () => void) {
  return render(
    <NextIntlClientProvider locale="vi" messages={viMessages}>
      <LaborUnpaidExplainer
        input={input}
        figure={figure}
        siteName="Nhà 5 – Vitry"
        laborHref="/projects/p-1/labor"
        onRetry={onRetry}
      />
    </NextIntlClientProvider>
  );
}

const norm = (s: string) => s.replace(/\s+/g, " ").trim();
const text = (id: string) => norm(screen.getByTestId(id).textContent ?? "");
const NAME = "Số này tính thế nào: Lương chưa trả";

describe("LaborUnpaidExplainer (Lương chưa trả, Vitry)", () => {
  it("adds the months still owed up to the footer's figure, names the others, links to Nhân công", async () => {
    renderIt(vitry);
    await userEvent.click(screen.getByRole("button", { name: NAME }));
    const dialog = screen.getByRole("dialog", { name: NAME });
    expect(within(dialog).getByRole("heading", { level: 2 }).textContent).toBe("Số này tính thế nào · Lương chưa trả");
    expect(within(dialog).getByText("Nhà 5 – Vitry · đến 08/12/2026")).toBeTruthy();

    expect(text("labor-explainer-part-month-2026-11")).toBe(norm(`${formatMoney("8717.50")}Tháng 11/2026 · còn nợ`));
    expect(text("labor-explainer-part-month-2026-12")).toBe(
      norm(`${formatMoney("5032.50")}Tháng 12/2026 · còn nợ · đến 08/12/2026`)
    );
    expect(screen.getByTestId("labor-explainer-result-amount").textContent).toBe(formatMoney("13750.00"));
    expect(text("labor-explainer-result")).toContain("Lương chưa trả");
    // "+" between the months, "=" before the result; no 0,00 € part for 09/2026 or 10/2026.
    const ops = (id: string) =>
      Array.from(screen.getByTestId(id).querySelectorAll('span[aria-hidden="true"]')).map((el) => el.textContent);
    expect(ops("labor-explainer-equation")).toEqual(["+", "="]);
    expect(screen.queryByTestId("labor-explainer-part-month-2026-09")).toBeNull();
    expect(screen.queryByTestId("labor-explainer-part-month-2026-10")).toBeNull();

    expect(text("labor-explainer-reading")).toBe(
      norm(
        `Đọc là: còn nợ tháng 11/2026 ${formatMoney("8717.50")} cộng còn nợ tháng 12/2026 ${formatMoney("5032.50")}, bằng ${formatMoney("13750.00")}. Mỗi thợ, mỗi tháng tính riêng.`
      )
    );
    expect(text("labor-explainer-not-in-sum")).toBe(
      norm(
        `Không có trong phép cộng: 09/2026 đã trả đủ. 10/2026 trả dư ${formatMoney("500.00")}: tiền trả dư của một tháng không trừ vào nợ của tháng khác, nên không làm số này nhỏ đi.`
      )
    );
    expect(text("labor-explainer-not-in-sum").toLowerCase()).not.toContain("không cộng");
    const link = screen.getByTestId("labor-explainer-link-labor");
    expect(link.textContent).toBe("Mở Nhân công");
    expect(link.getAttribute("href")).toBe("/projects/p-1/labor");
  });

  it("one month owed: the month equals the figure, no '+'", async () => {
    const one: LaborByMonthResponse = {
      as_of: "2026-12-08",
      by_month: [row("2026-11", "100.00", "100.00", "0.00"), row("2026-12", "5032.50", "0.00", "5032.50")],
      totals: { earned: "5132.50", paid: "100.00", owed: "5032.50", overpaid: "0.00" },
      total_owed: "5032.50",
    };
    renderIt(one, formatMoney("5032.50"));
    await userEvent.click(screen.getByRole("button", { name: NAME }));
    expect(text("labor-explainer-reading")).toBe(
      norm(
        `Đọc là: còn nợ tháng 12/2026 ${formatMoney("5032.50")}, bằng ${formatMoney("5032.50")}. Mỗi thợ, mỗi tháng tính riêng.`
      )
    );
    const ops = Array.from(
      screen.getByTestId("labor-explainer-equation").querySelectorAll('span[aria-hidden="true"]')
    ).map((el) => el.textContent);
    expect(ops).toEqual(["="]);
    expect(text("labor-explainer-not-in-sum")).toBe("Không có trong phép cộng: 11/2026 đã trả đủ.");
  });

  it("parts that do not give totals.owed to the cent: the error state with Thử lại", async () => {
    const onRetry = vi.fn();
    renderIt({ ...vitry, totals: { ...vitry.totals!, owed: "13750.01" } }, formatMoney("13750.01"), onRetry);
    await userEvent.click(screen.getByRole("button", { name: NAME }));
    expect(screen.getByTestId("labor-explainer-error")).toBeTruthy();
    expect(screen.queryByTestId("labor-explainer-equation")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("a figure that is not this answer's totals.owed: the error state, never another result", async () => {
    renderIt(vitry, formatMoney("13750.01"));
    await userEvent.click(screen.getByRole("button", { name: NAME }));
    expect(screen.getByTestId("labor-explainer-error")).toBeTruthy();
    expect(screen.queryByTestId("labor-explainer-result-amount")).toBeNull();
  });

  it("no (i) when nothing is owed or before the answer", () => {
    const { unmount } = renderIt(
      {
        ...vitry,
        by_month: [row("2026-11", "100.00", "100.00", "0.00")],
        totals: { earned: "100.00", paid: "100.00", owed: "0.00", overpaid: "0.00" },
        total_owed: "0.00",
      },
      formatMoney("0.00")
    );
    expect(screen.queryByRole("button", { name: NAME })).toBeNull();
    unmount();
    renderIt(null);
    expect(screen.queryByRole("button", { name: NAME })).toBeNull();
  });

  it("a part's name breaks only after a '·'", () => {
    expect(keepSegmentsWhole("Tháng 12/2026 · còn nợ · đến 08/12/2026")).toBe(
      "Tháng 12/2026 · còn nợ · đến 08/12/2026"
    );
  });
});
