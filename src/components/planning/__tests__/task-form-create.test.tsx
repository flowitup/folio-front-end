/**
 * TaskForm in create mode: a Status field showing the lane (mobile parity),
 * due dates bounded like the API (2000–2100) with their own message, typed
 * in the web date field (a non-date is not saved), the
 * title focused only when creating, and "dirty" reported as soon as
 * something is typed so the create dialog can ask before discarding it.
 */

import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import en from "@/messages/en.json";
import { TaskForm } from "../task-form";
import type { Task } from "@/types/task";

function renderForm(props: Partial<React.ComponentProps<typeof TaskForm>> = {}) {
  const onSubmit = vi.fn();
  const onDirtyChange = vi.fn();
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <TaskForm onSubmit={onSubmit} onCancel={vi.fn()} onDirtyChange={onDirtyChange} {...props} />
    </NextIntlClientProvider>
  );
  return { onSubmit, onDirtyChange };
}

describe("TaskForm — create mode", () => {
  it("shows the lane as the Status and sends it", async () => {
    const { onSubmit } = renderForm({ defaultStatus: "in_progress" });
    expect(screen.getByLabelText(en.planning.statusLabel)).toHaveTextContent(en.planning.column.in_progress);
    await userEvent.type(screen.getByLabelText(en.planning.titleLabel), "Pour slab");
    await userEvent.click(screen.getByRole("button", { name: en.planning.save }));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ status: "in_progress" }));
  });

  it("refuses a due date outside 2000–2100 with a message about the date", async () => {
    const { onSubmit } = renderForm({ defaultStatus: "todo" });
    await userEvent.type(screen.getByLabelText(en.planning.titleLabel), "Pour slab");
    // The typed date field (S3-WEB-23) passes a year outside the API's up to
    // the form, which words it itself (po.md §7.2, W4-13).
    const box = screen.getByLabelText(en.planning.dueDateLabel);
    await userEvent.type(box, "01/01/2101");
    await userEvent.tab();
    const form = screen.getByRole("button", { name: en.planning.save }).closest("form");
    fireEvent.submit(form as HTMLFormElement);
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent(en.planning.errors.dueDate);
    // One message at a time: the field adds none of its own; the text stays as typed.
    expect(document.querySelector('[data-slot="date-field-error"]')).toBeNull();
    expect(box).toHaveValue("01/01/2101");
    expect(box).toHaveAttribute("aria-invalid", "true");
    expect(box.getAttribute("aria-describedby")).toContain("due-date-error");
  });

  it("does not save a typed text that is not a date, and says why under the box", async () => {
    const { onSubmit } = renderForm({ defaultStatus: "todo" });
    await userEvent.type(screen.getByLabelText(en.planning.titleLabel), "Pour slab");
    const box = screen.getByLabelText(en.planning.dueDateLabel);
    const save = screen.getByRole("button", { name: en.planning.save });
    // First a year the form refuses: its own line.
    await userEvent.type(box, "01/01/1999");
    await userEvent.tab();
    fireEvent.submit(save.closest("form") as HTMLFormElement);
    expect(screen.getByRole("alert")).toHaveTextContent(en.planning.errors.dueDate);
    // Then a day that does not exist: the field's message replaces the form's.
    await userEvent.clear(box);
    await userEvent.type(box, "31/02/2027");
    await userEvent.tab();
    expect(box).toHaveValue("31/02/2027");
    expect(box).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByText(en.dateField.errors.noSuchDay.replace("{month}", "2").replace("{days}", "28"))).toBeInTheDocument();
    expect(screen.queryByText(en.planning.errors.dueDate)).toBeNull();
    expect(save).toBeDisabled();
    fireEvent.submit(save.closest("form") as HTMLFormElement);
    expect(onSubmit).not.toHaveBeenCalled();
    // A real date saves, sent as the day it reads.
    await userEvent.clear(box);
    await userEvent.type(box, "07/12/2026");
    await userEvent.tab();
    expect(save).toBeEnabled();
    await userEvent.click(save);
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ due_date: "2026-12-07" }));
  });

  it("focuses the title and reports dirty once something is typed", async () => {
    const { onDirtyChange } = renderForm({ defaultStatus: "todo" });
    expect(screen.getByLabelText(en.planning.titleLabel)).toHaveFocus();
    expect(onDirtyChange).toHaveBeenLastCalledWith(false);
    await userEvent.type(screen.getByLabelText(en.planning.titleLabel), "x");
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);
  });

  it("does not focus the title when opening an existing task", () => {
    const task: Task = {
      id: "t1",
      project_id: "p1",
      title: "Existing",
      description: null,
      status: "todo",
      priority: "medium",
      due_date: null,
      labels: [],
      assignee_id: null,
      position: 0,
      created_by: "u1",
      created_at: "2026-10-01T00:00:00",
      updated_at: "2026-10-01T00:00:00",
    } as unknown as Task;
    renderForm({ initial: task });
    expect(screen.getByLabelText(en.planning.titleLabel)).not.toHaveFocus();
    expect(screen.queryByLabelText(en.planning.statusLabel)).toBeNull();
  });
});
