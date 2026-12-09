/**
 * "Lương chưa trả" by site and month (S3-WEB-17, §17.5 item 6, PO W6-16 (2)):
 * every figure served, nothing added up for the page; the sums here check that
 * the months and the rows give the tile to the cent.
 */
import { describe, it, expect } from "vitest";
import { companyWagesBySite } from "../company-wages-by-site";
import { overviewCents } from "../company-overview";
import { wagesAnswer, wagesSites } from "./company-wages-fixture";

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

describe("companyWagesBySite", () => {
  it("lists the company's months and one row per site with a debt, largest first", () => {
    const m = companyWagesBySite(wagesAnswer);
    if (m.status !== "ready") throw new Error(m.status);
    expect(m.months?.map((x) => [x.month, x.amount.text])).toEqual([
      ["2026-11", "60810.00"],
      ["2026-12", "37365.00"],
    ]);
    expect(m.rows.map((r) => [r.name, r.total.text])).toEqual([
      ["Boulogne – Duplex", "16742.50"],
      ["Montreuil – Boulangerie", "16537.50"],
      ["Saint-Maur – Pavillon", "15807.50"],
      ["Nhà 5 – Vitry", "13750.00"],
      ["Appart Vincennes", "13582.50"],
      ["27 rue Marat, 94200 Ivry-sur-Seine", "12017.50"],
      ["4 allée des Tilleuls, 94120 Fontenay-sous-Bois", "7670.00"],
      ["41 avenue du Général Leclerc, 94000 Créteil", "2067.50"],
    ]);
    // Nanterre owes nothing: no row.
    expect(m.rows.some((r) => r.id === "nanterre")).toBe(false);
    // Every month of the company on every row, 0,00 € where the site has none (Créteil, as drawn).
    expect(m.rows.at(-1)!.months.map((x) => [x.month, x.amount.text])).toEqual([
      ["2026-11", "2067.50"],
      ["2026-12", "0.00"],
    ]);
    expect(m.failed).toEqual([]);
  });

  it("gives the tile to the cent: the months and the rows each add up to 98 175,00 €", () => {
    const m = companyWagesBySite(wagesAnswer);
    if (m.status !== "ready") throw new Error(m.status);
    const tile = overviewCents(wagesAnswer.totals.labor_unpaid.total)!;
    expect(m.months!.reduce((c, x) => c + x.amount.cents, 0)).toBe(tile);
    expect(m.rows.reduce((c, r) => c + r.total.cents, 0)).toBe(tile);
    for (const month of m.months!) {
      expect(m.rows.reduce((c, r) => c + r.months.find((x) => x.month === month.month)!.amount.cents, 0)).toBe(month.amount.cents);
    }
    for (const r of m.rows) expect(r.months.reduce((c, x) => c + x.amount.cents, 0)).toBe(r.total.cents);
  });

  it("refuses an answer that does not add up, never a guess", () => {
    const siteOff = clone(wagesAnswer);
    (siteOff.sites[1] as { labor_unpaid: { total: string } }).labor_unpaid.total = "12017.51";
    expect(companyWagesBySite(siteOff).status).toBe("error");

    const monthOff = clone(wagesAnswer);
    monthOff.totals.labor_unpaid.by_month[0].amount = "60810.01";
    monthOff.totals.labor_unpaid.total = "98175.01";
    expect(companyWagesBySite(monthOff).status).toBe("error");

    const unreadable = clone(wagesAnswer);
    (unreadable.sites[2] as { labor_unpaid: { total: unknown } }).labor_unpaid.total = 7670;
    expect(companyWagesBySite(unreadable).status).toBe("error");
    expect(companyWagesBySite(null).status).toBe("error");
  });

  it("names a site the server could not read and shows no company month while it is missing", () => {
    const partial = clone(wagesAnswer);
    partial.failed_sites = [{ id: "vitry", name: "Nhà 5 – Vitry" }];
    (partial as { totals: unknown }).totals = null;
    partial.sites = partial.sites.map((s) =>
      (s as { id: string }).id === "vitry"
        ? { id: "vitry", name: "Nhà 5 – Vitry", status: "failed", labor_unpaid: null }
        : s,
    );
    const m = companyWagesBySite(partial);
    if (m.status !== "ready") throw new Error(m.status);
    expect(m.months).toBeNull();
    expect(m.failed).toEqual([{ id: "vitry", name: "Nhà 5 – Vitry" }]);
    expect(m.rows).toHaveLength(7);
    expect(m.rows.some((r) => r.id === "vitry")).toBe(false);
  });

  it("has no row when nobody is owed", () => {
    const none = clone(wagesAnswer);
    none.totals.labor_unpaid = { total: "0.00", by_month: [] };
    none.sites = wagesSites.map((s) => ({ ...s, labor_unpaid: { total: "0.00", by_month: [] } }));
    const m = companyWagesBySite(none);
    if (m.status !== "ready") throw new Error(m.status);
    expect(m.rows).toEqual([]);
    expect(m.months).toEqual([]);
  });
});
