/**
 * "Công & lương 6 tháng" prints day counts with the grouping of the euro
 * amounts on the same card (J1-020, D1-028): "1 039,5 công" next to
 * "158 400 €", not the vi-VN "1.039,5 công". Values and precision unchanged.
 */

import { describe, it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import viMessages from "@/messages/vi.json";
import enMessages from "@/messages/en.json";
import type { ProjectLaborInput } from "@/lib/projects/company-labor";
import { fmtEUR } from "@/lib/projects/budget-display";
import { CompanyCharts, formatCardDays } from "../company-charts";

vi.mock("@/lib/api/invoice-api", () => ({
  fetchInvoicesWithMeta: vi.fn().mockResolvedValue({ invoices: [] }),
}));
vi.mock("@/lib/utils/paris-day", () => ({ parisDayKey: () => "2026-12-08" }));

/** The thousands separator a formatted number uses ("1 039,5" → U+202F). */
const groupSep = (s: string) => /\d(\D)\d{3}(?:\D|$)/.exec(s)?.[1];

function laborInput(days: number, cost: number): ProjectLaborInput {
  return {
    projectId: "p-1",
    projectName: "Nhà 5 – Vitry",
    monthly: {
      rows: [
        {
          year: 2026,
          month: 11,
          total_days: days,
          total_cost: cost,
          workers: [{ worker_id: "w", worker_name: "Thụ", days_worked: days, total_cost: cost }],
        },
      ],
    },
    payments: { months: [] },
  } as unknown as ProjectLaborInput;
}

function renderChart(locale: "vi" | "en") {
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === "vi" ? viMessages : enMessages}>
      <CompanyCharts projects={[]} laborInputs={[laborInput(1039.5, 158400)]} cards={[]} />
    </NextIntlClientProvider>,
  );
}

describe("company labor chart — day counts", () => {
  it("groups thousands like the money on the card, keeps the decimals", () => {
    expect(formatCardDays(1039.5)).toBe("1 039,5");
    expect(formatCardDays(3265.25)).toBe("3 265,25");
    expect(formatCardDays(969)).toBe("969");
    expect(groupSep(formatCardDays(1039.5))).toBe(groupSep(fmtEUR(1061000)));
  });

  it("vi: the month label and the total read '1 039,5 công', with the money's separator", () => {
    renderChart("vi");
    const chart = screen.getByTestId("company-labor-chart");
    const month = within(chart).getByTestId("company-labor-month-2026-11");
    const dayLabel = within(month).getByText(/công$/).textContent!;
    expect(dayLabel).toBe("1 039,5 công");
    // Raw text: toHaveTextContent would fold the narrow no-break space into a space.
    expect(within(chart).getByText(/^Tổng /).textContent).toBe("Tổng 1 039,5 công");

    const tip = month.querySelector("[data-tip]")!.getAttribute("data-tip")!;
    expect(tip).toContain(fmtEUR(158400));
    expect(groupSep(dayLabel)).toBe(groupSep(fmtEUR(158400)));
    expect(dayLabel).not.toContain(".");
  });

  it("en: same grouping as the euro amounts, which are French-formatted in every language", () => {
    renderChart("en");
    const month = within(screen.getByTestId("company-labor-chart")).getByTestId("company-labor-month-2026-11");
    expect(within(month).getByText(/days$/).textContent).toBe("1 039,5 days");
  });
});
