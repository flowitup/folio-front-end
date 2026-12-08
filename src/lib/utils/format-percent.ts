import { formatPercent as formatPercentC6, formatShare as formatShareC6 } from "@/lib/utils/formatters";

/**
 * A whole percent from a 0–100 figure: "29 %" in every UI language (C6,
 * src/lib/utils/formatters.ts). `signed` adds "+" to a positive change:
 * "+752 %", "−56 %". `locale` is kept for the callers; the form no longer
 * depends on it.
 */
export function formatPercent(_locale: string, value: number, signed = false): string {
  return formatPercentC6(value, { signed });
}

/**
 * A share of a whole (0–100), like `formatPercent` but with one decimal below
 * 1 %, so a real 0,37 % reads "0,4 %" rather than a "0 %" that says nothing
 * was spent.
 */
export function formatShare(_locale: string, value: number): string {
  return formatShareC6(value);
}
