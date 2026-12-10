"use client";

/**
 * BillingDocumentForm — unified create / edit form for devis and factures.
 *
 * Modes:
 *   create  — blank form, or pre-filled from a source doc (?from=) or template (?template=)
 *   edit    — loads an existing document; shows status badge + actions in the header
 *
 * Layout (top → bottom):
 *   1. Header bar
 *   2. Company picker (create mode) OR locked issuer label (edit mode)
 *   3. Mode picker (create + no pre-fill only)
 *   4. Recipient block
 *   5. Meta block (dates, document number read-only on edit)
 *   6. Items editor (live totals)
 *   7. Notes / Terms / Signature block
 *   8. Footer (Cancel / Save / optional Delete)
 *
 * State: plain useState (no react-hook-form). Server is source of truth.
 */

import { MAX_LINE_QUANTITY, MAX_LINE_UNIT_PRICE, MAX_VAT_RATE } from "@/lib/numeric-bounds";
import {
  firstTooLongField,
  MAX_BILLING_NOTES,
  MAX_PAYMENT_TERMS,
  MAX_SIGNATURE_BLOCK,
} from "@/lib/billing/text-limits";
import { useState, useRef } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { ArrowLeft, Loader2, Download, Eye, FileSpreadsheet, ArrowRightLeft, Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DateField } from "@/components/ui/date-field";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { IssuerProfileWarning } from "@/components/billing/issuer-profile-warning";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { BillingStatusMenu } from "@/components/billing/billing-status-menu";
import {
  BillingDocumentItemsEditor,
  normalizeVatRate,
} from "@/components/billing/billing-document-items-editor";
import { CreateFromExistingDialog } from "@/components/billing/create-from-existing-dialog";
import { ApplyTemplateDialog } from "@/components/billing/apply-template-dialog";
import { CompanyPickerSelect } from "@/components/billing/company-picker-select";
import {
  createBillingDocumentAction,
  updateBillingDocumentAction,
  deleteBillingDocumentAction,
  convertDevisToFactureAction,
} from "@/app/[locale]/(app)/billing/_actions/billing-actions";
import { fetchMyCompaniesAction } from "@/app/[locale]/(app)/settings/_actions/companies-actions";
import { triggerBrowserDownload } from "@/lib/util/trigger-browser-download";
import {
  BillingFileError,
  billingFileBlob,
  fetchBillingFile,
} from "@/lib/api/billing/billing-file-client";
import { rateLimitMessage } from "@/lib/api/rate-limit";
import type {
  BillingDocument,
  BillingDocumentKind,
  BillingDocumentTemplate,
  BillingDocumentItem,
} from "@/types/billing";
import type { MyCompany } from "@/types/companies";
import type { ProjectSummary } from "@/lib/api/projects-server";
import { projectDisplayName } from "@/lib/projects/project-display-name";
import { kindToSegment } from "@/lib/billing/url-helpers";
import { isDevisLockedByFacture } from "@/lib/billing/devis-lock";
import { useBillingBackPath } from "@/lib/billing/back-target";
import { addDaysToDayKey, parisDayKey } from "@/lib/utils/paris-day";
import { toIsoDate, toItemPayload } from "@/lib/billing/document-payload";
import { BillingPdfPreviewDialog } from "@/components/billing/billing-pdf-preview-dialog";
import { useBillingErrorMessage } from "@/components/billing/use-billing-error-message";
import { BillingDeleteDialog } from "@/components/billing/billing-delete-dialog";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useDirtySnapshot, useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { DevisTermsWarning } from "@/components/billing/devis-terms-warning";
import { looksCopiedFromDevis } from "@/lib/billing/devis-terms";
import { useOptionalProject } from "@/context/ProjectContext";

