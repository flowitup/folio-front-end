/**
 * J2-021: the "Chấm công" tile shows the worker's whole name. A narrow tile
 * (two per row at 390 px) wraps the name onto a second line instead of
 * cutting it as "Nguyễn Vă…". jsdom does not lay out, so the test checks the
 * classes that decide it: no truncation, wrapping allowed.
 * J1-014: the tile's colour is a dot (no 10 px white initials on a bright fill).
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import viMessages from "@/messages/vi.json";
import { WorkerTile } from "../worker-tile";
import { personColor } from "@/lib/utils/person-color";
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

describe("WorkerTile colour (J1-014)", () => {
  it("shows the worker's colour as a dot, with no initials text in white on a bright fill", () => {
    const { container } = renderTile(WORKER);
    const dot = screen.getByTestId("worker-tile-dot-w-1");
    expect(dot.getAttribute("aria-hidden")).toBe("true");
    expect(dot.textContent).toBe("");
    // No initials anywhere on the tile (they were "NH" in 10 px white).
    expect(container.textContent).not.toContain("NH");
    expect(container.querySelector(".text-white")).toBeNull();
    // Without a role: the person's hash colour, as the calendar chip.
    expect(dot.style.backgroundColor).toBe(hexToRgb(personColor("w-1")));
  });

  it("uses the role's colour first, the same as the calendar chip", () => {
    renderTile({ ...WORKER, role_color: "#5a7a4a" } as Worker);
    expect(screen.getByTestId("worker-tile-dot-w-1").style.backgroundColor).toBe("rgb(90, 122, 74)");
  });
});

function hexToRgb(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
}

describe("WorkerTile text sizes (po.md row 9: no text under 12 px on screen)", () => {
  it("the 'already logged' badge and the expanded fields' labels are on text-step-1, nothing at 10 px", () => {
    const { container, rerender } = renderTile(WORKER);
    rerender(
      <NextIntlClientProvider locale="vi" messages={viMessages}>
        <WorkerTile worker={WORKER} checked={false} shiftType="full" locked onToggle={vi.fn()} onShiftChange={vi.fn()} />
      </NextIntlClientProvider>
    );
    const badge = screen.getByText(viMessages.labor.logDayDialog.tile.alreadyLogged);
    expect(badge.className).toContain("text-step-1");
    rerender(
      <NextIntlClientProvider locale="vi" messages={viMessages}>
        <WorkerTile
          worker={WORKER}
          checked
          expanded
          shiftType="full"
          onToggle={vi.fn()}
          onShiftChange={vi.fn()}
          onToggleExpanded={vi.fn()}
          onAmountOverrideChange={vi.fn()}
          onSupplementHoursChange={vi.fn()}
          onNoteChange={vi.fn()}
        />
      </NextIntlClientProvider>
    );
    expect(container.querySelectorAll("label").length).toBeGreaterThan(0);
    expect(container.innerHTML).not.toContain("text-[10px]");
  });

  it("the price and extra-hours inputs share one grid aligned at the bottom, so a two-line label does not lift one input", () => {
    const { container } = render(
      <NextIntlClientProvider locale="vi" messages={viMessages}>
        <WorkerTile
          worker={WORKER}
          checked
          expanded
          shiftType="full"
          onToggle={vi.fn()}
          onShiftChange={vi.fn()}
          onToggleExpanded={vi.fn()}
          onAmountOverrideChange={vi.fn()}
          onSupplementHoursChange={vi.fn()}
          onNoteChange={vi.fn()}
        />
      </NextIntlClientProvider>
    );
    const override = container.querySelector(`#override-${WORKER.id}`);
    const supplement = container.querySelector(`#supplement-${WORKER.id}`);
    expect(override).not.toBeNull();
    expect(supplement).not.toBeNull();
    const grid = override!.closest(".grid");
    expect(grid).not.toBeNull();
    expect(grid!.contains(supplement)).toBe(true);
    expect(grid!.className).toContain("items-end");
  });
});

