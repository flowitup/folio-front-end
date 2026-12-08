/**
 * BillingDocumentList, desktop table (J3-010; po.md: numbers on one line, rows
 * of 60 px at most; laid out as the redraw web-billing-lists). Seven columns
 * sized to their content and nothing wraps, in today's order (PO Q8): the
 * number (the issuer under it for several companies), the date, the due or
 * validity date, the recipient with the site under it (the column that takes
 * the room left, cut with "…"), the status, the total and the menu. Between lg
 * and xl the due date goes under the issue date and the cells are narrower.
 * The number and the second lines are 12 px on screen (text-step-1). The widths themselves are
 * checked in the browser at 1024, 1280 and 1440; this pins the classes that
 * hold them.
 */

import { describe, it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import enMessages from "@/messages/en.json";
import { BillingDocumentList } from "../billing-document-list";
import type { BillingDocument, BillingDocumentKind } from "@/types/billing";
import type { MyCompany } from "@/types/companies";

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
  useOptionalProject: () => ({ projects: [{ id: "p1", name: "4 allée des Tilleuls, 94120 Fontenay-sous-Bois" }] }),
}));

const doc = (over: Partial<BillingDocument>) =>
  ({
    id: over.document_number,
    kind: "facture",
    status: "accepted",
    recipient_name: "Les Délices de Montreuil SARL",
    issue_date: "2026-10-01",
    payment_due_date: "2026-10-31",
    validity_until: "2026-10-31",
    project_id: "p1",
    total_ttc: "120.00",
    issuer_legal_name: "Epsilon",
    ...over,
  }) as BillingDocument;

function renderList(kind: BillingDocumentKind, docs?: BillingDocument[]) {
  const list = docs ?? [doc({ document_number: "XDMA-DEV-2026-022", kind })];
  return render(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <BillingDocumentList kind={kind} initialDocuments={list} initialTotal={list.length} />
    </NextIntlClientProvider>,
  );
}

describe.each(["devis", "facture"] as const)("BillingDocumentList (%s) desktop table, J3-010", (kind) => {
  it("has seven columns whose headers stay on one line at every width", () => {
    renderList(kind);
    const head = screen.getByTestId("billing-list-head");
    expect(head.className.split(/\s+/)).toContain("[&>th]:whitespace-nowrap");
    const headers = within(head).getAllByRole("columnheader", { hidden: true });
    expect(headers).toHaveLength(7);
    // Today's column order (PO Q8): number, date, due date, recipient, status, total, menu.
    expect(headers[0].textContent).toBe("Number");
    expect(headers[3].textContent).toBe("Recipient · Project");
  });

  it("keeps the document number, the dates, the status pill and the total on one line", () => {
    renderList(kind);
    const number = screen.getByTestId("billing-row-number");
    expect(number.textContent).toBe("XDMA-DEV-2026-022");
    const row = number.closest("tr")!;
    const cells = within(row).getAllByRole("cell", { hidden: true });
    expect(cells).toHaveLength(7);
    for (const i of [0, 1, 2, 4, 5]) {
      expect(cells[i].className.split(/\s+/)).toContain("whitespace-nowrap");
    }
    expect(screen.getByTestId("billing-row-status").querySelector(".stamp")).not.toBeNull();
  });

  it("puts the site under the recipient, both cut with … and named in full in the tooltip", () => {
    renderList(kind);
    const cell = screen.getByTestId("billing-row-recipient");
    expect(cell.className.split(/\s+/)).toEqual(expect.arrayContaining(["w-full", "max-w-0"]));
    const recipient = within(cell).getByText("Les Délices de Montreuil SARL");
    expect(recipient.className.split(/\s+/)).toContain("truncate");
    expect(recipient.getAttribute("title")).toBe("Les Délices de Montreuil SARL");
    const site = within(cell).getByTestId("billing-row-project");
    expect(site.textContent).toBe("4 allée des Tilleuls, 94120 Fontenay-sous-Bois");
    expect(site.className.split(/\s+/)).toContain("truncate");
    expect(site.getAttribute("title")).toBe("4 allée des Tilleuls, 94120 Fontenay-sous-Bois");
  });

  it("gives a document without a site no second line", () => {
    renderList(kind, [doc({ document_number: "XDMA-DEV-2026-023", kind, project_id: null })]);
    const cell = screen.getByTestId("billing-row-recipient");
    expect(within(cell).queryByTestId("billing-row-project")).toBeNull();
    expect(cell.textContent).toBe("Les Délices de Montreuil SARL");
  });

  it("shows the due or validity date under the issue date below xl, in its own column from xl", () => {
    renderList(kind);
    const own = screen.getByTestId("billing-row-deadline");
    expect(own.textContent).toBe("31/10/2026");
    expect(own.className.split(/\s+/)).toEqual(expect.arrayContaining(["hidden", "xl:table-cell"]));
    const under = screen.getByTestId("billing-row-deadline-under");
    expect(under.textContent).toBe("31/10/2026");
    expect(under.className.split(/\s+/)).toContain("xl:hidden");
    const head = screen.getByTestId("billing-list-head");
    const deadlineWord = kind === "facture" ? "Due" : "Valid until";
    const [dateHeader, ownHeader] = within(head).getAllByRole("columnheader", { hidden: true }).slice(1);
    expect(dateHeader.textContent).toBe(`Date · ${deadlineWord}`);
    expect(ownHeader.className.split(/\s+/)).toEqual(expect.arrayContaining(["hidden", "xl:table-cell"]));
  });

  it("names the menu column for screen readers only and keeps it to the width of its button", () => {
    renderList(kind);
    const head = screen.getByTestId("billing-list-head");
    const headers = within(head).getAllByRole("columnheader", { hidden: true });
    const menu = headers[headers.length - 1];
    expect(within(menu).getByText("Actions").className).toContain("sr-only");
    expect(menu.className.split(/\s+/)).toContain("w-px");
  });

  it("draws the number and the second lines at 12 px on screen (type step 1, not a 12 or 12.5 px code size under the 0.9 zoom)", () => {
    const company = (id: string, legal_name: string) =>
      ({ id, legal_name, is_primary: false, attached_at: "2026-01-01T00:00:00Z", role: "admin" }) as MyCompany;
    render(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <BillingDocumentList
          kind={kind}
          initialDocuments={[doc({ document_number: "XDMA-DEV-2026-024", kind })]}
          initialTotal={1}
          issuerCompanies={[company("a", "Epsilon"), company("b", "Zeta")]}
        />
      </NextIntlClientProvider>,
    );
    for (const id of [
      "billing-row-number",
      "billing-row-issuer",
      "billing-row-project",
      "billing-row-deadline-under",
    ]) {
      const classes = screen.getByTestId(id).className.split(/\s+/);
      expect(classes).toContain("text-step-1");
      expect(classes.filter((c) => c.startsWith("text-["))).toEqual([]);
    }
  });

  it("uses narrower cells below xl and rows of two short lines", () => {
    renderList(kind);
    const table = screen.getByTestId("billing-list-table");
    expect(table.className.split(/\s+/)).toEqual(
      expect.arrayContaining(["[&_td]:px-2.5", "[&_td]:py-3", "[&_th]:px-2.5", "xl:[&_td]:px-4", "xl:[&_th]:px-4"]),
    );
  });
});
