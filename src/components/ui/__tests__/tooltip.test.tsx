/**
 * S3-WEB-22 (sprint-4/po.md §7.1): the Tooltip wrapper on Radix tooltip
 * 1.2.8. NameTooltip shows the button's own accessible name on keyboard
 * focus and on mouse hover, leaves on Escape and blur, never on touch,
 * removes the browser title (one bubble), and invents no word.
 */
import { describe, it, expect } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NameTooltip, Tooltip, TooltipContent, TooltipTrigger } from "../tooltip";

const NAME = "Cài đặt công trình";

function IconButton(props: React.ComponentProps<"button">) {
  return (
    <button type="button" {...props}>
      <svg aria-hidden width="16" height="16" />
    </button>
  );
}

function Bar() {
  return (
    <div>
      <NameTooltip>
        <IconButton aria-label={NAME} title={NAME} />
      </NameTooltip>
      <button type="button">Tiếp</button>
    </div>
  );
}

describe("NameTooltip (S3-WEB-22)", () => {
  it("shows the button's own name on keyboard focus and leaves on Escape", async () => {
    const user = userEvent.setup();
    render(<Bar />);
    await user.tab();
    expect(screen.getByRole("button", { name: NAME })).toHaveFocus();
    expect(await screen.findByRole("tooltip")).toHaveTextContent(NAME);
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("tooltip")).not.toBeInTheDocument());
    // The button keeps its focus and its name.
    expect(screen.getByRole("button", { name: NAME })).toHaveFocus();
  });

  it("leaves on blur", async () => {
    const user = userEvent.setup();
    render(<Bar />);
    await user.tab();
    expect(await screen.findByRole("tooltip")).toHaveTextContent(NAME);
    await user.tab();
    expect(screen.getByRole("button", { name: "Tiếp" })).toHaveFocus();
    await waitFor(() => expect(screen.queryByRole("tooltip")).not.toBeInTheDocument());
  });

  it("shows on mouse hover after the delay and leaves when the pointer leaves", async () => {
    const user = userEvent.setup();
    render(<Bar />);
    const button = screen.getByRole("button", { name: NAME });
    await user.hover(button);
    expect(await screen.findByRole("tooltip")).toHaveTextContent(NAME);
    await user.unhover(button);
    // The bubble stays while the pointer travels towards it (WCAG 1.4.13,
    // hoverable); a move away from both closes it.
    fireEvent.pointerMove(document.body, { clientX: 400, clientY: 400, pointerType: "mouse" });
    await waitFor(() => expect(screen.queryByRole("tooltip")).not.toBeInTheDocument());
  });

  it("does not open on touch", async () => {
    render(<Bar />);
    const button = screen.getByRole("button", { name: NAME });
    fireEvent.pointerMove(button, { pointerType: "touch" });
    fireEvent.pointerDown(button, { pointerType: "touch" });
    fireEvent.pointerUp(button, { pointerType: "touch" });
    await act(() => new Promise((r) => setTimeout(r, 450)));
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  it("keeps the name on the button, drops its title and adds no description", async () => {
    const user = userEvent.setup();
    render(<Bar />);
    const button = screen.getByRole("button", { name: NAME });
    expect(button).not.toHaveAttribute("title");
    await user.tab();
    await screen.findByRole("tooltip");
    expect(button).toHaveAccessibleName(NAME);
    expect(button).not.toHaveAttribute("aria-describedby");
  });

  it("adds nothing to a button that has no name (no new word)", async () => {
    const user = userEvent.setup();
    render(
      <NameTooltip>
        <IconButton data-testid="nameless" title="hint" />
      </NameTooltip>
    );
    const button = screen.getByTestId("nameless");
    expect(button).toHaveAttribute("title", "hint");
    await user.tab();
    expect(button).toHaveFocus();
    await act(() => new Promise((r) => setTimeout(r, 50)));
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  it("draws the bubble with tokens: ink fill, paper text, 12 px, radius 8, scale only without reduced motion", async () => {
    const user = userEvent.setup();
    render(<Bar />);
    await user.tab();
    await screen.findByRole("tooltip");
    const bubble = document.querySelector('[data-slot="tooltip-content"]')!;
    expect(bubble).toHaveClass(
      "bg-[var(--ink)]",
      "text-[var(--paper)]",
      "text-step-1",
      "rounded-[calc(8px/var(--zoom-here))]",
      "duration-200",
      "data-[state=closed]:duration-150",
      "motion-safe:zoom-in-95"
    );
    const classes = bubble.className.split(/\s+/);
    expect(classes).not.toContain("zoom-in-95");
    expect(bubble.className).not.toMatch(/#[0-9a-f]{3,6}\b|bg-(?:gray|slate|zinc|neutral|black)/i);
    // Portalled to <body>, outside .app-zoom: sizes are px on screen.
    expect(bubble.closest(".app-zoom")).toBeNull();
  });
});

describe("Tooltip parts (S3-WEB-22)", () => {
  it("open on keyboard focus with the text the caller gives", async () => {
    const user = userEvent.setup();
    render(
      <Tooltip>
        <TooltipTrigger asChild>
          <IconButton aria-label="Xuất" />
        </TooltipTrigger>
        <TooltipContent>Xuất</TooltipContent>
      </Tooltip>
    );
    await user.tab();
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Xuất");
  });
});
