/**
 * J1-003 (company charts): when no project's expenses could be loaded, the
 * spend chart shows "—" and an error with "Thử lại", never "0 €"; "Thử lại"
 * loads them again. One project failing out of two keeps today's partial line.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within, fireEvent, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import viMessages from "@/messages/vi.json";
import type { Project } from "@/types/project";
import { CompanyCharts } from "../company-charts";

vi.mock("@/lib/api/invoice-api", () => ({
  fetchInvoicesWithMeta: vi.fn(),
}));
vi.mock("@/lib/utils/paris-day", () => ({ parisDayKey: () => "2026-12-08" }));

import { fetchInvoicesWithMeta } from "@/lib/api/invoice-api";

const mockFetch = vi.mocked(fetchInvoicesWithMeta);
const PROJECTS = [
  { id: "p-1", name: "Nhà 5 – Vitry" },
  { id: "p-2", name: "Ivry" },
] as unknown as Project[];

function renderCharts() {
  return render(
    <NextIntlClientProvider locale="vi" messages={viMessages}>
      <CompanyCharts projects={PROJECTS} laborInputs={[]} cards={[]} />
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  mockFetch.mockReset();
});

describe("CompanyCharts — expenses failed to load (J1-003)", () => {
  it("says so with Thử lại instead of drawing 0 €, and loads again", async () => {
    mockFetch.mockRejectedValue(new Error("offline"));
    renderCharts();
    const error = await screen.findByTestId("company-spend-error");
    expect(error.textContent).toContain("Không tải được danh sách chi phí.");
    const minis = screen.getByTestId("overview-type-minis");
    expect(minis.textContent).not.toMatch(/(^|\D)0\s?€/);
    expect(minis.textContent).toContain("—");

    mockFetch.mockResolvedValue({ invoices: [] } as never);
    fireEvent.click(within(error).getByRole("button", { name: "Thử lại" }));
    await waitFor(() => expect(screen.queryByTestId("company-spend-error")).not.toBeInTheDocument());
    // Two projects at first, two again after "Thử lại".
    expect(mockFetch).toHaveBeenCalledTimes(4);
  });

  it("keeps the partial line when only one project failed", async () => {
    mockFetch.mockImplementation((id: string) =>
      id === "p-1" ? Promise.reject(new Error("offline")) : (Promise.resolve({ invoices: [] }) as never),
    );
    renderCharts();
    // The words package may rename "dự án"; the count is what matters here.
    expect(await screen.findByText(/^Không tải được chi phí của 1 /)).toBeInTheDocument();
    expect(screen.queryByTestId("company-spend-error")).not.toBeInTheDocument();
  });
});
