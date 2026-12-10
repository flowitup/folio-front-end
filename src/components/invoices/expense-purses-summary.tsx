"use client";

import Link from "next/link";
import { AmountText } from "@/components/invoices/amount-text";
import { useLocale, useTranslations } from "next-intl";
import { Building2, Landmark } from "lucide-react";
import type { Invoice } from "@/types/invoice";
import { formatEUR, formatEURWhole, formatMonthName, formatPercent } from "@/lib/utils/formatters";
import { PurseDial } from "./purse-dial";
import { useDataTip } from "./data-tip";
import { useChartLink } from "@/components/dashboard/use-chart-link";
import { expenseListHref, type ExpenseListFilters } from "@/lib/invoices/expense-filters";
import { parisDayKey } from "@/lib/utils/paris-day";
import { capitalizeFirst } from "@/lib/utils/capitalize-first";
import { cn } from "@/lib/utils";
import {
  EXPENSE_TYPES,
  ExpenseTypeBreakdown,
  emptyBreakdown,
  type ExpenseType,
  type PurseBreakdown,
} from "./expense-type-breakdown";
import {
  computeMonthToDateDelta,
  isCompanyPaidExpense,
  isCompanyRefundOwed,
  isPersonalExpense,
  monthComparison,
  roundCents,
} from "@/lib/dashboard/overview-metrics";

/**
 * "Two purses" expenses summary (design Expense Dataviz 1b).
 *
 * Dark total card + company/personal purse cards side by side: each purse has
 * a dial (spent share of its released funds, center = what's left) and a
 * per-type mini-bar breakdown. The dark card's lower block shows the pending
 * personal-refund amount and a month-by-month spend timeline since project
 * start (latest month highlighted, with a delta vs the previous month).
 * Beneath the cards, `ExpenseTypeBreakdown` re-plots the same per-type figures
 * type-first on a single shared scale — the reading the purse mini-bars cannot
 * give, since those are each scaled to their own purse. Refund invoices sit in
 * a credit strip below, outside both purses.
 *
 * Figure sourcing:
 * - Purse released/spent come from the backend meta — the authoritative
 *   buckets (flagged payment methods only, refunds netted, company-refunded
 *   rows reassigned; bank-only refunds stay put).
 * - The company purse's spent ALSO includes `companyCashAdvancedTotal`: money
 *   the company handed to a person (released_funds rows flagged
 *   is_cash_advance). The backend keeps that figure out of every released
 *   total and out of company_spent_total, so the card adds it here and labels
 *   it "incl. X cash advance". It never touches the personal purse — that
 *   purse's "released" is bank reimbursements of expenses paid personally.
 * - The two refundable figures on the dark card are SEPARATE OUTSTANDING
 *   BALANCES, one per reimbursement channel — never a split of one total.
 *   See the accumulation below for why they overlap and must not be summed.
 * - The dark card's total is a client-side sum over ALL expense rows (any
 *   payment method) NET of refunds: each `return` row is subtracted from the
 *   purse that received the money back, so Total = company spent + personal
 *   spent. The credit strip below still itemizes the refunds received.
 * - Per-type rows are client-side attribution, also net of refunds — a refund
 *   is deducted from the category of the invoice it refunds (fallback:
 *   materials & services, the only refund-tracked type). Each purse's rows
 *   use the backend's own rule (personal bucket / is_company_paid), so they
 *   add up to its Spent; expenses in neither purse (no method, or an
 *   unflagged one) are listed apart and still count in Total expenses.
 */
export interface ExpenseSummaryMeta {
  fundsReleasedTotal: number;
  /** Optional: absent on older BE — falls back to total − personal. */
  fundsReleasedCompanyTotal?: number;
  fundsReleasedPersonalTotal?: number;
  companySpentTotal: number;
  personalSpentTotal: number;
  /**
   * Company money handed to a person (cash-advance releases). Optional: absent
   * on older BE — treated as 0. Added to the company purse's spent only.
   */
  companyCashAdvancedTotal?: number;
}

interface ExpensePursesSummaryProps {
  /** Unfiltered project invoice list (all types). */
  invoices: Invoice[];
  meta: ExpenseSummaryMeta;
  /** The expense list this summary sits on: each mark filters it (?type, ?month, ?purse). */
  listHref?: string | null;
  /** The project's refundable list; the refundable rows open it on their channel. */
  refundableHref?: string | null;
  /** "Today" (tests); defaults to the current Paris day. */
  referenceDate?: Date;
  /**
   * "strip": the four figures above the list (Chi phí list first, L45):
   * total spent, the month, "Chờ công ty hoàn", "Chờ ngân hàng hoàn". Same
   * sums as the full card, which moves under "Chi tiết quỹ & loại".
   * "purses": the two purses alone, each as a small account (money in, spent
   * with its cash-advance part, balance), at the top of the "Biểu đồ" tab.
   * The figures are the full card's own: same meta, same sums, same rounding.
   */
  variant?: "full" | "strip" | "purses";
  /** Strip only: the "Chi tiết quỹ & loại" control, drawn at the strip's end. */
  detailsToggle?: React.ReactNode;
  /**
   * Strip only: where the month's comparison ("−61 % so với 1–9 Tháng 11")
   * stands. "label" (default, the strip above Sổ chi as it is): in the label,
   * between the month and the count. "below": the label is "Tháng 12 · 7 chi
   * phí" on one line and the comparison a quieter line under the figure (the
   * "Biểu đồ" tab, where the long label wrapped over three lines at 1440).
   */
  comparisonPlacement?: "label" | "below";
}

const TYPE_BAR_COLOR: Record<ExpenseType, string> = {
  labor: "var(--accent)",
  materials_services: "var(--ink-2)",
  others: "var(--muted-2)",
};

