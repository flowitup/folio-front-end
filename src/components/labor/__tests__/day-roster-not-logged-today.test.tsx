/**
 * S4-W-1 [18A] (owner 2026-12-08 20:26Z, PO round 1 row 7): on today's
 * roster a worker with no entry yet reads "Chưa chấm"; a day before today
 * keeps "Vắng mặt". The API value stays `absent` on both days, and a logged
 * worker's status reads the same on both. Labels come from the real vi.json.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { DayRoster } from "../day-roster";
import type { RosterRow } from "@/lib/api/roster";
import viMessages from "@/messages/vi.json";

function at(obj: unknown, path: string): unknown {
  return path.split(".").reduce<unknown>((acc, key) => {
    if (acc && typeof acc === "object") return (acc as Record<string, unknown>)[key];
    return undefined;
  }, obj);
}

vi.mock("next-intl", () => ({
  useLocale: () => "vi",
  useTranslations: (ns?: string) => (key: string) => {
    const value = at(viMessages, ns ? `${ns}.${key}` : key);
    return typeof value === "string" ? value : key;
  },
}));

const mockFetchDayRosterAction = vi.fn();
vi.mock("@/app/[locale]/(app)/projects/[id]/labor/actions", () => ({
  fetchDayRosterAction: (...args: unknown[]) => mockFetchDayRosterAction(...args),
}));

const ROWS: RosterRow[] = [
  { worker_id: "w1", name: "Thợ A", status: "present", hours: 8, day_type: "full" },
  { worker_id: "w2", name: "Thợ B", status: "pending", hours: 4, day_type: "half" },
  { worker_id: "w3", name: "Thợ C", status: "absent", hours: 0, day_type: null },
];

function rowOf(name: string): HTMLElement {
  const row = screen.getByText(name).closest("tr");
  if (!row) throw new Error(`no row for ${name}`);
  return row as HTMLElement;
}

describe("DayRoster status words, S4-W-1 [18A]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFetchDayRosterAction.mockResolvedValue({ success: true, data: { rows: ROWS } });
  });

  it("today: a worker with no entry reads \"Chưa chấm\", not \"Vắng mặt\"", async () => {
    render(<DayRoster projectId="proj-1" initialDate="2026-12-08" />);

    await screen.findByText("Thợ C");
    expect(within(rowOf("Thợ C")).getByText("Chưa chấm")).toBeInTheDocument();
    expect(screen.queryByText("Vắng mặt")).toBeNull();
    // A logged worker keeps the words of a logged day.
    expect(within(rowOf("Thợ A")).getByText("Có mặt")).toBeInTheDocument();
    expect(within(rowOf("Thợ B")).getByText("Đang chờ")).toBeInTheDocument();
  });

  it("the day before: the same `absent` row keeps \"Vắng mặt\"", async () => {
    render(<DayRoster projectId="proj-1" initialDate="2026-12-08" />);
    await screen.findByText("Thợ C");

    fireEvent.click(screen.getByRole("button", { name: "Ngày trước" }));

    await waitFor(() => {
      expect(mockFetchDayRosterAction).toHaveBeenLastCalledWith("proj-1", "2026-12-07");
    });
    expect(await screen.findByText("Vắng mặt")).toBeInTheDocument();
    expect(within(rowOf("Thợ C")).getByText("Vắng mặt")).toBeInTheDocument();
    expect(screen.queryByText("Chưa chấm")).toBeNull();
    expect(within(rowOf("Thợ A")).getByText("Có mặt")).toBeInTheDocument();
    expect(within(rowOf("Thợ B")).getByText("Đang chờ")).toBeInTheDocument();
  });

  it("today's \"Chưa chấm\" badge is neutral; a past day's \"Vắng mặt\" stays red (po.md §5.3)", async () => {
    render(<DayRoster projectId="proj-1" initialDate="2026-12-08" />);
    await screen.findByText("Thợ C");

    const notLogged = within(rowOf("Thợ C")).getByText("Chưa chấm");
    const todayStyle = notLogged.getAttribute("style") ?? "";
    expect(todayStyle).toContain("var(--ink-2)");
    expect(todayStyle).toContain("var(--line-2)");
    expect(todayStyle).not.toContain("negative");
    // Not drawn like "Đang chờ" (filled grey, muted text).
    const pendingStyle = within(rowOf("Thợ B")).getByText("Đang chờ").getAttribute("style") ?? "";
    expect(todayStyle).not.toBe(pendingStyle);
    expect(todayStyle).not.toContain("--surface-2");
    // Tokens only: no colour literal in the new style.
    expect(todayStyle).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i);

    fireEvent.click(screen.getByRole("button", { name: "Ngày trước" }));
    const absent = await screen.findByText("Vắng mặt");
    const pastStyle = absent.getAttribute("style") ?? "";
    expect(pastStyle).toContain("var(--negative-tint");
    expect(pastStyle).toContain("var(--negative)");
  });

  it("the two words are the owner's: new key for today, old value kept for a past day", () => {
    expect(at(viMessages, "labor.roster.statusNotLogged")).toBe("Chưa chấm");
    expect(at(viMessages, "labor.roster.statusAbsent")).toBe("Vắng mặt");
  });
});
