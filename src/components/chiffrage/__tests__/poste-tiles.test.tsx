import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { PosteTiles } from "@/components/chiffrage/poste-tiles";
import type { ChiffragePoste } from "@/lib/api/chiffrage";

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string, values?: Record<string, unknown>) =>
    values ? `${key} ${JSON.stringify(values)}` : key,
}));

const poste = (id: string, over: Partial<ChiffragePoste> = {}): ChiffragePoste => ({
  id,
  project_id: "proj",
  name: `Poste ${id}`,
  note: null,
  position: 1000,
  status: "todo",
  progress_note: null,
  progress_at: null,
  articles: [],
  store_baskets: [],
  room_subtotals: [],
  subtotal_ht: 100,
  subtotal_ttc: 120,
  actual_ttc: 0,
  purchased_count: 0,
  ...over,
});

describe("PosteTiles", () => {
  it("puts each section in the group of its status and shows its note", () => {
    render(
      <PosteTiles
        postes={[
          poste("a", { status: "doing", progress_note: "Đang chờ báo giá" }),
          poste("b"),
          poste("c", { status: "done" }),
        ]}
        canManage
        onOpen={() => undefined}
        onMove={() => undefined}
      />,
    );
    const doing = within(screen.getByTestId("poste-group-doing"));
    expect(doing.getByText("Poste a")).toBeTruthy();
    expect(doing.getByText("Đang chờ báo giá")).toBeTruthy();
    expect(within(screen.getByTestId("poste-group-todo")).getByText("Poste b")).toBeTruthy();
    expect(within(screen.getByTestId("poste-group-done")).getByText("Poste c")).toBeTruthy();
    expect(within(screen.getByTestId("poste-group-wait")).queryAllByTestId("poste-tile")).toHaveLength(0);
  });

  it("opens a section when its tile is clicked", () => {
    const onOpen = vi.fn();
    render(<PosteTiles postes={[poste("a")]} canManage={false} onOpen={onOpen} onMove={() => undefined} />);
    screen.getByTestId("poste-tile").click();
    expect(onOpen).toHaveBeenCalledWith("a");
  });
});

describe("posteColors", () => {
  it("keeps a section's colour when the display order changes", async () => {
    const { posteColors } = await import("@/components/chiffrage/poste-tiles");
    const a = [{ id: "a" }, { id: "b" }, { id: "c" }];
    const b = [{ id: "c" }, { id: "a" }, { id: "b" }];
    for (const id of ["a", "b", "c"]) {
      expect(posteColors(a).get(id)).toBe(posteColors(b).get(id));
    }
    expect(new Set(posteColors(a).values()).size).toBe(3);
  });
});
