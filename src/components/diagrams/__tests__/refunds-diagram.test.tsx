/**
 * S3-WEB-19 refunds diagram at site scope (po.md §17.7 row 4, §17.2 rules
 * 3, 5, 8, 11): Vitry's figures from the API in Vietnamese, two lanes and no
 * total of the two waiting figures, role="img" with the table as text
 * alternative, the loading, error and empty states.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within, fireEvent } from "@testing-library/react";
import type { RefundableExpense, RefundableSummary } from "@/types/invoice";

vi.mock("@/lib/api/billing/refundable-invoices", () => ({ fetchRefundableExpenses: vi.fn() }));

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
import { RefundsDiagram } from "@/components/diagrams/refunds-diagram";

const mockFetch = vi.mocked(fetchRefundableExpenses);

function item(id: string, issue_date: string, recipient_name: string, total_amount: number, extra: Partial<RefundableExpense> = {}): RefundableExpense {
  return {
    id,
    project_id: "vitry",
    project_name: "Nhà 5 – Vitry",
    invoice_number: `VIT-2026-00${id}`,
    recipient_name,
    issue_date,
    total_amount,
    refundable_status: "refundable",
    has_bank_refund: false,
    refunded_by: null,
    attachments: [],
    ...extra,
  };
}
const VITRY = [
  item("85", "2026-11-30", "Cedeo", 769.2),
  item("71", "2026-11-09", "Leroy Merlin", 411.0),
  item("52", "2026-10-06", "Point P", 132.48, { refundable_status: "refunded", refunded_by: "company" }),
  item("44", "2026-09-24", "Leroy Merlin", 260.88, { refundable_status: "refunded", refunded_by: "company" }),
  item("31", "2026-09-03", "Leroy Merlin", 404.4),
];
const SUMMARY: RefundableSummary = {
  refundable_amount: 1584.6,
  refunded_total: 393.36,
  refunded_by_company: 393.36,
  refunded_by_bank: 0,
  refunded_by_both: 0,
  bank_outstanding: 1977.96,
  flagged_total: 1977.96,
  flagged_count: 5,
};

function serveVitry() {
  mockFetch.mockImplementation(async (params) => {
    const items =
      params?.channel === "company" ? VITRY.filter((e) => e.refundable_status !== "refunded") : VITRY;
    return { items, total: items.length, summary: SUMMARY };
  });
}

/** Text with the narrow no-break spaces of the money format turned into plain spaces. */
const plain = (s: string | null | undefined) => (s ?? "").replace(/[  ]/g, " ");

beforeEach(() => {
  vi.clearAllMocks();
});

