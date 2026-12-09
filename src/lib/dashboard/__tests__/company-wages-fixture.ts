/**
 * The overview answer's wages parts for Xây Dựng Minh An as :5100 served
 * them on 09/12/2026 (seed of 08/12/2026): nine sites, Nanterre owes nothing,
 * Créteil only in 11/2026. Only the fields "Lương chưa trả" by site and month reads.
 *
 * `wagesWorkers`: the 60 rows of `totals.labor_unpaid.workers` as :5100 served
 * them at 02:50Z on back end `7928779` (amount, months, sites), largest first;
 * the first seven names are the drawn ones (D1 company-1280), the others are
 * numbered. They add up to 98 175,00 € to the cent.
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

const owed: [string, string, string, string][] = [
  ["Đinh Văn Cường", "4202.50", "11+12", "boulogne"],
  ["Yannick Bertin", "3995.00", "11+12", "montreuil"],
  ["Manuel Sousa", "3855.00", "11+12", "vincennes"],
  ["Hoàng Văn Sơn", "3680.00", "11+12", "boulogne,vitry"],
  ["Phạm Văn Toàn", "3565.00", "11+12", "saintmaur"],
  ["Adrian Popescu", "3520.00", "11+12", "boulogne"],
  ["Phạm Đức Long", "3280.00", "11+12", "vitry"],
  ["Thợ 08", "3255.00", "11+12", "montreuil"],
  ["Thợ 09", "3240.00", "11+12", "vincennes"],
  ["Thợ 10", "3135.00", "11+12", "ivry,vitry"],
  ["Thợ 11", "3075.00", "11+12", "montreuil"],
  ["Thợ 12", "2615.00", "11+12", "saintmaur"],
  ["Thợ 13", "2575.00", "11+12", "vitry"],
  ["Thợ 14", "2362.50", "11+12", "ivry"],
  ["Thợ 15", "2330.00", "11+12", "ivry,boulogne,vitry"],
  ["Thợ 16", "2300.00", "11+12", "boulogne"],
  ["Thợ 17", "2257.50", "11+12", "montreuil"],
  ["Thợ 18", "2212.50", "11+12", "saintmaur"],
  ["Thợ 19", "2102.50", "11+12", "ivry,fontenay"],
  ["Thợ 20", "2050.00", "11+12", "ivry,vincennes"],
  ["Thợ 21", "2047.50", "11+12", "ivry,fontenay"],
  ["Thợ 22", "1800.00", "11+12", "creteil,boulogne"],
  ["Thợ 23", "1795.00", "11+12", "fontenay,creteil,boulogne,montreuil,vitry"],
  ["Thợ 24", "1740.00", "11+12", "vitry"],
  ["Thợ 25", "1625.00", "11+12", "fontenay"],
  ["Thợ 26", "1560.00", "11+12", "fontenay"],
  ["Thợ 27", "1505.00", "11+12", "creteil,vincennes,montreuil"],
  ["Thợ 28", "1500.00", "11+12", "saintmaur"],
  ["Thợ 29", "1440.00", "11+12", "ivry,boulogne"],
  ["Thợ 30", "1385.00", "11+12", "fontenay,vitry"],
  ["Thợ 31", "1370.00", "11+12", "vincennes"],
  ["Thợ 32", "1330.00", "11+12", "saintmaur"],
  ["Thợ 33", "1290.00", "11+12", "saintmaur"],
  ["Thợ 34", "1260.00", "11+12", "fontenay,vitry"],
  ["Thợ 35", "1060.00", "11+12", "montreuil,vitry"],
  ["Thợ 36", "880.00", "12", "vincennes"],
  ["Thợ 37", "880.00", "12", "montreuil"],
  ["Thợ 38", "825.00", "12", "montreuil"],
  ["Thợ 39", "825.00", "12", "vitry"],
  ["Thợ 40", "810.00", "12", "montreuil"],
  ["Thợ 41", "800.00", "12", "ivry"],
  ["Thợ 42", "800.00", "12", "saintmaur"],
  ["Thợ 43", "800.00", "11+12", "ivry,creteil"],
  ["Thợ 44", "770.00", "12", "fontenay"],
  ["Thợ 45", "742.50", "12", "saintmaur"],
  ["Thợ 46", "740.00", "12", "vincennes"],
  ["Thợ 47", "720.00", "12", "vitry"],
  ["Thợ 48", "660.00", "12", "vincennes"],
  ["Thợ 49", "600.00", "12", "saintmaur"],
  ["Thợ 50", "595.00", "12", "boulogne"],
  ["Thợ 51", "577.50", "11+12", "vincennes"],
  ["Thợ 52", "577.50", "12", "ivry"],
  ["Thợ 53", "550.00", "12", "boulogne"],
  ["Thợ 54", "525.00", "12", "ivry"],
  ["Thợ 55", "500.00", "12", "vincennes"],
  ["Thợ 56", "427.50", "12", "saintmaur"],
  ["Thợ 57", "395.00", "12", "boulogne"],
  ["Thợ 58", "385.00", "12", "saintmaur"],
  ["Thợ 59", "340.00", "12", "saintmaur"],
  ["Thợ 60", "135.00", "12", "montreuil"],
];

export const wagesWorkers = owed.map(([name, amount, months, sites], i) => ({
  key: `w-${String(i + 1).padStart(2, "0")}`,
  name,
  site_ids: sites.split(","),
  months: months.split("+").map((m) => `2026-${m}`),
  amount,
}));

export const wagesAnswer = {
  company_id: "c-1",
  as_of: "2026-12-09",
  site_count: 9,
  failed_sites: [] as { id: string; name: string }[],
  totals: {
    labor_unpaid: {
      total: "98175.00",
      by_month: [
        { month: "2026-11", amount: "60810.00" },
        { month: "2026-12", amount: "37365.00" },
      ],
      worker_count: 60,
      workers: wagesWorkers,
    },
  },
  sites: wagesSites as unknown[],
};
