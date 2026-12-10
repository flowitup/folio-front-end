/**
 * The (i) "Số này tính thế nào: Còn lại để chi" of the company hero (S3-WEB-20
 * piece 2, tl-plan §8.1), rendered in Vietnamese with the real messages:
 * - nine sites with a budget (D3 `con-lai-de-chi-company-1280`, the seed company
 *   as served on :5100): 1 061 000,00 € − 609 427,01 € = 451 572,99 €, the
 *   table largest "Đã chi" first, the blocks under 640 px (TL C13), the
 *   personal-purse line, the box "Không trừ:", the site names as links;
 * - C12, a site without a budget (D3 `-no-budget-1280`, W3-1): the b-site
 *   words, the line under the reading, "Chưa có ngân sách" and "không tính", no
 *   personal-purse line (W6-9);
 * - below zero (W7-8): the result keeps "Còn lại để chi" and the hero's minus
 *   amount, the sentence ends "bằng −{số tiền}.", a site row keeps its sign;
 * - the loading and error states, and no (i) without any budget.
 */
import * as React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import viMessages from "@/messages/vi.json";
import { formatMoney } from "@/lib/utils/formatters";
import type { CompanyRemainingInput, CompanyRemainingSite } from "@/lib/dashboard/company-remaining-explainer";
import { CompanyRemainingExplainer } from "@/components/explainer/company-remaining-explainer";

const site = (id: string, name: string, total: string | null, spent: string, remaining: string | null): CompanyRemainingSite => ({
  id,
  name,
  status: "ok",
  budget: { total, spent, remaining },
});

// Server order (by name), as GET /companies/<id>/overview gives it.
const nine: CompanyRemainingSite[] = [
  site("s-nan", "15 rue des Fontenelles, 92000 Nanterre", "56000.00", "47131.90", "8868.10"),
  site("s-ivr", "27 rue Marat, 94200 Ivry-sur-Seine", "112000.00", "95541.42", "16458.58"),
  site("s-fon", "4 allée des Tilleuls, 94120 Fontenay-sous-Bois", "18000.00", "8296.80", "9703.20"),
  site("s-cre", "41 avenue du Général Leclerc, 94000 Créteil", "88000.00", "68017.20", "19982.80"),
  site("s-vin", "Appart Vincennes", "120000.00", "84578.87", "35421.13"),
  site("s-bou", "Boulogne – Duplex", "150000.00", "22180.06", "127819.94"),
  site("s-mon", "Montreuil – Boulangerie", "92000.00", "50740.28", "41259.72"),
  site("s-vit", "Nhà 5 – Vitry", "185000.00", "94724.30", "90275.70"),
  site("s-stm", "Saint-Maur – Pavillon", "240000.00", "138216.18", "101783.82"),
];

const company: CompanyRemainingInput = {
  as_of: "2026-12-09",
  totals: {
    budget: {
      total: "1061000.00",
      spent: "609427.01",
      spent_on_budgeted: "609427.01",
      remaining: "451572.99",
      site_count: 9,
      budgeted_site_count: 9,
    },
    personal_spent: { total: "20511.41", site_count: 8 },
    labor_unpaid: { total: "98175.00" },
  },
  sites: nine,
};

/** Boulogne without a budget: the totals the server gives for b = 8, k = 1. */
const withoutBudget: CompanyRemainingInput = {
  ...company,
  totals: {
    ...company.totals!,
    budget: {
      total: "911000.00",
      spent: "609427.01",
      spent_on_budgeted: "587246.95",
      remaining: "323753.05",
      site_count: 9,
      budgeted_site_count: 8,
    },
  },
  sites: nine.map((s) => (s.id === "s-bou" ? { ...s, budget: { total: null, spent: "22180.06", remaining: null } } : s)),
};

/** Over the budget: one site 20 000,00 € over, the company 12 000,00 € over. */
const over: CompanyRemainingInput = {
  as_of: "2026-12-09",
  totals: {
    budget: {
      total: "100000.00",
      spent: "112000.00",
      spent_on_budgeted: "112000.00",
      remaining: "-12000.00",
      site_count: 2,
      budgeted_site_count: 2,
    },
    personal_spent: { total: "0.00", site_count: 0 },
    labor_unpaid: { total: "1500.00" },
  },
  sites: [site("s-a", "Công trình A", "60000.00", "80000.00", "-20000.00"), site("s-b", "Công trình B", "40000.00", "32000.00", "8000.00")],
};