describe("RefundsDiagram (Nhà 5 – Vitry, 08/12/2026)", () => {
  it("asks the API for the site's items, then each channel's list", async () => {
    serveVitry();
    render(<RefundsDiagram projectId="vitry" siteName="Nhà 5 – Vitry" />);
    await screen.findByTestId("refunds-diagram");
    expect(mockFetch).toHaveBeenCalledWith({ projectId: "vitry" });
    expect(mockFetch).toHaveBeenCalledWith({ projectId: "vitry", channel: "company" });
    expect(mockFetch).toHaveBeenCalledWith({ projectId: "vitry", channel: "bank" });
  });

  it("shows the acceptance figures of §17.7 in two separate lanes", async () => {
    serveVitry();
    render(<RefundsDiagram projectId="vitry" siteName="Nhà 5 – Vitry" />);
    const diagram = await screen.findByTestId("refunds-diagram");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Hoàn tiền: hai đường riêng trên cùng 5 khoản chi");
    expect(plain(screen.getByTestId("diagram-subtitle").textContent)).toMatch(/^Nhà 5 – Vitry · đến \d{2}\/\d{2}\/\d{4} · đơn vị: euro$/);
    expect(plain(diagram.textContent)).toContain("5 khoản cần hoàn");
    expect(plain(screen.getByTestId("refunds-diagram-total").textContent)).toBe("1 977,96 €");

    const company = screen.getByTestId("refunds-lane-company");
    expect(plain(company.textContent)).toContain("Đường 1 · Công ty hoàn cho người đã chi");
    expect(plain(within(company).getByTestId("refunds-lane-company-waiting").textContent)).toBe(
      "Chờ công ty hoàn1 584,60 €3 khoản · công ty còn nợ người đã chi"
    );
    expect(plain(within(company).getByTestId("refunds-lane-company-done").textContent)).toBe(
      "Công ty đã hoàn393,36 €2 khoản · tính vào quỹ công ty"
    );

    const bank = screen.getByTestId("refunds-lane-bank");
    expect(plain(bank.textContent)).toContain("Đường 2 · Ngân hàng hoàn");
    expect(plain(bank.textContent)).toContain("trên cùng 5 khoản ở trên, kể cả 2 khoản công ty đã hoàn");
    expect(plain(within(bank).getByTestId("refunds-lane-bank-waiting").textContent)).toBe(
      "Chờ ngân hàng hoàn1 977,96 €5 khoản · ngân hàng còn nợ"
    );
    expect(plain(within(bank).getByTestId("refunds-lane-bank-done").textContent)).toBe(
      "Ngân hàng đã hoàn0,00 €0 khoản · khi có, số này trừ vào “Chưa giải ngân”"
    );
  });

  it("never shows the two waiting figures added (3 562,56 €), nor a shared waiting title with a figure", async () => {
    serveVitry();
    const { container } = render(<RefundsDiagram projectId="vitry" siteName="Nhà 5 – Vitry" />);
    await screen.findByTestId("refunds-diagram");
    const text = plain(container.textContent);
    expect(text).not.toContain("3 562,56");
    expect(text).not.toContain("Chờ hoàn ·");
    for (const word of ["dự án", "công nhân", "Tổng tín dụng", "không cộng"]) expect(text).not.toContain(word);
  });

  it("draws the lanes as one image with a sentence, and gives the table as its text alternative", async () => {
    serveVitry();
    render(<RefundsDiagram projectId="vitry" siteName="Nhà 5 – Vitry" />);
    const img = await screen.findByRole("img");
    expect(plain(img.getAttribute("aria-label"))).toBe(
      "Hoàn tiền, hai đường riêng. Đường 1, công ty: chờ 1 584,60 €, 3 khoản; đã hoàn 393,36 €, 2 khoản. " +
        "Đường 2, ngân hàng: chờ 1 977,96 €, 5 khoản; đã hoàn 0,00 €, 0 khoản. Bảng bên dưới ghi trạng thái của từng khoản."
    );
    const table = screen.getByRole("table", { name: "Cùng 5 khoản, mỗi đường một trạng thái" });
    expect(within(table).getAllByRole("columnheader").map((th) => th.textContent)).toEqual([
      "Khoản chi",
      "Số tiền",
      "Đường 1 · công ty",
      "Đường 2 · ngân hàng",
    ]);
    const rows = within(table).getAllByTestId("refunds-diagram-row");
    expect(rows).toHaveLength(5);
    expect(rows.map((r) => plain(r.textContent))).toEqual([
      "03/09/2026 · Leroy Merlin · VIT-2026-0031404,40 €chờchờ",
      "24/09/2026 · Leroy Merlin · VIT-2026-0044260,88 €đã hoànchờ",
      "06/10/2026 · Point P · VIT-2026-0052132,48 €đã hoànchờ",
      "09/11/2026 · Leroy Merlin · VIT-2026-0071411,00 €chờchờ",
      "30/11/2026 · Cedeo · VIT-2026-0085769,20 €chờchờ",
    ]);
  });

  it("on a list cut to one page, keeps the API's amounts and drops the counted figures and the row states", async () => {
    mockFetch.mockImplementation(async (params) => {
      const items =
        params?.channel === "company" ? VITRY.filter((e) => e.refundable_status !== "refunded") : VITRY;
      // 205 tracked items, one page of them loaded; the summary still covers all of them (gate C7).
      return {
        items,
        total: params?.channel ? items.length : 205,
        summary: { ...SUMMARY, flagged_total: 40321.07, flagged_count: 205 },
      };
    });
    render(<RefundsDiagram projectId="vitry" siteName="Nhà 5 – Vitry" />);
    await screen.findByTestId("refunds-diagram");
    expect(plain(screen.getByTestId("refunds-diagram-total").textContent)).toBe("40 321,07 €");
    expect(screen.getByTestId("refunds-diagram-incomplete").textContent).toBe("Chưa đủ số: mới tải 5 trên 205 khoản");
    expect(plain(screen.getByTestId("refunds-lane-company-done").textContent)).toBe("Công ty đã hoàn393,36 €tính vào quỹ công ty");
    expect(plain(screen.getByTestId("refunds-lane-bank-done").textContent)).toBe(
      "Ngân hàng đã hoàn0,00 €khi có, số này trừ vào “Chưa giải ngân”"
    );
    expect(plain(screen.getByTestId("refunds-lane-bank").textContent)).not.toContain("kể cả");
    expect(plain(screen.getByRole("img").getAttribute("aria-label"))).toBe(
      "Hoàn tiền, hai đường riêng. Đường 1, công ty: chờ 1 584,60 €, 3 khoản; đã hoàn 393,36 €. " +
        "Đường 2, ngân hàng: chờ 1 977,96 €, 5 khoản; đã hoàn 0,00 €."
    );
    const table = screen.getByRole("table");
    expect(within(table).getAllByRole("columnheader").map((th) => th.textContent)).toEqual(["Khoản chi", "Số tiền"]);
    expect(within(table).queryByText("chờ")).toBeNull();
  });

  it("shows a grey block while loading, never 0,00 €", async () => {
    mockFetch.mockReturnValue(new Promise(() => {}));
    const { container } = render(<RefundsDiagram projectId="vitry" siteName="Nhà 5 – Vitry" />);
    expect(screen.getByTestId("diagram-loading")).toBeInTheDocument();
    expect(plain(container.textContent)).not.toContain("0,00");
  });

  it("says Không tải được with Thử lại on an error, and loads again", async () => {
    mockFetch.mockRejectedValueOnce(new Error("500"));
    mockFetch.mockRejectedValueOnce(new Error("500"));
    mockFetch.mockRejectedValueOnce(new Error("500"));
    const { container } = render(<RefundsDiagram projectId="vitry" siteName="Nhà 5 – Vitry" />);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Không tải được");
    expect(plain(container.textContent)).not.toContain("€");
    serveVitry();
    fireEvent.click(within(alert).getByRole("button", { name: "Thử lại" }));
    await screen.findByTestId("refunds-diagram");
  });

  it("says Không tải được when the API gives no lane figure", async () => {
    mockFetch.mockResolvedValue({ items: VITRY, total: 5, summary: null });
    render(<RefundsDiagram projectId="vitry" siteName="Nhà 5 – Vitry" />);
    expect((await screen.findByRole("alert")).textContent).toContain("Không tải được");
  });

  it("says so in words when the site has no item to refund", async () => {
    mockFetch.mockResolvedValue({ items: [], total: 0, summary: { ...SUMMARY, refundable_amount: 0, refunded_total: 0, refunded_by_company: 0, bank_outstanding: 0, flagged_total: 0, flagged_count: 0 } });
    render(<RefundsDiagram projectId="vitry" siteName="Nhà 5 – Vitry" />);
    expect((await screen.findByTestId("refunds-diagram-empty")).textContent).toBe("Công trình này chưa có khoản cần hoàn");
    expect(screen.queryByRole("img")).toBeNull();
  });
});
