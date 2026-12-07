"use client";

/**
 * Progress of one section: four-step status and a free note, saved together.
 * Read-only readers see the note without the controls.
 */

import { useState } from "react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { STATUS_COLOR, STATUS_KEY, STATUS_ORDER } from "@/components/chiffrage/poste-tiles";
import type { ChiffragePoste, PosteStatus } from "@/lib/api/chiffrage";

interface Props {
  poste: ChiffragePoste;
  canManage: boolean;
  saving: boolean;
  onSave: (status: PosteStatus, note: string | null) => void;
}

export function PosteProgressPanel({ poste, canManage, saving, onSave }: Props) {
  const t = useTranslations("chiffrage");
  const [status, setStatus] = useState<PosteStatus>(poste.status);
  const [note, setNote] = useState(poste.progress_note ?? "");
  const when = poste.progress_at
    ? new Date(poste.progress_at).toLocaleString(undefined, {
        day: "2-digit",
        month: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      })
    : null;

  return (
    <div className="space-y-2 border-b px-4 py-3" data-testid="poste-progress-panel">
      <p className="text-sm font-extrabold">{t("progressTitle")}</p>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("progressTitle")}>
        {STATUS_ORDER.map((s) => (
          <button
            key={s}
            type="button"
            disabled={!canManage}
            aria-pressed={status === s}
            onClick={() => setStatus(s)}
            className="min-h-9 rounded-full border px-3 text-sm font-semibold disabled:cursor-default"
            style={
              status === s
                ? { background: STATUS_COLOR[s], borderColor: STATUS_COLOR[s], color: "#fff" }
                : undefined
            }
          >
            {t(STATUS_KEY[s])}
          </button>
        ))}
      </div>
      {canManage ? (
        <>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={2000}
            placeholder={t("progressPlaceholder")}
            className="min-h-20 w-full rounded-lg border bg-background px-3 py-2 text-sm"
          />
          <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
            <span>{when ? t("progressUpdated", { when }) : t("progressNone")}</span>
            <Button
              type="button"
              size="sm"
              disabled={saving}
              onClick={() => onSave(status, note.trim() === "" ? null : note.trim())}
            >
              {t("progressSave")}
            </Button>
          </div>
        </>
      ) : (
        <p className="whitespace-pre-wrap text-sm">{poste.progress_note ?? t("progressNone")}</p>
      )}
    </div>
  );
}
