/**
 * Tests for the Refundable Invoices page and RefundableExpenseRowActions.
 *
 * Verifies:
 *   - Table rows render from mocked fetchRefundableExpenses with correct status labels
 *   - Changing status calls setRefundableStatus(id, <new>) then reloads
 *   - "Remove" calls setRefundableStatus(id, null) then reloads
 *   - Empty state renders when the list is empty
 *   - Error state renders when fetch fails
 *   - Truncation notice renders when total > items.length
 *   - Truncation notice is absent when total === items.length
 *
 * Mocking strategy:
 *   - @/lib/api/billing/refundable-invoices: vi.fn() stubs
 *   - next-intl: key-lookup against en.json
 *   - sonner: as-unknown-as cast pattern
 *   - add-refundable-expense-dialog: stubbed to avoid deep rendering
 *
 * Interaction: fireEvent — avoids fake-timer deadlocks with Radix.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

// ---------------------------------------------------------------------------
// Mocks (before component imports)
// ---------------------------------------------------------------------------

vi.mock("@/lib/api/billing/refundable-invoices", () => ({
  fetchRefundableExpenses: vi.fn(),
  fetchRefundableCandidates: vi.fn(),
  setRefundableStatus: vi.fn(),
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
  const makeT = (ns: string) => (key: string, params?: Record<string, unknown>) => {
    let str = resolve(en, `${ns}.${key}`);
    if (params) {
      for (const [k, v] of Object.entries(params)) {
        str = str.replace(new RegExp(`\\{${k}\\}`, "g"), String(v));
      }
    }
    return str;
  };
  return {
    // Read at call time: the S4-H-1 French tests switch it (the texts stay en).
    useLocale: () => mockLocale,
    useTranslations: (ns: string) => makeT(ns),
  };
});

// The drill-down filters live in the URL (?project=, ?channel=).
let mockSearch = "";
let mockLocale = "en";
// No provider by default (as before); the diagram-link tests set a user.
let mockAuth: unknown = undefined;
vi.mock("@/context/AuthContext", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/context/AuthContext")>()),
  useOptionalAuth: () => mockAuth,
}));
const mockReplace = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mockReplace, push: vi.fn() }),
  usePathname: () => "/en/billing/refundable-invoices",
  useSearchParams: () => new URLSearchParams(mockSearch),
}));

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

// Stub the dialog to avoid deep rendering / fetch cascades
vi.mock("@/components/billing/add-refundable-expense-dialog", () => ({
  AddRefundableExpenseDialog: ({ open }: { open: boolean }) =>
    open ? <div data-testid="add-dialog" /> : null,
}));

// Stub the attachments cell — blob fetching is tested in its own suite
vi.mock("@/components/billing/refundable-expense-attachments-cell", () => ({
  RefundableExpenseAttachmentsCell: ({ attachments }: { attachments: unknown[] }) => (
    <span data-testid="attachments-cell" data-count={attachments.length} />
  ),
}));

// ---------------------------------------------------------------------------
// Imports after mocks
// ---------------------------------------------------------------------------

import RefundableInvoicesPage from "@/app/[locale]/(app)/billing/refundable-invoices/page";
import {
  fetchRefundableExpenses,
  setRefundableStatus,
} from "@/lib/api/billing/refundable-invoices";
import type { RefundableExpense } from "@/types/invoice";

const mockFetch = vi.mocked(fetchRefundableExpenses);
const mockSet = vi.mocked(setRefundableStatus);

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

function makeExpense(overrides: Partial<RefundableExpense> = {}): RefundableExpense {
  return {
    id: "exp-1",
    project_id: "proj-1",
    project_name: "Tower Block",
    invoice_number: "INV-2026-001",
    recipient_name: "Acme Supplies",
    issue_date: "2026-03-15",
    total_amount: 1500.0,
    refundable_status: "refundable",
    has_bank_refund: false,
    attachments: [],
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------


/** The desktop table; phones get the same rows again as cards. */
function table() {
  return within(screen.getByTestId("refundable-table"));
}