function renderIt(
  input: CompanyRemainingInput | null,
  figure: string,
  { onOpenSite, onRetry, withLinks = true }: { onOpenSite?: (id: string) => void; onRetry?: () => void; withLinks?: boolean } = {}
) {
  return render(
    <NextIntlClientProvider locale="vi" messages={viMessages}>
      <CompanyRemainingExplainer
        input={input}
        figure={figure}
        companyName="Xây Dựng Minh An"
        siteHref={withLinks ? (id) => `/vi/dashboard?project=${id}` : null}
        onOpenSite={onOpenSite}
        onRetry={onRetry}
      />
    </NextIntlClientProvider>
  );
}

const norm = (s: string) => s.replace(/\s+/g, " ").trim();
const text = (id: string) => norm(screen.getByTestId(id).textContent ?? "");
const NAME = "Số này tính thế nào: Còn lại để chi";
const open = async () => {
  await userEvent.click(screen.getByRole("button", { name: NAME }));
  return screen.getByRole("dialog", { name: NAME });
};
/** Each table row as its four cells, as read. */
const tableRows = () =>
  within(screen.getByTestId("company-explainer-table"))
    .getAllByTestId("company-explainer-row")
    .map((tr) => Array.from(tr.children).map((c) => norm(c.textContent ?? "")));

