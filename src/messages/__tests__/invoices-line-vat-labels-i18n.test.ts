/**
 * An expense line's unit price is before VAT and its line total includes VAT
 * (the form computes qty × price × (1 + VAT)). Where a VAT column is shown (the
 * form always; the detail and the print view when a line has VAT) the two
 * columns say so, in every UI language (J3-016), with the same words as quotes
 * and invoices ("Đơn giá (chưa VAT)" / "Prix unitaire HT"). A document without
 * VAT, such as a wage row, keeps the plain words (review W-1).
 */

import { describe, it, expect } from "vitest";
import en from "../en.json";
import fr from "../fr.json";
import vi from "../vi.json";

const LOCALES = { en, fr, vi } as const;

const MARKERS: Record<keyof typeof LOCALES, { excl: RegExp; incl: RegExp }> = {
  vi: { excl: /\(chưa VAT\)$/, incl: /\(gồm VAT\)$/ },
  fr: { excl: / HT$/, incl: / TTC$/ },
  en: { excl: /\(excl\. VAT\)$/, incl: /\(incl\. VAT\)$/ },
};

/** Words that would claim a VAT basis on a document that has none. */
const VAT_WORDS = /VAT|TVA|\bHT\b|\bTTC\b|thuế/i;

describe("expense line VAT labels", () => {
  for (const [locale, messages] of Object.entries(LOCALES) as [keyof typeof LOCALES, typeof en][]) {
    it(`${locale}: beside a VAT column, unit price says before VAT and line total says incl. VAT`, () => {
      expect(messages.invoices.unitPriceExclVat).toMatch(MARKERS[locale].excl);
      expect(messages.invoices.totalInclVat).toMatch(MARKERS[locale].incl);
    });

    it(`${locale}: the unit price before VAT reads like the quotes & invoices one`, () => {
      expect(messages.invoices.unitPriceExclVat).toBe(messages.billing.form.items.unitPrice);
    });

    it(`${locale}: without VAT the columns and the document total keep plain words`, () => {
      expect(messages.invoices.unitPrice).not.toMatch(VAT_WORDS);
      expect(messages.invoices.total).not.toMatch(VAT_WORDS);
      expect(messages.invoices.totalAmount).not.toMatch(VAT_WORDS);
    });
  }

  it("plain labels are the words the expense screens had before the VAT suffix", () => {
    expect([vi.invoices.unitPrice, vi.invoices.total]).toEqual(["Đơn giá", "Thành tiền"]);
    expect([fr.invoices.unitPrice, fr.invoices.total]).toEqual(["Prix unitaire", "Total"]);
    expect([en.invoices.unitPrice, en.invoices.total]).toEqual(["Unit price", "Total"]);
  });
});
