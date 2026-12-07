/**
 * LaborSummary shows each worker's payment note (written on the Payments tab)
 * read-only under the name, in both the single-month and all-history tables.
 */

import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { LaborSummary } from "../labor-summary";
import type { LaborMonthlySummaryResponse, LaborSummaryResponse } from "@/types/labor";

vi.mock("next-intl", () => ({
  useTranslations: (ns?: string) => (key: string) => (ns ? `${ns}.${key}` : key),
  useLocale: () => "en",
}));

const note = (worker_id: string, month: string, text: string) => ({
  id: `${worker_id}-${month}`,
  project_id: "proj-1",
  worker_id,
  month,
  note: text,
  created_by: null,
  created_at: "",
  updated_at: "",
});

vi.mock("@/lib/api/labor", () => ({
  formatEUR: (v: number) => `€${v.toFixed(2)}`,
  fetchLaborPaymentNotes: vi.fn(async () => [
    note("w1", "2026-06", "Paid the rest in cash on the 12th"),
    note("w2", "2026-05", "Other month note"),
  ]),
}));

vi.mock("../labor-export-dialog", () => ({ LaborExportDialog: () => null }));

const row = (worker_id: string, worker_name: string) => ({
  worker_id,
  worker_name,
  days_worked: 5,
  total_cost: 500,
  banked_hours: 0,
  bonus_full_days: 0,
  bonus_half_days: 0,
  bonus_cost: 0,
});

const base = { projectId: "proj-1", workers: [], isLoading: false, onMonthChange: () => {} };

describe("LaborSummary — payment notes", () => {
  it("shows the viewed month's note under the worker, not other months'", async () => {
    const summary: LaborSummaryResponse = {
      rows: [row("w1", "Alice"), row("w2", "Bob")],
      total_days: 10,
      total_cost: 1000,
      total_banked_hours: 0,
      total_bonus_days: 0,
      total_bonus_cost: 0,
    };
    render(<LaborSummary {...base} summary={summary} monthlySummary={null} month="2026-06" />);
    expect(await screen.findByText("Paid the rest in cash on the 12th")).toBeTruthy();
    expect(screen.queryByText("Other month note")).toBeNull();
  });

  it("shows notes on the per-worker sub-rows in all-history mode", async () => {
    const monthly: LaborMonthlySummaryResponse = {
      rows: [
        {
          year: 2026,
          month: 6,
          total_days: 5,
          total_cost: 500,
          workers: [{ worker_id: "w1", worker_name: "Alice", days_worked: 5, total_cost: 500 }],
        },
      ],
    } as unknown as LaborMonthlySummaryResponse;
    render(<LaborSummary {...base} summary={null} monthlySummary={monthly} month="" />);
    expect(await screen.findByTestId("summary-payment-note-2026-06-w1")).toBeTruthy();
  });
});
