/**
 * The page header (S3-WEB-2, L11, design-spec §2.4) and the shape tokens.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { render, screen } from "@testing-library/react";
import { PageHeader } from "../page-header";
import { Button } from "../button";

const css = readFileSync(path.resolve(__dirname, "../../../app/globals.css"), "utf8");

describe("PageHeader", () => {
  it("draws the title as the page heading, 28 px on screen in the display face", () => {
    render(<PageHeader title="Chi phí" context="Nhà 5 – Vitry" />);
    const heading = screen.getByRole("heading", { level: 1, name: "Chi phí" });
    expect(heading).toHaveClass("font-display", "text-step-6", "font-semibold");
    expect(screen.getByTestId("page-header-context")).toHaveTextContent("Nhà 5 – Vitry");
    expect(screen.getByTestId("page-header-context")).toHaveClass("text-step-3", "text-[var(--muted)]");
  });

  it("puts the outline action before the one primary action, on the right", () => {
    render(
      <PageHeader
        title="Chi phí"
        primaryAction={<Button>Chi phí mới</Button>}
        secondaryAction={<Button variant="outline">Xuất</Button>}
      />
    );
    const buttons = screen.getAllByRole("button");
    expect(buttons.map((b) => b.textContent)).toEqual(["Xuất", "Chi phí mới"]);
    expect(buttons[1]).toHaveAttribute("data-variant", "default");
  });

  it("draws no action row and no context line when there are none", () => {
    render(<PageHeader title="Tổng quan" />);
    expect(screen.queryByTestId("page-header-actions")).toBeNull();
    expect(screen.queryByTestId("page-header-context")).toBeNull();
    expect(screen.getByTestId("page-header")).toHaveClass("mb-[calc(20px/var(--zoom-here))]");
  });
});

describe("shape tokens (L11, design-spec §1.4)", () => {
  it("rounds controls 8, popovers 12, cards 16, on screen", () => {
    expect(css).toMatch(/--radius-sm:\s*calc\(8px \/ var\(--zoom-here\)\);/);
    expect(css).toMatch(/--radius-md:\s*calc\(8px \/ var\(--zoom-here\)\);/);
    expect(css).toMatch(/--radius-lg:\s*calc\(16px \/ var\(--zoom-here\)\);/);
    expect(css).toMatch(/--radius-xl:\s*calc\(16px \/ var\(--zoom-here\)\);/);
    expect(css).toMatch(/--radius-2xl:\s*calc\(16px \/ var\(--zoom-here\)\);/);
    expect(css).toMatch(/--radius:\s*16px;/);
    expect(css).toMatch(/\.app-zoom \{[^}]*--radius:\s*calc\(16px \/ var\(--app-zoom\)\);/);
  });
});
