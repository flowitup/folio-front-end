"use client";

/**
 * BillingTemplateForm — create / edit form for billing document templates.
 *
 * Modes:
 *   create — blank or pre-seeded kind via query param
 *   edit   — loads an existing template; kind is immutable (disabled + note)
 *
 * Layout:
 *   1. Header (back + title)
 *   2. Kind select (disabled on edit)
 *   3. Name input
 *   4. Default VAT rate select
 *   5. Items editor (no totals — templates don't show totals)
 *   6. Notes / Terms
 *   7. Footer (Cancel / Save / Delete on edit)
 *
 * Duplicate name within (user, kind) → 409 from BE → surfaces inline.
 */

import { useState, useRef } from "react";
import { useDirtySnapshot, useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { useRouter } from "next/navigation";
import { firstTooLongField, MAX_BILLING_NOTES } from "@/lib/billing/text-limits";
import { useLocale, useTranslations } from "next-intl";
import { ArrowLeft, Loader2, Info } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DecimalInput } from "@/components/ui/decimal-input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  BillingDocumentItemsEditor,
  PRESET_VAT_RATES,
  isPresetVatRate,
  normalizeVatRate,
} from "@/components/billing/billing-document-items-editor";
import { toItemPayload } from "@/lib/billing/document-payload";
import { formatBillingVatRate } from "@/lib/billing/vat-rate";
import { useBillingErrorMessage } from "@/components/billing/use-billing-error-message";
import {
  createBillingTemplateAction,
  updateBillingTemplateAction,
  deleteBillingTemplateAction,
} from "@/app/[locale]/(app)/billing/_actions/billing-actions";
import type {
  BillingDocumentTemplate,
  BillingDocumentKind,
  BillingDocumentItem,
} from "@/types/billing";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const TEMPLATES_PATH = "/billing/templates";
// Select value for "no default VAT"; sent to the API as null.
const NO_VAT_RATE = "__none__";

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

