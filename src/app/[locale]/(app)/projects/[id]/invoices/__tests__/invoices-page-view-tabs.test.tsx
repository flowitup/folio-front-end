/**
 * S5-WEB-1 — Chi phí, the two views "Biểu đồ" | "Sổ chi":
 * - the bare address (the menu's "Chi phí") opens "Biểu đồ", with the purse
 *   block on top; "Sổ chi" is the second tab, the page as it was under it;
 * - ?view=ledger, a filter (?type, ?month, ?purse, ?q) or ?invoice= opens
 *   "Sổ chi": a chart's click and the other pages' links land in the ledger;
 * - choosing a tab writes ?view; a change made in the ledger keeps the ledger;
 * - a reader without project:view_budget (manager, member) sees no tab and
 *   no chart, whatever the URL says;
 * - ?q=<name>, what a payee row of the charts links to, starts the search box.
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
  issue_date: "2026-05-04",
  total_amount: 1110,
});

const replace = vi.fn();

/** The page at /en/projects/proj-lf-1/invoices?<query>, read by <permissions>. */
function open(query: string, permissions: string[] = ["project:view_budget", "project:manage_invoices"]) {
  const params = new URLSearchParams(query);
  vi.mocked(useSearchParams).mockReturnValue(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    { get: (k: string) => params.get(k), toString: () => params.toString() } as any,
  );
  vi.mocked(useAuth).mockReturnValue(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    { user: { permissions } } as any,
  );
  return render(<InvoicesPage />);
}

beforeEach(() => {
  vi.clearAllMocks();
  uiLocale.current = "en";
  vi.mocked(useParams).mockReturnValue({ id: "proj-lf-1", locale: "en" });
  vi.mocked(useRouter).mockReturnValue(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    { push: vi.fn(), replace, refresh: vi.fn() } as any,
  );
  vi.mocked(usePathname).mockReturnValue("/en/projects/proj-lf-1/invoices");
  mockFetch.mockResolvedValue({
    invoices: [CEDEO, KHANH],
    total: 2,
    funds_released_total: 0,
    funds_released_company_total: 0,
    funds_released_personal_total: 0,
    company_spent_total: 3865.2,
    personal_spent_total: 0,
    company_name: "ACME SARL",
  });
});

const LEDGER = "invoices.viewTabs.ledger";
const CHARTS = "invoices.viewTabs.charts";

