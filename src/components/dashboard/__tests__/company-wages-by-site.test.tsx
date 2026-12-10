/**
 * "Lương chưa trả" by site and month on "Tổng quan công ty" (S3-WEB-17,
 * §17.5 item 6, PO W6-16 (2)), as drawn in company-1280: the words, the
 * served figures, "Mở Nhân công", and the states.
 */
import { describe, it, expect } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import vi_messages from "@/messages/vi.json";
import type { CompanyOverviewResponse } from "@/lib/api/company-overview-api";
import { wagesAnswer } from "@/lib/dashboard/__tests__/company-wages-fixture";
import { CompanyWagesBySite } from "../company-wages-by-site";

const plain = (s: string | null | undefined) => (s ?? "").replace(/\s/g, " ");
const answer = wagesAnswer as unknown as CompanyOverviewResponse;

function show(a: CompanyOverviewResponse | null, extra: { laborHref?: string | null } = {}) {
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
    // Nanterre owes nothing: no row. Never the old title "Lương phải trả" (W6-14).
    expect(plain(card.textContent)).not.toContain("Nanterre");
    expect(plain(card.textContent)).not.toMatch(/Lương phải trả/);
  });

  it('lists "Thợ chờ lương nhiều nhất" as served: seven rows as drawn, the counts of the caption, "Xem cả 60 thợ" opens all in place', () => {
    show(answer);
    const list = screen.getByTestId("company-owed-workers");
    expect(Array.from(list.querySelectorAll("th"), (th) => th.textContent)).toEqual(["Thợ chờ lương nhiều nhất", "Tháng", "Còn nợ"]);
    const rows = list.querySelectorAll("tbody tr");
    expect(rows).toHaveLength(7);
    expect(plain(rows[0].textContent)).toBe("Đinh Văn CườngBoulogne – DuplexT11 + T124 202,50 €");
    expect(plain(rows[3].textContent)).toBe("Hoàng Văn SơnBoulogne – Duplex, Nhà 5 – VitryT11 + T123 680,00 €");
    expect(plain(rows[6].textContent)).toBe("Phạm Đức LongNhà 5 – VitryT11 + T123 280,00 €");
    expect(plain(screen.getByTestId("company-owed-workers-caption").textContent)).toBe("7 trên 60 thợ · cùng một thợ ở nhiều công trình được cộng lại.");
    expect(within(list).getByRole("button", { name: "Xem cả 60 thợ" })).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(within(list).getByRole("button", { name: "Xem cả 60 thợ" }));
    expect(within(list).getByRole("button", { name: "Thu gọn" })).toHaveAttribute("aria-expanded", "true");
    const all = list.querySelectorAll("tbody tr");
    expect(all).toHaveLength(60);
    expect(plain(all[59].textContent)).toBe("Thợ 60Montreuil – BoulangerieT12135,00 €");
    expect(plain(screen.getByTestId("company-owed-workers-caption").textContent)).toBe("60 trên 60 thợ · cùng một thợ ở nhiều công trình được cộng lại.");
    fireEvent.click(within(list).getByRole("button", { name: "Thu gọn" }));
    expect(list.querySelectorAll("tbody tr")).toHaveLength(7);
  });

  it("names a month of another year than as_of's with its year, in the tile's form (PO W7-7)", () => {
    // The same served months read on 04/01/2027: November and December are of the year before.
    show({ ...answer, as_of: "2027-01-04" } as CompanyOverviewResponse);
    const card = screen.getByTestId("company-wages-by-site");
    expect(plain(within(card).getByTestId("company-wages-months").textContent)).toBe("Tháng 11/2026 60 810,00 €Tháng 12/2026 37 365,00 €");
    const rows = card.querySelectorAll("[data-wages-site]");
    expect(plain(rows[0].textContent)).toBe("Boulogne – Duplex16 742,50 €Tháng 11/2026: 11 070,00 € · tháng 12/2026: 5 672,50 €");
    const list = within(card).getByTestId("company-owed-workers");
    expect(plain(list.querySelectorAll("tbody tr")[0].textContent)).toBe("Đinh Văn CườngBoulogne – DuplexT11/2026 + T12/20264 202,50 €");
  });

  it('keeps the year only on the month of the year before, beside a month of the year of as_of (PO W7-7: "T12/2025 + T1")', () => {
    // The same answer one month on (12/2026 and 01/2027), read on 04/01/2027: one row holds both forms.
    const moved = JSON.parse(JSON.stringify(answer).replace(/"2026-12"/g, '"2027-01"').replace(/"2026-11"/g, '"2026-12"')) as CompanyOverviewResponse;
    show({ ...moved, as_of: "2027-01-04" });
    const card = screen.getByTestId("company-wages-by-site");
    expect(plain(within(card).getByTestId("company-wages-months").textContent)).toBe("Tháng 12/2026 60 810,00 €Tháng 1 37 365,00 €");
    const rows = card.querySelectorAll("[data-wages-site]");
    expect(plain(rows[0].textContent)).toBe("Boulogne – Duplex16 742,50 €Tháng 12/2026: 11 070,00 € · tháng 1: 5 672,50 €");
    const list = within(card).getByTestId("company-owed-workers");
    expect(plain(list.querySelectorAll("tbody tr")[0].textContent)).toBe("Đinh Văn CườngBoulogne – DuplexT12/2026 + T14 202,50 €");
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

  it("says it could not load when the answer or its list does not add up, with no figure", () => {
    const off = JSON.parse(JSON.stringify(wagesAnswer));
    off.sites[1].labor_unpaid.total = "12017.51";
    show(off);
    const card = screen.getByTestId("company-wages-by-site");
    expect(within(card).getByRole("alert")).toHaveTextContent("Không tải được");
    expect(card.textContent).not.toMatch(/€/);
    // The tiles above carry the page's "Thử lại"; this card offers none of its own.
    expect(within(card).queryByRole("button")).toBeNull();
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
    // No list of part of the sites (PO W7-3).
    expect(screen.queryByTestId("company-owed-workers")).toBeNull();
  });

  it("is absent when nobody is owed (no title without rows)", () => {
    const none = JSON.parse(JSON.stringify(wagesAnswer));
    none.totals.labor_unpaid = { total: "0.00", by_month: [] };
    none.sites = none.sites.map((s: Record<string, unknown>) => ({ ...s, labor_unpaid: { total: "0.00", by_month: [] } }));
    show(none);
    expect(screen.queryByTestId("company-wages-by-site")).toBeNull();
  });
});
