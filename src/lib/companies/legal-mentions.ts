/**
 * C3 (owner card 3 = A; po.md §3; back end S3-BE-3): the company's legal lines,
 * printed on its NEW quotes and invoices. Pure helpers for the form in
 * Settings › Company (`company-legal-mentions-section.tsx`).
 *
 * The form is drawn from the API's registry (`legal_mentions_schema`, GET
 * /companies/<id>): one text field per key, in `order`, then up to
 * `extra_lines.max_lines` free lines, each printed on quotes, invoices or both.
 * What is sent is the whole stored form (PUT replaces every line): the filled
 * keys, trimmed, and the filled free lines; a blank value clears its line.
 */

import type {
  LegalMentionExtraLine,
  LegalMentionPrintsOn,
  LegalMentions,
  LegalMentionsSchema,
  LegalMentionsSchemaField,
} from "@/types/companies";

/** What the inputs hold: one value per registry key, and the free lines as typed. */
export interface LegalMentionsDraft {
  fields: Record<string, string>;
  extra: LegalMentionExtraLine[];
}

/** A value over its limit: the limit and how many characters it holds. */
export interface LegalMentionLengthError {
  max: number;
  count: number;
}

/** The registry's fields in the order they print (po.md §3.2). */
export function orderedFields(
  schema: LegalMentionsSchema,
): LegalMentionsSchemaField[] {
  return [...schema.fields].sort((a, b) => a.order - b.order);
}

/**
 * Characters as the API counts them (Python `len`, code points), so a value the
 * form lets through is never refused for its length.
 */
export function characterCount(text: string): number {
  return [...text.trim()].length;
}

/** The inputs' starting values, from the company's stored lines. */
export function draftFromMentions(
  schema: LegalMentionsSchema,
  mentions: LegalMentions | null | undefined,
): LegalMentionsDraft {
  const fields: Record<string, string> = {};
  for (const field of orderedFields(schema)) {
    const value = mentions?.[field.key];
    fields[field.key] = typeof value === "string" ? value : "";
  }
  const extra = Array.isArray(mentions?.extra_lines)
    ? mentions.extra_lines.map((line) => ({
        text: typeof line?.text === "string" ? line.text : "",
        prints_on: isPrintsOn(line?.prints_on) ? line.prints_on : "both",
      }))
    : [];
  return { fields, extra };
}

function isPrintsOn(value: unknown): value is LegalMentionPrintsOn {
  return value === "devis" || value === "facture" || value === "both";
}

/**
 * The PUT body's `legal_mentions`: every filled key (trimmed) in registry order,
 * then `extra_lines` when one is filled. Blank values are left out, so `{}`
 * clears every line, as the API stores it.
 */
export function mentionsFromDraft(
  schema: LegalMentionsSchema,
  draft: LegalMentionsDraft,
): LegalMentions {
  const result: LegalMentions = {};
  for (const field of orderedFields(schema)) {
    const text = (draft.fields[field.key] ?? "").trim();
    if (text) result[field.key] = text;
  }
  const extra = draft.extra
    .map((line) => ({ text: line.text.trim(), prints_on: line.prints_on }))
    .filter((line) => line.text !== "");
  if (extra.length > 0) result.extra_lines = extra;
  return result;
}

/** True when the lines to send differ from the stored ones (whitespace alone is no change). */
export function isDraftChanged(
  schema: LegalMentionsSchema,
  initial: LegalMentionsDraft,
  current: LegalMentionsDraft,
): boolean {
  return (
    JSON.stringify(mentionsFromDraft(schema, initial)) !==
    JSON.stringify(mentionsFromDraft(schema, current))
  );
}

/** Id of a free line's error in `lengthErrors` ("extra_lines.<index>"). */
export function extraLineId(index: number): string {
  return `extra_lines.${index}`;
}

/**
 * The values over their limit (po.md §3.3: a too-long value says so and is never
 * cut silently), keyed by registry key or `extra_lines.<index>`.
 */
export function lengthErrors(
  schema: LegalMentionsSchema,
  draft: LegalMentionsDraft,
): Record<string, LegalMentionLengthError> {
  const errors: Record<string, LegalMentionLengthError> = {};
  for (const field of orderedFields(schema)) {
    const count = characterCount(draft.fields[field.key] ?? "");
    if (count > field.max_length)
      errors[field.key] = { max: field.max_length, count };
  }
  draft.extra.forEach((line, index) => {
    const count = characterCount(line.text);
    if (count > schema.extra_lines.max_length) {
      errors[extraLineId(index)] = {
        max: schema.extra_lines.max_length,
        count,
      };
    }
  });
  return errors;
}
