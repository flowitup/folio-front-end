/**
 * Q1 tile "Số dư các quỹ" (S3-WEB-17): the split above and below zero from
 * the company route, never the net, and no figure while a site is missing.
 * Figures are the 08/12/2026 seed of design/company-overview/.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen, within, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import vi_messages from "@/messages/vi.json";
import { companyTiles, type CompanyTilesModel } from "@/lib/dashboard/company-overview";
import { CompanyFundsTile } from "../company-funds-tile";

const seed = {
  company_id: "c1",
  as_of: "2026-12-08",
  site_count: 9,
  failed_sites: [],
  totals: {
    site_count: 9,
    budget: { total: "1061000.00", spent: "609427.01", spent_on_budgeted: "609427.01", remaining: "451572.99", used_pct: 57.44, site_count: 9, budgeted_site_count: 9 },
    personal_spent: { total: "20511.41", site_count: 8 },
    labor_unpaid: { total: "98175.00", by_month: [{ month: "2026-11", amount: "60810.00" }, { month: "2026-12", amount: "37365.00" }] },
    client_owed: { overdue: { count: 2, total: "66800.00" }, not_due: { count: 2, total: "85187.49" }, all: { count: 4, total: "151987.49" } },
    refunds: { company_owes: { total: "12368.91", count: 20, site_count: 8 }, bank_owes: { total: "12029.19", count: 22, site_count: 7 } },
    fund_balances: {
      company_purse: { above_zero: { total: "64375.53", site_count: 5 }, below_zero: { total: "-94906.68", site_count: 4 } },
      personal_purse: { above_zero: { total: "2039.68", site_count: 1 }, below_zero: { total: "-15168.57", site_count: 7 } },
    },
  },
  sites: [],
};

function show(model: CompanyTilesModel | null, onRetry?: () => void) {
  return render(
    <NextIntlClientProvider locale="vi" messages={vi_messages}>
      <CompanyFundsTile model={model} asOf="2026-12-08" onRetry={onRetry} />
    </NextIntlClientProvider>,
  );
}

const ready = companyTiles(seed);

/** Text with every kind of space as " " (the € format uses no-break spaces). */
const plain = (el: HTMLElement) => (el.textContent ?? "").replace(/\s/g, " ");

describe("CompanyFundsTile", () => {
  it("reads the seed answer as ready", () => {
    expect(ready.status).toBe("ready");
  });

  it("shows each purse above and below zero apart, with + only above", () => {
    show(ready);
    expect(screen.getByRole("heading", { name: "Số dư các quỹ · 9 công trình" })).toBeTruthy();
    const company = screen.getByText("Quỹ công ty").parentElement as HTMLElement;
    expect(within(company).getByText("Dư ở 5 công trình")).toBeTruthy();
    expect(within(company).getByText("+64 375,53 €")).toBeTruthy();
    expect(within(company).getByText("Âm ở 4 công trình")).toBeTruthy();
    expect(within(company).getByText("−94 906,68 €")).toBeTruthy();
    const personal = screen.getByText("Quỹ cá nhân").parentElement as HTMLElement;
    expect(within(personal).getByText("Dư ở 1 công trình")).toBeTruthy();
    expect(within(personal).getByText("+2 039,68 €")).toBeTruthy();
    expect(within(personal).getByText("Âm ở 7 công trình")).toBeTruthy();
    expect(within(personal).getByText("−15 168,57 €")).toBeTruthy();
    expect(screen.getByText("Đến 08/12/2026 · âm = đã chi nhiều hơn số đã về quỹ")).toBeTruthy();
  });

  it("steps a row down below 1440 (13 px label, 14 px figure) so it stays on one line at 1280", () => {
    show(ready);
    const rows = document.querySelectorAll("[data-fund-row]");
    expect(rows).toHaveLength(4);
    for (const row of Array.from(rows)) {
      expect(row.querySelector("dt")!.className).toContain("text-[13px] min-[1440px]:text-sm");
      expect(row.querySelector("dd")!.className).toMatch(/text-\[14px\].*min-\[1440px\]:text-base/);
    }
  });

  it("never shows the net of a purse, nor of both", () => {
    const { container } = show(ready);
    const text = plain(container);
    expect(text).toContain("+64 375,53 €");
    for (const net of ["30 531,15", "13 128,89", "43 660,04"]) expect(text).not.toContain(net);
  });

  it("keeps the four rows: a side on no site reads 'Dư ở 0 công trình' 0,00 € without a sign (po.md §3)", () => {
    const noPersonalAbove = structuredClone(seed);
    noPersonalAbove.totals.fund_balances.personal_purse.above_zero = { total: "0.00", site_count: 0 };
    show(companyTiles(noPersonalAbove));
    const personal = screen.getByText("Quỹ cá nhân").parentElement as HTMLElement;
    expect(within(personal).getByText("Dư ở 0 công trình")).toBeTruthy();
    expect(within(personal).getByText("0,00 €")).toBeTruthy();
    expect(within(personal).getByText("−15 168,57 €")).toBeTruthy();
    expect(screen.queryByText(/\+0,00/)).toBeNull();
    expect(screen.getAllByText(/^(Dư|Âm) ở/)).toHaveLength(4);
  });

  it("shows no figure while a site is missing", () => {
    const { container } = show({ status: "partial", missing: 1 });
    expect(screen.getByRole("status").textContent).toBe("Chưa đủ số: thiếu 1 công trình");
    expect(container.textContent).not.toMatch(/€/);
  });

  it("gives Không tải được with Thử lại when the answer does not add up", () => {
    const onRetry = vi.fn();
    show({ status: "error" }, onRetry);
    expect(screen.getByRole("alert").textContent).toContain("Không tải được");
    fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("draws grey blocks while loading, never 0,00 €", () => {
    const { container } = show(null);
    expect(container.querySelector('[aria-busy="true"]')).toBeTruthy();
    expect(plain(container)).not.toContain("0,00 €");
  });
});
