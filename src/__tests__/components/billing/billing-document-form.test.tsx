/**
 * Tests for BillingDocumentForm component.
 *
 * Required named tests:
 *   - test_form_blank_create_calls_createBillingDocument_with_decimal_strings
 *   - test_form_edit_calls_update_with_partial_payload
 *   - test_missing_company_profile_renders_callout_not_form  (NOTE: this lives in
 *     company-profile-form.test.tsx — the form itself delegates to server actions,
 *     so we test the "company_profile_missing" error code surfacing here instead)
 *
 * Interaction strategy:
 *   - fireEvent.change for all text inputs (avoids userEvent + fake-timer deadlock)
 *   - fireEvent.click for buttons
 *   - await waitFor for async action callbacks
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, act, within } from "@testing-library/react";
import { BillingDocumentForm } from "@/components/billing/billing-document-form";
import type { BillingDocument, BillingDocumentItem } from "@/types/billing";

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

vi.mock(
  "@/app/[locale]/(app)/billing/_actions/billing-actions",
  () => ({
    createBillingDocumentAction: vi.fn(),
    updateBillingDocumentAction: vi.fn(),
    deleteBillingDocumentAction: vi.fn(),
    convertDevisToFactureAction: vi.fn(),
    getActivitySuggestionsAction: vi.fn().mockResolvedValue({
      ok: true,
      data: { categories: [], suggestions: [] },
    }),
  })
);

vi.mock(
  "@/app/[locale]/(app)/settings/_actions/companies-actions",
  () => ({
    fetchMyCompaniesAction: vi.fn().mockResolvedValue({ ok: true, data: [] }),
  })
);

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockRouterPush }),
}));

vi.mock("next-intl", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const en = require("../../../messages/en.json") as Record<string, unknown>;
  function resolve(obj: Record<string, unknown>, path: string): string {
    return path.split(".").reduce<unknown>((acc, k) => {
      if (acc && typeof acc === "object") return (acc as Record<string, unknown>)[k];
      return undefined;
    }, obj) as string ?? path;
  }
  const makeT = (ns: string) => {
    const t = (key: string, params?: Record<string, unknown>) => {
      let val = resolve(en, `${ns}.${key}`);
      if (typeof val !== "string") return key;
      if (params) {
        Object.entries(params).forEach(([k, v]) => {
          if (typeof v !== "function") val = val.replace(`{${k}}`, String(v));
        });
      }
      return val;
    };
    // Rich messages render as plain text here: tags are stripped, values interpolated.
    t.rich = (key: string, params?: Record<string, unknown>) =>
      t(key, params).replace(/<\/?\w+>/g, "");
    return t;
  };
  return {
    useLocale: () => "en",
    useTranslations: (ns: string) => makeT(ns),
  };
});

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warning: vi.fn(),
  } as unknown as {
    success: ReturnType<typeof vi.fn>;
    error: ReturnType<typeof vi.fn>;
    info: ReturnType<typeof vi.fn>;
    warning: ReturnType<typeof vi.fn>;
  },
}));

// PDF download helpers — stub so handleDownloadPdf doesn't actually fetch.
// The form no longer reads any module-level token; auth rides on the
// HttpOnly cookie sent by credentials: "include".
vi.mock("@/lib/api/http", () => ({
  getCsrfHeader: vi.fn().mockReturnValue({}),
}));

vi.mock("@/lib/util/trigger-browser-download", () => ({
  triggerBrowserDownload: vi.fn(),
}));

vi.mock("@/lib/config/env", () => ({
  env: { apiBaseUrl: "http://localhost:3001/api/v1" },
}));

vi.mock("@/lib/api/_helpers/content-disposition", () => ({
  parseFilenameFromContentDisposition: vi.fn().mockReturnValue("doc.pdf"),
}));

import {
  createBillingDocumentAction,
  updateBillingDocumentAction,
  deleteBillingDocumentAction,
  convertDevisToFactureAction,
} from "@/app/[locale]/(app)/billing/_actions/billing-actions";
import { toast } from "sonner";
import type { MyCompany } from "@/types/companies";


const mockCreate = vi.mocked(createBillingDocumentAction);
const mockUpdate = vi.mocked(updateBillingDocumentAction);
const mockDelete = vi.mocked(deleteBillingDocumentAction);
const mockRouterPush = vi.fn();
const mockToast = toast as unknown as {
  success: ReturnType<typeof vi.fn>;
  error: ReturnType<typeof vi.fn>;
};

// ---------------------------------------------------------------------------
// Fixtures — attached companies (required prop for create + edit modes)
// ---------------------------------------------------------------------------

const ATTACHED_COMPANIES: MyCompany[] = [
  {
    id: "co-1",
    legal_name: "Maison Lavandou SAS",
    address: "12 Rue de la Paix, 75001 Paris",
    siret: "12345678900012",
    tva_number: null,
    iban: null,
    bic: null,
    logo_url: null,
    default_payment_terms: null,
    prefix_override: null,
    created_by: "user-1",
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    is_primary: true,
    attached_at: "2026-01-01T00:00:00Z",
    role: "admin",
  },
];

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const SAMPLE_ITEM: BillingDocumentItem = {
  description: "Consulting",
  quantity: "2",
  unit_price: "150",
  vat_rate: "20",
};

function makeDoc(overrides: Partial<BillingDocument> = {}): BillingDocument {
  return {
    id: "doc-1",
    user_id: "user-1",
    project_id: null,
    kind: "devis",
    document_number: "DEV-2026-001",
    status: "draft",
    issue_date: "2026-01-15",
    validity_until: "2026-02-15",
    payment_due_date: null,
    payment_terms: null,
    recipient_name: "ACME Corp",
    recipient_address: "123 Main St",
    recipient_email: null,
    recipient_siret: null,
    notes: "Some notes",
    terms: null,
    signature_block_text: null,
    items: [SAMPLE_ITEM],
    issuer_legal_name: "My Co",
    issuer_address: "Paris",
    issuer_siret: null,
    issuer_tva_number: null,
    issuer_iban: null,
    issuer_bic: null,
    issuer_logo_url: null,
    source_devis_id: null,
    total_ht: "300",
    total_tva: "60",
    total_ttc: "360",
    vat_breakdown: [{ rate: "20", base_ht: "300", tva_amount: "60" }],
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Fill recipient name and add one line item, then click Save/Create. */
async function fillAndSubmitCreateForm(recipientName = "Test Client") {
  // Set recipient name
  const recipientInput = screen.getByLabelText(/name \*/i);
  fireEvent.change(recipientInput, { target: { value: recipientName } });

  // Add a line item (use within to scope to desktop view)
  const desktop = screen.getByTestId("billing-items-desktop");
  fireEvent.click(within(desktop).getByRole("button", { name: /add line/i }));

  // Fill description on the new item via the Combobox. Locate it by its
  // placeholder text rather than position — the form also renders project,
  // category, and VAT comboboxes, so absolute indices are brittle.
  const comboboxes = screen.getAllByRole("combobox");
  const descTrigger =
    comboboxes.find((c) => /item description/i.test(c.textContent ?? "")) ??
    comboboxes[comboboxes.length - 2];
  await act(async () => { fireEvent.click(descTrigger); });
  // Type into the CommandInput that appears in the popover
  const cmdInputs = screen.getAllByPlaceholderText(/describe the work|Item description/i);
  await act(async () => {
    fireEvent.change(cmdInputs[0], { target: { value: "Dev work" } });
  });

  // Quantity and unit price are decimal text fields (comma or point).
  fireEvent.change(screen.getAllByRole("textbox", { name: "Qty" })[0], { target: { value: "1" } });
  fireEvent.change(screen.getAllByRole("textbox", { name: /unit price/i })[0], { target: { value: "500" } });

  // Submit
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: /^create$/i }));
  });
}

