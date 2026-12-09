"use client";

/**
 * "Trả cả tháng" on the web (C2, po.md §2.1 and §2.2, owner card 2 = A): one
 * confirmation pays every worker still owed for the viewed month on this site,
 * one labor payment per worker, all or nothing, on S3-BE-2
 * (`POST /projects/<id>/labor-payments/bulk`, contract tl-be2-decision.md §4).
 *
 * - The entry button names the month ("Trả cả tháng 11"). It is mounted only
 *   for who may record a payment today (`project:manage_invoices`); with
 *   nobody owed it is disabled and says "Tháng 11 đã trả đủ.".
 * - Each opening reads the month's owed list fresh and makes one idempotency
 *   key. Every worker comes ticked; the user may untick; amounts are the
 *   server's strings, read-only, sent back untouched. The total on the line
 *   and on the button is added in integer cents.
 * - The company's "Mặc định khi trả lương" opens selected (po.md §2.2); the
 *   user can change or empty it, and `null` stays `null`. One date for all
 *   rows, today by default.
 * - The key follows the content: "Thử lại" after a failure sends the same body
 *   under the same key; a changed tick, date or method after a send gets a new
 *   key (the server refuses the same key with other content).
 * - 409 `stale_preview` redraws the list from the answer (same key, unticks
 *   kept) and says "Số liệu vừa thay đổi. Hãy xem lại."; `nothing_to_pay`
 *   closes with "Tháng 11 đã trả đủ."; `idempotency_key_reused` reads the
 *   month again under a new key. 201 and 200 `replayed` give the same toast,
 *   once, from the answer's `count` and `total`.
 * - While the post runs nothing can close the dialog or send twice. A closed
 *   month asks "Tháng X đã chốt. Vẫn lưu?" first, as a single payment does.
 */

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { DateField } from "@/components/ui/date-field";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { DisabledReason } from "@/components/ui/disabled-reason";
import { ErrorState } from "@/components/ui/error-state";
import { OfflineNote } from "@/components/ui/offline-note";
import { Skeleton } from "@/components/ui/skeleton";
import { PaymentMethodSelect } from "@/components/invoices/payment-method-select";
import { useLaborMonthClosures } from "@/components/labor/month-closure-context";
import { listPaymentMethodsAction } from "@/app/[locale]/(app)/settings/companies/[id]/_actions/payment-methods-actions";
import { fetchOwedWorkersForMonth, payMonth, payMonthConflictOf } from "@/lib/api/labor";
import { ApiError } from "@/lib/api/http";
import { defaultWageMethod } from "@/lib/payment-methods/default-wage-method";
import {
  amountOfCents,
  expectedLines,
  hasUnreadableAmount,
  newIdempotencyKey,
  payableWorkers,
  samePayMonthContent,
  selectionOf,
  tickedAfterRedraw,
} from "@/lib/labor/pay-month";
import { formatMoney, formatMonthName, formatMonthYear } from "@/lib/utils/formatters";
import type { OwedWorker, PayMonthPayload } from "@/types/labor";

/** The month in every text of the confirmation: "11", "2026", "novembre", "novembre 2026". */
export function payMonthWords(month: string, locale: string) {
  return {
    month: String(Number(month.slice(5, 7))),
    year: month.slice(0, 4),
    monthName: formatMonthName(month, locale),
    monthYear: formatMonthYear(month, locale),
  };
}

function todayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** No answer from the server (network down, request cut): nothing is known to be written. */
function isOffline(err: unknown): boolean {
  if (err instanceof ApiError) return false;
  return err instanceof TypeError || (typeof navigator !== "undefined" && navigator.onLine === false);
}

/**
 * Folio's own error answer: JSON with the contract's `error` field and not a gateway status.
 * Only then is "Không khoản nào được ghi." true (any non-201 of our server writes nothing);
 * a gateway's page, an empty body or a 502/503/504 may come after the set was written
 * (po.md Q10 of wave 5, Tech Lead's width 15:45Z).
 */
