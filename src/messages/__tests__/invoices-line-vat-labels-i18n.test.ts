/**
 * An expense line's unit price is before VAT and its line total includes VAT
 * (the form computes qty × price × (1 + VAT)). The detail, the form and the
 * print view label both columns, in every UI language (J3-016), with the same
 * words as quotes and invoices ("Đơn giá (chưa VAT)" / "Prix unitaire HT").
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

describe("expense line VAT labels", () => {
  for (const [locale, messages] of Object.entries(LOCALES) as [keyof typeof LOCALES, typeof en][]) {
    it(`${locale}: unit price says before VAT, line total says incl. VAT`, () => {
      expect(messages.invoices.unitPrice).toMatch(MARKERS[locale].excl);
      expect(messages.invoices.total).toMatch(MARKERS[locale].incl);
    });

    it(`${locale}: the unit price reads like the quotes & invoices one`, () => {
      expect(messages.invoices.unitPrice).toBe(messages.billing.form.items.unitPrice);
    });

    it(`${locale}: the document total without VAT keeps its own plain label`, () => {
      expect(messages.invoices.totalAmount).not.toMatch(MARKERS[locale].incl);
    });
  }
});
