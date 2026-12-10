/**
 * S3-WEB-23 (po.md §7.2, D3's design/date-field): the typed field, its five
 * messages, the grid in the popover, the three languages, the keyboard path
 * and "today" under a fixed clock (23:30 and 00:30, Paris and UTC). Words
 * come from the real message files.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { useState } from "react";
import enMessages from "@/messages/en.json";
import frMessages from "@/messages/fr.json";
import viMessages from "@/messages/vi.json";
import { DateField, type DateFieldProps } from "../date-field";
import { dayKeyToLocalDate, localDateToDayKey } from "../date-field-grid";

const MESSAGES = { vi: viMessages, fr: frMessages, en: enMessages } as const;
type Lang = keyof typeof MESSAGES;

/** The field in a parent that keeps the value, as a call site does. */
function Harness(
  props: Partial<DateFieldProps> & { initial?: string; lang?: Lang; spy?: (v: string) => void }
) {
  const { initial = "", lang = "vi", spy, ...rest } = props;
  const [value, setValue] = useState(initial);
  return (
    <NextIntlClientProvider locale={lang} messages={MESSAGES[lang]} timeZone="Europe/Paris">
      <label htmlFor="d">Ngày</label>
      <DateField
        id="d"
        value={value}
        onChange={(next) => {
          spy?.(next);
          setValue(next);
        }}
        {...rest}
      />
      <output data-testid="stored">{value}</output>
    </NextIntlClientProvider>
  );
}

function box(): HTMLInputElement {
  return screen.getByLabelText("Ngày") as HTMLInputElement;
}

function weekdayHeads(dialog: HTMLElement): (string | null)[] {
  return Array.from(dialog.querySelectorAll("thead th")).map((h) => h.textContent);
}

function typeInto(text: string) {
  // Key by key, as a person types: the slashes are added on the way.
  let current = box().value;
  for (const ch of text) {
    current = current + ch;
    fireEvent.change(box(), { target: { value: current } });
    current = box().value;
  }
}

beforeEach(() => {
  // A fixed clock: Tuesday 8 December 2026, 10:00 in Paris.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-08T09:00:00Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("DateField: the box", () => {
  it("shows the value as 07/12/2026 and the placeholder when empty", () => {
    const { unmount } = render(<Harness initial="2026-12-07" />);
    expect(box().value).toBe("07/12/2026");
    expect(box()).toHaveAttribute("inputmode", "numeric");
    unmount();
    render(<Harness />);
    expect(box().value).toBe("");
    expect(box()).toHaveAttribute("placeholder", "ngày/tháng/năm");
  });

  it("07122026 typed reads 07/12/2026 and is passed up at once", () => {
    const spy = vi.fn();
    render(<Harness spy={spy} />);
    typeInto("07122026");
    expect(box().value).toBe("07/12/2026");
    expect(spy).toHaveBeenLastCalledWith("2026-12-07");
    expect(screen.getByTestId("stored")).toHaveTextContent("2026-12-07");
  });

  it("7/12/26 is read on blur and written back in full", () => {
    const spy = vi.fn();
    render(<Harness spy={spy} />);
    typeInto("7/12/26");
    expect(spy).not.toHaveBeenCalled();
    fireEvent.blur(box());
    expect(spy).toHaveBeenLastCalledWith("2026-12-07");
    expect(box().value).toBe("07/12/2026");
  });

  it("Enter reads the box too; a pasted 2026-12-07 is accepted", () => {
    render(<Harness />);
    fireEvent.change(box(), { target: { value: "2026-12-07" } });
    fireEvent.keyDown(box(), { key: "Enter" });
    expect(box().value).toBe("07/12/2026");
    expect(screen.getByTestId("stored")).toHaveTextContent("2026-12-07");
  });

  it("emptying an optional field passes \"\"", () => {
    const spy = vi.fn();
    render(<Harness initial="2026-12-07" spy={spy} />);
    fireEvent.change(box(), { target: { value: "" } });
    fireEvent.blur(box());
    expect(spy).toHaveBeenLastCalledWith("");
    expect(box().value).toBe("");
  });

  it("an emptied box is an empty value at once, before any blur (a form's required check sees it)", () => {
    const spy = vi.fn();
    render(<Harness initial="2026-12-07" spy={spy} />);
    fireEvent.change(box(), { target: { value: "" } });
    expect(spy).toHaveBeenLastCalledWith("");
    expect(screen.getByTestId("stored")).toHaveTextContent("");
  });

  it("a day set by the parent while a wrong text is typed replaces that text", () => {
    function Arrow() {
      const [value, setValue] = useState("2026-12-07");
      return (
        <NextIntlClientProvider locale="vi" messages={viMessages} timeZone="Europe/Paris">
          <label htmlFor="d">Ngày</label>
          <DateField id="d" value={value} onChange={setValue} />
          <button type="button" onClick={() => setValue("2026-12-06")}>
            ◀
          </button>
        </NextIntlClientProvider>
      );
    }
    render(<Arrow />);
    fireEvent.change(box(), { target: { value: "31/11/2026" } });
    fireEvent.blur(box());
    expect(box().value).toBe("31/11/2026");
    fireEvent.click(screen.getByRole("button", { name: "◀" }));
    expect(box().value).toBe("06/12/2026");
    expect(box()).not.toHaveAttribute("aria-invalid");
  });

  it("unmounted while its text is wrong, it reports false (a dialog reopens with its save open)", () => {
    const invalid = vi.fn();
    const { unmount } = render(<Harness initial="2026-12-01" onInvalidChange={invalid} />);
    fireEvent.change(box(), { target: { value: "31/11/2026" } });
    expect(invalid).toHaveBeenLastCalledWith(true);
    unmount();
    expect(invalid).toHaveBeenLastCalledWith(false);
  });

  it("a parent that refuses \"\" gets its date back in the box", () => {
    function Refusing() {
      const [value, setValue] = useState("2026-12-07");
      return (
        <NextIntlClientProvider locale="vi" messages={viMessages} timeZone="Europe/Paris">
          <label htmlFor="d">Ngày</label>
          <DateField id="d" value={value} onChange={(v) => v && setValue(v)} />
        </NextIntlClientProvider>
      );
    }
    render(<Refusing />);
    fireEvent.change(box(), { target: { value: "" } });
    fireEvent.blur(box());
    expect(box().value).toBe("07/12/2026");
  });
});

