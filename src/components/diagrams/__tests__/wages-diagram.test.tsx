import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";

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

const fetchLaborByMonth = vi.fn();
const fetchClosedMonths = vi.fn();
const fetchLaborMonthlySummary = vi.fn();
const apiGet = vi.fn();
vi.mock("@/lib/dashboard/site-blocks", async (orig) => ({
  ...(await orig<typeof import("@/lib/dashboard/site-blocks")>()),
  fetchLaborByMonth: (...a: unknown[]) => fetchLaborByMonth(...a),
  fetchClosedMonths: (...a: unknown[]) => fetchClosedMonths(...a),
}));
vi.mock("@/lib/api/labor", () => ({ fetchLaborMonthlySummary: (...a: unknown[]) => fetchLaborMonthlySummary(...a) }));
vi.mock("@/lib/api/http", () => ({ api: { get: (...a: unknown[]) => apiGet(...a) } }));

import { WagesDiagram } from "@/components/diagrams/wages-diagram";
import { VITRY_MONTHLY, VITRY_OWED } from "@/lib/diagrams/__tests__/wages-fixtures";

const NNBSP = " ";
const NBSP = " ";
const eur = (s: string) => s.replace(/ €$/, "").replace(/ /g, NNBSP) + NBSP + "€";

function pendingAnswer(url: string) {
  // 11/2026: every day validated; 12/2026: two days waiting (D3's drawing).
  return { entries: [], total: url.includes("from=2026-12-01") ? 2 : 0 };
}

beforeEach(() => {
  fetchLaborByMonth.mockResolvedValue(VITRY_OWED);
  fetchClosedMonths.mockResolvedValue([]);
  fetchLaborMonthlySummary.mockResolvedValue(VITRY_MONTHLY);
  apiGet.mockImplementation(async (url: string) => pendingAnswer(url));
});
afterEach(() => vi.clearAllMocks());

describe("WagesDiagram", () => {
  it("Vitry: the drawn heading, the six steps of 11/2026 and the table of four months", async () => {
    render(<WagesDiagram projectId="p1" siteName="Nhà 5 – Vitry" />);
    await screen.findByTestId("wages-box");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      "Lương tháng 11: Chấm công → Duyệt → Phát sinh → Đã trả → Còn nợ"
    );
    expect(screen.getByTestId("diagram-subtitle").textContent).toBe(
      "Nhà 5 – Vitry · các bước: tháng 11/2026 · bảng: 4 tháng · đơn vị: euro"
    );
    const step = (k: string) => screen.getByTestId(`wages-step-${k}`).textContent ?? "";
    expect(step("attendance")).toBe(`1Chấm công136${NBSP}côngtháng 11 · 14${NBSP}thợ`);
    expect(step("approval")).toBe(`2Duyệt0${NBSP}ngày chờtháng 11 đã duyệt hết`);
    expect(step("earned")).toContain(eur("22 662,50 €"));
    expect(step("earned")).toContain("công × đơn giá + thưởng · tháng 11");
    expect(step("paid")).toContain(eur("13 945,00 €"));
    expect(step("owed")).toContain(eur("8 717,50 €"));
    expect(step("owed")).toContain("mỗi thợ, mỗi tháng tính riêng");
    expect(step("closure")).toBe("6Chốt thángChưa chốttháng 11 chưa chốt");
    // The pending days are the server's `total` over each month (status=pending), never counted here.
    const urls = apiGet.mock.calls.map((c) => String(c[0]));
    expect(urls).toHaveLength(2);
    expect(urls.every((u) => u.includes("status=pending") && u.includes("/projects/p1/labor-entries?"))).toBe(true);
    expect(urls.some((u) => u.includes("from=2026-11-01") && u.includes("to=2026-11-30"))).toBe(true);

    const rows = screen.getAllByTestId("wages-month");
    expect(rows.map((r) => within(r).getByTestId("wages-month-state").textContent)).toEqual([
      "Đã trả đủ",
      `Trả dư${NBSP}${eur("500,00 €")}, không trừ sang tháng khác`,
      "Còn nợ",
      `Đang chạy · đến 09/12/2026 · 2${NBSP}ngày${NBSP}công${NBSP}chờ${NBSP}duyệt`,
    ]);
    const total = screen.getByTestId("wages-total");
    expect(total.textContent).toContain(eur("79 052,50 €"));
    expect(total.textContent).toContain(eur("65 802,50 €"));
    expect(total.textContent).toContain(eur("13 750,00 €"));
    expect(screen.getByTestId("wages-why").textContent).toBe(
      `Còn nợ không bằng phát sinh trừ đã trả: ${eur("500,00 €")} trả dư của 10/2026 không trừ vào tháng khác`
    );
    expect(screen.getByTestId("wages-closed-note").textContent).toBe(
      "Chưa tháng nào được chốt. Khi một tháng được chốt, tháng đó có dấu khóa ở đây."
    );
    // Earned − paid of the four months is never printed (T-03's wrong figure).
    expect(document.body.textContent).not.toContain(eur("13 250,00 €"));
  });

  it("the payments count has no served field: step 4 says the month alone", async () => {
    render(<WagesDiagram projectId="p1" siteName="Nhà 5 – Vitry" />);
    await screen.findByTestId("wages-box");
    expect(screen.getByTestId("wages-step-paid").textContent).toBe(`4Đã trả${eur("13 945,00 €")}tháng 11`);
    expect(document.body.textContent).not.toContain("lần trả");
  });

  it("a failing answer gives the error state with Thử lại, no figure", async () => {
    fetchLaborMonthlySummary.mockRejectedValueOnce(new Error("500"));
    render(<WagesDiagram projectId="p1" siteName="Nhà 5 – Vitry" />);
    await screen.findByTestId("diagram-error");
    expect(screen.getByText("Thử lại")).toBeTruthy();
    expect(document.body.textContent).not.toContain("€");
  });

  it("an unreadable amount gives the error state too", async () => {
    fetchLaborByMonth.mockResolvedValueOnce({ ...VITRY_OWED, totals: { ...VITRY_OWED.totals!, owed: "13 750" } });
    render(<WagesDiagram projectId="p1" siteName="Nhà 5 – Vitry" />);
    await screen.findByTestId("diagram-error");
  });

  it("a site with no wages says so in words", async () => {
    fetchLaborByMonth.mockResolvedValueOnce({ ...VITRY_OWED, by_month: [] });
    render(<WagesDiagram projectId="p1" siteName="Nhà 5 – Vitry" />);
    await waitFor(() => expect(screen.getByTestId("wages-empty").textContent).toBe("Chưa có lương nào trên công trình này."));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Lương: từ chấm công đến đã trả");
  });

  it("a closed month: the step says it, the row has its lock and the note changes", async () => {
    fetchClosedMonths.mockResolvedValueOnce(["2026-11"]);
    render(<WagesDiagram projectId="p1" siteName="Nhà 5 – Vitry" />);
    await screen.findByTestId("wages-box");
    expect(screen.getByTestId("wages-step-closure").textContent).toBe("6Chốt thángĐã chốttháng 11 đã chốt");
    expect(screen.getAllByTestId("wages-month")[2].textContent).toContain("đã chốt");
    expect(screen.getByTestId("wages-closed-note").textContent).toBe("Tháng có dấu khóa đã chốt.");
  });
});
