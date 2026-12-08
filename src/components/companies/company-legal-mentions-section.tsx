"use client";

/**
 * CompanyLegalMentionsSection — C3 (owner card 3 = A; po.md §3.3; texts: PO
 * Note 2 of `po-check-wave6.md`): the section "Dòng pháp lý trên báo giá và
 * hóa đơn" of the company profile form.
 *
 * Presentational only: `CompanyProfileForm` owns the values, loads the
 * registry and saves everything with its one "Lưu". Order on screen: title,
 * intro, the "new documents only" hint, the 16 fields in the registry's order,
 * then "Các dòng khác".
 *
 * - Each label is the name in the UI language, then the French term exactly
 *   as the server's `name` gives it, on a second quieter line with
 *   `lang="fr"` and no added brackets. When both are the same (the French UI)
 *   the name shows once. A key the web has no words for shows `name` alone.
 * - Under each field, one small line built from the schema: where it prints
 *   and, when the server prints a label before the value, which one (so
 *   nobody types the label twice). Rows 9 and 10 add the PO's hints (Q6).
 * - No `maxLength`: a too-long value stays whole and is said under its field
 *   (po.md §3.3: never cut silently); the form refuses to save it.
 */

import { useTranslations } from "next-intl";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ErrorState } from "@/components/ui/error-state";
import {
  extraLineId,
  orderedFields,
  type LegalMentionLengthError,
  type LegalMentionsDraft,
} from "@/lib/companies/legal-mentions";
import type {
  LegalMentionPrintsOn,
  LegalMentionsSchema,
  LegalMentionsSchemaField,
} from "@/types/companies";

/** Registry keys the web has its own label for (po.md §3.2 rows 1-17, row 3 excluded). */
const KNOWN_FIELD_KEYS = new Set([
  "forme_juridique_capital",
  "immatriculation",
  "decennale_assureur",
  "decennale_coordonnees",
  "decennale_couverture",
  "decennale_contrat",
  "rc_pro",
  "penalites_retard",
  "indemnite_recouvrement",
  "escompte",
  "mention_tva",
  "devis_gratuit_ou_payant",
  "mediateur",
  "gestion_dechets",
  "categorie_operation",
  "option_tva_debits",
]);

/** The two rows with a hint of their own (PO Q6 of wave 5). */
const FIELD_HINT_KEYS = new Set(["penalites_retard", "indemnite_recouvrement"]);

/** The free lines' choices, in the order of po.md §3.2 row 18 ("Devis / Facture / les deux"). */
const EXTRA_PRINTS_ON: readonly LegalMentionPrintsOn[] = [
  "devis",
  "facture",
  "both",
];

/** The French term of po.md §3.2 row 18, shown under "Các dòng khác". */
const EXTRA_LINES_FRENCH_TERM = "Autres mentions";

/** Stands for the server's label inside the translated sentence, so it can be wrapped in `lang="fr"`. */
const LABEL_SLOT = "⁣";

export type LegalMentionsLoadState = "loading" | "ready" | "error";

/** The input id of a registry field (the form focuses the first one in error). */
export function legalFieldInputId(key: string): string {
  return `lm-${key}`;
}

/** The input id of free line `index`. */
export function legalExtraInputId(index: number): string {
  return `lm-extra-${index}`;
}

interface CompanyLegalMentionsSectionProps {
  state: LegalMentionsLoadState;
  schema: LegalMentionsSchema | null;
  draft: LegalMentionsDraft;
  errors: Record<string, LegalMentionLengthError>;
  disabled: boolean;
  /** The load error's title (the form's existing generic error: no new words). */
  loadErrorTitle: string;
  onFieldChange: (key: string, value: string) => void;
  onExtraChange: (
    index: number,
    patch: Partial<LegalMentionsDraft["extra"][number]>,
  ) => void;
  onExtraAdd: () => void;
  onExtraRemove: (index: number) => void;
  onRetry: () => void;
}

