"use client";

/**
 * CompanyProfileForm — edit a company's identity: legal name, address, SIRET,
 * TVA, IBAN, BIC, logo, payment terms and invoice prefix.
 *
 * Shared by the platform-ops manage page and the company admin's own
 * Settings › Company section (PUT /companies/<id> is gated on
 * require_company_role("admin"), so both may save).
 *
 * The API may return SIRET / TVA / IBAN / BIC masked ("····7890189"). A masked
 * value is never put in an input nor sent back — saving it would overwrite the
 * real IBAN/BIC with the mask. Those four fields are sent only when the user
 * actually changed them; a masked one starts empty with the mask as its
 * placeholder, typing a value replaces what is stored, and its Remove button
 * sends null so the save clears it. An emptied plain field is sent as null,
 * which clears it too.
 *
 * C3 (owner card 3 = A; po.md §3.3): the section "Dòng pháp lý trên báo giá và
 * hóa đơn" (`CompanyLegalMentionsSection`) is saved by the same "Lưu". Its
 * fields are drawn from the API's registry (`legal_mentions_schema`, sent by
 * GET /companies/<id> only, so it is fetched here when the company came from
 * the list). `legal_mentions` is sent only when a line changed, and then whole
 * (PUT replaces every line): a registry that failed to load, or an untouched
 * section, never clears what is stored. An API without the registry (older than
 * S3-BE-3) gets no section and no error (PO Note 2, wave 6).
 *
 * B11: typed, unsaved input (the profile or its legal lines) asks "Rời trang
 * này?" before the page is left. B16: a save without network says "Chưa lưu
 * được vì mất mạng" and keeps the text.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Loader2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { isMaskedValue } from "@/components/companies/mask-display";
import {
  fetchCompanyAction,
  updateCompanyAction,
} from "@/app/[locale]/(app)/settings/_actions/companies-actions";
import {
  CompanyLegalMentionsSection,
  legalExtraInputId,
  legalFieldInputId,
  type LegalMentionsLoadState,
} from "@/components/companies/company-legal-mentions-section";
import { useDirtySnapshot, useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import {
  draftFromMentions,
  extraLineId,
  isDraftChanged,
  lengthErrors,
  mentionsFromDraft,
  orderedFields,
  type LegalMentionsDraft,
} from "@/lib/companies/legal-mentions";
import type { Company, LegalMentionsSchema } from "@/types/companies";
import type { UpdateCompanyPayload } from "@/lib/api/companies/companies";

const EMPTY_DRAFT: LegalMentionsDraft = { fields: {}, extra: [] };

const SENSITIVE_FIELDS = ["siret", "tva_number", "iban", "bic"] as const;
type SensitiveField = (typeof SENSITIVE_FIELDS)[number];

type PlainField =
  | "legal_name"
  | "address"
  | "logo_url"
  | "default_payment_terms"
  | "prefix_override";

export type CompanyProfileValues = Record<PlainField | SensitiveField, string>;

/** Inline message for a field the API rejected (422 `details[].loc`). */
const SERVER_FIELD_ERRORS: Partial<Record<keyof CompanyProfileValues, string>> = {
  siret: "form.errors.siretInvalid",
  tva_number: "form.errors.tvaInvalid",
  iban: "form.errors.ibanInvalid",
  bic: "form.errors.bicInvalid",
  logo_url: "form.errors.logoUrlInvalidUrl",
  legal_name: "form.errors.legalNameTooLong",
  address: "form.errors.addressTooLong",
  default_payment_terms: "form.errors.paymentTermsTooLong",
};

/** The API's length limits (companies schema): typed past them, a field says so. */
const MAX_LENGTH = { legal_name: 255, address: 2000, default_payment_terms: 500 } as const;

/** What the inputs start with: masked sensitive values start empty. */
export function initialProfileValues(company: Company): CompanyProfileValues {
  const sensitive = (v: string | null) => (v == null || isMaskedValue(v) ? "" : v);
  return {
    legal_name: company.legal_name ?? "",
    address: company.address ?? "",
    logo_url: company.logo_url ?? "",
    default_payment_terms: company.default_payment_terms ?? "",
    prefix_override: company.prefix_override ?? "",
    siret: sensitive(company.siret),
    tva_number: sensitive(company.tva_number),
    iban: sensitive(company.iban),
    bic: sensitive(company.bic),
  };
}

/**
 * PUT body: the plain fields as typed (empty → null), plus each sensitive
 * field only when it differs from what the input started with, or as null
 * when the admin removed its stored (masked) value.
 */
