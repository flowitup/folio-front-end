"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations, useLocale } from "next-intl";
import { toast } from "sonner";
import { Printer, Pencil, Trash2, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  InvoiceForm,
  classifyActionError,
  classifySubmitError,
  invoiceValidationMessages,
} from "@/components/invoices/invoice-form";
import { InvoiceAttachments } from "@/components/invoices/invoice-attachments";
import { PaymentMethodSelect } from "@/components/invoices/payment-method-select";
import { updateInvoice, deleteInvoice } from "@/lib/api/invoice-api";
import { localizeMethodLabel } from "@/lib/payment-methods/localize-method-label";
import {
  REFUND_STATUS_STAMP,
  REFUND_STATUS_I18N,
  refundStatusI18nKey,
} from "@/lib/invoices/refundable-status-display";
import { formatDate, formatEUR, formatMonthYear, formatUnitPriceEUR } from "@/lib/utils/formatters";
import { formatQuantity, formatVatRate, invoiceTotals } from "@/lib/invoices/invoice-totals";
import { invoiceItemLabel } from "@/lib/invoices/invoice-item-label";
import { TransferToCompanyPaymentAction } from "@/components/invoices/transfer-to-company-payment-action";
import { InvoiceHighlightPicker } from "@/components/invoices/invoice-highlight-picker";
import { RefundSourceIndicator } from "@/components/invoices/refund-source-indicator";
import { TruncatedStamp } from "@/components/invoices/truncated-stamp";
import type { Invoice, UpdateInvoicePayload, InvoiceType } from "@/types/invoice";
import { ledgerTypeOf } from "@/lib/invoices/group-invoices-by-month";
import { isClientPayment } from "@/lib/invoices/client-payment";
import { BankRefundedClientTick } from "@/components/invoices/bank-refunded-client-tick";
import { NotBankMoneyFlag } from "@/components/invoices/not-bank-money-flag";
import { isManualRelease } from "@/lib/dashboard/bank-release-metrics";
import { expenseDeleteQuestion } from "@/lib/invoices/delete-confirm";
import { useConfirm } from "@/hooks/use-confirm";

const TYPE_BADGE_CLASS: Record<InvoiceType, string> = {
  released_funds: "stamp",
  labor: "stamp accent",
  materials_services: "stamp positive",
  others: "stamp muted",
  return: "stamp warning",
};

interface InvoiceDetailContentProps {
  invoice: Invoice;
  canManage: boolean;
  /**
   * Offer "Transfer to company payment". The backend allows it to company
   * admins of the project's company only, so a manager must not see it.
   */
  canTransferToCompany?: boolean;
  /**
   * UUID of the company that owns this project.
   * Forwarded to InvoiceForm for payment method selection.
   * When null, the payment method field is hidden in edit mode.
   */
  companyId?: string | null;
  /**
   * Display name of the construction company associated with this project.
   * When present and invoice has a refundable_status, shown in arrow notation
   * next to the payment method label.
   */
  companyName?: string | null;
  /** Called after a successful update so parent can refresh state. */
  onUpdated: (updated: Invoice) => void;
  /** Called after a successful delete so parent can close/redirect. */
  onDeleted: () => void;
  /**
   * Called after a successful company-payment transfer so the parent list
   * can reload and the detail's displayed status refreshes.
   */
  onTransferred?: () => void;
  /** Used to open the print page in a new tab. */
  printUrl: string;
}

/**
 * Pure render of an invoice's detail body — view, edit, attachments.
 * Stateless about WHERE it's mounted (modal or full page).
 */
