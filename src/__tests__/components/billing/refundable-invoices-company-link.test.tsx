/**
 * PO W8-2: the company page's "Chờ hoàn tiền" rows open this list with
 * `?company=<id>`. With two administered companies the list starts on that
 * company and asks the API for it only; without `company`, or with a company
 * the reader does not administer, it asks for all of them as before; an
 * admin of one company sees no difference at all.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within, fireEvent, waitFor } from "@testing-library/react";

vi.mock("@/lib/api/billing/refundable-invoices", () => ({
  fetchRefundableExpenses: vi.fn(),
  fetchRefundableCandidates: vi.fn(),
  setRefundableStatus: vi.fn(),
}));
vi.mock("next-intl", () => ({
  useLocale: () => "vi",
  useTranslations: () => (key: string) => key,
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
// The address the page is opened with.
const address = vi.hoisted(() => ({ search: new URLSearchParams() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/vi/billing/refundable-invoices",
  useSearchParams: () => address.search,
}));
vi.mock("@/components/billing/add-refundable-expense-dialog", () => ({
  AddRefundableExpenseDialog: () => null,
}));
vi.mock("@/components/billing/refundable-expense-attachments-cell", () => ({
  RefundableExpenseAttachmentsCell: () => null,
}));
vi.mock("@/components/billing/refundable-expense-row-actions", () => ({
  RefundableExpenseRowActions: () => null,
}));
vi.mock("@/components/billing/refundable-summary-cards", () => ({
  RefundableSummaryCards: () => null,
}));
// A native select stands in for Radix.
vi.mock("@/components/ui/select", () => ({
  Select: ({
    value,
    onValueChange,
    children,
  }: {
    value: string;
    onValueChange: (v: string) => void;
    children: React.ReactNode;
  }) => (
    <select data-testid="company-select" value={value} onChange={(e) => onValueChange(e.target.value)}>
      {children}
    </select>
  ),
  SelectTrigger: () => null,
  SelectValue: () => null,
  SelectContent: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  SelectItem: ({ value, children }: { value: string; children: React.ReactNode }) => (
    <option value={value}>{children}</option>
  ),
}));
const auth = vi.hoisted(() => ({ companies: [] as unknown[] }));
vi.mock("@/context/AuthContext", () => ({
  useOptionalAuth: () => ({ user: { companies: auth.companies } }),
}));

import { fetchRefundableExpenses } from "@/lib/api/billing/refundable-invoices";
import RefundableInvoicesPage from "@/app/[locale]/(app)/billing/refundable-invoices/page";

const TWO = [
  { id: "co-a", legal_name: "Alpha", role: "admin", is_primary: true },
  { id: "co-b", legal_name: "Beta", role: "admin", is_primary: false },
];

const row = (id: string, companyId: string, companyName: string) => ({
  id,
  invoice_number: `N-${id}`,
  recipient_name: "Supplier",
  issue_date: "2026-01-02",
  total_amount: 10,
  project_id: "p",
  project_name: "Site",
  company_id: companyId,
  company_name: companyName,
  refundable_status: "refundable",
  attachments: [],
});

/** Every company the API was asked for, in order (undefined = all of them). */
const askedCompanies = () =>
  vi.mocked(fetchRefundableExpenses).mock.calls.map((c) => (c[0] as { companyId?: string }).companyId);

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(fetchRefundableExpenses).mockResolvedValue({
    items: [row("1", "co-b", "Beta")],
    total: 1,
    summary: null,
  } as never);
});

describe("Hoàn tiền opened from the company page (PO W8-2)", () => {
  it("with two administered companies, the link's company is the only one asked for, and the filter can go back to all", async () => {
    auth.companies = TWO;
    address.search = new URLSearchParams("channel=company&company=co-b");
    render(<RefundableInvoicesPage />);
    await waitFor(() => expect(screen.getAllByTestId("refundable-row-company")).toHaveLength(1));
    expect(fetchRefundableExpenses).toHaveBeenCalledWith({ channel: "company", companyId: "co-b" });
    expect(askedCompanies()).toEqual(askedCompanies().map(() => "co-b"));
    // The existing filter shows that company, and nothing new is drawn.
    const select = within(screen.getByTestId("refundable-company-filter")).getByTestId("company-select");
    expect((select as HTMLSelectElement).value).toBe("co-b");

    fireEvent.change(select, { target: { value: "all" } });
    await waitFor(() =>
      expect(fetchRefundableExpenses).toHaveBeenLastCalledWith({ channel: "company", companyId: undefined }),
    );
    expect((select as HTMLSelectElement).value).toBe("all");
  });

  it("without company in the address, it asks for all administered companies, as before", async () => {
    auth.companies = TWO;
    address.search = new URLSearchParams("channel=bank");
    render(<RefundableInvoicesPage />);
    await waitFor(() => expect(fetchRefundableExpenses).toHaveBeenCalled());
    expect(fetchRefundableExpenses).toHaveBeenCalledWith({ channel: "bank", companyId: undefined });
    expect(askedCompanies().every((c) => c === undefined)).toBe(true);
    const select = within(screen.getByTestId("refundable-company-filter")).getByTestId("company-select");
    expect((select as HTMLSelectElement).value).toBe("all");
  });

  it("ignores a company the reader does not administer (or that does not exist): the list starts as before, no error", async () => {
    auth.companies = [...TWO, { id: "co-m", legal_name: "Member only", role: "member", is_primary: false }];
    for (const asked of ["co-m", "co-unknown", ""]) {
      vi.mocked(fetchRefundableExpenses).mockClear();
      address.search = new URLSearchParams(`channel=company&company=${asked}`);
      const { unmount } = render(<RefundableInvoicesPage />);
      await waitFor(() => expect(screen.getAllByTestId("refundable-row-company")).toHaveLength(1));
      expect(askedCompanies().every((c) => c === undefined)).toBe(true);
      expect(screen.queryByText("loadError")).toBeNull();
      const select = within(screen.getByTestId("refundable-company-filter")).getByTestId("company-select");
      expect((select as HTMLSelectElement).value).toBe("all");
      unmount();
    }
  });

  it("an admin of one company sees no difference: the same request, no filter", async () => {
    auth.companies = [TWO[0]];
    address.search = new URLSearchParams("channel=company&company=co-a");
    render(<RefundableInvoicesPage />);
    await waitFor(() => expect(fetchRefundableExpenses).toHaveBeenCalled());
    expect(fetchRefundableExpenses).toHaveBeenCalledWith({ channel: "company", companyId: undefined });
    expect(askedCompanies().every((c) => c === undefined)).toBe(true);
    expect(screen.queryByTestId("refundable-company-filter")).toBeNull();
  });
});
