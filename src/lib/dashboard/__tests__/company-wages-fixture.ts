/**
 * The overview answer's wages parts for Xây Dựng Minh An as :5100 served
 * them on 09/12/2026 (seed of 08/12/2026): nine sites, Nanterre owes nothing,
 * Créteil only in 11/2026. Only the fields "Lương chưa trả" by site and month reads.
 */
const site = (id: string, name: string, total: string, byMonth: [string, string][]) => ({
  id,
  name,
  status: "ok" as const,
  labor_unpaid: { total, by_month: byMonth.map(([month, amount]) => ({ month, amount })) },
});

export const wagesSites = [
  site("nanterre", "15 rue des Fontenelles, 92000 Nanterre", "0.00", []),
  site("ivry", "27 rue Marat, 94200 Ivry-sur-Seine", "12017.50", [["2026-11", "6507.50"], ["2026-12", "5510.00"]]),
  site("fontenay", "4 allée des Tilleuls, 94120 Fontenay-sous-Bois", "7670.00", [["2026-11", "3940.00"], ["2026-12", "3730.00"]]),
  site("creteil", "41 avenue du Général Leclerc, 94000 Créteil", "2067.50", [["2026-11", "2067.50"]]),
  site("vincennes", "Appart Vincennes", "13582.50", [["2026-11", "8360.00"], ["2026-12", "5222.50"]]),
  site("boulogne", "Boulogne – Duplex", "16742.50", [["2026-11", "11070.00"], ["2026-12", "5672.50"]]),
  site("montreuil", "Montreuil – Boulangerie", "16537.50", [["2026-11", "11080.00"], ["2026-12", "5457.50"]]),
  site("vitry", "Nhà 5 – Vitry", "13750.00", [["2026-11", "8717.50"], ["2026-12", "5032.50"]]),
  site("saintmaur", "Saint-Maur – Pavillon", "15807.50", [["2026-11", "9067.50"], ["2026-12", "6740.00"]]),
];

export const wagesAnswer = {
  company_id: "c-1",
  as_of: "2026-12-09",
  site_count: 9,
  failed_sites: [] as { id: string; name: string }[],
  totals: {
    labor_unpaid: { total: "98175.00", by_month: [{ month: "2026-11", amount: "60810.00" }, { month: "2026-12", amount: "37365.00" }] },
  },
  sites: wagesSites as unknown[],
};