export function InvoiceDetailContent({
  invoice,
  canManage,
  canTransferToCompany = false,
  companyId,
  companyName,
  onUpdated,
  onDeleted,
  onTransferred,
  printUrl,
}: InvoiceDetailContentProps) {
  const t = useTranslations("invoices");
  const tBuiltins = useTranslations("paymentMethods.builtins");
  const { ask, dialog: confirmDialog } = useConfirm();
  const locale = useLocale();
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A refusal is shown above the (long) edit form: bring it into view.
  const errorRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (error) errorRef.current?.scrollIntoView?.({ block: "center", behavior: "smooth" });
  }, [error]);
  const [isAttributing, setIsAttributing] = useState(false);
  // Refunded = locked by the API (only the highlight stays editable).
  const isRefunded = invoice.refundable_status === "refunded";

  /** Extract a user-facing message from an API error, falling back to a default. */
  function extractErrorMessage(err: unknown, fallback: string): string {
    if (err && typeof err === "object") {
      const e = err as Record<string, unknown>;
      const msg =
        (e.data as Record<string, unknown> | undefined)?.message ??
        (e.body as Record<string, unknown> | undefined)?.message;
      if (typeof msg === "string" && msg.trim()) return msg;
    }
    return err instanceof Error ? err.message : fallback;
  }

  const handleUpdate = async (payload: UpdateInvoicePayload) => {
    setIsSaving(true);
    setError(null);
    try {
      const updated = await updateInvoice(invoice.project_id, invoice.id, payload);
      onUpdated(updated);
      setIsEditing(false);
    } catch (err) {
      setError(
        classifySubmitError(
          err,
          (remaining) => t("errorRefundExceedsSource", { remaining }),
          t("errorServiceMonthNotAllowed"),
          t("errorAppliedExceedsTarget"),
          t("errorWorkerLinkNotAllowed"),
          t("errorWorkerNotInProject"),
          t("errorPaymentMethodInactive"),
          invoiceValidationMessages(t),
          { forbidden: t("errorForbiddenSave"), fallback: t("errorSaveFailed") }
        )
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!(await ask(expenseDeleteQuestion(t, invoice)))) return;
    try {
      await deleteInvoice(invoice.project_id, invoice.id);
      onDeleted();
    } catch (err) {
      setError(classifyActionError(err, invoiceValidationMessages(t), t("deleteInvoiceFailed")));
    }
  };

  /**
   * Sets who an auto-generated released_funds row is attributed to (company vs
   * personal) by updating its payment method. The backend only accepts
   * payment_method_id in this PATCH — any other field is rejected — so this
   * request must stay a single-field payload.
   */
  const handleAttributionChange = async (newPaymentMethodId: string | null) => {
    setIsAttributing(true);
    try {
      const updated = await updateInvoice(invoice.project_id, invoice.id, {
        payment_method_id: newPaymentMethodId,
      });
      onUpdated(updated);
      toast.success(t("releaseAttribution.success"));
    } catch (err) {
      toast.error(extractErrorMessage(err, t("releaseAttribution.error")));
    } finally {
      setIsAttributing(false);
    }
  };

  return (
    <div className="space-y-3">
      {confirmDialog}
      {/* Action bar — wraps on phones: the row sits inside overflow-hidden
          wrappers (expand animation, mobile card), so anything that overflowed
          was clipped and Edit/Delete became unreachable. */}
      <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-4">
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          <h2 className="text-lg font-semibold tracking-tight font-mono whitespace-nowrap">
            {invoice.invoice_number}
          </h2>
          <span className={TYPE_BADGE_CLASS[ledgerTypeOf(invoice)]}>
            {isClientPayment(invoice) ? t("clientPaid") : t(`types.${ledgerTypeOf(invoice)}`)}
          </span>
          {invoice.type === "released_funds" && invoice.is_cash_advance && (
            <span
              className="stamp accent"
              title={t("cashAdvance.hint")}
              data-testid="cash-advance-badge-detail"
            >
              {t("cashAdvance.badge")}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5" data-testid="invoice-detail-actions">
          <Button
            variant="outline"
            size="sm"
            aria-label={t("printPdf")}
            onClick={() => window.open(printUrl, "_blank")}
          >
            <Printer className="h-4 w-4 sm:mr-1" />
            <span className="hidden sm:inline">{t("printPdf")}</span>
          </Button>
          {canTransferToCompany &&
            !isEditing &&
            invoice.type === "materials_services" &&
            invoice.refundable_status == null &&
            !invoice.paid_by_company && (
              <TransferToCompanyPaymentAction
                invoiceId={invoice.id}
                onSuccess={() => onTransferred?.()}
              />
            )}
          {canManage && !isEditing && !invoice.is_auto_generated && (
            <>
              <InvoiceHighlightPicker invoice={invoice} onUpdated={onUpdated} />
              {/* The API locks a refunded expense until its refund status is
                  cleared: no Edit/Delete that could only fail (note below). */}
              {!isRefunded && (
                <>
                  <Button variant="outline" size="sm" onClick={() => setIsEditing(true)}>
                    <Pencil className="h-4 w-4 mr-1" />
                    {t("edit")}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-muted-foreground hover:text-destructive"
                    aria-label={t("delete")}
                    onClick={handleDelete}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </>
              )}
            </>
          )}
          {isEditing && (
            <Button variant="ghost" size="sm" onClick={() => setIsEditing(false)}>
              {t("cancel")}
            </Button>
          )}
        </div>
      </div>

      {canManage && isRefunded && !invoice.is_auto_generated && (
        <p
          className="flex items-center gap-1.5 text-xs text-muted-foreground"
          data-testid="invoice-refunded-locked"
        >
          <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden />
          {t("errorRefundedLocked")}
        </p>
      )}

      {error && (
        <Alert variant="destructive" ref={errorRef}>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {/* Bank rule A (po.md §14.4): on a client payment, the tick that makes it
          count against the bank credit. Only when the API knows the tick. */}
      {!isEditing && isClientPayment(invoice) && invoice.bank_credit_kind !== undefined && (
        <BankRefundedClientTick invoice={invoice} canTick={canManage} onUpdated={onUpdated} />
      )}

      {/* Flag "Không phải tiền NH" (owner card A, S3-BE-10): on a manual release,
          set by whoever may edit the row. Only when the API knows the flag. */}
      {!isEditing && isManualRelease(invoice) && invoice.not_bank_money !== undefined && (
        <NotBankMoneyFlag invoice={invoice} canFlag={canManage} onUpdated={onUpdated} />
      )}

      {isEditing ? (
        <InvoiceForm
          onSubmit={handleUpdate}
          isLoading={isSaving}
          companyId={companyId}
          projectId={invoice.project_id}
          editingInvoiceId={invoice.id}
          locale={locale}
          paymentMethodLabel={invoice.payment_method_label ?? null}
          initialValues={{
            type: invoice.type,
            issue_date: invoice.issue_date,
            recipient_name: invoice.recipient_name,
            recipient_address: invoice.recipient_address ?? undefined,
            notes: invoice.notes ?? undefined,
            items: invoice.items.map((item) => ({
              description: item.description,
              quantity: item.quantity,
              unit_price: item.unit_price,
              vat_rate: item.vat_rate ?? 0,
            })),
            payment_method_id: invoice.payment_method_id ?? null,
            refunds_invoice_id: invoice.refunds_invoice_id ?? null,
            service_month: invoice.service_month ?? null,
            settled_via: invoice.settled_via ?? null,
            applied_to_invoice_id: invoice.applied_to_invoice_id ?? null,
            worker_id: invoice.worker_id ?? null,
            is_cash_advance: invoice.is_cash_advance ?? false,
            // Only when the API knows the flag: the form then shows its control.
            ...(invoice.not_bank_money !== undefined ? { not_bank_money: invoice.not_bank_money } : {}),
          }}
        />
      ) : (
        <>
          {/* Meta */}
          <Card>
            <CardContent className="py-3 px-4">
              <dl className="grid grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-4">
                <div>
                  <dt className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                    {t("issueDate")}
                  </dt>
                  <dd className="mt-0.5 text-sm">{formatDate(invoice.issue_date)}</dd>
                </div>
                {/* A worker-linked labor invoice is already identified by its worker
                    (group header, picker); the recipient snapshot would repeat the
                    same name. Unassigned labor invoices keep it — it is their only
                    identity. Print/PDF documents keep the payee unconditionally. */}
                {!(invoice.type === "labor" && invoice.worker_id) && (
                  <div>
                    <dt className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                      {t("recipient")}
                    </dt>
                    <dd className="mt-0.5 text-sm">{invoice.recipient_name}</dd>
                  </div>
                )}
                {invoice.recipient_address && (
                  <div>
                    <dt className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                      {t("recipientAddress")}
                    </dt>
                    <dd className="mt-0.5 text-sm whitespace-pre-line">
                      {invoice.recipient_address}
                    </dd>
                  </div>
                )}
                <div>
                  <dt className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                    {t("paymentMethod.label")}
                  </dt>
                  <dd className="mt-0.5 text-sm flex flex-wrap items-center gap-1.5">
                    {invoice.refundable_status != null && companyName ? (
                      <TruncatedStamp
                        className="max-w-[200px]"
                        label={
                          invoice.payment_method_label?.trim()
                            ? `${localizeMethodLabel(invoice.payment_method_label, tBuiltins)} → ${companyName}`
                            : `→ ${companyName}`
                        }
                      />
                    ) : (
                      <span>
                        {invoice.payment_method_label
                          ? localizeMethodLabel(invoice.payment_method_label, tBuiltins)
                          : t("paymentMethod.none")}
                      </span>
                    )}
                    {invoice.refundable_status != null && (
                      <span className={REFUND_STATUS_STAMP[invoice.refundable_status]}>
                        {t(
                          refundStatusI18nKey(invoice) ??
                            REFUND_STATUS_I18N[invoice.refundable_status]
                        )}
                      </span>
                    )}
                    <RefundSourceIndicator
                      refundable_status={invoice.refundable_status}
                      has_bank_refund={invoice.has_bank_refund}
                      refunded_by={invoice.refunded_by}
                    />
                  </dd>
                  {invoice.paid_with_returns && invoice.paid_with_returns.length > 0 && (
                    <div className="mt-1 flex flex-col gap-0.5" data-testid="paid-with-avoir">
                      {invoice.paid_with_returns.map((r) => (
                        <span key={r.invoice_number} className="text-xs text-muted-foreground">
                          {t("paidWithAvoir", {
                            number: r.invoice_number,
                            amount: formatEUR(r.total_amount),
                          })}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
                {canManage &&
                  invoice.is_auto_generated &&
                  invoice.type === "released_funds" &&
                  companyId && (
                    <div className="col-span-2 sm:col-span-4">
                      <dt className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                        {t("releaseAttribution.label")}
                      </dt>
                      <dd className="mt-0.5">
                        <PaymentMethodSelect
                          companyId={companyId}
                          value={invoice.payment_method_id}
                          onChange={handleAttributionChange}
                          allowCreate={false}
                          disabled={isAttributing}
                          className="max-w-xs"
                          fallbackSelectedLabel={invoice.payment_method_label}
                        />
                      </dd>
                    </div>
                  )}
              </dl>
              {invoice.type === "return" && invoice.refunds_invoice_number && (
                <div className="mt-2 border-t pt-2">
                  <dt className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                    {t("refundsInvoiceLabel")}
                  </dt>
                  <dd className="mt-0.5 text-sm">
                    {t("refundOf", { number: invoice.refunds_invoice_number })}
                  </dd>
                </div>
              )}
              {invoice.type === "return" && invoice.settled_via && (
                <div className="mt-2 border-t pt-2" data-testid="invoice-settlement">
                  <dt className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                    {t("settledVia.label")}
                  </dt>
                  <dd className="mt-0.5 text-sm">
                    {t(`settledVia.${invoice.settled_via}`)}
                    {invoice.settled_via === "avoir" && !invoice.applied_to_invoice_id && (
                      <span className="stamp warning ml-2">{t("settledVia.outstanding")}</span>
                    )}
                  </dd>
                  {invoice.settled_via === "avoir" && invoice.applied_to_invoice_number && (
                    <>
                      <dt className="mt-2 text-xs font-medium text-muted-foreground uppercase tracking-wide">
                        {t("appliedToInvoiceLabel")}
                      </dt>
                      <dd className="mt-0.5 text-sm">{invoice.applied_to_invoice_number}</dd>
                    </>
                  )}
                </div>
              )}
              {invoice.type === "labor" && invoice.service_month && (
                <div className="mt-2 border-t pt-2">
                  <dt className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                    {t("serviceMonth")}
                  </dt>
                  <dd className="mt-0.5 text-sm">
                    {formatMonthYear(invoice.service_month, locale)}
                  </dd>
                </div>
              )}
              {invoice.notes && (
                <div className="mt-2 border-t pt-2">
                  <dt className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                    {t("notes")}
                  </dt>
                  <dd className="mt-0.5 text-base text-foreground whitespace-pre-line">{invoice.notes}</dd>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Line items */}
          <Card>
            <CardContent className="p-0">
              {(() => {
                // Show VAT column only when at least one item carries a non-zero rate.
                const hasVat = invoice.items.some((it) => (it.vat_rate ?? 0) > 0);
                // Exact HT (half-up to the cent) and VAT = TTC − HT, as the API rounds.
                const { totalHt, totalVat } = invoiceTotals(invoice.items, invoice.total_amount);

                return (
                  <>
                    {/* Mobile stacked cards — hidden on desktop */}
                    <div className="lg:hidden">
                      {invoice.items.map((item, i) => (
                        <div
                          key={i}
                          className="border-b px-3 py-2.5 last:border-0"
                          style={{ borderColor: "var(--line)" }}
                        >
                          {/* Description full width */}
                          <div className="text-[13px]">{invoiceItemLabel(invoice, item.description, (number) => t("bankRefundLine", { number }))}</div>
                          {/* Qty × UnitPrice on left, Total on right */}
                          <div className="mt-1 flex items-center justify-between gap-2">
                            <span
                              className="num text-[12px]"
                              style={{ color: "var(--muted)" }}
                            >
                              {formatQuantity(item.quantity, locale)} × {formatUnitPriceEUR(item.unit_price)}
                              {hasVat && (item.vat_rate ?? 0) > 0 && (
                                <span className="ml-1">({formatVatRate(item.vat_rate ?? 0, locale)})</span>
                              )}
                            </span>
                            <span className="num text-[13px] font-medium">
                              {formatEUR(item.total)}
                            </span>
                          </div>
                        </div>
                      ))}
                      {/* Totals footer: HT/TVA/TTC when VAT present, otherwise single Total */}
                      {hasVat ? (
                        <>
                          <div
                            className="flex items-center justify-between px-3 py-1.5 border-t"
                            style={{ borderColor: "var(--line)" }}
                          >
                            <span className="text-xs text-muted-foreground">{t("totalHt")}</span>
                            <span className="num text-[13px]">{formatEUR(totalHt)}</span>
                          </div>
                          <div
                            className="flex items-center justify-between px-3 py-1.5"
                          >
                            <span className="text-xs text-muted-foreground">{t("totalTva")}</span>
                            <span className="num text-[13px]">{formatEUR(totalVat)}</span>
                          </div>
                          <div
                            className="flex items-center justify-between px-3 py-2 border-t"
                            style={{ background: "var(--paper-2)", borderColor: "var(--line)" }}
                          >
                            <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                              {t("totalTtc")}
                            </span>
                            <span className="num font-bold text-[13px]">
                              {formatEUR(invoice.total_amount)}
                            </span>
                          </div>
                        </>
                      ) : (
                        <div
                          className="flex items-center justify-between px-3 py-2 border-t"
                          style={{ background: "var(--paper-2)", borderColor: "var(--line)" }}
                        >
                          <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                            {t("totalAmount")}
                          </span>
                          <span className="num font-bold text-[13px]">
                            {formatEUR(invoice.total_amount)}
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Desktop table — hidden on mobile */}
                    <div className="hidden overflow-x-auto lg:block">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b bg-muted/30">
                            <th className="px-3 py-1.5 text-left text-xs font-medium text-muted-foreground uppercase tracking-wide">
                              {t("description")}
                            </th>
                            <th className="px-3 py-1.5 text-right text-xs font-medium text-muted-foreground uppercase tracking-wide">
                              {t("quantity")}
                            </th>
                            <th className="px-3 py-1.5 text-right text-xs font-medium text-muted-foreground uppercase tracking-wide">
                              {/* "before / incl. VAT" only beside a VAT column; a document
                                  without VAT (a wage row, for one) keeps the plain words. */}
                              {hasVat ? t("unitPriceExclVat") : t("unitPrice")}
                            </th>
                            {hasVat && (
                              <th className="px-3 py-1.5 text-right text-xs font-medium text-muted-foreground uppercase tracking-wide">
                                {t("vatRate")}
                              </th>
                            )}
                            <th className="px-3 py-1.5 text-right text-xs font-medium text-muted-foreground uppercase tracking-wide">
                              {hasVat ? t("totalInclVat") : t("total")}
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {invoice.items.map((item, i) => (
                            <tr key={i} className="border-b last:border-0">
                              <td className="px-3 py-1.5">{invoiceItemLabel(invoice, item.description, (number) => t("bankRefundLine", { number }))}</td>
                              <td className="px-3 py-1.5 text-right">{formatQuantity(item.quantity, locale)}</td>
                              <td className="px-3 py-1.5 text-right">{formatUnitPriceEUR(item.unit_price)}</td>
                              {hasVat && (
                                <td className="px-3 py-1.5 text-right">
                                  {(item.vat_rate ?? 0) > 0 ? formatVatRate(item.vat_rate ?? 0, locale) : "—"}
                                </td>
                              )}
                              <td className="px-3 py-1.5 text-right font-medium">
                                {formatEUR(item.total)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot>
                          {hasVat ? (
                            <>
                              <tr>
                                <td
                                  colSpan={hasVat ? 4 : 3}
                                  className="px-3 py-1 text-right text-xs text-muted-foreground"
                                >
                                  {t("totalHt")}
                                </td>
                                <td className="px-3 py-1 text-right text-xs">
                                  {formatEUR(totalHt)}
                                </td>
                              </tr>
                              <tr>
                                <td
                                  colSpan={hasVat ? 4 : 3}
                                  className="px-3 py-1 text-right text-xs text-muted-foreground"
                                >
                                  {t("totalTva")}
                                </td>
                                <td className="px-3 py-1 text-right text-xs">
                                  {formatEUR(totalVat)}
                                </td>
                              </tr>
                              <tr className="border-t bg-muted/30">
                                <td
                                  colSpan={hasVat ? 4 : 3}
                                  className="px-3 py-1.5 text-right font-semibold text-sm"
                                >
                                  {t("totalTtc")}
                                </td>
                                <td className="px-3 py-1.5 text-right font-bold">
                                  {formatEUR(invoice.total_amount)}
                                </td>
                              </tr>
                            </>
                          ) : (
                            <tr className="border-t bg-muted/30">
                              <td colSpan={3} className="px-3 py-1.5 text-right font-semibold text-sm">
                                {t("totalAmount")}
                              </td>
                              <td className="px-3 py-1.5 text-right font-bold">
                                {formatEUR(invoice.total_amount)}
                              </td>
                            </tr>
                          )}
                        </tfoot>
                      </table>
                    </div>
                  </>
                );
              })()}
            </CardContent>
          </Card>

          {/* Attachments */}
          <InvoiceAttachments invoice={invoice} canManage={canManage} />
        </>
      )}
    </div>
  );
}
