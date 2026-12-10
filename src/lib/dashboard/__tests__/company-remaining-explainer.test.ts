/**
 * The parts of the company "Còn lại để chi" (S3-WEB-20 piece 2, tl-plan §8.1)
 * on the overview answer of the seed company with nine sites, as served on
 * :5100 on 09/12/2026 and drawn in D3's `con-lai-de-chi-company-1280`:
 * 1 061 000,00 € − 609 427,01 € = 451 572,99 €, the nine rows largest "Đã chi"
 * first, the personal-purse line 20 511,41 € · 8 công trình, unpaid wages
 * 98 175,00 € for the box. Then C12 (a site without a budget, W3-1), over the
 * budget, no budget at all, a failed site, and every check that gives the error
 * state.
 */
import { describe, it, expect } from "vitest";
import {
  buildCompanyRemainingExplainer,
  type CompanyRemainingInput,
  type CompanyRemainingSite,
} from "@/lib/dashboard/company-remaining-explainer";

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

/** Boulogne without a budget: the totals the server would give for b = 8, k = 1. */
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

const ids = (rows: { id: string }[]) => rows.map((r) => r.id);

describe("buildCompanyRemainingExplainer", () => {
  it("nine sites: the three served strings, the rows largest “Đã chi” first, the two lines", () => {
    const model = buildCompanyRemainingExplainer(company);
    expect(model.status).toBe("ready");
    if (model.status !== "ready") return;
    expect([model.total, model.spent, model.remaining]).toEqual(["1061000.00", "609427.01", "451572.99"]);
    expect(model.overBudget).toBe(false);
    expect([model.siteCount, model.budgetedSiteCount, model.unbudgetedSiteCount]).toEqual([9, 9, 0]);
    // D3's table: Saint-Maur, Ivry, Vitry, Vincennes, Créteil, Montreuil, Nanterre, Boulogne, Fontenay.
    expect(ids(model.rows)).toEqual(["s-stm", "s-ivr", "s-vit", "s-vin", "s-cre", "s-mon", "s-nan", "s-bou", "s-fon"]);
    expect(model.rows[0]).toEqual({
      id: "s-stm",
      name: "Saint-Maur – Pavillon",
      budget: "240000.00",
      spent: "138216.18",
      remaining: "101783.82",
      overBudget: false,
    });
    expect(model.personal).toEqual({ total: "20511.41", siteCount: 8 });
    expect(model.laborUnpaid).toBe("98175.00");
    expect(model.asOf).toBe("2026-12-09");
  });

  it("C12, a site without a budget: b = 8, k = 1, its row keeps its place with no budget and no remaining", () => {
    const model = buildCompanyRemainingExplainer(withoutBudget);
    expect(model.status).toBe("ready");
    if (model.status !== "ready") return;
    expect([model.total, model.spent, model.remaining]).toEqual(["911000.00", "587246.95", "323753.05"]);
    expect([model.budgetedSiteCount, model.unbudgetedSiteCount]).toEqual([8, 1]);
    expect(ids(model.rows)).toEqual(["s-stm", "s-ivr", "s-vit", "s-vin", "s-cre", "s-mon", "s-nan", "s-bou", "s-fon"]);
    expect(model.rows[7]).toEqual({
      id: "s-bou",
      name: "Boulogne – Duplex",
      budget: null,
      spent: "22180.06",
      remaining: null,
      overBudget: false,
    });
    // The served personal figure counts every site: no line under "Đã chi ở 8 công trình đó" (the no-budget drawing).
    expect(model.personal).toBeNull();
    expect(model.laborUnpaid).toBe("98175.00");
  });

  it("over the budget: the served negative remaining, the company and the site marked", () => {
    const over: CompanyRemainingInput = {
      ...company,
      totals: {
        ...company.totals!,
        budget: { ...company.totals!.budget, total: "50000.00", remaining: "-4120.00", spent: "54120.00", spent_on_budgeted: "54120.00", site_count: 1, budgeted_site_count: 1 },
      },
      sites: [site("s-1", "Một", "50000.00", "54120.00", "-4120.00")],
    };
    const model = buildCompanyRemainingExplainer(over);
    expect(model.status).toBe("ready");
    if (model.status !== "ready") return;
    expect(model.remaining).toBe("-4120.00");
    expect(model.overBudget).toBe(true);
    expect(model.rows[0].overBudget).toBe(true);
  });

  it("no site with a budget: no (i)", () => {
    const none: CompanyRemainingInput = {
      ...company,
      totals: {
        ...company.totals!,
        budget: { total: "0.00", spent: "22180.06", spent_on_budgeted: "0.00", remaining: "0.00", site_count: 1, budgeted_site_count: 0 },
      },
      sites: [site("s-bou", "Boulogne – Duplex", null, "22180.06", null)],
    };
    expect(buildCompanyRemainingExplainer(none)).toEqual({ status: "none" });
  });

  it("a failed site (totals null, the site has no figure): the error state, never a partial equation", () => {
    const failed: CompanyRemainingInput = {
      ...company,
      totals: null,
      sites: [...nine.slice(1), { id: "s-nan", name: "15 rue des Fontenelles, 92000 Nanterre", status: "failed", budget: null }],
    };
    expect(buildCompanyRemainingExplainer(failed)).toEqual({ status: "error", reason: "failed" });
  });

  it("the columns must give the totals to the cent: one cent off is the error state", () => {
    const offRow = { ...company, sites: nine.map((s) => (s.id === "s-vit" ? site("s-vit", "Nhà 5 – Vitry", "185000.00", "94724.31", "90275.69") : s)) };
    expect(buildCompanyRemainingExplainer(offRow)).toEqual({ status: "error", reason: "mismatch" });
    const offRemaining = { ...company, sites: nine.map((s) => (s.id === "s-vit" ? site("s-vit", "Nhà 5 – Vitry", "185000.00", "94724.30", "90275.71") : s)) };
    expect(buildCompanyRemainingExplainer(offRemaining)).toEqual({ status: "error", reason: "mismatch" });
    const offEquation = {
      ...company,
      totals: { ...company.totals!, budget: { ...company.totals!.budget, remaining: "451573.00" } },
    };
    expect(buildCompanyRemainingExplainer(offEquation)).toEqual({ status: "error", reason: "mismatch" });
    const offCount = {
      ...company,
      totals: { ...company.totals!, budget: { ...company.totals!.budget, site_count: 10 } },
    };
    expect(buildCompanyRemainingExplainer(offCount)).toEqual({ status: "error", reason: "mismatch" });
    const offBudgeted = { ...withoutBudget, totals: { ...withoutBudget.totals!, budget: { ...withoutBudget.totals!.budget, budgeted_site_count: 9 } } };
    expect(buildCompanyRemainingExplainer(offBudgeted)).toEqual({ status: "error", reason: "mismatch" });
  });

  it("an unreadable amount, a missing day or a half budget: the error state", () => {
    const badAmount = { ...company, totals: { ...company.totals!, budget: { ...company.totals!.budget, total: "1 061 000,00" } } };
    expect(buildCompanyRemainingExplainer(badAmount)).toEqual({ status: "error", reason: "missing" });
    expect(buildCompanyRemainingExplainer({ ...company, as_of: "" })).toEqual({ status: "error", reason: "missing" });
    const half = { ...company, sites: nine.map((s) => (s.id === "s-fon" ? site("s-fon", "4 allée des Tilleuls, 94120 Fontenay-sous-Bois", "18000.00", "8296.80", null) : s)) };
    expect(buildCompanyRemainingExplainer(half)).toEqual({ status: "error", reason: "missing" });
  });

  it("the two lines are left out when not served or at 0,00 €", () => {
    const bare: CompanyRemainingInput = { ...company, totals: { budget: company.totals!.budget } };
    const model = buildCompanyRemainingExplainer(bare);
    expect(model.status === "ready" && [model.personal, model.laborUnpaid]).toEqual([null, null]);
    const zero = { ...company, totals: { ...company.totals!, personal_spent: { total: "0.00", site_count: 0 } } };
    const z = buildCompanyRemainingExplainer(zero);
    expect(z.status === "ready" && z.personal).toBeNull();
  });
});
