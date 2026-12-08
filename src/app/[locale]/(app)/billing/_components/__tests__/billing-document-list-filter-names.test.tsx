/**
 * BillingDocumentList — the list filters are comboboxes, which take no
 * accessible name from the value they show: each one is named, so a screen
 * reader announces what it filters (J1-015, axe "button-name").
 */

import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import enMessages from "@/messages/en.json";
import { BillingDocumentList } from "../billing-document-list";
import type { BillingDocument } from "@/types/billing";
import type { MyCompany } from "@/types/companies";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/en/billing/devis",
}));
vi.mock("@/app/[locale]/(app)/billing/_actions/billing-actions", () => ({
  importBillingDocumentAction: vi.fn(),
  deleteBillingDocumentAction: vi.fn(),
  convertDevisToFactureAction: vi.fn(),
}));

const company = (id: string, legal_name: string) =>
  ({ id, legal_name, is_primary: false, attached_at: "2026-01-01T00:00:00Z", role: "admin" }) as MyCompany;
const doc = {
  id: "d1",
  kind: "devis",
  document_number: "DEV-2026-001",
  status: "draft",
  recipient_name: "Client",
  issue_date: "2026-03-14",
  total_ttc: "120.00",
  issuer_legal_name: "Epsilon",
} as BillingDocument;

function renderList(companies: MyCompany[]) {
  return render(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <BillingDocumentList kind="devis" initialDocuments={[doc]} initialTotal={1} issuerCompanies={companies} />
    </NextIntlClientProvider>,
  );
}

describe("BillingDocumentList filter names", () => {
  it("names the status filter after the column it filters", () => {
    renderList([company("a", "Epsilon")]);
    expect(screen.getByRole("combobox", { name: enMessages.billing.list.columns.status })).toBeInTheDocument();
  });

  it("names every combobox when the company filter is there too", () => {
    renderList([company("a", "Epsilon"), company("b", "Zeta")]);
    const boxes = screen.getAllByRole("combobox");
    expect(boxes).toHaveLength(2);
    for (const box of boxes) expect(box).toHaveAccessibleName();
    expect(screen.getByRole("combobox", { name: enMessages.billing.list.companyFilter })).toBeInTheDocument();
  });
});
