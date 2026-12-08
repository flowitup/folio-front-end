/**
 * The ink hero of "Tổng quan công ty" (S3-WEB-17): server strings only.
 * Figures are the 08/12/2026 seed of design/company-overview/.
 */
import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import vi_messages from "@/messages/vi.json";
import fr_messages from "@/messages/fr.json";
import type { CompanyTiles, CompanyTilesModel } from "@/lib/dashboard/company-overview";
import { CompanyHero } from "../company-hero";

const hero: CompanyTiles["hero"] = {
  remaining: { text: "451572.99", cents: 45157299 },
  spent: { text: "609427.01", cents: 60942701 },
  budget: { text: "1061000.00", cents: 106100000 },
  usedPct: 57.44,
  sites: 9,
  personal: { text: "20511.41", cents: 2051141 },
  personalSites: 8,
};
/** Text with every kind of space as " " (the € format uses no-break spaces). */
const plain = (el: Element | null) => (el?.textContent ?? "").replace(/\s/g, " ");
const ready = (h: CompanyTiles["hero"] = hero) => ({ status: "ready", tiles: { hero: h } as CompanyTiles }) as CompanyTilesModel;

function show(
  model: CompanyTilesModel | null,
  props: { personalHref?: string; onRetry?: () => void } = {},
  locale: "vi" | "fr" = "vi",
) {
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === "vi" ? vi_messages : fr_messages}>
      <CompanyHero model={model} {...props} />
    </NextIntlClientProvider>,
  );
}

describe("CompanyHero", () => {
  it("prints the server's remaining, spent and budget with the percent of formatPercent", () => {
    const { container } = show(ready());
    expect(screen.getByRole("heading", { name: "Còn lại để chi · 9 công trình" })).toBeTruthy();
    expect(plain(container.querySelector("p"))).toBe("451 572,99 €");
    const text = plain(container);
    expect(text).toContain("Đã chi 609 427,01 € trên 1 061 000,00 € ngân sách · 57 % · mỗi vạch = 10 %");
    expect(screen.getByRole("img", { name: /Đã dùng 57.% ngân sách/ })).toBeTruthy();
  });

  it("shows today's personal tile figure and links it when the page gives a target", () => {
    show(ready(), { personalHref: "/vi/projects?personal=1" });
    const link = screen.getByRole("link");
    expect(link.getAttribute("href")).toBe("/vi/projects?personal=1");
    expect(plain(link)).toBe("Chi bằng tiền cá nhân20 511,41 €8 công trình");
  });

  it("draws an over-spent company in the negative colour, the tape full, the minus of the formatter", () => {
    const over = {
      ...hero,
      remaining: { text: "-1500.00", cents: -150000 },
      spent: { text: "2500.00", cents: 250000 },
      budget: { text: "1000.00", cents: 100000 },
      usedPct: 250,
    };
    const { container } = show(ready(over));
    expect(plain(container.querySelector("p"))).toBe("−1 500,00 €");
    const fill = container.querySelector('[role="img"] > div') as HTMLElement;
    expect(fill.style.width).toBe("100%");
    expect(fill.style.background).toContain("--hero-negative");
  });

  it("writes French with chantiers and the no-break space before %", () => {
    const { container } = show(ready(), {}, "fr");
    expect(screen.getByRole("heading", { name: "Reste à dépenser · 9 chantiers" })).toBeTruthy();
    expect(plain(container)).toContain("Dépensé 609 427,01 € sur 1 061 000,00 € de budget · 57 % · un trait = 10 %");
    expect(container.textContent).toContain("57 %");
    expect(container.textContent).not.toMatch(/société/i);
  });

  it("shows no figure while a site is missing", () => {
    const { container } = show({ status: "partial", missing: 2 });
    expect(screen.getByRole("status").textContent).toBe("Chưa đủ số: thiếu 2 công trình");
    expect(container.textContent).not.toMatch(/€/);
  });

  it("offers Thử lại when the answer cannot be read", () => {
    const onRetry = vi.fn();
    show({ status: "error" }, { onRetry });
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
