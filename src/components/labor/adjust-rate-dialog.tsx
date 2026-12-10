"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { DateField } from "@/components/ui/date-field";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";

import type { Worker } from "@/types/labor";
import type { WorkerRateChange } from "@/types/labor";
import {
  fetchWorkerRateChanges,
  createWorkerRateChange,
  deleteWorkerRateChange,
  formatEUR,
} from "@/lib/api/labor";
import { MAX_DAILY_AMOUNT } from "@/lib/numeric-bounds";
import { parseMoneyInput } from "@/lib/utils/parse-money-input";
import { ConfirmDeleteDialog } from "./confirm-delete-dialog";
import { useLaborMonthClosures } from "@/components/labor/month-closure-context";
import { formatDate } from "@/lib/utils/formatters";

interface AdjustRateDialogProps {
  projectId: string;
  worker: Worker | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called after a rate change is successfully added or deleted. */
  onChanged?: () => void;
}

/** Return today's date as ISO YYYY-MM-DD in local time. */
function todayIso(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/**
 * AdjustRateDialog — schedule a per-worker pay-rate increase.
 *
 * Opens from the worker tile action bar (TrendingUp icon). On open it fetches
 * the existing rate-change history (ordered DESC), lets the manager add a new
 * entry with an effective date, and allows deleting any existing entry.
 *
 * Loading state notes:
 * - `isRefreshing` is true only during user-triggered re-fetches (after add or
 *   delete), not during the initial silent load on open. This avoids a jarring
 *   spinner flash when the dialog opens and the network is fast.
 */
export function AdjustRateDialog({
  projectId,
  worker,
  open,
  onOpenChange,
  onChanged,
}: AdjustRateDialogProps) {
  const t = useTranslations("labor");
  const locale = useLocale();
  const { confirmWrite } = useLaborMonthClosures();

  const [rateChanges, setRateChanges] = useState<WorkerRateChange[]>([]);
  // isRefreshing: true only during user-triggered re-fetches (add / delete),
  // so the initial silent load on open does not flash a spinner.
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Form state
  const [newRate, setNewRate] = useState("");
  const [effectiveDate, setEffectiveDate] = useState(todayIso());
  // The day the form was set to today (on opening, after a save): its first date,
  // "Hôm nay" and the grid's today (one today).
  const [formDay, setFormDay] = useState(todayIso);
  // The date box holds a text that is not a date: the form waits (S3-WEB-23).
  const [dateInvalid, setDateInvalid] = useState(false);

  // Each opening starts on the day it opens on (PO W4-7), even when the page
  // has stayed open since an earlier day.
  useEffect(() => {
    if (!open) return;
    const day = todayIso();
    setFormDay(day);
    setEffectiveDate(day);
  }, [open]);

  // Silently load history whenever the dialog opens with a valid worker.
  // No loading spinner here — the initial fetch is fast and the empty state
  // is the correct interim view while data arrives.
  useEffect(() => {
    if (!open || !worker) {
      setRateChanges([]);
      setError(null);
      setNewRate("");
      const day = todayIso();
      setFormDay(day);
      setEffectiveDate(day);
      return;
    }

    let cancelled = false;

    async function load() {
      if (!worker) return;
      try {
        const list = await fetchWorkerRateChanges(projectId, worker.id);
        if (!cancelled) setRateChanges(list);
      } catch {
        if (!cancelled) {
          setError(t("rateChange.errorGeneric"));
        }
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
    // `t` (from useTranslations) is intentionally omitted from deps: it is
    // a stable reference in next-intl and including it would cause the effect
    // to re-run on every render (test mocks return a new fn each call).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, worker, projectId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (dateInvalid) return;
    setError(null);

    // "130,50" and "130.50" both read as 130.5 (a number input dropped the comma).
    const rate = parseMoneyInput(newRate) ?? Number.NaN;
    if (isNaN(rate) || rate <= 0) {
      setError(t("rateChange.errorRatePositive"));
      return;
    }
    if (rate > MAX_DAILY_AMOUNT) {
      setError(t("errors.amountTooLarge", { max: MAX_DAILY_AMOUNT }));
      return;
    }
    if (!effectiveDate) {
      setError(t("rateChange.errorDateRequired"));
      return;
    }
    if (!worker) return;
    // A rate dated back into a closed month reprices it: ask first.
    if (!(await confirmWrite([], effectiveDate))) return;

    setIsSaving(true);
    setIsRefreshing(true);
    try {
      await createWorkerRateChange(projectId, worker.id, {
        effective_date: effectiveDate,
        daily_rate: rate,
      });
      const list = await fetchWorkerRateChanges(projectId, worker.id);
      setRateChanges(list);
      setNewRate("");
      const day = todayIso();
      setFormDay(day);
      setEffectiveDate(day);
      toast.success(t("rateChange.addedToast"));
      onChanged?.();
    } catch {
      // Translated, never ApiError's raw "HTTP 400: BAD REQUEST": the rate and
      // the date are checked above, so what is left is a server-side refusal.
      setError(t("rateChange.errorGeneric"));
    } finally {
      setIsSaving(false);
      setIsRefreshing(false);
    }
  };

  // Deleting reprices every day since that date, months already paid included:
  // ask first, saying which rate the days go back to.
  const [confirmDelete, setConfirmDelete] = useState<WorkerRateChange | null>(null);

  const handleDelete = async (rcId: string) => {
    if (!worker) return;
    setDeletingId(rcId);
    setIsRefreshing(true);
    try {
      await deleteWorkerRateChange(projectId, worker.id, rcId);
      const list = await fetchWorkerRateChanges(projectId, worker.id);
      setRateChanges(list);
      toast.success(t("rateChange.deletedToast"));
      onChanged?.();
    } catch {
      setError(t("rateChange.errorGeneric"));
    } finally {
      setDeletingId(null);
      setIsRefreshing(false);
    }
  };

  const handleClose = () => {
    onOpenChange(false);
  };

  // Current effective rate, derived from the dialog's own (re-fetched) history
  // so it updates live after an add/delete — not just from the worker prop
  // captured when the dialog opened. rateChanges is ordered effective_date DESC,
  // so the first row with effective_date <= today is the one in effect now.
  // Falls back to the BE-resolved current rate (then base) before history loads.
  const formatShortDate = (iso: string) => formatDate(iso);
  // The rate days go back to once `rc` is deleted: the previous change, else the base rate.
  const rateBefore = (rc: WorkerRateChange) =>
    rateChanges.find((other) => other.effective_date < rc.effective_date)?.daily_rate ?? worker?.daily_rate ?? 0;

  const today = todayIso();
  const resolvedCurrentRate =
    rateChanges.find((rc) => rc.effective_date <= today)?.daily_rate ??
    worker?.current_daily_rate ??
    worker?.daily_rate ??
    0;

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-md" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{t("rateChange.title")}</DialogTitle>
        </DialogHeader>

        {worker && (
          <p className="text-sm text-muted-foreground">
            {t("rateChange.current")}:{" "}
            <span className="font-medium tabular-nums text-foreground">
              {formatEUR(resolvedCurrentRate)}
            </span>
          </p>
        )}

        {/* Add rate change form */}
        <form onSubmit={handleSubmit} className="space-y-4" data-testid="adjust-rate-form">
          <div className="space-y-2">
            <Label htmlFor="adjust-rate-amount">{t("rateChange.newRate")}</Label>
            <Input
              id="adjust-rate-amount"
              type="text"
              inputMode="decimal"
              autoComplete="off"
              value={newRate}
              onChange={(e) => setNewRate(e.target.value)}
              placeholder={locale === "en" ? "0.00" : "0,00"}
              data-testid="adjust-rate-amount"
            />
            <p className="text-xs text-muted-foreground">{t("rateChange.thisSiteOnly")}</p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="adjust-rate-date">{t("rateChange.effectiveDate")}</Label>
            <DateField
              id="adjust-rate-date"
              value={effectiveDate}
              onChange={setEffectiveDate}
              today={formDay}
              required
              helpLine
              onInvalidChange={setDateInvalid}
              data-testid="adjust-rate-date"
            />
          </div>

          {error && (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={handleClose}>
              {t("cancel")}
            </Button>
            <Button type="submit" disabled={isSaving || dateInvalid}>
              {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {t("rateChange.add")}
            </Button>
          </div>
        </form>

        {/* History */}
        <div className="space-y-2" data-testid="adjust-rate-history">
          <h4 className="text-sm font-medium">{t("rateChange.history")}</h4>

          {isRefreshing ? (
            <div className="flex items-center gap-2 py-4 text-muted-foreground text-sm">
              <Loader2 className="h-4 w-4 animate-spin" />
            </div>
          ) : rateChanges.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {t("rateChange.noChanges")}
            </p>
          ) : (
            <ul className="divide-y divide-border rounded-md border" role="list">
              {rateChanges.map((rc) => (
                <li
                  key={rc.id}
                  className="flex items-center justify-between px-3 py-2 text-sm"
                  data-testid={`rate-change-row-${rc.id}`}
                >
                  <div className="flex flex-col gap-0.5">
                    <span className="font-medium tabular-nums">
                      {formatEUR(rc.daily_rate)}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {t("rateChange.effectiveFrom", {
                        date: formatDate(rc.effective_date),
                      })}
                    </span>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 text-muted-foreground hover:text-destructive"
                    aria-label={t("rateChange.delete")}
                    disabled={deletingId === rc.id}
                    onClick={() => setConfirmDelete(rc)}
                    data-testid={`delete-rate-change-${rc.id}`}
                  >
                    {deletingId === rc.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="h-3.5 w-3.5" />
                    )}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </DialogContent>
      <ConfirmDeleteDialog
        open={confirmDelete !== null}
        title={t("rateChange.confirmDeleteTitle")}
        description={
          confirmDelete
            ? t("rateChange.confirmDeleteBody", {
                rate: formatEUR(rateBefore(confirmDelete)),
                date: formatShortDate(confirmDelete.effective_date),
              })
            : undefined
        }
        onCancel={() => setConfirmDelete(null)}
        onConfirm={() => {
          const target = confirmDelete;
          setConfirmDelete(null);
          if (!target) return;
          // Its days fall back to the previous rate, closed months included: ask first.
          void (async () => {
            if (await confirmWrite([], target.effective_date)) await handleDelete(target.id);
          })();
        }}
      />
    </Dialog>
  );
}
