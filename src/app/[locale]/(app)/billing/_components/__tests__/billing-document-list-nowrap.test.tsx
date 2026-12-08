/**
 * BillingDocumentList — from xl (1280 px) the headers, the document number and
 * the status pills stay on one line ("XDMA-FAC-2026-/016" and "ĐÃ CHẤP /
 * NHẬN" broke in two at 1440, D1-029 / J3-010); recipient and project still
 * wrap. Below xl the nine columns do not fit unwrapped, so nothing changes
 * there. The widths themselves are checked in the browser (Playwright, 1440
 * and 1280); this pins the classes that hold them.
 */

import { describe, it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import enMessages from "@/messages/en.json";
import { BillingDocumentList } from "../billing-document-list";
import type { BillingDocument, BillingDocumentKind } from "@/types/billing";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/en/billing/factures",
}));
vi.mock("@/app/[locale]/(app)/billing/_actions/billing-actions", () => ({
  importBillingDocumentAction: vi.fn(),
  deleteBillingDocumentAction: vi.fn(),
  convertDevisToFactureAction: vi.fn(),
}));
vi.mock("@/context/ProjectContext", () => ({
  useOptionalProject: () => ({ projects: [] }),
}));

const doc = (over: Partial<BillingDocument>) =>
  ({
    id: over.document_number,
    kind: "facture",
    status: "accepted",
    recipient_name: "Les Délices de Montreuil SARL",
    issue_date: "2026-10-01",
    payment_due_date: null,
    validity_until: null,
    project_id: null,
    total_ttc: "120.00",
    issuer_legal_name: "Epsilon",
    ...over,
  }) as BillingDocument;

function renderList(kind: BillingDocumentKind) {
  return render(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <BillingDocumentList
        kind={kind}
        initialDocuments={[doc({ document_number: "XDMA-DEV-2026-022", kind })]}
        initialTotal={1}
      />
    </NextIntlClientProvider>,
  );
}

describe.each(["devis", "facture"] as const)("BillingDocumentList (%s) one-line cells from xl", (kind) => {
  it("keeps every header on one line from xl", () => {
    renderList(kind);
    const head = screen.getByTestId("billing-list-head");
    expect(head.className).toContain("xl:[&>th]:whitespace-nowrap");
    // Not below xl: the nine columns need the wrapping there.
    expect(head.className.split(/\s+/)).not.toContain("whitespace-nowrap");
    expect(within(head).getAllByRole("columnheader").length).toBeGreaterThanOrEqual(8);
  });

  it("keeps the document number and the status pill on one line from xl", () => {
    renderList(kind);
    const number = screen.getByTestId("billing-row-number");
    expect(number.textContent).toBe("XDMA-DEV-2026-022");
    expect(number.className).toContain("xl:whitespace-nowrap");
    const status = screen.getByTestId("billing-row-status");
    expect(status.querySelector(".stamp")).not.toBeNull();
    expect(status.className).toContain("xl:whitespace-nowrap");
  });

  it("lets the recipient wrap", () => {
    renderList(kind);
    const row = screen.getByTestId("billing-row-number").closest("tr")!;
    const recipient = within(row).getByText("Les Délices de Montreuil SARL");
    expect(recipient.className).not.toContain("whitespace-nowrap");
  });
});
