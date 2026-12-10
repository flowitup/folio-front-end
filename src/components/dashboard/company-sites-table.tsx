"use client";

/**
 * Table "Các công trình" of "Tổng quan công ty" (S3-WEB-17), drawn in
 * sprint-4/design/company-overview/ (wide layout, 1280 and up).
 *
 * C1: every money column has a fixed minimum width and its amounts never
 * wrap, so "−153 878,77 €" keeps one line; the reason pill of "Cần chú ý"
 * wraps at spaces (up to three lines in its own width) before any money
 * column gives way, and a site name breaks only at its spaces, never at a
 * hyphen. Rows come from `sites[]`, ordered by `companySites` (attention
 * first). The total row prints the tiles' server totals (the four signed
 * purse strings of the Q1 tile, with its "+": gate 1a) and the server's n
 * sites, never a sum or a count made here, and only when every site is loaded.
 */

import { Fragment } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDate, formatEURExact, formatPercent } from "@/lib/utils/formatters";
import { fundSideText, type CompanyTilesModel, type FundSide } from "@/lib/dashboard/company-overview";
import { nameWords, type CompanySiteRow, type CompanySitesModel, type SiteReason } from "@/lib/dashboard/company-sites-table";
import { keepTogether } from "@/lib/dashboard/keep-together";

export interface CompanySitesTableProps {
  /** null while the answer is loading. */
  sites: CompanySitesModel | null;
  /** The tiles of the same answer: the total row prints their totals. */
  tiles: CompanyTilesModel | null;
  /** `as_of` of the answer, "YYYY-MM-DD". */
  asOf: string;
  siteHref: (siteId: string) => string;
  /** Opens the site in this tab as today's site cards do (select it, then its overview). */
  onOpenSite?: (siteId: string) => void;
  onRetry?: () => void;
}

/**
 * Fixed minimum widths of the money columns (C1); the name column takes the rest.
 * Below 1440 px four of them are one step narrower (still room for
 * "−153 878,77 €" on one line), so that at 1280 the name column keeps the
 * width it has at 1440 and a name wraps on at most two lines (§17.5).
 */
const MONEY_COLS = [
  { key: "colLabor", width: "w-[7.5rem] min-[1440px]:w-[8.5rem]" },
  { key: "colClientOwed", width: "w-[9rem]" },
  { key: "colCompanyRefund", width: "w-[7.5rem] min-[1440px]:w-[8.5rem]" },
  { key: "colBankRefund", width: "w-[7.5rem] min-[1440px]:w-[8.5rem]" },
  { key: "colCompanyPurse", width: "w-[9rem] min-[1440px]:w-[10rem]" },
] as const;
const PILL_COL = "w-[13rem]";
const CELL = "py-2.5 pl-2.5 align-top text-right tabular-nums";
const AMOUNT = "block whitespace-nowrap";
const SUB = "block whitespace-nowrap text-xs font-normal text-muted-foreground";

