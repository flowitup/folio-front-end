/**
 * The shared confirmation piece (S3-WEB-2, used by B11 in S3-WEB-13): focus
 * starts on the safe button, Escape and the safe button run nothing, and an
 * async action keeps the dialog open and busy until it settles.
 */
import { describe, it, expect, vi } from "vitest";
import { useState } from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ConfirmDialog, type ConfirmDialogProps } from "../confirm-dialog";

function Harness(props: Partial<ConfirmDialogProps> & { onClosed?: () => void }) {
  const [open, setOpen] = useState(true);
  const { onClosed, ...rest } = props;
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) onClosed?.();
      }}
      title="Chuyển báo giá thành hóa đơn?"
      description="Sẽ tạo một hóa đơn mới từ báo giá DEV-2026-001."
      cancelLabel="Hủy"
      confirmLabel="Chuyển thành hóa đơn"
      onConfirm={() => {}}
      {...rest}
    />
  );
}

describe("ConfirmDialog", () => {
  it("shows the caller's words as an alert dialog with focus on the safe button", async () => {
    render(<Harness />);
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("Chuyển báo giá thành hóa đơn?");
    expect(dialog).toHaveTextContent("Sẽ tạo một hóa đơn mới từ báo giá DEV-2026-001.");
    await waitFor(() => expect(screen.getByRole("button", { name: "Hủy" })).toHaveFocus());
    expect(screen.getByRole("button", { name: "Chuyển thành hóa đơn" })).toHaveAttribute(
      "data-variant",
      "default"
    );
  });

  it("Escape and the safe button close without running the action", async () => {
    const onConfirm = vi.fn();
    const onClosed = vi.fn();
    const { unmount } = render(<Harness onConfirm={onConfirm} onClosed={onClosed} />);
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(onClosed).toHaveBeenCalledTimes(1);
    unmount();

    render(<Harness onConfirm={onConfirm} onClosed={onClosed} />);
    fireEvent.click(await screen.findByRole("button", { name: "Hủy" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(onClosed).toHaveBeenCalledTimes(2);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("runs a plain action once and closes", async () => {
    const onConfirm = vi.fn();
    render(<Harness onConfirm={onConfirm} />);
    fireEvent.click(await screen.findByRole("button", { name: "Chuyển thành hóa đơn" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
  });

  it("stays open and busy while an async action runs, then closes", async () => {
    let finish: () => void = () => {};
    const onConfirm = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        })
    );
    render(<Harness onConfirm={onConfirm} />);
    const action = await screen.findByRole("button", { name: "Chuyển thành hóa đơn" });
    fireEvent.click(action);
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    expect(action).toBeDisabled();
    expect(action).toHaveAttribute("aria-busy", "true");
    expect(action).toHaveTextContent("Chuyển thành hóa đơn");
    expect(screen.getByRole("button", { name: "Hủy" })).toBeDisabled();
    // A second press and Escape do nothing while it runs.
    fireEvent.click(action);
    fireEvent.keyDown(screen.getByRole("alertdialog"), { key: "Escape" });
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    await act(async () => finish());
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
  });

  it("stays open when the async action fails, ready to try again", async () => {
    const onConfirm = vi.fn(() => Promise.reject(new Error("network")));
    render(<Harness onConfirm={onConfirm} />);
    const action = await screen.findByRole("button", { name: "Chuyển thành hóa đơn" });
    fireEvent.click(action);
    await waitFor(() => expect(action).not.toBeDisabled());
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
  });

  it("draws a delete or a discard in red", async () => {
    render(<Harness tone="danger" confirmLabel="Rời đi" cancelLabel="Ở lại" />);
    expect(await screen.findByRole("button", { name: "Rời đi" })).toHaveAttribute(
      "data-variant",
      "destructive"
    );
  });

  it("keeps a hidden description for screen readers when the caller gives none", async () => {
    render(<Harness description={undefined} title="Đăng xuất?" />);
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveAccessibleDescription("Đăng xuất?");
  });
});
