/**
 * S3-WEB-22 (sprint-4/po.md §7.1): the Tabs wrapper on Radix tabs 1.1.13.
 * Roles and names, the default tab, Left / Right / Home / End, the caller's
 * value (kept in the address today), a panel that keeps what was typed,
 * tokens and no motion.
 */
import { describe, it, expect, vi } from "vitest";
import { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../tabs";

function Switch(props: { defaultValue?: string; value?: string; onValueChange?: (v: string) => void }) {
  return (
    <Tabs defaultValue={props.value === undefined ? (props.defaultValue ?? "calendar") : undefined} value={props.value} onValueChange={props.onValueChange}>
      <TabsList aria-label="Kiểu xem">
        <TabsTrigger value="calendar">Lịch</TabsTrigger>
        <TabsTrigger value="list">Danh sách</TabsTrigger>
        <TabsTrigger value="month">Tháng</TabsTrigger>
      </TabsList>
      <TabsContent value="calendar">Bảng lịch</TabsContent>
      <TabsContent value="list">Bảng danh sách</TabsContent>
      <TabsContent value="month">Bảng tháng</TabsContent>
    </Tabs>
  );
}

const names = () => screen.getAllByRole("tab").map((t) => t.textContent);
const selected = () => screen.getAllByRole("tab").find((t) => t.getAttribute("aria-selected") === "true")?.textContent;

describe("Tabs (S3-WEB-22)", () => {
  it("has a named tab list, the tabs in order, the default chosen, and its panel labelled by the tab", () => {
    render(<Switch />);
    expect(screen.getByRole("tablist", { name: "Kiểu xem" })).toBeInTheDocument();
    expect(names()).toEqual(["Lịch", "Danh sách", "Tháng"]);
    expect(selected()).toBe("Lịch");
    const panel = screen.getByRole("tabpanel", { name: "Lịch" });
    expect(panel).toHaveTextContent("Bảng lịch");
    expect(screen.getByRole("tab", { name: "Lịch" })).toHaveAttribute("aria-controls", panel.id);
    expect(screen.queryByText("Bảng danh sách")).not.toBeInTheDocument();
  });

  it("moves with Left and Right (wrapping) and with Home and End, choosing the focused tab", async () => {
    const user = userEvent.setup();
    render(<Switch />);
    await user.tab();
    expect(screen.getByRole("tab", { name: "Lịch" })).toHaveFocus();
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: "Danh sách" })).toHaveFocus();
    expect(selected()).toBe("Danh sách");
    expect(screen.getByRole("tabpanel")).toHaveTextContent("Bảng danh sách");
    await user.keyboard("{ArrowRight}{ArrowRight}");
    expect(selected()).toBe("Lịch");
    await user.keyboard("{ArrowLeft}");
    expect(selected()).toBe("Tháng");
    await user.keyboard("{Home}");
    expect(selected()).toBe("Lịch");
    await user.keyboard("{End}");
    expect(selected()).toBe("Tháng");
  });

  it("is one Tab stop: Tab leaves the list for the panel", async () => {
    const user = userEvent.setup();
    render(<Switch />);
    await user.tab();
    await user.tab();
    expect(screen.getByRole("tabpanel")).toHaveFocus();
  });

  it("chooses a tab on click and reports it to the caller, who keeps the value", async () => {
    const user = userEvent.setup();
    const seen = vi.fn();
    function Kept() {
      // As a page that keeps the tab in its address: the value lives outside.
      const [value, setValue] = useState("list");
      return (
        <Switch
          value={value}
          onValueChange={(v) => {
            seen(v);
            setValue(v);
          }}
        />
      );
    }
    render(<Kept />);
    expect(selected()).toBe("Danh sách");
    await user.click(screen.getByRole("tab", { name: "Tháng" }));
    expect(seen).toHaveBeenCalledWith("month");
    expect(selected()).toBe("Tháng");
  });

  it("keeps what was typed in a panel given forceMount, hidden while another tab is chosen", async () => {
    const user = userEvent.setup();
    render(
      <Tabs defaultValue="a">
        <TabsList aria-label="Ghi chú">
          <TabsTrigger value="a">Nháp</TabsTrigger>
          <TabsTrigger value="b">Đã gửi</TabsTrigger>
        </TabsList>
        <TabsContent value="a" forceMount>
          <input aria-label="Nội dung" />
        </TabsContent>
        <TabsContent value="b">Danh sách đã gửi</TabsContent>
      </Tabs>
    );
    await user.type(screen.getByRole("textbox", { name: "Nội dung" }), "Mua xi măng");
    await user.click(screen.getByRole("tab", { name: "Đã gửi" }));
    const kept = screen.getByRole("textbox", { name: "Nội dung", hidden: true }).closest('[data-slot="tabs-content"]')!;
    expect(kept).toHaveAttribute("data-state", "inactive");
    expect(kept).toHaveClass("data-[state=inactive]:hidden");
    await user.click(screen.getByRole("tab", { name: "Nháp" }));
    expect(screen.getByRole("textbox", { name: "Nội dung" })).toHaveValue("Mua xi măng");
  });

  it("does not choose a disabled tab", async () => {
    const user = userEvent.setup();
    render(
      <Tabs defaultValue="a">
        <TabsList aria-label="Kiểu xem">
          <TabsTrigger value="a">Lịch</TabsTrigger>
          <TabsTrigger value="b" disabled>
            Tháng
          </TabsTrigger>
        </TabsList>
        <TabsContent value="a">Bảng lịch</TabsContent>
        <TabsContent value="b">Bảng tháng</TabsContent>
      </Tabs>
    );
    await user.click(screen.getByRole("tab", { name: "Tháng" }));
    expect(selected()).toBe("Lịch");
  });

  it("is drawn with tokens and sizes on screen, and does not move when switching", () => {
    render(<Switch />);
    const list = screen.getByRole("tablist");
    const active = screen.getByRole("tab", { name: "Lịch" });
    expect(list).toHaveClass("bg-[var(--paper-2)]", "rounded-[calc(8px/var(--zoom-here))]", "p-[calc(2px/var(--zoom-here))]");
    expect(active).toHaveClass(
      "text-step-1",
      "min-h-[calc(24px/var(--zoom-here))]",
      "rounded-[calc(6px/var(--zoom-here))]",
      "text-[var(--muted)]",
      "data-[state=active]:bg-[var(--card-paper)]",
      "data-[state=active]:text-[var(--ink)]"
    );
    expect(active).toHaveAttribute("data-state", "active");
    for (const el of [list, active, screen.getByRole("tabpanel")]) {
      // No motion on a tab switch, no stock colours, and the focus outline stays.
      expect(el.className).not.toMatch(/\btransition\b|animate-|slide-|#[0-9a-f]{3,6}\b|outline-none/);
      expect(el.className).not.toMatch(/(?:bg|text)-(?:gray|slate|zinc|neutral|stone)-/);
    }
  });
});