describe("DateField: what is refused, and the message under the box", () => {
  it.each([
    ["31/11/2026", "Ngày không có: tháng 11 chỉ có 30 ngày."],
    ["29/02/2026", "Ngày không có: tháng 2 chỉ có 28 ngày."],
    ["07/13/2026", "Tháng phải từ 1 đến 12. Gõ dạng 07/12/2026."],
    ["abc", "Gõ ngày dạng 07/12/2026 hoặc chọn trên lịch."],
    ["00/12/2026", "Gõ ngày dạng 07/12/2026 hoặc chọn trên lịch."],
    // No bound from the caller: the API's years (TL should-fix 2).
    ["07/12/0026", "Chọn ngày từ 01/01/2000 đến 31/12/2100."],
  ])("%s → %s; the text stays, nothing is passed up", (typed, message) => {
    const spy = vi.fn();
    const invalid = vi.fn();
    render(<Harness initial="2026-12-01" spy={spy} onInvalidChange={invalid} />);
    fireEvent.change(box(), { target: { value: typed } });
    // Blocked at once, worded after the blur.
    expect(invalid).toHaveBeenLastCalledWith(true);
    expect(box().validity.customError).toBe(true);
    fireEvent.blur(box());
    expect(box().value).toBe(typed);
    expect(spy).not.toHaveBeenCalled();
    expect(screen.getByTestId("stored")).toHaveTextContent("2026-12-01");
    const error = screen.getByText(message);
    expect(box()).toHaveAttribute("aria-invalid", "true");
    expect(box().getAttribute("aria-describedby")).toContain(error.closest("p")!.id);
  });

  it("29/02/2028 exists", () => {
    render(<Harness />);
    typeInto("29022028");
    fireEvent.blur(box());
    expect(screen.getByTestId("stored")).toHaveTextContent("2028-02-29");
    expect(box()).not.toHaveAttribute("aria-invalid");
  });

  it("after today when today is the last day: \"Chọn ngày đến 08/12/2026 (hôm nay).\"", () => {
    render(<Harness min="2000-01-01" max="2026-12-08" />);
    typeInto("09122026");
    fireEvent.blur(box());
    expect(screen.getByText("Chọn ngày đến 08/12/2026 (hôm nay).")).toBeInTheDocument();
    expect(screen.getByTestId("stored")).toHaveTextContent("");
  });

  it("before the first day: \"Chọn ngày từ 01/01/2000 đến 08/12/2026.\"", () => {
    render(<Harness min="2000-01-01" max="2026-12-08" />);
    typeInto("31121999");
    fireEvent.blur(box());
    expect(screen.getByText("Chọn ngày từ 01/01/2000 đến 08/12/2026.")).toBeInTheDocument();
  });

  it("rangeMessage=\"form\": the date is passed up and the form keeps its own words", () => {
    const spy = vi.fn();
    render(<Harness min="2026-12-07" rangeMessage="form" spy={spy} />);
    typeInto("01122026");
    fireEvent.blur(box());
    expect(spy).toHaveBeenLastCalledWith("2026-12-01");
    expect(screen.queryByText(/Chọn ngày/)).toBeNull();
  });

  it("one line under the box: the message replaces the help line", () => {
    render(<Harness helpLine />);
    const help = screen.getByText("Gõ ngày dạng 07/12/2026 hoặc chọn trên lịch");
    expect(box().getAttribute("aria-describedby")).toBe(help.id);
    fireEvent.change(box(), { target: { value: "abc" } });
    fireEvent.blur(box());
    expect(screen.queryByText("Gõ ngày dạng 07/12/2026 hoặc chọn trên lịch")).toBeNull();
    expect(screen.getByText("Gõ ngày dạng 07/12/2026 hoặc chọn trên lịch.")).toBeInTheDocument();
  });

  it("a call site's own hint stands where the help line would: kept with its id, replaced by a message, kept when disabled", () => {
    const hint = { id: "own-hint", text: "Không bắt buộc." };
    const { unmount } = render(<Harness hint={hint} />);
    expect(screen.getByText("Không bắt buộc.").id).toBe("own-hint");
    expect(box().getAttribute("aria-describedby")).toBe("own-hint");
    expect(screen.queryByText("Gõ ngày dạng 07/12/2026 hoặc chọn trên lịch")).toBeNull();
    fireEvent.change(box(), { target: { value: "31/11/2026" } });
    fireEvent.blur(box());
    expect(screen.queryByText("Không bắt buộc.")).toBeNull();
    expect(screen.getByText("Ngày không có: tháng 11 chỉ có 30 ngày.")).toBeInTheDocument();
    unmount();
    render(<Harness hint={hint} disabled initial="2026-12-07" />);
    expect(screen.getByText("Không bắt buộc.")).toBeInTheDocument();
    expect(box().getAttribute("aria-describedby")).toBe("own-hint");
  });

  it("fixing the text clears the message and unblocks", () => {
    const invalid = vi.fn();
    render(<Harness onInvalidChange={invalid} />);
    fireEvent.change(box(), { target: { value: "31/11/2026" } });
    fireEvent.blur(box());
    fireEvent.change(box(), { target: { value: "30/11/2026" } });
    fireEvent.blur(box());
    expect(invalid).toHaveBeenLastCalledWith(false);
    expect(screen.queryByText(/Ngày không có/)).toBeNull();
    expect(box().value).toBe("30/11/2026");
    expect(box().validity.customError).toBe(false);
  });
});

