/**
 * CompanyPickerSelect — with two or more companies the issuer picker is a
 * combobox, which takes no accessible name from the company it shows. It is
 * named after the "Issued from" label beside it (J1-015, axe "button-name").
 */

import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import enMessages from "@/messages/en.json";
import { CompanyPickerSelect } from "../company-picker-select";
import type { MyCompany } from "@/types/companies";

const company = (id: string, legal_name: string, is_primary = false) =>
  ({ id, legal_name, is_primary, attached_at: "2026-01-01T00:00:00Z", role: "admin" }) as MyCompany;

function renderPicker(companies: MyCompany[]) {
  return render(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <CompanyPickerSelect kind="devis" attachedCompanies={companies} value="a" onChange={vi.fn()} />
    </NextIntlClientProvider>,
  );
}

describe("CompanyPickerSelect accessible name", () => {
  it("names the issuer combobox after its label", () => {
    renderPicker([company("a", "Epsilon", true), company("b", "Zeta")]);
    expect(screen.getByRole("combobox", { name: enMessages.companies.picker.label })).toBeInTheDocument();
  });

  it("shows no combobox for a single company", () => {
    renderPicker([company("a", "Epsilon", true)]);
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  });
});
