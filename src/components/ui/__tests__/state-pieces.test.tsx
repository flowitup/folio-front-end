/**
 * Shared loading, empty, error and offline pieces (S3-WEB-2, L12, design-spec
 * §2.6). Texts come from the caller; these tests pin the roles, the retry
 * behaviour and the tokens each piece is drawn with.
 */
import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fireEvent, render, screen } from "@testing-library/react";
import { Inbox } from "lucide-react";
import { Skeleton } from "../skeleton";
import { ErrorState } from "../error-state";
import { EmptyState } from "../empty-state";
import { OfflineNote } from "../offline-note";

const css = readFileSync(path.resolve(__dirname, "../../../app/globals.css"), "utf8");

describe("Skeleton", () => {
  it("is a quiet block hidden from screen readers", () => {
    render(<Skeleton className="h-7 w-36" data-testid="sk" />);
    const block = screen.getByTestId("sk");
    expect(block).toHaveAttribute("aria-hidden", "true");
    expect(block).toHaveClass("folio-skeleton", "bg-[var(--paper-2)]", "h-7", "w-36");
    expect(block).toBeEmptyDOMElement();
  });

  it("pulses in 1.2 s and stays still with reduced motion", () => {
    expect(css).toMatch(/\.folio-skeleton\s*\{\s*animation:\s*folio-skeleton-pulse 1\.2s/);
    expect(css).toMatch(/opacity:\s*0\.55/);
    expect(css).toMatch(
      /@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.folio-skeleton\s*\{\s*animation:\s*none;/
    );
  });
});

describe("ErrorState", () => {
  it("is an alert with the caller's words and a retry button", () => {
    const onRetry = vi.fn();
    render(
      <ErrorState
        title="Không tải được nhân công"
        description="Dữ liệu chưa hiện ra."
        retryLabel="Thử lại"
        onRetry={onRetry}
      />
    );
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Không tải được nhân công");
    expect(alert).toHaveTextContent("Dữ liệu chưa hiện ra.");
    expect(alert).not.toHaveTextContent("0,00 €");
    fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("keeps its label and cannot be pressed twice while retrying", () => {
    const onRetry = vi.fn();
    render(<ErrorState title="Lỗi" retryLabel="Thử lại" onRetry={onRetry} retrying />);
    const button = screen.getByRole("button", { name: "Thử lại" });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("aria-busy", "true");
    fireEvent.click(button);
    expect(onRetry).not.toHaveBeenCalled();
  });

  it("draws its tile with the danger tokens", () => {
    render(<ErrorState title="Lỗi" retryLabel="Thử lại" onRetry={() => {}} />);
    const tile = screen.getByRole("alert").querySelector("span[aria-hidden='true']");
    expect(tile).toHaveClass("bg-[var(--negative-tint)]", "text-[var(--negative-ink)]");
  });
});

describe("EmptyState", () => {
  it("shows words and at most the one action it is given", () => {
    render(
      <EmptyState
        icon={Inbox}
        title="Chưa có chi phí"
        description="Thêm chi phí đầu tiên."
        action={<button type="button">Thêm</button>}
      />
    );
    const box = screen.getByTestId("empty-state");
    expect(box).toHaveTextContent("Chưa có chi phí");
    expect(box).toHaveTextContent("Thêm chi phí đầu tiên.");
    expect(screen.getAllByRole("button")).toHaveLength(1);
  });
});

describe("OfflineNote", () => {
  it("says the save failed on the warning tint and offers a retry", () => {
    const onRetry = vi.fn();
    render(<OfflineNote message="Chưa lưu được vì mất mạng" retryLabel="Thử lại" onRetry={onRetry} />);
    const note = screen.getByRole("alert");
    expect(note).toHaveTextContent("Chưa lưu được vì mất mạng");
    expect(note).toHaveClass("bg-[var(--warning-tint)]");
    expect(screen.getByText("Chưa lưu được vì mất mạng")).toHaveClass("text-[var(--warning-ink)]");
    fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("cannot be pressed twice while the save is retried", () => {
    render(<OfflineNote message="m" retryLabel="Thử lại" onRetry={() => {}} retrying />);
    expect(screen.getByRole("button", { name: "Thử lại" })).toBeDisabled();
  });
});

describe("sizes on screen (design-spec §1.3)", () => {
  it("the scaled content tells its children its zoom; outside it the zoom is 1", () => {
    expect(css).toMatch(/:root \{ --app-zoom: 1; --zoom-here: 1; \}/);
    expect(css).toMatch(/\.app-zoom \{ zoom: var\(--app-zoom\); --zoom-here: var\(--app-zoom\); \}/);
  });

  it.each([
    [1, 12],
    [2, 13],
    [3, 14],
    [4, 16],
    [5, 20],
    [6, 28],
    [7, 40],
  ])("type step %i is %ipx on screen", (step, px) => {
    expect(css).toContain(`--text-step-${step}: calc(${px}px / var(--zoom-here));`);
  });
});