function Name({ id, name, href, onOpen }: { id?: string; name: string; href: string; onOpen?: () => void }) {
  return (
    <Link
      id={id}
      href={href}
      onClick={(e) => {
        // A plain click opens the site here, as today's card does; a new tab follows the href.
        if (!onOpen || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        onOpen();
      }}
      className="font-medium underline decoration-[var(--line-strong)] underline-offset-[3px]"
    >
      {nameWords(name).map((word, i) => (
        <Fragment key={i}>
          {i > 0 ? " " : null}
          <span className="whitespace-nowrap">{word}</span>
        </Fragment>
      ))}
    </Link>
  );
}

export function CompanySitesTable({ sites, tiles, asOf, siteHref, onOpenSite, onRetry }: CompanySitesTableProps) {
  const t = useTranslations("companyTable.table");
  const tState = useTranslations("dashboard.companyFunds");
  const date = formatDate(asOf);
  const eur = (text: string) => formatEURExact(text);

  const header = (
    <>
      <h3 id="company-sites-title" className="text-sm font-semibold">
        {t("title")}
      </h3>
      <p className="mt-0.5 text-xs text-muted-foreground">{keepTogether(t("sub", { date }))}</p>
    </>
  );

  if (sites === null) {
    return (
      <section className="rounded-xl border bg-card px-4 py-3.5" aria-busy="true" aria-labelledby="company-sites-title">
        {header}
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="mt-4 h-10 w-full" />
        ))}
      </section>
    );
  }

  if (sites.status === "error") {
    return (
      <section className="rounded-xl border bg-card px-4 py-3.5" aria-labelledby="company-sites-title">
        {header}
        <div role="alert" className="mt-2 flex items-center gap-3 text-sm">
          <span>{tState("error")}</span>
          {onRetry ? (
            <button type="button" onClick={onRetry} className="min-h-11 font-medium underline underline-offset-2">
              {tState("retry")}
            </button>
          ) : null}
        </div>
      </section>
    );
  }

  if (sites.rows.length === 0 && sites.failed === 0) {
    return (
      <section className="rounded-xl border bg-card px-4 py-3.5" aria-labelledby="company-sites-title">
        {header}
        <p className="mt-3 text-sm text-muted-foreground">{t("empty")}</p>
      </section>
    );
  }

  const reasonText = (reason: SiteReason) =>
    reason.kind === "over"
      ? t("reasonOver")
      : reason.kind === "near"
        ? t("reasonNear") // PO W5-4: the percent already stands in the name cell
        : keepTogether(t("reasonOverdue", { count: reason.count, amount: eur(reason.amount.text) }));

  // The pills of "Cần chú ý", or "Ổn": in their column from 1280, under the name below.
  const reasons = (list: SiteReason[]) =>
    list.length > 0 ? (
      <ul className="flex flex-col items-start gap-1">
        {list.map((reason) => (
          <li
            key={reason.kind}
            className="rounded-xl px-2 py-1 text-xs font-semibold leading-snug [overflow-wrap:normal]"
            style={{ background: "var(--negative-tint)", color: "var(--negative-ink)" }}
          >
            {reasonText(reason)}
          </li>
        ))}
      </ul>
    ) : (
      <span className="text-muted-foreground">{t("fine")}</span>
    );

  // PO W5-2: the figure is always `all`. All of it overdue: negative ink over
  // "quá hạn N ngày", as drawn. A part overdue: plain ink over "quá hạn
  // {overdue}" (the total row's form), no days. Compared in cents, nothing added.
  const owedCell = (row: CompanySiteRow) => {
    const { all, overdue, overdueDays } = row.clientOwed;
    if (overdue.cents > 0 && overdue.cents !== all.cents) {
      return (
        <>
          <span className={AMOUNT}>{eur(all.text)}</span>
          <span className={SUB} data-overdue-part>
            {t("totalOverdue", { amount: eur(overdue.text) })}
          </span>
        </>
      );
    }
    if (overdue.cents > 0) {
      return (
        <>
          <b className={`${AMOUNT} font-semibold`} style={{ color: "var(--negative-ink)" }}>
            {eur(all.text)}
          </b>
          {overdueDays !== null ? <span className={SUB}>{keepTogether(t("overdueDays", { days: overdueDays }))}</span> : null}
        </>
      );
    }
    if (all.cents > 0) {
      return (
        <>
          <span className={AMOUNT}>{eur(all.text)}</span>
          <span className={SUB}>{t("notDue")}</span>
        </>
      );
    }
    return <span className={`${AMOUNT} text-muted-foreground`}>{eur(all.text)}</span>;
  };

  const refundCell = (refund: CompanySiteRow["refunds"]["company"]) => (
    <>
      <span className={`${AMOUNT} ${refund.count === 0 ? "text-muted-foreground" : ""}`}>{eur(refund.text)}</span>
      {refund.count > 0 ? <span className={SUB}>{keepTogether(t("items", { count: refund.count }))}</span> : null}
    </>
  );

  // The tile's four strings, with the tile's "+" (po.md §3, gate 1a); never a net.
  const fundLines = (side: { above: FundSide; below: FundSide }) => (
    <>
      <span className={AMOUNT}>{t("above", { amount: fundSideText(side.above, "above") })}</span>
      <span className={AMOUNT}>{t("below", { amount: fundSideText(side.below, "below") })}</span>
    </>
  );

  const totals = tiles?.status === "ready" && sites.failed === 0 ? tiles.tiles : null;

  return (
    <section className="rounded-xl border bg-card px-4 py-3.5" aria-labelledby="company-sites-title" data-testid="company-sites">
      {header}
      {sites.failed > 0 ? (
        <p role="status" className="mt-2 text-sm text-muted-foreground">
          {t("failedRows", { count: sites.failed })}
        </p>
      ) : null}
      <div className="mt-3 overflow-x-auto">
        <table className="w-full border-collapse text-[13px]" aria-labelledby="company-sites-title">
          <thead>
            <tr className="border-b text-xs text-muted-foreground">
              <th scope="col" className="pb-2 text-left align-bottom font-medium">
                {t("colSite")}
              </th>
              {MONEY_COLS.map((col) => (
                <th key={col.key} scope="col" className={`${col.width} pb-2 pl-2.5 text-right align-bottom font-medium`} data-money-col>
                  {t(col.key)}
                </th>
              ))}
              <th scope="col" className={`${PILL_COL} hidden pb-2 pl-4 text-left align-bottom font-medium xl:table-cell`} data-attention-col>
                {t("colAttention")}
              </th>
            </tr>
          </thead>
          <tbody>
            {sites.rows.map((row) => {
              const fill = row.budget ? Math.max(0, Math.min(100, row.budget.usedPct)) : 0;
              return (
                <tr key={row.id} className="border-b" data-site={row.id}>
                  <th scope="row" className="py-2.5 pr-3.5 text-left align-top font-normal">
                    <Name name={row.name} href={siteHref(row.id)} onOpen={onOpenSite ? () => onOpenSite(row.id) : undefined} />
                    {row.budget ? (
                      <>
                        <div className="relative mb-1 mt-2 h-1.5 rounded-full bg-muted" aria-hidden="true">
                          <span className="absolute inset-y-0 left-0 rounded-full bg-foreground" style={{ width: `${fill}%` }} />
                          <span className="absolute -inset-y-[3px] left-[90%] w-px bg-[var(--line-strong)]" />
                        </div>
                        <span className="block text-xs text-muted-foreground">
                          {keepTogether(t("budgetLine", { pct: formatPercent(row.budget.usedPct), remaining: eur(row.budget.remaining.text) }))}
                        </span>
                      </>
                    ) : (
                      // W3-1b: words where the meter and the budget line stand; no percent, no meter.
                      <span className="mt-1.5 block text-xs text-muted-foreground" data-no-budget>
                        {t("noBudget")}
                      </span>
                    )}
                    {/* Below 1280 (D1 company-1024) "Cần chú ý" has no column: the
                        same pills, or "Ổn", stand under the name (TL C2: in the
                        name cell, not a second table row). */}
                    <div className="mt-1.5 xl:hidden" data-reasons-inline>
                      {reasons(row.reasons)}
                    </div>
                  </th>
                  <td className={CELL}>
                    <span className={AMOUNT}>{eur(row.labor.text)}</span>
                  </td>
                  <td className={CELL}>{owedCell(row)}</td>
                  <td className={CELL}>{refundCell(row.refunds.company)}</td>
                  <td className={CELL}>{refundCell(row.refunds.bank)}</td>
                  <td className={CELL} data-purse>
                    <span className={AMOUNT}>{eur(row.purses.company.text)}</span>
                    <span className={SUB}>{t("personalPurse", { amount: eur(row.purses.personal.text) })}</span>
                  </td>
                  <td className="hidden py-2.5 pl-4 align-top text-left xl:table-cell" data-reasons>
                    {reasons(row.reasons)}
                  </td>
                </tr>
              );
            })}
            {/* A site the server could not read: its name (still a link), "Không tải
                được" and "Thử lại"; no figure. After the read rows: it has no
                figures to be ordered by. */}
            {sites.failedSites.map((site) => (
              <tr key={site.id} className="border-b" data-site={site.id} data-failed>
                <th scope="row" className="py-2.5 pr-3.5 text-left align-top font-normal">
                  <Name id={`site-name-${site.id}`} name={site.name} href={siteHref(site.id)} onOpen={onOpenSite ? () => onOpenSite(site.id) : undefined} />
                </th>
                {/* The five money columns; the "Cần chú ý" cell after it shows from
                    1280, as its column does, so the row never makes a column the
                    header does not have at 1024 (D1 company-1024). */}
                <td colSpan={MONEY_COLS.length} className="py-1 pl-2.5 align-middle text-left text-sm">
                  <span className="text-muted-foreground">{tState("error")}</span>
                  {onRetry ? (
                    <button
                      type="button"
                      id={`site-retry-${site.id}`}
                      aria-labelledby={`site-retry-${site.id} site-name-${site.id}`}
                      onClick={onRetry}
                      className="ml-3 min-h-11 font-medium underline underline-offset-2"
                    >
                      {tState("retry")}
                    </button>
                  ) : null}
                </td>
                <td className="hidden xl:table-cell" />
              </tr>
            ))}
          </tbody>
          {totals ? (
            <tfoot>
              <tr className="font-semibold" data-total>
                <th scope="row" className="py-2.5 text-left align-top font-semibold">
                  {keepTogether(t("totalSites", { count: totals.hero.sites }))}
                </th>
                <td className={CELL}>
                  <span className={AMOUNT}>{eur(totals.labor.total.text)}</span>
                </td>
                <td className={CELL}>
                  <span className={AMOUNT}>{eur(totals.clientOwed.total.text)}</span>
                  <span className={SUB}>{t("totalOverdue", { amount: eur(totals.clientOwed.overdue.text) })}</span>
                </td>
                <td className={CELL}>
                  <span className={AMOUNT}>{eur(totals.refunds.company.text)}</span>
                  <span className={SUB}>{keepTogether(t("items", { count: totals.refunds.company.count }))}</span>
                </td>
                <td className={CELL}>
                  <span className={AMOUNT}>{eur(totals.refunds.bank.text)}</span>
                  <span className={SUB}>{keepTogether(t("items", { count: totals.refunds.bank.count }))}</span>
                </td>
                <td className={CELL} data-purse-total>
                  {fundLines(totals.funds.company)}
                  <span className="mt-1.5 block text-xs font-semibold">{t("personalHeading")}</span>
                  <span className="block text-xs font-normal">{fundLines(totals.funds.personal)}</span>
                </td>
                <td className="hidden xl:table-cell" />
              </tr>
            </tfoot>
          ) : null}
        </table>
      </div>
    </section>
  );
}
