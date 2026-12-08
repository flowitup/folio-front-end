/**
 * Room headings inside a poste: a poste without stages shows each room's
 * figure; a poste with stages shows none, because the stage heading carries
 * the money and room_subtotals (the poste's totals per room) would repeat the
 * same figure under every stage.
 */

import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";

import { RoomHeading, roomHeadingSubtotal } from "../room-heading";
import type { ChiffrageRoomSubtotal } from "@/lib/api/chiffrage";

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => key,
}));

const ROOMS: ChiffrageRoomSubtotal[] = [
  { room_id: "kitchen", subtotal_ht: 262, subtotal_ttc: 314.4, article_count: 3 },
  { room_id: null, subtotal_ht: 642.5, subtotal_ttc: 771, article_count: 4 },
];

describe("roomHeadingSubtotal", () => {
  it("gives a poste without stages its room figures", () => {
    expect(roomHeadingSubtotal({ room_subtotals: ROOMS }, "kitchen")?.subtotal_ht).toBe(262);
    expect(roomHeadingSubtotal({ phases: [], room_subtotals: ROOMS }, null)?.subtotal_ht).toBe(642.5);
  });

  it("gives no room figure inside a poste with stages", () => {
    const poste = { phases: [{ id: "g1", name: "Gaines", position: 1 }], room_subtotals: ROOMS };
    expect(roomHeadingSubtotal(poste, "kitchen")).toBeUndefined();
    expect(roomHeadingSubtotal(poste, null)).toBeUndefined();
  });
});

describe("RoomHeading", () => {
  it("draws the room name with or without its figure", () => {
    const { rerender } = render(<RoomHeading name="Bếp" subtotal={ROOMS[0]} />);
    expect(screen.getByTestId("room-heading").textContent).toMatch(/Bếp.*262/);
    rerender(<RoomHeading name="Bếp" subtotal={undefined} />);
    expect(screen.getByTestId("room-heading").textContent).toBe("Bếp");
  });
});
