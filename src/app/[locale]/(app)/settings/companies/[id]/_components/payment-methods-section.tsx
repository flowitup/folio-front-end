"use client";

/**
 * PaymentMethodsSection — Card-based UI for managing company payment methods.
 *
 * Mounted by CompanyPaymentMethodsCard (Settings › Company, for an admin of
 * the selected company) and by AdminCompanyManagePage (platform ops, any
 * company). Both gates match the backend, which accepts platform ops OR an
 * admin of this company for every mutation, so the section always renders its
 * full set of controls. The parent fetches the list via listPaymentMethodsAction
 * and passes it as `initial`; after each mutation the section refetches via the
 * server action so usage_count stays accurate.
 *
 * Each active row carries the switch "Mặc định khi trả lương" (po.md §2.2, S3-BE-2):
 * one method per company, preselected in the wage payment dialogs only. Turning
 * it on for a method moves it there; turning it off clears it. The server keeps
 * the rule (an active method of this company; archiving the default clears it),
 * and the list it returns is the one shown.
 *
 * Split across three files:
 *   - payment-methods-section.tsx   (this file — Card, list, dialog state)
 *   - payment-method-row.tsx        (single row with edit-in-place + badges)
 *   - payment-method-add-form.tsx   (inline-add input)
 */

import { useState, useRef } from "react";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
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
import {
  createPaymentMethodAction,
  updatePaymentMethodAction,
  deletePaymentMethodAction,
  setWageDefaultMethodAction,
} from "../_actions/payment-methods-actions";
import { PaymentMethodRow } from "./payment-method-row";
import { PaymentMethodAddForm } from "./payment-method-add-form";
import type { PaymentMethod, PaymentPurse } from "@/lib/api/payment-methods-api";

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

interface PaymentMethodsSectionProps {
  initial: PaymentMethod[];
  companyId: string;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function PaymentMethodsSection({
  initial,
  companyId,
}: PaymentMethodsSectionProps) {
  const t = useTranslations("paymentMethods");

  const [methods, setMethods] = useState<PaymentMethod[]>(initial);
  const [isMutating, setIsMutating] = useState(false);
  const mutatingRef = useRef(false);
  // The row whose "Mặc định khi trả lương" save is running (its switch shows progress).
  const [wageDefaultBusyId, setWageDefaultBusyId] = useState<string | null>(null);

  // Delete confirm dialog state
  const [deletingMethod, setDeletingMethod] = useState<PaymentMethod | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const deletingRef = useRef(false);

  // ---------------------------------------------------------------------------
  // Guard: only one mutation at a time
  // ---------------------------------------------------------------------------

  function startMutation(): boolean {
    if (mutatingRef.current) return false;
    mutatingRef.current = true;
    setIsMutating(true);
    return true;
  }

  function endMutation() {
    setIsMutating(false);
    mutatingRef.current = false;
  }

  // ---------------------------------------------------------------------------
  // Handlers
  // ---------------------------------------------------------------------------

  async function handleAdd(label: string, purse: PaymentPurse): Promise<boolean> {
    if (!startMutation()) return false;
    try {
      const result = await createPaymentMethodAction(companyId, label, purse);
      if (!result.ok) {
        toast.error(result.error.message);
        return false;
      }
      setMethods(result.data);
      toast.success(t("toasts.created"));
      return true;
    } catch {
      toast.error(t("errors.generic"));
      return false;
    } finally {
      endMutation();
    }
  }

  async function handleRename(
    id: string,
    newLabel: string,
    isCompanyPayment: boolean,
    isPersonalPayment: boolean
  ): Promise<boolean> {
    if (!startMutation()) return false;
    // Only the purse toggles changed: say "updated", not "renamed".
    const renamed = methods.find((m) => m.id === id)?.label !== newLabel;
    try {
      const result = await updatePaymentMethodAction(companyId, id, {
        label: newLabel,
        isCompanyPayment,
        isPersonalPayment,
      });
      if (!result.ok) {
        toast.error(result.error.message);
        return false;
      }
      setMethods(result.data);
      toast.success(t(renamed ? "toasts.renamed" : "toasts.updated"));
      return true;
    } catch {
      toast.error(t("errors.generic"));
      return false;
    } finally {
      endMutation();
    }
  }

  async function handleWageDefault(method: PaymentMethod, on: boolean) {
    if (!startMutation()) return;
    setWageDefaultBusyId(method.id);
    try {
      const result = await setWageDefaultMethodAction(companyId, on ? method.id : null);
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      setMethods(result.data);
      toast.success(t("toasts.updated"));
    } catch {
      toast.error(t("errors.generic"));
    } finally {
      setWageDefaultBusyId(null);
      endMutation();
    }
  }

  async function handleDeleteConfirm() {
    if (!deletingMethod || deletingRef.current) return;
    deletingRef.current = true;
    setIsDeleting(true);
    try {
      const result = await deletePaymentMethodAction(companyId, deletingMethod.id);
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      setMethods(result.data);
      setDeletingMethod(null);
      toast.success(t("toasts.deleted"));
    } catch {
      toast.error(t("errors.not_found"));
    } finally {
      setIsDeleting(false);
      deletingRef.current = false;
    }
  }

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="text-[16px]">{t("title")}</CardTitle>
          <CardDescription className="text-[13px]">
            {t("description")}
          </CardDescription>
        </CardHeader>

        <CardContent>
          <PaymentMethodAddForm isMutating={isMutating} onAdd={handleAdd} />

          {methods.length === 0 ? (
            <p className="text-[13px] py-4 text-center" style={{ color: "var(--muted)" }}>
              {t("noMethods")}
            </p>
          ) : (
            <ul className="divide-y-0" aria-label={t("title")}>
              {methods.map((m) => (
                <PaymentMethodRow
                  key={m.id}
                  method={m}
                  isMutating={isMutating}
                  onRenameRequest={handleRename}
                  onDeleteRequest={setDeletingMethod}
                  onWageDefaultChange={(method, on) => void handleWageDefault(method, on)}
                  wageDefaultBusy={wageDefaultBusyId === m.id}
                />
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {/* Delete confirm dialog */}
      <AlertDialog
        open={!!deletingMethod}
        onOpenChange={(open) => {
          if (!open && !isDeleting) setDeletingMethod(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("deleteConfirmTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("deleteConfirmBody")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting}>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => void handleDeleteConfirm()}
              disabled={isDeleting}
              className="bg-destructive hover:bg-destructive/90 focus:ring-destructive"
            >
              {isDeleting && <Loader2 size={12} className="mr-1.5 animate-spin" />}
              {t("deleteConfirmCta")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
