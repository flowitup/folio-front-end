/**
 * J2-021: the "Chấm công" tile shows the worker's whole name. A narrow tile
 * (two per row at 390 px) wraps the name onto a second line instead of
 * cutting it as "Nguyễn Vă…". jsdom does not lay out, so the test checks the
 * classes that decide it: no truncation, wrapping allowed.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import viMessages from "@/messages/vi.json";
import { WorkerTile } from "../worker-tile";
import type { Worker } from "@/types/labor";

const WORKER = {
  id: "w-1",
  project_id: "p-1",
  name: "Nguyễn Văn Hùng",
  phone: null,
  daily_rate: 100,
  is_active: true,
  created_at: "2026-01-01T00:00:00Z",
} as Worker;

function renderTile(worker: Worker) {
  return render(
    <NextIntlClientProvider locale="vi" messages={viMessages}>
      <WorkerTile worker={worker} checked={false} shiftType="full" onToggle={vi.fn()} onShiftChange={vi.fn()} />
    </NextIntlClientProvider>
  );
}

describe("WorkerTile name (J2-021)", () => {
  it("shows the whole name and lets it wrap, never cut with an ellipsis", () => {
    renderTile(WORKER);
    const name = screen.getByTestId("worker-tile-name-w-1");
    expect(name.textContent).toBe("Nguyễn Văn Hùng");
    expect(name.className).not.toMatch(/\btruncate\b|text-ellipsis|whitespace-nowrap|line-clamp/);
    expect(name.className).toContain("[overflow-wrap:anywhere]");
    expect(name.className).toContain("min-w-0");
  });

  it("uses the person's name when the worker is linked to one, whole", () => {
    renderTile({ ...WORKER, person_name: "Đỗ Thanh Tùng Lâm" } as Worker);
    expect(screen.getByTestId("worker-tile-name-w-1").textContent).toBe("Đỗ Thanh Tùng Lâm");
    // The tile's button is named by the whole name too (the initials are hidden).
    expect(screen.getByRole("button", { name: /Đỗ Thanh Tùng Lâm/ })).toBeDefined();
  });
});
