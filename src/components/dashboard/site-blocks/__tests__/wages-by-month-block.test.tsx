/**
 * S3-WEB-18 block 1 "Lương theo tháng" (sprint-3/po.md §17.6; gate PO 2a / 4a,
 * DL 2.2 / 2.3, TL C3): Vitry's four months from `by_month[]`, the total row
 * and the one sentence, earned minus paid printed nowhere, the closed-month
 * mark, the states (loading, error, offline, empty) and the roles (403 and
 * no right: no block, no heading).
 */
import * as React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, within, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import viMessages from "@/messages/vi.json";
import frMessages from "@/messages/fr.json";
import { ApiError } from "@/lib/api/http";
import type { LaborByMonthResponse } from "@/lib/dashboard/site-blocks";

vi.mock("@/i18n/navigation", () => ({
  Link: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock("@/lib/dashboard/site-blocks", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/dashboard/site-blocks")>();
  return { ...actual, fetchLaborByMonth: vi.fn(), fetchClosedMonths: vi.fn() };
});

import { buildWagesBlock, fetchClosedMonths, fetchLaborByMonth } from "@/lib/dashboard/site-blocks";
import { WagesByMonthBlock } from "../wages-by-month-block";
import { SiteBlocks } from "../index";

const mockByMonth = vi.mocked(fetchLaborByMonth);
const mockClosed = vi.mocked(fetchClosedMonths);

const VITRY: LaborByMonthResponse = {
  as_of: "2026-12-08",
  by_month: [
    { month: "2026-09", earned: "25212.50", paid: "25212.50", owed: "0.00", overpaid: "0.00" },
    { month: "2026-10", earned: "26145.00", paid: "26645.00", owed: "0.00", overpaid: "500.00" },
    { month: "2026-11", earned: "22662.50", paid: "13945.00", owed: "8717.50", overpaid: "0.00" },
    { month: "2026-12", earned: "5032.50", paid: "0.00", owed: "5032.50", overpaid: "0.00" },
  ],
  totals: { earned: "79052.50", paid: "65802.50", owed: "13750.00", overpaid: "500.00" },
  total_owed: "13750.00",
};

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
  mockByMonth.mockReset();
  mockClosed.mockReset();
  mockClosed.mockResolvedValue([]);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("WagesByMonthBlock, Vitry (S3-WEB-18 block 1)", () => {
  it("shows the four months, their pills, the total row and the one sentence", async () => {
    mockByMonth.mockResolvedValue(VITRY);
    renderVi(<WagesByMonthBlock projectId="vitry" />);

    const block = await screen.findByRole("region", { name: "Lương theo tháng" });
    expect(plain(within(block).getByTestId("site-block-wages-subtitle").textContent)).toBe(
      "Đơn vị: euro · 09/2026 – 08/12/2026 · mỗi thợ, mỗi tháng tính riêng"
    );
    const rows = within(block).getAllByTestId("site-block-wages-month").map((row) => plain(row.textContent));
    expect(rows).toEqual([
      "09/2026Phát sinh 25 212,50 € · đã trả 25 212,50 €Đã trả đủ",
      "10/2026Phát sinh 26 145,00 € · đã trả 26 645,00 € · trả dư 500,00 €, không trừ sang tháng khácĐã trả đủ",
      "11/2026Phát sinh 22 662,50 € · đã trả 13 945,00 €Còn nợ 8 717,50 €",
      "12/2026Phát sinh 5 032,50 € · đã trả 0,00 € · đến 08/12/2026Còn nợ 5 032,50 €",
    ]);

    const total = within(block).getByTestId("site-block-wages-total");
    expect(plain(total.querySelector("p")?.textContent)).toBe("Cộng 4 tháng · còn nợ13 750,00 €");
    expect(plain(within(block).getByTestId("site-block-wages-why").textContent)).toBe(
      "Phát sinh 79 052,50 € · đã trả 65 802,50 €. Còn nợ không bằng phát sinh trừ đã trả: 500,00 € trả dư của 10/2026 không trừ vào tháng khác."
    );
  });

  it("never prints earned minus paid (13 250,00 €)", async () => {
    mockByMonth.mockResolvedValue(VITRY);
    const { container } = renderVi(<WagesByMonthBlock projectId="vitry" />);
    await screen.findByTestId("site-block-wages-total");
    expect(plain(container.textContent)).not.toContain("13 250,00");
  });

  it("leaves the sentence out when earned minus paid is what is owed", async () => {
    mockByMonth.mockResolvedValue({
      as_of: "2026-12-08",
      by_month: [{ month: "2026-11", earned: "1000.00", paid: "400.00", owed: "600.00", overpaid: "0.00" }],
      totals: { earned: "1000.00", paid: "400.00", owed: "600.00", overpaid: "0.00" },
      total_owed: "600.00",
    });
    renderVi(<WagesByMonthBlock projectId="vitry" />);
    expect(plain((await screen.findByTestId("site-block-wages-why")).textContent)).toBe(
      "Phát sinh 1 000,00 € · đã trả 400,00 €."
    );
    expect(plain(screen.getByTestId("site-block-wages-total").textContent)).toContain("Cộng 1 tháng · còn nợ");
  });

  it("links to the labour page and keeps every pill on one line in a column as wide as the longest", async () => {
    mockByMonth.mockResolvedValue(VITRY);
    renderVi(<WagesByMonthBlock projectId="vitry" />);
    const link = await screen.findByRole("link", { name: "Mở Nhân công" });
    expect(link.getAttribute("href")).toBe("/projects/vitry/labor");
    for (const pill of screen.getAllByTestId("site-block-wages-pill")) {
      expect(pill.className).toContain("whitespace-nowrap");
      expect(pill.className).toContain("stamp");
    }
    expect(screen.getByTestId("site-block-wages-months").className).toContain(
      "grid-cols-[5em_minmax(0,1fr)_max-content]"
    );
    expect(screen.getAllByTestId("site-block-wages-pill")[0].className).toContain("positive");
  });

  it("marks a closed month with a lock and its name, and says which mark that is", async () => {
    mockByMonth.mockResolvedValue(VITRY);
    mockClosed.mockResolvedValue(["2026-09"]);
    renderVi(<WagesByMonthBlock projectId="vitry" />);
    const [september, october] = await screen.findAllByTestId("site-block-wages-month");
    expect(plain(september.textContent)).toContain("09/2026đã chốt");
    expect(september.querySelector(".lucide-lock")).not.toBeNull();
    expect(october.querySelector(".lucide-lock")).toBeNull();
    expect(screen.getByTestId("site-block-wages-closed-note").textContent).toBe("Tháng có dấu  đã chốt.");
  });

  it("says no month is closed yet, and drops that line when the closures cannot be read", async () => {
    mockByMonth.mockResolvedValue(VITRY);
    const { unmount } = renderVi(<WagesByMonthBlock projectId="vitry" />);
    expect((await screen.findByTestId("site-block-wages-closed-note")).textContent).toBe(
      "Chưa tháng nào chốt. Tháng đã chốt sẽ có dấu ."
    );
    unmount();

    mockClosed.mockRejectedValue(new ApiError("HTTP 500", 500));
    renderVi(<WagesByMonthBlock projectId="vitry" />);
    await screen.findByTestId("site-block-wages-total");
    expect(screen.queryByTestId("site-block-wages-closed-note")).toBeNull();
  });
});

describe("WagesByMonthBlock states (§17.2 rule 8)", () => {
  it("loading: a grey block with a name, never 0,00 €", async () => {
    mockByMonth.mockReturnValue(new Promise(() => {}));
    const { container } = renderVi(<WagesByMonthBlock projectId="vitry" />);
    expect(screen.getByRole("status", { name: "Đang tải lương theo tháng" })).toBeTruthy();
    expect(container.textContent).not.toMatch(/0,00/);
  });

  it("error: Không tải được with Thử lại inside the block, and the retry loads again", async () => {
    mockByMonth.mockRejectedValueOnce(new ApiError("HTTP 500", 500)).mockResolvedValueOnce(VITRY);
    renderVi(<WagesByMonthBlock projectId="vitry" />);
    const alert = await screen.findByRole("alert");
    expect(within(alert).getByText("Không tải được")).toBeTruthy();
    expect(screen.getByRole("region", { name: "Lương theo tháng" }).contains(alert)).toBe(true);
    await userEvent.setup().click(within(alert).getByRole("button", { name: "Thử lại" }));
    expect(await screen.findByTestId("site-block-wages-total")).toBeTruthy();
    expect(mockByMonth).toHaveBeenCalledTimes(2);
  });

  it("offline: Không tải được vì mất mạng", async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    mockByMonth.mockRejectedValue(new TypeError("Failed to fetch"));
    renderVi(<WagesByMonthBlock projectId="vitry" />);
    expect(within(await screen.findByRole("alert")).getByText("Không tải được vì mất mạng")).toBeTruthy();
  });

  it("empty: says so in words, no figure and no dash", async () => {
    mockByMonth.mockResolvedValue({
      as_of: "2026-12-08",
      by_month: [{ month: "2026-12", earned: "0.00", paid: "0.00", owed: "0.00", overpaid: "0.00" }],
      totals: { earned: "0.00", paid: "0.00", owed: "0.00", overpaid: "0.00" },
      total_owed: "0.00",
    });
    const { container } = renderVi(<WagesByMonthBlock projectId="vitry" />);
    expect((await screen.findByTestId("site-block-wages-empty")).textContent).toBe(
      "Chưa có lương nào trên công trình này."
    );
    expect(container.textContent).not.toMatch(/0,00|—/);
  });

  it("403: no block, and the parent is told", async () => {
    mockByMonth.mockRejectedValue(new ApiError("HTTP 403", 403));
    const onAbsent = vi.fn();
    const { container } = renderVi(<WagesByMonthBlock projectId="vitry" onAbsent={onAbsent} />);
    await waitFor(() => expect(onAbsent).toHaveBeenCalledTimes(1));
    expect(container.textContent).toBe("");
  });
});

describe("SiteBlocks heading and roles", () => {
  // Block 1 alone: the right to block 2 is off here (block 2 has its own role tests).
  // Block 1 alone: blocks 2 and 3 are not in play (block 3 is for whoever sees the budget).
  const props = { projectId: "vitry", canViewBudget: false, canViewClientInvoices: false };

  it("shows the heading with block 1 for a caller who sees the wages", async () => {
    mockByMonth.mockResolvedValue(VITRY);
    renderVi(<SiteBlocks {...props} canViewLabor />);
    expect(screen.getByRole("heading", { level: 2, name: "Bảng số liệu của công trình" })).toBeTruthy();
    expect(await screen.findByRole("heading", { level: 3, name: "Lương theo tháng" })).toBeTruthy();
  });

  it("shows nothing, not even the heading, without the right to see wages", () => {
    const { container } = renderVi(<SiteBlocks {...props} canViewLabor={false} />);
    expect(container.textContent).toBe("");
    expect(mockByMonth).not.toHaveBeenCalled();
  });

  it("drops the heading when the server refuses the only block (403)", async () => {
    mockByMonth.mockRejectedValue(new ApiError("HTTP 403", 403));
    const { container } = renderVi(<SiteBlocks {...props} canViewLabor />);
    await waitFor(() => expect(container.textContent).toBe(""));
  });

  it("reads in French with the working texts", async () => {
    mockByMonth.mockResolvedValue(VITRY);
    render(
      <NextIntlClientProvider locale="fr" messages={frMessages}>
        <SiteBlocks {...props} canViewLabor />
      </NextIntlClientProvider>
    );
    expect(await screen.findByRole("heading", { level: 3, name: "Salaires par mois" })).toBeTruthy();
    expect(plain(screen.getByTestId("site-block-wages-total").textContent)).toContain("Total sur 4 mois · reste dû");
  });
});

describe("BE's (i) \"Lương chưa trả\" in block 1 (S3-WEB-20 piece 1, step 5)", () => {
  const NAME = "Số này tính thế nào: Lương chưa trả";

  it("ends \"Cộng 4 tháng · còn nợ\"; its result is the footer's figure as printed, the site is named, the link is the block's", async () => {
    mockByMonth.mockResolvedValue(VITRY);
    renderVi(
      <SiteBlocks
        projectId="vitry"
        siteName="Nhà 5 – Vitry"
        canViewBudget={false}
        canViewLabor
        canViewClientInvoices={false}
      />
    );
    const total = await screen.findByTestId("site-block-wages-total");
    const trigger = within(total).getByRole("button", { name: NAME });
    // In the label, right after its words; the amount stays at the row's end.
    expect(plain(trigger.parentElement?.textContent)).toBe("Cộng 4 tháng · còn nợ");
    const figure = plain(total.querySelector("p")?.lastElementChild?.textContent);
    expect(figure).toBe("13 750,00 €");

    await userEvent.click(trigger);
    const dialog = screen.getByRole("dialog", { name: NAME });
    expect(within(dialog).getByText("Nhà 5 – Vitry · đến 08/12/2026")).toBeTruthy();
    expect(plain(within(dialog).getByTestId("labor-explainer-result-amount").textContent)).toBe(figure);
    expect(plain(within(dialog).getByTestId("labor-explainer-part-month-2026-11").textContent)).toContain("8 717,50 €");
    expect(plain(within(dialog).getByTestId("labor-explainer-part-month-2026-12").textContent)).toContain("5 032,50 €");
    expect(plain(within(dialog).getByTestId("labor-explainer-not-in-sum").textContent)).toContain(
      "09/2026 đã trả đủ. 10/2026 trả dư 500,00 €"
    );
    expect(within(dialog).getByTestId("labor-explainer-link-labor").getAttribute("href")).toBe("/projects/vitry/labor");
    expect(mockByMonth).toHaveBeenCalledTimes(1);
  });

  it("is absent when nothing is owed, and while the block loads or cannot load", async () => {
    mockByMonth.mockResolvedValue({
      as_of: "2026-12-08",
      by_month: [{ month: "2026-09", earned: "25212.50", paid: "25212.50", owed: "0.00", overpaid: "0.00" }],
      totals: { earned: "25212.50", paid: "25212.50", owed: "0.00", overpaid: "0.00" },
      total_owed: "0.00",
    });
    renderVi(<WagesByMonthBlock projectId="vitry" siteName="Nhà 5 – Vitry" />);
    const total = await screen.findByTestId("site-block-wages-total");
    expect(plain(total.textContent)).toContain("0,00 €");
    expect(screen.queryByRole("button", { name: NAME })).toBeNull();
  });

  it("is absent in the error state, and \"Thử lại\" brings it back with the block", async () => {
    mockByMonth.mockRejectedValueOnce(new Error("network")).mockResolvedValueOnce(VITRY);
    renderVi(<WagesByMonthBlock projectId="vitry" />);
    const retry = await screen.findByRole("button", { name: "Thử lại" });
    expect(screen.queryByRole("button", { name: NAME })).toBeNull();
    await userEvent.click(retry);
    const total = await screen.findByTestId("site-block-wages-total");
    expect(within(total).getByRole("button", { name: NAME })).toBeTruthy();
  });
});

describe("buildWagesBlock (bars and flags)", () => {
  it("draws paid as the part of the month's wages that was paid, so an overpayment never hides a debt", () => {
    const view = buildWagesBlock({
      as_of: "2026-12-08",
      by_month: [{ month: "2026-11", earned: "1000.00", paid: "1200.00", owed: "300.00", overpaid: "500.00" }],
      totals: { earned: "1000.00", paid: "1200.00", owed: "300.00", overpaid: "500.00" },
      total_owed: "300.00",
    })!;
    const [m] = view.months;
    expect(m.state).toBe("owed");
    expect(m.hasOverpaid).toBe(true);
    // Scale = earned + overpaid = 1 500: earned 66.67 %, paid fill (1 000 − 300) 46.67 %, tail 33.33 %.
    expect(m.bar).toEqual({ earned: 66.67, paid: 46.67, overpaid: 33.33 });
    expect(view.needsWhy).toBe(true);
  });

  it("returns null without the month table (a server before C3)", () => {
    expect(buildWagesBlock({ as_of: "2026-12-08", total_owed: "0.00" })).toBeNull();
  });
});