describe("RefundableInvoicesPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSet.mockResolvedValue(undefined);
  });

  it("renders rows with project name and colored status label", async () => {
    const expense = makeExpense({ refundable_status: "refund_pending" });
    mockFetch.mockResolvedValue({ items: [expense], total: 1, summary: null });

    render(<RefundableInvoicesPage />);

    // Status label (from en.json: billing.refundable.status.refundPending)
    await waitFor(() => {
      expect(table().getByText("Tower Block")).toBeDefined();
    });
    expect(table().getByText("Refund pending")).toBeDefined();
    expect(table().getByText("INV-2026-001")).toBeDefined();
  });

  it("renders 'refundable' status stamp label", async () => {
    mockFetch.mockResolvedValue({ items: [makeExpense()], total: 1, summary: null });
    render(<RefundableInvoicesPage />);
    await waitFor(() => {
      expect(table().getByText("Refundable")).toBeDefined();
    });
  });

  it("renders 'refunded' status stamp label", async () => {
    mockFetch.mockResolvedValue({
      items: [makeExpense({ refundable_status: "refunded" })],
      total: 1,
      summary: null,
    });
    render(<RefundableInvoicesPage />);
    await waitFor(() => {
      expect(table().getByText("Refunded")).toBeDefined();
    });
  });

  it("renders the invoice column header and attachment cell per row", async () => {
    const expense = makeExpense({
      attachments: [{ id: "a1", filename: "receipt.pdf", mime_type: "application/pdf", size_bytes: 1024 }],
    });
    mockFetch.mockResolvedValue({ items: [expense], total: 1, summary: null });

    render(<RefundableInvoicesPage />);
    await waitFor(() => table().getByText("Tower Block"));

    // Header column rendered
    expect(table().getByText("Invoice")).toBeDefined();
    // Stubbed cell rendered with correct count
    const cell = table().getByTestId("attachments-cell");
    expect(cell.getAttribute("data-count")).toBe("1");
  });

  it("shows empty state when list is empty", async () => {
    mockFetch.mockResolvedValue({ items: [], total: 0, summary: null });
    render(<RefundableInvoicesPage />);
    await waitFor(() => {
      expect(screen.getByText("No refundable expenses yet.")).toBeDefined();
    });
  });

  it("shows error state when fetch rejects", async () => {
    mockFetch.mockRejectedValue(new Error("network error"));
    render(<RefundableInvoicesPage />);
    await waitFor(() => {
      expect(screen.getByText("Failed to load expenses.")).toBeDefined();
    });
  });

  it("draws the euro badge of its menu row beside the title, not lucide's dollar receipt (S-4)", async () => {
    mockFetch.mockResolvedValue({ items: [], total: 0, summary: null });
    render(<RefundableInvoicesPage />);
    const heading = await screen.findByRole("heading", { level: 1 });
    const icon = heading.parentElement?.querySelector("svg");
    expect(icon?.getAttribute("class") ?? "").toContain("lucide-badge-euro");
    expect(document.querySelector("svg.lucide-receipt")).toBeNull();
  });

  it("calls setRefundableStatus(id, null) when Remove is selected and confirmed", async () => {
    const user = userEvent.setup();
    const expense = makeExpense();
    mockFetch.mockResolvedValue({ items: [expense], total: 1, summary: null });

    render(<RefundableInvoicesPage />);
    await waitFor(() => table().getByText("Tower Block"));

    // Open the dropdown via userEvent (Radix requires pointer events)
    const trigger = table().getByRole("button", { name: /change status/i });
    await user.click(trigger);

    // Items render in a Radix portal — query document directly
    await waitFor(() => {
      const items = document.querySelectorAll("[role='menuitem']");
      if (items.length === 0) throw new Error("menu items not rendered");
    });

    const removeItem = Array.from(document.querySelectorAll("[role='menuitem']")).find(
      (el) => /remove/i.test(el.textContent ?? "")
    )!;
    await user.click(removeItem);

    // Nothing happens until the confirmation dialog is accepted.
    expect(mockSet).not.toHaveBeenCalled();
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: /remove/i }));

    await waitFor(() => {
      expect(mockSet).toHaveBeenCalledWith("exp-1", null, undefined);
    });
    // After remove the list reloads
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it("calls setRefundableStatus(id, 'refunded', 'company') when 'Refunded by company' is selected", async () => {
    const user = userEvent.setup();
    const expense = makeExpense({ refundable_status: "refund_pending" });
    mockFetch.mockResolvedValue({ items: [expense], total: 1, summary: null });

    render(<RefundableInvoicesPage />);
    await waitFor(() => table().getByText("Tower Block"));

    const trigger = table().getByRole("button", { name: /change status/i });
    await user.click(trigger);

    await waitFor(() => {
      const items = document.querySelectorAll("[role='menuitem']");
      if (items.length === 0) throw new Error("menu items not rendered");
    });

    const item = Array.from(document.querySelectorAll("[role='menuitem']")).find(
      (el) => /^refunded by company$/i.test(el.textContent?.trim() ?? "")
    )!;
    await user.click(item);

    await waitFor(() => {
      expect(mockSet).toHaveBeenCalledWith("exp-1", "refunded", "company");
    });
  });

  it("calls setRefundableStatus(id, 'refunded', 'bank') when 'Refunded by bank' is selected", async () => {
    const user = userEvent.setup();
    const expense = makeExpense({ refundable_status: "refund_pending" });
    mockFetch.mockResolvedValue({ items: [expense], total: 1, summary: null });

    render(<RefundableInvoicesPage />);
    await waitFor(() => table().getByText("Tower Block"));

    const trigger = table().getByRole("button", { name: /change status/i });
    await user.click(trigger);

    await waitFor(() => {
      const items = document.querySelectorAll("[role='menuitem']");
      if (items.length === 0) throw new Error("menu items not rendered");
    });

    const item = Array.from(document.querySelectorAll("[role='menuitem']")).find(
      (el) => /^refunded by bank$/i.test(el.textContent?.trim() ?? "")
    )!;
    await user.click(item);

    await waitFor(() => {
      expect(mockSet).toHaveBeenCalledWith("exp-1", "refunded", "bank");
    });
  });

  it("disables 'Refunded by company' when already company-refunded (refunded_by null/company)", async () => {
    const user = userEvent.setup();
    const expense = makeExpense({ refundable_status: "refunded", refunded_by: null });
    mockFetch.mockResolvedValue({ items: [expense], total: 1, summary: null });

    render(<RefundableInvoicesPage />);
    await waitFor(() => table().getByText("Tower Block"));

    await user.click(table().getByRole("button", { name: /change status/i }));
    await waitFor(() => {
      if (document.querySelectorAll("[role='menuitem']").length === 0) {
        throw new Error("menu items not rendered");
      }
    });

    const byCompany = Array.from(document.querySelectorAll("[role='menuitem']")).find(
      (el) => /^refunded by company$/i.test(el.textContent?.trim() ?? "")
    )!;
    const byBank = Array.from(document.querySelectorAll("[role='menuitem']")).find(
      (el) => /^refunded by bank$/i.test(el.textContent?.trim() ?? "")
    )!;
    expect(byCompany.getAttribute("data-disabled")).not.toBeNull();
    expect(byBank.getAttribute("data-disabled")).toBeNull();
  });

  it("disables 'Refunded by bank' when already bank-refunded", async () => {
    const user = userEvent.setup();
    const expense = makeExpense({ refundable_status: "refunded", refunded_by: "bank" });
    mockFetch.mockResolvedValue({ items: [expense], total: 1, summary: null });

    render(<RefundableInvoicesPage />);
    await waitFor(() => table().getByText("Tower Block"));

    await user.click(table().getByRole("button", { name: /change status/i }));
    await waitFor(() => {
      if (document.querySelectorAll("[role='menuitem']").length === 0) {
        throw new Error("menu items not rendered");
      }
    });

    const byCompany = Array.from(document.querySelectorAll("[role='menuitem']")).find(
      (el) => /^refunded by company$/i.test(el.textContent?.trim() ?? "")
    )!;
    const byBank = Array.from(document.querySelectorAll("[role='menuitem']")).find(
      (el) => /^refunded by bank$/i.test(el.textContent?.trim() ?? "")
    )!;
    expect(byBank.getAttribute("data-disabled")).not.toBeNull();
    expect(byCompany.getAttribute("data-disabled")).toBeNull();
  });

  it("calls setRefundableStatus(id, 'refunded', 'both') when 'Refunded by company + bank' is selected", async () => {
    const user = userEvent.setup();
    const expense = makeExpense({ refundable_status: "refunded", refunded_by: "bank" });
    mockFetch.mockResolvedValue({ items: [expense], total: 1, summary: null });

    render(<RefundableInvoicesPage />);
    await waitFor(() => table().getByText("Tower Block"));

    await user.click(table().getByRole("button", { name: /change status/i }));
    await waitFor(() => {
      if (document.querySelectorAll("[role='menuitem']").length === 0) {
        throw new Error("menu items not rendered");
      }
    });

    const item = Array.from(document.querySelectorAll("[role='menuitem']")).find(
      (el) => /^refunded by company \+ bank$/i.test(el.textContent?.trim() ?? "")
    )!;
    await user.click(item);

    await waitFor(() => {
      expect(mockSet).toHaveBeenCalledWith("exp-1", "refunded", "both");
    });
  });

  it("disables only the 'both' item when already refunded by both", async () => {
    const user = userEvent.setup();
    const expense = makeExpense({ refundable_status: "refunded", refunded_by: "both" });
    mockFetch.mockResolvedValue({ items: [expense], total: 1, summary: null });

    render(<RefundableInvoicesPage />);
    await waitFor(() => table().getByText("Tower Block"));

    await user.click(table().getByRole("button", { name: /change status/i }));
    await waitFor(() => {
      if (document.querySelectorAll("[role='menuitem']").length === 0) {
        throw new Error("menu items not rendered");
      }
    });

    const items = Array.from(document.querySelectorAll("[role='menuitem']"));
    const byCompany = items.find((el) => /^refunded by company$/i.test(el.textContent?.trim() ?? ""))!;
    const byBank = items.find((el) => /^refunded by bank$/i.test(el.textContent?.trim() ?? ""))!;
    const byBoth = items.find(
      (el) => /^refunded by company \+ bank$/i.test(el.textContent?.trim() ?? "")
    )!;
    expect(byBoth.getAttribute("data-disabled")).not.toBeNull();
    expect(byCompany.getAttribute("data-disabled")).toBeNull();
    expect(byBank.getAttribute("data-disabled")).toBeNull();
  });

  it("opens the Add dialog when the Add button is clicked", async () => {
    mockFetch.mockResolvedValue({ items: [], total: 0, summary: null });
    render(<RefundableInvoicesPage />);
    await waitFor(() => screen.getByText("No refundable expenses yet."));

    fireEvent.click(screen.getByText("Add refundable expense"));
    expect(screen.getByTestId("add-dialog")).toBeDefined();
  });

  it("shows truncation notice when total > items.length", async () => {
    const items = [makeExpense({ id: "exp-1" }), makeExpense({ id: "exp-2", invoice_number: "INV-002" })];
    mockFetch.mockResolvedValue({ items, total: 75, summary: null });

    render(<RefundableInvoicesPage />);
    // Two rows with "Tower Block" — wait for the unique invoice number instead
    await waitFor(() => table().getByText("INV-002"));

    // en.json: "Showing {count} of {total}" → "Showing 2 of 75"
    expect(screen.getByText("Showing 2 of 75")).toBeDefined();
  });

  it("does not show truncation notice when total === items.length", async () => {
    const items = [makeExpense()];
    mockFetch.mockResolvedValue({ items, total: 1, summary: null });

    render(<RefundableInvoicesPage />);
    await waitFor(() => table().getByText("Tower Block"));

    expect(screen.queryByText(/Showing \d+ of \d+/)).toBeNull();
  });

  it("renders summary cards when the fetch returns a non-null summary", async () => {
    mockFetch.mockResolvedValue({
      items: [makeExpense()],
      total: 1,
      summary: {
        refundable_amount: 500,
        refunded_total: 1000,
        refunded_by_company: 600,
        refunded_by_bank: 400,
        refunded_by_both: 0,
      },
    });

    render(<RefundableInvoicesPage />);
    await waitFor(() => {
      expect(screen.getByTestId("refundable-summary-cards")).toBeDefined();
    });
  });

  it("renders summary cards even when the list is empty (non-null summary)", async () => {
    mockFetch.mockResolvedValue({
      items: [],
      total: 0,
      summary: {
        refundable_amount: 0,
        refunded_total: 0,
        refunded_by_company: 0,
        refunded_by_bank: 0,
        refunded_by_both: 0,
      },
    });

    render(<RefundableInvoicesPage />);
    await waitFor(() => screen.getByText("No refundable expenses yet."));
    expect(screen.getByTestId("refundable-summary-cards")).toBeDefined();
  });

  it("renders nothing for summary cards when summary is null", async () => {
    mockFetch.mockResolvedValue({ items: [makeExpense()], total: 1, summary: null });

    render(<RefundableInvoicesPage />);
    await waitFor(() => table().getByText("Tower Block"));
    expect(screen.queryByTestId("refundable-summary-cards")).toBeNull();
  });

  describe("linked funds-release number", () => {
    it("renders the FR number when the expense has a linked release", async () => {
      const expense = makeExpense({
        refundable_status: "refunded",
        refunded_by: "bank",
        funds_release_number: "FR-2026-0004",
      });
      mockFetch.mockResolvedValue({ items: [expense], total: 1, summary: null });

      render(<RefundableInvoicesPage />);
      await waitFor(() => table().getByText("Tower Block"));

      const chip = table().getByTestId("funds-release-number");
      expect(chip.textContent).toBe("FR-2026-0004");
      expect(chip.getAttribute("title")).toBe("Funds released: FR-2026-0004");
      // Non-interactive span: title alone is invisible to screen readers,
      // so the same localized string must also be exposed via aria-label.
      expect(chip.getAttribute("aria-label")).toBe("Funds released: FR-2026-0004");
    });

    it("renders nothing when no release is linked", async () => {
      const expense = makeExpense({
        refundable_status: "refunded",
        refunded_by: "company",
      });
      mockFetch.mockResolvedValue({ items: [expense], total: 1, summary: null });

      render(<RefundableInvoicesPage />);
      await waitFor(() => table().getByText("Tower Block"));

      expect(table().queryByTestId("funds-release-number")).toBeNull();
    });

    it("renders nothing when funds_release_number is explicitly null", async () => {
      const expense = makeExpense({
        refundable_status: "refunded",
        refunded_by: "bank",
        funds_release_number: null,
      });
      mockFetch.mockResolvedValue({ items: [expense], total: 1, summary: null });

      render(<RefundableInvoicesPage />);
      await waitFor(() => table().getByText("Tower Block"));

      expect(table().queryByTestId("funds-release-number")).toBeNull();
    });

    it("shows the bank source icon alongside the FR chip", async () => {
      const expense = makeExpense({
        refundable_status: "refunded",
        refunded_by: "bank",
        funds_release_number: "FR-2026-0007",
      });
      mockFetch.mockResolvedValue({ items: [expense], total: 1, summary: null });

      render(<RefundableInvoicesPage />);
      await waitFor(() => table().getByText("Tower Block"));

      expect(table().getByTestId("refund-source-bank")).toBeDefined();
      expect(table().getByTestId("funds-release-number")).toBeDefined();
    });
  });
});