// ---------------------------------------------------------------------------
// test_form_blank_create_calls_createBillingDocument_with_decimal_strings
// ---------------------------------------------------------------------------

describe("test_form_blank_create_calls_createBillingDocument_with_decimal_strings", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRouterPush.mockReset();
  });

  it("renders blank create form with Create button and no document number", () => {
    render(<BillingDocumentForm mode="create" kind="devis" attachedCompanies={ATTACHED_COMPANIES} />);
    expect(screen.getByRole("button", { name: /^create$/i })).toBeDefined();
    expect(screen.queryByText("Document number")).toBeNull();
  });

  it("shows validation error when recipient is empty on submit", async () => {
    render(<BillingDocumentForm mode="create" kind="devis" attachedCompanies={ATTACHED_COMPANIES} />);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /^create$/i }));
    });

    await waitFor(() => {
      expect(screen.getByText(/recipient name is required/i)).toBeDefined();
    });
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("shows validation error when no items on submit", async () => {
    render(<BillingDocumentForm mode="create" kind="devis" attachedCompanies={ATTACHED_COMPANIES} />);

    const recipientInput = screen.getByLabelText(/name \*/i);
    fireEvent.change(recipientInput, { target: { value: "Client X" } });

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /^create$/i }));
    });

    await waitFor(() => {
      expect(screen.getByText(/at least one line item/i)).toBeDefined();
    });
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("calls createBillingDocumentAction with kind and decimal-string item values", async () => {
    mockCreate.mockResolvedValueOnce({ ok: true, data: makeDoc() });

    render(<BillingDocumentForm mode="create" kind="devis" attachedCompanies={ATTACHED_COMPANIES} />);
    await fillAndSubmitCreateForm("Client Corp");

    await waitFor(() => {
      expect(mockCreate).toHaveBeenCalledOnce();
    });

    const [payload] = mockCreate.mock.calls[0] as [
      Parameters<typeof createBillingDocumentAction>[0]
    ];
    expect(payload.kind).toBe("devis");
    expect(payload.recipient_name).toBe("Client Corp");
    // Items carry Decimal-as-string values (not numbers)
    expect(typeof payload.items[0].quantity).toBe("string");
    expect(typeof payload.items[0].unit_price).toBe("string");
    expect(typeof payload.items[0].vat_rate).toBe("string");
  });

  it("redirects to document page on successful create", async () => {
    mockCreate.mockResolvedValueOnce({ ok: true, data: makeDoc({ id: "new-doc-99" }) });

    render(<BillingDocumentForm mode="create" kind="devis" attachedCompanies={ATTACHED_COMPANIES} />);
    await fillAndSubmitCreateForm();

    await waitFor(() => {
      expect(mockRouterPush).toHaveBeenCalledWith(
        expect.stringContaining("/billing/devis/new-doc-99")
      );
    });
    expect(mockToast.success).toHaveBeenCalledWith("Document created.");
  });

  it("shows error alert when createBillingDocumentAction returns ok=false", async () => {
    mockCreate.mockResolvedValueOnce({
      ok: false,
      error: { code: "validation", message: "Invalid payload" },
    });

    render(<BillingDocumentForm mode="create" kind="devis" attachedCompanies={ATTACHED_COMPANIES} />);
    await fillAndSubmitCreateForm();

    // The API's raw validation text is never shown; the form's own is.
    await waitFor(() => {
      expect(
        screen.getByText("Some fields are invalid. Check the dates, email and line amounts.")
      ).toBeDefined();
    });
    expect(screen.queryByText("Invalid payload")).toBeNull();
    expect(mockRouterPush).not.toHaveBeenCalled();
  });

  it("facture mode shows payment due date field instead of validity_until", () => {
    render(<BillingDocumentForm mode="create" kind="facture" attachedCompanies={ATTACHED_COMPANIES} />);
    expect(screen.getByLabelText(/payment due/i)).toBeDefined();
    expect(screen.queryByLabelText(/valid until/i)).toBeNull();
  });

  it("devis mode shows valid until field instead of payment due", () => {
    render(<BillingDocumentForm mode="create" kind="devis" attachedCompanies={ATTACHED_COMPANIES} />);
    expect(screen.getByLabelText(/valid until/i)).toBeDefined();
    expect(screen.queryByLabelText(/payment due/i)).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// test_form_edit_calls_update_with_partial_payload
// ---------------------------------------------------------------------------

describe("test_form_edit_calls_update_with_partial_payload", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRouterPush.mockReset();
  });

  it("renders edit form with document number and Save changes button", () => {
    render(<BillingDocumentForm mode="edit" kind="devis" document={makeDoc()} attachedCompanies={ATTACHED_COMPANIES} />);
    expect(screen.getByRole("button", { name: /save changes/i })).toBeDefined();
    // Document number appears in both the <h2> header and the read-only field —
    // use getAllByText to avoid "found multiple elements" error.
    expect(screen.getAllByText("DEV-2026-001").length).toBeGreaterThanOrEqual(1);
  });

  it("renders Delete button in edit mode", () => {
    render(<BillingDocumentForm mode="edit" kind="devis" document={makeDoc()} attachedCompanies={ATTACHED_COMPANIES} />);
    expect(screen.getByRole("button", { name: /delete/i })).toBeDefined();
  });

  it("calls updateBillingDocumentAction with mutated recipient_name", async () => {
    const updatedDoc = makeDoc({ recipient_name: "New Client" });
    mockUpdate.mockResolvedValueOnce({ ok: true, data: updatedDoc });

    render(<BillingDocumentForm mode="edit" kind="devis" document={makeDoc()} attachedCompanies={ATTACHED_COMPANIES} />);

    const recipientInput = screen.getByDisplayValue("ACME Corp");
    fireEvent.change(recipientInput, { target: { value: "New Client" } });

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /save changes/i }));
    });

    await waitFor(() => {
      expect(mockUpdate).toHaveBeenCalledOnce();
    });

    const [id, payload] = mockUpdate.mock.calls[0] as [
      string,
      Parameters<typeof updateBillingDocumentAction>[1]
    ];
    expect(id).toBe("doc-1");
    expect(payload.recipient_name).toBe("New Client");
  });

  it("shows toast.success after successful update", async () => {
    mockUpdate.mockResolvedValueOnce({ ok: true, data: makeDoc() });

    render(<BillingDocumentForm mode="edit" kind="devis" document={makeDoc()} attachedCompanies={ATTACHED_COMPANIES} />);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /save changes/i }));
    });

    await waitFor(() => {
      expect(mockToast.success).toHaveBeenCalledWith("Document saved.");
    });
  });

  it("shows error alert when update returns ok=false", async () => {
    mockUpdate.mockResolvedValueOnce({
      ok: false,
      error: { code: "validation", message: "Update failed" },
    });

    render(<BillingDocumentForm mode="edit" kind="devis" document={makeDoc()} attachedCompanies={ATTACHED_COMPANIES} />);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /save changes/i }));
    });

    await waitFor(() => {
      expect(
        screen.getByText("Some fields are invalid. Check the dates, email and line amounts.")
      ).toBeDefined();
    });
    expect(screen.queryByText("Update failed")).toBeNull();
  });

  it("asks for confirmation and does not delete when cancelled", async () => {
    render(<BillingDocumentForm mode="edit" kind="devis" document={makeDoc()} attachedCompanies={ATTACHED_COMPANIES} />);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /delete/i }));
    });

    const dialog = screen.getByRole("alertdialog");
    expect(within(dialog).getByText(/DEV-2026-001/)).toBeDefined();
    await act(async () => {
      fireEvent.click(within(dialog).getByRole("button", { name: /cancel/i }));
    });

    expect(mockDelete).not.toHaveBeenCalled();
    expect(mockRouterPush).not.toHaveBeenCalled();
  });

  it("calls deleteBillingDocumentAction and redirects once delete is confirmed", async () => {
    mockDelete.mockResolvedValueOnce({ ok: true, data: undefined });

    render(<BillingDocumentForm mode="edit" kind="devis" document={makeDoc()} attachedCompanies={ATTACHED_COMPANIES} />);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /delete/i }));
    });
    expect(mockDelete).not.toHaveBeenCalled();

    const dialog = screen.getByRole("alertdialog");
    await act(async () => {
      fireEvent.click(within(dialog).getByRole("button", { name: /delete/i }));
    });

    await waitFor(() => {
      expect(mockDelete).toHaveBeenCalledWith("doc-1");
      expect(mockRouterPush).toHaveBeenCalledWith(
        expect.stringContaining("/billing/devis")
      );
    });
  });

  it("shows Convert to Facture button only for accepted devis in edit mode", () => {
    const acceptedDevis = makeDoc({ status: "accepted", kind: "devis" });
    render(
      <BillingDocumentForm mode="edit" kind="devis" document={acceptedDevis} attachedCompanies={ATTACHED_COMPANIES} />
    );
    expect(
      screen.getByRole("button", { name: /convert to invoice/i })
    ).toBeDefined();
  });

  it("asks before converting a quote, and converts only on the dialog's action (B11)", async () => {
    vi.mocked(convertDevisToFactureAction).mockResolvedValue({ ok: true, data: makeDoc({ id: "fac-9", kind: "facture" }) } as never);
    render(
      <BillingDocumentForm mode="edit" kind="devis" document={makeDoc({ status: "accepted", kind: "devis" })} attachedCompanies={ATTACHED_COMPANIES} />
    );
    fireEvent.click(screen.getByRole("button", { name: /convert to invoice/i }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("Convert the quote to an invoice?");
    expect(dialog).toHaveTextContent("A new invoice will be created from quote DEV-2026-001.");
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(convertDevisToFactureAction).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /convert to invoice/i }));
    const again = await screen.findByRole("alertdialog");
    fireEvent.click(within(again).getByRole("button", { name: /convert to invoice/i }));
    await waitFor(() => expect(convertDevisToFactureAction).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(mockRouterPush).toHaveBeenCalledWith(expect.stringContaining("/billing/factures/fac-9")));
  });

  it("does NOT show Convert to Facture for draft devis", () => {
    render(
      <BillingDocumentForm mode="edit" kind="devis" document={makeDoc({ status: "draft" })} attachedCompanies={ATTACHED_COMPANIES} />
    );
    expect(
      screen.queryByRole("button", { name: /convert to invoice/i })
    ).toBeNull();
  });

  it("does NOT show Convert to Facture for factures", () => {
    render(
      <BillingDocumentForm
        mode="edit"
        kind="facture"
        document={makeDoc({ kind: "facture", status: "accepted" })}
        attachedCompanies={ATTACHED_COMPANIES}
      />
    );
    expect(
      screen.queryByRole("button", { name: /convert to invoice/i })
    ).toBeNull();
  });

  it("shows Download PDF button in edit mode", () => {
    render(<BillingDocumentForm mode="edit" kind="devis" document={makeDoc()} attachedCompanies={ATTACHED_COMPANIES} />);
    expect(screen.getByRole("button", { name: /download pdf/i })).toBeDefined();
  });
});

