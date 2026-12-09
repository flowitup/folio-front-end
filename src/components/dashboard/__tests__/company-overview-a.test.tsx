/**
 * S3-WEB-17 option A, the page top: roles (manager: "Bạn không xem được trang
 * này" + "Về Tổng quan công trình", never an empty table) and states (offline,
 * error, ready) from one answer of `GET /companies/<id>/overview`.
 */
import { afterEach, describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import vi_messages from "@/messages/vi.json";
import { CompanyOverviewA } from "../company-overview-a";

const getCompanyOverview = vi.fn();
vi.mock("@/lib/api/company-overview-api", () => ({
  getCompanyOverview: (...args: unknown[]) => getCompanyOverview(...args),
}));

const totals = {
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
};
const zero = { count: 0, total: "0.00" };
/** Nine plain rows: the table checks its rows against the server's n (totals.budget.site_count). */
const sites = Array.from({ length: 9 }, (_, i) => ({
  id: `s-${i}`,
  name: `Site ${i}`,
  status: "ok",
  budget: { remaining: "1000.00", spent: "1000.00", total: "2000.00", used_pct: 50 },
  labor_unpaid: { total: "0.00", by_month: [] },
  client_owed: { all: zero, not_due: zero, overdue: { count: 0, max_days: null, total: "0.00" } },
  refunds: { company_owes: zero, bank_owes: zero },
  purses: { company: "0.00", personal: "0.00" },
  personal_spent: "0.00",
}));
const answer = { company_id: "c-1", as_of: "2026-12-08", site_count: 9, failed_sites: [], totals, sites };

const plain = (s: string | null | undefined) => (s ?? "").replace(/\s/g, " ");

function show(canView = true) {
  return render(
    <NextIntlClientProvider locale="vi" messages={vi_messages}>
      <CompanyOverviewA
        companyId="c-1"
        canView={canView}
        siteOverviewHref="/vi/dashboard"
        siteHref={(id) => `/vi/projects/${id}`}
      />
    </NextIntlClientProvider>,
  );
}

function setOnline(value: boolean) {
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => value });
}

afterEach(() => {
  getCompanyOverview.mockReset();
  setOnline(true);
});

describe("CompanyOverviewA", () => {
  it("manager: 'Bạn không xem được trang này' and 'Về Tổng quan công trình', no request, never an empty table", () => {
    const { container } = show(false);
    expect(screen.getByText("Bạn không xem được trang này")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Về Tổng quan công trình" })).toHaveAttribute("href", "/vi/dashboard");
    expect(getCompanyOverview).not.toHaveBeenCalled();
    expect(container.querySelector("table")).toBeNull();
    expect(container.textContent).not.toMatch(/€/);
  });

  it("offline: 'Không tải được vì mất mạng' with 'Thử lại', no figure; 'Thử lại' asks again", async () => {
    setOnline(false);
    getCompanyOverview.mockRejectedValueOnce(new TypeError("Failed to fetch")).mockResolvedValueOnce(answer);
    const { container } = show();
    const alert = await screen.findByRole("alert");
    expect(plain(alert.textContent)).toBe("Không tải được vì mất mạngThử lại");
    expect(container.textContent).not.toMatch(/€/);
    setOnline(true);
    fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    expect(getCompanyOverview).toHaveBeenCalledTimes(2);
    expect(await screen.findByTestId("company-overview-a")).toBeInTheDocument();
  });

  it("an error while online: 'Không tải được' with 'Thử lại', never a guessed figure", async () => {
    getCompanyOverview.mockRejectedValueOnce(new Error("500"));
    const { container } = show();
    const alert = await screen.findByRole("alert");
    expect(plain(alert.textContent)).toBe("Không tải đượcThử lại");
    expect(container.textContent).not.toMatch(/€/);
  });

  it("the company administrator gets the hero, the tiles and the table from one answer", async () => {
    getCompanyOverview.mockResolvedValueOnce(answer);
    const { container } = show();
    await screen.findByTestId("company-overview-a");
    expect(getCompanyOverview).toHaveBeenCalledWith("c-1");
    expect(plain(container.textContent)).toContain("451 572,99 €");
    const table = container.querySelector('[data-testid="company-sites"]') as HTMLElement;
    expect(table.querySelectorAll("tbody tr")).toHaveLength(9);
    expect(plain(table.querySelector("[data-total] th")?.textContent)).toBe("9 công trình");
    // D1 company-1024: the four tiles in two columns from 1024, one row of four from 1280.
    const tilesGrid = screen.getByTestId("company-tiles");
    expect(tilesGrid.children).toHaveLength(4);
    expect(tilesGrid.className.split(" ")).toEqual(expect.arrayContaining(["lg:grid-cols-2", "xl:grid-cols-[1.25fr_1fr_1.05fr_1.5fr]"]));
    expect(tilesGrid.className).not.toMatch(/(?:^|\s)lg:grid-cols-\[/);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("the two 'chờ hoàn' rows open the refundable list on their own channel, and the answer reaches the page once", async () => {
    getCompanyOverview.mockResolvedValueOnce(answer);
    const onAnswer = vi.fn();
    render(
      <NextIntlClientProvider locale="vi" messages={vi_messages}>
        <CompanyOverviewA
          companyId="c-1"
          canView
          siteOverviewHref="/vi/dashboard"
          siteHref={(id) => `/vi/projects/${id}`}
          refundHref={(channel) => `/vi/billing/refundable-invoices?channel=${channel}`}
          onAnswer={onAnswer}
        />
      </NextIntlClientProvider>,
    );
    await screen.findByTestId("company-overview-a");
    const company = document.querySelector('[data-refund="company"] a');
    const bank = document.querySelector('[data-refund="bank"] a');
    expect(company).toHaveAttribute("href", "/vi/billing/refundable-invoices?channel=company");
    expect(bank).toHaveAttribute("href", "/vi/billing/refundable-invoices?channel=bank");
    // Two rows, never one sum: each link names its own row.
    expect(plain(company?.textContent)).toContain("12 368,91 €");
    expect(plain(bank?.textContent)).toContain("12 029,19 €");
    await vi.waitFor(() => expect(onAnswer).toHaveBeenLastCalledWith(answer, false));
    expect(getCompanyOverview).toHaveBeenCalledTimes(1);
  });
});