describe("RefundableInvoicesPage — layouts", () => {
  it("lists each expense as a card on phones, with its status menu on the card", async () => {
    mockFetch.mockResolvedValue({ items: [makeExpense()], total: 1, summary: null });
    render(<RefundableInvoicesPage />);

    const cards = await screen.findByTestId("refundable-cards");
    expect(within(cards).getByText("Tower Block")).toBeInTheDocument();
    expect(within(cards).getByRole("button", { name: /change status/i })).toBeInTheDocument();
  });

  it("puts the status and the menu under their own table headers", async () => {
    mockFetch.mockResolvedValue({ items: [makeExpense()], total: 1, summary: null });
    render(<RefundableInvoicesPage />);

    await waitFor(() => table().getByText("Tower Block"));
    const row = table().getByText("Tower Block").closest("tr")!;
    const cells = row.querySelectorAll("td");
    const headers = screen.getByTestId("refundable-table").querySelectorAll("th");
    expect(cells).toHaveLength(headers.length);
    const last = cells[cells.length - 1];
    expect(within(last as HTMLElement).getByRole("button", { name: /change status/i })).toBeInTheDocument();
    expect(last.querySelector(".stamp")).toBeNull();
  });

  it("fits at 1440 and 1280: headers wrap at every width, the status pill wraps at a space outside Vietnamese (S4-H-1)", async () => {
    mockFetch.mockResolvedValue({ items: [makeExpense()], total: 1, summary: null });
    render(<RefundableInvoicesPage />);

    await waitFor(() => table().getByText("Tower Block"));
    const head = table().getByTestId("refundable-table-head");
    // Unwrapped headers made the table 1 178 px wide in a 1 052 px page at
    // 1440 (sideways scroll, status and actions cut off): no nowrap on the
    // headers, at any width.
    expect(head.className).not.toContain("whitespace-nowrap");
    for (const th of Array.from(head.querySelectorAll("th"))) {
      expect(th.className).not.toContain("whitespace-nowrap");
    }
    const status = table().getByTestId("refundable-row-status");
    expect(status.querySelector(".stamp")?.textContent).toBe("Refundable");
    // French and English (po §11.3 ruling 25): the pill may take two lines,
    // broken at a space: the stamp's own nowrap (globals.css, from 1024 px)
    // is lifted in this cell, and the cell sets no nowrap of its own.
    expect(status.className.split(/\s+/)).toContain("[&_.stamp]:whitespace-normal!");
    expect(status.className).not.toContain("whitespace-nowrap");
    // The free-text cells still wrap.
    const project = table().getByText("Tower Block").closest("td")!;
    expect(project.className).not.toContain("whitespace-nowrap");
  });

  it("at 1280 px keeps the amount on one line and room for two-line company and site cells (L0-06 b)", async () => {
    mockFetch.mockResolvedValue({ items: [makeExpense()], total: 1, summary: null });
    render(<RefundableInvoicesPage />);

    await waitFor(() => table().getByText("Tower Block"));
    // Amount: never wraps, at any width. Number: already one line.
    expect(table().getByTestId("refundable-row-amount").className.split(/\s+/)).toContain("whitespace-nowrap");
    expect(table().getByText("INV-2026-001").closest("td")!.className.split(/\s+/)).toContain(
      "whitespace-nowrap"
    );
    // Site: a floor from 1280 px so an address-long name takes two lines, not three.
    const project = table().getByTestId("refundable-row-project");
    expect(project.textContent).toBe("Tower Block");
    expect(project.className.split(/\s+/)).toContain("xl:min-w-[160px]");
    // From 1440 px an inner floor of 176 px (a min-width on a td does not
    // size its column): "4 allée des Tilleuls, 94120 Fontenay-sous-Bois"
    // takes two lines there, not three (po §8.1, J1).
    expect(table().getByTestId("refundable-row-project-name").className.split(/\s+/)).toContain(
      "min-[1440px]:min-w-[176px]"
    );
    // The file chip gives back width from 1280 px, 1440 included (wave 3: the
    // site floor above takes those 37 px at 1440); full name in its title.
    const invoice = table().getByTestId("refundable-row-invoice");
    const classes = invoice.className.split(/\s+/);
    expect(classes.filter((c) => c.includes("max-w-"))).toEqual(["xl:[&_button]:max-w-[100px]"]);
  });

  it("from 1280 to 1439 px puts the payer under the recipient, both header words kept (S4-H-1, po §8.1 way a)", async () => {
    mockFetch.mockResolvedValue({
      items: [makeExpense({ payment_method_label: "Thẻ cá nhân anh Quân" })],
      total: 1,
      summary: null,
    });
    render(<RefundableInvoicesPage />);

    await waitFor(() => table().getByText("Tower Block"));
    const ranged = "xl:max-[1440px]";
    // In its own column the payer had 49 px at 1280 and read on five lines.
    // In that range its column is hidden, header and cells alike...
    const payerHead = table().getByTestId("refundable-head-paid-by");
    expect(payerHead.textContent).toBe("Paid by");
    expect(payerHead.className.split(/\s+/)).toContain(`${ranged}:hidden`);
    const payerCell = table().getByTestId("refundable-row-paid-by");
    expect(payerCell.textContent).toBe("Thẻ cá nhân anh Quân");
    expect(payerCell.className.split(/\s+/)).toContain(`${ranged}:hidden`);
    // ...and the recipient's header and cell show it on a second line,
    // hidden outside the range, so every width shows it exactly once.
    const recipientHead = table().getByTestId("refundable-head-recipient");
    // A space between the two words, so a screen reader and a copy read two words.
    expect(recipientHead.textContent).toBe("Recipient Paid by");
    const headLine = within(recipientHead).getByText("Paid by");
    expect(headLine.className.split(/\s+/)).toEqual(expect.arrayContaining(["hidden", `${ranged}:block`]));
    const recipientCell = table().getByTestId("refundable-row-recipient");
    expect(recipientCell.textContent).toBe("Acme Supplies Thẻ cá nhân anh Quân");
    expect(within(recipientCell).getByText("Acme Supplies").className.split(/\s+/)).toContain(
      `${ranged}:min-w-[100px]`
    );
    const stacked = within(recipientCell).getByTestId("refundable-row-paid-by-stacked");
    expect(stacked.textContent).toBe("Thẻ cá nhân anh Quân");
    expect(stacked.className.split(/\s+/)).toEqual(expect.arrayContaining(["hidden", `${ranged}:block`]));
    // The row keeps one cell per header (the pair hidden in a range stays in the DOM).
    expect(payerCell.closest("tr")!.querySelectorAll("td")).toHaveLength(
      screen.getByTestId("refundable-table").querySelectorAll("th").length
    );
  });

  it("keeps the status pill on one line in Vietnamese (po §8.1)", async () => {
    mockLocale = "vi";
    try {
      mockFetch.mockResolvedValue({ items: [makeExpense()], total: 1, summary: null });
      render(<RefundableInvoicesPage />);
      await waitFor(() => table().getByText("Tower Block"));
      const status = table().getByTestId("refundable-row-status");
      expect(status.className.split(/\s+/)).toContain("xl:whitespace-nowrap");
      expect(status.className).not.toContain("whitespace-normal");
    } finally {
      mockLocale = "en";
    }
  });

  it("breaks names at spaces only and keeps an FR number whole, from 1280 px (S4-H-1, J1/J3)", async () => {
    const site = "4 allée des Tilleuls, 94120 Fontenay-sous-Bois";
    mockFetch.mockResolvedValue({
      items: [
        makeExpense({
          project_name: site,
          recipient_name: "Leroy-Merlin Ivry",
          payment_method_label: "Thẻ cá nhân anh Quân",
          refundable_status: "refunded",
          refunded_by: "bank",
          has_bank_refund: true,
          funds_release_number: "FR-2026-0001",
        }),
      ],
      total: 1,
      summary: null,
    });
    render(<RefundableInvoicesPage />);
    await waitFor(() => expect(table().getByTestId("refundable-row-project").textContent).toBe(site));
    const kept = (el: HTMLElement) =>
      Array.from(el.querySelectorAll("span"))
        .filter((s) => s.className.split(/\s+/).includes("xl:whitespace-nowrap"))
        .map((s) => s.textContent);
    // The stored name, unchanged; the hyphenated word is one unbreakable
    // piece, the words around it stay plain text.
    const name = table().getByTestId("refundable-row-project-name");
    expect(name.textContent).toBe(site);
    expect(kept(name)).toEqual(["Fontenay-sous-Bois"]);
    const recipient = table().getByTestId("refundable-row-recipient");
    expect(recipient.textContent).toBe("Leroy-Merlin Ivry Thẻ cá nhân anh Quân");
    expect(kept(recipient)).toEqual(["Leroy-Merlin"]);
    // A name without a hyphen is left as one text.
    expect(kept(table().getByTestId("refundable-row-paid-by"))).toEqual([]);
    expect(table().getByTestId("refundable-row-paid-by").textContent).toBe("Thẻ cá nhân anh Quân");
    // "Được hoàn bởi": the source above, the FR number under it on one line.
    const refundedBy = table().getByTestId("refundable-row-refunded-by");
    // From 1280 px only: at 1024 the cell keeps its row (shorter rows there).
    expect((refundedBy.firstElementChild as HTMLElement).className.split(/\s+/)).toEqual(
      expect.arrayContaining(["inline-flex", "xl:flex", "xl:flex-col"])
    );
    const fr = within(refundedBy).getByTestId("funds-release-number");
    expect(fr.textContent).toBe("FR-2026-0001");
    expect(fr.className.split(/\s+/)).toContain("xl:whitespace-nowrap");
  });

  it("links an administrator to the company's refunds diagram, nobody else (S3-WEB-19 part 2, TL should-fix 2)", async () => {
    mockFetch.mockResolvedValue({ items: [makeExpense()], total: 1, summary: null });
    const { unmount } = render(<RefundableInvoicesPage />);
    await waitFor(() => table().getByText("Tower Block"));
    expect(screen.queryByTestId("refundable-diagram-link")).toBeNull();
    unmount();
    mockAuth = { user: { companies: [{ id: "co-1", role: "admin", legal_name: "Demo" }] } };
    try {
      render(<RefundableInvoicesPage />);
      await waitFor(() => table().getByText("Tower Block"));
      const link = screen.getByTestId("refundable-diagram-link");
      expect(link.textContent).toBe("See the refunds diagram");
      expect(link.getAttribute("href")).toBe("/en/billing/refundable-invoices/diagram");
    } finally {
      mockAuth = undefined;
    }
  });

  it("shows a dash for a missing payer in the stacked line too", async () => {
    mockFetch.mockResolvedValue({ items: [makeExpense({ payment_method_label: null })], total: 1, summary: null });
    render(<RefundableInvoicesPage />);

    await waitFor(() => table().getByText("Tower Block"));
    expect(table().getByTestId("refundable-row-paid-by").textContent).toBe("—");
    expect(table().getByTestId("refundable-row-paid-by-stacked").textContent).toBe("—");
  });

  it("keeps 12 px between columns, never 16, so eleven columns fit in 988 px at 1280 (S4-H-1)", async () => {
    mockFetch.mockResolvedValue({ items: [makeExpense()], total: 1, summary: null });
    render(<RefundableInvoicesPage />);

    await waitFor(() => table().getByText("Tower Block"));
    const cells = Array.from(
      screen.getByTestId("refundable-table").querySelectorAll<HTMLElement>("th, td")
    );
    expect(cells.length).toBeGreaterThan(0);
    for (const cell of cells) {
      const classes = cell.className.split(/\s+/);
      expect(classes).not.toContain("pr-4");
    }
    // Every column but the last keeps its 12 px gap.
    const headers = Array.from(screen.getByTestId("refundable-table").querySelectorAll("th"));
    for (const th of headers.slice(0, -1)) expect(th.className.split(/\s+/)).toContain("pr-3");
    // From 1440 px the payer keeps two lines, not four: a floor on an inner
    // block (a min-width on the cell itself does not size the column).
    const payer = table().getByTestId("refundable-row-paid-by");
    expect(payer.querySelector("span")!.className.split(/\s+/)).toContain("min-[1440px]:min-w-[84px]");
    // The sideways scroll stays only as a safety net for a word longer than the page.
    expect(screen.getByTestId("refundable-table").className.split(/\s+/)).toContain("overflow-x-auto");
  });
});


