/**
 * S3-WEB-13 (B11, po.md §12 line 11 part 2): leaving a form with unsaved input
 * asks first; a form that is untouched, changed back or just saved never asks.
 */
import { useState } from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, within, act } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import viMessages from "@/messages/vi.json";
import {
  LEAVE_RELEASE_MS,
  requestLeave,
  useDirtySnapshot,
  useUnsavedChangesGuard,
} from "@/hooks/use-unsaved-changes-guard";

const push = vi.fn();
// Hrefs as values: the test stands in for next/link's own anchors.
const PROJECTS_HREF = "/vi/projects";
const SAME_PAGE_HREF = "/vi/billing/devis/new#items";
const FILE_HREF = "/vi/files/x.pdf";

function Form({ prefilled = "" }: { prefilled?: string }) {
  const [name, setName] = useState(prefilled);
  const unsaved = useDirtySnapshot(JSON.stringify([name]));
  const guard = useUnsavedChangesGuard(unsaved.isDirty);
  return (
    <div {...unsaved.trackProps}>
      <label>
        Tên
        <input value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <button type="button" onClick={() => setName("Tự điền")}>
        Fill
      </button>
      <button type="button" onClick={unsaved.markSaved}>
        Save
      </button>
      <button type="button" onClick={() => guard.leave(() => push("/vi/billing/devis"))}>
        Back arrow
      </button>
      {/* As next/link does: its own click handler pushes the route. */}
      <a
        href={PROJECTS_HREF}
        onClick={(e) => {
          e.preventDefault();
          push(PROJECTS_HREF);
        }}
      >
        Công trình
      </a>
      <a href={SAME_PAGE_HREF}>Same page</a>
      <a href={FILE_HREF} target="_blank" rel="noreferrer">
        New tab
      </a>
      {guard.dialog}
    </div>
  );
}

function renderForm(props: { prefilled?: string } = {}) {
  return render(
    <NextIntlClientProvider locale="vi" messages={viMessages}>
      <Form {...props} />
    </NextIntlClientProvider>
  );
}

function type(value: string) {
  const input = screen.getByLabelText("Tên");
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value } });
}

function clickLink(name: string) {
  const link = screen.getByRole("link", { name });
  const event = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 });
  act(() => {
    link.dispatchEvent(event);
  });
  return event;
}

beforeEach(() => {
  push.mockReset();
  window.history.replaceState(null, "", "/vi/billing/devis/new");
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("useUnsavedChangesGuard: links", () => {
  it("an untouched form lets a link go without a question", () => {
    renderForm();
    clickLink("Công trình");
    expect(push).toHaveBeenCalledWith("/vi/projects");
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("typed input holds the link and asks with the owner's words; focus on “Ở lại”", async () => {
    renderForm();
    type("Nguyễn Văn A");
    clickLink("Công trình");
    expect(push).not.toHaveBeenCalled();
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("Rời trang này?");
    expect(dialog).toHaveTextContent("Bạn có thay đổi chưa lưu. Nếu rời đi, các thay đổi sẽ mất.");
    await waitFor(() => expect(within(dialog).getByRole("button", { name: "Ở lại" })).toHaveFocus());
    expect(push).not.toHaveBeenCalled();
  });

  it("“Ở lại” and Escape keep the page and the text; “Rời đi” goes to the link", async () => {
    renderForm();
    type("Nguyễn Văn A");
    clickLink("Công trình");
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Ở lại" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(push).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Tên")).toHaveValue("Nguyễn Văn A");

    clickLink("Công trình");
    fireEvent.keyDown(await screen.findByRole("alertdialog"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(push).not.toHaveBeenCalled();

    clickLink("Công trình");
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Rời đi" }));
    expect(push).toHaveBeenCalledTimes(1);
    expect(push).toHaveBeenCalledWith("/vi/projects");
  });

  it("a link to the same page, or to a new tab, is not asked", () => {
    renderForm();
    type("Nguyễn Văn A");
    expect(clickLink("Same page").defaultPrevented).toBe(false);
    expect(clickLink("New tab").defaultPrevented).toBe(false);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
});

describe("useUnsavedChangesGuard: after “Rời đi”", () => {
  it("asks again if the form is still on screen once the move had its time (a failed or same-route move)", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      renderForm();
      type("Nguyễn Văn A");
      const go = vi.fn();
      act(() => requestLeave(go));
      fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Rời đi" }));
      expect(go).toHaveBeenCalledTimes(1);
      // Right after "Rời đi", the move itself is not asked again.
      act(() => requestLeave(go));
      expect(go).toHaveBeenCalledTimes(2);
      // The form is still here later: unsaved input is guarded again.
      act(() => {
        vi.advanceTimersByTime(LEAVE_RELEASE_MS + 10);
      });
      act(() => requestLeave(go));
      expect(go).toHaveBeenCalledTimes(2);
      expect(await screen.findByRole("alertdialog")).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("useDirtySnapshot", () => {
  it("values the form fills in by itself before the first touch do not count", () => {
    renderForm({ prefilled: "Mẫu" });
    // A template or a copy: the field holds text, but the user typed nothing.
    clickLink("Công trình");
    expect(push).toHaveBeenCalledTimes(1);
  });

  it("changing a value back is not a change; a save clears the question", () => {
    renderForm({ prefilled: "Mẫu" });
    type("Mẫu 2");
    type("Mẫu");
    clickLink("Công trình");
    expect(push).toHaveBeenCalledTimes(1);
    type("Mẫu 3");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    clickLink("Công trình");
    expect(push).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
});

describe("useUnsavedChangesGuard: back arrow, switcher, tab close", () => {
  it("the form's own back arrow asks, then goes on “Rời đi”", async () => {
    renderForm();
    type("Nguyễn Văn A");
    fireEvent.click(screen.getByRole("button", { name: "Back arrow" }));
    expect(push).not.toHaveBeenCalled();
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Rời đi" }));
    expect(push).toHaveBeenCalledWith("/vi/billing/devis");
  });

  it("requestLeave (the site switcher) asks only while a form holds unsaved input", async () => {
    renderForm();
    const go = vi.fn();
    act(() => requestLeave(go));
    expect(go).toHaveBeenCalledTimes(1);

    type("Nguyễn Văn A");
    act(() => requestLeave(go));
    expect(go).toHaveBeenCalledTimes(1);
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Rời đi" }));
    expect(go).toHaveBeenCalledTimes(2);
  });

  it("closing or reloading the tab gets the browser's own prompt only when there is unsaved input", () => {
    renderForm();
    const clean = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(clean);
    expect(clean.defaultPrevented).toBe(false);

    type("Nguyễn Văn A");
    const dirty = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(dirty);
    expect(dirty.defaultPrevented).toBe(true);
  });
});
