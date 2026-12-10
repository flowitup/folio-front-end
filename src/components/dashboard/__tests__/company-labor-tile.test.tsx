/**
 * Tile "Lương chưa trả" (S3-WEB-17): one row per month, then "Cộng"; no
 * total while a site is missing. Figures are the 08/12/2026 seed of
 * design/company-overview/.
 */
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import vi_messages from "@/messages/vi.json";
import type { CompanyTiles, CompanyTilesModel } from "@/lib/dashboard/company-overview";
import { CompanyLaborTile } from "../company-labor-tile";

/** Text with every kind of space as " " (the € format uses no-break spaces). */
const plain = (el: HTMLElement) => (el.textContent ?? "").replace(/\s/g, " ");

const labor: CompanyTiles["labor"] = {
  months: [
    { month: "2026-11", amount: { text: "60810.00", cents: 6081000 } },
    { month: "2026-12", amount: { text: "37365.00", cents: 3736500 } },
  ],
  total: { text: "98175.00", cents: 9817500 },
};
const ready = { status: "ready", tiles: { labor } as CompanyTiles } as CompanyTilesModel;

function show(model: CompanyTilesModel | null) {
  return render(
    <NextIntlClientProvider locale="vi" messages={vi_messages}>
      <CompanyLaborTile model={model} asOf="2026-12-08" />
    </NextIntlClientProvider>,
  );
}

describe("CompanyLaborTile", () => {
  it("shows each month, the month to date, then Cộng", () => {
    show(ready);
    expect(screen.getByRole("heading", { name: "Lương chưa trả" })).toBeTruthy();
    expect(screen.getByText("11/2026")).toBeTruthy();
    expect(screen.getByText("60 810,00 €")).toBeTruthy();
    expect(screen.getByText("12/2026 · đến 08/12/2026")).toBeTruthy();
    expect(screen.getByText("37 365,00 €")).toBeTruthy();
    expect(screen.getByText("Cộng")).toBeTruthy();
    expect(screen.getByText("98 175,00 €")).toBeTruthy();
    expect(screen.getByText("Mỗi thợ, mỗi tháng tính riêng · đến 08/12/2026")).toBeTruthy();
  });

  it("shows no total while a site is missing", () => {
    const { container } = show({ status: "partial", missing: 1 });
    expect(screen.getByRole("status").textContent).toBe("Chưa đủ số: thiếu 1 công trình");
    expect(plain(container)).not.toMatch(/€/);
    expect(screen.queryByText("Cộng")).toBeNull();
  });

  it("draws grey blocks while loading, never 0,00 €", () => {
    const { container } = show(null);
    expect(container.querySelector('[aria-busy="true"]')).toBeTruthy();
    expect(plain(container)).not.toContain("0,00 €");
  });
});
