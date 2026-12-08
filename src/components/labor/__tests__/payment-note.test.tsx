/**
 * The payment note callout (po.md §15.3 check 8): closed, the text is cut at
 * three lines — the clamp alone sets the display, since a "block" class next
 * to it cancelled the clamp in the built CSS; it opens by click, Enter and
 * Space with aria-expanded; the text itself is never changed.
 */

import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { PaymentNote } from "../payment-note";

const NOTE = "Dòng 1\nDòng 2\nDòng 3\nDòng 4\nDòng 5";

describe("PaymentNote", () => {
  it("clamps a closed note to three lines and opens it by click, Enter and Space", async () => {
    const user = userEvent.setup();
    render(<PaymentNote note={NOTE} testId="note" />);
    const button = screen.getByTestId("note");
    const text = screen.getByText(
      (_, el) => el?.tagName === "SPAN" && el.className.includes("whitespace-pre-line") && el.textContent === NOTE,
    );
    const classes = () => text.className.split(/\s+/);

    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(classes()).toContain("line-clamp-3");
    expect(classes()).not.toContain("block");

    await user.click(button);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(classes()).not.toContain("line-clamp-3");

    await user.keyboard("{Enter}");
    expect(button.getAttribute("aria-expanded")).toBe("false");
    await user.keyboard(" ");
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(text.textContent).toBe(NOTE);
  });
});