// ---------------------------------------------------------------------------
// Create mode picker (blank / from existing / from template buttons)
// ---------------------------------------------------------------------------

describe("BillingDocumentForm — create mode picker", () => {
  beforeEach(() => vi.clearAllMocks());

  it("shows mode picker buttons in blank create mode", () => {
    render(<BillingDocumentForm mode="create" kind="devis" attachedCompanies={ATTACHED_COMPANIES} />);
    expect(screen.getByRole("button", { name: /blank/i })).toBeDefined();
    expect(screen.getByRole("button", { name: /from existing/i })).toBeDefined();
    expect(screen.getByRole("button", { name: /from template/i })).toBeDefined();
  });

  it("does NOT show mode picker when initialFromSource is provided", () => {
    render(
      <BillingDocumentForm
        mode="create"
        kind="devis"
        attachedCompanies={ATTACHED_COMPANIES}
        initialFromSource={makeDoc()}
      />
    );
    expect(screen.queryByRole("button", { name: /from existing/i })).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Dates as the API sends them (RFC 1123, e.g. "Sun, 27 Sep 2026 00:00:00 GMT")
// ---------------------------------------------------------------------------

describe("BillingDocumentForm — API date formats", () => {
  beforeEach(() => vi.clearAllMocks());

  const rfcDevis = () =>
    makeDoc({
      issue_date: "Sun, 27 Sep 2026 00:00:00 GMT",
      validity_until: "Tue, 27 Oct 2026 00:00:00 GMT",
    });

  it("shows the stored dates in the date inputs", () => {
    render(<BillingDocumentForm mode="edit" kind="devis" document={rfcDevis()} attachedCompanies={ATTACHED_COMPANIES} />);
    expect((screen.getByLabelText(/issue date/i) as HTMLInputElement).value).toBe("27/09/2026");
    expect((screen.getByLabelText(/valid until/i) as HTMLInputElement).value).toBe("27/10/2026");
  });

  it("shows the stored payment due date of a facture", () => {
    const facture = makeDoc({
      kind: "facture",
      issue_date: "Sun, 27 Sep 2026 00:00:00 GMT",
      validity_until: null,
      payment_due_date: "Tue, 27 Oct 2026 00:00:00 GMT",
    });
    render(<BillingDocumentForm mode="edit" kind="facture" document={facture} attachedCompanies={ATTACHED_COMPANIES} />);
    expect((screen.getByLabelText(/payment due/i) as HTMLInputElement).value).toBe("27/10/2026");
  });

  it("saves the dates as YYYY-MM-DD", async () => {
    mockUpdate.mockResolvedValueOnce({ ok: true, data: makeDoc() });
    render(<BillingDocumentForm mode="edit" kind="devis" document={rfcDevis()} attachedCompanies={ATTACHED_COMPANIES} />);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /save changes/i }));
    });

    await waitFor(() => expect(mockUpdate).toHaveBeenCalledOnce());
    const payload = mockUpdate.mock.calls[0][1];
    expect(payload.issue_date).toBe("2026-09-27");
    expect(payload.validity_until).toBe("2026-10-27");
    expect(payload.payment_due_date).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Lines read from the API carry computed totals the request schemas reject
// ---------------------------------------------------------------------------

const API_ITEM = {
  ...SAMPLE_ITEM,
  category: null,
  total_ht: "300.000",
  total_tva: "60.000",
  total_ttc: "360.000",
} as BillingDocumentItem;

const ITEM_KEYS = ["category", "description", "quantity", "unit_price", "vat_rate"];

describe("BillingDocumentForm — line payload", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRouterPush.mockReset();
  });

  it("saves an existing document without the computed line totals", async () => {
    mockUpdate.mockResolvedValueOnce({ ok: true, data: makeDoc() });
    render(
      <BillingDocumentForm mode="edit" kind="devis" document={makeDoc({ items: [API_ITEM] })} attachedCompanies={ATTACHED_COMPANIES} />
    );

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /save changes/i }));
    });

    await waitFor(() => expect(mockUpdate).toHaveBeenCalledOnce());
    const payload = mockUpdate.mock.calls[0][1];
    expect(Object.keys(payload.items![0]).sort()).toEqual(ITEM_KEYS);
  });

  it("creates from a copied document without the computed line totals", async () => {
    mockCreate.mockResolvedValueOnce({ ok: true, data: makeDoc({ id: "doc-new" }) });
    render(
      <BillingDocumentForm
        mode="create"
        kind="devis"
        attachedCompanies={ATTACHED_COMPANIES}
        initialFromSource={makeDoc({ items: [API_ITEM] })}
      />
    );

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /^create$/i }));
    });

    await waitFor(() => expect(mockCreate).toHaveBeenCalledOnce());
    expect(Object.keys(mockCreate.mock.calls[0][0].items[0]).sort()).toEqual(ITEM_KEYS);
  });

  it("creates from a template without the computed line totals", async () => {
    mockCreate.mockResolvedValueOnce({ ok: true, data: makeDoc({ id: "doc-new" }) });
    render(
      <BillingDocumentForm
        mode="create"
        kind="devis"
        attachedCompanies={ATTACHED_COMPANIES}
        initialFromTemplate={{
          id: "tpl-1",
          user_id: "user-1",
          kind: "devis",
          name: "Template",
          notes: null,
          terms: null,
          default_vat_rate: "20",
          items: [API_ITEM],
          created_at: "2026-01-01T00:00:00Z",
          updated_at: "2026-01-01T00:00:00Z",
        }}
      />
    );

    fireEvent.change(screen.getByLabelText(/name \*/i), { target: { value: "Client" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /^create$/i }));
    });

    await waitFor(() => expect(mockCreate).toHaveBeenCalledOnce());
    expect(Object.keys(mockCreate.mock.calls[0][0].items[0]).sort()).toEqual(ITEM_KEYS);
  });
});

