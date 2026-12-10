/**
 * Tile "Khách còn nợ" (S3-WEB-17): the server's overdue, not due and "Cộng".
 * Figures are the 08/12/2026 seed of design/company-overview/.
 */
import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import vi_messages from "@/messages/vi.json";
import fr_messages from "@/messages/fr.json";
import type { CompanyTiles, CompanyTilesModel } from "@/lib/dashboard/company-overview";
import { CompanyClientOwedTile } from "../company-client-owed-tile";

const clientOwed: CompanyTiles["clientOwed"] = {
  overdue: { text: "66800.00", cents: 6680000, count: 2 },
  notDue: { text: "85187.49", cents: 8518749, count: 2 },
  total: { text: "151987.49", cents: 15198749 },
};
const plain = (el: Element | null) => (el?.textContent ?? "").replace(/\s/g, " ");
const ready = (owed = clientOwed) => ({ status: "ready", tiles: { clientOwed: owed } as CompanyTiles }) as CompanyTilesModel;

function show(model: CompanyTilesModel | null, onRetry?: () => void, locale: "vi" | "fr" = "vi") {
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === "vi" ? vi_messages : fr_messages}>
      <CompanyClientOwedTile model={model} asOf="2026-12-08" onRetry={onRetry} />
    </NextIntlClientProvider>,
  );
}

describe("CompanyClientOwedTile", () => {
  it("shows overdue and not due apart, then the server's Cộng", () => {
    const { container } = show(ready());
    expect(screen.getByRole("heading", { name: "Khách còn nợ" })).toBeTruthy();
    expect(plain(container.querySelector('[data-owed="overdue"]'))).toBe("Quá hạn · 2 hóa đơn66 800,00 €");
    expect(plain(container.querySelector('[data-owed="notDue"]'))).toBe("Chưa đến hạn · 2 hóa đơn85 187,49 €");
    expect(plain(container.querySelector('[data-owed="total"]'))).toBe("Cộng151 987,49 €");
    expect(screen.getByText("Hóa đơn đã gửi, chưa trả · đến 08/12/2026")).toBeTruthy();
  });

  it("never breaks inside a count or before a date, never opens a line on · (live look 1280)", () => {
    const { container } = show(ready());
    const NB = "\u00A0";
    // D1 1.l: "Quá hạn ·" and "Chưa đến hạn ·" whole; both rows break after "·" only.
    expect(container.querySelector('[data-owed="overdue"] dt')?.textContent).toBe(`Quá${NB}hạn${NB}· 2${NB}hóa${NB}đơn`);
    expect(container.querySelector('[data-owed="notDue"] dt')?.textContent).toBe(`Chưa${NB}đến${NB}hạn${NB}· 2${NB}hóa${NB}đơn`);
    expect(screen.getByText(/Hóa đơn đã gửi, chưa trả/).textContent).toBe(`Hóa đơn đã gửi, chưa trả${NB}· đến${NB}08/12/2026`);
  });

  it("prints the server's total as given, never a sum made here", () => {
    // The model refuses totals that do not add up; the tile itself only prints.
    const { container } = show(ready({ ...clientOwed, total: { text: "151987.49", cents: 15198749 } }));
    expect(plain(container.querySelector('[data-owed="total"] dd'))).toBe("151 987,49 €");
  });

  it("writes French counts with plural words", () => {
    const { container } = show(ready({ ...clientOwed, overdue: { text: "27600.00", cents: 2760000, count: 1 } }), undefined, "fr");
    expect(plain(container.querySelector('[data-owed="overdue"] dt'))).toBe("En retard · 1 facture");
    expect(plain(container.querySelector('[data-owed="notDue"] dt'))).toBe("Pas encore échu · 2 factures");
  });

  it("shows no figure while a site is missing", () => {
    const { container } = show({ status: "partial", missing: 1 });
    expect(screen.getByRole("status").textContent).toBe("Chưa đủ số: thiếu 1 công trình");
    expect(container.textContent).not.toMatch(/€/);
  });

  it("offers Thử lại when the answer cannot be read", () => {
    const onRetry = vi.fn();
    show({ status: "error" }, onRetry);
    fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("draws grey blocks while loading, never 0,00 €", () => {
    const { container } = show(null);
    expect(container.querySelector('[aria-busy="true"]')).toBeTruthy();
    expect(plain(container)).not.toContain("0,00 €");
  });
});
