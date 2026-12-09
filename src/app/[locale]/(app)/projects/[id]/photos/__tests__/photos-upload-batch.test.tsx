import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, fireEvent, screen, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { uploadProjectPhoto } from "@/lib/api/project-photo-blob";
import { PhotosUpload } from "../photos-upload";

vi.mock("@/lib/api/project-photo-blob", () => ({ uploadProjectPhoto: vi.fn() }));
vi.mock("next-intl", () => ({
  useLocale: () => "vi",
  useTranslations: (ns: string) => (key: string, values?: Record<string, unknown>) =>
    values ? `${ns}.${key}:${JSON.stringify(values)}` : `${ns}.${key}`,
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const PROJECT_ID = "11111111-1111-4111-8111-111111111111";

describe("PhotosUpload batch validation", () => {
  beforeEach(() => vi.clearAllMocks());

  it("uploads the valid files and reports each rejected one", async () => {
    vi.mocked(uploadProjectPhoto).mockResolvedValue({ id: "p1" } as never);
    const onUploaded = vi.fn();
    const { container } = render(<PhotosUpload projectId={PROJECT_ID} onUploaded={onUploaded} />);
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;

    const pdf = new File(["x"], "qa-doc.pdf", { type: "application/pdf" });
    const jpg = new File(["x"], "ok.jpg", { type: "image/jpeg" });
    const huge = new File(["x"], "huge.jpg", { type: "image/jpeg" });
    Object.defineProperty(huge, "size", { value: 26 * 1024 * 1024 });

    fireEvent.change(input, { target: { files: [pdf, jpg, huge] } });

    await waitFor(() => expect(onUploaded).toHaveBeenCalledTimes(1));
    expect(uploadProjectPhoto).toHaveBeenCalledTimes(1);
    expect(vi.mocked(uploadProjectPhoto).mock.calls[0][1]).toBe(jpg);
    expect(toast.error).toHaveBeenCalledWith("photos.errors.unsupported", { description: "qa-doc.pdf" });
    expect(toast.error).toHaveBeenCalledWith("photos.errors.oversize", { description: "huge.jpg" });
    expect(toast.success).toHaveBeenCalled();
  });

  it("uploads nothing when every file is rejected", async () => {
    const { container } = render(<PhotosUpload projectId={PROJECT_ID} onUploaded={vi.fn()} />);
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(["x"], "a.pdf", { type: "application/pdf" })] } });
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1));
    expect(uploadProjectPhoto).not.toHaveBeenCalled();
  });

  it("sends no batch while the date box holds a wrong text; the message takes the hint's place", async () => {
    vi.mocked(uploadProjectPhoto).mockResolvedValue({ id: "p1" } as never);
    const { container } = render(<PhotosUpload projectId={PROJECT_ID} onUploaded={vi.fn()} />);
    const dateBox = screen.getByLabelText("photos.capturedAt.label") as HTMLInputElement;
    const hint = screen.getByText("photos.capturedAt.batchHint");
    expect(dateBox.getAttribute("aria-describedby")).toBe(hint.id);
    fireEvent.change(dateBox, { target: { value: "31/02/2026" } });
    fireEvent.blur(dateBox);
    expect(dateBox.value).toBe("31/02/2026");
    expect(dateBox).toHaveAttribute("aria-invalid", "true");
    // One line under the box: the field's message, not the hint as well.
    expect(screen.getByText(/^dateField\.errors\.noSuchDay/)).toBeInTheDocument();
    expect(screen.queryByText("photos.capturedAt.batchHint")).toBeNull();
    expect(screen.getByRole("button", { name: /photos\.addPhotos/ })).toBeDisabled();
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(["x"], "ok.jpg", { type: "image/jpeg" })] } });
    await Promise.resolve();
    expect(uploadProjectPhoto).not.toHaveBeenCalled();
    // A real day: the hint is back, and the batch goes out with that day.
    fireEvent.change(dateBox, { target: { value: "07/12/2026" } });
    fireEvent.blur(dateBox);
    expect(screen.getByText("photos.capturedAt.batchHint")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /photos\.addPhotos/ })).toBeEnabled();
    fireEvent.change(input, { target: { files: [new File(["x"], "ok.jpg", { type: "image/jpeg" })] } });
    await waitFor(() => expect(uploadProjectPhoto).toHaveBeenCalledTimes(1));
    expect(vi.mocked(uploadProjectPhoto).mock.calls[0][2]).toMatchObject({ capturedAt: "2026-12-07" });
  });

  it("reports a refused capture date as a validation error and bounds the date picker", async () => {
    vi.mocked(uploadProjectPhoto).mockRejectedValue(
      Object.assign(new Error("upload_failed:422"), {
        status: 422,
        body: { error: "INVALID_CAPTURED_AT", message: "date must not be in the future" },
      }),
    );
    const { container } = render(<PhotosUpload projectId={PROJECT_ID} onUploaded={vi.fn()} />);
    // The typed date field (S3-WEB-23) keeps the API's bounds: from 1900 (the
    // caller's floor, not the field's 2000) up to today, the Paris day.
    const dateBox = screen.getByLabelText("photos.capturedAt.label") as HTMLInputElement;
    fireEvent.change(dateBox, { target: { value: "31/12/1899" } });
    fireEvent.blur(dateBox);
    expect(screen.getByText(/^dateField\.errors\.between:/).textContent).toContain('"min":"01/01/1900"');
    fireEvent.change(dateBox, { target: { value: "01/01/1900" } });
    fireEvent.blur(dateBox);
    expect(screen.queryByText(/^dateField\.errors\./)).toBeNull();
    fireEvent.change(dateBox, { target: { value: "" } });

    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(["x"], "ok.jpg", { type: "image/jpeg" })] } });

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("photos.errors.validation", { description: "ok.jpg" }),
    );
  });

  it("names the 50 MB video cap, not the 25 MB image cap, for an oversized video", async () => {
    vi.mocked(uploadProjectPhoto).mockResolvedValue({ id: "v1" } as never);
    const onUploaded = vi.fn();
    const { container } = render(<PhotosUpload projectId={PROJECT_ID} onUploaded={onUploaded} />);
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;

    const big = new File(["x"], "chantier.mp4", { type: "video/mp4" });
    Object.defineProperty(big, "size", { value: 55 * 1024 * 1024 });
    const ok = new File(["x"], "visite.mp4", { type: "video/mp4" });
    Object.defineProperty(ok, "size", { value: 30 * 1024 * 1024 });

    fireEvent.change(input, { target: { files: [big, ok] } });

    await waitFor(() => expect(onUploaded).toHaveBeenCalledTimes(1));
    expect(vi.mocked(uploadProjectPhoto).mock.calls[0][1]).toBe(ok);
    expect(toast.error).toHaveBeenCalledWith("photos.errors.oversizeVideo", { description: "chantier.mp4" });
    expect(toast.error).not.toHaveBeenCalledWith("photos.errors.oversize", expect.anything());
  });

  it("maps a server-side size refusal of a video to the video cap message", async () => {
    vi.mocked(uploadProjectPhoto).mockRejectedValue(
      Object.assign(new Error("upload_failed:413"), { status: 413, body: { error: "FILE_TOO_LARGE" } }),
    );
    const { container } = render(<PhotosUpload projectId={PROJECT_ID} onUploaded={vi.fn()} />);
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;

    fireEvent.change(input, {
      target: {
        files: [
          new File(["x"], "clip.mov", { type: "video/quicktime" }),
          new File(["x"], "photo.jpg", { type: "image/jpeg" }),
        ],
      },
    });

    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(2));
    expect(toast.error).toHaveBeenCalledWith("photos.errors.oversizeVideo", { description: "clip.mov" });
    expect(toast.error).toHaveBeenCalledWith("photos.errors.oversize", { description: "photo.jpg" });
  });

  it("reports a caption the API refuses as too long as a validation error", async () => {
    vi.mocked(uploadProjectPhoto).mockRejectedValue(
      Object.assign(new Error("upload_failed:422"), {
        status: 422,
        body: { error: "INVALID_CAPTION", message: "Caption must be at most 500 characters" },
      }),
    );
    const { container } = render(<PhotosUpload projectId={PROJECT_ID} onUploaded={vi.fn()} />);
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(["x"], "ok.jpg", { type: "image/jpeg" })] } });

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("photos.errors.validation", { description: "ok.jpg" }),
    );
  });

  it("pauses for Retry-After on a 429 and sends the same file again", async () => {
    const limited = Object.assign(new Error("upload_failed:429"), { status: 429, body: null, retryAfter: 7 });
    vi.mocked(uploadProjectPhoto)
      .mockRejectedValueOnce(limited)
      .mockResolvedValue({ id: "p1" } as never);
    const sleep = vi.fn().mockResolvedValue(undefined);
    const onUploaded = vi.fn();
    const { container } = render(<PhotosUpload projectId={PROJECT_ID} onUploaded={onUploaded} sleep={sleep} />);
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(["x"], "a.jpg", { type: "image/jpeg" })] } });

    await waitFor(() => expect(onUploaded).toHaveBeenCalledTimes(1));
    expect(sleep).toHaveBeenCalledWith(7000);
    expect(uploadProjectPhoto).toHaveBeenCalledTimes(2);
    expect(toast.error).not.toHaveBeenCalled();
    expect(toast.success).toHaveBeenCalledWith('photos.uploadSuccess:{"count":1}');
  });

  it("ends with one summary naming the files still refused, with a retry", async () => {
    const limited = Object.assign(new Error("upload_failed:429"), { status: 429, body: null, retryAfter: 5 });
    vi.mocked(uploadProjectPhoto).mockImplementation(async (_p, file) => {
      if ((file as File).name === "b.jpg") throw limited;
      return { id: "p" } as never;
    });
    const sleep = vi.fn().mockResolvedValue(undefined);
    const { container } = render(<PhotosUpload projectId={PROJECT_ID} onUploaded={vi.fn()} sleep={sleep} />);
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, {
      target: {
        files: [
          new File(["x"], "a.jpg", { type: "image/jpeg" }),
          new File(["x"], "b.jpg", { type: "image/jpeg" }),
        ],
      },
    });

    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1));
    const [message, options] = vi.mocked(toast.error).mock.calls[0] as [string, { description: string; action: unknown }];
    expect(message).toBe('photos.uploadSummary:{"done":1,"total":2,"failed":1}');
    expect(options.description).toBe("b.jpg");
    expect(options.action).toBeDefined();
    expect(toast.success).not.toHaveBeenCalled();
  });
});
