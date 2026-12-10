import type { LaborByMonthResponse } from "@/lib/dashboard/site-blocks";
import type { LaborMonthlySummaryResponse } from "@/types/labor";

/** Nhà 5 – Vitry, live on :5100 (GET, owner) at 02:34Z on 09/12/2026. */
export const VITRY_OWED: LaborByMonthResponse = {
  as_of: "2026-12-09",
  by_month: [
    { month: "2026-09", earned: "25212.50", paid: "25212.50", owed: "0.00", overpaid: "0.00" },
    { month: "2026-10", earned: "26145.00", paid: "26645.00", owed: "0.00", overpaid: "500.00" },
    { month: "2026-11", earned: "22662.50", paid: "13945.00", owed: "8717.50", overpaid: "0.00" },
    { month: "2026-12", earned: "5032.50", paid: "0.00", owed: "5032.50", overpaid: "0.00" },
  ],
  totals: { earned: "79052.50", paid: "65802.50", owed: "13750.00", overpaid: "500.00" },
  total_owed: "13750.00",
};

const worker = (i: number) => ({ worker_id: `w${i}`, worker_name: `Thợ ${i}`, days_worked: 9, total_cost: 1500 });
export const VITRY_MONTHLY: LaborMonthlySummaryResponse = {
  rows: [
    { year: 2026, month: 12, total_days: 29.5, total_cost: 5032.5, workers: Array.from({ length: 8 }, (_, i) => worker(i)) },
    { year: 2026, month: 11, total_days: 136, total_cost: 22662.5, workers: Array.from({ length: 14 }, (_, i) => worker(i)) },
    { year: 2026, month: 10, total_days: 170, total_cost: 26145, workers: Array.from({ length: 15 }, (_, i) => worker(i)) },
    { year: 2026, month: 9, total_days: 163, total_cost: 25212.5, workers: Array.from({ length: 12 }, (_, i) => worker(i)) },
  ],
};