// Personal-purse card border: a warm edge mixed from the orange tokens.
const PERSONAL_CARD_BORDER = "var(--accent-edge)";
// Refundable amounts on the dark ink card. Company keeps a warm tint, bank a
// cool one (the company-vs-bank pairing of RefundSourceIndicator); both are
// the hero mixes of globals.css, so they follow the palette.
const REFUNDABLE_COMPANY_ON_DARK = "var(--hero-accent)";
const REFUNDABLE_BANK_ON_DARK = "var(--hero-series-2)";
// The bank hue on the light purse card: --series-2 is 5.30:1 on white and
// 4.70:1 on paper (L0-14 c asks 4.5:1).
const REFUNDABLE_BANK_INK = "var(--series-2)";

/** Most month bars in the spend timeline (5 years); older months are left out. */
const MAX_MONTH_BARS = 60;

/** First day of the month for a "YYYY-MM" key — numeric args avoid the
 * UTC-midnight day-shift of parsing date-only strings. */
function monthDate(key: string): Date {
  const [y, m] = key.split("-").map(Number);
  return new Date(y, m - 1, 1);
}

export function ExpensePursesSummary({
  invoices,
  meta,
  listHref = null,
  refundableHref = null,
  referenceDate,
  variant = "full",
  detailsToggle = null,
  comparisonPlacement = "label",
}: ExpensePursesSummaryProps) {
  const t = useTranslations("invoices");
  const locale = useLocale();
  const { tipHandlers, overlay } = useDataTip();
  // A filter of the list below: the page stays where it is.
  const chartLink = useChartLink({ scroll: false });
  const filterHref = (filters: ExpenseListFilters) => (listHref ? expenseListHref(listHref, filters) : null);
  const refundHref = (channel: "company" | "bank") =>
    refundableHref ? `${refundableHref}${refundableHref.includes("?") ? "&" : "?"}channel=${channel}` : null;
  // "This month" is the Paris month, as on the Overview: a future-dated
  // expense must not become the highlighted month.
  const today = (() => {
    if (referenceDate) return referenceDate;
    const [y, m, d] = parisDayKey().split("-").map(Number);
    return new Date(y, m - 1, d);
  })();
  const currentKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}`;

  // ── Client-side attribution over the unfiltered list ──────────────────────
  const company = emptyBreakdown();
  const personal = emptyBreakdown();
  // Expenses in neither purse — still part of Total expenses and the by-type block.
  const unassigned = emptyBreakdown();
  const purseOf = (inv: Invoice): PurseBreakdown =>
    isPersonalExpense(inv) ? personal : isCompanyPaidExpense(inv) ? company : unassigned;
  let refundableCount = 0;
  let refundableTotal = 0;
  // Bank channel — see the accumulation in the loop below.
  let bankOutstandingCount = 0;
  let bankOutstandingTotal = 0;
  let minDate = "";
  let maxDate = "";
  // Spend per month since project start. Labor attributes to its service_month
  // (payment month can lag the work), everything else to issue_date.
  const monthlySpend: Record<string, { total: number; count: number }> = {};
  const refunds = invoices.filter((i) => i.type === "return");
  const refundsTotal = refunds.reduce((s, i) => s + i.total_amount, 0);

  for (const inv of invoices) {
    if (inv.type === "released_funds" || inv.type === "return") continue;
    const purse = purseOf(inv);
    purse.count += 1;
    const bucket = purse.types[inv.type as ExpenseType];
    if (bucket) {
      bucket.total += inv.total_amount;
      purse.spent += inv.total_amount;
      bucket.count += 1;
    }
    // Company channel: what the company still owes the person back — still
    // refundable/requested, or refunded by the bank alone (see isCompanyRefundOwed).
    if (purse === personal && isCompanyRefundOwed(inv)) {
      refundableCount += 1;
      refundableTotal += inv.total_amount;
    }
    // Bank channel: a second, independent reimbursement that pays the person
    // back directly. Because refundable_status ignores it, a bank-outstanding
    // expense may already read as 'refunded' (company settled) and may sit in
    // either purse — so this is deliberately NOT gated on `purse` or status.
    // Bank settlement lives solely in refunded_by ('bank' | 'both'); every
    // other value, including NULL on a still-pending row, means still owed.
    // This set OVERLAPS the company figure above (an expense neither side has
    // refunded counts in both). They are two balances, never parts of a whole
    // — do not sum them. Refund tracking only ever applies to
    // materials_services, which the released_funds/return guard above already
    // excludes, so no extra type check is needed here.
    if (
      inv.refundable_status &&
      inv.refunded_by !== "bank" &&
      inv.refunded_by !== "both"
    ) {
      bankOutstandingCount += 1;
      bankOutstandingTotal += inv.total_amount;
    }
    const monthKey = (inv.service_month ?? inv.issue_date).slice(0, 7);
    const month = (monthlySpend[monthKey] ??= { total: 0, count: 0 });
    month.total += inv.total_amount;
    month.count += 1;
    if (!minDate || inv.issue_date < minDate) minDate = inv.issue_date;
    if (!maxDate || inv.issue_date > maxDate) maxDate = inv.issue_date;
  }
  // Snap float drift before the whole-euro display rounds it the wrong way.
  refundableTotal = roundCents(refundableTotal);
  bankOutstandingTotal = roundCents(bankOutstandingTotal);
  const expenseCount = company.count + personal.count + unassigned.count;

  // ── Net refunds into the purses ───────────────────────────────────────────
  // Each `return` is subtracted from the purse that received the money back
  // (its own paid_by flags — mirrors the BE netting) and from the category of
  // the invoice it refunds. Unlinked refunds fall back to materials & services,
  // the only refund-tracked type. Counts stay expense-only: the credit strip
  // below carries the refund count. Per-purse returnsCount/returnsTotal and the
  // outstanding-avoirs sum are accumulated in the same pass (no second loop).
  const invoiceById = new Map(invoices.map((i) => [i.id, i]));
  let outstandingAvoirsCount = 0;
  let outstandingAvoirsTotal = 0;
  for (const ref of refunds) {
    const purse = purseOf(ref);
    // An avoir applied to an expense (no refunds link) nets into that expense's type.
    const sourceId = ref.refunds_invoice_id ?? ref.applied_to_invoice_id;
    const sourceType = sourceId ? invoiceById.get(sourceId)?.type : undefined;
    const type: ExpenseType = (EXPENSE_TYPES as readonly string[]).includes(
      sourceType ?? ""
    )
      ? (sourceType as ExpenseType)
      : "materials_services";
    purse.types[type].total += ref.total_amount; // negative amount
    purse.spent += ref.total_amount;
    purse.returnsCount += 1;
    purse.returnsTotal += ref.total_amount;
    // Month figures are net of returns too, like the Overview's.
    const refMonth = (monthlySpend[(ref.service_month ?? ref.issue_date).slice(0, 7)] ??= {
      total: 0,
      count: 0,
    });
    refMonth.total += ref.total_amount; // negative amount
    if (ref.settled_via === "avoir" && !ref.applied_to_invoice_id) {
      outstandingAvoirsCount += 1;
      outstandingAvoirsTotal += ref.total_amount;
    }
  }
  // Snap every summed figure to the cent before the whole-euro display rounds
  // it: 100,10 + 100,10 + 33,30 sums to 233.4999… and showed 233 € here while
  // the Overview, which snaps its sums the same way, showed 234 €.
  for (const purse of [company, personal, unassigned]) {
    purse.spent = roundCents(purse.spent);
    purse.returnsTotal = roundCents(purse.returnsTotal);
    for (const type of EXPENSE_TYPES) purse.types[type].total = roundCents(purse.types[type].total);
  }
  for (const month of Object.values(monthlySpend)) month.total = roundCents(month.total);
  outstandingAvoirsTotal = roundCents(outstandingAvoirsTotal);

  // ── Meta figures (purse headers) + client expense total (dark card) ───────
  const releasedTotal = meta.fundsReleasedTotal;
  const releasedPersonal = meta.fundsReleasedPersonalTotal ?? 0;
  const releasedCompany = meta.fundsReleasedCompanyTotal ?? releasedTotal - releasedPersonal;
  const cashAdvanced = meta.companyCashAdvancedTotal ?? 0;
  // Company purse spend = company-paid expenses + cash handed out to people. The
  // handover left the company's hands, so it is spent from the purse's point of
  // view even though the expenses it pays for are booked elsewhere when paid.
  const companySpent = roundCents(meta.companySpentTotal + cashAdvanced);
  const spentTotal = roundCents(company.spent + personal.spent + unassigned.spent);

  // ── Month series from the first to the last active month, gaps filled ─────
  // Capped to the last MAX_MONTH_BARS months: a mistyped 1900 or 9999 date
  // once drew ~97,000 bars and took the page 17 s to render.
  const monthKeys = Object.keys(monthlySpend).sort();
  const monthSeries: { key: string; total: number; count: number }[] = [];
  if (monthKeys.length > 0) {
    let [y, m] = monthKeys[0].split("-").map(Number);
    const [endY, endM] = monthKeys[monthKeys.length - 1].split("-").map(Number);
    const endIndex = endY * 12 + endM - 1;
    if (endIndex - (y * 12 + m - 1) >= MAX_MONTH_BARS) {
      const startIndex = endIndex - MAX_MONTH_BARS + 1;
      y = Math.floor(startIndex / 12);
      m = (startIndex % 12) + 1;
    }
    while (y < endY || (y === endY && m <= endM)) {
      const key = `${y}-${String(m).padStart(2, "0")}`;
      monthSeries.push({ key, ...(monthlySpend[key] ?? { total: 0, count: 0 }) });
      if (m === 12) {
        y += 1;
        m = 1;
      } else {
        m += 1;
      }
    }
  }
  const maxMonthTotal = Math.max(...monthSeries.map((mo) => mo.total), 0);
  // The highlighted month is the current one (or the latest past one when
  // the project has nothing this month); later months are "upcoming".
  let lastIndex = -1;
  monthSeries.forEach((mo, i) => {
    if (mo.key <= currentKey) lastIndex = i;
  });
  const lastMonth = lastIndex >= 0 ? monthSeries[lastIndex] : undefined;
  const prevMonth = lastIndex >= 1 ? monthSeries[lastIndex - 1] : undefined;
  const isCurrent = lastMonth?.key === currentKey;
  // Same reading as the Overview: while the month runs, both months are cut
  // at today's day.
  const mtd = isCurrent ? computeMonthToDateDelta(invoices, today) : null;
  const deltaPct = mtd
    ? mtd.deltaPct
    : lastMonth && prevMonth && prevMonth.total > 0
      ? Math.round(((lastMonth.total - prevMonth.total) / prevMonth.total) * 100)
      : null;
  // L0-18: words for an empty month, "—" for an empty base, else the percentage.
  const comparison = lastMonth ? monthComparison(lastMonth, deltaPct) : null;
  const upcoming = monthSeries.filter((mo) => mo.key > currentKey && mo.count > 0);

  const monthYear = { format: (d: Date) => formatMonthName(d, locale, { style: "short", year: true }) };
  const monthOnly = { format: (d: Date) => formatMonthName(d, locale, { style: "short" }) };
  const monthLong = { format: (d: Date) => formatMonthName(d, locale) };
  const rangeText =
    minDate && maxDate
      ? ` · ${monthYear.format(new Date(minDate))} → ${monthYear.format(new Date(maxDate))}`
      : "";

  const purseCard = (
    title: string,
    stamp: React.ReactNode,
    dialColor: string,
    released: number,
    spent: number,
    breakdown: PurseBreakdown,
    purseKey: "company" | "personal",
    /** Part of `spent` that is cash handed out (company purse only); 0 hides the line. */
    cashAdvancedPart: number,
    borderColor?: string
  ) => {
    const left = roundCents(released - spent);
    const pct = released > 0 ? Math.min(100, (spent / released) * 100) : 0;
    // Nothing released yet but money spent: say what was spent, as the
    // Overview does, rather than a red "−X left".
    const unfunded = released <= 0 && spent > 0;
    const purseHref = filterHref({ purse: purseKey });
    // Bar scale for the breakdown rows: the purse's expenses plus the cash handed out.
    const barScale = breakdown.spent + cashAdvancedPart;
    return (
      <div
        className="folio-card flex flex-col gap-3.5 p-5"
        style={borderColor ? { borderColor } : undefined}
      >
        {/* The title keeps one line (an ellipsis only if a name ever runs past
            60% of the row); the stamps take the rest and wrap inside it. At
            390 px the long "N khoản chờ hoàn · công ty" stamps squeezed "Quỹ cá
            nhân" onto three lines (D1-032). */}
        <div className="flex items-center justify-between gap-3">
          <div
            className="max-w-[60%] flex-none truncate text-[12.5px] font-semibold"
            title={title}
            data-testid={`purse-title-${purseKey}`}
            {...chartLink(purseHref, title)}
          >
            {title}
          </div>
          <div className="flex min-w-0 flex-1 justify-end" data-testid={`purse-stamps-${purseKey}`}>
            {stamp}
          </div>
        </div>
        <div className="flex items-center gap-4">
          <div
            className="flex-none rounded-full"
            data-testid={`purse-dial-${purseKey}`}
            {...chartLink(
              purseHref,
              `${title} · ${unfunded ? formatEURWhole(spent) : formatEURWhole(left)} ${
                unfunded ? t("summary.spent") : t("listFirst.purseBalance")
              }`
            )}
          >
            <PurseDial
              percent={pct}
              color={dialColor}
              unfunded={unfunded}
              centerValue={formatEURWhole(unfunded ? spent : left)}
              centerValueColor={!unfunded && left < 0 ? "var(--negative)" : undefined}
              centerLabel={unfunded ? t("summary.spent") : t("listFirst.purseBalance")}
              dataTip={
                unfunded
                  ? `${title}|${formatEURWhole(spent)}|${t("summary.unfunded")} · ${t("summary.ofReleased", {
                      amount: formatEURWhole(released),
                    })}`
                  : `${title}|${formatEURWhole(left)}|${t("summary.ofReleased", {
                      amount: formatEURWhole(released),
                    })}`
              }
            />
          </div>
          <div className="flex flex-col gap-1.5 text-[11.5px]" style={{ color: "var(--muted)" }}>
            <div>
              {t("summary.released")}{" "}
              <span className="num font-medium" style={{ color: "var(--ink)" }}>
                {formatEURWhole(released)}
              </span>
            </div>
            <div>
              {t("summary.spent")}{" "}
              <span className="num font-medium" style={{ color: "var(--ink)" }}>
                {formatEURWhole(spent)}
              </span>
            </div>
            {cashAdvancedPart > 0 && (
              <div
                className="text-[11px]"
                style={{ color: "var(--accent-ink)" }}
                data-testid={`purse-cash-advance-${purseKey}`}
                data-tip={`${title}|${formatEURWhole(cashAdvancedPart)}|${t("cashAdvance.label")}`}
              >
                {t("summary.cashAdvance", { amount: formatEURWhole(cashAdvancedPart) })}
              </div>
            )}
          </div>
        </div>
        <div style={{ height: 1, background: "var(--paper-2)" }} />
        <div className="flex flex-col gap-2.5">
          {EXPENSE_TYPES.map((type) => {
            const row = breakdown.types[type];
            // Clamp to [0, 100]: refund netting can push a small category
            // negative (over-refunded), which must not render a negative bar.
            // The cash row below shares the scale, so bars stay comparable.
            const width =
              barScale > 0 ? Math.min(100, Math.max(0, (row.total / barScale) * 100)) : 0;
            const tip = `${title} · ${t(`types.${type}`)}|${formatEURWhole(row.total)}|${t("invoiceCount", {
              n: row.count,
            })}`;
            return (
              <div
                key={type}
                className="flex items-center gap-2.5 rounded-sm"
                data-tip={tip}
                data-testid={`purse-type-row-${purseKey}-${type}`}
                {...chartLink(filterHref({ purse: purseKey, type }), tip.split("|").join(" · "))}
              >
                <span
                  className="w-32 flex-none truncate text-[11.5px]"
                  style={{ color: "var(--muted)" }}
                  title={t(`types.${type}`)}
                >
                  {t(`types.${type}`)}
                </span>
                {/* Keeps the type and the amount two words in the row's text,
                    which its name must contain (L0-14 f); flex draws no space. */}
                {" "}
                <span
                  className="block h-[7px] flex-1 overflow-hidden rounded-full"
                  style={{ background: "var(--paper-2)" }}
                >
                  <span
                    className="block h-full rounded-full"
                    style={{ width: `${width}%`, background: TYPE_BAR_COLOR[type] }}
                  />
                </span>
                <span className="num w-[72px] flex-none text-right text-[11.5px]">
                  {formatEURWhole(row.total)}
                </span>
              </div>
            );
          })}
          {cashAdvancedPart > 0 && (
            <div className="flex items-center gap-2.5" data-testid={`purse-cash-row-${purseKey}`}>
              <span
                className="w-32 flex-none truncate text-[11.5px]"
                style={{ color: "var(--muted)" }}
                title={t("summary.cash")}
              >
                {t("summary.cash")}
              </span>
              <span
                className="block h-[7px] flex-1 overflow-hidden rounded-full"
                style={{ background: "var(--paper-2)" }}
              >
                <span
                  className="block h-full rounded-full"
                  data-tip={`${title} · ${t("summary.cash")}|${formatEURWhole(cashAdvancedPart)}|${t("cashAdvance.label")}`}
                  style={{
                    width: `${Math.min(100, (cashAdvancedPart / barScale) * 100)}%`,
                    background: "var(--accent)",
                  }}
                />
              </span>
              <span className="num w-[72px] flex-none text-right text-[11.5px]">
                {formatEURWhole(cashAdvancedPart)}
              </span>
            </div>
          )}
          {breakdown.returnsCount > 0 && (
            <div
              className="flex items-center justify-between text-[11.5px]"
              data-testid={`purse-returns-row-${purseKey}`}
            >
              {/* Already netted into the rows above: a "dont", not a term of the sum. */}
              <span className="pl-3 italic" style={{ color: "var(--muted)" }}>
                {t("summary.returnsIncluded", { n: breakdown.returnsCount })}
              </span>
              <span className="num text-destructive" style={{ opacity: 0.8 }}>
                {formatEURWhole(breakdown.returnsTotal)}
              </span>
            </div>
          )}
        </div>
      </div>
    );
  };

  if (variant === "purses") {
    // The purse cards' own figures (see `purseCard`), written as an account:
    // money in, spent, balance. Nothing is summed here that the full card does
    // not sum; an unfunded purse (spent with nothing in) shows no balance, as
    // the dial does.
    const purseAccount = (
      title: string,
      dialColor: string,
      released: number,
      spent: number,
      count: number,
      purseKey: "company" | "personal",
      cashAdvancedPart: number,
      borderColor?: string
    ) => {
      const left = roundCents(released - spent);
      const pct = released > 0 ? Math.min(100, (spent / released) * 100) : 0;
      const unfunded = released <= 0 && spent > 0;
      const purseHref = filterHref({ purse: purseKey });
      const line = (testId: string, label: string, value: string) => (
        <div className="flex items-baseline justify-between gap-3">
          <dt style={{ color: "var(--muted)" }}>{label}</dt>
          <dd className="num whitespace-nowrap font-medium" data-testid={testId}>
            {value}
          </dd>
        </div>
      );
      return (
        <section
          className="folio-card flex min-w-0 flex-col gap-3 p-5"
          style={borderColor ? { borderColor } : undefined}
          aria-label={title}
          data-testid={`purse-block-${purseKey}`}
        >
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-step-3 min-w-0 truncate font-semibold" title={title}>
              {purseHref ? (
                <Link href={purseHref} scroll={false} className="rounded-[4px] hover:underline underline-offset-2">
                  {title}
                </Link>
              ) : (
                title
              )}
            </h2>
            <span className="stamp flex-none">{t("invoiceCount", { n: count })}</span>
          </div>
          <div className="flex items-center gap-5">
            <PurseDial
              percent={pct}
              color={dialColor}
              unfunded={unfunded}
              centerValue={formatEURWhole(unfunded ? spent : left)}
              centerValueColor={!unfunded && left < 0 ? "var(--negative)" : undefined}
              centerLabel={unfunded ? t("summary.spent") : t("listFirst.purseBalance")}
              dataTip={
                unfunded
                  ? `${title}|${formatEURWhole(spent)}|${t("summary.unfunded")} · ${t("summary.ofReleased", {
                      amount: formatEURWhole(released),
                    })}`
                  : `${title}|${formatEURWhole(left)}|${t("summary.ofReleased", {
                      amount: formatEURWhole(released),
                    })}`
              }
            />
            <dl className="text-step-2 flex min-w-0 flex-1 flex-col gap-1.5">
              {line(`purse-block-${purseKey}-released`, t("summary.released"), formatEURWhole(released))}
              {line(`purse-block-${purseKey}-spent`, t("summary.spent"), formatEURWhole(spent))}
              {cashAdvancedPart > 0 && (
                <div
                  className="text-step-1 text-right"
                  style={{ color: "var(--accent-ink)" }}
                  data-testid={`purse-block-${purseKey}-cash-advance`}
                  data-tip={`${title}|${formatEURWhole(cashAdvancedPart)}|${t("cashAdvance.label")}`}
                >
                  <AmountText>{t("summary.cashAdvance", { amount: formatEURWhole(cashAdvancedPart) })}</AmountText>
                </div>
              )}
              <div
                className="mt-1 flex items-baseline justify-between gap-3 border-t pt-2"
                style={{ borderColor: "var(--line)" }}
              >
                <dt className="font-semibold">{capitalizeFirst(t("listFirst.purseBalance"), locale)}</dt>
                <dd
                  className="num text-step-5 whitespace-nowrap font-semibold"
                  style={!unfunded && left < 0 ? { color: "var(--negative)" } : undefined}
                  data-testid={`purse-block-${purseKey}-left`}
                >
                  {unfunded ? (
                    <>
                      <span aria-hidden="true">—</span>
                      <span className="sr-only">{t("summary.unfunded")}</span>
                    </>
                  ) : (
                    formatEURWhole(left)
                  )}
                </dd>
              </div>
              {unfunded && (
                <div className="text-step-1 text-right" style={{ color: "var(--muted)" }}>
                  {t("summary.unfunded")}
                </div>
              )}
            </dl>
          </div>
        </section>
      );
    };
    return (
      <div className="flex flex-col gap-2" {...tipHandlers} data-testid="expense-purse-block">
        <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-2">
          {purseAccount(
            t("summary.companyPurse"),
            "var(--ink)",
            releasedCompany,
            companySpent,
            company.count,
            "company",
            cashAdvanced
          )}
          {purseAccount(
            t("summary.personalPurse"),
            "var(--accent)",
            releasedPersonal,
            meta.personalSpentTotal,
            personal.count,
            "personal",
            0,
            PERSONAL_CARD_BORDER
          )}
        </div>
        {unassigned.count > 0 && (
          <div
            className="text-step-1 self-start"
            style={{ color: "var(--muted)" }}
            data-testid="purse-block-unassigned"
            {...chartLink(
              filterHref({ purse: "none" }),
              t("summary.noPurseSpend", { n: unassigned.count, amount: formatEURWhole(unassigned.spent) })
            )}
          >
            <AmountText>
              {t("summary.noPurseSpend", { n: unassigned.count, amount: formatEURWhole(unassigned.spent) })}
            </AmountText>
          </div>
        )}
        {overlay}
      </div>
    );
  }

  if (variant === "strip") {
    // The month cell says what the dark card's month line says: its total,
    // the comparison (words for an empty month, "—" for an empty base) and
    // the count.
    const monthComparisonText = !lastMonth
      ? null
      : comparison === "noSpend"
        ? t("summary.noSpendMonthInline", {
            m: monthDate(lastMonth.key).getMonth() + 1,
            month: monthLong.format(monthDate(lastMonth.key)),
          })
        : comparison === "noBase"
          ? null
          : comparison === "percent" && deltaPct !== null && prevMonth
            ? mtd?.toDay
              ? t("summary.vsMonthToDate", {
                  delta: formatPercent(deltaPct, { signed: true }),
                  day: mtd.toDay,
                  month: monthOnly.format(monthDate(prevMonth.key)),
                })
              : t("summary.vsMonth", {
                  delta: formatPercent(deltaPct, { signed: true }),
                  month: monthOnly.format(monthDate(prevMonth.key)),
                })
            : null;
    // "below": every label keeps to one line (cut with "…", the full text in
    // its title) and a cell may carry one quieter line under its figure.
    const comparisonBelow = comparisonPlacement === "below";
    const cell = (
      testId: string,
      label: React.ReactNode,
      value: string,
      href: string | null,
      linkLabel: string,
      below: React.ReactNode = null
    ) => {
      const body = (
        <>
          <span
            className={cn("text-step-1 block", comparisonBelow && "truncate")}
            style={{ color: "var(--muted)" }}
            data-testid={`${testId}-label`}
          >
            {label}
          </span>
          <span className="num text-step-5 mt-1 block whitespace-nowrap font-semibold">{value}</span>
          {below ? (
            <span className="text-step-1 mt-0.5 block truncate" style={{ color: "var(--muted)" }} data-testid={`${testId}-below`}>
              {below}
            </span>
          ) : null}
        </>
      );
      return (
        <div key={testId} className="min-w-0 px-4 py-3 lg:border-l lg:first:border-l-0" style={{ borderColor: "var(--line)" }}>
          {href ? (
            <Link
              href={href}
              scroll={false}
              className="block rounded-[8px] hover:underline underline-offset-2"
              aria-label={linkLabel}
              data-testid={testId}
            >
              {body}
            </Link>
          ) : (
            <div data-testid={testId}>{body}</div>
          )}
        </div>
      );
    };
    const companyLabel = t("listFirst.strip.awaitingCompany");
    const bankLabel = t("listFirst.strip.awaitingBank");
    return (
      <div
        className={cn(
          "folio-card grid grid-cols-2 lg:grid-cols-[repeat(4,minmax(0,1fr))_auto]",
          // With a line under one figure the four labels stay on one line of sight
          // and the rules between the cells run the whole height.
          comparisonBelow ? "items-stretch" : "items-center"
        )}
        data-testid="expense-strip"
      >
        {cell(
          "expense-strip-total",
          <>
            {t("summary.totalExpenses")} · {t("invoiceCount", { n: expenseCount })}
          </>,
          formatEURWhole(spentTotal),
          null,
          `${t("summary.totalExpenses")} · ${formatEURWhole(spentTotal)}`
        )}
        {lastMonth
          ? cell(
              "expense-strip-month",
              comparisonBelow ? (
                <>
                  {capitalizeFirst(monthLong.format(monthDate(lastMonth.key)), locale)}
                  {" · "}
                  {t("invoiceCount", { n: lastMonth.count })}
                </>
              ) : (
                <>
                  {capitalizeFirst(monthLong.format(monthDate(lastMonth.key)), locale)}
                  {monthComparisonText ? ` · ${monthComparisonText}` : null}
                  {comparison === "noBase" ? (
                    <>
                      {" · "}
                      <span aria-hidden="true">—</span>
                      <span className="sr-only">{t("summary.noComparison")}</span>
                    </>
                  ) : null}
                  {" · "}
                  {t("invoiceCount", { n: lastMonth.count })}
                </>
              ),
              formatEURWhole(lastMonth.total),
              filterHref({ month: lastMonth.key }),
              `${capitalizeFirst(monthLong.format(monthDate(lastMonth.key)), locale)} · ${formatEURWhole(lastMonth.total)}`,
              // The same words as in the label, under the figure; an empty base says so in words.
              comparisonBelow ? (monthComparisonText ?? (comparison === "noBase" ? t("summary.noComparison") : null)) : null
            )
          : null}
        {cell(
          "expense-strip-company",
          <>
            {companyLabel} · {t("listFirst.strip.items", { n: refundableCount })}
          </>,
          formatEURWhole(refundableTotal),
          refundHref("company"),
          `${companyLabel} · ${formatEURWhole(refundableTotal)}`
        )}
        {cell(
          "expense-strip-bank",
          <>
            {bankLabel} · {t("listFirst.strip.items", { n: bankOutstandingCount })}
          </>,
          formatEURWhole(bankOutstandingTotal),
          refundHref("bank"),
          `${bankLabel} · ${formatEURWhole(bankOutstandingTotal)}`
        )}
        {detailsToggle ? <div className="col-span-2 px-4 py-3 lg:col-span-1">{detailsToggle}</div> : null}
      </div>
    );
  }

  return (
    <div
      className="flex flex-col gap-3.5"
      {...tipHandlers}
      data-testid="expense-purses-summary"
    >
      <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-[250px_1fr_1fr]">
        {/* Total expenses — dark card */}
        <div
          className="flex flex-col justify-between rounded-[14px] p-5"
          style={{ background: "var(--ink)", color: "var(--paper)" }}
        >
          <div>
            <div className="label-cap" style={{ color: "var(--paper)", opacity: 0.6 }}>
              {t("summary.totalExpenses")}
            </div>
            <div
              className="num mt-2 text-[34px] font-medium leading-none"
              style={{ letterSpacing: "-.02em" }}
            >
              {formatEURWhole(spentTotal)}
            </div>
            <div className="mt-2 text-[11.5px]" style={{ opacity: 0.62 }}>
              {t("invoiceCount", { n: expenseCount })}
              {rangeText}
            </div>
          </div>
          <div className="mt-5 flex flex-col gap-1.5">
            {/* Two independent outstanding balances, one per reimbursement
                channel. Each row is self-labelled with its own count so the
                pair never reads as total + subtotal. */}
            <div
              className="flex justify-between text-[11.5px]"
              data-testid="refundable-by-company"
              data-tip={`${t("summary.refundableByCompany")}|${formatEURWhole(
                refundableTotal
              )}|${t("summary.refundableCountCompany", { n: refundableCount })}`}
              {...chartLink(
                refundHref("company"),
                `${t("summary.refundableByCompany")} · ${formatEURWhole(refundableTotal)}`
              )}
            >
              <span className="flex items-center gap-1.5" style={{ opacity: 0.72 }}>
                <Building2 size={12} aria-hidden />
                {t("summary.refundableByCompany")}
              </span>
              {/* Label and amount stay two words in the row's text (L0-14 f). */}
              {" "}
              <span className="num" style={{ color: REFUNDABLE_COMPANY_ON_DARK }}>
                {formatEURWhole(refundableTotal)}
              </span>
            </div>
            <div
              className="flex justify-between text-[11.5px]"
              data-testid="refundable-by-bank"
              data-tip={`${t("summary.refundableByBank")}|${formatEURWhole(
                bankOutstandingTotal
              )}|${t("summary.refundableCountBank", { n: bankOutstandingCount })}`}
              {...chartLink(
                refundHref("bank"),
                `${t("summary.refundableByBank")} · ${formatEURWhole(bankOutstandingTotal)}`
              )}
            >
              <span className="flex items-center gap-1.5" style={{ opacity: 0.72 }}>
                <Landmark size={12} aria-hidden />
                {t("summary.refundableByBank")}
              </span>
              {" "}
              <span className="num" style={{ color: REFUNDABLE_BANK_ON_DARK }}>
                {formatEURWhole(bankOutstandingTotal)}
              </span>
            </div>
            {monthSeries.length > 0 && (
              <>
                <div
                  className="flex h-[30px] items-end gap-[3px]"
                  data-testid="monthly-spend-bars"
                >
                  {monthSeries.map((mo, i) => {
                    const future = mo.key > currentKey;
                    const tip = `${monthYear.format(monthDate(mo.key))}|${formatEURWhole(mo.total)}|${t(
                      "invoiceCount",
                      { n: mo.count }
                    )}${future ? ` · ${t("summary.upcoming")}` : ""}`;
                    return (
                    <span
                      key={mo.key}
                      className="flex-1 rounded-[2px]"
                      data-tip={tip}
                      data-testid={`monthly-spend-bar-${mo.key}`}
                      data-current={i === lastIndex ? "true" : undefined}
                      {...chartLink(filterHref({ month: mo.key }), tip.split("|").join(" · "))}
                      style={{
                        // 4% floor keeps zero/tiny months visible in the timeline.
                        height: `${
                          maxMonthTotal > 0
                            ? Math.max((mo.total / maxMonthTotal) * 100, 4)
                            : 4
                        }%`,
                        background:
                          i === lastIndex
                            ? "var(--accent)"
                            : future
                              ? "repeating-linear-gradient(-45deg, color-mix(in srgb, var(--paper) 40%, transparent) 0 2px, transparent 2px 4px)"
                              : "color-mix(in srgb, var(--paper) 32%, transparent)",
                      }}
                    />
                    );
                  })}
                </div>
                {lastMonth && (
                <div className="flex justify-between text-[11.5px]" data-testid="monthly-spend-current">
                  <span style={{ opacity: 0.72 }}>{monthYear.format(monthDate(lastMonth.key))}</span>
                  <span>
                    <span className="num">{formatEURWhole(lastMonth.total)}</span>
                    {comparison === "noSpend" && (
                      <span style={{ opacity: 0.62 }} data-testid="monthly-spend-no-spend">
                        {" · "}
                        {t("summary.noSpendMonthInline", {
                          m: monthDate(lastMonth.key).getMonth() + 1,
                          month: monthLong.format(monthDate(lastMonth.key)),
                        })}
                      </span>
                    )}
                    {comparison === "noBase" && (
                      <span style={{ opacity: 0.62 }} data-testid="monthly-spend-no-base">
                        {" · "}
                        <span aria-hidden="true">—</span>
                        <span className="sr-only">{t("summary.noComparison")}</span>
                      </span>
                    )}
                    {comparison === "percent" && deltaPct !== null && prevMonth && (
                      <span style={{ opacity: 0.62 }}>
                        {" · "}
                        {(() => {
                          // C6 in every language: "+12 %", "−56 %".
                          const delta = formatPercent(deltaPct, { signed: true });
                          const month = monthOnly.format(monthDate(prevMonth.key));
                          return mtd?.toDay
                            ? t("summary.vsMonthToDate", { delta, day: mtd.toDay, month })
                            : t("summary.vsMonth", { delta, month });
                        })()}
                      </span>
                    )}
                  </span>
                </div>
                )}
                {upcoming.length > 0 && (
                  <div className="text-[11px]" style={{ opacity: 0.62 }} data-testid="monthly-spend-upcoming">
                    {t("summary.upcoming")}
                    {" · "}
                    {t("invoiceCount", { n: upcoming.reduce((s, mo) => s + mo.count, 0) })}
                    {" · "}
                    <span className="num">{formatEURWhole(roundCents(upcoming.reduce((s, mo) => s + mo.total, 0)))}</span>
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        {purseCard(
          t("summary.companyPurse"),
          <span className="stamp">{t("invoiceCount", { n: company.count })}</span>,
          "var(--ink)",
          releasedCompany,
          companySpent,
          company,
          "company",
          cashAdvanced
        )}
        {purseCard(
          t("summary.personalPurse"),
          // One stamp per reimbursement channel, stacked. Same overlapping
          // balances as the dark card — never a total and a subtotal — so each
          // carries its own count and icon. Falls back to the plain expense
          // count only when neither channel is owed anything.
          refundableCount > 0 || bankOutstandingCount > 0 ? (
            <span className="flex flex-col items-end gap-1">
              {refundableCount > 0 && (
                <span
                  className="stamp accent inline-flex items-center gap-1"
                  title={t("summary.refundableByCompany")}
                  data-testid="personal-purse-refundable-company"
                >
                  <Building2 size={11} aria-hidden />
                  {t("summary.refundableCountCompany", { n: refundableCount })}
                  {" · "}
                  <span className="num">{formatEURWhole(refundableTotal)}</span>
                </span>
              )}
              {bankOutstandingCount > 0 && (
                <span
                  className="stamp inline-flex items-center gap-1"
                  style={{ color: REFUNDABLE_BANK_INK, borderColor: REFUNDABLE_BANK_INK }}
                  title={t("summary.refundableByBank")}
                  data-testid="personal-purse-refundable-bank"
                >
                  <Landmark size={11} aria-hidden />
                  {t("summary.refundableCountBank", { n: bankOutstandingCount })}
                  {" · "}
                  <span className="num">{formatEURWhole(bankOutstandingTotal)}</span>
                </span>
              )}
            </span>
          ) : (
            <span className="stamp">{t("invoiceCount", { n: personal.count })}</span>
          ),
          "var(--accent)",
          releasedPersonal,
          meta.personalSpentTotal,
          personal,
          "personal",
          0,
          PERSONAL_CARD_BORDER
        )}
      </div>

      {unassigned.count > 0 && (
        <div
          className="self-start text-[11.5px]"
          style={{ color: "var(--muted)" }}
          data-testid="purse-unassigned-spend"
          {...chartLink(
            filterHref({ purse: "none" }),
            t("summary.noPurseSpend", { n: unassigned.count, amount: formatEURWhole(unassigned.spent) })
          )}
        >
          {t("summary.noPurseSpend", {
            n: unassigned.count,
            amount: formatEURWhole(unassigned.spent),
          })}
        </div>
      )}

      {/* Type-first companion to the purse cards — same figures, shared scale. */}
      <ExpenseTypeBreakdown
        company={company}
        personal={personal}
        unassigned={unassigned}
        listHref={listHref}
      />

      {refunds.length > 0 && (
        <div
          className="flex flex-col gap-1.5 rounded-[10px] bg-white px-3 py-2.5"
          style={{ border: "1px dashed var(--line-2)" }}
          data-testid="credit-strip"
        >
          <div className="flex items-center gap-2.5">
            <span className="stamp warning">{t("summary.credit")}</span>
            <span className="text-[12.5px]" style={{ color: "var(--ink-2)" }}>
              {t("summary.refundsReceived", { n: refunds.length })}
            </span>
            <span
              className="num ml-auto text-[12.5px] font-medium text-destructive"
              data-testid="credit-strip-total"
            >
              {formatEUR(refundsTotal)}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="text-[11px]" style={{ color: "var(--muted)" }} data-testid="credit-strip-split">
              {t("summary.companyPurse")}{" "}
              <span className="num text-destructive">{formatEUR(company.returnsTotal)}</span>
              {" · "}
              {t("summary.personalPurse")}{" "}
              <span className="num text-destructive">{formatEUR(personal.returnsTotal)}</span>
              {unassigned.returnsCount > 0 && (
                <>
                  {" · "}
                  {t("summary.noPurse")}{" "}
                  <span className="num text-destructive">{formatEUR(unassigned.returnsTotal)}</span>
                </>
              )}
            </span>
            {outstandingAvoirsCount > 0 && (
              <span className="stamp" data-testid="outstanding-avoirs-chip">
                {t("summary.outstandingAvoirs", { n: outstandingAvoirsCount })}{" "}
                <span className="num">{formatEUR(outstandingAvoirsTotal)}</span>
              </span>
            )}
          </div>
        </div>
      )}

      {overlay}
    </div>
  );
}
