/**
 * Table "Các công trình" (S3-WEB-17): order, reasons, C1 (money never wraps,
 * names break only at spaces) and the total row from the tiles' totals.
 * Figures are the 08/12/2026 seed of design/company-overview/.
 */
import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import vi_messages from "@/messages/vi.json";
import fr_messages from "@/messages/fr.json";
import type { CompanyTiles, CompanyTilesModel } from "@/lib/dashboard/company-overview";
import { companySites, type CompanySitesModel } from "@/lib/dashboard/company-sites-table";
import { CompanySitesTable } from "../company-sites-table";

const plain = (el: Element | null) => (el?.textContent ?? "").replace(/\s/g, " ");
const zero = { count: 0, total: "0.00" };

function site(id: string, name: string, o: Record<string, unknown> = {}) {
  return {
    id,
    name,
    status: "ok",
    budget: { remaining: "10000.00", spent: "40000.00", total: "50000.00", used_pct: 80 },
    labor_unpaid: { total: "0.00", by_month: [] },
    client_owed: { all: zero, not_due: zero, overdue: { count: 0, max_days: null, total: "0.00" } },
    refunds: { company_owes: zero, bank_owes: zero },
    purses: { company: "0.00", personal: "0.00" },
    personal_spent: "0.00",
    ...o,
  };
}

const montreuil = site("s-mo", "Montreuil – Boulangerie", {
  budget: { remaining: "41259.72", spent: "50740.28", total: "92000.00", used_pct: 55.15 },
  labor_unpaid: { total: "16537.50", by_month: [] },
  client_owed: { all: { count: 1, total: "27600.00" }, not_due: zero, overdue: { count: 1, max_days: 10, total: "27600.00" } },
  refunds: { company_owes: { count: 1, total: "117.60" }, bank_owes: { count: 1, total: "117.60" } },
  purses: { company: "-22682.68", personal: "-757.60" },
});
const ivry = site("s-iv", "27 rue Marat, 94200 Ivry-sur-Seine", {
  budget: { remaining: "16458.58", spent: "95541.42", total: "112000.00", used_pct: 85.3 },
  labor_unpaid: { total: "12017.50", by_month: [] },
  client_owed: { all: { count: 1, total: "39200.00" }, not_due: zero, overdue: { count: 1, max_days: 25, total: "39200.00" } },
  purses: { company: "-53878.77", personal: "-5972.13" },
});
const boulogne = site("s-bo", "Boulogne – Duplex", { labor_unpaid: { total: "16742.50", by_month: [] } });
const saintMaur = site("s-sm", "Saint-Maur – Pavillon", {
  labor_unpaid: { total: "15807.50", by_month: [] },
  client_owed: { all: { count: 2, total: "48117.80" }, not_due: { count: 2, total: "48117.80" }, overdue: { count: 0, max_days: null, total: "0.00" } },
});
const nanterre = site("s-na", "15 rue des Fontenelles, 92000 Nanterre");

/** The answer as served: `site_count` is every site, the failed ones included. */
const answer = (sites: unknown[], failed: unknown[] = []) => ({
  site_count: sites.filter((s) => (s as { status?: string }).status !== "failed").length + failed.length,
  sites,
  failed_sites: failed,
});
/** A site the server could not read, as `sites[]` carries it (overview.py `_failed_row`). */
const failedRow = (id: string, name: string) => ({
  id,
  name,
  status: "failed",
  budget: null,
  personal_spent: null,
  labor_unpaid: null,
  client_owed: null,
  refunds: null,
  purses: null,
});

const tiles = {
  status: "ready",
  tiles: {
    hero: { sites: 9 },
    labor: { months: [], total: { text: "98175.00", cents: 9817500 } },
    clientOwed: {
      overdue: { text: "66800.00", cents: 6680000, count: 2 },
      notDue: { text: "85187.49", cents: 8518749, count: 2 },
      total: { text: "151987.49", cents: 15198749 },
    },
    refunds: {
      company: { text: "12368.91", cents: 1236891, count: 20, sites: 8 },
      bank: { text: "12029.19", cents: 1202919, count: 22, sites: 7 },
    },
    funds: {
      company: {
        above: { amount: { text: "64375.53", cents: 6437553 }, sites: 5 },
        below: { amount: { text: "-94906.68", cents: -9490668 }, sites: 4 },
      },
      personal: {
        above: { amount: { text: "2039.68", cents: 203968 }, sites: 1 },
        below: { amount: { text: "-15168.57", cents: -1516857 }, sites: 7 },
      },
    },
  } as unknown as CompanyTiles,
} as CompanyTilesModel;

