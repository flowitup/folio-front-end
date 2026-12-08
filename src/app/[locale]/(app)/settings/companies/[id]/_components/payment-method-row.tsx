"use client";

/**
 * PaymentMethodRow — single row in the payment methods list.
 *
 * Supports inline label editing, isCompanyPayment/isPersonalPayment toggles
 * (for all methods, worded as the purses: "Company purse" / "Personal purse")
 * and delete action (disabled for built-ins). The two
 * toggles are mutually exclusive (radio-like): checking one clears the other
 * locally, and save always sends both flags so the effective state on the
 * server is explicit. The delete confirmation dialog is managed by the
 * parent; this component only fires the callbacks.
 *
 * With `onWageDefaultChange`, the row also carries the switch "Mặc định khi trả
 * lương" (po.md §2.2): on for the one method the server marks `isDefault`. The
 * switch follows the server's list only (no optimistic state), so a refused
 * save leaves it where it was.
 */

import { useId, useRef, useState } from "react";
import { Loader2, Pencil, Trash2, Check, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { DisabledReason } from "@/components/ui/disabled-reason";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { localizeMethodLabel } from "@/lib/payment-methods/localize-method-label";
import type { PaymentMethod } from "@/lib/api/payment-methods-api";
import { useConfirm } from "@/hooks/use-confirm";

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

interface PaymentMethodRowProps {
  method: PaymentMethod;
  isMutating: boolean;
  onRenameRequest: (
    id: string,
    newLabel: string,
    isCompanyPayment: boolean,
    isPersonalPayment: boolean
  ) => Promise<boolean>;
  onDeleteRequest: (method: PaymentMethod) => void;
  /** Sets (true) or clears (false) this method as the company's wage default. */
  onWageDefaultChange?: (method: PaymentMethod, on: boolean) => void;
  /** This row's wage-default save is running: the switch shows progress. */
  wageDefaultBusy?: boolean;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function PaymentMethodRow({
  method,
  isMutating,
  onRenameRequest,
  onDeleteRequest,
  onWageDefaultChange,
  wageDefaultBusy = false,
}: PaymentMethodRowProps) {
  const t = useTranslations("paymentMethods");
  const tBuiltins = useTranslations("paymentMethods.builtins");
  const displayLabel = localizeMethodLabel(method.label, tBuiltins);

  const [isEditing, setIsEditing] = useState(false);
  const [editValue, setEditValue] = useState(method.label);
  const [editIsCompanyPayment, setEditIsCompanyPayment] = useState(method.isCompanyPayment);
  const [editIsPersonalPayment, setEditIsPersonalPayment] = useState(method.isPersonalPayment);
  const [isSaving, setIsSaving] = useState(false);
  const savingRef = useRef(false);
  const { ask, dialog: confirmDialog } = useConfirm();
  const rowId = useId();
  const nameId = `${rowId}-name`;
  const wageDefaultTextId = `${rowId}-wage-default`;
  const isWageDefault = method.isDefault === true;

  function startEdit() {
    setEditValue(method.label);
    setEditIsCompanyPayment(method.isCompanyPayment);
    setEditIsPersonalPayment(method.isPersonalPayment);
    setIsEditing(true);
  }

  function cancelEdit() {
    setEditValue(method.label);
    setEditIsCompanyPayment(method.isCompanyPayment);
    setEditIsPersonalPayment(method.isPersonalPayment);
    setIsEditing(false);
  }

  // Checking "paid by company" clears "personal", and vice-versa — the two
  // flags are mutually exclusive on the BE (both true → 400).
  function handleCompanyPaymentChange(checked: boolean) {
    setEditIsCompanyPayment(checked);
    if (checked) setEditIsPersonalPayment(false);
  }

  function handlePersonalPaymentChange(checked: boolean) {
    setEditIsPersonalPayment(checked);
    if (checked) setEditIsCompanyPayment(false);
  }

  async function handleSave() {
    const trimmed = editValue.trim();
    // Resolve effective label: keep original if input was cleared
    const effectiveLabel = trimmed || method.label;
    const labelChanged = effectiveLabel !== method.label;
    const companyPaymentChanged = editIsCompanyPayment !== method.isCompanyPayment;
    const personalPaymentChanged = editIsPersonalPayment !== method.isPersonalPayment;
    // Nothing actually changed — bail without a network call
    if (
      (!labelChanged && !companyPaymentChanged && !personalPaymentChanged) ||
      savingRef.current
    ) {
      setIsEditing(false);
      return;
    }
    // Changing the purse re-files every past expense paid with this method:
    // say how many before doing it.
    if (
      (companyPaymentChanged || personalPaymentChanged) &&
      method.usageCount > 0 &&
      !(await ask({
        title: t("confirmPurseChange", { count: method.usageCount }),
        cancelLabel: t("cancel"),
      }))
    ) {
      return;
    }
    savingRef.current = true;
    setIsSaving(true);
    try {
      // A refused rename keeps the editor open with the typed label.
      const saved = await onRenameRequest(method.id, effectiveLabel, editIsCompanyPayment, editIsPersonalPayment);
      if (saved) setIsEditing(false);
    } finally {
      setIsSaving(false);
      savingRef.current = false;
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") {
      e.preventDefault();
      void handleSave();
    }
    if (e.key === "Escape") {
      cancelEdit();
    }
  }

  const rowDisabled = isMutating || isSaving;

  return (
    <li className="flex items-center gap-2 py-2 border-b last:border-b-0" style={{ borderColor: "var(--line)" }}>
      {confirmDialog}
      {/* Label / inline edit */}
      <div className="flex-1 min-w-0">
        {isEditing ? (
          <div className="flex flex-col gap-1.5">
            <Input
              autoFocus
              value={editValue}
              onChange={(e) => setEditValue(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={isSaving}
              className="h-7 text-[13px] py-0"
              aria-label={t("title")}
              maxLength={120}
            />
            <label className="flex items-center gap-2 text-[12px] cursor-pointer select-none">
              <input
                type="checkbox"
                id={`is-company-payment-${method.id}`}
                checked={editIsCompanyPayment}
                onChange={(e) => handleCompanyPaymentChange(e.target.checked)}
                disabled={isSaving}
                className="h-3.5 w-3.5 cursor-pointer"
              />
              {t("purseCompany")}
            </label>
            <label className="flex items-center gap-2 text-[12px] cursor-pointer select-none">
              <input
                type="checkbox"
                id={`is-personal-payment-${method.id}`}
                checked={editIsPersonalPayment}
                onChange={(e) => handlePersonalPaymentChange(e.target.checked)}
                disabled={isSaving}
                className="h-3.5 w-3.5 cursor-pointer"
              />
              {t("pursePersonal")}
            </label>
          </div>
        ) : (
          <>
            <span id={nameId} className="text-[13px] truncate block">{displayLabel}</span>
            {/* An archived method cannot be the default (the list holds active ones). */}
            {onWageDefaultChange && method.isActive && (
              // 12 px on screen (text-step-1); under lg the whole label is a 44 px target.
              <label
                className="inline-flex cursor-pointer select-none items-center gap-2 py-1 text-step-1 max-lg:min-h-[calc(44px/var(--zoom-here))]"
                data-testid={`wage-default-label-${method.id}`}
                style={{ color: isWageDefault ? "var(--ink)" : "var(--muted)" }}
              >
                <input
                  type="checkbox"
                  role="switch"
                  aria-checked={isWageDefault}
                  aria-labelledby={`${nameId} ${wageDefaultTextId}`}
                  checked={isWageDefault}
                  disabled={rowDisabled}
                  onChange={(e) => onWageDefaultChange(method, e.target.checked)}
                  className="h-4 w-4 cursor-pointer accent-[var(--accent)]"
                  data-testid={`wage-default-${method.id}`}
                />
                <span id={wageDefaultTextId}>{t("wageDefault.label")}</span>
                {wageDefaultBusy && <Loader2 size={12} className="animate-spin" aria-hidden />}
              </label>
            )}
          </>
        )}
      </div>

      {/* Badges */}
      <div className="flex items-center gap-1.5 shrink-0">
        {method.isCompanyPayment && !isEditing && (
          <Badge variant="secondary" className="text-[11px] px-1.5 py-0">
            {t("purseCompany")}
          </Badge>
        )}
        {method.isPersonalPayment && !isEditing && (
          <Badge variant="secondary" className="text-[11px] px-1.5 py-0">
            {t("pursePersonal")}
          </Badge>
        )}
        {method.isBuiltin && (
          <Badge variant="secondary" className="text-[11px] px-1.5 py-0">
            {t("builtin")}
          </Badge>
        )}
        {method.usageCount > 0 && (
          <span className="text-[11px] tabular-nums" style={{ color: "var(--muted)" }}>
            {t("usedInInvoices", { count: method.usageCount })}
          </span>
        )}
      </div>

      <div className="flex items-center gap-1 shrink-0">
        {isEditing ? (
          <>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={() => void handleSave()}
              disabled={isSaving || !editValue.trim()}
              aria-label={t("saveEditAria")}
            >
              {isSaving ? (
                <Loader2 size={13} className="animate-spin" />
              ) : (
                <Check size={13} />
              )}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={cancelEdit}
              disabled={isSaving}
              aria-label={t("cancelEditAria")}
            >
              <X size={13} />
            </Button>
          </>
        ) : (
          <>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={startEdit}
              disabled={rowDisabled}
              aria-label={t("editLabelAria", { name: displayLabel })}
            >
              <Pencil size={13} />
            </Button>
            <DisabledReason reason={method.isBuiltin ? t("errors.builtin_protected") : undefined}>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-7 w-7 text-destructive hover:text-destructive hover:bg-destructive/10"
                onClick={() => onDeleteRequest(method)}
                disabled={rowDisabled || method.isBuiltin}
                aria-label={t("deleteLabelAria", { name: displayLabel })}
              >
                <Trash2 size={13} />
              </Button>
            </DisabledReason>
          </>
        )}
      </div>
    </li>
  );
}
