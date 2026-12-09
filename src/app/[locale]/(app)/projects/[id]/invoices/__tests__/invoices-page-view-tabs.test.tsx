/**
 * S5-WEB-1 — Chi phí, the two views "Sổ chi" | "Biểu đồ":
 * - "Sổ chi" is the default, with the page as it was under it;
 * - ?view=charts opens "Biểu đồ"; choosing a tab writes or clears ?view in the URL;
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

describe("Chi phí — Sổ chi | Biểu đồ", () => {
  it("opens on Sổ chi: the ledger as it was, no chart", async () => {
    open("");
    expect(await screen.findByTestId("invoices-table-desktop", {}, { timeout: 5000 })).toBeInTheDocument();
    const tabs = within(screen.getByTestId("expense-view-tabs")).getAllByRole("tab");
    expect(tabs.map((tab) => tab.textContent)).toEqual([LEDGER, CHARTS]);
    expect(screen.getByRole("tab", { name: LEDGER })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: CHARTS })).toHaveAttribute("aria-selected", "false");
    expect(screen.queryByTestId("expense-charts")).toBeNull();
    expect(screen.queryByTestId("expense-charts-range")).toBeNull();
    // The strip above the ledger keeps its "Chi tiết quỹ & loại" door and its label as it was.
    expect(screen.getByTestId("expense-details-toggle")).toBeInTheDocument();
    expect(screen.queryByTestId("expense-strip-month-below")).toBeNull();
    // One read of the list, without a view in it.
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("opens Biểu đồ on ?view=charts: the charts, their range, no ledger table", async () => {
    open("view=charts");
    expect(await screen.findByTestId("expense-charts", {}, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: CHARTS })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: LEDGER })).toHaveAttribute("aria-selected", "false");
    expect(screen.getByTestId("expense-charts-range")).toBeInTheDocument();
    expect(screen.queryByTestId("invoices-table-desktop")).toBeNull();
    // The four figures stand above the charts too, without the ledger's details door.
    expect(screen.getByTestId("expense-strip")).toBeInTheDocument();
    expect(screen.queryByTestId("expense-details-toggle")).toBeNull();
    // Still one read: the charts are drawn from the list the ledger uses.
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("any other value of ?view is Sổ chi", async () => {
    open("view=anything");
    expect(await screen.findByTestId("invoices-table-desktop", {}, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: LEDGER })).toHaveAttribute("aria-selected", "true");
    expect(screen.queryByTestId("expense-charts")).toBeNull();
  });

  it("choosing Biểu đồ writes ?view=charts and keeps the other filters", async () => {
    open("type=labor");
    await screen.findByTestId("invoices-table-desktop", {}, { timeout: 5000 });
    fireEvent.mouseDown(screen.getByRole("tab", { name: CHARTS }), { button: 0 });
    expect(replace).toHaveBeenCalledWith("/en/projects/proj-lf-1/invoices?type=labor&view=charts", { scroll: false });
  });

  it("choosing Sổ chi clears ?view", async () => {
    open("view=charts");
    await screen.findByTestId("expense-charts", {}, { timeout: 5000 });
    fireEvent.mouseDown(screen.getByRole("tab", { name: LEDGER }), { button: 0 });
    expect(replace).toHaveBeenCalledWith("/en/projects/proj-lf-1/invoices", { scroll: false });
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
  });

  it("starts the search box on ?q=<name>, what a payee row of the charts opens", async () => {
    open("q=Cedeo");
    const table = await screen.findByTestId("invoices-table-desktop", {}, { timeout: 5000 });
    expect(screen.getByTestId("expense-search-input")).toHaveValue("Cedeo");
    expect(within(table).queryByText("VIT-2026-0091")).not.toBeNull();
    expect(within(table).queryByText("VIT-2026-0040")).toBeNull();
    expect(screen.getByRole("tab", { name: LEDGER })).toHaveAttribute("aria-selected", "true");
  });
});
