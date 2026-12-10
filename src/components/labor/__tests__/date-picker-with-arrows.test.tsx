/**
 * Tests for DatePickerWithArrows + the shiftDate helper (Phase 3e).
 *
 * shiftDate has to survive DST boundaries — we test on the spring-
 * forward and fall-back days in Europe (Folio's primary tz) to make
 * sure the "log next day" toast action doesn't skip a day.
 */

import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { DatePickerWithArrows, shiftDate } from "../date-picker-with-arrows";

// French UI: the arrow labels come from the messages, not hard-coded English.
vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) =>
    ({ prevDay: "Jour précédent", nextDay: "Jour suivant" })[key] ?? key,
  useLocale: () => "fr",
}));

describe("shiftDate", () => {
  it("adds days within a month", () => {
    expect(shiftDate("2026-05-13", 1)).toBe("2026-05-14");
  });

  it("crosses month boundary forwards", () => {
    expect(shiftDate("2026-05-31", 1)).toBe("2026-06-01");
  });

  it("crosses month boundary backwards", () => {
    expect(shiftDate("2026-06-01", -1)).toBe("2026-05-31");
  });

  it("survives spring-forward DST day (CET → CEST 2026-03-29)", () => {
    expect(shiftDate("2026-03-29", 1)).toBe("2026-03-30");
  });

  it("survives fall-back DST day (CEST → CET 2026-10-25)", () => {
    expect(shiftDate("2026-10-24", 1)).toBe("2026-10-25");
    expect(shiftDate("2026-10-25", 1)).toBe("2026-10-26");
  });

  it("returns the input unchanged on malformed dates", () => {
    expect(shiftDate("not-a-date", 1)).toBe("not-a-date");
  });
});

describe("DatePickerWithArrows component", () => {
  it("calls onChange when prev arrow is clicked", () => {
    const onChange = vi.fn();
    render(<DatePickerWithArrows value="2026-05-13" onChange={onChange} />);
    fireEvent.click(screen.getByLabelText("Jour précédent"));
    expect(onChange).toHaveBeenCalledWith("2026-05-12");
  });

  it("calls onChange when next arrow is clicked", () => {
    const onChange = vi.fn();
    render(<DatePickerWithArrows value="2026-05-13" onChange={onChange} />);
    fireEvent.click(screen.getByLabelText("Jour suivant"));
    expect(onChange).toHaveBeenCalledWith("2026-05-14");
  });

  it("disables the ▶ arrow on the max day and the ◀ arrow on the min day", () => {
    const { rerender } = render(
      <DatePickerWithArrows value="2026-10-09" onChange={() => {}} min="2000-01-01" max="2026-10-09" />,
    );
    expect(screen.getByLabelText("Jour suivant")).toBeDisabled();
    expect(screen.getByLabelText("Jour précédent")).toBeEnabled();

    rerender(<DatePickerWithArrows value="2000-01-01" onChange={() => {}} min="2000-01-01" max="2026-10-09" />);
    expect(screen.getByLabelText("Jour précédent")).toBeDisabled();
    expect(screen.getByLabelText("Jour suivant")).toBeEnabled();
  });

  it("S3-WEB-23: the middle is the typed field; a day past max keeps the value and reports it", () => {
    const onChange = vi.fn();
    const onInvalid = vi.fn();
    render(
      <DatePickerWithArrows
        value="2026-10-09"
        onChange={onChange}
        min="2000-01-01"
        max="2026-10-09"
        today="2026-10-09"
        onInvalidChange={onInvalid}
      />,
    );
    const box = screen.getByRole("textbox") as HTMLInputElement;
    expect(box.value).toBe("09/10/2026");
    expect(document.querySelector('input[type="date"]')).toBeNull();
    fireEvent.change(box, { target: { value: "10/10/2026" } });
    expect(onInvalid).toHaveBeenLastCalledWith(true);
    fireEvent.change(box, { target: { value: "08/10/2026" } });
    expect(onChange).toHaveBeenLastCalledWith("2026-10-08");
    expect(onInvalid).toHaveBeenLastCalledWith(false);
  });

  it("disables controls when disabled prop is set", () => {
    render(<DatePickerWithArrows value="2026-05-13" onChange={() => {}} disabled />);
    expect(screen.getByLabelText("Jour précédent")).toBeDisabled();
    expect(screen.getByLabelText("Jour suivant")).toBeDisabled();
  });
});
