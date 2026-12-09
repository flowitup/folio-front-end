/**
 * ActivityDialog — a failed save shows the translated message, never ApiError's
 * raw "HTTP 400: BAD REQUEST" (nor a hard-coded English fallback).
 */
import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import fr from "@/messages/fr.json";
import { ApiError } from "@/lib/api/http";
import type { LaborActivity } from "@/types/labor";
import { ActivityDialog } from "../activity-dialog";

function renderDialog(
  onSave: (data: { date: string; title: string }) => Promise<void>,
  editActivity: LaborActivity | null = null
) {
  return render(
    <NextIntlClientProvider locale="fr" messages={fr} timeZone="Europe/Paris">
      <ActivityDialog
        open
        onOpenChange={vi.fn()}
        initialDate="2026-10-09"
        editActivity={editActivity}
        onSave={onSave}
      />
    </NextIntlClientProvider>
  );
}

describe("ActivityDialog — the date field (S3-WEB-23)", () => {
  it("a date text that is not a day cannot be saved, by the button or by the form", () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    renderDialog(onSave);
    fireEvent.change(screen.getByLabelText(fr.labor.activity.titleField), { target: { value: "Coulage dalle" } });
    const date = screen.getByLabelText(fr.labor.date) as HTMLInputElement;
    expect(date.value).toBe("09/10/2026");

    fireEvent.change(date, { target: { value: "31/11/2026" } });
    fireEvent.blur(date);

    expect(date.value).toBe("31/11/2026");
    // Compared whole: the fr text keeps its no-break space before ":" (words
    // row DF8), which getByText's whitespace folding would turn into a space.
    expect(document.querySelector('[data-slot="date-field-error"]')?.textContent).toBe(
      fr.dateField.errors.noSuchDay.replace("{month}", "11").replace("{days}", "30"),
    );
    const save = screen.getByRole("button", { name: fr.labor.save });
    expect(save).toBeDisabled();
    fireEvent.submit(date.closest("form")!);
    expect(onSave).not.toHaveBeenCalled();
  });

  it("an edited activity shows its date as text, without a calendar button", () => {
    renderDialog(vi.fn(), {
      id: "a-1",
      project_id: "p-1",
      date: "2026-10-07",
      title: "Coulage dalle",
    } as LaborActivity);
    const date = screen.getByLabelText(fr.labor.date) as HTMLInputElement;
    expect(date).toBeDisabled();
    expect(date.value).toBe("07/10/2026");
    expect(screen.queryByRole("button", { name: fr.dateField.openCalendar })).toBeNull();
  });
});

describe("ActivityDialog — one today (TL should-fix of 23:25Z, PO W4-7)", () => {
  it("a UTC browser at 23:30Z: the first date, the grid's today and \"Aujourd'hui\" are the browser's day, not Paris'", () => {
    const tz = process.env.TZ;
    process.env.TZ = "UTC";
    vi.useFakeTimers({ toFake: ["Date"] });
    // 23:30 on the 8th in the browser, already 00:30 on the 9th in Paris.
    vi.setSystemTime(new Date("2026-12-08T23:30:00Z"));
    try {
      render(
        <NextIntlClientProvider locale="fr" messages={fr} timeZone="Europe/Paris">
          <ActivityDialog open onOpenChange={vi.fn()} editActivity={null} onSave={vi.fn()} />
        </NextIntlClientProvider>
      );
      const date = screen.getByLabelText(fr.labor.date) as HTMLInputElement;
      expect(date.value).toBe("08/12/2026");

      fireEvent.click(screen.getByRole("button", { name: fr.dateField.openCalendar }));
      expect(document.querySelector("[role=gridcell][data-today]")).toHaveAttribute("data-day", "2026-12-08");
      fireEvent.click(screen.getByRole("button", { name: fr.dateField.today }));
      expect(date.value).toBe("08/12/2026");
    } finally {
      vi.useRealTimers();
      if (tz === undefined) delete process.env.TZ;
      else process.env.TZ = tz;
    }
  });
});

describe("ActivityDialog — save failure", () => {
  it("shows the translated message for an API error", async () => {
    const onSave = vi.fn().mockRejectedValue(new ApiError("HTTP 400: BAD REQUEST", 400, { error: "ValidationError" }));
    renderDialog(onSave);

    fireEvent.change(screen.getByLabelText(fr.labor.activity.titleField), { target: { value: "Coulage dalle" } });
    fireEvent.click(screen.getByRole("button", { name: fr.labor.save }));

    await waitFor(() => expect(screen.getByText(fr.labor.activity.saveFailed)).toBeInTheDocument());
    expect(screen.queryByText(/HTTP 400/)).toBeNull();
  });
});