// Loose shape check; the API does the strict one.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** True when a line's quantity or price text is a plain number ("2.5"). */
function isNumberText(value: string | number | null | undefined): boolean {
  const text = String(value ?? "").trim();
  return text !== "" && Number.isFinite(Number(text));
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type BillingDocumentFormProps =
  | {
      mode: "create";
      kind: BillingDocumentKind;
      /** Companies the user is attached to — required for create mode. */
      attachedCompanies: MyCompany[];
      /** Projects available for linking. Optional; defaults to "No project" only. */
      projects?: ProjectSummary[];
      initialFromSource?: BillingDocument;
      initialFromTemplate?: BillingDocumentTemplate;
      /** ?project_id= of a "New quote / invoice" button on a project's billing tab. */
      initialProjectId?: string;
    }
  | {
      mode: "edit";
      kind: BillingDocumentKind;
      document: BillingDocument;
      /** Companies the user is attached to — used to resolve issuer label in edit mode. */
      attachedCompanies: MyCompany[];
      /** Projects available for linking. Optional; defaults to "No project" only. */
      projects?: ProjectSummary[];
    };

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Today as YYYY-MM-DD in Paris — the same on the server render and in the
 * browser, and never yesterday between 00:00 and 02:00.
 */
function todayIso(): string {
  return parisDayKey();
}

/** The YYYY-MM-DD date 30 days after `from` (itself YYYY-MM-DD). */
function plus30Days(from: string): string {
  return addDaysToDayKey(from, 30);
}

type CreateMode = "blank" | "from-existing" | "from-template";

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

/**
 * The form keeps its fields in state seeded once from its props. Choosing a
 * document in "From existing" navigates to the same route with ?from=, which
 * re-renders this component with new props instead of mounting a new one, so
 * key the fields on what they were seeded from to start over.
 */
export function BillingDocumentForm(props: BillingDocumentFormProps) {
  const seedKey =
    props.mode === "edit"
      ? props.document.id
      : props.initialFromSource
        ? `from:${props.initialFromSource.id}`
        : props.initialFromTemplate
          ? `template:${props.initialFromTemplate.id}`
          : "blank";
  return <BillingDocumentFormFields key={seedKey} {...props} />;
}

function BillingDocumentFormFields(props: BillingDocumentFormProps) {
  const router = useRouter();
  const locale = useLocale();
  const tForm = useTranslations("billing.form");
  const tCommon = useTranslations("common");
  const tBilling = useTranslations("billing");
  const errorMessage = useBillingErrorMessage();
  const isEdit = props.mode === "edit";
  const kind = props.kind;

  // Seed initial values from source / template / document
  const seed =
    props.mode === "edit"
      ? props.document
      : props.initialFromSource ?? null;
  const templateSeed =
    props.mode === "create" ? props.initialFromTemplate : null;

  // ---------------------------------------------------------------------------
  // Company picker state
  // ---------------------------------------------------------------------------

  // Create mode: selectedCompanyId is set by the picker; null until picker resolves default.
  // A copy or a template starts on the company of its source / template (not the
  // primary or last-used one) when the user may issue from it.
  // Edit mode: issuer is snapshotted at creation time — only issuer_legal_name is available.
  const sourceCompanyId =
    props.mode === "create"
      ? (props.initialFromSource?.company_id ?? props.initialFromTemplate?.company_id ?? null)
      : null;
  const sourceCompanyIssuable =
    !!sourceCompanyId && props.attachedCompanies.some((c) => c.id === sourceCompanyId);
  // A new document opened from a project's billing tab starts on that project
  // (when the user may link it), issued by the project's company when the
  // user may issue from it; opened from the menu it starts on no project.
  const urlProject =
    props.mode === "create" && props.initialProjectId
      ? (props.projects ?? []).find((p) => p.id === props.initialProjectId) ?? null
      : null;
  const urlProjectId = urlProject?.id ?? null;
  const urlCompanyId =
    urlProject?.company_id && props.attachedCompanies.some((c) => c.id === urlProject.company_id)
      ? urlProject.company_id
      : null;
  const [selectedCompanyId, setSelectedCompanyId] = useState<string | null>(
    sourceCompanyIssuable ? sourceCompanyId : urlCompanyId
  );

  // ---------------------------------------------------------------------------
  // Project picker state
  // ---------------------------------------------------------------------------

  // Sentinel "none" maps to null (Select cannot hold null natively).
  const PROJECT_NONE = "__none__";
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(
    seed?.project_id ?? urlProjectId
  );

  // Only the issuer's projects (plus the one already linked, so an edit never
  // silently drops it): the API refuses another company's project.
  const issuerCompanyId = props.mode === "edit" ? props.document.company_id ?? null : selectedCompanyId;
  const projectOptions = (props.projects ?? []).filter(
    (p) =>
      !issuerCompanyId ||
      !p.company_id ||
      p.company_id === issuerCompanyId ||
      p.id === (seed?.project_id ?? null)
  );

  // Opened from the menu, a new document is never linked silently to the
  // project selected in the sidebar (a paid facture would credit it): the
  // picker offers it as a one-tap suggestion instead.
  const sidebarProjectId = useOptionalProject()?.selectedProjectId ?? null;
  const suggestedProject =
    props.mode === "create" && !selectedProjectId && sidebarProjectId
      ? projectOptions.find((p) => p.id === sidebarProjectId) ?? null
      : null;

  // Runtime-refetchable attached companies (reset when company_no_longer_attached).
  const [attachedCompanies, setAttachedCompanies] = useState<MyCompany[]>(
    props.attachedCompanies
  );

  // ---------------------------------------------------------------------------
  // Form state
  // ---------------------------------------------------------------------------

  const [createMode, setCreateMode] = useState<CreateMode>("blank");
  const [fromExistingOpen, setFromExistingOpen] = useState(false);
  const [fromTemplateOpen, setFromTemplateOpen] = useState(false);

  const [recipientName, setRecipientName] = useState(seed?.recipient_name ?? "");
  const [recipientAddress, setRecipientAddress] = useState(seed?.recipient_address ?? "");
  const [recipientEmail, setRecipientEmail] = useState(seed?.recipient_email ?? "");
  const [recipientSiret, setRecipientSiret] = useState(seed?.recipient_siret ?? "");
  const [showExtraRecipient, setShowExtraRecipient] = useState(
    !!(seed?.recipient_email || seed?.recipient_siret)
  );

  // Only an edited document keeps its dates; a copy is issued today.
  // The API may send dates as RFC 1123 strings; date inputs and the request
  // schemas both need YYYY-MM-DD.
  const dateSeed = props.mode === "edit" ? props.document : null;
  const seedIssueDate = toIsoDate(dateSeed?.issue_date) ?? todayIso();
  const [issueDate, setIssueDate] = useState(seedIssueDate);
  const [validityUntil, setValidityUntil] = useState(
    toIsoDate(dateSeed?.validity_until) ?? plus30Days(seedIssueDate)
  );
  const [paymentDueDate, setPaymentDueDate] = useState(
    toIsoDate(dateSeed?.payment_due_date) ?? plus30Days(seedIssueDate)
  );
  // S3-WEB-23: a date box holding text that is not a day blocks Save (the form
  // saves from a button, so the field's custom validity alone would not). A
  // field that is not shown reports false.
  const [issueDateInvalid, setIssueDateInvalid] = useState(false);
  const [validityInvalid, setValidityInvalid] = useState(false);
  const [dueInvalid, setDueInvalid] = useState(false);
  const datesInvalid = issueDateInvalid || validityInvalid || dueInvalid;
  // A new facture started on its project's company shows that company's default
  // terms, as when the company picker sets its default.
  const urlCompanyTerms =
    kind === "facture" && !sourceCompanyIssuable && urlCompanyId
      ? props.attachedCompanies.find((c) => c.id === urlCompanyId)?.default_payment_terms
      : null;
  const [paymentTerms, setPaymentTerms] = useState(seed?.payment_terms ?? urlCompanyTerms ?? "");
  // A new document's validity / due date follows its issue date (+30 days) until
  // the user picks one; an edited document keeps the dates it was saved with.
  const validityTouchedRef = useRef(isEdit);
  const dueTouchedRef = useRef(isEdit);
  // A new facture shows the issuing company's default terms (what the API applies
  // to an empty field) until the user types their own.
  const termsTouchedRef = useRef(isEdit || !!seed?.payment_terms);

  const [items, setItems] = useState<BillingDocumentItem[]>(
    seed?.items ?? templateSeed?.items ?? []
  );
  // A line added to a document started from a template takes the template's default VAT rate.
  const templateVatRate = templateSeed?.default_vat_rate
    ? normalizeVatRate(templateSeed.default_vat_rate)
    : undefined;
  const [notes, setNotes] = useState(seed?.notes ?? templateSeed?.notes ?? "");
  const [terms, setTerms] = useState(seed?.terms ?? templateSeed?.terms ?? "");
  // A facture whose text still reads like the quote's validity clause.
  const notesFromDevis = kind === "facture" && looksCopiedFromDevis(notes);
  const termsFromDevis = kind === "facture" && looksCopiedFromDevis(terms);
  const [signatureBlock, setSignatureBlock] = useState(seed?.signature_block_text ?? "");

  // Edit-mode live document state (updated after status change)
  const [liveDoc, setLiveDoc] = useState<BillingDocument | null>(
    isEdit ? props.document : null
  );

  // Submission state
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isPdfLoading, setIsPdfLoading] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [isXlsxLoading, setIsXlsxLoading] = useState(false);
  const [isConverting, setIsConverting] = useState(false);
  // B11: quote → invoice asks first; Cancel and Escape create nothing.
  const [convertOpen, setConvertOpen] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // B11: leaving with typed, unsaved input asks first (links, Back, back arrow, Cancel).
  const unsaved = useDirtySnapshot(
    JSON.stringify([
      selectedCompanyId, selectedProjectId, recipientName, recipientAddress, recipientEmail,
      recipientSiret, issueDate, validityUntil, paymentDueDate, paymentTerms, items, notes,
      terms, signatureBlock,
    ])
  );
  const guard = useUnsavedChangesGuard(unsaved.isDirty);

  // Double-submit guards (ref-based — synchronous check before first React commit)
  const submittingRef = useRef(false);
  const pdfLoadingRef = useRef(false);
  const xlsxLoadingRef = useRef(false);
  const convertingRef = useRef(false);

  // ---------------------------------------------------------------------------
  // Validation
  // ---------------------------------------------------------------------------

  // YYYY-MM-DD strings compare in date order.
  const validityBeforeIssue =
    kind === "devis" && !!validityUntil && !!issueDate && validityUntil < issueDate;
  const dueBeforeIssue =
    kind === "facture" && !!paymentDueDate && !!issueDate && paymentDueDate < issueDate;

  function validate(): string | null {
    if (!isEdit && !selectedCompanyId) return tForm("errors.companyRequired");
    if (validityBeforeIssue) return tForm("errors.validityBeforeIssue");
    if (dueBeforeIssue) return tForm("errors.dueBeforeIssue");
    if (!recipientName.trim()) return tForm("errors.recipientRequired");
    if (items.length === 0) return tForm("errors.atLeastOneItem");
    if (recipientEmail.trim() && !EMAIL_RE.test(recipientEmail.trim())) {
      return tForm("errors.recipientEmailInvalid");
    }
    // Text a template filled in can exceed what the API accepts: name the field.
    const tooLong = firstTooLongField([
      { label: tForm("notes.notes"), value: notes, max: MAX_BILLING_NOTES },
      { label: tForm("notes.terms"), value: terms, max: MAX_BILLING_NOTES },
      { label: tForm("notes.signatureBlock"), value: signatureBlock, max: MAX_SIGNATURE_BLOCK },
      ...(kind === "facture"
        ? [{ label: tForm("details.paymentTerms"), value: paymentTerms, max: MAX_PAYMENT_TERMS }]
        : []),
    ]);
    if (tooLong) return tForm("errors.textTooLong", { field: tooLong.label, max: tooLong.max });
    for (const item of items) {
      if (!item.description.trim()) return tForm("errors.itemDescriptionRequired");
      // A field left as unreadable text ("2,5,1", "abc") or empty must not
      // reach the API as NaN or "".
      if (!isNumberText(item.quantity) || !isNumberText(item.unit_price)) {
        return tForm("errors.itemNumberInvalid");
      }
      if (Number(item.quantity) <= 0) return tForm("errors.itemQuantityPositive");
      if (Number(item.quantity) > MAX_LINE_QUANTITY) {
        return tForm("errors.itemQuantityTooLarge", { max: MAX_LINE_QUANTITY });
      }
      if (!(Number(item.unit_price) >= 0)) return tForm("errors.itemUnitPricePositive");
      if (Number(item.unit_price) > MAX_LINE_UNIT_PRICE) {
        return tForm("errors.itemUnitPriceTooLarge", { max: MAX_LINE_UNIT_PRICE });
      }
      const vat = String(item.vat_rate ?? "").trim();
      if (vat === "" || !Number.isFinite(Number(vat))) return tForm("errors.itemVatRateInvalid");
      if (Number(vat) < 0) return tForm("errors.itemVatRatePositive");
      if (Number(vat) > MAX_VAT_RATE) return tForm("errors.itemVatRateTooLarge");
    }
    return null;
  }

  /** Translated message for a failed save — never the API's raw (English,
   * field-path) validation text. */
  function saveErrorMessage(error: { code: string; message?: string }): string {
    // An imported document's issue date must stay in its number's year: say
    // so instead of the generic "some fields are invalid".
    const numberYear = /issue_date must (?:stay|be) in (\d{4})/.exec(error.message ?? "")?.[1];
    if (numberYear) return tForm("errors.issueDateYear", { year: numberYear });
    if (error.code === "validation") return tForm("errors.invalidInput");
    if (error.code === "forbidden") return tForm("errors.forbidden");
    if (error.code === "company_profile_missing") return tForm("errors.companyProfileMissing");
    if (error.code === "devis_locked") return tForm("errors.devisLocked");
    return tForm("errors.saveFailed");
  }

  // ---------------------------------------------------------------------------
  // 409 company_no_longer_attached handler
  // ---------------------------------------------------------------------------

  async function handleCompanyNoLongerAttached() {
    toast.error(tForm("toast.companyNoLongerAttached"));
    setSelectedCompanyId(null);
    // Refetch attached companies so the picker shows the current list (issuers
    // only: the API refuses billing where the user is just a member).
    try {
      const result = await fetchMyCompaniesAction();
      if (result.ok) {
        setAttachedCompanies(result.data.filter((company) => company.role === "admin"));
      }
    } catch {
      // Non-fatal — picker will reflect stale list until page refresh.
    }
  }

  // ---------------------------------------------------------------------------
  // Handlers
  // ---------------------------------------------------------------------------

  function handleIssueDateChange(value: string) {
    setIssueDate(value);
    if (!value) return;
    if (!validityTouchedRef.current) setValidityUntil(plus30Days(value));
    if (!dueTouchedRef.current) setPaymentDueDate(plus30Days(value));
  }

  function handleCompanyChange(companyId: string) {
    setSelectedCompanyId(companyId);
    // A document stays on its issuer's projects: drop a project of another company.
    const project = (props.projects ?? []).find((p) => p.id === selectedProjectId);
    if (project?.company_id && project.company_id !== companyId) setSelectedProjectId(null);
    if (kind !== "facture" || termsTouchedRef.current) return;
    const company = attachedCompanies.find((c) => c.id === companyId);
    setPaymentTerms(company?.default_payment_terms ?? "");
  }

  async function handleSave() {
    // The field already says what is wrong with its text, under the box.
    if (submittingRef.current || datesInvalid) return;
    submittingRef.current = true;
    const err = validate();
    if (err) { setFormError(err); submittingRef.current = false; return; }
    setFormError(null);
    setIsSubmitting(true);
    try {
      const payload = {
        recipient_name: recipientName.trim(),
        recipient_address: recipientAddress.trim() || null,
        recipient_email: recipientEmail.trim() || null,
        recipient_siret: recipientSiret.trim() || null,
        issue_date: issueDate || null,
        validity_until: kind === "devis" ? validityUntil || null : null,
        payment_due_date: kind === "facture" ? paymentDueDate || null : null,
        // A new facture's emptied terms field means "no terms": null would make the API
        // apply the company default again (on an edit, null leaves the terms unchanged).
        payment_terms:
          kind === "facture"
            ? paymentTerms.trim() || (!isEdit && termsTouchedRef.current ? "" : null)
            : null,
        // Lines seeded from the API carry read-only totals the schema rejects.
        items: items.map(toItemPayload),
        notes: notes.trim() || null,
        terms: terms.trim() || null,
        signature_block_text: signatureBlock.trim() || null,
        project_id: selectedProjectId,
      };

      if (isEdit && liveDoc) {
        const result = await updateBillingDocumentAction(liveDoc.id, payload);
        if (!result.ok) { setFormError(saveErrorMessage(result.error)); return; }
        toast.success(tForm("toast.documentSaved"));
        setLiveDoc(result.data);
        unsaved.markSaved();
      } else {
        // selectedCompanyId is guaranteed non-null here — validate() guards above.
        const result = await createBillingDocumentAction({
          kind,
          company_id: selectedCompanyId!,
          ...payload,
        });
        if (!result.ok) {
          if (result.error.code === "company_no_longer_attached") {
            await handleCompanyNoLongerAttached();
            return;
          }
          setFormError(saveErrorMessage(result.error));
          return;
        }
        toast.success(tForm("toast.documentCreated"));
        unsaved.markSaved();
        router.push(`/${locale}/billing/${kindToSegment(kind)}/${result.data.id}`);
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
    if (!liveDoc) return;
    submittingRef.current = true;
    setIsSubmitting(true);
    try {
      const result = await deleteBillingDocumentAction(liveDoc.id);
      if (!result.ok) { toast.error(errorMessage(result.error, tForm("errors.deleteFailed"))); return; }
      toast.success(tForm("toast.documentDeleted"));
      router.push(`/${locale}/billing/${kindToSegment(kind)}`);
    } catch {
      toast.error(tForm("errors.deleteFailed"));
    } finally {
      setIsSubmitting(false);
      submittingRef.current = false;
    }
  }

  async function handleDownloadPdf() {
    if (pdfLoadingRef.current) return;
    if (!liveDoc) return;
    pdfLoadingRef.current = true;
    setIsPdfLoading(true);
    try {
      // Shared, cached per document version: reuses the preview's bytes.
      const file = await fetchBillingFile(liveDoc, "pdf");
      triggerBrowserDownload(billingFileBlob(file, "pdf"), file.filename);
      toast.success(tForm("toast.pdfDownloaded"));
    } catch (err) {
      toast.error(
        err instanceof BillingFileError && err.status === 429
          ? rateLimitMessage(tCommon, err.retryAfter)
          : tForm("errors.pdfFailed"),
      );
    } finally {
      setIsPdfLoading(false);
      pdfLoadingRef.current = false;
    }
  }

  async function handleDownloadXlsx() {
    if (xlsxLoadingRef.current) return;
    if (!liveDoc) return;
    xlsxLoadingRef.current = true;
    setIsXlsxLoading(true);
    try {
      const file = await fetchBillingFile(liveDoc, "xlsx");
      triggerBrowserDownload(billingFileBlob(file, "xlsx"), file.filename);
      toast.success(tForm("toast.xlsxDownloaded"));
    } catch (err) {
      toast.error(
        err instanceof BillingFileError && err.status === 429
          ? rateLimitMessage(tCommon, err.retryAfter)
          : tForm("errors.xlsxFailed"),
      );
    } finally {
      setIsXlsxLoading(false);
      xlsxLoadingRef.current = false;
    }
  }

  async function handleConvert() {
    if (convertingRef.current) return;
    if (!liveDoc) return;
    convertingRef.current = true;
    setIsConverting(true);
    try {
      const result = await convertDevisToFactureAction(liveDoc.id, {
        company_id: selectedCompanyId ?? undefined,
      });
      if (!result.ok) {
        if (result.error.code === "company_no_longer_attached") {
          await handleCompanyNoLongerAttached();
          return;
        }
        if (result.error.code === "conflict") {
          toast.error(tForm("errors.alreadyConverted"));
        } else {
          toast.error(errorMessage(result.error, tForm("errors.convertFailed")));
        }
        return;
      }
      toast.success(tForm("toast.devisConverted"));
      router.push(`/${locale}/billing/factures/${result.data.id}`);
    } catch {
      toast.error(tForm("errors.convertFailed"));
    } finally {
      setIsConverting(false);
      convertingRef.current = false;
    }
  }

  // ---------------------------------------------------------------------------
  // Render helpers
  // ---------------------------------------------------------------------------

  const convertedFactureId = isEdit ? (liveDoc?.converted_to_facture_id ?? null) : null;
  const showConvertButton =
    isEdit && liveDoc?.kind === "devis" && liveDoc.status === "accepted" && !convertedFactureId;
  // The API refuses any edit of a devis whose facture is still live: say so, and don't offer Save.
  const lockedByFacture = isEdit && liveDoc ? isDevisLockedByFacture(liveDoc) : false;

  const kindLabel = tBilling(`${kind}.list.title`);
  const newLabel = tBilling(`${kind}.list.new`);
  // Back and Cancel return to the project's Facturation tab when opened from it.
  const listPath = useBillingBackPath(`/${locale}/billing/${kindToSegment(kind)}`, locale);

  // Edit mode: issuer is snapshotted at creation — use the stored issuer_legal_name directly.
  const editIssuerName = isEdit ? (props.document.issuer_legal_name ?? null) : null;

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

  return (
    <div className="fade-up space-y-6 px-4 pb-16 lg:px-8" {...unsaved.trackProps}>
      {/* 1. Header bar */}
      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="ghost"
          size="sm"
          aria-label={tForm("actions.backToList")}
          onClick={() => guard.leave(() => router.push(listPath))}
        >
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <h1 className="font-display text-xl font-medium">
          {isEdit
            ? (liveDoc?.document_number ?? kindLabel)
            : newLabel}
        </h1>

        {isEdit && liveDoc && (
          <>
            <BillingStatusMenu
              document={liveDoc}
              onStatusChanged={setLiveDoc}
            />
            <div className="flex w-full flex-wrap items-center gap-2 sm:ml-auto sm:w-auto">
              {convertedFactureId && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => router.push(`/${locale}/billing/factures/${convertedFactureId}`)}
                >
                  <ArrowRightLeft size={13} className="mr-2" />
                  {tForm("actions.openFacture")}
                </Button>
              )}
              {showConvertButton && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setConvertOpen(true)}
                  disabled={isConverting}
                  data-testid="billing-form-convert"
                >
                  {isConverting ? (
                    <Loader2 size={13} className="mr-2 animate-spin" />
                  ) : (
                    <ArrowRightLeft size={13} className="mr-2" />
                  )}
                  {tForm("actions.convertToFacture")}
                </Button>
              )}
              {liveDoc && (
                // Starts a new document of the same kind from this one (the ?from= flow).
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    router.push(`/${locale}/billing/${kindToSegment(kind)}/new?from=${liveDoc.id}`)
                  }
                >
                  <Copy size={13} className="mr-2" />
                  {tForm("actions.duplicate")}
                </Button>
              )}
              <Button variant="outline" size="sm" onClick={() => setPreviewOpen(true)}>
                <Eye size={13} className="mr-2" />
                {tForm("actions.previewPdf")}
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={handleDownloadPdf}
                disabled={isPdfLoading}
              >
                {isPdfLoading ? (
                  <Loader2 size={13} className="mr-2 animate-spin" />
                ) : (
                  <Download size={13} className="mr-2" />
                )}
                {tForm("actions.downloadPdf")}
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={handleDownloadXlsx}
                disabled={isXlsxLoading}
              >
                {isXlsxLoading ? (
                  <Loader2 size={13} className="mr-2 animate-spin" />
                ) : (
                  <FileSpreadsheet size={13} className="mr-2" />
                )}
                {tForm("actions.downloadXlsx")}
              </Button>
            </div>
            {lockedByFacture && (
              <p
                id="devis-locked-note"
                className="w-full text-[12px]"
                style={{ color: "var(--muted)" }}
              >
                {tForm("errors.devisLocked")}
              </p>
            )}
          </>
        )}
      </div>

      {/* 2. Company picker / locked issuer */}
      {isEdit ? (
        /* Edit mode: read-only issuer display */
        editIssuerName && (
          <div className="folio-card flex items-center gap-2 px-5 py-3">
            <span className="text-[12px] font-medium uppercase tracking-wider" style={{ color: "var(--muted)" }}>
              {tForm("issuer.issuedFrom")}
            </span>
            <span className="text-[13px] font-medium">{editIssuerName}</span>
            <span className="ml-1 rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground ring-1 ring-border">
              {tForm("issuer.locked")}
            </span>
          </div>
        )
      ) : (
        /* Create mode: company picker */
        <>
          <CompanyPickerSelect
            kind={kind}
            attachedCompanies={attachedCompanies}
            value={selectedCompanyId}
            onChange={handleCompanyChange}
          />
          {sourceCompanyId && !sourceCompanyIssuable && (
            <p className="text-[12px]" style={{ color: "var(--muted)" }}>
              {tForm("issuer.sourceCompanyNotIssuable")}
            </p>
          )}
        </>
      )}

      {/* 3. Mode picker (create, no pre-fill) */}
      {!isEdit &&
        !props.initialFromSource &&
        !props.initialFromTemplate && (
          <div className="folio-card flex gap-2 p-4">
            <Button
              type="button"
              variant={createMode === "blank" ? "default" : "outline"}
              size="sm"
              onClick={() => setCreateMode("blank")}
            >
              {tForm("modes.blank")}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setFromExistingOpen(true)}
            >
              {tForm("modes.fromExisting")}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setFromTemplateOpen(true)}
            >
              {tForm("modes.fromTemplate")}
            </Button>
          </div>
        )}

      {/* The issuer's missing legal mentions, before the first devis or facture. */}
      {!isEdit && (
        <IssuerProfileWarning company={attachedCompanies.find((c) => c.id === selectedCompanyId)} />
      )}

      {/* A devis locked by its facture is shown read-only: every field below
          is disabled, not just Save (billing-13). */}
      <fieldset disabled={lockedByFacture} className="contents">
      {/* 4. Recipient block */}
      <div className="folio-card space-y-4 p-5">
        <p className="text-[13px] font-semibold uppercase tracking-wider" style={{ color: "var(--muted)" }}>
          {tForm("recipient.section")}
        </p>
        <div className="space-y-3">
          <div className="space-y-1">
            <Label htmlFor="recipient-name" className="text-[12px]">
              {tForm("recipient.name")} <span className="text-destructive">*</span>
            </Label>
            <Input
              id="recipient-name"
              value={recipientName}
              onChange={(e) => setRecipientName(e.target.value)}
              placeholder={tForm("recipient.namePlaceholder")}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="recipient-address" className="text-[12px]">{tForm("recipient.address")}</Label>
            <Textarea
              id="recipient-address"
              value={recipientAddress}
              onChange={(e) => setRecipientAddress(e.target.value)}
              placeholder={tForm("recipient.addressPlaceholder")}
              rows={2}
              className="resize-none"
            />
          </div>

          {!showExtraRecipient ? (
            <button
              type="button"
              className="text-[12px] underline"
              style={{ color: "var(--muted)" }}
              onClick={() => setShowExtraRecipient(true)}
            >
              {tForm("recipient.addExtraFields")}
            </button>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="recipient-email" className="text-[12px]">{tForm("recipient.email")}</Label>
                <Input
                  id="recipient-email"
                  type="email"
                  value={recipientEmail}
                  onChange={(e) => setRecipientEmail(e.target.value)}
                  placeholder={tForm("recipient.emailPlaceholder")}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="recipient-siret" className="text-[12px]">{tForm("recipient.siret")}</Label>
                <Input
                  id="recipient-siret"
                  value={recipientSiret}
                  onChange={(e) => setRecipientSiret(e.target.value)}
                  placeholder={tForm("recipient.siretPlaceholder")}
                />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 5. Meta block */}
      <div className="folio-card space-y-4 p-5">
        <p className="text-[13px] font-semibold uppercase tracking-wider" style={{ color: "var(--muted)" }}>
          {tForm("details.section")}
        </p>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {isEdit && liveDoc && (
            <div className="space-y-1">
              <Label className="text-[12px]">{tForm("details.documentNumber")}</Label>
              <p className="num h-9 rounded-md border px-3 py-2 text-sm" style={{ borderColor: "var(--border)", color: "var(--muted)" }}>
                {liveDoc.document_number}
              </p>
            </div>
          )}
          <div className="space-y-1">
            <Label htmlFor="issue-date" className="text-[12px]">{tForm("details.issueDate")}</Label>
            {/* S3-WEB-23: no help line here, the three dates share one row (po.md §7.2). */}
            <DateField
              id="issue-date"
              value={issueDate}
              onChange={handleIssueDateChange}
              disabled={lockedByFacture}
              onInvalidChange={setIssueDateInvalid}
            />
          </div>
          {kind === "devis" && (
            <div className="space-y-1">
              <Label htmlFor="validity-until" className="text-[12px]">{tForm("details.validityUntil")}</Label>
              {/* The form words "before the issue date" itself (rangeMessage "form");
                  while the box holds a non-date, the field's own message is the one shown. */}
              <DateField
                id="validity-until"
                min={issueDate || undefined}
                rangeMessage="form"
                value={validityUntil}
                disabled={lockedByFacture}
                aria-invalid={(validityBeforeIssue && !validityInvalid) || undefined}
                aria-describedby={validityBeforeIssue && !validityInvalid ? "validity-until-error" : undefined}
                onChange={(value) => {
                  validityTouchedRef.current = true;
                  setValidityUntil(value);
                }}
                onInvalidChange={setValidityInvalid}
              />
              {validityBeforeIssue && !validityInvalid && (
                <p id="validity-until-error" className="text-[12px] text-destructive">
                  {tForm("errors.validityBeforeIssue")}
                </p>
              )}
            </div>
          )}
          {kind === "facture" && (
            <>
              <div className="space-y-1">
                <Label htmlFor="payment-due" className="text-[12px]">{tForm("details.paymentDue")}</Label>
                <DateField
                  id="payment-due"
                  min={issueDate || undefined}
                  rangeMessage="form"
                  value={paymentDueDate}
                  disabled={lockedByFacture}
                  aria-invalid={(dueBeforeIssue && !dueInvalid) || undefined}
                  aria-describedby={dueBeforeIssue && !dueInvalid ? "payment-due-error" : undefined}
                  onChange={(value) => {
                    dueTouchedRef.current = true;
                    setPaymentDueDate(value);
                  }}
                  onInvalidChange={setDueInvalid}
                />
                {dueBeforeIssue && !dueInvalid && (
                  <p id="payment-due-error" className="text-[12px] text-destructive">
                    {tForm("errors.dueBeforeIssue")}
                  </p>
                )}
              </div>
              <div className="col-span-full space-y-1">
                <Label htmlFor="payment-terms" className="text-[12px]">{tForm("details.paymentTerms")}</Label>
                <Input
                  id="payment-terms"
                  value={paymentTerms}
                  maxLength={MAX_PAYMENT_TERMS}
                  onChange={(e) => {
                    termsTouchedRef.current = true;
                    setPaymentTerms(e.target.value);
                  }}
                  placeholder={tForm("details.paymentTermsPlaceholder")}
                />
              </div>
            </>
          )}
        </div>

        {/* Project picker */}
        <div className="space-y-1">
          <Label htmlFor="project-picker" className="text-[12px]">
            {tForm("details.project")}
          </Label>
          <Select
            value={selectedProjectId ?? PROJECT_NONE}
            onValueChange={(v) => setSelectedProjectId(v === PROJECT_NONE ? null : v)}
          >
            <SelectTrigger id="project-picker" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={PROJECT_NONE}>
                {tForm("details.projectNone")}
              </SelectItem>
              {projectOptions.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {projectDisplayName(p)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {suggestedProject && (
            <button
              type="button"
              data-testid="project-suggestion"
              className="text-[12px] underline-offset-2 hover:underline"
              style={{ color: "var(--accent-ink)" }}
              onClick={() => setSelectedProjectId(suggestedProject.id)}
            >
              {tForm("details.projectSuggestion", { name: projectDisplayName(suggestedProject) })}
            </button>
          )}
        </div>
      </div>

      {/* 6. Items editor */}
      <div className="space-y-2">
        <p className="text-[13px] font-semibold uppercase tracking-wider" style={{ color: "var(--muted)" }}>
          {tForm("items.section")}
        </p>
        <BillingDocumentItemsEditor
          items={items}
          onChange={setItems}
          defaultVatRate={templateVatRate}
          readOnly={lockedByFacture}
        />
      </div>

      {/* 7. Notes / Terms / Signature */}
      <div className="folio-card space-y-4 p-5">
        <p className="text-[13px] font-semibold uppercase tracking-wider" style={{ color: "var(--muted)" }}>
          {tForm("notes.section")}
        </p>
        <div className="space-y-1">
          <Label htmlFor="notes" className="text-[12px]">{tForm("notes.notes")}</Label>
          <Textarea
            id="notes"
            value={notes}
            maxLength={MAX_BILLING_NOTES}
            onChange={(e) => setNotes(e.target.value)}
            placeholder={tForm("notes.notesPlaceholder")}
            rows={3}
            className="resize-none"
            aria-describedby={notesFromDevis ? "notes-devis-warning" : undefined}
          />
          {notesFromDevis && <DevisTermsWarning id="notes-devis-warning" />}
        </div>
        <div className="space-y-1">
          <Label htmlFor="terms" className="text-[12px]">{tForm("notes.terms")}</Label>
          <Textarea
            id="terms"
            value={terms}
            maxLength={MAX_BILLING_NOTES}
            onChange={(e) => setTerms(e.target.value)}
            placeholder={tForm("notes.termsPlaceholder")}
            rows={3}
            className="resize-none"
            aria-describedby={termsFromDevis ? "terms-devis-warning" : undefined}
          />
          {termsFromDevis && <DevisTermsWarning id="terms-devis-warning" />}
        </div>
        <div className="space-y-1">
          <Label htmlFor="signature-block" className="text-[12px]">{tForm("notes.signatureBlock")}</Label>
          <Textarea
            id="signature-block"
            value={signatureBlock}
            maxLength={MAX_SIGNATURE_BLOCK}
            onChange={(e) => setSignatureBlock(e.target.value)}
            placeholder={tForm("notes.signatureBlockPlaceholder")}
            rows={2}
            className="resize-none"
          />
        </div>
      </div>
      </fieldset>

      {/* Error banner */}
      {formError && (
        <Alert variant="destructive">
          <AlertDescription>{formError}</AlertDescription>
        </Alert>
      )}

      {/* 8. Footer */}
      <div className="flex items-center gap-3">
        <Button
          type="button"
          variant="outline"
          onClick={() => guard.leave(() => router.push(listPath))}
          disabled={isSubmitting}
        >
          {tForm("actions.cancel")}
        </Button>
        <Button
          type="button"
          onClick={handleSave}
          disabled={isSubmitting || lockedByFacture || datesInvalid}
          aria-describedby={lockedByFacture ? "devis-locked-note" : undefined}
        >
          {isSubmitting ? (
            <Loader2 size={13} className="mr-2 animate-spin" />
          ) : null}
          {isEdit ? tForm("actions.save") : tForm("actions.create")}
        </Button>
        {isEdit && (
          <Button
            type="button"
            variant="outline"
            className="ml-auto text-destructive hover:bg-destructive/10 hover:text-destructive"
            onClick={() => setDeleteOpen(true)}
            disabled={isSubmitting || lockedByFacture}
          >
            {tForm("actions.delete")}
          </Button>
        )}
      </div>

      {/* Dialogs */}
      <CreateFromExistingDialog
        open={fromExistingOpen}
        onOpenChange={setFromExistingOpen}
        kind={kind}
      />
      <ApplyTemplateDialog
        open={fromTemplateOpen}
        onOpenChange={setFromTemplateOpen}
        kind={kind}
        companyId={selectedCompanyId}
      />
      {liveDoc && (
        <BillingDeleteDialog
          open={deleteOpen}
          onOpenChange={setDeleteOpen}
          documentNumber={liveDoc.document_number}
          onConfirm={handleDelete}
        />
      )}
      {liveDoc && (
        <ConfirmDialog
          open={convertOpen}
          onOpenChange={setConvertOpen}
          title={tForm("confirmConvert.title")}
          description={tForm("confirmConvert.description", { number: liveDoc.document_number })}
          confirmLabel={tForm("actions.convertToFacture")}
          cancelLabel={tForm("actions.cancel")}
          onConfirm={handleConvert}
          busy={isConverting}
          data-testid="billing-convert-confirm"
        />
      )}
      <BillingPdfPreviewDialog
        document={previewOpen ? liveDoc : null}
        onClose={() => setPreviewOpen(false)}
      />
      {guard.dialog}
    </div>
  );
}