function isFolioAnswer(err: unknown): boolean {
  if (!(err instanceof ApiError)) return false;
  if (err.status === 502 || err.status === 503 || err.status === 504) return false;
  const body = err.data;
  return typeof body === "object" && body !== null && typeof (body as { error?: unknown }).error === "string";
}

type Notice = null | "stale" | "offline" | "failed" | "failedUnsure";

export interface PayMonthProps {
  projectId: string;
  /** The viewed month, "YYYY-MM". */
  month: string;
  /** The site's name, for the title "Trả cả tháng 11/2026 · Nhà 5 – Vitry". */
  siteName: string;
  /** The site's company: its payment methods (and its wage default). Null hides the field. */
  companyId?: string | null;
  /** Bumped by the tab after any payment change: the entry reads the month again. */
  reloadSignal?: number;
  /** After a set was written (or found paid): refresh the month's figures. */
  onPaid: () => void;
}

/** The entry button and its confirmation. Mount it only for `project:manage_invoices`. */
export function PayMonth({ projectId, month, siteName, companyId, reloadSignal = 0, onPaid }: PayMonthProps) {
  const t = useTranslations("labor.payMonth");
  const locale = useLocale();
  const words = payMonthWords(month, locale);
  // The entry's own read, tagged with what it was read for: anyone owed, nobody owed, or the
  // read failed (the button stays usable; the dialog reads again and says so). Until the read
  // for the current month and signal answers, the entry counts as loading.
  const readFor = `${projectId}|${month}|${reloadSignal}`;
  const [entryRead, setEntryRead] = useState<{ for: string; state: "owed" | "none" | "unknown" } | null>(null);
  const entry = entryRead?.for === readFor ? entryRead.state : "loading";
  // One opening = one mount of the dialog = one fresh read and one key.
  const [opening, setOpening] = useState(0);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!month) return;
    let cancelled = false;
    fetchOwedWorkersForMonth(projectId, month)
      .then((res) => {
        if (cancelled) return;
        // An amount the page cannot read never counts as "paid": the dialog shows its error.
        const state = hasUnreadableAmount(res.workers)
          ? "unknown"
          : payableWorkers(res.workers).length > 0
            ? "owed"
            : "none";
        setEntryRead({ for: readFor, state });
      })
      .catch(() => {
        if (!cancelled) setEntryRead({ for: readFor, state: "unknown" });
      });
    return () => {
      cancelled = true;
    };
  }, [projectId, month, readFor]);

  if (!month) return null;
  const nobodyOwed = entry === "none";

  return (
    <>
      <DisabledReason reason={nobodyOwed ? t("nothingOwed", words) : null}>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={entry === "loading" || nobodyOwed}
          onClick={() => {
            setOpening((n) => n + 1);
            setOpen(true);
          }}
          data-testid="pay-month-open"
        >
          {t("button", words)}
        </Button>
      </DisabledReason>
      {opening > 0 && (
        <PayMonthDialog
          key={opening}
          projectId={projectId}
          month={month}
          siteName={siteName}
          companyId={companyId}
          open={open}
          onOpenChange={setOpen}
          onPaid={onPaid}
        />
      )}
    </>
  );
}

interface PayMonthDialogProps {
  projectId: string;
  month: string;
  siteName: string;
  companyId?: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPaid: () => void;
}