describe("RefundableInvoicesPage — more than one page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSet.mockResolvedValue(undefined);
    const pages = [
      makeExpense({ id: "exp-1", invoice_number: "INV-P1" }),
      makeExpense({ id: "exp-2", invoice_number: "INV-P2" }),
    ];
    mockFetch.mockImplementation(async (params) => ({
      items: [pages[params?.offset ?? 0]],
      total: 2,
      summary: null,
    }));
  });

  it("loads the next page after the loaded rows", async () => {
    render(<RefundableInvoicesPage />);
    await waitFor(() => table().getByText("INV-P1"));
    expect(screen.getByText("Showing 1 of 2")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "Load more" }));

    await waitFor(() => table().getByText("INV-P2"));
    expect(mockFetch).toHaveBeenLastCalledWith({ offset: 1 });
    expect(table().getByText("INV-P1")).toBeDefined();
    expect(screen.queryByText(/Showing \d+ of \d+/)).toBeNull();
  });

  it("keeps the loaded pages after a status change reloads the list", async () => {
    const user = userEvent.setup();
    render(<RefundableInvoicesPage />);
    await waitFor(() => table().getByText("INV-P1"));
    fireEvent.click(screen.getByRole("button", { name: "Load more" }));
    await waitFor(() => table().getByText("INV-P2"));

    await user.click(table().getAllByRole("button", { name: /change status/i })[1]);
    await waitFor(() => {
      if (document.querySelectorAll("[role='menuitem']").length === 0) throw new Error("menu items not rendered");
    });
    const removeItem = Array.from(document.querySelectorAll("[role='menuitem']")).find((el) =>
      /remove/i.test(el.textContent ?? "")
    )!;
    await user.click(removeItem);
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: /remove/i }));

    await waitFor(() => expect(mockSet).toHaveBeenCalledWith("exp-2", null, undefined));
    // First page, then the second again: both rows stay on screen.
    await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(4));
    expect(mockFetch).toHaveBeenLastCalledWith({ offset: 1 });
    await waitFor(() => table().getByText("INV-P2"));
    expect(table().getByText("INV-P1")).toBeDefined();
  });
});

