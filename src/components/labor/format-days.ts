import { formatCount, formatNumber } from "@/lib/utils/formatters";

/**
 * Day counts in one form for every UI language (C6): "5", "5,5", "1 039,5".
 * A whole number shows no decimals; a fraction up to two ("5,25"). `locale` is
 * kept for the callers; the form no longer depends on it.
 */
export function formatDays(value: number, _locale: string): string {
  if (!Number.isFinite(value)) return "0";
  return formatCount(value, 2);
}

/** Bonus days: a whole number, or one decimal ("1,5"). */
export function formatBonusDays(value: number, _locale: string): string {
  return formatNumber(value, { minDecimals: Number.isInteger(value) ? 0 : 1, maxDecimals: 1 });
}
