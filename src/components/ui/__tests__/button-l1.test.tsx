/**
 * L1 (design-spec §2.1): the main button is orange with an ink label, 40 px
 * high on screen with a 14 px label; the outline button has a 3:1 edge.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { render, screen } from "@testing-library/react";
import { Button, buttonVariants } from "../button";
import { cn } from "@/lib/utils";

const css = readFileSync(path.resolve(__dirname, "../../../app/globals.css"), "utf8");

function rule(selector: string): string {
  const at = css.indexOf(`${selector} {`);
  expect(at, `${selector} in globals.css`).toBeGreaterThan(-1);
  return css.slice(at, css.indexOf("}", at));
}

describe("Button (L1)", () => {
  it("draws the default variant with the action fill and an ink label", () => {
    render(<Button>Thêm chi phí</Button>);
    const button = screen.getByRole("button", { name: "Thêm chi phí" });
    expect(button).toHaveAttribute("data-variant", "default");
    // bg-primary resolves to the orange inside the button only.
    expect(button).toHaveClass(
      "[--primary:var(--accent)]",
      "[--primary-foreground:var(--on-accent)]",
      "bg-primary",
      "text-primary-foreground",
      "font-semibold"
    );
    expect(button.className).not.toMatch(/text-white|bg-\[var\(--ink\)\]/);
  });

  it("is 40 px high on screen with a 14 px label and radius 8, whatever the zoom", () => {
    render(<Button>Lưu</Button>);
    const button = screen.getByRole("button", { name: "Lưu" });
    expect(button).toHaveClass(
      "h-[calc(40px/var(--zoom-here))]",
      "text-step-3",
      "rounded-[calc(8px/var(--zoom-here))]"
    );
  });

  it("keeps the type step when a caller adds a colour (cn knows the steps)", () => {
    expect(cn("text-step-3", "text-white")).toBe("text-step-3 text-white");
    expect(cn("text-step-3", "text-sm")).toBe("text-sm");
    render(<Button className="text-[var(--ink)]">Xuất</Button>);
    expect(screen.getByRole("button", { name: "Xuất" })).toHaveClass("text-step-3");
  });

  it("gives the outline variant a card fill and a --line-strong edge", () => {
    const classes = buttonVariants({ variant: "outline" });
    expect(classes).toContain("border-line-strong");
    expect(classes).toContain("[--background:var(--card-paper)]");
    expect(classes).toContain("bg-background");
    expect(classes).toContain("text-foreground");
  });

  it("uses quiet colours when disabled instead of a faded orange", () => {
    const classes = buttonVariants({ variant: "default" });
    expect(classes).toContain("disabled:bg-[var(--paper-2)]");
    expect(classes).toContain("disabled:text-[var(--muted)]");
    expect(classes).not.toContain("disabled:opacity-50");
  });

  it("leaves the focus outline of globals.css visible (no outline-none)", () => {
    expect(buttonVariants()).not.toMatch(/\boutline-none\b/);
    expect(css).toMatch(/:focus-visible\s*\{\s*outline:\s*2px solid var\(--ink\);\s*outline-offset:\s*2px;/);
  });

  it("draws the .btn-primary class like the component: orange, ink label, 40 px", () => {
    const primary = rule(".btn-primary,\n  .btn-accent");
    expect(primary).toContain("background: var(--accent)");
    expect(primary).toContain("color: var(--on-accent)");
    const btn = rule("  .btn");
    expect(btn).toContain("min-height: calc(40px / var(--zoom-here))");
    expect(btn).toContain("font-size: calc(14px / var(--zoom-here))");
    expect(rule(".btn-ghost")).toContain("border-color: var(--line-strong)");
  });
});