function show(sites: CompanySitesModel | null, locale: "vi" | "fr" = "vi", t: CompanyTilesModel | null = tiles) {
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === "vi" ? vi_messages : fr_messages}>
      <CompanySitesTable sites={sites} tiles={t} asOf="2026-12-08" siteHref={(id) => `/${locale}/projects/${id}`} />
    </NextIntlClientProvider>,
  );
}

describe("companySites", () => {
  it("puts the sites that need attention first, then the larger Lương chưa trả, then the name", () => {
    const model = companySites(answer([nanterre, saintMaur, ivry, boulogne, montreuil]));
    expect(model.status).toBe("ready");
    if (model.status !== "ready") return;
    expect(model.rows.map((r) => r.id)).toEqual(["s-mo", "s-iv", "s-bo", "s-sm", "s-na"]);
    expect(model.rows[0].reasons).toEqual([{ kind: "overdue", count: 1, amount: { text: "27600.00", cents: 2760000 } }]);
  });

  it("names a site over budget once (not also near), and one at 90 % as near", () => {
    const over = site("s-ov", "Over", { budget: { remaining: "-100.00", spent: "1100.00", total: "1000.00", used_pct: 110 } });
    const near = site("s-ne", "Near", { budget: { remaining: "100.00", spent: "900.00", total: "1000.00", used_pct: 90 } });
    const model = companySites(answer([near, over, nanterre]));
    if (model.status !== "ready") throw new Error("not ready");
    expect(model.rows.map((r) => [r.id, r.reasons.map((x) => x.kind)])).toEqual([
      ["s-ne", ["near"]],
      ["s-ov", ["over"]],
      ["s-na", []],
    ]);
  });

  it("refuses an amount it cannot read rather than guess", () => {
    expect(companySites(answer([site("s-x", "X", { purses: { company: "12", personal: "0.00" } })]))).toEqual({ status: "error" });
  });

  it("reads a failed site from `failed_sites`, not as a row of figures, as the server sends it in `sites` too", () => {
    const iv = { id: "s-iv", name: "27 rue Marat, 94200 Ivry-sur-Seine" };
    const model = companySites(answer([montreuil, failedRow(iv.id, iv.name), boulogne], [iv]));
    expect(model).toMatchObject({ status: "ready", failed: 1, failedSites: [iv] });
    if (model.status !== "ready") return;
    expect(model.rows.map((r) => r.id)).toEqual(["s-mo", "s-bo"]);
    // A failed row that `failed_sites` does not name is refused.
    expect(companySites(answer([montreuil, failedRow("s-x", "X")]))).toEqual({ status: "error" });
  });

  it("refuses an answer whose rows and failed sites are not the answer's own site_count, with or without totals", () => {
    const withN = (n: number) => ({ ...answer([montreuil, boulogne]), site_count: n });
    expect(companySites(withN(2)).status).toBe("ready");
    expect(companySites(withN(3))).toEqual({ status: "error" });
    // A site failed: no totals, and the count still holds (2 rows + 1 failed = 3).
    const iv = { id: "s-iv", name: "27 rue Marat, 94200 Ivry-sur-Seine" };
    const failedAnswer = { ...answer([montreuil, failedRow(iv.id, iv.name), boulogne], [iv]), totals: null };
    expect(failedAnswer.site_count).toBe(3);
    expect(companySites(failedAnswer).status).toBe("ready");
    expect(companySites({ ...failedAnswer, site_count: 2 })).toEqual({ status: "error" });
    expect(companySites({ sites: [montreuil], failed_sites: [] })).toEqual({ status: "error" });
  });
});

