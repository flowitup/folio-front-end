"use client";

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Upload, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { uploadProjectPhoto } from "@/lib/api/project-photo-blob";
import type { ProjectPhoto } from "@/lib/api/project-photo-blob";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DateField } from "@/components/ui/date-field";
import { parisDayKey } from "@/lib/utils/paris-day";
import { retryAfterOf } from "@/lib/api/rate-limit";
import { abortableSleep } from "@/lib/import/rate-limit-retry";

// ---- Constants ----

const MAX_IMAGE_BYTES = 25 * 1024 * 1024; // 25 MiB
const MAX_VIDEO_BYTES = 50 * 1024 * 1024; // 50 MiB

// Accepted MIME types for client-side validation
const ALLOWED_IMAGE_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);
const ALLOWED_VIDEO_MIME = new Set(["video/mp4", "video/webm", "video/quicktime"]);

// Accepted extensions — the primary signal. Browsers/OSes sometimes report an
// empty or "application/octet-stream" MIME for valid files (e.g. videos saved
// from messaging apps), so we validate by extension and treat a missing/generic
// MIME as a pass. This mirrors the backend's validate_media_type.
const ALLOWED_IMAGE_EXT = new Set([".jpg", ".jpeg", ".png", ".webp"]);
const ALLOWED_VIDEO_EXT = new Set([".mp4", ".webm", ".mov"]);

function fileExtension(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot >= 0 ? name.slice(dot).toLowerCase() : "";
}

/** Returns the media kind for an allowed file, or null if unsupported. */
export function mediaKind(file: File): "image" | "video" | null {
  const ext = fileExtension(file.name);
  const type = file.type;
  // Some sources report no/generic MIME; accept those by extension alone.
  const genericMime = type === "" || type === "application/octet-stream";
  if (ALLOWED_IMAGE_EXT.has(ext) && (ALLOWED_IMAGE_MIME.has(type) || genericMime)) return "image";
  if (ALLOWED_VIDEO_EXT.has(ext) && (ALLOWED_VIDEO_MIME.has(type) || genericMime)) return "video";
  return null;
}

/** Retries of one file after a 429, each after the API's Retry-After. */
const RATE_LIMIT_RETRIES = 3;
/** Wait used when a 429 carries no Retry-After; longer waits are capped. */
const DEFAULT_PAUSE_SECONDS = 20;
const MAX_PAUSE_SECONDS = 65;
/** Failed file names listed in the end-of-batch summary. */
const SUMMARY_NAMES = 5;

// ---- Types ----

interface Props {
  projectId: string;
  onUploaded: (photo: ProjectPhoto) => void;
}

// ---- Error classification ----

/**
 * Maps HTTP status and BE error codes from uploadProjectPhoto into i18n keys.
 * err.body.error takes priority over err.status for the most specific match.
 * `kind` picks the oversize message that names the right cap (videos: 50 MB).
 */
function classifyError(err: unknown, kind: "image" | "video" | null): string {
  const e = err as {
    status?: number;
    body?: { error?: string; message?: string } | null;
  };
  const code = e.body?.error;
  const status = e.status;
  const oversize = kind === "video" ? "oversizeVideo" : "oversize";

  // Photo-specific BE error codes (most specific — checked first)
  if (code === "FILE_TOO_LARGE") return oversize;
  if (code === "UNSUPPORTED_TYPE") return "unsupported";
  if (code === "INVALID_IMAGE") return "invalidImage";
  if (code === "INVALID_CAPTURED_AT" || code === "INVALID_CAPTION") return "validation";

  // HTTP status fallbacks
  if (status === 413) return oversize;
  if (status === 415) return "unsupported";
  if (status === 403) return "forbidden";
  if (status === 429) return "rateLimited";
  if (status === 0 || !status) return "network";

  return "server";
}

// ---- Component ----

/**
 * Photo batch upload control.
 * Validates files client-side (size + MIME), then POSTs each directly to the
 * BE API from the browser — no bytes pass through the Next server. A shared
 * caption is applied to the entire batch; the date is optional — left empty,
 * each file keeps its own (EXIF / video metadata, read by the API).
 */