/** A label: the UI-language name, then the French term on its own quieter line. */
function TwoPartLabel({ name, french }: { name: string; french: string }) {
  if (name.trim() === french.trim()) return <span lang="fr">{french}</span>;
  return (
    <>
      <span className="block">{name}</span>{" "}
      <span
        lang="fr"
        className="block text-[12px] font-normal"
        style={{ color: "var(--muted)" }}
      >
        {french}
      </span>
    </>
  );
}

export function CompanyLegalMentionsSection({
  state,
  schema,
  draft,
  errors,
  disabled,
  loadErrorTitle,
  onFieldChange,
  onExtraChange,
  onExtraAdd,
  onExtraRemove,
  onRetry,
}: CompanyLegalMentionsSectionProps) {
  const t = useTranslations("companyLegalMentions");

  const tooLong = (error: LegalMentionLengthError) =>
    t("tooLong", { max: error.max, count: error.count });

  /** "In trên hóa đơn dưới dạng: Pénalités de retard : …", the label in `lang="fr"`. */
  const printsLine = (field: LegalMentionsSchemaField) => {
    const where = t(`where.${field.prints_on}`);
    if (!field.label.trim()) return t("printsValueOnly", { where });
    const text = t("printsWithLabel", { where, label: LABEL_SLOT });
    const parts = text.split(LABEL_SLOT);
    if (parts.length !== 2) return text;
    return (
      <>
        {parts[0]}
        <span lang="fr">{field.label}</span>
        {parts[1]}
      </>
    );
  };

  return (
    <fieldset
      id="legal-mentions"
      className="space-y-4 border-t pt-5"
      style={{ borderColor: "var(--line)" }}
      data-testid="company-legal-mentions"
      aria-describedby="legal-mentions-intro legal-mentions-new-only"
    >
      <legend className="sr-only">{t("title")}</legend>
      <p
        aria-hidden="true"
        className="font-display text-[16px] font-medium tracking-tight"
      >
        {t("title")}
      </p>
      <div className="-mt-2 space-y-1">
        <p
          id="legal-mentions-intro"
          className="text-[13px]"
          style={{ color: "var(--muted)" }}
        >
          {t("intro")}
        </p>
        <p
          id="legal-mentions-new-only"
          className="text-[13px]"
          style={{ color: "var(--muted)" }}
        >
          {t("newOnlyHint")}
        </p>
      </div>

      {state === "loading" && (
        <div
          className="flex py-2"
          aria-busy="true"
          data-testid="legal-mentions-loading"
        >
          <Loader2
            size={16}
            className="animate-spin"
            style={{ color: "var(--muted)" }}
            aria-hidden="true"
          />
        </div>
      )}

      {state === "error" && (
        <ErrorState
          title={loadErrorTitle}
          retryLabel={t("retry")}
          onRetry={onRetry}
          data-testid="legal-mentions-load-error"
        />
      )}

      {state === "ready" && schema && (
        <>
          {orderedFields(schema).map((field) => {
            const id = legalFieldInputId(field.key);
            const error = errors[field.key];
            const describedBy = [
              `${id}-prints`,
              FIELD_HINT_KEYS.has(field.key) ? `${id}-hint` : null,
              error ? `${id}-error` : null,
            ]
              .filter(Boolean)
              .join(" ");
            return (
              <div
                key={field.key}
                className="space-y-1.5"
                data-testid={`legal-mention-${field.key}`}
              >
                <label
                  htmlFor={id}
                  className="block text-sm font-medium leading-snug"
                >
                  {KNOWN_FIELD_KEYS.has(field.key) ? (
                    <TwoPartLabel
                      name={t(`fields.${field.key}`)}
                      french={field.name}
                    />
                  ) : (
                    <span lang="fr">{field.name}</span>
                  )}
                </label>
                <Input
                  id={id}
                  value={draft.fields[field.key] ?? ""}
                  onChange={(e) => onFieldChange(field.key, e.target.value)}
                  disabled={disabled}
                  autoComplete="off"
                  aria-invalid={error ? true : undefined}
                  aria-describedby={describedBy}
                />
                <p
                  id={`${id}-prints`}
                  className="text-[11px]"
                  style={{ color: "var(--muted)" }}
                >
                  {printsLine(field)}
                </p>
                {FIELD_HINT_KEYS.has(field.key) && (
                  <p
                    id={`${id}-hint`}
                    className="text-[11px]"
                    style={{ color: "var(--muted)" }}
                  >
                    {t(`hints.${field.key}`)}
                  </p>
                )}
                {error && (
                  <p
                    id={`${id}-error`}
                    className="text-[12px] text-destructive"
                  >
                    {tooLong(error)}
                  </p>
                )}
              </div>
            );
          })}

          <div
            className="space-y-3"
            role="group"
            aria-labelledby="legal-mentions-extra-title"
            data-testid="legal-mentions-extra"
          >
            <div>
              <p
                id="legal-mentions-extra-title"
                className="text-sm font-medium leading-snug"
              >
                <TwoPartLabel
                  name={t("extra.title")}
                  french={EXTRA_LINES_FRENCH_TERM}
                />
              </p>
              <p
                className="mt-0.5 text-[11px]"
                style={{ color: "var(--muted)" }}
              >
                {t("extra.hint", { max: schema.extra_lines.max_lines })}
              </p>
            </div>
            {draft.extra.map((line, index) => {
              const n = index + 1;
              const id = legalExtraInputId(index);
              const error = errors[extraLineId(index)];
              return (
                <div
                  key={index}
                  className="space-y-1.5"
                  data-testid={`legal-mention-extra-${index}`}
                >
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <Input
                      id={id}
                      className="sm:flex-1"
                      value={line.text}
                      onChange={(e) =>
                        onExtraChange(index, { text: e.target.value })
                      }
                      disabled={disabled}
                      autoComplete="off"
                      aria-label={t("extra.lineLabel", { n })}
                      aria-invalid={error ? true : undefined}
                      aria-describedby={error ? `${id}-error` : undefined}
                    />
                    <div className="flex items-center gap-2">
                      <label
                        htmlFor={`${id}-prints-on`}
                        className="shrink-0 text-[12px]"
                        style={{ color: "var(--muted)" }}
                      >
                        {t("extra.printsOn")}
                      </label>
                      <select
                        id={`${id}-prints-on`}
                        className="folio-input h-9 sm:w-36"
                        value={line.prints_on}
                        onChange={(e) =>
                          onExtraChange(index, {
                            prints_on: e.target.value as LegalMentionPrintsOn,
                          })
                        }
                        disabled={disabled}
                      >
                        {EXTRA_PRINTS_ON.filter((p) =>
                          schema.extra_lines.prints_on.includes(p),
                        ).map((p) => (
                          <option key={p} value={p}>
                            {t(`extra.option.${p}`)}
                          </option>
                        ))}
                      </select>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-9 shrink-0"
                        onClick={() => onExtraRemove(index)}
                        disabled={disabled}
                        aria-label={t("extra.remove", { n })}
                      >
                        <Trash2 size={14} className="mr-1" aria-hidden="true" />
                        {t("extra.removeShort")}
                      </Button>
                    </div>
                  </div>
                  {error && (
                    <p
                      id={`${id}-error`}
                      className="text-[12px] text-destructive"
                    >
                      {tooLong(error)}
                    </p>
                  )}
                </div>
              );
            })}
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={onExtraAdd}
              disabled={
                disabled || draft.extra.length >= schema.extra_lines.max_lines
              }
            >
              <Plus size={13} className="mr-1.5" aria-hidden="true" />
              {t("extra.add")}
            </Button>
          </div>
        </>
      )}
    </fieldset>
  );
}