function PayMonthDialog({ projectId, month, siteName, companyId, open, onOpenChange, onPaid }: PayMonthDialogProps) {
  const t = useTranslations("labor.payMonth");
  const tLabor = useTranslations("labor");
  const tPayments = useTranslations("labor.payments");
  const tInvoices = useTranslations("invoices");
  const tWageDefault = useTranslations("paymentMethods.wageDefault");
  const tErrors = useTranslations("errors.unavailable");
  const locale = useLocale();
  const words = payMonthWords(month, locale);
  const { confirmWrite } = useLaborMonthClosures();
  const fieldId = useId();

  // The idempotency key of this opening (rotated only when the content changes after a send).
  const keyRef = useRef<string>("");
  if (!keyRef.current) keyRef.current = newIdempotencyKey();
  // The body last sent: "Thử lại" sends exactly it again, under the same key.
  const lastSent = useRef<PayMonthPayload | null>(null);
  // A send of this opening got no answer or an error answer: the server may have written that
  // set. Kept for the whole opening, even after a later 409 for another body.
  const unsure = useRef(false);
  const pendingRef = useRef(false);

  const [lines, setLines] = useState<OwedWorker[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [ticked, setTicked] = useState<Set<string>>(() => new Set());
  // The day this dialog opened on (it mounts afresh on each opening): its first date,
  // "Hôm nay" and the grid's today (one today).
  const [openedOn] = useState(todayKey);
  const [issueDate, setIssueDate] = useState(openedOn);
  const [methodId, setMethodId] = useState<string | null>(null);
  const [methodLabel, setMethodLabel] = useState<string | null>(null);
  const [methodsLoading, setMethodsLoading] = useState(Boolean(companyId));
  const methodTouched = useRef(false);
  const [notice, setNotice] = useState<Notice>(null);
  const [pending, setPending] = useState(false);
  // The date box holds a text that is not a date: paying waits (S3-WEB-23).
  const [dateInvalid, setDateInvalid] = useState(false);

  /** Reads the month's owed list. "open": everyone ticked; "redraw": unticks kept. */
  const load = useCallback(
    async (mode: "open" | "redraw", previous: OwedWorker[] = []) => {
      setLoadFailed(false);
      setLines(null);
      try {
        const res = await fetchOwedWorkersForMonth(projectId, month);
        if (hasUnreadableAmount(res.workers)) {
          setLoadFailed(true);
          return;
        }
        const fresh = payableWorkers(res.workers);
        setTicked((current) =>
          mode === "open" ? new Set(fresh.map((w) => w.worker_id)) : tickedAfterRedraw(previous, current, fresh),
        );
        setLines(fresh);
      } catch {
        setLoadFailed(true);
      }
    },
    [projectId, month],
  );

  useEffect(() => {
    void load("open");
  }, [load]);

  // The company's wage default, preselected unless the user already picked a method.
  useEffect(() => {
    if (!companyId) return;
    let cancelled = false;
    listPaymentMethodsAction(companyId)
      .then((res) => {
        if (cancelled || methodTouched.current || !res.ok) return;
        const found = defaultWageMethod(res.data);
        if (found) {
          setMethodId(found.id);
          setMethodLabel(found.label);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setMethodsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [companyId]);

  const describe = (w: OwedWorker) => `${w.name} — ${formatMonthYear(month, locale)}`;
  const selection = lines ? selectionOf(lines, ticked) : { count: 0, totalCents: 0 };
  const total = formatMoney(amountOfCents(selection.totalCents));
  const loading = lines === null && !loadFailed;

  function handleOpenChange(next: boolean) {
    // Nothing closes the confirmation while the post runs: its answer must be shown.
    if (!next && pendingRef.current) return;
    // Closed after a send that got no answer (or an error answer), even if a later send of this
    // opening got a 409: the server may have written that set, so the page reads the month
    // again; otherwise "Ghi nhận thanh toán" could pay the same wages twice.
    if (!next && unsure.current) {
      unsure.current = false;
      lastSent.current = null;
      onPaid();
    }
    onOpenChange(next);
  }

  function close() {
    onOpenChange(false);
  }

  async function send(body: PayMonthPayload) {
    if (pendingRef.current) return;
    pendingRef.current = true;
    setPending(true);
    setNotice(null);
    lastSent.current = body;
    const shown = lines ?? [];
    try {
      const res = await payMonth(projectId, body);
      lastSent.current = null;
      unsure.current = false;
      pendingRef.current = false;
      // 201 and 200 `replayed` read the same, once: what the server wrote.
      toast.success(t("doneToast", { ...words, count: res.count, amount: formatMoney(res.total) }));
      onPaid();
      close();
    } catch (err) {
      pendingRef.current = false;
      const conflict = payMonthConflictOf(err);
      if (conflict?.error === "nothing_to_pay") {
        lastSent.current = null;
        unsure.current = false;
        toast.info(t("nothingOwed", words));
        onPaid();
        close();
      } else if (conflict?.error === "stale_preview" && hasUnreadableAmount(conflict.workers ?? [])) {
        lastSent.current = null;
        setLines(null);
        setLoadFailed(true);
      } else if (conflict?.error === "stale_preview") {
        // Nothing was written: the fresh list replaces the old one; the same key is fine.
        lastSent.current = null;
        const fresh = payableWorkers(conflict.workers ?? []);
        setTicked((current) => tickedAfterRedraw(shown, current, fresh));
        setLines(fresh);
        setNotice("stale");
      } else if (conflict?.error === "idempotency_key_reused") {
        // The key already wrote another set: read the month again under a new key.
        lastSent.current = null;
        keyRef.current = newIdempotencyKey();
        setNotice("stale");
        void load("redraw", shown);
      } else {
        // "Thử lại" sends the same body under the same key, so it can never pay twice.
        unsure.current = true;
        setNotice(isOffline(err) ? "offline" : isFolioAnswer(err) ? "failed" : "failedUnsure");
      }
    } finally {
      pendingRef.current = false;
      setPending(false);
    }
  }

  async function submit() {
    if (pendingRef.current || !lines || dateInvalid) return;
    const expected = expectedLines(lines, ticked, describe);
    if (expected.length === 0) return;
    // A closed month still pays, after "Tháng X đã chốt. Vẫn lưu?" (as a single payment).
    if (!(await confirmWrite([month]))) return;
    const content = {
      service_month: `${month}-01`,
      issue_date: issueDate,
      payment_method_id: methodId,
      expected,
    };
    // Same content after a failed send: same key. Other content: a new key.
    if (lastSent.current && !samePayMonthContent(lastSent.current, content)) {
      keyRef.current = newIdempotencyKey();
    }
    await send({ ...content, idempotency_key: keyRef.current });
  }

  function retry() {
    if (lastSent.current) void send(lastSent.current);
  }

  function toggle(workerId: string) {
    setTicked((current) => {
      const next = new Set(current);
      if (next.has(workerId)) next.delete(workerId);
      else next.add(workerId);
      return next;
    });
  }

  const dateFieldId = `${fieldId}-date`;
  const methodFieldId = `${fieldId}-method`;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-lg" aria-describedby={undefined} data-testid="pay-month-dialog">
        <DialogHeader>
          <DialogTitle>{t("title", { ...words, site: siteName })}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          {notice === "stale" && (
            <p
              role="status"
              className="rounded-[calc(8px/var(--zoom-here))] bg-[var(--warning-tint)] px-3 py-2 text-step-2 font-medium text-[var(--warning-ink)]"
              data-testid="pay-month-stale"
            >
              {t("stale")}
            </p>
          )}

          {loadFailed ? (
            <ErrorState
              title={tPayments("loadFailed")}
              retryLabel={tErrors("retry")}
              onRetry={() => void load("open")}
              data-testid="pay-month-load-failed"
            />
          ) : loading ? (
            <div className="space-y-3" data-testid="pay-month-loading" aria-busy="true">
              {[0, 1, 2].map((i) => (
                <div key={i} className="flex items-center gap-3">
                  <Skeleton className="h-5 w-5 rounded" />
                  <Skeleton className="h-4 w-40" />
                  <div className="flex-1" />
                  <Skeleton className="h-4 w-20" />
                </div>
              ))}
            </div>
          ) : (
            <div data-testid="pay-month-list">
              <ul className="divide-y" style={{ borderColor: "var(--line)" }}>
                {lines!.map((w) => {
                  const id = `${fieldId}-w-${w.worker_id}`;
                  const isTicked = ticked.has(w.worker_id);
                  return (
                    <li key={w.worker_id} style={{ borderColor: "var(--line)" }}>
                      <label
                        htmlFor={id}
                        className="flex min-h-11 cursor-pointer items-center gap-3 py-2"
                        data-testid={`pay-month-row-${w.worker_id}`}
                      >
                        <input
                          id={id}
                          type="checkbox"
                          className="h-5 w-5 shrink-0 cursor-pointer accent-[var(--ink)] disabled:cursor-default"
                          checked={isTicked}
                          disabled={pending}
                          onChange={() => toggle(w.worker_id)}
                        />
                        <span
                          className="min-w-0 flex-1 break-words text-step-3 font-medium"
                          style={{ color: isTicked ? "var(--ink)" : "var(--muted)" }}
                        >
                          {w.name}
                        </span>
                        {/* Read-only: to pay another amount, pay that worker alone first (po.md §2.1). */}
                        <span
                          className="num shrink-0 text-step-3 font-semibold"
                          style={{ color: isTicked ? "var(--ink)" : "var(--muted)" }}
                        >
                          {formatMoney(w.owed)}
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
              <p
                className="num mt-2 border-t pt-3 text-right text-step-3 font-semibold"
                style={{ borderColor: "var(--line)" }}
                aria-live="polite"
                data-testid="pay-month-total"
              >
                {t("totalLine", { count: selection.count, amount: total })}
              </p>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            {companyId && (
              <div>
                <label htmlFor={methodFieldId} className="mb-1 block text-xs font-medium">
                  {tInvoices("paymentMethod.label")}
                </label>
                <PaymentMethodSelect
                  id={methodFieldId}
                  companyId={companyId}
                  value={methodId}
                  fallbackSelectedLabel={methodLabel}
                  onChange={(id) => {
                    methodTouched.current = true;
                    setMethodId(id);
                    setMethodLabel(null);
                  }}
                  disabled={pending}
                />
                {/* Only the preselected default carries a label here; any pick clears it. */}
                {methodId !== null && methodLabel !== null && (
                  <p className="mt-1 text-xs text-muted-foreground" data-testid="pay-month-wage-default">
                    {tWageDefault("hint")}
                  </p>
                )}
              </div>
            )}
            <div>
              <label htmlFor={dateFieldId} className="mb-1 block text-xs font-medium">
                {tLabor("date")}
              </label>
              {/* An emptied box keeps the day (as before): the field shows it again on leaving. */}
              <DateField
                id={dateFieldId}
                value={issueDate}
                onChange={(next) => {
                  if (next) setIssueDate(next);
                }}
                today={openedOn}
                className="h-auto py-1.5"
                disabled={pending}
                onInvalidChange={setDateInvalid}
                data-testid="pay-month-date"
              />
            </div>
          </div>

          {notice === "offline" && (
            <OfflineNote
              message={t("offline")}
              retryLabel={tErrors("retry")}
              onRetry={retry}
              retrying={pending}
              data-testid="pay-month-offline"
            />
          )}
          {(notice === "failed" || notice === "failedUnsure") && (
            <Alert variant="destructive" data-testid="pay-month-failed">
              <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
                <span data-testid="pay-month-failed-text">{t(notice)}</span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={retry}
                  disabled={pending}
                  data-testid="pay-month-failed-retry"
                >
                  {tErrors("retry")}
                </Button>
              </AlertDescription>
            </Alert>
          )}
        </div>

        <DialogFooter className="gap-2 sm:gap-2">
          <Button type="button" variant="outline" onClick={() => handleOpenChange(false)} disabled={pending}>
            {tLabor("cancel")}
          </Button>
          <Button
            type="button"
            onClick={() => void submit()}
            disabled={pending || loading || loadFailed || methodsLoading || selection.count === 0 || dateInvalid}
            aria-busy={pending || undefined}
            data-testid="pay-month-submit"
          >
            {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {t("submit", { count: selection.count, amount: total })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