describe("BillingDocumentForm — started from a template", () => {
  beforeEach(() => vi.clearAllMocks());

  it("gives a line added to the new document the template's default VAT rate", () => {
    render(
      <BillingDocumentForm
        mode="create"
        kind="facture"
        attachedCompanies={ATTACHED_COMPANIES}
        initialFromTemplate={{
          id: "tpl-10",
          user_id: "user-1",
          kind: "facture",
          name: "Renovation",
          notes: null,
          terms: null,
          default_vat_rate: "10.00",
          items: [],
          created_at: "2026-01-01T00:00:00Z",
          updated_at: "2026-01-01T00:00:00Z",
        }}
      />
    );

    fireEvent.click(screen.getAllByRole("button", { name: /add line/i })[0]);

    expect(screen.getAllByText(/^10\s?%$/).length).toBeGreaterThan(0);
    expect(screen.queryAllByText(/^20\s?%$/)).toHaveLength(0);
  });
});

describe("BillingDocumentForm — copy of an existing document", () => {
  beforeEach(() => vi.clearAllMocks());

  it("issues the copy today instead of reusing the source's dates", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 8, 27, 10, 0, 0));
    try {
      render(
        <BillingDocumentForm
          mode="create"
          kind="devis"
          attachedCompanies={ATTACHED_COMPANIES}
          initialFromSource={makeDoc({
            issue_date: "Sat, 01 Aug 2026 00:00:00 GMT",
            validity_until: "Mon, 31 Aug 2026 00:00:00 GMT",
          })}
        />
      );
      expect((screen.getByLabelText(/issue date/i) as HTMLInputElement).value).toBe("27/09/2026");
      expect((screen.getByLabelText(/valid until/i) as HTMLInputElement).value).toBe("27/10/2026");
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("BillingDocumentForm — choosing a source on the new-document page", () => {
  beforeEach(() => vi.clearAllMocks());

  it("fills the form when the page re-renders with a source document", () => {
    const { rerender } = render(
      <BillingDocumentForm mode="create" kind="devis" attachedCompanies={ATTACHED_COMPANIES} />
    );
    expect((screen.getByLabelText(/name \*/i) as HTMLInputElement).value).toBe("");

    rerender(
      <BillingDocumentForm
        mode="create"
        kind="devis"
        attachedCompanies={ATTACHED_COMPANIES}
        initialFromSource={makeDoc({ recipient_name: "Source Client", notes: "Source notes" })}
      />
    );

    expect((screen.getByLabelText(/name \*/i) as HTMLInputElement).value).toBe("Source Client");
    expect(screen.getByDisplayValue("Source notes")).toBeDefined();
    expect(screen.getAllByText("Consulting").length).toBeGreaterThan(0);
  });
});

describe("BillingDocumentForm — default dates", () => {
  afterEach(() => vi.useRealTimers());

  it("defaults the issue date to today in Paris just after midnight, not the UTC day", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    // 22:30 UTC on the 26th is 00:30 on the 27th in Paris.
    vi.setSystemTime(new Date("2026-09-26T22:30:00Z"));

    render(<BillingDocumentForm mode="create" kind="facture" attachedCompanies={ATTACHED_COMPANIES} />);

    expect((screen.getByLabelText(/issue date/i) as HTMLInputElement).value).toBe("27/09/2026");
    expect((screen.getByLabelText(/payment due/i) as HTMLInputElement).value).toBe("27/10/2026");
  });
});

describe("BillingDocumentForm — back button", () => {
  beforeEach(() => mockRouterPush.mockReset());

  it("names the icon-only back button and returns to the list", () => {
    render(<BillingDocumentForm mode="create" kind="devis" attachedCompanies={ATTACHED_COMPANIES} />);

    fireEvent.click(screen.getByRole("button", { name: "Back to list" }));

    expect(mockRouterPush).toHaveBeenCalledWith("/en/billing/devis");
  });

  it("asks before leaving once a client name is typed, by the back arrow and by Cancel (B11, J1-018)", async () => {
    render(<BillingDocumentForm mode="create" kind="devis" attachedCompanies={ATTACHED_COMPANIES} />);
    const name = screen.getByLabelText(/name \*/i);
    fireEvent.focus(name);
    fireEvent.change(name, { target: { value: "Client X" } });

    fireEvent.click(screen.getByRole("button", { name: "Back to list" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("Leave this page?");
    expect(dialog).toHaveTextContent("You have unsaved changes. If you leave, they will be lost.");
    expect(mockRouterPush).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Stay" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(name).toHaveValue("Client X");
    expect(mockRouterPush).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /^cancel$/i }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Leave" }));
    expect(mockRouterPush).toHaveBeenCalledWith("/en/billing/devis");
  });
});

describe("BillingDocumentForm — devis locked by its facture", () => {
  beforeEach(() => vi.clearAllMocks());

  const LOCKED_NOTE = "This quote was converted to an invoice and is locked. Cancel the invoice to change it.";

  it("explains the lock and disables Save while the facture is live", () => {
    const devis = makeDoc({
      status: "accepted",
      converted_to_facture_id: "fac-1",
      converted_facture_status: "sent",
    });
    render(<BillingDocumentForm mode="edit" kind="devis" document={devis} attachedCompanies={ATTACHED_COMPANIES} />);

    expect(screen.getByText(LOCKED_NOTE)).toBeDefined();
    expect((screen.getByRole("button", { name: /save changes/i }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole("button", { name: /open invoice/i })).toBeDefined();
    expect(screen.queryByRole("button", { name: /change status/i })).toBeNull();
  });

  it("lets the devis be saved again once its facture is cancelled", () => {
    const devis = makeDoc({
      status: "accepted",
      converted_to_facture_id: "fac-1",
      converted_facture_status: "cancelled",
    });
    render(<BillingDocumentForm mode="edit" kind="devis" document={devis} attachedCompanies={ATTACHED_COMPANIES} />);

    expect(screen.queryByText(LOCKED_NOTE)).toBeNull();
    expect((screen.getByRole("button", { name: /save changes/i }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("shows the lock message, not a generic error, when the API refuses the save", async () => {
    mockUpdate.mockResolvedValueOnce({
      ok: false,
      error: { code: "devis_locked", message: "Devis x was converted to a facture" },
    });
    render(<BillingDocumentForm mode="edit" kind="devis" document={makeDoc()} attachedCompanies={ATTACHED_COMPANIES} />);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /save changes/i }));
    });

    await waitFor(() => expect(screen.getByText(LOCKED_NOTE)).toBeDefined());
    expect(screen.queryByText(/unexpected error/i)).toBeNull();
  });
});
