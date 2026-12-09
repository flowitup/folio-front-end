/**
 * Rows of the table "Các công trình" on "Tổng quan công ty" (S3-WEB-17), from
 * `sites[]` of GET /companies/<id>/overview. Every amount is the server's
 * string with its cents; nothing is added here. Order (sprint-4 brief,
 * design/company-overview §Row order): sites that need attention first (over
 * budget, at least 90 % of it used, an overdue client invoice), then the
 * larger "Lương chưa trả", then the name.
 */
import { NEAR_BUDGET_PCT, overviewCents, type OverviewAmount } from "./company-overview";

export type SiteReason =
  | { kind: "over" }
  | { kind: "near"; pct: number }
  | { kind: "overdue"; count: number; amount: OverviewAmount };

export interface CompanySiteRow {
  id: string;
  name: string;
  /** null for a site without a budget: no meter, no budget line. */
  budget: { remaining: OverviewAmount; usedPct: number } | null;
  labor: OverviewAmount;
  clientOwed: { all: OverviewAmount; overdue: OverviewAmount; overdueCount: number; overdueDays: number | null };
  refunds: { company: OverviewAmount & { count: number }; bank: OverviewAmount & { count: number } };
  purses: { company: OverviewAmount; personal: OverviewAmount };
  reasons: SiteReason[];
}

/** A site the server could not read: its row says "Không tải được" with "Thử lại" (design, states). */
export interface FailedSite {
  id: string;
  name: string;
}

export type CompanySitesModel =
  | { status: "ready"; rows: CompanySiteRow[]; failed: number; failedSites: FailedSite[] }
  | { status: "error" };

class Unreadable extends Error {}

function amount(value: unknown): OverviewAmount {
  const cents = overviewCents(value);
  if (cents === null) throw new Unreadable();
  return { text: value as string, cents };
}

function count(value: unknown): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) throw new Unreadable();
  return value;
}

function counted(value: unknown): OverviewAmount & { count: number } {
  const v = (value ?? {}) as Record<string, unknown>;
  return { ...amount(v.total), count: count(v.count) };
}

function row(site: unknown): CompanySiteRow {
  const s = (site ?? {}) as Record<string, Record<string, unknown> & unknown>;
  if (typeof s.id !== "string" || typeof s.name !== "string") throw new Unreadable();
  const b = s.budget as Record<string, unknown> | null | undefined;
  const budget =
    b && b.total !== null && b.total !== undefined
      ? (() => {
          if (typeof b.used_pct !== "number") throw new Unreadable();
          return { remaining: amount(b.remaining), usedPct: b.used_pct };
        })()
      : null;
  const owed = (s.client_owed ?? {}) as Record<string, Record<string, unknown>>;
  const overdue = counted(owed.overdue);
  const days = owed.overdue?.max_days;
  if (days !== null && days !== undefined && typeof days !== "number") throw new Unreadable();
  const refunds = (s.refunds ?? {}) as Record<string, unknown>;
  const purses = (s.purses ?? {}) as Record<string, unknown>;
  const labor = amount((s.labor_unpaid as Record<string, unknown> | undefined)?.total);

  const reasons: SiteReason[] = [];
  if (budget && budget.remaining.cents < 0) reasons.push({ kind: "over" });
  else if (budget && budget.usedPct >= NEAR_BUDGET_PCT) reasons.push({ kind: "near", pct: budget.usedPct });
  if (overdue.count > 0) reasons.push({ kind: "overdue", count: overdue.count, amount: { text: overdue.text, cents: overdue.cents } });

  return {
    id: s.id,
    name: s.name,
    budget,
    labor,
    clientOwed: {
      all: amount(owed.all?.total),
      overdue: { text: overdue.text, cents: overdue.cents },
      overdueCount: overdue.count,
      overdueDays: typeof days === "number" ? days : null,
    },
    refunds: { company: counted(refunds.company_owes), bank: counted(refunds.bank_owes) },
    purses: { company: amount(purses.company), personal: amount(purses.personal) },
    reasons,
  };
}

/** Attention first, then the larger "Lương chưa trả", then the name in the page's locale. */
export function compareSiteRows(a: CompanySiteRow, b: CompanySiteRow, locale = "vi"): number {
  const attention = Number(b.reasons.length > 0) - Number(a.reasons.length > 0);
  if (attention !== 0) return attention;
  if (a.labor.cents !== b.labor.cents) return b.labor.cents - a.labor.cents;
  return a.name.localeCompare(b.name, locale);
}

function failedSite(value: unknown): FailedSite {
  const f = (value ?? {}) as Record<string, unknown>;
  if (typeof f.id !== "string" || typeof f.name !== "string") throw new Unreadable();
  return { id: f.id, name: f.name };
}

/**
 * "Gần hết ngân sách" from `NEAR_BUDGET_PCT` (90, the B12 rule of the page
 * today); "over" when the server's `remaining` is below zero. Each compares
 * one server figure with a constant: nothing is summed.
 */
export function companySites(answer: unknown, locale = "vi"): CompanySitesModel {
  if (!answer || typeof answer !== "object") return { status: "error" };
  const a = answer as Record<string, unknown>;
  if (!Array.isArray(a.sites)) return { status: "error" };
  try {
    const failedSites = (Array.isArray(a.failed_sites) ? a.failed_sites : []).map(failedSite);
    // The server lists a site it could not read twice: in `failed_sites`, and in
    // `sites` as `status: "failed"` with every block null (overview.py `_failed_row`).
    // Its row is the failed one; a failed row the list does not name is refused.
    const failedIds = new Set(failedSites.map((f) => f.id));
    const read = a.sites.filter((s) => (s as Record<string, unknown> | null)?.status !== "failed");
    for (const s of a.sites) {
      const f = s as Record<string, unknown> | null;
      if (f?.status === "failed" && !failedIds.has(f.id as string)) return { status: "error" };
    }
    const rows = read.map(row).sort((x, y) => compareSiteRows(x, y, locale));
    // A count comes from the server, never from what was loaded (TL 00:46Z): with
    // totals, the rows and the failed sites are exactly its n sites.
    const totals = a.totals as Record<string, Record<string, unknown>> | null | undefined;
    if (totals) {
      const n = totals.budget?.site_count;
      if (typeof n !== "number" || rows.length + failedSites.length !== n) return { status: "error" };
    }
    return { status: "ready", rows, failed: failedSites.length, failedSites };
  } catch (e) {
    if (e instanceof Unreadable) return { status: "error" };
    throw e;
  }
}

/** A name that breaks only at its spaces, never at a hyphen ("Ivry-sur-Seine" stays whole). */
export function nameWords(name: string): string[] {
  return name.split(" ").filter(Boolean);
}
