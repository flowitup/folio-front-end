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

import { wagesBoxesFit, WagesDiagram } from "@/components/diagrams/wages-diagram";
import { VITRY_MONTHLY, VITRY_OWED } from "@/lib/diagrams/__tests__/wages-fixtures";

const NNBSP = " ";
const NBSP = " ";
const eur = (s: string) => s.replace(/ €$/, "").replace(/ /g, NNBSP) + NBSP + "€";

function pendingAnswer(url: string) {
  // 11/2026: every day validated; 12/2026: two days waiting (D3's drawing).
  return { entries: [], total: url.includes("from=2026-12-01") ? 2 : 0 };
}

/** The diagram's box width (CSS px) the container rule reads; jsdom's own is 0. */
function setBoxWidth(width: number) {
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => width });
}

/** The natural width of each hidden figure copy (jsdom lays nothing out): Vitry's widest is 130.8 px. */
const rect = Element.prototype.getBoundingClientRect;
function setFigureWidth(width: number) {
  Element.prototype.getBoundingClientRect = function (this: Element) {
    return (this.hasAttribute("data-figure-probe") ? { width } : { width: 0 }) as DOMRect;
  };
}

beforeEach(() => {
  // 1280 px beside the sidebar: the box is 1 098.9 px wide, R = 1 048.9 (D3 03:47Z).
  setBoxWidth(1099);
  setFigureWidth(130.8);
  fetchLaborByMonth.mockResolvedValue(VITRY_OWED);
  fetchClosedMonths.mockResolvedValue([]);
  fetchLaborMonthlySummary.mockResolvedValue(VITRY_MONTHLY);
  apiGet.mockImplementation(async (url: string) => pendingAnswer(url));
});
afterEach(() => {
  vi.clearAllMocks();
  // jsdom's own clientWidth is 0: put it back for the other files.
  setBoxWidth(0);
  Element.prototype.getBoundingClientRect = rect;
});

