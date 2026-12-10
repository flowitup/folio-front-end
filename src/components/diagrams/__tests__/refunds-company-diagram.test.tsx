/**
 * S3-WEB-19 part 2, refunds at company scope (design/diagrams/diagrams.md,
 * gate PO 3a, J3 DG-1, TL C10): the lanes with their site counts, the table
 * "Theo công trình" from the overview route, the lanes alone on a 403, a
 * failed site hiding every figure, and no total of the two waiting figures.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import type { RefundableExpense, RefundableSummary } from "@/types/invoice";

vi.mock("@/lib/api/billing/refundable-invoices", () => ({ fetchRefundableExpenses: vi.fn() }));
vi.mock("@/lib/api/http", async () => {
  class ApiError extends Error {
    constructor(
      message: string,
      public status: number
    ) {
      super(message);
    }
  }
  return { ApiError, api: { get: vi.fn() } };
});
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("next-intl", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const vi_ = require("../../../messages/vi.json") as Record<string, unknown>;
  function resolve(obj: Record<string, unknown>, path: string): string {
    return (path.split(".").reduce<unknown>((acc, k) => {
      if (acc && typeof acc === "object") return (acc as Record<string, unknown>)[k];
      return undefined;
    }, obj) as string) ?? path;
  }
  const makeT = (ns: string) => (key: string, params?: Record<string, unknown>) => {
    let str = resolve(vi_, `${ns}.${key}`);
    if (params) for (const [k, v] of Object.entries(params)) str = str.replace(new RegExp(`\\{${k}\\}`, "g"), String(v));
    return str;
  };
  return { useLocale: () => "vi", useTranslations: (ns: string) => makeT(ns) };
});

import { fetchRefundableExpenses } from "@/lib/api/billing/refundable-invoices";
import { api, ApiError } from "@/lib/api/http";
import { RefundsCompanyDiagram } from "@/components/diagrams/refunds-company-diagram";

const mockFetch = vi.mocked(fetchRefundableExpenses);
const mockGet = vi.mocked(api.get);

const SUMMARY: RefundableSummary = {
  refundable_amount: 12368.91,
  refunded_total: 2425.32,
  refunded_by_company: 1042.8,
  refunded_by_bank: 1382.52,
  refunded_by_both: 0,
  bank_outstanding: 12029.19,
  // The list served below holds three items, whole: the summary counts the same three (a1 + a2 + b1).
  flagged_total: 1215.96,
  flagged_count: 3,
};

function item(id: string, project_id: string, total_amount: number): RefundableExpense {
  return {
    id,
    project_id,
    project_name: project_id,
    invoice_number: id,
    recipient_name: "Leroy Merlin",
    issue_date: "2026-11-02",
    total_amount,
    refundable_status: "refundable",
    has_bank_refund: false,
    refunded_by: null,
    attachments: [],
  };
}
// Two sites only, to keep the fixture short; the figures are the server's.
const ITEMS = [item("a1", "vitry", 769.2), item("a2", "vitry", 411), item("b1", "creteil", 35.76)];
const OVERVIEW = {
  totals: {
    refunds: {
      company_owes: { total: "12368.91", count: 20, site_count: 8 },
      bank_owes: { total: "12029.19", count: 22, site_count: 7 },
    },
  },
  sites: [
    {
      id: "creteil",
      name: "41 avenue du Général Leclerc, 94000 Créteil",
      status: "ok",
      refunds: { company_owes: { total: "35.76", count: 1 }, bank_owes: { total: "0.00", count: 0 } },
    },
    {
      id: "vitry",
      name: "Nhà 5 – Vitry",
      status: "ok",
      refunds: { company_owes: { total: "1584.60", count: 3 }, bank_owes: { total: "1977.96", count: 5 } },
    },
  ],
};

beforeEach(() => {
  mockFetch.mockReset();
  mockGet.mockReset();
  mockFetch.mockImplementation(async (params) => {
    const total = params?.channel === "company" ? 20 : params?.channel === "bank" ? 22 : ITEMS.length;
    return { items: ITEMS, total, summary: SUMMARY, page: 1, per_page: 200 } as never;
  });
});

describe("RefundsCompanyDiagram", () => {
  it("draws the two lanes with their site counts, never their total", async () => {
    mockGet.mockResolvedValue(OVERVIEW as never);
    render(<RefundsCompanyDiagram companyId="minh-an" companyName="Xây Dựng Minh An" />);
    const lane1 = await screen.findByTestId("refunds-company-lane-company-waiting");
    expect(lane1.textContent).toMatch(/12\s368,91/);
    expect(lane1.textContent).toContain("20 khoản · 8 công trình");
    const lane2 = screen.getByTestId("refunds-company-lane-bank-waiting");
    expect(lane2.textContent).toMatch(/12\s029,19/);
    expect(lane2.textContent).toContain("22 khoản · 7 công trình");
    expect(document.body.textContent).not.toMatch(/24\s?398/);
    // The base line is the summary's flagged pair (gate C7), not a sum of the loaded rows.
    expect(screen.getByTestId("refunds-company-total").textContent).toMatch(/^1\s215,96\s€$/);
    expect(mockGet).toHaveBeenCalledWith("/companies/minh-an/overview");
  });

  it("lists the sites largest first, each name a link to its Hoàn tiền list", async () => {
    mockGet.mockResolvedValue(OVERVIEW as never);
    render(<RefundsCompanyDiagram companyId="minh-an" companyName="Xây Dựng Minh An" />);
    const rows = await screen.findAllByTestId("refunds-company-row");
    expect(rows.map((r) => within(r).getByRole("link").textContent)).toEqual([
      "Nhà 5 – Vitry",
      "41 avenue du Général Leclerc, 94000 Créteil",
    ]);
    expect(within(rows[0]).getByRole("link").getAttribute("href")).toBe("/vi/billing/refundable-invoices?project=vitry");
    expect(within(rows[0]).getByTestId("refunds-company-row-items").textContent).toBe("2");
    expect(within(rows[0]).getByTestId("refunds-company-row-bank").textContent).toMatch(/1\s977,96/);
    expect(within(rows[1]).getByTestId("refunds-company-row-bank").textContent).toBe("không còn chờ");
    expect(screen.getByText("Khoản cần hoàn (cả đã hoàn)")).toBeTruthy();
  });

  it("gives a non-administrator the lanes alone on a 403 of the overview (TL C10)", async () => {
    mockGet.mockRejectedValue(new ApiError("forbidden", 403));
    render(<RefundsCompanyDiagram companyId="minh-an" companyName="Xây Dựng Minh An" />);
    const lane1 = await screen.findByTestId("refunds-company-lane-company-waiting");
    expect(lane1.textContent).toContain("20 khoản · công ty còn nợ người đã chi");
    expect(lane1.textContent).not.toContain("công trình");
    expect(screen.queryByTestId("refunds-company-table")).toBeNull();
  });

  it("shows no figure while a site is missing", async () => {
    mockGet.mockResolvedValue({ ...OVERVIEW, totals: null, sites: [{ ...OVERVIEW.sites[0], status: "failed", refunds: null }, OVERVIEW.sites[1]] } as never);
    render(<RefundsCompanyDiagram companyId="minh-an" companyName="Xây Dựng Minh An" />);
    expect((await screen.findByTestId("refunds-company-missing")).textContent).toBe("Chưa đủ số: thiếu 1 công trình");
    expect(document.body.textContent).not.toMatch(/12\s368,91/);
  });

  it("says Không tải được when the overview fails for another reason", async () => {
    mockGet.mockRejectedValue(new ApiError("boom", 500));
    render(<RefundsCompanyDiagram companyId="minh-an" companyName="Xây Dựng Minh An" />);
    expect(await screen.findByText("Không tải được")).toBeTruthy();
  });
});