describe("CompanyRemainingExplainer, nine sites with a budget (D3 company-1280)", () => {
  it("budget − spent = the hero's figure, with the counts, the reading and the context", async () => {
    renderIt(company, formatMoney("451572.99"));
    const dialog = await open();
    expect(within(dialog).getByRole("heading", { level: 2 }).textContent).toBe("Số này tính thế nào · Còn lại để chi");
    expect(within(dialog).getByText("Xây Dựng Minh An · 9 công trình · đến 09/12/2026")).toBeTruthy();

    expect(text("company-explainer-part-budget")).toBe(norm(`${formatMoney("1061000.00")}Ngân sách9 công trình`));
    expect(text("company-explainer-part-spent")).toBe(norm(`${formatMoney("609427.01")}Đã chimọi khoản, cả tiền cá nhân`));
    expect(screen.getByTestId("company-explainer-result-amount").textContent).toBe(formatMoney("451572.99"));
    expect(text("company-explainer-result")).toBe(norm(`${formatMoney("451572.99")}Còn lại để chi9 công trình`));
    expect(text("company-explainer-reading")).toBe(
      norm(
        `Đọc là: ngân sách của 9 công trình ${formatMoney("1061000.00")} trừ đã chi ${formatMoney("609427.01")}, bằng ${formatMoney("451572.99")}.`
      )
    );
    expect(screen.queryByTestId("company-explainer-not-counted")).toBeNull();
  });

  it("the table: four heads, the nine sites largest “Đã chi” first, each figure as served", async () => {
    renderIt(company, formatMoney("451572.99"));
    await open();
    const heads = within(screen.getByTestId("company-explainer-table"))
      .getAllByRole("columnheader")
      .map((th) => norm(th.textContent ?? ""));
    expect(heads).toEqual(["Công trình", "Ngân sách", "Đã chi", "Còn lại để chi"]);
    const rows = tableRows();
    expect(rows.map((r) => r[0])).toEqual([
      "Saint-Maur – Pavillon",
      "27 rue Marat, 94200 Ivry-sur-Seine",
      "Nhà 5 – Vitry",
      "Appart Vincennes",
      "41 avenue du Général Leclerc, 94000 Créteil",
      "Montreuil – Boulangerie",
      "15 rue des Fontenelles, 92000 Nanterre",
      "Boulogne – Duplex",
      "4 allée des Tilleuls, 94120 Fontenay-sous-Bois",
    ]);
    expect(rows[0]).toEqual(["Saint-Maur – Pavillon", formatMoney("240000.00"), formatMoney("138216.18"), formatMoney("101783.82")].map(norm));
    expect(rows[8]).toEqual(
      ["4 allée des Tilleuls, 94120 Fontenay-sous-Bois", formatMoney("18000.00"), formatMoney("8296.80"), formatMoney("9703.20")].map(norm)
    );
  });

  it("under 640 px: “Theo công trình” and one block per site in the same order (TL C13)", async () => {
    renderIt(company, formatMoney("451572.99"));
    await open();
    const blocks = screen.getByTestId("company-explainer-blocks");
    expect(within(blocks).getByRole("heading", { level: 3 }).textContent).toBe("Theo công trình");
    const items = within(blocks).getAllByTestId("company-explainer-block");
    expect(items.map((li) => li.getAttribute("data-site-id"))).toEqual([
      "s-stm", "s-ivr", "s-vit", "s-vin", "s-cre", "s-mon", "s-nan", "s-bou", "s-fon",
    ]);
    expect(norm(items[2].textContent ?? "")).toBe(
      norm(`Nhà 5 – VitryNgân sách${formatMoney("185000.00")}Đã chi${formatMoney("94724.30")}Còn lại để chi${formatMoney("90275.70")}`)
    );
    // The table is the form from 640 px, the blocks the form under it.
    expect(screen.getByTestId("company-explainer-table").className).toContain("sm:table");
    expect(blocks.className).toContain("sm:hidden");
  });

  it("the personal-purse line and the box “Không trừ:” with the company's unpaid wages", async () => {
    renderIt(company, formatMoney("451572.99"));
    await open();
    expect(text("company-explainer-personal")).toBe(
      norm(`“Đã chi” có cả chi bằng tiền cá nhân ${formatMoney("20511.41")} · 8 công trình.`)
    );
    expect(text("company-explainer-wages")).toBe(
      norm(`Không trừ: Lương chỉ tính vào “Đã chi” khi đã trả. Lương chưa trả ${formatMoney("98175.00")} chưa nằm trong số này.`)
    );
  });

  it("a site name opens that site here and closes the dialog; its href is the site's overview", async () => {
    const onOpenSite = vi.fn();
    renderIt(company, formatMoney("451572.99"), { onOpenSite });
    await open();
    const link = within(screen.getByTestId("company-explainer-table")).getByRole("link", { name: "Nhà 5 – Vitry" });
    expect(link.getAttribute("href")).toBe("/vi/dashboard?project=s-vit");
    await userEvent.click(link);
    expect(onOpenSite).toHaveBeenCalledWith("s-vit");
    expect(screen.queryByRole("dialog", { name: NAME })).toBeNull();
  });

  it("without a site link the names are plain text", async () => {
    renderIt(company, formatMoney("451572.99"), { withLinks: false });
    await open();
    expect(within(screen.getByTestId("company-explainer-table")).queryAllByRole("link")).toHaveLength(0);
    expect(tableRows()[0][0]).toBe("Saint-Maur – Pavillon");
  });

  it("Escape closes it and the focus goes back to the (i)", async () => {
    renderIt(company, formatMoney("451572.99"));
    await open();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: NAME })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: NAME }));
  });
});

describe("CompanyRemainingExplainer, a site without a budget (TL C12, W3-1, D3 no-budget-1280)", () => {
  it("counts the b sites in the context, the parts and the reading, and names the k left out once", async () => {
    renderIt(withoutBudget, formatMoney("323753.05"));
    const dialog = await open();
    expect(within(dialog).getByText("Xây Dựng Minh An · 8 công trình có ngân sách · đến 09/12/2026")).toBeTruthy();
    expect(text("company-explainer-part-budget")).toBe(norm(`${formatMoney("911000.00")}Ngân sách của 8 công trình`));
    expect(text("company-explainer-part-spent")).toBe(
      norm(`${formatMoney("587246.95")}Đã chi ở 8 công trình đómọi khoản, cả tiền cá nhân`)
    );
    // No count under the result in this state (none drawn).
    expect(text("company-explainer-result")).toBe(norm(`${formatMoney("323753.05")}Còn lại để chi`));
    expect(text("company-explainer-reading")).toBe(
      norm(
        `Đọc là: ngân sách của 8 công trình ${formatMoney("911000.00")} trừ đã chi ở 8 công trình đó ${formatMoney("587246.95")}, bằng ${formatMoney("323753.05")}.`
      )
    );
    expect(screen.getAllByText("1 công trình chưa có ngân sách, không tính ở đây")).toHaveLength(1);
  });

  it("the site keeps its place by “Đã chi” and reads “Chưa có ngân sách” and “không tính”; no personal-purse line", async () => {
    renderIt(withoutBudget, formatMoney("323753.05"));
    await open();
    const rows = tableRows();
    expect(rows[7]).toEqual(["Boulogne – Duplex", "Chưa có ngân sách", norm(formatMoney("22180.06")), "không tính"]);
    const block = screen.getAllByTestId("company-explainer-block")[7];
    expect(norm(block.textContent ?? "")).toBe(
      norm(`Boulogne – DuplexNgân sáchChưa có ngân sáchĐã chi${formatMoney("22180.06")}Còn lại để chikhông tính`)
    );
    expect(screen.queryByTestId("company-explainer-personal")).toBeNull();
    expect(screen.getByTestId("company-explainer-wages")).toBeTruthy();
  });
});

