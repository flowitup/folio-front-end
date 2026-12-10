"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { ChevronLeft, ChevronRight, Download, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { fetchProjectPhotoBlob } from "@/lib/api/project-photo-blob";
import { updatePhotoAction, deletePhotoAction } from "./actions";
import type { ProjectPhoto } from "@/lib/api/project-photos";
import { isVideo } from "@/lib/media/is-video";
import { parisDayKey } from "@/lib/utils/paris-day";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DateField } from "@/components/ui/date-field";
import { formatDate } from "@/lib/utils/formatters";

function photoDayKey(photo: ProjectPhoto): string {
  return photo.capturedAt ? parisDayKey(photo.capturedAt) : "";
}

interface Props {
  projectId: string;
  photo: ProjectPhoto | null;
  /**
   * Write rights on the project's photos (effective `project:update`). There is
   * no per-uploader bypass: the backend rejects every photo write without that
   * permission, so a member never gets edit/delete controls on their own
   * uploads either.
   */
  canEdit: boolean;
  onClose: () => void;
  onDeleted: (photoId: string) => void;
  onUpdated: (photo: ProjectPhoto) => void;
  /** Show the previous / next photo of the gallery (absent at either end). */
  onPrevious?: () => void;
  onNext?: () => void;
}

/**
 * Full-resolution photo lightbox with inline caption/date editing and delete.
 * Loads the original via authenticated blob fetch; revokes object URL on close.
 */