describe("DateField: disabled", () => {
  it("reads as text, with no calendar button", () => {
    render(<Harness initial="2026-12-07" disabled />);
    expect(box().value).toBe("07/12/2026");
    expect(box()).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Mở lịch" })).toBeNull();
  });
});

describe("DateField: the grid", () => {
  it("keeps the grid 7 × 40 px wide on desktop, full width under 640 px: a w-full grid in the w-auto popover measured 1 000 000 px in Chrome", () => {
    render(<Harness initial="2026-12-07" />);
    fireEvent.click(screen.getByRole("button", { name: "Mở lịch" }));
    const root = screen.getByRole("grid").closest('[class*="w-[280px]"]');
    expect(root).not.toBeNull();
    expect(root?.className.split(" ")).toEqual(expect.arrayContaining(["w-[280px]", "max-sm:w-full"]));
  });

  it("opens from \"Mở lịch\": caption, weekdays from Monday, today marked, picks a day", () => {
    render(<Harness initial="2026-12-07" />);
    const button = screen.getByRole("button", { name: "Mở lịch" });
    expect(button).toHaveAttribute("aria-haspopup", "dialog");
    fireEvent.click(button);
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Tháng 12 năm 2026")).toBeInTheDocument();
    // DayPicker hides the weekday row from screen readers (each day button
    // carries its full name), so the heads are read from the markup.
    const heads = weekdayHeads(dialog);
    expect(heads).toEqual(["T2", "T3", "T4", "T5", "T6", "T7", "CN"]);
    expect(
      within(dialog).getByRole("button", { name: "Hôm nay, Thứ Ba 8 tháng 12 năm 2026" })
    ).toBeInTheDocument();
    // The chosen day is marked by more than colour: aria-selected on its cell.
    const chosen = within(dialog).getByRole("button", { name: "Thứ Hai 7 tháng 12 năm 2026" });
    expect(chosen.closest("[role=gridcell]")).toHaveAttribute("aria-selected", "true");

    fireEvent.click(within(dialog).getByRole("button", { name: "Thứ Sáu 18 tháng 12 năm 2026" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(box().value).toBe("18/12/2026");
    expect(screen.getByTestId("stored")).toHaveTextContent("2026-12-18");
  });

  it("\"Hôm nay\" with the near-day form picks today", () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "Mở lịch" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Thứ Ba 8/12")).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Hôm nay" }));
    expect(screen.getByTestId("stored")).toHaveTextContent("2026-12-08");
  });

  it("days after max are disabled, the next month is closed, and month buttons are named", () => {
    render(<Harness min="2000-01-01" max="2026-12-08" />);
    fireEvent.click(screen.getByRole("button", { name: "Mở lịch" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("button", { name: "Thứ Tư 9 tháng 12 năm 2026" })).toBeDisabled();
    expect(within(dialog).getByRole("button", { name: "Tháng sau" })).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(within(dialog).getByRole("button", { name: "Tháng trước" }));
    expect(within(dialog).getByText("Tháng 11 năm 2026")).toBeInTheDocument();
  });

  it("\"Hôm nay\" is hidden when today is not allowed", () => {
    render(<Harness max="2026-11-30" initial="2026-11-02" />);
    fireEvent.click(screen.getByRole("button", { name: "Mở lịch" }));
    expect(within(screen.getByRole("dialog")).queryByRole("button", { name: "Hôm nay" })).toBeNull();
  });

  it("Escape closes without a change", () => {
    render(<Harness initial="2026-12-07" />);
    fireEvent.click(screen.getByRole("button", { name: "Mở lịch" }));
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByTestId("stored")).toHaveTextContent("2026-12-07");
  });

  it("Alt+↓ in the box opens the grid", () => {
    render(<Harness initial="2026-12-07" />);
    fireEvent.keyDown(box(), { key: "ArrowDown", altKey: true });
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("the grid opens on the month of a typed valid date", () => {
    render(<Harness />);
    fireEvent.change(box(), { target: { value: "15/03/2027" } });
    fireEvent.keyDown(box(), { key: "ArrowDown", altKey: true });
    expect(within(screen.getByRole("dialog")).getByText("Tháng 3 năm 2027")).toBeInTheDocument();
  });
});

describe("DateField: French and English UI", () => {
  it.each([
    ["fr", "décembre 2026", ["lu", "ma", "me", "je", "ve", "sa", "di"], "jj/mm/aaaa", "Ouvrir le calendrier"],
    ["en", "December 2026", ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"], "dd/mm/yyyy", "Open calendar"],
  ] as const)("%s: %s, weekdays from Monday, the box still reads 07/12/2026", (lang, caption, heads, placeholder, open) => {
    render(<Harness lang={lang} initial="2026-12-07" />);
    expect(box().value).toBe("07/12/2026");
    fireEvent.change(box(), { target: { value: "" } });
    expect(box()).toHaveAttribute("placeholder", placeholder);
    fireEvent.blur(box());
    fireEvent.click(screen.getByRole("button", { name: open }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText(caption)).toBeInTheDocument();
    expect(weekdayHeads(dialog)).toEqual(heads);
  });
});

describe("DateField: a calendar day under a fixed clock", () => {
  it.each([
    // [clock (UTC), Paris day the field calls today]
    ["2026-12-07T22:30:00Z", "2026-12-07"], // 23:30 in Paris
    ["2026-12-07T23:30:00Z", "2026-12-08"], // 00:30 in Paris
    ["2026-12-08T23:30:00Z", "2026-12-09"], // 23:30 UTC = 00:30 Paris
    ["2026-12-08T00:30:00Z", "2026-12-08"], // 00:30 UTC = 01:30 Paris
  ])("at %s \"Hôm nay\" picks %s", (clock, day) => {
    vi.setSystemTime(new Date(clock));
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "Mở lịch" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Hôm nay" }));
    expect(screen.getByTestId("stored")).toHaveTextContent(day);
  });

  it("a day key and its grid date go round without a shift, at both ends of the day", () => {
    for (const day of ["2026-12-07", "2026-03-29", "2026-10-25", "2000-01-01", "2100-12-31"]) {
      expect(localDateToDayKey(dayKeyToLocalDate(day))).toBe(day);
    }
    expect(localDateToDayKey(new Date(2026, 11, 7, 0, 0))).toBe("2026-12-07");
    expect(localDateToDayKey(new Date(2026, 11, 7, 23, 59))).toBe("2026-12-07");
  });

  it("a call site's today (the labour picker's local day) wins over the Paris day", () => {
    vi.setSystemTime(new Date("2026-12-07T23:30:00Z"));
    render(<Harness today="2026-12-07" max="2026-12-07" />);
    typeInto("08122026");
    act(() => {
      fireEvent.blur(box());
    });
    expect(screen.getByText("Chọn ngày đến 07/12/2026 (hôm nay).")).toBeInTheDocument();
  });
});

describe("DateField: TL should-fixes on b02ff135", () => {
  it("adds no slash when a digit goes in the middle, and keeps it there (gate C15)", () => {
    render(<Harness />);
    fireEvent.change(box(), { target: { value: "0712" } });
    expect(box().value).toBe("07/12/");
    // The last slash deleted, then "3" typed between "07" and "12".
    fireEvent.change(box(), { target: { value: "0712" } });
    fireEvent.change(box(), { target: { value: "07312", selectionStart: 3, selectionEnd: 3 } });
    expect(box().value).toBe("07312");
  });

  it("refuses a year outside 2000 to 2100 even when the form words its own bounds", () => {
    const spy = vi.fn();
    render(<Harness initial="2026-12-01" spy={spy} rangeMessage="form" min="2026-01-01" />);
    fireEvent.change(box(), { target: { value: "07/12/0026" } });
    fireEvent.blur(box());
    expect(spy).not.toHaveBeenCalled();
    expect(screen.getByText("Chọn ngày từ 01/01/2000 đến 31/12/2100.")).toBeInTheDocument();
    // The caller's own bound stays the form's to word.
    fireEvent.change(box(), { target: { value: "07/12/2025" } });
    fireEvent.blur(box());
    expect(spy).toHaveBeenLastCalledWith("2025-12-07");
  });

  it("leaves those years to a form whose own bounds are them (invoice form, po.md §7.2 input 6)", () => {
    const spy = vi.fn();
    render(
      <Harness initial="2026-12-01" spy={spy} rangeMessage="form" min="2000-01-01" max="2100-12-31" />
    );
    fireEvent.change(box(), { target: { value: "07/12/1999" } });
    fireEvent.blur(box());
    expect(spy).toHaveBeenLastCalledWith("1999-12-07");
    fireEvent.change(box(), { target: { value: "07/12/2101" } });
    fireEvent.blur(box());
    expect(spy).toHaveBeenLastCalledWith("2101-12-07");
    expect(screen.queryByText(/Chọn ngày/)).toBeNull();
    expect(box()).not.toHaveAttribute("aria-invalid");
  });

  it("speaks the message from a polite live region that stays mounted", () => {
    render(<Harness initial="2026-12-01" />);
    const live = document.querySelector('[data-slot="date-field-live"]');
    expect(live).toHaveAttribute("aria-live", "polite");
    expect(live).toBeEmptyDOMElement();
    fireEvent.change(box(), { target: { value: "31/11/2026" } });
    fireEvent.keyDown(box(), { key: "Enter" });
    expect(live).toHaveTextContent("Ngày không có: tháng 11 chỉ có 30 ngày.");
  });
});

describe("DateField: D3's typing rules (design/date-field/date-field-typing-1280)", () => {
  it("(a) 07 then a habitual slash reads 07/, never 07//, and goes on to 07/12/2026", async () => {
    const user = userEvent.setup();
    const spy = vi.fn();
    render(<Harness spy={spy} />);
    await user.click(box());
    await user.keyboard("07/");
    expect(box().value).toBe("07/");
    await user.keyboard("12/2026");
    expect(box().value).toBe("07/12/2026");
    expect(spy).toHaveBeenLastCalledWith("2026-12-07");
  });

  it("a shorter text from a composition (Android backspace) stays as typed: no slash comes back (TL 23:38Z)", () => {
    render(<Harness />);
    fireEvent.change(box(), { target: { value: "07" } });
    expect(box().value).toBe("07/");
    fireEvent.input(box(), { target: { value: "07" }, inputType: "insertCompositionText" });
    expect(box().value).toBe("07");
  });

  it("(b) Tab into a box with a date selects it whole; typing 5 starts again at 05/", async () => {
    const user = userEvent.setup();
    const spy = vi.fn();
    render(<Harness initial="2026-12-02" spy={spy} />);
    await user.tab();
    expect(box()).toHaveFocus();
    expect([box().selectionStart, box().selectionEnd]).toEqual([0, 10]);
    await user.keyboard("5");
    expect(box().value).toBe("05/");
    await user.keyboard("122026");
    expect(box().value).toBe("05/12/2026");
    expect(spy).toHaveBeenLastCalledWith("2026-12-05");
  });
});