describe("CompanyRemainingExplainer below zero (W7-8)", () => {
  it("keeps “Còn lại để chi” with the hero's minus amount; a site row keeps its sign", async () => {
    const figure = formatMoney("-12000.00");
    expect(figure.startsWith("−")).toBe(true);
    renderIt(over, figure);
    await open();
    expect(screen.getByTestId("company-explainer-result-amount").textContent).toBe(figure);
    expect(text("company-explainer-result")).toBe(norm(`${figure}Còn lại để chi2 công trình`));
    expect(screen.queryByText(/Vượt/)).toBeNull();
    expect(text("company-explainer-reading")).toBe(
      norm(`Đọc là: ngân sách của 2 công trình ${formatMoney("100000.00")} trừ đã chi ${formatMoney("112000.00")}, bằng ${figure}.`)
    );
    expect(tableRows()[0]).toEqual(["Công trình A", formatMoney("60000.00"), formatMoney("80000.00"), formatMoney("-20000.00")].map(norm));
    // 0,00 € of personal money: no line.
    expect(screen.queryByTestId("company-explainer-personal")).toBeNull();
  });
});

describe("CompanyRemainingExplainer states", () => {
  it("no site with a budget: no (i) at all", () => {
    const none: CompanyRemainingInput = {
      ...withoutBudget,
      totals: {
        ...withoutBudget.totals!,
        budget: { total: "0.00", spent: "609427.01", spent_on_budgeted: "0.00", remaining: "0.00", site_count: 9, budgeted_site_count: 0 },
      },
    };
    renderIt(none, formatMoney("0.00"));
    expect(screen.queryByRole("button", { name: NAME })).toBeNull();
  });

  it("while the answer loads: grey parts, never a 0,00 €", async () => {
    renderIt(null, formatMoney("451572.99"));
    await open();
    expect(screen.getByTestId("company-explainer-loading")).toBeTruthy();
    expect(screen.queryByTestId("company-explainer-equation")).toBeNull();
  });

  it("the error state, with “Thử lại”, when the served remaining does not print as the hero's figure", async () => {
    const onRetry = vi.fn();
    renderIt(company, formatMoney("451572.98"), { onRetry });
    await open();
    expect(screen.getByTestId("company-explainer-error")).toBeTruthy();
    expect(screen.queryByTestId("company-explainer-equation")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("the error state when a site failed or the rows do not add up", async () => {
    const failed: CompanyRemainingInput = { ...company, sites: nine.map((s, i) => (i === 0 ? { ...s, status: "failed" as const } : s)) };
    const { unmount } = renderIt(failed, formatMoney("451572.99"));
    await open();
    expect(screen.getByTestId("company-explainer-error")).toBeTruthy();
    unmount();

    const gap: CompanyRemainingInput = {
      ...company,
      sites: nine.map((s) => (s.id === "s-vit" ? site("s-vit", "Nhà 5 – Vitry", "185000.00", "94724.31", "90275.69") : s)),
    };
    renderIt(gap, formatMoney("451572.99"));
    await open();
    expect(screen.getByTestId("company-explainer-error")).toBeTruthy();
    expect(screen.queryByTestId("company-explainer-table")).toBeNull();
  });
});