export type BillingTemplateFormProps =
  | {
      mode: "create";
      initialKind?: BillingDocumentKind;
      /** Company to create the template under — carried from the list's company picker. Omitted → backend defaults to the caller's primary admin company. */
      initialCompanyId?: string;
    }
  | {
      mode: "edit";
      template: BillingDocumentTemplate;
    };

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function BillingTemplateForm(props: BillingTemplateFormProps) {
  const router = useRouter();
  const locale = useLocale();
  const tForm = useTranslations("billing.templates.form");
  const tToast = useTranslations("billing.templates.form.toast");
  const errorMessage = useBillingErrorMessage("template");
  const isEdit = props.mode === "edit";
  const template = isEdit ? props.template : null;

  // ---------------------------------------------------------------------------
  // Form state
  // ---------------------------------------------------------------------------

  const [kind, setKind] = useState<BillingDocumentKind>(
    isEdit ? template!.kind : (props as { mode: "create"; initialKind?: BillingDocumentKind }).initialKind ?? "devis"
  );
  const createCompanyId = isEdit
    ? undefined
    : (props as { mode: "create"; initialCompanyId?: string }).initialCompanyId;
  const [name, setName] = useState(template?.name ?? "");
  // The API returns the rate as "10.00": normalise it so a preset stays a preset.
  const savedVatRate = template?.default_vat_rate
    ? normalizeVatRate(template.default_vat_rate)
    : null;
  // An existing template without a default VAT keeps "none" instead of turning into 20 %.
  const [defaultVatRate, setDefaultVatRate] = useState<string>(
    savedVatRate ?? (isEdit ? NO_VAT_RATE : "20")
  );
  const [customVatRate, setCustomVatRate] = useState<string>(
    savedVatRate && !isPresetVatRate(savedVatRate) ? savedVatRate : ""
  );
  const [isCustomVat, setIsCustomVat] = useState(
    !!(savedVatRate && !isPresetVatRate(savedVatRate))
  );
  const [notes, setNotes] = useState(template?.notes ?? "");
  const [terms, setTerms] = useState(template?.terms ?? "");
  const [items, setItems] = useState<BillingDocumentItem[]>(template?.items ?? []);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // B11: leaving with typed, unsaved input asks first (links, Back, back arrow, Cancel).
  const unsaved = useDirtySnapshot(
    JSON.stringify([kind, name, defaultVatRate, customVatRate, isCustomVat, notes, terms, items])
  );
  const guard = useUnsavedChangesGuard(unsaved.isDirty);

  // Double-submit guards
  const submittingRef = useRef(false);

  // ---------------------------------------------------------------------------
  // Computed
  // ---------------------------------------------------------------------------

  const effectiveVatRate = isCustomVat ? customVatRate : defaultVatRate === NO_VAT_RATE ? "" : defaultVatRate;
  const listPath = `/${locale}${TEMPLATES_PATH}`;

  // ---------------------------------------------------------------------------
  // Validation
  // ---------------------------------------------------------------------------

  function validate(): string | null {
    if (!name.trim()) return tForm("errors.nameRequired");
    if (name.trim().length > 120) return tForm("errors.nameTooLong");
    if (!kind) return tForm("errors.kindRequired");
    // Same caps as a document's notes and terms, so the template always makes a savable document.
    const tooLong = firstTooLongField([
      { label: tForm("notes"), value: notes, max: MAX_BILLING_NOTES },
      { label: tForm("terms"), value: terms, max: MAX_BILLING_NOTES },
    ]);
    if (tooLong) return tForm("errors.textTooLong", { field: tooLong.label, max: tooLong.max });
    return null;
  }

  // ---------------------------------------------------------------------------
  // Handlers
  // ---------------------------------------------------------------------------

  async function handleSave() {
    if (submittingRef.current) return;
    submittingRef.current = true;
    const err = validate();
    if (err) { setFormError(err); submittingRef.current = false; return; }
    setFormError(null);
    setIsSubmitting(true);

    try {
      const payload = {
        name: name.trim(),
        // Lines read from the API carry read-only totals the schema rejects.
        items: items.map(toItemPayload),
        notes: notes.trim() || null,
        terms: terms.trim() || null,
        default_vat_rate: effectiveVatRate || null,
      };

      if (isEdit) {
        const result = await updateBillingTemplateAction(template!.id, payload);
        if (!result.ok) {
          if (result.error.code === "conflict") {
            setFormError(tForm("errors.duplicateName"));
          } else {
            setFormError(errorMessage(result.error, tForm("errors.saveFailed")));
          }
          return;
        }
        toast.success(tToast("saved"));
        unsaved.markSaved();
        router.push(listPath);
      } else {
        const result = await createBillingTemplateAction({
          kind,
          ...payload,
          ...(createCompanyId ? { company_id: createCompanyId } : {}),
        });
        if (!result.ok) {
          if (result.error.code === "conflict") {
            setFormError(tForm("errors.duplicateName"));
          } else {
            setFormError(errorMessage(result.error, tForm("errors.saveFailed")));
          }
          return;
        }
        toast.success(tToast("created"));
        unsaved.markSaved();
        router.push(listPath);
      }
    } catch {
      setFormError(tForm("errors.saveFailed"));
    } finally {
      setIsSubmitting(false);
      submittingRef.current = false;
    }
  }

  async function handleDelete() {
    if (submittingRef.current) return;
    if (!template) return;
    submittingRef.current = true;
    try {
      const result = await deleteBillingTemplateAction(template.id);
      if (!result.ok) {
        toast.error(tForm("errors.deleteFailed"));
        return;
      }
      toast.success(tToast("deleted"));
      router.push(listPath);
    } finally {
      submittingRef.current = false;
    }
  }

  function handleVatRateChange(value: string) {
    if (value === "__custom__") {
      setIsCustomVat(true);
      setCustomVatRate("");
    } else {
      setIsCustomVat(false);
      setDefaultVatRate(value);
    }
  }

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

  return (
    <div className="fade-up space-y-6 px-8 pb-16" {...unsaved.trackProps}>
      {/* 1. Header */}
      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="ghost"
          size="sm"
          aria-label={tForm("backToList")}
          onClick={() => guard.leave(() => router.push(listPath))}
        >
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <h1 className="font-display text-xl font-medium">
          {isEdit ? tForm("titleEdit") : tForm("titleCreate")}
        </h1>
      </div>

      {/* 2. Core fields */}
      <div className="folio-card space-y-5 p-5">
        {/* Kind */}
        <div className="space-y-1">
          <Label htmlFor="tpl-kind" className="text-[12px]">
            {tForm("kind")} <span className="text-destructive">*</span>
          </Label>
          {isEdit ? (
            <div className="space-y-1">
              <div
                className="flex h-9 w-full items-center rounded-md border px-3 text-sm"
                style={{ borderColor: "var(--border)", color: "var(--muted)", background: "var(--muted-bg, #f9fafb)" }}
              >
                {kind === "devis" ? tForm("kindDevis") : tForm("kindFacture")}
              </div>
              <p className="flex items-center gap-1 text-[11px]" style={{ color: "var(--muted)" }}>
                <Info size={11} />
                {tForm("kindImmutableNote")}
              </p>
            </div>
          ) : (
            <Select value={kind} onValueChange={(v) => setKind(v as BillingDocumentKind)}>
              <SelectTrigger id="tpl-kind" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="devis">{tForm("kindDevis")}</SelectItem>
                <SelectItem value="facture">{tForm("kindFacture")}</SelectItem>
              </SelectContent>
            </Select>
          )}
        </div>

        {/* Name */}
        <div className="space-y-1">
          <Label htmlFor="tpl-name" className="text-[12px]">
            {tForm("name")} <span className="text-destructive">*</span>
          </Label>
          <Input
            id="tpl-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={tForm("namePlaceholder")}
            maxLength={120}
          />
        </div>

        {/* Default VAT rate */}
        <div className="space-y-1">
          <Label htmlFor="tpl-vat" className="text-[12px]">{tForm("defaultVatRate")}</Label>
          {isCustomVat ? (
            <div className="flex items-center gap-2">
              <DecimalInput
                id="tpl-vat"
                maxDecimals={2}
                value={customVatRate}
                onValueChange={setCustomVatRate}
                className="w-28"
                placeholder={tForm("vatCustomPlaceholder")}
              />
              <span className="text-sm" style={{ color: "var(--muted)" }}>%</span>
              <button
                type="button"
                className="text-[12px] underline"
                style={{ color: "var(--muted)" }}
                onClick={() => { setIsCustomVat(false); setDefaultVatRate("20"); }}
              >
                ↩ {tForm("vatUsePreset")}
              </button>
            </div>
          ) : (
            <Select value={defaultVatRate} onValueChange={handleVatRateChange}>
              <SelectTrigger id="tpl-vat" className="w-48">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PRESET_VAT_RATES.map((r) => (
                  <SelectItem key={r} value={r}>{formatBillingVatRate(r, locale)}</SelectItem>
                ))}
                <SelectItem value={NO_VAT_RATE}>{tForm("vatRateNone")}</SelectItem>
                <SelectItem value="__custom__">{tForm("vatRateCustom")}</SelectItem>
              </SelectContent>
            </Select>
          )}
        </div>
      </div>

      {/* 3. Items editor (no totals card) */}
      <div className="space-y-2">
        <p className="text-[13px] font-semibold uppercase tracking-wider" style={{ color: "var(--muted)" }}>
          {tForm("items")}
        </p>
        <BillingDocumentItemsEditor
          items={items}
          onChange={setItems}
          showTotals={false}
          defaultVatRate={effectiveVatRate || undefined}
        />
      </div>

      {/* 4. Notes & Terms */}
      <div className="folio-card space-y-4 p-5">
        <p className="text-[13px] font-semibold uppercase tracking-wider" style={{ color: "var(--muted)" }}>
          {tForm("notes")} &amp; {tForm("terms")}
        </p>
        <div className="space-y-1">
          <Label htmlFor="tpl-notes" className="text-[12px]">{tForm("notes")}</Label>
          <Textarea
            id="tpl-notes"
            value={notes}
            maxLength={MAX_BILLING_NOTES}
            onChange={(e) => setNotes(e.target.value)}
            placeholder={tForm("notesPlaceholder")}
            rows={3}
            className="resize-none"
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="tpl-terms" className="text-[12px]">{tForm("terms")}</Label>
          <Textarea
            id="tpl-terms"
            value={terms}
            maxLength={MAX_BILLING_NOTES}
            onChange={(e) => setTerms(e.target.value)}
            placeholder={tForm("termsPlaceholder")}
            rows={3}
            className="resize-none"
          />
        </div>
      </div>

      {/* Error banner */}
      {formError && (
        <Alert variant="destructive">
          <AlertDescription>{formError}</AlertDescription>
        </Alert>
      )}

      {/* 5. Footer */}
      <div className="flex items-center gap-3">
        <Button
          type="button"
          variant="outline"
          onClick={() => guard.leave(() => router.push(listPath))}
          disabled={isSubmitting}
        >
          {tForm("actions.cancel")}
        </Button>
        <Button type="button" onClick={handleSave} disabled={isSubmitting}>
          {isSubmitting ? <Loader2 size={13} className="mr-2 animate-spin" /> : null}
          {isEdit ? tForm("actions.save") : tForm("actions.create")}
        </Button>

        {isEdit && (
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button
                type="button"
                variant="outline"
                className="ml-auto text-destructive hover:bg-destructive/10 hover:text-destructive"
                disabled={isSubmitting}
              >
                {tForm("actions.delete")}
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>{tForm("deleteConfirmTitle")}</AlertDialogTitle>
                <AlertDialogDescription>
                  {tForm("deleteConfirm", { name: template!.name })}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>{tForm("actions.cancel")}</AlertDialogCancel>
                <AlertDialogAction
                  onClick={handleDelete}
                  className="bg-destructive text-white hover:bg-destructive/90"
                >
                  {tForm("actions.delete")}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )}
      </div>
      {guard.dialog}
    </div>
  );
}
