/**
 * J1-019 (po.md §7.1): offline, a click on an app link opens the Folio page "Mất mạng" with
 * "Thử lại", not the browser's error page. Online nothing changes; nothing is queued.
 */
import { useState } from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import vi_ from "@/messages/vi.json";
import { useDirtySnapshot, useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

import { OfflineNavigationGuard } from "../offline-navigation-guard";

// Paths held in variables: the hrefs stand for links Next.js draws as <a> (its Link), not pages to link here.
const INVOICES = "/vi/projects/p1/invoices";
const DOCUMENTS = "/vi/projects/p1/documents";

let online = true;
const linkClick = vi.fn((e: React.MouseEvent) => e.preventDefault());

// A form page with the unsaved-input guard of B11 (S3-WEB-13), as a quote form uses it.
function GuardedForm() {
  const [name, setName] = useState("");
  const unsaved = useDirtySnapshot(JSON.stringify([name]));
  const guard = useUnsavedChangesGuard(unsaved.isDirty);
  return (
    <div {...unsaved.trackProps}>
      <label>
        Tên
        <input value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      {guard.dialog}
    </div>
  );
}

function renderPage({ withForm = false }: { withForm?: boolean } = {}) {
  return render(
    <NextIntlClientProvider locale="vi" messages={vi_}>
      {withForm ? <GuardedForm /> : null}
      <a href="#main-content">skip</a>
      <a href={INVOICES} onClick={linkClick}>
        Chi phí
      </a>
      <a href="https://example.com/help">outside</a>
      <a href={DOCUMENTS} target="_blank" rel="noreferrer">
        new tab
      </a>
      <OfflineNavigationGuard />
    </NextIntlClientProvider>
  );
}

beforeEach(() => {
  online = true;
  push.mockReset();
  linkClick.mockClear();
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => online });
});
afterEach(() => {
  Reflect.deleteProperty(window.navigator, "onLine");
});

describe("OfflineNavigationGuard (J1-019)", () => {
  it("does nothing online: the link's own handler runs and no page is drawn", () => {
    renderPage();
    fireEvent.click(screen.getByText("Chi phí"));
    expect(linkClick).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("offline-page")).toBeNull();
  });

  it("offline, an app link opens 'Mất mạng' with 'Thử lại'; the link is not followed", () => {
    online = false;
    renderPage();
    const notCancelled = fireEvent.click(screen.getByText("Chi phí"));
    expect(notCancelled).toBe(false);
    expect(linkClick).not.toHaveBeenCalled();
    const page = screen.getByTestId("offline-page");
    expect(page).toHaveTextContent("Mất mạng");
    expect(page).toHaveTextContent(vi_.offlinePage.body);
    expect(screen.getByRole("dialog", { name: "Mất mạng" })).toBeInTheDocument();
    expect(screen.getByTestId("offline-page-retry")).toHaveTextContent("Thử lại");
    expect(push).not.toHaveBeenCalled();
  });

  it("leaves other sites, new tabs, modifier clicks and same-page links to the browser", () => {
    online = false;
    renderPage();
    fireEvent.click(screen.getByText("outside"));
    fireEvent.click(screen.getByText("new tab"));
    fireEvent.click(screen.getByText("skip"));
    fireEvent.click(screen.getByText("Chi phí"), { ctrlKey: true });
    expect(screen.queryByTestId("offline-page")).toBeNull();
  });

  it("'Thử lại' while still offline stays on the page; once online it opens the link and closes", () => {
    vi.useFakeTimers();
    try {
      online = false;
      renderPage();
      fireEvent.click(screen.getByText("Chi phí"));
      fireEvent.click(screen.getByTestId("offline-page-retry"));
      expect(push).not.toHaveBeenCalled();
      expect(screen.getByTestId("offline-page-retry")).toHaveAttribute("aria-busy", "true");
      act(() => {
        vi.advanceTimersByTime(700);
      });
      expect(screen.getByTestId("offline-page-retry")).not.toHaveAttribute("aria-busy");
      online = true;
      fireEvent.click(screen.getByTestId("offline-page-retry"));
      expect(push).toHaveBeenCalledWith(INVOICES);
      expect(screen.queryByTestId("offline-page")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("'Thử lại' on a form with typed input asks 'Rời trang này?' first (B11); the link opens only on 'Rời đi'", async () => {
    online = false;
    renderPage({ withForm: true });
    const input = screen.getByLabelText("Tên");
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "Nguyễn Văn A" } });

    fireEvent.click(screen.getByText("Chi phí"));
    online = true;
    fireEvent.click(screen.getByTestId("offline-page-retry"));
    const ask = await screen.findByRole("alertdialog");
    expect(ask).toHaveTextContent("Rời trang này?");
    expect(screen.queryByTestId("offline-page")).toBeNull();
    expect(push).not.toHaveBeenCalled();

    fireEvent.click(within(ask).getByRole("button", { name: "Ở lại" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(push).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Tên")).toHaveValue("Nguyễn Văn A");

    online = false;
    fireEvent.click(screen.getByText("Chi phí"));
    online = true;
    fireEvent.click(screen.getByTestId("offline-page-retry"));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Rời đi" }));
    expect(push).toHaveBeenCalledTimes(1);
    expect(push).toHaveBeenCalledWith(INVOICES);
  });

  it("'Đóng' and Escape return to the page on screen, which is not left", () => {
    online = false;
    renderPage();
    fireEvent.click(screen.getByText("Chi phí"));
    fireEvent.click(screen.getByTestId("offline-page-close"));
    expect(screen.queryByTestId("offline-page")).toBeNull();
    fireEvent.click(screen.getByText("Chi phí"));
    fireEvent.keyDown(screen.getByTestId("offline-page"), { key: "Escape" });
    expect(screen.queryByTestId("offline-page")).toBeNull();
    expect(push).not.toHaveBeenCalled();
    expect(screen.getByText("Chi phí")).toBeInTheDocument();
  });
});
