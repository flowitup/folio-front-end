/**
 * Tile "Chờ hoàn tiền" (S3-WEB-17): two rows from the company route, never
 * added together. Figures are the 08/12/2026 seed of design/company-overview/.
 */
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import vi_messages from "@/messages/vi.json";
import type { CompanyTiles, CompanyTilesModel } from "@/lib/dashboard/company-overview";
import { CompanyRefundsTile } from "../company-refunds-tile";

const refunds: CompanyTiles["refunds"] = {
  company: { text: "12368.91", cents: 1236891, count: 20, sites: 8 },
  bank: { text: "12029.19", cents: 1202919, count: 22, sites: 7 },
};
/** Text with every kind of space as " " (the € format uses no-break spaces). */
const plain = (el: HTMLElement) => (el.textContent ?? "").replace(/\s/g, " ");

const ready = { status: "ready", tiles: { refunds } as CompanyTiles } as CompanyTilesModel;

function show(model: CompanyTilesModel | null, hrefs: { companyHref?: string; bankHref?: string } = {}) {
  return render(
    <NextIntlClientProvider locale="vi" messages={vi_messages}>
      <CompanyRefundsTile model={model} asOf="2026-12-08" {...hrefs} />
    </NextIntlClientProvider>,
  );
}

describe("CompanyRefundsTile", () => {
  it("shows the two rows apart with their counts", () => {
    show(ready);
    expect(screen.getByRole("heading", { name: "Chờ hoàn tiền" })).toBeTruthy();
    expect(screen.getByText("Chờ công ty hoàn")).toBeTruthy();
    expect(screen.getByText("20 khoản · 8 công trình")).toBeTruthy();
    expect(screen.getByText("12 368,91 €")).toBeTruthy();
    expect(screen.getByText("Chờ ngân hàng hoàn")).toBeTruthy();
    expect(screen.getByText("22 khoản · 7 công trình")).toBeTruthy();
    expect(screen.getByText("12 029,19 €")).toBeTruthy();
    expect(screen.getByText("Mỗi dòng mở danh sách của nó · đến 08/12/2026")).toBeTruthy();
  });

  it("never adds the two together", () => {
    const { container } = show(ready);
    expect(plain(container)).toContain("12 368,91 €");
    expect(plain(container)).not.toContain("24 398,10");
    expect(screen.queryByText(/^Cộng/)).toBeNull();
  });

  it("makes each row a link to its own list when given", () => {
    show(ready, { companyHref: "/vi/billing/refundable?by=company", bankHref: "/vi/billing/refundable?by=bank" });
    const links = screen.getAllByRole("link");
    expect(links.map((a) => a.getAttribute("href"))).toEqual([
      "/vi/billing/refundable?by=company",
      "/vi/billing/refundable?by=bank",
    ]);
    expect(plain(links[0])).toContain("12 368,91 €");
    // As drawn: each linked row ends with its chevron, hidden from the reader.
    for (const a of links) expect(a.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
  });

  it("shows no figure while a site is missing", () => {
    const { container } = show({ status: "partial", missing: 1 });
    expect(screen.getByRole("status").textContent).toBe("Chưa đủ số: thiếu 1 công trình");
    expect(container.textContent).not.toMatch(/€/);
  });

  it("draws grey blocks while loading, never 0,00 €", () => {
    const { container } = show(null);
    expect(container.querySelector('[aria-busy="true"]')).toBeTruthy();
    expect(plain(container)).not.toContain("0,00 €");
  });
});
