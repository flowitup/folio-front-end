/**
 * S3-WEB-5 — Chi phí, list first (L45 to L49, J3-003, J1-015):
 * - one strip of four figures, the former summary folded under
 *   "Chi tiết quỹ & loại" (closed by default, a real disclosure button);
 * - every type chip carries its row count;
 * - a search box over payee, code ("Mã") and amount, with a result line and
 *   an empty state that clears the search;
 * - a desktop row is not a button: its first cell holds the opener.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent, within } from "@testing-library/react";
import type { Invoice } from "@/types/invoice";

// ── Module mocks ──────────────────────────────────────────────────────────────

// Keys come back as "namespace.key", with their params as JSON so a test can
// read the count and the sum it was given. The UI language is "en" unless a
// test sets another (month names are lower case in vi and fr).
const { uiLocale } = vi.hoisted(() => ({ uiLocale: { current: "en" } }));
vi.mock("next-intl", () => ({
  useTranslations:
    (namespace?: string) => (key: string, params?: Record<string, unknown>) => {
      const full = namespace ? `${namespace}.${key}` : key;
      return params ? `${full} ${JSON.stringify(params)}` : full;
    },
  useLocale: () => uiLocale.current,
}));

vi.mock("next/navigation", () => ({
  useParams: vi.fn(),
  useSearchParams: vi.fn(),
  useRouter: vi.fn(),
  usePathname: vi.fn(),
}));

vi.mock("@/context/AuthContext", () => ({
  useAuth: vi.fn(),
}));

vi.mock("@/context/ProjectContext", () => ({
  useProject: () => ({ projects: [] }),
}));

vi.mock("@/lib/api/invoice-api", () => ({
  fetchInvoicesWithMeta: vi.fn(),
  deleteInvoice: vi.fn(),
}));

vi.mock("@/components/invoices/invoice-export-dialog", () => ({
  InvoiceExportDialog: () => null,
}));

vi.mock("@/components/invoices/invoice-detail-row", () => ({
  InvoiceDetailRow: ({ regionId }: { regionId?: string }) => (
    <tr>
      <td id={regionId} data-testid="invoice-detail-row" />
    </tr>
  ),
}));

vi.mock("@/components/invoices/invoice-mobile-card", () => ({
  InvoiceMobileCard: () => <div data-testid="invoice-mobile-card" />,
}));

// ── Imports after mocks ───────────────────────────────────────────────────────

import { useParams, useSearchParams, useRouter, usePathname } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { fetchInvoicesWithMeta } from "@/lib/api/invoice-api";
import { matchesExpenseSearch } from "@/lib/invoices/expense-filters";
import InvoicesPage from "../page";

const mockFetch = vi.mocked(fetchInvoicesWithMeta);

function makeInvoice(overrides: Partial<Invoice>): Invoice {
  return {
    id: "inv",
    project_id: "proj-lf-1",
    invoice_number: "INV-0",
    type: "others",
    issue_date: "2026-06-01",
    recipient_name: "Someone",
    recipient_address: null,
    notes: null,
    items: [],
    total_amount: 100,
    created_by: "user-1",
    created_at: "2026-06-01T00:00:00Z",
    updated_at: "2026-06-01T00:00:00Z",
    payment_method_id: null,
    payment_method_label: null,
    source_billing_document_id: null,
    is_auto_generated: false,
    service_month: null,
    ...overrides,
  };
}

const CEDEO = makeInvoice({
  id: "cedeo",
  invoice_number: "VIT-2026-0091",
  type: "materials_services",
  recipient_name: "Cedeo",
  issue_date: "2026-06-07",
  total_amount: 2755.2,
});
const KHANH = makeInvoice({
  id: "khanh",
  invoice_number: "VIT-2026-0040",
  type: "labor",
  recipient_name: "Vũ Đình Khánh",
  issue_date: "2026-06-04",
  total_amount: 1110,
});
const SANEF = makeInvoice({
  id: "sanef",
  invoice_number: "VIT-2026-0092",
  type: "others",
  recipient_name: "Sanef",
  issue_date: "2026-06-07",
  total_amount: 9.6,
});
const RELEASE = makeInvoice({
  id: "rel",
  invoice_number: "REL-0001",
  type: "released_funds",
  recipient_name: "Banque",
  issue_date: "2026-05-02",
  total_amount: 10000,
});

beforeEach(() => {
  vi.clearAllMocks();
  uiLocale.current = "en";
  vi.mocked(useParams).mockReturnValue({ id: "proj-lf-1", locale: "en" });
  vi.mocked(useSearchParams).mockReturnValue(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    { get: (k: string) => (k === "view" ? "ledger" : null), toString: () => "view=ledger" } as any,
  );
  vi.mocked(useRouter).mockReturnValue(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() } as any,
  );
  vi.mocked(usePathname).mockReturnValue("/en/projects/proj-lf-1/invoices");
  vi.mocked(useAuth).mockReturnValue(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    { user: { permissions: ["project:view_budget", "project:manage_invoices"] } } as any,
  );
  mockFetch.mockResolvedValue({
    invoices: [CEDEO, KHANH, SANEF, RELEASE],
    total: 4,
    funds_released_total: 10000,
    funds_released_company_total: 10000,
    funds_released_personal_total: 0,
    company_spent_total: 3874.8,
    personal_spent_total: 0,
    company_name: "ACME SARL",
  });
});

async function renderLoaded(): Promise<HTMLElement> {
  render(<InvoicesPage />);
  return screen.findByTestId("invoices-table-desktop", {}, { timeout: 5000 });
}

function rowNumbers(table: HTMLElement): string[] {
  return ["VIT-2026-0091", "VIT-2026-0040", "VIT-2026-0092", "REL-0001"].filter(
    (n) => within(table).queryByText(n) !== null,
  );
}

describe("Chi phí list first — strip and details (L45)", () => {
  it("shows the four strip figures and keeps the details closed", async () => {
    await renderLoaded();
    const strip = screen.getByTestId("expense-strip");
    for (const id of ["expense-strip-total", "expense-strip-month", "expense-strip-company", "expense-strip-bank"]) {
      expect(within(strip).getByTestId(id)).toBeInTheDocument();
    }
    expect(within(strip).getByTestId("expense-strip-company").textContent).toContain(
      "invoices.listFirst.strip.awaitingCompany",
    );
    expect(within(strip).getByTestId("expense-strip-bank").textContent).toContain(
      "invoices.listFirst.strip.awaitingBank",
    );
    const toggle = screen.getByTestId("expense-details-toggle");
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(toggle).toHaveAttribute("aria-controls", "expense-details");
    expect(screen.queryByTestId("expense-purses-summary")).not.toBeInTheDocument();
  });

  it("opens and closes Chi tiết quỹ & loại", async () => {
    await renderLoaded();
    const toggle = screen.getByTestId("expense-details-toggle");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    const details = screen.getByTestId("expense-details");
    expect(details).toHaveAttribute("id", "expense-details");
    expect(within(details).getByTestId("expense-purses-summary")).toBeInTheDocument();
    // The purse dial reads "số dư" (new key), not the old "còn lại".
    expect(within(details).queryAllByText("invoices.summary.left")).toHaveLength(0);
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByTestId("expense-details")).not.toBeInTheDocument();
  });
});

describe("Chi phí list first — chips with counts (J3-003)", () => {
  it("every chip carries its row count; a cash advance-free list counts by ledger type", async () => {
    await renderLoaded();
    expect(screen.getByTestId("expense-chip-count-all").textContent).toBe("4");
    expect(screen.getByTestId("expense-chip-count-labor").textContent).toBe("1");
    expect(screen.getByTestId("expense-chip-count-materials_services").textContent).toBe("1");
    expect(screen.getByTestId("expense-chip-count-others").textContent).toBe("1");
    expect(screen.getByTestId("expense-chip-count-released_funds").textContent).toBe("1");
    // Name: label, a space, the count.
    expect(screen.getByRole("button", { name: "invoices.types.labor 1" })).toHaveAttribute("aria-pressed", "false");
  });
});

describe("Chi phí list first — search (L46)", () => {
  it("finds a payee without its accents and says how many rows and what sum", async () => {
    const table = await renderLoaded();
    fireEvent.change(screen.getByTestId("expense-search-input"), { target: { value: "dinh khanh" } });
    await waitFor(() => expect(rowNumbers(table)).toEqual(["VIT-2026-0040"]));
    const result = screen.getByTestId("expense-search-result");
    expect(result.textContent).toContain('"n":1');
    expect(result.textContent).toMatch(/1\u202f110,00/);
    // The chips count what the search left.
    expect(screen.getByTestId("expense-chip-count-all").textContent).toBe("1");
    expect(screen.getByTestId("expense-chip-count-materials_services").textContent).toBe("0");
    // The strip stays project-wide.
    expect(screen.getByTestId("expense-strip")).toBeInTheDocument();
  });

  it("finds a row by its code and by its amount", async () => {
    const table = await renderLoaded();
    const input = screen.getByTestId("expense-search-input");
    fireEvent.change(input, { target: { value: "0092" } });
    await waitFor(() => expect(rowNumbers(table)).toEqual(["VIT-2026-0092"]));
    fireEvent.change(input, { target: { value: "2 755,2" } });
    await waitFor(() => expect(rowNumbers(table)).toEqual(["VIT-2026-0091"]));
  });

  it("sums the expenses only when the search also finds a release and a cash advance [TL wave 2, must-fix 1]", async () => {
    const expense = makeInvoice({ id: "x-exp", invoice_number: "VIT-2026-0091", type: "materials_services", recipient_name: "Cedeo", issue_date: "2026-06-07", total_amount: 2755.2 });
    const release = makeInvoice({ id: "x-rel", invoice_number: "VIT-2026-0090", type: "released_funds", recipient_name: "Banque", issue_date: "2026-06-05", total_amount: 10000 });
    const advance = makeInvoice({ id: "x-adv", invoice_number: "VIT-2026-0089", type: "released_funds", is_cash_advance: true, recipient_name: "Công ty", issue_date: "2026-06-04", total_amount: 500 });
    const refund = makeInvoice({ id: "x-ret", invoice_number: "VIT-2026-0088", type: "return", recipient_name: "Cedeo", issue_date: "2026-06-03", total_amount: -55.2 });
    mockFetch.mockResolvedValue({
      invoices: [expense, release, advance, refund],
      total: 4,
      funds_released_total: 10000,
      funds_released_company_total: 10000,
      funds_released_personal_total: 0,
      company_spent_total: 2700,
      personal_spent_total: 0,
      company_name: "ACME SARL",
    });
    const table = await renderLoaded();
    fireEvent.change(screen.getByTestId("expense-search-input"), { target: { value: "2026" } });
    // "Tất cả" shows the four rows the search found…
    await waitFor(() => expect(within(table).getAllByTestId(/^invoice-row-toggle-/)).toHaveLength(4));
    // …and the line counts and adds the two expense rows (a return nets the spend
    // down), never the release (10 000,00) nor the cash advance (500,00).
    const result = screen.getByTestId("expense-search-result");
    expect(result.textContent).toContain('"n":2');
    expect(result.textContent).toMatch(/"sum":"2\u202f700,00\u00a0€"/);
    expect(result.textContent).not.toMatch(/12\u202f700,00|13\u202f200,00|3\u202f200,00/);
    // The release tab: the search finds the release only, so there is no
    // "khoản chi" line at all.
    fireEvent.click(screen.getByRole("button", { name: "invoices.types.released_funds 1" }));
    await waitFor(() => expect(within(table).getAllByTestId(/^invoice-row-toggle-/)).toHaveLength(1));
    expect(screen.queryByTestId("expense-search-result")).not.toBeInTheDocument();
  });

  it("says when nothing matches and clears the search", async () => {
    await renderLoaded();
    const input = screen.getByTestId("expense-search-input") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "zzz" } });
    const empty = await screen.findByTestId("expense-search-empty");
    expect(empty.textContent).toContain('"q":"zzz"');
    fireEvent.click(within(empty).getByRole("button", { name: "invoices.listFirst.searchClear" }));
    expect(input.value).toBe("");
    const table = await screen.findByTestId("invoices-table-desktop");
    await waitFor(() => expect(rowNumbers(table)).toHaveLength(4));
  });
});

describe("Chi phí list first — rows are not buttons (J1-015)", () => {
  it("opens a row from the button in its first cell", async () => {
    const table = await renderLoaded();
    const opener = within(table).getByTestId("invoice-row-toggle-cedeo");
    expect(opener.tagName).toBe("BUTTON");
    expect(opener).toHaveAttribute("aria-expanded", "false");
    expect(opener).toHaveAttribute("aria-controls", "invoice-detail-cedeo");
    expect(opener.getAttribute("aria-label")).toContain("invoices.listFirst.rowDetails");
    expect(opener.closest("tr")).not.toHaveAttribute("role");
    expect(opener.closest("tr")).not.toHaveAttribute("tabindex");
    // The open row lives in the URL (?invoice=…): the opener asks for it.
    const push = vi.mocked(useRouter).mock.results[0]?.value.push as ReturnType<typeof vi.fn>;
    fireEvent.click(opener);
    expect(push).toHaveBeenCalledWith("/en/projects/proj-lf-1/invoices?view=ledger&invoice=cedeo", { scroll: false });
  });

  it("says the row is open and points at its details when the URL opens it", async () => {
    vi.mocked(useSearchParams).mockReturnValue(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      { get: (k: string) => (k === "invoice" ? "cedeo" : null), toString: () => "invoice=cedeo" } as any,
    );
    const table = await renderLoaded();
    const opener = within(table).getByTestId("invoice-row-toggle-cedeo");
    await waitFor(() => expect(opener).toHaveAttribute("aria-expanded", "true"));
    expect(document.getElementById("invoice-detail-cedeo")).not.toBeNull();
    expect(within(table).getByTestId("invoice-row-toggle-khanh")).toHaveAttribute("aria-expanded", "false");
  });
});

describe("matchesExpenseSearch", () => {
  const row = { recipient_name: "Vũ Đình Khánh", invoice_number: "VIT-2026-0040", total_amount: 2755.2 };

  it("matches every row on an empty search", () => {
    expect(matchesExpenseSearch(row, "")).toBe(true);
    expect(matchesExpenseSearch(row, "   ")).toBe(true);
  });

  it("ignores accents, case and đ", () => {
    expect(matchesExpenseSearch(row, "khanh")).toBe(true);
    expect(matchesExpenseSearch(row, "DINH")).toBe(true);
    expect(matchesExpenseSearch(row, "Đình")).toBe(true);
    expect(matchesExpenseSearch(row, "minh")).toBe(false);
  });

  it("matches the code", () => {
    expect(matchesExpenseSearch(row, "vit-2026-0040")).toBe(true);
    expect(matchesExpenseSearch(row, "0040")).toBe(true);
  });

  it("matches the amount from its start, with comma or point, spaces and € ignored", () => {
    expect(matchesExpenseSearch(row, "2755")).toBe(true);
    expect(matchesExpenseSearch(row, "2 755,2")).toBe(true);
    expect(matchesExpenseSearch(row, "2 755,20 €")).toBe(true);
    expect(matchesExpenseSearch(row, "2755.20")).toBe(true);
    expect(matchesExpenseSearch(row, "755")).toBe(false);
    expect(matchesExpenseSearch(row, "2755,3")).toBe(false);
  });

  it("matches a credit note by its amount without the sign", () => {
    const credit = { recipient_name: "Castorama", invoice_number: "VIT-2026-0096", total_amount: -94.8 };
    expect(matchesExpenseSearch(credit, "94,8")).toBe(true);
    expect(matchesExpenseSearch(credit, "−94,80")).toBe(true);
  });

  it("copes with a row without payee or code", () => {
    const bare = { recipient_name: null, invoice_number: null, total_amount: 12 } as unknown as typeof row;
    expect(matchesExpenseSearch(bare, "12")).toBe(true);
    expect(matchesExpenseSearch(bare, "cedeo")).toBe(false);
  });
});

describe("Chi phí list first — sort (L48)", () => {
  const A = makeInvoice({ id: "m-a", invoice_number: "VIT-2026-0101", type: "materials_services", recipient_name: "Point P", issue_date: "2026-06-03", total_amount: 50 });
  const B = makeInvoice({ id: "m-b", invoice_number: "VIT-2026-0102", type: "materials_services", recipient_name: "Brico Dépôt", issue_date: "2026-06-05", total_amount: 2755.2 });
  const C = makeInvoice({ id: "m-c", invoice_number: "VIT-2026-0103", type: "materials_services", recipient_name: "Cedeo", issue_date: "2026-06-09", total_amount: 300 });

  function order(table: HTMLElement): string[] {
    return within(table)
      .getAllByTestId(/^invoice-row-toggle-/)
      .map((el) => el.getAttribute("data-testid")!.replace("invoice-row-toggle-", ""));
  }

  beforeEach(() => {
    mockFetch.mockResolvedValue({
      invoices: [A, B, C],
      total: 3,
      funds_released_total: 0,
      funds_released_company_total: 0,
      funds_released_personal_total: 0,
      company_spent_total: 3105.2,
      personal_spent_total: 0,
      company_name: "ACME SARL",
    });
  });

  it("lists newest first by default and says so on the date header", async () => {
    const table = await renderLoaded();
    expect(order(table)).toEqual(["m-c", "m-b", "m-a"]);
    expect(screen.getByTestId("invoices-sort-date").closest("th")).toHaveAttribute("aria-sort", "descending");
    expect(screen.getByTestId("invoices-sort-amount").closest("th")).toHaveAttribute("aria-sort", "none");
  });

  it("sorts by amount, largest first, then smallest first on a second click", async () => {
    const table = await renderLoaded();
    fireEvent.click(screen.getByTestId("invoices-sort-amount"));
    expect(order(table)).toEqual(["m-b", "m-c", "m-a"]);
    expect(screen.getByTestId("invoices-sort-amount").closest("th")).toHaveAttribute("aria-sort", "descending");
    expect(screen.getByTestId("invoices-sort-date").closest("th")).toHaveAttribute("aria-sort", "none");
    fireEvent.click(screen.getByTestId("invoices-sort-amount"));
    expect(order(table)).toEqual(["m-a", "m-c", "m-b"]);
    expect(screen.getByTestId("invoices-sort-amount").closest("th")).toHaveAttribute("aria-sort", "ascending");
  });

  it("date ascending lists the months oldest first too [TL wave 2, must-fix 3]", async () => {
    const may = makeInvoice({ id: "m-d", invoice_number: "VIT-2026-0090", type: "materials_services", recipient_name: "Leroy Merlin", issue_date: "2026-05-20", total_amount: 80 });
    const mayLabor = makeInvoice({ id: "m-e", invoice_number: "VIT-2026-0089", type: "labor", recipient_name: "Khánh", issue_date: "2026-05-02", total_amount: 1110 });
    mockFetch.mockResolvedValue({
      invoices: [A, B, C, may, mayLabor],
      total: 5,
      funds_released_total: 0,
      funds_released_company_total: 0,
      funds_released_personal_total: 0,
      company_spent_total: 4295.2,
      personal_spent_total: 0,
      company_name: "ACME SARL",
    });
    const table = await renderLoaded();
    // Default: June (newest first), then May.
    expect(order(table)).toEqual(["m-c", "m-b", "m-a", "m-e", "m-d"]);
    fireEvent.click(screen.getByTestId("invoices-sort-date"));
    expect(screen.getByTestId("invoices-sort-date").closest("th")).toHaveAttribute("aria-sort", "ascending");
    // Ascending: May before June; inside a month the type bands keep their
    // order (pay, then materials) and the rows run from the 1st.
    expect(order(table)).toEqual(["m-e", "m-d", "m-a", "m-b", "m-c"]);
    const headers = within(table).getAllByRole("heading", { level: 3 }).map((h) => h.textContent ?? "");
    expect(headers[0]).toMatch(/^May 2026/);
    expect(headers[1]).toMatch(/^June 2026/);
    // A third click goes back to newest first, months included.
    fireEvent.click(screen.getByTestId("invoices-sort-date"));
    expect(order(table)).toEqual(["m-c", "m-b", "m-a", "m-e", "m-d"]);
  });

  it("sorts by payee from A, and keeps the search", async () => {
    const table = await renderLoaded();
    fireEvent.click(screen.getByTestId("invoices-sort-payee"));
    expect(order(table)).toEqual(["m-b", "m-c", "m-a"]);
    fireEvent.change(screen.getByTestId("expense-search-input"), { target: { value: "p" } });
    // "p" matches Point P and Brico Dépôt (payee), not Cedeo.
    await waitFor(() => expect(order(table)).toEqual(["m-b", "m-a"]));
  });
});

describe("Chi phí — month stamps and headers start with a capital [TL wave 2, must-fix 2]", () => {
  const labor = makeInvoice({ id: "cap-lab", invoice_number: "VIT-2026-0040", type: "labor", recipient_name: "Vũ Đình Khánh", issue_date: "2026-07-02", service_month: "2026-06-01", total_amount: 1110 });
  const cedeo = makeInvoice({ id: "cap-ced", invoice_number: "VIT-2026-0091", type: "materials_services", recipient_name: "Cedeo", issue_date: "2026-06-07", total_amount: 2755.2 });

  beforeEach(() => {
    mockFetch.mockResolvedValue({
      invoices: [labor, cedeo],
      total: 2,
      funds_released_total: 0,
      funds_released_company_total: 0,
      funds_released_personal_total: 0,
      company_spent_total: 3865.2,
      personal_spent_total: 0,
      company_name: "ACME SARL",
    });
  });

  it.each([
    ["vi", "Tháng 6 năm 2026"],
    ["fr", "Juin 2026"],
  ])("%s: the month header, the filter stamp and the pay row's stamp", async (locale, june) => {
    uiLocale.current = locale;
    vi.mocked(useSearchParams).mockReturnValue(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      { get: (k: string) => (k === "month" ? "2026-06" : null), toString: () => "month=2026-06" } as any,
    );
    const table = await renderLoaded();
    const header = within(table).getAllByRole("heading", { level: 3 })[0];
    expect(header.textContent?.startsWith(june)).toBe(true);
    const chips = screen.getByTestId("expense-filter-chips");
    expect(within(chips).getByText(june)).toHaveClass("stamp");
    expect(within(table).getByTestId("labor-service-month-desktop").textContent).toBe(june);
  });
});

describe("Chi phí — bank stamp on ticked client payments (S3-WEB-12, po.md §14.4)", () => {
  it("stamps the ticked client payment's row, not the unticked one", async () => {
    const ticked = makeInvoice({
      id: "cp-ticked",
      invoice_number: "FR-2026-0002",
      type: "released_funds",
      source_billing_document_id: "fact-2",
      is_auto_generated: true,
      total_amount: 46337.13,
      bank_credit_kind: "client_payment",
      bank_credit_drawn: true,
      bank_refunded_client_at: "2026-12-08T10:02:00Z",
    });
    const unticked = makeInvoice({
      id: "cp-unticked",
      invoice_number: "FR-2026-0003",
      type: "released_funds",
      source_billing_document_id: "fact-3",
      is_auto_generated: true,
      total_amount: 46724.55,
      bank_credit_kind: "client_payment",
      bank_credit_drawn: false,
      bank_refunded_client_at: null,
    });
    mockFetch.mockResolvedValue({
      invoices: [CEDEO, ticked, unticked],
      total: 3,
      funds_released_total: 93061.68,
      funds_released_company_total: 0,
      funds_released_personal_total: 0,
      company_spent_total: 2755.2,
      personal_spent_total: 0,
      company_name: "ACME SARL",
    });
    const table = await renderLoaded();
    const stamp = within(table).getByTestId("bank-refunded-stamp-cp-ticked");
    expect(stamp.textContent).toBe("invoices.bankTick.stamp");
    expect(within(table).queryByTestId("bank-refunded-stamp-cp-unticked")).toBeNull();
    expect(within(table).queryByTestId("bank-refunded-stamp-cedeo")).toBeNull();
  });
});
