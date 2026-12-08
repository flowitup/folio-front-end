/**
 * C3 legal lines (po.md §3; back end S3-BE-3, `e26bc1e`): what the form sends
 * is the API's stored form, whole; blank lines are cleared; a value over its
 * limit is reported, never cut.
 */

import { describe, it, expect } from "vitest";
import {
  characterCount,
  draftFromMentions,
  isDraftChanged,
  lengthErrors,
  mentionsFromDraft,
  orderedFields,
} from "../legal-mentions";
import type { LegalMentionsSchema } from "@/types/companies";

const schema: LegalMentionsSchema = {
  fields: [
    { key: "penalites_retard", name: "Taux des pénalités de retard", label: "Pénalités de retard", prints_on: "facture", max_length: 300, order: 8 },
    { key: "forme_juridique_capital", name: "Forme juridique et capital", label: "", prints_on: "both", max_length: 300, order: 1 },
    { key: "indemnite_recouvrement", name: "Indemnité forfaitaire de recouvrement", label: "Indemnité forfaitaire pour frais de recouvrement", prints_on: "facture", max_length: 300, order: 9 },
  ],
  extra_lines: { key: "extra_lines", max_lines: 5, max_length: 300, prints_on: ["devis", "facture", "both"] },
};

describe("legal mentions helpers", () => {
  it("orders the fields as the registry does", () => {
    expect(orderedFields(schema).map((f) => f.key)).toEqual([
      "forme_juridique_capital",
      "penalites_retard",
      "indemnite_recouvrement",
    ]);
  });

  it("starts every registry field, filled or not, and keeps the free lines", () => {
    const draft = draftFromMentions(schema, {
      penalites_retard: "3 fois le taux légal",
      extra_lines: [{ text: "Membre d'une association agréée", prints_on: "facture" }],
    });
    expect(draft.fields).toEqual({
      forme_juridique_capital: "",
      penalites_retard: "3 fois le taux légal",
      indemnite_recouvrement: "",
    });
    expect(draft.extra).toEqual([{ text: "Membre d'une association agréée", prints_on: "facture" }]);
    expect(draftFromMentions(schema, undefined).extra).toEqual([]);
  });

  it("sends the whole stored form: filled keys trimmed, blank ones and blank free lines left out", () => {
    const sent = mentionsFromDraft(schema, {
      fields: { forme_juridique_capital: "  SARL au capital de 10 000 €  ", penalites_retard: "   ", indemnite_recouvrement: "40 €" },
      extra: [
        { text: "  ", prints_on: "both" },
        { text: " Devis gratuit ", prints_on: "devis" },
      ],
    });
    expect(sent).toEqual({
      forme_juridique_capital: "SARL au capital de 10 000 €",
      indemnite_recouvrement: "40 €",
      extra_lines: [{ text: "Devis gratuit", prints_on: "devis" }],
    });
    // Every line emptied: {} clears them all on the server.
    expect(mentionsFromDraft(schema, { fields: {}, extra: [] })).toEqual({});
  });

  it("counts a change only when what would be sent differs", () => {
    const initial = draftFromMentions(schema, { penalites_retard: "3 fois le taux légal" });
    const spaces = { ...initial, fields: { ...initial.fields, penalites_retard: "3 fois le taux légal  " } };
    expect(isDraftChanged(schema, initial, spaces)).toBe(false);
    const cleared = { ...initial, fields: { ...initial.fields, penalites_retard: "" } };
    expect(isDraftChanged(schema, initial, cleared)).toBe(true);
    const freeLine = { ...initial, extra: [{ text: "Ligne", prints_on: "both" as const }] };
    expect(isDraftChanged(schema, initial, freeLine)).toBe(true);
  });

  it("reports a value over its limit with the limit and the count, as the API counts (code points)", () => {
    const draft = draftFromMentions(schema, {});
    draft.fields.penalites_retard = "x".repeat(301);
    draft.fields.forme_juridique_capital = "é".repeat(300);
    draft.extra = [{ text: "y".repeat(302), prints_on: "both" }];
    expect(lengthErrors(schema, draft)).toEqual({
      penalites_retard: { max: 300, count: 301 },
      "extra_lines.0": { max: 300, count: 302 },
    });
    // An emoji is one character for the API (Python len), two UTF-16 units for JS.
    expect(characterCount("🏗️")).toBe(2);
    expect(characterCount("🏗")).toBe(1);
    expect(characterCount("  ab  ")).toBe(2);
  });
});