describe("WagesDiagram", () => {
  it("Vitry: the drawn heading, the six steps of 11/2026 and the table of four months", async () => {
    render(<WagesDiagram projectId="p1" siteName="Nhà 5 – Vitry" />);
    await screen.findByTestId("wages-steps");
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
    await screen.findByTestId("wages-steps");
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
    await screen.findByTestId("wages-steps");
    expect(screen.getByTestId("wages-step-closure").textContent).toBe("6Chốt thángĐã chốttháng 11 đã chốt");
    expect(screen.getAllByTestId("wages-month")[2].textContent).toContain("đã chốt");
    expect(screen.getByTestId("wages-closed-note").textContent).toBe("Tháng có dấu khóa đã chốt.");
  });
  it("D3's rule: the boxes when R ≥ 6 × (F + 22) + 5 × 24; a wider figure moves the switch", () => {
    expect(wagesBoxesFit(1048.9, 130.8)).toBe(true);
    expect(wagesBoxesFit(1036, 130.8)).toBe(false);
    expect(wagesBoxesFit(1048.9, 140)).toBe(false);
    expect(wagesBoxesFit(6 * (140 + 22) + 5 * 24, 140)).toBe(true);
  });

  it("the box at 1280 holds the boxes (R 1 048.9, F 130.8); at R 1 036 the list form; F on hidden copies", async () => {
    const { unmount } = render(<WagesDiagram projectId="p1" siteName="Nhà 5 – Vitry" />);
    await screen.findByTestId("wages-steps");
    expect(screen.getByTestId("wages-box").dataset.form).toBe("wide");
    expect(screen.queryByTestId("wages-list")).toBeNull();
    // The six hidden copies carry the figures' own markup and are not read out.
    const probe = screen.getByTestId("wages-figure-probe");
    expect(probe.getAttribute("aria-hidden")).toBe("true");
    expect(Array.from(probe.children).map((c) => c.className)).toEqual(
      Array(6).fill("w-max text-step-5 font-semibold whitespace-nowrap")
    );
    expect(probe.textContent).toContain(eur("22 662,50 €"));
    // The boxes' side padding is 10 px (px-2.5).
    expect(screen.getByTestId("wages-step-earned").className).toContain("px-2.5");
    unmount();

    setBoxWidth(1086); // R = 1 036
    const second = render(<WagesDiagram projectId="p1" siteName="Nhà 5 – Vitry" />);
    await screen.findByTestId("wages-list");
    expect(screen.getByTestId("wages-box").dataset.form).toBe("list");
    expect(screen.queryByTestId("wages-steps")).toBeNull();
    expect(screen.queryByTestId("wages-table")).toBeNull();
    second.unmount();

    // A wider figure (a six-digit amount) needs a wider box: the same 1 099 px now gives the list form.
    setBoxWidth(1099);
    setFigureWidth(150);
    render(<WagesDiagram projectId="p1" siteName="Nhà 5 – Vitry" />);
    await screen.findByTestId("wages-list");
  });

  it("the list form (wages-list-390, D3 03:47Z): the same heading, the six steps as rows, the months with the table's state text, Cộng", async () => {
    setBoxWidth(342); // 390 px
    render(<WagesDiagram projectId="p1" siteName="Nhà 5 – Vitry" />);
    await screen.findByTestId("wages-list");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      "Lương tháng 11: Chấm công → Duyệt → Phát sinh → Đã trả → Còn nợ"
    );
    expect(screen.getByTestId("diagram-subtitle").textContent).toBe(
      "Nhà 5 – Vitry · các bước: tháng 11/2026 · bảng: 4 tháng · đơn vị: euro"
    );
    const steps = screen.getByTestId("wages-list-steps");
    expect(within(steps).getByRole("heading", { level: 2 }).textContent).toBe("Tháng 11/2026");
    const row = (k: string) => screen.getByTestId(`wages-row-${k}`).textContent ?? "";
    expect(row("attendance")).toBe(`1Chấm côngtháng 11 · 14${NBSP}thợ136${NBSP}công`);
    expect(row("approval")).toBe(`2Duyệttháng 11 đã duyệt hết0${NBSP}ngày chờ`);
    expect(row("earned")).toBe(`3Lương phát sinhcông × đơn giá + thưởng · tháng 11${eur("22 662,50 €")}`);
    expect(row("paid")).toBe(`4Đã trảtháng 11${eur("13 945,00 €")}`);
    expect(row("owed")).toBe(`5Còn nợmỗi thợ, mỗi tháng tính riêng${eur("8 717,50 €")}`);
    expect(row("closure")).toBe("6Chốt thángtháng 11 chưa chốtChưa chốt");

    const months = screen.getByTestId("wages-list-months");
    expect(within(months).getByRole("heading", { level: 2 }).textContent).toBe("Lương theo tháng");
    const rows = screen.getAllByTestId("wages-list-month");
    expect(rows.map((r) => r.textContent?.slice(0, 7))).toEqual(["09/2026", "10/2026", "11/2026", "12/2026"]);
    // The state is the table's own text (no pill on the web); a label and its amount never break apart.
    expect(rows.map((r) => within(r).getByTestId("wages-list-state").textContent)).toEqual([
      "Đã trả đủ",
      `Trả dư${NBSP}${eur("500,00 €")}, không trừ sang tháng khác`,
      "Còn nợ",
      `Đang chạy · đến 09/12/2026 · 2${NBSP}ngày${NBSP}công${NBSP}chờ${NBSP}duyệt`,
    ]);
    expect(rows[0].textContent).toBe(
      `09/2026Phát${NBSP}sinh${NBSP}${eur("25 212,50 €")}${NBSP}· đã${NBSP}trả${NBSP}${eur("25 212,50 €")}Đã trả đủ${eur("0,00 €")}còn nợ`
    );
    expect(rows[2].textContent).toContain(`${eur("8 717,50 €")}còn nợ`);
    expect(rows[3].textContent).toContain(`${eur("5 032,50 €")}còn nợ`);
    const total = screen.getByTestId("wages-list-total");
    expect(total.textContent).toBe(
      `Cộng 4 tháng` +
        `Phát${NBSP}sinh${NBSP}${eur("79 052,50 €")}${NBSP}· đã${NBSP}trả${NBSP}${eur("65 802,50 €")}. ` +
        `Còn nợ không bằng phát sinh trừ đã trả: ${eur("500,00 €")} trả dư của 10/2026 không trừ vào tháng khác.` +
        `${eur("13 750,00 €")}còn nợ`
    );
    expect(screen.getByTestId("wages-closed-note").textContent).toBe(
      "Chưa tháng nào được chốt. Khi một tháng được chốt, tháng đó có dấu khóa ở đây."
    );
    expect(document.body.textContent).not.toContain(eur("13 250,00 €"));
    expect(document.body.textContent).not.toContain("lần trả");
  });

  it("the list form without the why sentence: the totals line alone, without the period", async () => {
    setBoxWidth(342);
    const paidBack = {
      ...VITRY_OWED,
      by_month: VITRY_OWED.by_month!.filter((r) => r.month !== "2026-10"),
      totals: { ...VITRY_OWED.totals!, earned: "52907.50", paid: "39157.50", owed: "13750.00", overpaid: "0.00" },
    };
    fetchLaborByMonth.mockResolvedValueOnce(paidBack);
    render(<WagesDiagram projectId="p1" siteName="Nhà 5 – Vitry" />);
    await screen.findByTestId("wages-list");
    expect(screen.getByTestId("wages-list-why").textContent).toBe(
      `Phát${NBSP}sinh${NBSP}${eur("52 907,50 €")}${NBSP}· đã${NBSP}trả${NBSP}${eur("39 157,50 €")}`
    );
  });

  it("the list form of a closed month: its lock, the closed note", async () => {
    setBoxWidth(342);
    fetchClosedMonths.mockResolvedValueOnce(["2026-11"]);
    render(<WagesDiagram projectId="p1" siteName="Nhà 5 – Vitry" />);
    await screen.findByTestId("wages-list");
    expect(screen.getByTestId("wages-row-closure").textContent).toBe("6Chốt thángtháng 11 đã chốtĐã chốt");
    expect(screen.getAllByTestId("wages-list-month")[2].textContent).toContain("đã chốt");
    expect(screen.getByTestId("wages-closed-note").textContent).toBe("Tháng có dấu khóa đã chốt.");
  });

  it("a count not served: the step keeps its title and sub-line, no figure, in both forms (PO W8-4 (2))", async () => {
    // No summary row for 11/2026 (no days, no workers) and the waiting days at the answer's cap.
    fetchLaborMonthlySummary.mockResolvedValue({ rows: VITRY_MONTHLY.rows.filter((r) => r.month !== 11) });
    apiGet.mockImplementation(async (url: string) =>
      url.includes("from=2026-11-01") ? { entries: [], total: 1000 } : pendingAnswer(url),
    );
    const { unmount } = render(<WagesDiagram projectId="vitry" siteName="Nhà 5 – Vitry" />);
    await screen.findByTestId("wages-steps");
    expect(screen.getByTestId("wages-step-attendance").textContent).toBe("1Chấm côngtháng 11");
    expect(screen.getByTestId("wages-step-approval").textContent).toBe("2Duyệttháng 11");
    unmount();

    setBoxWidth(342);
    render(<WagesDiagram projectId="vitry" siteName="Nhà 5 – Vitry" />);
    await screen.findByTestId("wages-list");
    expect(screen.getByTestId("wages-row-attendance").textContent).toBe("1Chấm côngtháng 11");
    expect(screen.getByTestId("wages-row-approval").textContent).toBe("2Duyệttháng 11");
    expect(screen.queryByText(/0\u00a0công|ngày chờ/)).toBeNull();
  });
});