describe("CompanySitesTable", () => {
  it("C1: −153 878,77 € in both purses stays on one line in French, every money column has its minimum width", () => {
    const deep = site("s-dp", "Chantier Saint-Denis-sur-Seine", { purses: { company: "-153878.77", personal: "-153878.77" } });
    const { container } = show(companySites(answer([deep])), "fr");
    const cell = container.querySelector("[data-purse]") as HTMLElement;
    const [amount, personal] = Array.from(cell.querySelectorAll("span"));
    expect(plain(amount)).toBe("−153 878,77 €");
    expect(amount.className).toContain("whitespace-nowrap");
    expect(plain(personal)).toBe("perso −153 878,77 €");
    expect(personal.className).toContain("whitespace-nowrap");
    const moneyHeads = Array.from(container.querySelectorAll("th[data-money-col]"));
    // From 1440 px the widths of C1; below, four are one step narrower so a name keeps two lines at 1280.
    expect(moneyHeads.map((th) => (th.className.match(/(?:^|\s)((?:min-\[1440px\]:)?w-\[[\d.]+rem\])/g) ?? []).map((w) => w.trim()).join(" "))).toEqual([
      "w-[7.5rem] min-[1440px]:w-[8.5rem]",
      "w-[9rem]",
      "w-[7.5rem] min-[1440px]:w-[8.5rem]",
      "w-[7.5rem] min-[1440px]:w-[8.5rem]",
      "w-[9rem] min-[1440px]:w-[10rem]",
    ]);
    expect(plain(container)).not.toMatch(/société/i);
  });

  it("C1: a name breaks only at its spaces, the link's name is the full name, the pill may wrap", () => {
    const { container } = show(companySites(answer([ivry])));
    const link = screen.getByRole("link", { name: "27 rue Marat, 94200 Ivry-sur-Seine" });
    expect(link.getAttribute("href")).toBe("/vi/projects/s-iv");
    const words = Array.from(link.querySelectorAll("span")).map((s) => [s.textContent, s.className]);
    expect(words).toContainEqual(["Ivry-sur-Seine", "whitespace-nowrap"]);
    const pill = container.querySelector("[data-reasons] li") as HTMLElement;
    expect(plain(pill)).toBe("1 hóa đơn khách quá hạn · 39 200,00 €");
    expect(pill.className).not.toContain("nowrap");
  });

  it("a plain click on a site's name opens the site here, as today's card does; a new-tab click follows the link", () => {
    const onOpenSite = vi.fn();
    render(
      <NextIntlClientProvider locale="vi" messages={vi_messages}>
        <CompanySitesTable sites={companySites(answer([montreuil]))} tiles={tiles} asOf="2026-12-08" siteHref={(id) => `/vi/dashboard?project=${id}`} onOpenSite={onOpenSite} />
      </NextIntlClientProvider>,
    );
    const link = screen.getByRole("link", { name: "Montreuil – Boulangerie" });
    expect(link).toHaveAttribute("href", "/vi/dashboard?project=s-mo");
    // Read whether the page kept the browser's own action, then stop it (jsdom cannot open a tab).
    const kept: boolean[] = [];
    const hold = (e: Event) => {
      kept.push(!e.defaultPrevented);
      e.preventDefault();
    };
    document.addEventListener("click", hold);
    fireEvent.click(link, { ctrlKey: true });
    fireEvent.click(link, { metaKey: true });
    expect(onOpenSite).not.toHaveBeenCalled();
    fireEvent.click(link);
    document.removeEventListener("click", hold);
    expect(kept).toEqual([true, true, false]);
    expect(onOpenSite).toHaveBeenCalledTimes(1);
    expect(onOpenSite).toHaveBeenCalledWith("s-mo");
  });

  it("shows each cell of a row as drawn", () => {
    const { container } = show(companySites(answer([montreuil, saintMaur])));
    const row = container.querySelector('[data-site="s-mo"]') as HTMLElement;
    const cells = within(row).getAllByRole("cell").map((td) => plain(td));
    expect(cells).toEqual([
      "16 537,50 €",
      "27 600,00 €quá hạn 10 ngày",
      "117,60 €1 khoản",
      "117,60 €1 khoản",
      "−22 682,68 €cá nhân −757,60 €",
      "1 hóa đơn khách quá hạn · 27 600,00 €",
    ]);
    // Below 1280 the same pill stands under the name (D1 company-1024); the column shows from 1280.
    expect(plain(within(row).getByRole("rowheader"))).toBe("Montreuil – Boulangerie55 % ngân sách · còn 41 259,72 €1 hóa đơn khách quá hạn · 27 600,00 €");
    const other = container.querySelector('[data-site="s-sm"]') as HTMLElement;
    expect(plain(within(other).getAllByRole("cell")[1])).toBe("48 117,80 €chưa đến hạn");
    expect(plain(within(other).getAllByRole("cell")[5])).toBe("Ổn");
  });

  it("D1 company-1024: 'Cần chú ý' is a column from 1280 only; below it the same pills, or 'Ổn', stand under the name, never a second row", () => {
    const { container } = show(companySites(answer([montreuil, saintMaur])));
    const head = container.querySelector("th[data-attention-col]") as HTMLElement;
    expect(plain(head)).toBe("Cần chú ý");
    expect(head.className.split(" ")).toEqual(expect.arrayContaining(["hidden", "xl:table-cell"]));
    const mo = container.querySelector('[data-site="s-mo"]') as HTMLElement;
    const cell = mo.querySelector("[data-reasons]") as HTMLElement;
    expect(cell.className.split(" ")).toEqual(expect.arrayContaining(["hidden", "xl:table-cell"]));
    const inline = mo.querySelector("th [data-reasons-inline]") as HTMLElement;
    expect(inline.className.split(" ")).toContain("xl:hidden");
    expect(plain(inline)).toBe(plain(cell));
    expect(plain(inline)).toBe("1 hóa đơn khách quá hạn · 27 600,00 €");
    const sm = container.querySelector('[data-site="s-sm"]') as HTMLElement;
    expect(plain(sm.querySelector("th [data-reasons-inline]"))).toBe("Ổn");
    // One row per site: the pill is in the name cell, not in a row of its own.
    expect(container.querySelectorAll("tbody tr")).toHaveLength(2);
    const lastTotal = container.querySelector("[data-total] td:last-child") as HTMLElement;
    expect(lastTotal.className.split(" ")).toEqual(expect.arrayContaining(["hidden", "xl:table-cell"]));
  });

  it("PO W5-2: 'Khách còn nợ' is always all; red with days only when all of it is late, else plain over 'quá hạn {overdue}'", () => {
    const partLate = site("s-pl", "Créteil – Bureaux", {
      client_owed: {
        all: { count: 3, total: "50000.00" },
        not_due: { count: 2, total: "30000.00" },
        overdue: { count: 1, max_days: 12, total: "20000.00" },
      },
    });
    const { container } = show(companySites(answer([partLate, montreuil])));
    const part = within(container.querySelector('[data-site="s-pl"]') as HTMLElement).getAllByRole("cell");
    expect(plain(part[1])).toBe("50 000,00 €quá hạn 20 000,00 €");
    expect(part[1].querySelector("[style]")).toBeNull();
    expect(plain(part[5])).toBe("1 hóa đơn khách quá hạn · 20 000,00 €");
    const whole = within(container.querySelector('[data-site="s-mo"]') as HTMLElement).getAllByRole("cell");
    expect(plain(whole[1])).toBe("27 600,00 €quá hạn 10 ngày");
    expect((whole[1].querySelector("b") as HTMLElement).style.color).toBe("var(--negative-ink)");
  });

  it("prints the tiles' totals in the total row, the purse split with the Q1 tile's own + (po.md §3, gate 1a)", () => {
    const { container } = show(companySites(answer([montreuil, saintMaur])));
    const total = container.querySelector("[data-total]") as HTMLElement;
    // The server's n (tiles.hero.sites), not the two rows given here (TL 00:46Z).
    expect(plain(total.querySelector("th"))).toBe("9 công trình");
    expect(plain(total.querySelector("[data-purse-total]"))).toBe(
      "dư +64 375,53 €âm −94 906,68 €cá nhândư +2 039,68 €âm −15 168,57 €",
    );
    expect(plain(total)).toContain("151 987,49 €quá hạn 66 800,00 €");
    // A site's own purse never has a "+"; the two sides of a purse are never netted.
    expect(plain(container.querySelector("tbody"))).not.toContain("+");
    for (const net of ["30 531,15", "13 128,89", "43 660,04"]) expect(plain(container)).not.toContain(net);
  });

  it("PO W5-4: a site from 90 % reads 'Gần hết ngân sách (từ 90 %)'; its percent stays in the name cell", () => {
    const near = site("s-ne", "Near", { budget: { remaining: "100.00", spent: "900.00", total: "1000.00", used_pct: 90 } });
    const { container } = show(companySites(answer([near])));
    const row = container.querySelector('[data-site="s-ne"]') as HTMLElement;
    expect(plain(within(row).getAllByRole("cell")[5])).toBe("Gần hết ngân sách (từ 90 %)");
    expect(plain(within(row).getByRole("rowheader"))).toBe("Near90 % ngân sách · còn 100,00 €Gần hết ngân sách (từ 90 %)");
  });

  it("W3-1b: a site without a budget says 'Chưa có ngân sách' where the meter stands, no percent, same order", () => {
    const noBudget = site("s-nb", "Appart Vincennes", { budget: { total: null, spent: "1000.00", remaining: null, used_pct: null } });
    const model = companySites(answer([nanterre, noBudget, boulogne]));
    if (model.status !== "ready") throw new Error("not ready");
    expect(model.rows.map((r) => r.id)).toEqual(["s-bo", "s-na", "s-nb"]); // same rules: Lương chưa trả, then the name
    const { container } = show(model);
    const row = container.querySelector('[data-site="s-nb"]') as HTMLElement;
    expect(plain(row.querySelector("[data-no-budget]"))).toBe("Chưa có ngân sách");
    expect(plain(row.querySelector("th"))).not.toMatch(/%/);
    expect(row.querySelector("th i")).toBeNull();
    expect(plain(row.querySelector("[data-reasons]"))).toBe("Ổn");
  });

  it("a site the server could not read: its row says 'Không tải được' with 'Thử lại', after the read rows, no figure", () => {
    const onRetry = vi.fn();
    const iv = { id: "s-iv", name: "27 rue Marat, 94200 Ivry-sur-Seine" };
    const model = companySites(answer([montreuil, failedRow(iv.id, iv.name), boulogne], [iv]));
    const { container } = render(
      <NextIntlClientProvider locale="vi" messages={vi_messages}>
        <CompanySitesTable sites={model} tiles={tiles} asOf="2026-12-08" siteHref={(id) => `/vi/projects/${id}`} onRetry={onRetry} />
      </NextIntlClientProvider>,
    );
    const rows = Array.from(container.querySelectorAll("tbody tr"));
    expect(rows.map((r) => r.getAttribute("data-site"))).toEqual(["s-mo", "s-bo", "s-iv"]);
    const failed = container.querySelector('[data-failed]')!;
    expect(within(failed as HTMLElement).getByRole("link", { name: "27 rue Marat, 94200 Ivry-sur-Seine" })).toHaveAttribute("href", "/vi/projects/s-iv");
    expect(plain(failed.querySelector("td"))).toBe("Không tải đượcThử lại");
    expect(failed.textContent).not.toMatch(/€/);
    // D1 company-1024: the message spans the five money columns; the "Cần chú ý" cell
    // after it shows from 1280 only, as its column does, so no row has a column more.
    const cells = failed.querySelectorAll("td");
    expect(cells).toHaveLength(2);
    expect(cells[0]).toHaveAttribute("colspan", "5");
    expect(cells[1].className.split(" ")).toEqual(expect.arrayContaining(["hidden", "xl:table-cell"]));
    fireEvent.click(within(failed as HTMLElement).getByRole("button", { name: "Thử lại 27 rue Marat, 94200 Ivry-sur-Seine" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(container.querySelector("[data-total]")).toBeNull();
  });

  it("refuses a failed site without its name rather than draw an empty row", () => {
    expect(companySites(answer([montreuil], [{ id: "s-x" }]))).toEqual({ status: "error" });
  });

  it("shows no total row while a site is missing", () => {
    const { container } = show(companySites(answer([montreuil], [{ id: "s-x", name: "X" }])));
    expect(screen.getByRole("status").textContent).toBe("Chưa đủ số: thiếu 1 công trình");
    expect(container.querySelector("[data-total]")).toBeNull();
  });

  it("says when the company has no site, and draws grey blocks while loading", () => {
    show(companySites(answer([])));
    expect(screen.getByText("Công ty này chưa có công trình")).toBeTruthy();
    const { container } = show(null);
    expect(container.querySelector('[aria-busy="true"]')).toBeTruthy();
    expect(plain(container)).not.toContain("0,00 €");
  });
});