export function PhotosUpload({ projectId, onUploaded, sleep = abortableSleep }: Props & {
  /** Injected for tests. */
  sleep?: (ms: number) => Promise<void>;
}) {
  const t = useTranslations("photos");
  const inputRef = useRef<HTMLInputElement>(null);

  const [caption, setCaption] = useState("");
  const [capturedAt, setCapturedAt] = useState("");
  // True while the date box holds a text that is not a date the field
  // accepts (S3-WEB-23): no batch goes out with it.
  const [dateInvalid, setDateInvalid] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [pausedFor, setPausedFor] = useState<number | null>(null);

  async function handleFiles(files: File[]) {
    if (files.length === 0 || dateInvalid) return;

    // Client-side validation: skip (and report) each invalid file, upload
    // the rest — one bad file must not drop the whole batch.
    const valid: File[] = [];
    for (const file of files) {
      const kind = mediaKind(file);
      if (!kind) {
        toast.error(t("errors.unsupported"), { description: file.name });
        continue;
      }
      // Per-kind size cap: videos get more headroom than images.
      const maxBytes = kind === "video" ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES;
      if (file.size > maxBytes) {
        toast.error(t(kind === "video" ? "errors.oversizeVideo" : "errors.oversize"), {
          description: file.name,
        });
        continue;
      }
      valid.push(file);
    }
    if (valid.length === 0) return;

    setUploading(true);
    setProgress({ done: 0, total: valid.length });

    let successCount = 0;
    const failed: File[] = [];
    let rateLimitedCount = 0;

    for (const file of valid) {
      // Uploads go one after another; a 429 (upload limit per minute) pauses
      // for the API's Retry-After and sends the same file again, so a big
      // end-of-day batch slows down instead of dropping its tail.
      for (let attempt = 0; ; attempt++) {
        try {
          const photo = await uploadProjectPhoto(projectId, file, {
            caption: caption.trim() || undefined,
            capturedAt: capturedAt || undefined,
          });
          onUploaded(photo);
          successCount++;
        } catch (err: unknown) {
          const errorKey = classifyError(err, mediaKind(file));
          if (errorKey === "rateLimited" && attempt < RATE_LIMIT_RETRIES) {
            const seconds = Math.min(retryAfterOf(err) ?? DEFAULT_PAUSE_SECONDS, MAX_PAUSE_SECONDS);
            setPausedFor(seconds);
            await sleep(seconds * 1000);
            setPausedFor(null);
            continue;
          }
          failed.push(file);
          // Rate-limited files are only named in the summary below.
          if (errorKey === "rateLimited") rateLimitedCount++;
          else {
            const msgKey = `errors.${errorKey}` as Parameters<typeof t>[0];
            toast.error(t(msgKey), { description: file.name });
          }
        }
        break;
      }

      setProgress((prev) => prev ? { ...prev, done: prev.done + 1 } : null);
    }

    setUploading(false);
    setProgress(null);
    setPausedFor(null);

    if (failed.length > 0 && (successCount > 0 || rateLimitedCount > 0)) {
      // One summary for the whole batch ("34 sur 36 téléversées"), naming the
      // files that did not go through, with a button to send just those again.
      const names = failed.slice(0, SUMMARY_NAMES).map((f) => f.name).join(", ");
      const more = failed.length - SUMMARY_NAMES;
      toast.error(t("uploadSummary", { done: successCount, total: valid.length, failed: failed.length }), {
        description: more > 0 ? `${names} ${t("uploadSummaryMore", { count: more })}` : names,
        action: { label: t("retryFailed"), onClick: () => void handleFiles(failed) },
      });
    } else if (successCount > 0 && failed.length === 0) {
      toast.success(t("uploadSuccess", { count: successCount }));
      // Reset shared fields after a successful batch
      setCaption("");
      setCapturedAt("");
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <div className="space-y-4 rounded-lg border border-dashed p-4">
      {/* Shared caption + date for the batch */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="upload-caption">{t("caption.label")}</Label>
          <Input
            id="upload-caption"
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            placeholder={t("caption.placeholder")}
            maxLength={500}
            disabled={uploading}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="upload-captured-at">{t("capturedAt.label")}</Label>
          <DateField
            id="upload-captured-at"
            // The API refuses capture dates before 1900 or in the future; the
            // field's today is the Paris day too, so its last day is "today".
            min="1900-01-01"
            max={parisDayKey()}
            value={capturedAt}
            onChange={setCapturedAt}
            onInvalidChange={setDateInvalid}
            disabled={uploading}
            hint={{ id: "upload-captured-at-hint", text: t("capturedAt.batchHint") }}
          />
        </div>
      </div>

      {/* File picker */}
      <div className="flex items-center gap-3">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={uploading || dateInvalid}
          onClick={() => inputRef.current?.click()}
          className="gap-2"
        >
          <Upload className="size-4" aria-hidden />
          {t("addPhotos")}
        </Button>

        {uploading && progress && (
          <span className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden />
            {t("uploading")} {progress.done}/{progress.total}
            {pausedFor !== null && <span>· {t("uploadPaused", { seconds: pausedFor })}</span>}
          </span>
        )}
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime,.jpg,.jpeg,.png,.webp,.mp4,.webm,.mov"
        multiple
        hidden
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = ""; // allow re-selecting the same files
          void handleFiles(files);
        }}
      />
    </div>
  );
}
