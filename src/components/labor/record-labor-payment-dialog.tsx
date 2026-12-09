"use client";

/**
 * RecordLaborPaymentDialog — slim create-invoice flow scoped to a single
 * labor payment: type is fixed to "labor", service_month is fixed to the
 * viewed month, and there is exactly one line item (amount-focused).
 *
 * Deliberately NOT a reuse of invoice-form.tsx: that form's multi-item,
 * multi-field layout is the right tool for a general invoice but overkill
 * for "pay this worker for this month" — the phase spec calls out a
 * dedicated slim dialog as the fallback when reuse isn't a good fit.
 * Posts directly via createInvoice, same endpoint invoice-form uses.
 *
 * Payment method is optional and only offered when the project has a
 * company (methods are company-scoped — same gate as invoice-form). It
 * feeds the labor payments company/personal split; leaving it empty keeps
 * the payment unattributed, editable later via the normal invoices flow.
 * It opens on the company's "Mặc định khi trả lương" (po.md §2.2), read fresh at
 * each opening; the user can change it or empty it. No default: empty, as before.
 */

import { useEffect, useId, useRef, useState } from "react";
import { useTranslations, useLocale } from "next-intl";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { DateField } from "@/components/ui/date-field";
import { LaborWorkerSelect } from "@/components/invoices/labor-worker-select";
import { PaymentMethodSelect } from "@/components/invoices/payment-method-select";
import { createInvoice } from "@/lib/api/invoice-api";
import { formatMonthYear } from "@/lib/utils/formatters";
import type { Worker } from "@/types/labor";
import type { CreateInvoicePayload } from "@/types/invoice";
import { MAX_LINE_UNIT_PRICE } from "@/lib/numeric-bounds";
import { ApiError } from "@/lib/api/http";
import { formatGroupedMoneyInput, parseMoneyInput } from "@/lib/utils/parse-money-input";
import { formatEUR } from "@/lib/api/labor";
import { useLaborMonthClosures } from "@/components/labor/month-closure-context";
import { listPaymentMethodsAction } from "@/app/[locale]/(app)/settings/companies/[id]/_actions/payment-methods-actions";
import { defaultWageMethod } from "@/lib/payment-methods/default-wage-method";

/** The API's limit on an invoice line description. */
const DESCRIPTION_MAX_LENGTH = 500;

/** An amount as the amount field shows it: "1 425,00" (fr), "1.425,00" (vi), "1,425.00" (en). */
function amountText(value: number, locale: string): string {
  return formatGroupedMoneyInput(value, locale);
}

/** What is still owed from a month balance (owed − paid): never below 0, in cents. */
function owedFrom(balance: number | undefined): number | undefined {
  if (balance === undefined || !Number.isFinite(balance)) return undefined;
  return Math.max(0, Math.round(balance * 100) / 100);
}

function todayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export interface RecordLaborPaymentDialogProps {
  projectId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Preselected worker (row-level trigger). Null from the header trigger —
   *  the user must pick one before saving. */
  worker: Worker | null;
  /** Viewed month, "YYYY-MM" — becomes service_month "YYYY-MM-01" on submit. */
  month: string;
  /** The project's company id. Payment methods are company-scoped, so the
   *  optional method picker only renders when this is set. */
  companyId?: string | null;
  /** A worker's balance for the viewed month (wages − worker-linked payments
   *  of that month only), or undefined when the worker has no row that month.
   *  Prefills the amount with what is still owed. */
  balanceFor?: (workerId: string) => number | undefined;
  onSaved: () => void;
}

