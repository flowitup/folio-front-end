/**
 * S3-WEB-22 (sprint-4/po.md §7.1): the Checkbox wrapper on Radix checkbox
 * 1.3.3. Role and name, the checked state on load, Space and the label
 * toggle (Enter does not), disabled, mixed, tokens, 3:1 edge, target size.
 */
import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Checkbox } from "../checkbox";

const css = readFileSync(path.resolve(__dirname, "../../../app/globals.css"), "utf8");

function token(name: string): string {
  const m = css.match(new RegExp(`\\n\\s*${name}:\\s*(#[0-9a-fA-F]{6});`));
  expect(m, `${name} in globals.css`).not.toBeNull();
  return m![1];
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const LABEL = "Ngân hàng đã hoàn cho khách";

function Labelled(props: React.ComponentProps<typeof Checkbox>) {
  return (
    <div>
      <Checkbox id="bank-tick" {...props} />
      <label htmlFor="bank-tick">{LABEL}</label>
    </div>
  );
}

describe("Checkbox (S3-WEB-22)", () => {
  it("is a checkbox named by its label, unticked by default", () => {
    render(<Labelled />);
    const box = screen.getByRole("checkbox", { name: LABEL });
    expect(box).toHaveAttribute("aria-checked", "false");
    expect(box).toHaveAttribute("data-slot", "checkbox");
    expect(box.tagName).toBe("BUTTON");
  });

  it("keeps the checked state given on load", () => {
    render(<Labelled checked onCheckedChange={() => {}} />);
    expect(screen.getByRole("checkbox", { name: LABEL })).toHaveAttribute("aria-checked", "true");
  });

  it("toggles on click and on a click on its label", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Labelled onCheckedChange={onChange} />);
    const box = screen.getByRole("checkbox", { name: LABEL });
    await user.click(box);
    expect(box).toHaveAttribute("aria-checked", "true");
    await user.click(screen.getByText(LABEL));
    expect(box).toHaveAttribute("aria-checked", "false");
    expect(onChange.mock.calls).toEqual([[true], [false]]);
  });

  it("toggles with Space from the keyboard, not with Enter", async () => {
    const user = userEvent.setup();
    render(<Labelled />);
    const box = screen.getByRole("checkbox", { name: LABEL });
    await user.tab();
    expect(box).toHaveFocus();
    await user.keyboard(" ");
    expect(box).toHaveAttribute("aria-checked", "true");
    await user.keyboard("{Enter}");
    expect(box).toHaveAttribute("aria-checked", "true");
    await user.keyboard(" ");
    expect(box).toHaveAttribute("aria-checked", "false");
  });

  it("does not change when disabled, and keeps its describing text and busy state", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <>
        <Labelled checked disabled aria-describedby="why" aria-busy onCheckedChange={onChange} />
        <p id="why">Chỉ chủ công ty mới đánh dấu được</p>
      </>
    );
    const box = screen.getByRole("checkbox", { name: LABEL });
    expect(box).toBeDisabled();
    expect(box).toHaveAccessibleDescription("Chỉ chủ công ty mới đánh dấu được");
    expect(box).toHaveAttribute("aria-busy", "true");
    await user.click(box);
    await user.click(screen.getByText(LABEL));
    expect(onChange).not.toHaveBeenCalled();
    expect(box).toHaveAttribute("aria-checked", "true");
  });

  it("reads a mixed state as aria-checked=mixed and draws a dash, not colour alone", () => {
    const { container } = render(<Labelled checked="indeterminate" onCheckedChange={() => {}} />);
    expect(screen.getByRole("checkbox", { name: LABEL })).toHaveAttribute("aria-checked", "mixed");
    const mark = container.querySelector('[data-slot="checkbox-indicator"]');
    expect(mark).toHaveAttribute("data-state", "indeterminate");
    expect(mark!.querySelector(".lucide-minus")).not.toBeNull();
  });

  it("draws a check mark when ticked and nothing when unticked", () => {
    const { container, rerender } = render(<Labelled checked={false} onCheckedChange={() => {}} />);
    expect(container.querySelector('[data-slot="checkbox-indicator"]')).toBeNull();
    rerender(<Labelled checked onCheckedChange={() => {}} />);
    const mark = container.querySelector('[data-slot="checkbox-indicator"]');
    expect(mark).toHaveAttribute("data-state", "checked");
    expect(mark!.querySelector(".lucide-check")).not.toBeNull();
  });

  it("is drawn with tokens only: card fill, --line-strong edge, ink when ticked, paper mark", () => {
    render(<Labelled />);
    const box = screen.getByRole("checkbox", { name: LABEL });
    expect(box).toHaveClass(
      "bg-[var(--card-paper)]",
      "border-[var(--line-strong)]",
      "text-[var(--paper)]",
      "data-[state=checked]:bg-[var(--ink)]",
      "data-[state=checked]:border-[var(--ink)]",
      "disabled:bg-[var(--paper-2)]",
      "disabled:data-[state=checked]:bg-[var(--muted)]"
    );
    // No stock colour class and no hex: tokens only.
    expect(box.className).not.toMatch(/#[0-9a-f]{3,6}\b|(?:bg|border|text)-(?:gray|slate|zinc|neutral|stone|red|blue|green|emerald|amber|sky)-/i);
    // No outline-none: the 2 px ink focus outline of globals.css shows.
    expect(box.className).not.toMatch(/outline-none|focus-visible:outline-0/);
  });

  it("has an edge of at least 3:1 against the card, and a paper mark readable on ink and on muted", () => {
    expect(contrast(token("--line-strong"), token("--card-paper"))).toBeGreaterThanOrEqual(3);
    expect(contrast(token("--paper"), token("--ink"))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(token("--paper"), token("--muted"))).toBeGreaterThanOrEqual(4.5);
  });

  it("is a 20 px box with a target of 24 px on the desktop and 44 px on a phone", () => {
    render(<Labelled />);
    const cls = screen.getByRole("checkbox", { name: LABEL }).className;
    const box = Number(cls.match(/(?:^|\s)size-\[calc\((\d+)px\/var\(--zoom-here\)\)\]/)![1]);
    const border = Number(cls.match(/(?:^|\s)border-\[length:calc\((\d+)px\/var\(--zoom-here\)\)\]/)![1]);
    const desk = Number(cls.match(/(?:^|\s)before:-inset-\[calc\((\d+)px\/var\(--zoom-here\)\)\]/)![1]);
    const phone = Number(cls.match(/max-sm:before:-inset-\[(\d+)px\]/)![1]);
    expect(box).toBe(20);
    // An absolute ::before is placed from the padding box, inside the edge.
    const paddingBox = box - 2 * border;
    expect(paddingBox + 2 * desk).toBeGreaterThanOrEqual(24);
    expect(paddingBox + 2 * phone).toBeGreaterThanOrEqual(44);
    expect(cls).toContain("before:content-['']");
  });

  it("changes colour in 120 ms and scales the mark only without reduced motion", () => {
    const { container } = render(<Labelled checked onCheckedChange={() => {}} />);
    const cls = screen.getByRole("checkbox", { name: LABEL }).className;
    expect(cls).toContain("duration-[120ms]");
    const mark = container.querySelector('[data-slot="checkbox-indicator"]')!;
    expect(mark.className).toContain("motion-safe:zoom-in-90");
    expect(mark.className.split(/\s+/)).not.toContain("zoom-in-90");
  });
});