export function PhotoLightbox({
  projectId,
  photo,
  canEdit,
  onClose,
  onDeleted,
  onUpdated,
  onPrevious,
  onNext,
}: Props) {
  const t = useTranslations("photos");
  // "video" or "photo": the copy names what is actually open.
  const kind = isVideo(photo?.contentType) ? "video" : "photo";
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [loadError, setLoadError] = useState(false);
  // The id of a photo/video the browser could not show (e.g. HEVC .mov).
  const [mediaErrorId, setMediaErrorId] = useState<string | null>(null);
  const revokeRef = useRef<(() => void) | null>(null);

  // Edit state
  const [editing, setEditing] = useState(false);
  const [captionDraft, setCaptionDraft] = useState("");
  const [capturedAtDraft, setCapturedAtDraft] = useState("");
  // True while the date box holds a text that is not a date the field
  // accepts (S3-WEB-23): Save waits.
  const [dateInvalid, setDateInvalid] = useState(false);
  const [saving, setSaving] = useState(false);

  // Delete confirm dialog state
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Track the last photo id whose blob was loaded so we can reset state when
  // the selection changes without calling setState synchronously in an effect.
  const [loadedPhotoId, setLoadedPhotoId] = useState<string | null>(null);

  // When a different photo is selected, clear stale blob/edit state by
  // resetting loadedPhotoId — the render below derives isStale from this.
  useEffect(() => {
    if (!photo) return;
    if (photo.id === loadedPhotoId) return;

    const controller = new AbortController();
    let cancelled = false;

    fetchProjectPhotoBlob(projectId, photo.id, "original", controller.signal)
      .then((blob) => {
        if (cancelled) {
          blob.revoke();
          return;
        }
        // Revoke the previous blob before replacing it
        revokeRef.current?.();
        revokeRef.current = blob.revoke;
        setObjectUrl(blob.objectUrl);
        setLoadError(false);
        setEditing(false);
        setLoadedPhotoId(photo.id);
      })
      .catch(() => {
        if (!cancelled) {
          setLoadError(true);
          setLoadedPhotoId(photo.id);
        }
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, photo?.id]);

  // When the dialog closes, revoke the object URL and clear state
  useEffect(() => {
    if (photo) return;
    revokeRef.current?.();
    revokeRef.current = null;
    setObjectUrl(null);
    setLoadError(false);
    setEditing(false);
    setLoadedPhotoId(null);
  }, [photo]);

  // Revoke any live object URL when the component unmounts while a photo is
  // still selected (prevents blob URL leak if the parent unmounts mid-session).
  useEffect(() => {
    return () => {
      revokeRef.current?.();
    };
  }, []);

  // Seed edit drafts from photo when starting an edit session
  function startEditing() {
    if (!photo) return;
    setCaptionDraft(photo.caption ?? "");
    // The Paris day of the timestamp, as the gallery groups it
    setCapturedAtDraft(photoDayKey(photo));
    setEditing(true);
  }

  async function handleSave() {
    if (!photo || dateInvalid) return;
    setSaving(true);
    const result = await updatePhotoAction(projectId, photo.id, {
      // An emptied caption is sent as "" — the API reads null as "field
      // omitted" and would keep the old caption.
      caption: captionDraft.trim(),
      // Only a changed day is sent: re-sending the pre-filled day would
      // replace the capture time with midnight.
      capturedAt:
        capturedAtDraft && capturedAtDraft !== photoDayKey(photo)
          ? capturedAtDraft
          : undefined,
    });
    setSaving(false);
    if (result.ok) {
      onUpdated(result.data);
      setEditing(false);
      toast.success(t("saved"));
    } else if (result.error === "notFound") {
      // Deleted by someone else meanwhile: take it out of the gallery too.
      setEditing(false);
      onDeleted(photo.id);
      onClose();
      toast.info(t("errors.notFound", { kind }));
    } else {
      toast.error(t(`errors.${errorKeys[result.error] ?? "updateFailed"}`, { kind }));
    }
  }

  async function handleDelete() {
    if (!photo) return;
    setDeleting(true);
    const result = await deletePhotoAction(projectId, photo.id);
    setDeleting(false);
    if (result.ok || result.error === "notFound") {
      // Already deleted by someone else: the outcome is the same, so the
      // lightbox closes and the tile leaves the gallery either way.
      setDeleteOpen(false);
      onDeleted(photo.id);
      onClose();
      if (result.ok) toast.success(t("deleted", { kind }));
      else toast.info(t("errors.notFound", { kind }));
    } else {
      toast.error(t(`errors.${errorKeys[result.error] ?? "deleteFailed"}`, { kind }));
    }
  }

  // Map edit/delete action error codes to i18n keys; anything else falls
  // back to the action's own message (never the upload one).
  const errorKeys: Record<string, string> = {
    forbidden: "forbidden",
    rateLimited: "rateLimited",
    network: "network",
    notFound: "notFound",
    validation: "validation",
  };

  const open = photo !== null;
  const mediaError = !!photo && mediaErrorId === photo.id;

  /** Save the original under its own file name (the blob is already loaded). */
  function handleDownload() {
    if (!objectUrl || !photo) return;
    const a = document.createElement("a");
    a.href = objectUrl;
    a.download = photo.filename || "photo";
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  // ArrowLeft / ArrowRight browse the gallery, except while typing.
  function handleKeyDown(e: React.KeyboardEvent) {
    if (editing) return;
    const target = e.target as HTMLElement;
    if (target.closest("input, textarea, select, [contenteditable=true]")) return;
    if (e.key === "ArrowLeft" && onPrevious) {
      e.preventDefault();
      onPrevious();
    } else if (e.key === "ArrowRight" && onNext) {
      e.preventDefault();
      onNext();
    }
  }

  // Swipe left / right on touch screens.
  const touchStartX = useRef<number | null>(null);

  // Format date for display
  // Format date for display: the app's language, the gallery's (Paris) day
  const displayDate = photo?.capturedAt ? formatDate(photoDayKey(photo)) : null;

  return (
    <>
      <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
        <DialogContent
          className="max-w-3xl w-full p-0 overflow-hidden *:data-[slot=dialog-close]:rounded-full *:data-[slot=dialog-close]:bg-black/60 *:data-[slot=dialog-close]:p-1.5 *:data-[slot=dialog-close]:text-white! *:data-[slot=dialog-close]:opacity-100 *:data-[slot=dialog-close]:focus-visible:ring-2 *:data-[slot=dialog-close]:focus-visible:ring-white"
          aria-describedby={undefined}
          onKeyDown={handleKeyDown}
        >
          <DialogHeader className="sr-only">
            <DialogTitle>{photo?.caption ?? photo?.filename ?? t("title")}</DialogTitle>
          </DialogHeader>

          {/* Image area */}
          <div
            className="relative flex items-center justify-center bg-black min-h-[300px] max-h-[60vh]"
            onTouchStart={(e) => {
              touchStartX.current = e.touches[0]?.clientX ?? null;
            }}
            onTouchEnd={(e) => {
              const start = touchStartX.current;
              touchStartX.current = null;
              const end = e.changedTouches[0]?.clientX;
              if (start === null || end === undefined || editing) return;
              if (end - start > 50) onPrevious?.();
              else if (start - end > 50) onNext?.();
            }}
          >
            {!objectUrl && !loadError && (
              <Loader2 className="size-8 animate-spin text-white/60" />
            )}
            {loadError && (
              <p className="text-sm text-white/60">{t("errors.network")}</p>
            )}
            {objectUrl && mediaError && (
              <div role="alert" className="flex flex-col items-center gap-3 px-6 text-center">
                <p className="text-sm text-white/80">
                  {t(isVideo(photo?.contentType) ? "cannotPlayVideo" : "cannotShowImage")}
                </p>
                <Button type="button" size="sm" variant="secondary" onClick={handleDownload}>
                  <Download className="size-4" aria-hidden />
                  {t("download")}
                </Button>
              </div>
            )}
            {objectUrl && !mediaError && isVideo(photo?.contentType) && (
              <video
                src={objectUrl}
                controls
                autoPlay
                playsInline
                onError={() => photo && setMediaErrorId(photo.id)}
                className="max-h-[60vh] max-w-full object-contain"
              />
            )}
            {objectUrl && !mediaError && !isVideo(photo?.contentType) && (
              <img
                src={objectUrl}
                alt={photo?.caption ?? photo?.filename ?? ""}
                onError={() => photo && setMediaErrorId(photo.id)}
                className="max-h-[60vh] max-w-full object-contain"
              />
            )}
            {onPrevious && (
              <button
                type="button"
                onClick={onPrevious}
                aria-label={t("previousPhoto")}
                className="absolute left-2 top-1/2 flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <ChevronLeft className="size-5" aria-hidden />
              </button>
            )}
            {onNext && (
              <button
                type="button"
                onClick={onNext}
                aria-label={t("nextPhoto")}
                className="absolute right-2 top-1/2 flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <ChevronRight className="size-5" aria-hidden />
              </button>
            )}
          </div>

          {/* Metadata + actions */}
          <div className="p-5 space-y-4">
            {!editing ? (
              <>
                {/* Display mode */}
                {photo?.caption && (
                  <p className="text-sm text-foreground">{photo.caption}</p>
                )}
                {displayDate && (
                  <p className="text-xs text-muted-foreground">{displayDate}</p>
                )}
                <div className="flex gap-2">
                  {canEdit && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={startEditing}
                    >
                      {t("edit")}
                    </Button>
                  )}
                  {canEdit && (
                    <Button
                      type="button"
                      variant="destructive"
                      size="sm"
                      onClick={() => setDeleteOpen(true)}
                    >
                      {t("delete")}
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleDownload}
                    disabled={!objectUrl}
                    className="ml-auto"
                  >
                    <Download className="size-4" aria-hidden />
                    {t("download")}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={onClose}
                  >
                    {t("close")}
                  </Button>
                </div>
              </>
            ) : (
              <>
                {/* Edit mode */}
                <div className="space-y-3">
                  <div className="space-y-1">
                    <Label htmlFor="photo-caption">{t("caption.label")}</Label>
                    <Input
                      id="photo-caption"
                      value={captionDraft}
                      onChange={(e) => setCaptionDraft(e.target.value)}
                      placeholder={t("caption.placeholder")}
                      maxLength={500}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="photo-captured-at">{t("capturedAt.label")}</Label>
                    <DateField
                      id="photo-captured-at"
                      // The API refuses capture dates before 1900 or in the
                      // future; the field's today is the Paris day too.
                      min="1900-01-01"
                      max={parisDayKey()}
                      value={capturedAtDraft}
                      onChange={setCapturedAtDraft}
                      onInvalidChange={setDateInvalid}
                    />
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    onClick={handleSave}
                    disabled={saving || dateInvalid}
                  >
                    {saving ? <Loader2 className="size-3.5 animate-spin mr-1" /> : null}
                    {t("save")}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setEditing(false)}
                    disabled={saving}
                  >
                    {t("cancel")}
                  </Button>
                </div>
              </>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Delete confirmation */}
      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("deleteConfirm.title", { kind })}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("deleteConfirm.description", { kind })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
              disabled={deleting}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleting ? <Loader2 className="size-3.5 animate-spin mr-1" /> : null}
              {t("delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