export function RecordLaborPaymentDialog({
  projectId,
  open,
  onOpenChange,
  worker,
  month,
  companyId,
  balanceFor,
  onSaved,
}: RecordLaborPaymentDialogProps) {
  const t = useTranslations("labor.payments");
  const tLabor = useTranslations("labor");
  const tInvoices = useTranslations("invoices");
  const tWageDefault = useTranslations("paymentMethods.wageDefault");
  const { confirmWrite } = useLaborMonthClosures();
  const locale = useLocale();

  const [workerId, setWorkerId] = useState<string | null>(null);
  const [workerName, setWorkerName] = useState<string>("");
  const [issueDate, setIssueDate] = useState(todayKey());
  // The day this dialog opened on: its first date, "Hôm nay" and the grid's today (one today).
  const [openedOn, setOpenedOn] = useState(todayKey);
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState<string>("");
  // Typed by the user: a change of worker then keeps it instead of refilling.
  const [amountEdited, setAmountEdited] = useState(false);
  // Bumped on every prefill so the amount gets selected once it is rendered.
  const [prefillTick, setPrefillTick] = useState(0);
  const amountRef = useRef<HTMLInputElement>(null);
  // The method field: what the user picked once touched, else the company's
  // wage default of this opening (null while it is read, or when none is set).
  const [pickedMethodId, setPickedMethodId] = useState<string | null>(null);
  const [methodTouched, setMethodTouched] = useState(false);
  const [wageDefault, setWageDefault] = useState<{ id: string; label: string } | null>(null);
  const [wageDefaultLoading, setWageDefaultLoading] = useState(false);
  const paymentMethodId = methodTouched ? pickedMethodId : (wageDefault?.id ?? null);
  const showsWageDefault = !methodTouched && wageDefault !== null;
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The date box holds a text that is not a date: saving waits (S3-WEB-23).
  const [dateInvalid, setDateInvalid] = useState(false);
  // Each label names its field (screen readers, click-to-focus).
  const fieldId = useId();
  const workerFieldId = `${fieldId}-worker`;
  const dateFieldId = `${fieldId}-date`;
  const descriptionFieldId = `${fieldId}-description`;
  const amountFieldId = `${fieldId}-amount`;
  const methodFieldId = `${fieldId}-method`;

  const owed = workerId ? owedFrom(balanceFor?.(workerId)) : undefined;
  const prefill = (id: string | null) => {
    const o = id ? owedFrom(balanceFor?.(id)) : undefined;
    setAmount(o !== undefined && o > 0 ? amountText(o, locale) : "");
    setPrefillTick((n) => n + 1);
  };

  // Seed fields fresh each time the dialog opens.
  useEffect(() => {
    if (!open) return;
    const name = worker ? (worker.person_name ?? worker.name) : "";
    setWorkerId(worker?.id ?? null);
    setWorkerName(name);
    const day = todayKey();
    setOpenedOn(day);
    setIssueDate(day);
    setDescription(name ? `${name} — ${formatMonthYear(month, locale)}` : "");
    setAmountEdited(false);
    prefill(worker?.id ?? null);
    setPickedMethodId(null);
    setMethodTouched(false);
    setError(null);
    // `prefill` reads balanceFor at open time; a later refetch must not rewrite the field.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, worker, month, locale]);

  // The company's wage default, read at each opening (fresh after a Cài đặt change).
  // Save waits for it, so a quick click never sends "no method" by accident.
  useEffect(() => {
    if (!open || !companyId) {
      setWageDefault(null);
      setWageDefaultLoading(false);
      return;
    }
    let cancelled = false;
    setWageDefault(null);
    setWageDefaultLoading(true);
    listPaymentMethodsAction(companyId)
      .then((res) => {
        if (cancelled || !res.ok) return;
        const found = defaultWageMethod(res.data);
        setWageDefault(found ? { id: found.id, label: found.label } : null);
      })
      .catch(() => {
        // The field stays empty, as with no default.
      })
      .finally(() => {
        if (!cancelled) setWageDefaultLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, companyId]);

  // Select the prefilled amount so typing replaces it.
  useEffect(() => {
    if (!open || prefillTick === 0) return;
    // The dialog moves focus to its first field when it opens; selecting before that
    // lands loses the selection, so wait until the dialog has settled.
    const timer = window.setTimeout(() => {
      const el = amountRef.current;
      if (el && el.value) {
        el.focus();
        el.select();
      }
    }, 50);
    return () => window.clearTimeout(timer);
  }, [open, prefillTick]);

  async function handleSave() {
    // An emptied box is "" at once: no day, no save (TL should-fix of 23:12Z).
    if (dateInvalid || !issueDate) return;
    setError(null);
    if (!workerId) {
      setError(t("errorWorkerRequired"));
      return;
    }
    // "1000,50" and "1 000,50" read as 1000.5: Number() would refuse the comma
    // and a number input would drop it (100050).
    const numericAmount = parseMoneyInput(amount) ?? Number.NaN;
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setError(t("errorAmountPositive"));
      return;
    }
    if (numericAmount > MAX_LINE_UNIT_PRICE) {
      setError(tLabor("errors.amountTooLarge", { max: MAX_LINE_UNIT_PRICE }));
      return;
    }
    const payload: CreateInvoicePayload = {
      type: "labor",
      issue_date: issueDate,
      recipient_name: workerName,
      items: [
        {
          description: description.trim() || workerName,
          quantity: 1,
          unit_price: numericAmount,
          vat_rate: 0,
        },
      ],
      payment_method_id: paymentMethodId,
      service_month: `${month}-01`,
      worker_id: workerId,
    };
    // A payment for a closed month still saves, after "Tháng X đã chốt. Vẫn lưu?".
    if (!(await confirmWrite([month]))) return;
    setIsSaving(true);
    try {
      await createInvoice(projectId, payload);
      toast.success(t("recordedToast"));
      onSaved();
      onOpenChange(false);
    } catch (err) {
      // Never the raw "HTTP 400: BAD REQUEST": a refused description says
      // why, any other failure gets the translated generic message.
      const message = err instanceof ApiError ? (err.data as { message?: string } | undefined)?.message : undefined;
      setError(
        err instanceof ApiError && err.status === 400 && /\bdescription\b/.test(message ?? "")
          ? t("descriptionTooLong", { max: DESCRIPTION_MAX_LENGTH })
          : t("recordFailed"),
      );
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>
            {workerName ? t("recordPaymentFor", { name: workerName }) : t("recordPayment")}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-3">
          {!worker && (
            <div>
              <label htmlFor={workerFieldId} className="mb-1 block text-xs font-medium">
                {tInvoices("workerPicker")}
              </label>
              <LaborWorkerSelect
                id={workerFieldId}
                projectId={projectId}
                value={workerId}
                onChange={(id, w) => {
                  setWorkerId(id);
                  const name = w ? (w.person_name ?? w.name) : "";
                  setWorkerName(name);
                  setDescription(name ? `${name} — ${formatMonthYear(month, locale)}` : "");
                  if (!amountEdited) prefill(id);
                }}
                disabled={isSaving}
              />
            </div>
          )}

          <div>
            <label htmlFor={dateFieldId} className="mb-1 block text-xs font-medium">
              {tLabor("date")}
            </label>
            <DateField
              id={dateFieldId}
              value={issueDate}
              onChange={setIssueDate}
              today={openedOn}
              className="h-auto py-1.5"
              disabled={isSaving}
              helpLine
              onInvalidChange={setDateInvalid}
            />
          </div>

          <div>
            <label htmlFor={descriptionFieldId} className="mb-1 block text-xs font-medium">
              {tInvoices("description")}
            </label>
            <input
              id={descriptionFieldId}
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={DESCRIPTION_MAX_LENGTH}
              className="w-full rounded-md border bg-background px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
              disabled={isSaving}
            />
          </div>

          <div>
            <label htmlFor={amountFieldId} className="mb-1 block text-xs font-medium">
              {tInvoices("totalAmount")}
            </label>
            <input
              id={amountFieldId}
              type="text"
              inputMode="decimal"
              autoComplete="off"
              placeholder={locale === "en" ? "0.00" : "0,00"}
              value={amount}
              onChange={(e) => {
                setAmount(e.target.value);
                setAmountEdited(true);
              }}
              ref={amountRef}
              className="w-full rounded-md border bg-background px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
              disabled={isSaving}
              autoFocus
              aria-describedby={owed !== undefined ? `${amountFieldId}-owed` : undefined}
              data-testid="record-payment-amount"
            />
            {owed !== undefined && (
              <p
                id={`${amountFieldId}-owed`}
                className="mt-1 text-xs text-muted-foreground"
                data-testid="record-payment-owed"
              >
                {owed > 0
                  ? t("owedForMonth", { month: formatMonthYear(month, locale), amount: formatEUR(owed) })
                  : t("monthSettled")}
              </p>
            )}
          </div>

          {companyId && (
            <div>
              <label htmlFor={methodFieldId} className="mb-1 block text-xs font-medium">
                {tInvoices("paymentMethod.label")}
              </label>
              <PaymentMethodSelect
                id={methodFieldId}
                companyId={companyId}
                value={paymentMethodId}
                fallbackSelectedLabel={showsWageDefault ? wageDefault.label : null}
                onChange={(id) => {
                  setMethodTouched(true);
                  setPickedMethodId(id);
                }}
                disabled={isSaving}
              />
              {showsWageDefault && (
                <p className="mt-1 text-xs text-muted-foreground" data-testid="record-payment-wage-default">
                  {tWageDefault("hint")}
                </p>
              )}
            </div>
          )}

          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
        </div>

        <DialogFooter className="gap-2 sm:gap-2">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={isSaving}>
            {tLabor("cancel")}
          </Button>
          <Button type="button" onClick={handleSave} disabled={isSaving || wageDefaultLoading || dateInvalid || !issueDate}>
            {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {tInvoices("save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
