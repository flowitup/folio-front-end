/**
 * S3-WEB-22 first use (sprint-4/po.md §7.1): the attendance view switch on
 * the shared tabs piece, as the labor page builds it (Tabs around the area,
 * the switch as its list, one TabsContent per view). Same names, order and
 * default; Left and Right move between the two; only the chosen view is
 * mounted, as before; each tab names its panel.
 */
import { describe, it, expect } from "vitest";
import { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import viMessages from "@/messages/vi.json";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { ViewToggle, type AttendanceViewMode } from "../view-toggle";

function Area() {
  const [view, setView] = useState<AttendanceViewMode>("calendar");
  return (
    <NextIntlClientProvider locale="vi" messages={viMessages}>
      <Tabs
        value={view}
        onValueChange={(next) => {
          if (next === "calendar" || next === "list") setView(next);
        }}
      >
        <ViewToggle />
        <TabsContent value="calendar">
          <p>calendar view</p>
        </TabsContent>
        <TabsContent value="list">
          <input aria-label="typed in the list" />
        </TabsContent>
      </Tabs>
      <output data-testid="view">{view}</output>
    </NextIntlClientProvider>
  );
}

const selected = () =>
  screen.getAllByRole("tab").find((t) => t.getAttribute("aria-selected") === "true")?.textContent;

describe("attendance view switch (ui/tabs)", () => {
  it("keeps today's names, order and default: Lịch, then Danh sách, Lịch chosen", () => {
    render(<Area />);
    expect(screen.getByRole("tablist", { name: "Chế độ xem chấm công" })).toBeInTheDocument();
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Lịch", "Danh sách"]);
    expect(selected()).toBe("Lịch");
    expect(screen.getByText("calendar view")).toBeInTheDocument();
    expect(screen.queryByLabelText("typed in the list")).not.toBeInTheDocument();
  });

  it("names the chosen view's panel by its tab", () => {
    render(<Area />);
    const panel = screen.getByRole("tabpanel", { name: "Lịch" });
    expect(panel).toHaveTextContent("calendar view");
    expect(screen.getByRole("tab", { name: "Lịch" })).toHaveAttribute("aria-controls", panel.id);
  });

  it("switches on a click and on Left / Right, and the page's state follows", async () => {
    const user = userEvent.setup();
    render(<Area />);
    await user.click(screen.getByRole("tab", { name: "Danh sách" }));
    expect(selected()).toBe("Danh sách");
    expect(screen.getByTestId("view")).toHaveTextContent("list");
    expect(screen.queryByText("calendar view")).not.toBeInTheDocument();

    await user.keyboard("{ArrowLeft}");
    expect(selected()).toBe("Lịch");
    expect(screen.getByTestId("view")).toHaveTextContent("calendar");
    expect(screen.getByRole("tab", { name: "Lịch" })).toHaveFocus();

    await user.keyboard("{ArrowRight}");
    expect(selected()).toBe("Danh sách");
    expect(screen.getByTestId("view")).toHaveTextContent("list");
  });

  it("mounts only the chosen view, as before: what was typed in a view is not kept across a switch", async () => {
    const user = userEvent.setup();
    render(<Area />);
    await user.click(screen.getByRole("tab", { name: "Danh sách" }));
    await user.type(screen.getByLabelText("typed in the list"), "abc");
    await user.click(screen.getByRole("tab", { name: "Lịch" }));
    await user.click(screen.getByRole("tab", { name: "Danh sách" }));
    expect(screen.getByLabelText("typed in the list")).toHaveValue("");
  });
});