describe("RefundableInvoicesPage — drill-down from the dashboard", () => {
  beforeEach(() => {
    mockFetch.mockReset();
    mockReplace.mockReset();
  });

  it("loads only what the linked channel still owes on the linked project", async () => {
    mockSearch = "project=p1&channel=bank";
    mockFetch.mockResolvedValue({
      items: [],
      total: 0,
      summary: {
        refundable_amount: 10,
        refunded_total: 0,
        refunded_by_company: 0,
        refunded_by_bank: 0,
        refunded_by_both: 0,
        bank_outstanding: 1061,
      },
    });
    render(<RefundableInvoicesPage />);
    await waitFor(() => expect(mockFetch).toHaveBeenCalledWith({ channel: "bank", projectId: "p1" }));
    expect(await screen.findByTestId("refundable-drill-chip")).toHaveTextContent("Owed by the bank");
    const bankCard = screen.getByTestId("summary-card-bank-outstanding-filter");
    expect(bankCard).toHaveAttribute("aria-pressed", "true");
    expect(bankCard.textContent!.replace(/\s/g, "")).toContain("1061,00€");
    // Pressing the company card switches the channel, keeping the project.
    fireEvent.click(screen.getByTestId("summary-card-refundable-filter"));
    expect(mockReplace).toHaveBeenCalledWith("/en/billing/refundable-invoices?project=p1&channel=company", {
      scroll: false,
    });
    mockSearch = "";
  });
});

