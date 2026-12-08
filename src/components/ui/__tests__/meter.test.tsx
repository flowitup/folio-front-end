/**
 * The "thước dây" meter (S3-WEB-2, L9, design-spec §2.2).
 */
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { Meter } from "../meter";

describe("Meter", () => {
  it("is a meter with the caller's sentence and a tick every 10 %", () => {
    render(<Meter max={1000} value={470} label="Ngân sách" valueText="Đã dùng 47 %" legend="Đã dùng 47 %" />);
    const meter = screen.getByRole("meter", { name: "Ngân sách" });
    expect(meter).toHaveAttribute("aria-valuemin", "0");
    expect(meter).toHaveAttribute("aria-valuemax", "1000");
    expect(meter).toHaveAttribute("aria-valuenow", "470");
    expect(meter).toHaveAttribute("aria-valuetext", "Đã dùng 47 %");
    expect(meter).toHaveClass("h-[calc(10px/var(--zoom-here))]", "bg-[var(--paper-2)]");
    const ticks = screen.getAllByTestId("meter-tick");
    expect(ticks.map((t) => t.style.left)).toEqual(["10%", "20%", "30%", "40%", "50%", "60%", "70%", "80%", "90%"]);
    expect(screen.getByTestId("meter-fill").style.width).toBe("47%");
    expect(screen.getByTestId("meter-fill").style.background).toBe("var(--ink)");
  });

  it("always writes the share in the legend, not by colour alone", () => {
    render(<Meter max={100} value={30} label="Ngân sách" valueText="30 %" legend="Đã dùng 30 %" />);
    expect(screen.getByRole("listitem")).toHaveTextContent("Đã dùng 30 %");
  });

  it("splits the fill by purse, in order, each part with its own legend", () => {
    render(
      <Meter
        max={200}
        label="Ngân sách"
        valueText="Đã dùng 75 %"
        segments={[
          { key: "company", value: 94, color: "var(--ink)", legend: "Quỹ công ty 47 %" },
          { key: "empty", value: 0, color: "var(--series-3)", legend: "Không dùng 0 %" },
          { key: "bank", value: 56, color: "var(--series-2)", legend: "Ngân hàng 28 %" },
        ]}
      />
    );
    const parts = screen.getAllByTestId("meter-part");
    expect(parts.map((p) => p.style.width)).toEqual(["47%", "28%"]);
    expect(parts[0]).toHaveClass("min-w-[calc(4px/var(--zoom-here))]");
    expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      "Quỹ công ty 47 %",
      "Ngân hàng 28 %",
    ]);
  });

  it("turns the fill to the danger colour over the whole and keeps it inside the track", () => {
    render(<Meter max={100} value={130} label="Ngân sách" valueText="Vượt 30 %" />);
    expect(screen.getByTestId("meter")).toHaveAttribute("data-over", "true");
    expect(screen.getByTestId("meter-fill").style.width).toBe("100%");
    expect(screen.getByTestId("meter-fill").style.background).toBe("var(--negative)");
    expect(screen.getByRole("meter")).toHaveAttribute("aria-valuenow", "100");
  });

  it("uses the hero track, an orange fill and dark ticks on the money band", () => {
    render(<Meter tone="hero" max={100} value={40} label="Ngân sách" valueText="40 %" />);
    expect(screen.getByRole("meter")).toHaveClass("bg-[var(--hero-track)]");
    expect(screen.getByTestId("meter-fill").style.background).toBe("var(--accent)");
    expect(screen.getAllByTestId("meter-tick")[0]).toHaveClass("bg-[rgba(26,26,26,0.5)]");
  });

  it("draws an empty track, not a full one, when nothing is used or there is no whole", () => {
    render(<Meter max={0} value={0} label="Ngân sách" valueText="Chưa có ngân sách" />);
    expect(screen.queryByTestId("meter-fill")).toBeNull();
    expect(screen.getByRole("meter")).toHaveAttribute("aria-valuenow", "0");
  });
});