describe("Chi phí — Biểu đồ | Sổ chi", () => {
  it("opens on Biểu đồ: the tab comes first, the purse block above the charts, no ledger table", async () => {
    open("");
    expect(await screen.findByTestId("expense-charts", {}, { timeout: 5000 })).toBeInTheDocument();
    const tabs = within(screen.getByTestId("expense-view-tabs")).getAllByRole("tab");
    expect(tabs.map((tab) => tab.textContent)).toEqual([CHARTS, LEDGER]);
    expect(screen.getByRole("tab", { name: CHARTS })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: LEDGER })).toHaveAttribute("aria-selected", "false");
    expect(screen.getByTestId("expense-charts-range")).toBeInTheDocument();
    expect(screen.queryByTestId("invoices-table-desktop")).toBeNull();
    // The four figures, then the two purses, then the charts.
    const strip = screen.getByTestId("expense-strip");
    const purses = screen.getByTestId("expense-purse-block");
    const charts = screen.getByTestId("expense-charts");
    expect(strip.compareDocumentPosition(purses) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(purses.compareDocumentPosition(charts) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByTestId("purse-block-company")).toBeInTheDocument();
    expect(screen.getByTestId("purse-block-personal")).toBeInTheDocument();
    expect(screen.queryByTestId("expense-details-toggle")).toBeNull();
    // Still one read: the charts are drawn from the list the ledger uses.
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("opens Biểu đồ on ?view=charts too, and on a value of ?view it does not know", async () => {
    const first = open("view=charts");
    expect(await screen.findByTestId("expense-charts", {}, { timeout: 5000 })).toBeInTheDocument();
    first.unmount();
    open("view=anything");
    expect(await screen.findByTestId("expense-charts", {}, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: CHARTS })).toHaveAttribute("aria-selected", "true");
  });

  it("opens Sổ chi on ?view=ledger: the ledger as it was, no chart, no purse block", async () => {
    open("view=ledger");
    expect(await screen.findByTestId("invoices-table-desktop", {}, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: LEDGER })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: CHARTS })).toHaveAttribute("aria-selected", "false");
    expect(screen.queryByTestId("expense-charts")).toBeNull();
    expect(screen.queryByTestId("expense-charts-range")).toBeNull();
    expect(screen.queryByTestId("expense-purse-block")).toBeNull();
    // The strip above the ledger keeps its "Chi tiết quỹ & loại" door and its label as it was.
    expect(screen.getByTestId("expense-details-toggle")).toBeInTheDocument();
    expect(screen.queryByTestId("expense-strip-month-below")).toBeNull();
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["a month (a column of the charts)", "month=2026-06"],
    ["a type (a bar of the charts)", "type=labor"],
    ["a purse (a cell of the table)", "purse=company"],
    ["a payee (a row of the top five)", "q=Cedeo"],
    ["an expense to open (a link of Lương)", "invoice=cedeo"],
    ["a filter with ?view=ledger (this page's own links)", "view=ledger&type=labor&purse=company"],
  ])("a deep link with %s lands on Sổ chi", async (_what, query) => {
    open(query);
    // The ledger's own strip, with its "Chi tiết quỹ & loại" door (a filter may leave no row).
    expect(await screen.findByTestId("expense-details-toggle", {}, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: LEDGER })).toHaveAttribute("aria-selected", "true");
    expect(screen.queryByTestId("expense-charts")).toBeNull();
    expect(screen.queryByTestId("expense-purse-block")).toBeNull();
  });

  it("the charts' own links say Sổ chi, filter or not", async () => {
    open("");
    const charts = await screen.findByTestId("expense-charts", {}, { timeout: 5000 });
    const hrefs = [
      ...within(charts).getAllByRole("link"),
      ...within(screen.getByTestId("expense-purse-block")).getAllByRole("link"),
    ]
      .map((a) => a.getAttribute("href") ?? a.getAttribute("data-href") ?? "")
      .filter((href) => href.includes("/projects/proj-lf-1/invoices") && !href.includes("/invoices/"));
    expect(hrefs.length).toBeGreaterThan(3);
    for (const href of hrefs) expect(href).toContain("/invoices?view=ledger");
  });

  it("choosing Sổ chi writes ?view=ledger", async () => {
    open("");
    await screen.findByTestId("expense-charts", {}, { timeout: 5000 });
    fireEvent.mouseDown(screen.getByRole("tab", { name: LEDGER }), { button: 0 });
    expect(replace).toHaveBeenCalledWith("/en/projects/proj-lf-1/invoices?view=ledger", { scroll: false });
  });

  it("choosing Biểu đồ from the ledger clears ?view when no filter stays", async () => {
    open("view=ledger");
    await screen.findByTestId("invoices-table-desktop", {}, { timeout: 5000 });
    fireEvent.mouseDown(screen.getByRole("tab", { name: CHARTS }), { button: 0 });
    expect(replace).toHaveBeenCalledWith("/en/projects/proj-lf-1/invoices", { scroll: false });
  });

  it("choosing Biểu đồ from a filtered ledger writes ?view=charts and keeps the filter", async () => {
    open("type=labor");
    await screen.findByTestId("invoices-table-desktop", {}, { timeout: 5000 });
    fireEvent.mouseDown(screen.getByRole("tab", { name: CHARTS }), { button: 0 });
    expect(replace).toHaveBeenCalledWith("/en/projects/proj-lf-1/invoices?type=labor&view=charts", { scroll: false });
  });

  it("a filter cleared in the ledger keeps the ledger", async () => {
    open("type=labor");
    await screen.findByTestId("invoices-table-desktop", {}, { timeout: 5000 });
    fireEvent.click(within(screen.getByTestId("expense-type-chips")).getAllByRole("button")[0]);
    expect(replace).toHaveBeenCalledWith("/en/projects/proj-lf-1/invoices?view=ledger", { scroll: false });
  });

  it.each([
    ["a manager", ["project:manage_invoices", "project:manage_labor"]],
    ["a member", [] as string[]],
  ])("shows %s no tab and no chart, even on ?view=charts", async (_who, permissions) => {
    open("view=charts", permissions);
    await waitFor(() => expect(mockFetch).toHaveBeenCalled());
    expect(await screen.findAllByText("VIT-2026-0091")).not.toHaveLength(0);
    expect(screen.queryByTestId("expense-view-tabs")).toBeNull();
    expect(screen.queryByRole("tab")).toBeNull();
    expect(screen.queryByTestId("expense-charts")).toBeNull();
    expect(screen.queryByTestId("expense-charts-loading")).toBeNull();
    // No new total either: the strip stays hidden as today.
    expect(screen.queryByTestId("expense-strip")).toBeNull();
    expect(screen.queryByTestId("expense-purse-block")).toBeNull();
  });

  it("a manager's page writes no ?view when a filter changes", async () => {
    open("type=labor", ["project:manage_invoices", "project:manage_labor"]);
    await waitFor(() => expect(mockFetch).toHaveBeenCalled());
    await screen.findAllByText("VIT-2026-0040");
    fireEvent.click(within(screen.getByTestId("expense-type-chips")).getAllByRole("button")[0]);
    expect(replace).toHaveBeenCalledWith("/en/projects/proj-lf-1/invoices", { scroll: false });
  });


  it("starts the search box on ?q=<name>, what a payee row of the charts opens", async () => {
    open("q=Cedeo");
    const table = await screen.findByTestId("invoices-table-desktop", {}, { timeout: 5000 });
    expect(screen.getByTestId("expense-search-input")).toHaveValue("Cedeo");
    expect(within(table).queryByText("VIT-2026-0091")).not.toBeNull();
    expect(within(table).queryByText("VIT-2026-0040")).toBeNull();
    expect(screen.getByRole("tab", { name: LEDGER })).toHaveAttribute("aria-selected", "true");
  });

  // Owner 09/12: the period of "Biểu đồ" and the site's three other figures.
  it("offers the period beside the tabs: from the first entry (chosen), then one option per year with an expense", async () => {
    open("");
    await screen.findByTestId("expense-charts", {}, { timeout: 5000 });
    const period = screen.getByTestId("expense-charts-period");
    const options = within(period).getAllByRole("button");
    expect(options.map((o) => o.textContent)).toEqual([
      "invoices.charts.period.all",
      'invoices.charts.period.year {"year":"2026"}',
    ]);
    expect(options[0]).toHaveAttribute("aria-pressed", "true");
    expect(options[1]).toHaveAttribute("aria-pressed", "false");
    // From the month of the first expense (May 2026), not a fixed text.
    expect(screen.getByTestId("expense-charts-range").textContent).toMatch(/^05\/2026/);
    expect(screen.queryByTestId("expense-chart-month-2026-01")).toBeNull();
    expect(screen.getByTestId("expense-chart-month-2026-05")).toBeInTheDocument();
  });

  it("choosing a year draws its twelve months; the strip and the purses stay whole-site; a column opens its month", async () => {
    const push = vi.fn();
    vi.mocked(useRouter).mockReturnValue(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      { push, replace, refresh: vi.fn() } as any,
    );
    open("");
    await screen.findByTestId("expense-charts", {}, { timeout: 5000 });
    const stripBefore = screen.getByTestId("expense-strip").textContent;
    const pursesBefore = screen.getByTestId("expense-purse-block").textContent;
    fireEvent.click(screen.getByTestId("expense-charts-period-2026"));
    expect(screen.getByTestId("expense-charts-period-2026")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("expense-charts-range").textContent).toBe("01/2026 → 12/2026");
    for (let m = 1; m <= 12; m++) {
      expect(screen.getByTestId(`expense-chart-month-2026-${String(m).padStart(2, "0")}`)).toBeInTheDocument();
    }
    expect(screen.getByTestId("expense-strip").textContent).toBe(stripBefore);
    expect(screen.getByTestId("expense-purse-block").textContent).toBe(pursesBefore);
    fireEvent.click(screen.getByTestId("expense-chart-month-2026-06"));
    expect(push).toHaveBeenCalledWith("/en/projects/proj-lf-1/invoices?view=ledger&month=2026-06", expect.anything());
    // The period is the page's own state: nothing is written to the address.
    expect(replace).not.toHaveBeenCalled();
  });

  it("?year=2026, what a type bar of a year's charts opens, lands on Sổ chi filtered to that year", async () => {
    mockFetch.mockResolvedValue({
      invoices: [CEDEO, KHANH, makeInvoice({ id: "old", invoice_number: "VIT-2025-0003", type: "labor", issue_date: "2025-12-02" })],
      total: 3,
      funds_released_total: 0,
      company_spent_total: 0,
      personal_spent_total: 0,
      company_name: "ACME SARL",
    });
    open("type=labor&year=2026");
    expect(await screen.findByTestId("expense-details-toggle", {}, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: LEDGER })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByTestId("expense-filter-year").textContent).toBe('invoices.charts.period.year {"year":"2026"}');
    // One labor expense of 2026; the one of 2025 is not listed.
    expect(screen.getByTestId("expense-filter-counts").textContent).toContain('"expenses":1,"rows":1');
    expect(screen.getByTestId("expense-chip-count-labor").textContent).toBe("1");
  });

  it("shows the site figures under the purses for the budget reader only", async () => {
    const first = open("");
    await screen.findByTestId("expense-charts", {}, { timeout: 5000 });
    const purses = screen.getByTestId("expense-purse-block");
    const figures = await screen.findByTestId("expense-site-figures");
    const charts = screen.getByTestId("expense-charts");
    expect(purses.compareDocumentPosition(figures) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(figures.compareDocumentPosition(charts) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    first.unmount();
    open("", ["project:manage_invoices"]);
    await screen.findByTestId("invoices-table-desktop", {}, { timeout: 5000 });
    expect(screen.queryByTestId("expense-site-figures")).toBeNull();
    expect(screen.queryByTestId("expense-charts-period")).toBeNull();
  });
});