describe("RefundableInvoicesPage — payer and filters (QA3 expenses-invoices-07)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("shows who paid and the project by its name (address on hover)", async () => {
    mockFetch.mockResolvedValue({
      items: [
        makeExpense({
          payment_method_label: "Carte perso François",
          project_address: "12 rue des Lilas",
        }),
      ],
      total: 1,
      summary: null,
    });
    render(<RefundableInvoicesPage />);
    // The payer's own column, and the line under the recipient between 1280
    // and 1439 px (CSS shows one of the two; jsdom sees both).
    await waitFor(() => expect(table().getAllByText("Carte perso François")).toHaveLength(2));
    expect(table().getByTestId("refundable-row-paid-by").textContent).toBe("Carte perso François");
    expect(table().getByTestId("refundable-row-paid-by-stacked").textContent).toBe("Carte perso François");
    expect(table().getByTestId("refundable-head-paid-by").textContent).toBe("Paid by");
    // Name first, as everywhere (planning-shell); the address is the cell's tooltip.
    expect(table().getByText("Tower Block").closest("td")!.getAttribute("title")).toBe("12 rue des Lilas");
  });

  it("sends the search to the API", async () => {
    mockFetch.mockResolvedValue({ items: [makeExpense()], total: 1, summary: null });
    render(<RefundableInvoicesPage />);
    await waitFor(() => table().getByText("INV-2026-001"));
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "lilas" } });
    await waitFor(() => expect(mockFetch).toHaveBeenLastCalledWith({ q: "lilas" }));
  });
});