export function buildCompanyUpdatePayload(
  company: Company,
  values: CompanyProfileValues,
  removed: ReadonlySet<SensitiveField> = new Set()
): UpdateCompanyPayload {
  const orNull = (v: string) => (v.trim() === "" ? null : v.trim());
  const payload: UpdateCompanyPayload = {
    legal_name: values.legal_name.trim(),
    address: values.address.trim(),
    logo_url: orNull(values.logo_url),
    default_payment_terms: orNull(values.default_payment_terms),
    prefix_override: orNull(values.prefix_override),
  };
  const initial = initialProfileValues(company);
  for (const field of SENSITIVE_FIELDS) {
    if (removed.has(field) && values[field].trim() === "") payload[field] = null;
    else if (values[field].trim() !== initial[field].trim()) payload[field] = orNull(values[field]);
  }
  return payload;
}

interface CompanyProfileFormProps {
  company: Company;
  onSaved?: (updated: Company) => void;
}

export function CompanyProfileForm({ company, onSaved }: CompanyProfileFormProps) {
  const t = useTranslations("companies");
  const tl = useTranslations("companyLegalMentions");

  const [values, setValues] = useState<CompanyProfileValues>(() => initialProfileValues(company));
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  // Masked fields whose stored value the admin chose to remove on save.
  const [removed, setRemoved] = useState<ReadonlySet<SensitiveField>>(() => new Set());
  const [isSaving, setIsSaving] = useState(false);
  const savingRef = useRef(false);

  // C3 legal lines: the registry, the stored lines as loaded, and the inputs.
  // "absent": the API sends no registry (older than S3-BE-3): no section at all.
  const [legalState, setLegalState] = useState<LegalMentionsLoadState | "absent">(() =>
    company.legal_mentions_schema ? "ready" : "loading"
  );
  const [legalSchema, setLegalSchema] = useState<LegalMentionsSchema | null>(
    () => company.legal_mentions_schema ?? null
  );
  const [legalInitial, setLegalInitial] = useState<LegalMentionsDraft>(() =>
    company.legal_mentions_schema
      ? draftFromMentions(company.legal_mentions_schema, company.legal_mentions)
      : EMPTY_DRAFT
  );
  const [legalDraft, setLegalDraft] = useState<LegalMentionsDraft>(legalInitial);

  // B11: leaving with typed, unsaved input asks first. The legal lines count
  // only when they differ from the stored ones, so the registry arriving (it
  // fills the inputs with the stored lines) changes nothing and input typed
  // before it arrived is still guarded.
  const legalToSend =
    legalState === "ready" && legalSchema !== null && isDraftChanged(legalSchema, legalInitial, legalDraft)
      ? mentionsFromDraft(legalSchema, legalDraft)
      : null;
  const unsaved = useDirtySnapshot(JSON.stringify([values, [...removed].sort(), legalToSend]));
  const guard = useUnsavedChangesGuard(unsaved.isDirty);
  const { markSaved } = unsaved;

  // The list (GET /companies) carries the lines but not the registry: read the
  // company once (GET /companies/<id>) and start the inputs from its lines.
  const loadLegal = useCallback(async () => {
    setLegalState("loading");
    try {
      const result = await fetchCompanyAction(company.id);
      if (!result.ok) {
        setLegalState("error");
        return;
      }
      const schema = result.data.legal_mentions_schema;
      if (!schema) {
        setLegalState("absent");
        return;
      }
      const draft = draftFromMentions(schema, result.data.legal_mentions);
      setLegalSchema(schema);
      setLegalInitial(draft);
      setLegalDraft(draft);
      setLegalState("ready");
    } catch {
      setLegalState("error");
    }
  }, [company.id]);

  useEffect(() => {
    if (!company.legal_mentions_schema) void loadLegal();
  }, [company.legal_mentions_schema, loadLegal]);

  const legalErrors = legalSchema ? lengthErrors(legalSchema, legalDraft) : {};

  function updateLegal(next: (prev: LegalMentionsDraft) => LegalMentionsDraft) {
    setLegalDraft(next);
  }

  /** The first legal line over its limit, in screen order, gets the focus (PO Note 2). */
  function focusFirstLegalError() {
    if (!legalSchema) return;
    const field = orderedFields(legalSchema).find((f) => legalErrors[f.key]);
    const extraIndex = legalDraft.extra.findIndex((_, i) => legalErrors[extraLineId(i)]);
    const id = field
      ? legalFieldInputId(field.key)
      : extraIndex >= 0
        ? legalExtraInputId(extraIndex)
        : null;
    if (id) document.getElementById(id)?.focus();
  }

  const isOffline = () => typeof navigator !== "undefined" && navigator.onLine === false;

  function update(field: keyof CompanyProfileValues, value: string) {
    setValues((prev) => ({ ...prev, [field]: value }));
    setFieldErrors((prev) => {
      const n = { ...prev };
      delete n[field];
      return n;
    });
  }

  function setField(field: keyof CompanyProfileValues) {
    return (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      update(field, e.target.value);
  }

  function validate(): boolean {
    const errors: Record<string, string> = {};
    if (!values.legal_name.trim()) errors.legal_name = t("form.errors.legalNameRequired");
    if (!values.address.trim()) errors.address = t("form.errors.addressRequired");
    if (values.logo_url.trim()) {
      try {
        const u = new URL(values.logo_url.trim());
        if (!/^https?:$/.test(u.protocol)) {
          errors.logo_url = t("form.errors.logoUrlInvalidScheme");
        }
      } catch {
        errors.logo_url = t("form.errors.logoUrlInvalidUrl");
      }
    }
    if (values.prefix_override) {
      if (values.prefix_override.length > 8) errors.prefix_override = t("form.errors.prefixTooLong");
      else if (!/^[A-Z0-9]+$/.test(values.prefix_override))
        errors.prefix_override = t("form.errors.prefixInvalidChars");
    }
    setFieldErrors(errors);
    // A too-long legal line is said under its field as it is typed, and blocks the
    // save (po.md §3.3: never cut silently); the focus goes to the first one.
    const legalOk = Object.keys(legalErrors).length === 0;
    if (!legalOk && Object.keys(errors).length === 0) focusFirstLegalError();
    return Object.keys(errors).length === 0 && legalOk;
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!validate() || savingRef.current) return;
    if (isOffline()) {
      toast.error(tl("offline"));
      return;
    }
    savingRef.current = true;
    setIsSaving(true);
    try {
      const payload = buildCompanyUpdatePayload(company, values, removed);
      // Only a changed section is sent, and then whole: PUT replaces every line.
      if (legalToSend) payload.legal_mentions = legalToSend;
      const result = await updateCompanyAction(company.id, payload);
      if (!result.ok) {
        const errors: Record<string, string> = {};
        for (const field of result.error.fields ?? []) {
          const key = SERVER_FIELD_ERRORS[field as keyof CompanyProfileValues];
          if (key) errors[field] = t(key, { max: MAX_LENGTH[field as keyof typeof MAX_LENGTH] ?? 0 });
        }
        if (Object.keys(errors).length > 0) setFieldErrors(errors);
        // A refusal of the legal lines the web's own check did not catch: the form's
        // existing error; the typed text stays (PO Note 2).
        toast.error(
          result.error.fields?.includes("legal_mentions") ? t("form.errors.generic") : result.error.message
        );
        return;
      }
      if (legalToSend && legalSchema) {
        // What is stored now: the next save compares against it.
        const saved = draftFromMentions(legalSchema, result.data.legal_mentions ?? payload.legal_mentions);
        setLegalInitial(saved);
        setLegalDraft(saved);
      }
      markSaved();
      toast.success(t("admin.manage.edit.savedToast"));
      onSaved?.(result.data);
    } catch {
      toast.error(isOffline() ? tl("offline") : t("form.errors.generic"));
    } finally {
      setIsSaving(false);
      savingRef.current = false;
    }
  }

  function toggleRemoved(field: SensitiveField, on: boolean) {
    setRemoved((prev) => {
      const next = new Set(prev);
      if (on) next.add(field);
      else next.delete(field);
      return next;
    });
  }

  const sensitiveInput = (field: SensitiveField, id: string, labelKey: string) => {
    const stored = company[field];
    const masked = stored != null && isMaskedValue(stored);
    const isRemoved = removed.has(field);
    const error = fieldErrors[field];
    return (
      <div className="space-y-1.5">
        <Label htmlFor={id}>{t(`form.fields.${labelKey}.label`)}</Label>
        <Input
          id={id}
          value={values[field]}
          onChange={(e) => {
            update(field, e.target.value);
            // Typing a new value replaces the stored one instead of removing it.
            if (isRemoved) toggleRemoved(field, false);
          }}
          placeholder={masked && !isRemoved ? stored : undefined}
          autoComplete="off"
          disabled={isSaving}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
        />
        {error ? (
          <p id={`${id}-error`} className="text-[12px] text-destructive">
            {error}
          </p>
        ) : (
          masked && (
            <div className="flex items-start justify-between gap-2">
              <p className="text-[11px]" style={{ color: "var(--muted)" }}>
                {isRemoved ? t("form.removedFieldHint") : t("form.maskedFieldHint")}
              </p>
              <button
                type="button"
                onClick={() => toggleRemoved(field, !isRemoved)}
                disabled={isSaving}
                className="shrink-0 text-[11px] font-medium underline-offset-2 hover:underline"
                style={{ color: isRemoved ? "var(--ink)" : "var(--negative)" }}
                aria-label={
                  isRemoved
                    ? undefined
                    : t("form.removeStoredValueLabel", { field: t(`form.fields.${labelKey}.label`) })
                }
              >
                {isRemoved ? t("form.undoRemove") : t("form.removeStoredValue")}
              </button>
            </div>
          )
        )}
      </div>
    );
  };

  return (
    <form onSubmit={handleSave} className="space-y-4" {...unsaved.trackProps}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="mp-legal-name">
            {t("form.fields.legalName.label")}
            <span className="ml-1 text-destructive">*</span>
          </Label>
          <Input
            id="mp-legal-name"
            value={values.legal_name}
            onChange={setField("legal_name")}
            disabled={isSaving}
            maxLength={MAX_LENGTH.legal_name}
            aria-invalid={fieldErrors.legal_name ? true : undefined}
            aria-describedby={fieldErrors.legal_name ? "mp-legal-name-error" : undefined}
          />
          {fieldErrors.legal_name && (
            <p id="mp-legal-name-error" className="text-[12px] text-destructive">{fieldErrors.legal_name}</p>
          )}
        </div>

        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="mp-address">
            {t("form.fields.address.label")}
            <span className="ml-1 text-destructive">*</span>
          </Label>
          <Textarea
            id="mp-address"
            value={values.address}
            onChange={setField("address")}
            disabled={isSaving}
            rows={2}
            maxLength={MAX_LENGTH.address}
            aria-invalid={fieldErrors.address ? true : undefined}
            aria-describedby={fieldErrors.address ? "mp-address-error" : undefined}
          />
          {fieldErrors.address && (
            <p id="mp-address-error" className="text-[12px] text-destructive">{fieldErrors.address}</p>
          )}
        </div>

        {sensitiveInput("siret", "mp-siret", "siret")}
        {sensitiveInput("tva_number", "mp-tva", "tvaNumber")}
        {sensitiveInput("iban", "mp-iban", "iban")}
        {sensitiveInput("bic", "mp-bic", "bic")}

        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="mp-logo">{t("form.fields.logoUrl.label")}</Label>
          <Input id="mp-logo" type="url" value={values.logo_url} onChange={setField("logo_url")} disabled={isSaving} />
          {fieldErrors.logo_url && (
            <p className="text-[12px] text-destructive">{fieldErrors.logo_url}</p>
          )}
        </div>

        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="mp-terms">{t("form.fields.defaultPaymentTerms.label")}</Label>
          <Textarea
            id="mp-terms"
            value={values.default_payment_terms}
            onChange={setField("default_payment_terms")}
            disabled={isSaving}
            rows={2}
            maxLength={MAX_LENGTH.default_payment_terms}
            aria-invalid={fieldErrors.default_payment_terms ? true : undefined}
            aria-describedby={fieldErrors.default_payment_terms ? "mp-terms-error" : undefined}
          />
          {fieldErrors.default_payment_terms ? (
            <p id="mp-terms-error" className="text-[12px] text-destructive">
              {fieldErrors.default_payment_terms}
            </p>
          ) : (
            <p className="text-[11px]" style={{ color: "var(--muted)" }}>
              {t("form.fields.defaultPaymentTerms.help")}
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="mp-prefix">{t("form.fields.prefixOverride.label")}</Label>
          <Input
            id="mp-prefix"
            value={values.prefix_override}
            onChange={(e) => update("prefix_override", e.target.value.toUpperCase())}
            disabled={isSaving}
            maxLength={8}
          />
          {fieldErrors.prefix_override ? (
            <p className="text-[12px] text-destructive">{fieldErrors.prefix_override}</p>
          ) : (
            <p className="text-[11px]" style={{ color: "var(--muted)" }}>
              {t("form.fields.prefixOverride.help")}
            </p>
          )}
        </div>
      </div>

      {legalState !== "absent" && (
        <CompanyLegalMentionsSection
          state={legalState}
          schema={legalSchema}
          draft={legalDraft}
          errors={legalErrors}
          disabled={isSaving}
          loadErrorTitle={t("form.errors.generic")}
          onFieldChange={(key, value) =>
            updateLegal((prev) => ({ ...prev, fields: { ...prev.fields, [key]: value } }))
          }
          onExtraChange={(index, patch) =>
            updateLegal((prev) => ({
              ...prev,
              extra: prev.extra.map((line, i) => (i === index ? { ...line, ...patch } : line)),
            }))
          }
          onExtraAdd={() =>
            updateLegal((prev) => ({ ...prev, extra: [...prev.extra, { text: "", prints_on: "both" }] }))
          }
          onExtraRemove={(index) =>
            updateLegal((prev) => ({ ...prev, extra: prev.extra.filter((_, i) => i !== index) }))
          }
          onRetry={() => void loadLegal()}
        />
      )}

      <div className="flex justify-end pt-2">
        <Button type="submit" disabled={isSaving}>
          {isSaving ? (
            <Loader2 size={14} className="mr-2 animate-spin" />
          ) : (
            <Save size={14} className="mr-2" />
          )}
          {t("admin.manage.edit.save")}
        </Button>
      </div>
      {guard.dialog}
    </form>
  );
}
