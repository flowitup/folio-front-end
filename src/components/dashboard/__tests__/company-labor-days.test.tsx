/**
 * "Nhân công theo công trường": each worker, the sites and the days of the
 * month; the month arrows ask the next month. The clock is never read: the
 * first month is a prop.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import vi_messages from "@/messages/vi.json";
import { CompanyLaborDays, dayLabel, shiftMonth } from "../company-labor-days";
import * as api from "@/lib/api/company-overview-api";

const answer = (month: string, people: api.CompanyLaborDaysResponse["people"]): api.CompanyLaborDaysResponse => ({
  company_id: "c1",
  month,
  start: `${month}-01`,
  end: `${month}-28`,
  people,
});

const minh = {
  key: "p1",
  name: "Minh",
  day_count: 3,
  sites: [
    { site_id: "s1", site_name: "Nhà 13", day_count: 2, days: [{ date: "2026-11-03", shift: "full", supplement_hours: 0 }, { date: "2026-11-04", shift: "half", supplement_hours: 0 }] },
    { site_id: "s2", site_name: "Nhà số 1", day_count: 1, days: [{ date: "2026-11-05", shift: "overtime", supplement_hours: 0 }] },
  ],
};

const show = () =>
  render(
    <NextIntlClientProvider locale="vi" messages={vi_messages}>
      <CompanyLaborDays companyId="c1" initialMonth="2026-11" />
    </NextIntlClientProvider>,
  );

describe("CompanyLaborDays", () => {
  beforeEach(() => vi.restoreAllMocks());

  it("helpers: month shift across the year and the day marks", () => {
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(dayLabel({ date: "2026-11-04", shift: "half", supplement_hours: 0 })).toBe("4½");
    expect(dayLabel({ date: "2026-11-05", shift: "overtime", supplement_hours: 0 })).toBe("5+");
    expect(dayLabel({ date: "2026-11-03", shift: "full", supplement_hours: 0 })).toBe("3");
  });

  it("shows each worker with the sites and days, and asks the next month on the arrow", async () => {
    const get = vi.spyOn(api, "getCompanyLaborDays").mockImplementation(async (_c, month) => answer(month, month === "2026-11" ? [minh] : []));
    show();
    await waitFor(() => expect(screen.getByText("Minh")).toBeTruthy());
    expect(screen.getByText("Nhà 13")).toBeTruthy();
    expect(screen.getByText(/3, 4½/)).toBeTruthy();
    expect(screen.getByText(/^5\+/)).toBeTruthy();
    expect(get).toHaveBeenCalledWith("c1", "2026-11");
    fireEvent.click(screen.getByRole("button", { name: "Tháng sau" }));
    await waitFor(() => expect(screen.getByTestId("company-labor-days-empty").textContent).toBe("Tháng 12/2026 chưa có ngày công nào."));
    expect(get).toHaveBeenLastCalledWith("c1", "2026-12");
  });

  it("says so when the days cannot be loaded", async () => {
    vi.spyOn(api, "getCompanyLaborDays").mockRejectedValue(new Error("boom"));
    show();
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("Không tải được ngày công. Thử lại sau."));
  });
});
