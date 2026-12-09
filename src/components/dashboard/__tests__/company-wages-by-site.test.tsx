/**
 * "Lương chưa trả" by site and month on "Tổng quan công ty" (S3-WEB-17,
 * §17.5 item 6, PO W6-16 (2)), as drawn in company-1280: the words, the
 * served figures, "Mở Nhân công", and the states.
 */
import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import vi_messages from "@/messages/vi.json";
import type { CompanyOverviewResponse } from "@/lib/api/company-overview-api";
import { wagesAnswer } from "@/lib/dashboard/__tests__/company-wages-fixture";
import { CompanyWagesBySite } from "../company-wages-by-site";

const plain = (s: string | null | undefined) => (s ?? "").replace(/\s/g, " ");
const answer = wagesAnswer as unknown as CompanyOverviewResponse;

function show(a: CompanyOverviewResponse | null, extra: { laborHref?: string | null; onRetry?: () => void } = {}) {
  return render(
    <NextIntlClientProvider locale="vi" messages={vi_messages}>
      <CompanyWagesBySite answer={a} {...extra} />
    </NextIntlClientProvider>,
  );
}

describe("CompanyWagesBySite", () => {
  it("shows the drawn card: months, then the sites largest first with each month", () => {
    show(answer, { laborHref: "/vi/projects/fontenay/labor" });
    const card = screen.getByTestId("company-wages-by-site");
    expect(within(card).getByRole("heading", { name: "Lương chưa trả" })).toBeInTheDocument();
    expect(plain(card.textContent)).toContain("Đơn vị: euro · theo công trình và tháng · đến 09/12/2026");
    expect(within(card).getByRole("link", { name: "Mở Nhân công" })).toHaveAttribute("href", "/vi/projects/fontenay/labor");
    const months = within(card).getByTestId("company-wages-months");
    expect(plain(months.textContent)).toBe("Tháng 11 60 810,00 €Tháng 12 37 365,00 €");
    const rows = card.querySelectorAll("[data-wages-site]");
    expect(Array.from(rows, (r) => r.getAttribute("data-wages-site"))).toEqual([
      "boulogne",
      "montreuil",
      "saintmaur",
      "vitry",
      "vincennes",
      "ivry",
      "fontenay",
      "creteil",
    ]);
    expect(plain(rows[0].textContent)).toBe("Boulogne – Duplex16 742,50 €Tháng 11: 11 070,00 € · tháng 12: 5 672,50 €");
    expect(plain(rows[7].textContent)).toBe("41 avenue du Général Leclerc, 94000 Créteil2 067,50 €Tháng 11: 2 067,50 € · tháng 12: 0,00 €");
    // The bar draws shares of the largest row; the first fills it.
    const firstBar = rows[0].querySelectorAll("i");
    const widths = Array.from(firstBar, (i) => parseFloat((i as HTMLElement).style.width));
    expect(widths[0] + widths[1]).toBeCloseTo(100, 5);
    // Nanterre owes nothing: no row. No browser-made list, caption or "Xem cả" here (W6-16 (1)).
    expect(plain(card.textContent)).not.toContain("Nanterre");
    expect(plain(card.textContent)).not.toMatch(/Xem cả|trên \d+ thợ|Lương phải trả/);
  });

  it("has no link when the page gives no Nhân công target", () => {
    show(answer, { laborHref: null });
    expect(screen.queryByRole("link", { name: "Mở Nhân công" })).toBeNull();
  });

  it("is grey blocks while the answer loads, with no figure", () => {
    show(null);
    const card = screen.getByTestId("company-wages-by-site");
    expect(card).toHaveAttribute("aria-busy", "true");
    expect(card.textContent).not.toMatch(/€/);
  });

  it("says it could not load when the answer does not add up, and offers Thử lại", () => {
    const onRetry = vi.fn();
    const off = JSON.parse(JSON.stringify(wagesAnswer));
    off.sites[1].labor_unpaid.total = "12017.51";
    show(off, { onRetry });
    const card = screen.getByTestId("company-wages-by-site");
    expect(within(card).getByRole("alert")).toHaveTextContent("Không tải được");
    expect(card.textContent).not.toMatch(/€/);
    fireEvent.click(within(card).getByRole("button", { name: "Thử lại" }));
    expect(onRetry).toHaveBeenCalled();
  });

  it("names a missing site's count and shows no company month while it is missing", () => {
    const partial = JSON.parse(JSON.stringify(wagesAnswer));
    partial.failed_sites = [{ id: "vitry", name: "Nhà 5 – Vitry" }];
    partial.totals = null;
    partial.sites = partial.sites.map((s: { id: string }) => (s.id === "vitry" ? { id: "vitry", name: "Nhà 5 – Vitry", status: "failed", labor_unpaid: null } : s));
    show(partial);
    expect(screen.getByTestId("company-wages-partial")).toHaveTextContent("Chưa đủ số: thiếu 1 công trình");
    expect(screen.queryByTestId("company-wages-months")).toBeNull();
    expect(screen.getByTestId("company-wages-by-site").querySelectorAll("[data-wages-site]")).toHaveLength(7);
  });

  it("is absent when nobody is owed (no title without rows)", () => {
    const none = JSON.parse(JSON.stringify(wagesAnswer));
    none.totals.labor_unpaid = { total: "0.00", by_month: [] };
    none.sites = none.sites.map((s: Record<string, unknown>) => ({ ...s, labor_unpaid: { total: "0.00", by_month: [] } }));
    show(none);
    expect(screen.queryByTestId("company-wages-by-site")).toBeNull();
  });
});
