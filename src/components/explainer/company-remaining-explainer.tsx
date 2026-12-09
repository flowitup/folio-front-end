"use client";

import type { MouseEvent, RefObject } from "react";
import Link from "next/link";
import { Info } from "lucide-react";
import { useTranslations } from "next-intl";
import { Explainer, type ExplainerState } from "@/components/explainer/explainer";
import {
  buildCompanyRemainingExplainer,
  type CompanyRemainingInput,
  type CompanyRemainingRow,
} from "@/lib/dashboard/company-remaining-explainer";
import { formatDate, formatEURExact } from "@/lib/utils/formatters";
import { cn } from "@/lib/utils";

/**
 * The (i) "Số này tính thế nào: Còn lại để chi" of the company hero (S3-WEB-20
 * piece 2, tl-plan §8.1; PO gate 4d, W3-1, W6-9, W7-8; D3 images
 * `web-explainers/con-lai-de-chi-company-1280`, `-no-budget-1280`, `-390`).
 *
 *   Ngân sách − Đã chi (ở b công trình đó) = Còn lại để chi
 *
 * The parts are the served `totals.budget` strings (checked by
 * `buildCompanyRemainingExplainer`); the result is the hero's figure string,
 * handed in, and the dialog shows its error state when the served remaining
 * does not print as that string. Below zero the result keeps its name "Còn
 * lại để chi" and the hero's minus amount (W7-8). Under the equation, one row
 * per site, largest "Đã chi" first: a table from 640 px, one block per site
 * under it (TL C13). With sites that have no budget (TL C12, W3-1) the parts
 * count the b sites, the line "{k} công trình chưa có ngân sách, không tính ở
 * đây" stands once under the reading, and such a site reads "Chưa có ngân
 * sách" and "không tính"; the personal-purse line stands only when every site
 * has a budget (W6-9). No site with a budget: no (i) (rule 8).
 */
export interface CompanyRemainingExplainerProps {
  /** The answer of `GET /companies/<id>/overview`; null while it loads. */
  input: CompanyRemainingInput | null;
  /** The figure exactly as the hero shows it beside the (i). */
  figure: string;
  companyName: string;
  /** Each site's overview, as the table "Các công trình" links it. Null: the names are plain text. */
  siteHref?: ((siteId: string) => string) | null;
  /** A plain click on a site name opens that site here, as the table does; the dialog closes first. */
  onOpenSite?: (siteId: string) => void;
  onRetry?: () => void;
  /** The hero's block of the figure: the dialog opens right of it (or under it). */
  anchorRef?: RefObject<HTMLElement | null>;
  className?: string;
}

const money = (amount: string) => formatEURExact(amount);

/** The (i) on the ink hero: muted paper like the drawing, the ring and the hover in the hero's own tones. */
const ON_INK =
  "text-[var(--hero-muted)] hover:bg-[var(--hero-tile)] hover:text-[var(--hero-ink)] focus-visible:ring-[var(--hero-ink)] data-[state=open]:ring-[var(--hero-ink)] data-[state=open]:text-[var(--hero-ink)]";

function SiteName({
  row,
  href,
  onOpen,
  close,
  className,
}: {
  row: CompanyRemainingRow;
  href: string | null;
  onOpen?: () => void;
  close: () => void;
  className?: string;
}) {
  // Plain figures in a name ("94200", "Saint-Maur"): no tabular digits there (D3 4.n).
  const look = cn("[font-variant-numeric:normal]", className);
  if (!href) return <span className={look}>{row.name}</span>;
  const onClick = (e: MouseEvent<HTMLAnchorElement>) => {
    // A new tab leaves the dialog as it is; a plain click opens the site here.
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    close();
    if (!onOpen) return;
    e.preventDefault();
    onOpen();
  };
  return (
    <Link href={href} onClick={onClick} className={cn("underline decoration-[var(--line-strong)] underline-offset-[3px]", look)}>
      {row.name}
    </Link>
  );
}

export function CompanyRemainingExplainer({
  input,
  figure,
  companyName,
  siteHref = null,
  onOpenSite,
  onRetry,
  anchorRef,
  className,
}: CompanyRemainingExplainerProps) {
  const t = useTranslations("explainer.company");
  const tSite = useTranslations("explainer.site");
  const tTable = useTranslations("companyTable.table");
  const built = input ? buildCompanyRemainingExplainer(input) : null;
  if (built?.status === "none") return null;
  // The result is the hero's own string, to the cent, else the error state (§17.2 rules 3 and 8).
  const model = built?.status === "ready" && money(built.remaining) !== figure ? null : built;
  const ready = model?.status === "ready" ? model : null;

  const state = (): ExplainerState => {
    if (!built) return { status: "loading" };
    if (!ready) return { status: "error" };
    const all = ready.unbudgetedSiteCount === 0;
    const amounts = { budget: money(ready.total), spent: money(ready.spent), result: figure };
    return {
      status: "ready",
      equation: {
        start: {
          key: "budget",
          amount: amounts.budget,
          label: all ? tSite("budget") : t("budgetOf", { count: ready.budgetedSiteCount }),
          detail: all ? t("sites", { count: ready.siteCount }) : null,
        },
        minus: [
          {
            key: "spent",
            amount: amounts.spent,
            label: all ? tSite("spent") : t("spentOn", { count: ready.budgetedSiteCount }),
            detail: tSite("spentDetail"),
          },
        ],
        // W7-8: "Còn lại để chi" also below zero, with the hero's minus amount; never "Vượt ngân sách" here.
        result: {
          key: "result",
          amount: figure,
          label: tSite("resultRemaining"),
          detail: all ? t("sites", { count: ready.siteCount }) : null,
        },
        reading: all
          ? t("reading", { count: ready.siteCount, ...amounts })
          : t("readingBudgeted", { count: ready.budgetedSiteCount, ...amounts }),
      },
    };
  };

  const context = ready
    ? ready.unbudgetedSiteCount === 0
      ? t("context", { company: companyName, count: ready.siteCount, date: formatDate(ready.asOf) })
      : t("contextBudgeted", { company: companyName, count: ready.budgetedSiteCount, date: formatDate(ready.asOf) })
    : null;

  return (
    <Explainer
      figure={tSite("figure")}
      context={context}
      state={state}
      onRetry={onRetry}
      variant="icon"
      placement="beside"
      anchorRef={anchorRef}
      className={cn(ON_INK, className)}
      data-testid="company-explainer"
    >
      {(close) => {
        if (!ready) return null;
        const hrefOf = (row: CompanyRemainingRow) => (siteHref ? siteHref(row.id) : null);
        const openOf = (row: CompanyRemainingRow) => (onOpenSite ? () => onOpenSite(row.id) : undefined);
        const budgetCell = (row: CompanyRemainingRow) =>
          row.budget === null ? <span className="text-[var(--muted)]">{tTable("noBudget")}</span> : money(row.budget);
        const remainingCell = (row: CompanyRemainingRow) =>
          row.remaining === null ? (
            <span className="font-normal text-[var(--muted)]">{t("notCountedCell")}</span>
          ) : (
            // A site below zero prints its served amount with its sign (W7-8).
            money(row.remaining)
          );
        return (
          <>
            {ready.unbudgetedSiteCount > 0 ? (
              <p className="mt-1 text-step-1 text-[var(--muted)]" data-testid="company-explainer-not-counted">
                {t("notCounted", { count: ready.unbudgetedSiteCount })}
              </p>
            ) : null}

            {/* From 640 px: one table (TL C13). */}
            <table className="mt-3.5 hidden w-full border-collapse text-step-3 sm:table" data-testid="company-explainer-table">
              <thead>
                <tr className="border-b border-[var(--line)] text-step-2 text-[var(--muted)]">
                  <th scope="col" className="py-2 pr-3 text-left font-normal">
                    {t("colSite")}
                  </th>
                  <th scope="col" className="py-2 pl-3 text-right font-normal whitespace-nowrap">
                    {tSite("budget")}
                  </th>
                  <th scope="col" className="py-2 pl-3 text-right font-normal whitespace-nowrap">
                    {tSite("spent")}
                  </th>
                  <th scope="col" className="py-2 pl-3 text-right font-normal whitespace-nowrap">
                    {tSite("resultRemaining")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {ready.rows.map((row) => (
                  <tr key={row.id} className="border-b border-[var(--line)]" data-testid="company-explainer-row" data-site-id={row.id}>
                    <th scope="row" className="py-2 pr-3 text-left font-normal">
                      <SiteName row={row} href={hrefOf(row)} onOpen={openOf(row)} close={close} />
                    </th>
                    <td className="num py-2 pl-3 text-right whitespace-nowrap">{budgetCell(row)}</td>
                    <td className="num py-2 pl-3 text-right whitespace-nowrap">{money(row.spent)}</td>
                    <td className="num py-2 pl-3 text-right font-semibold whitespace-nowrap">{remainingCell(row)}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Under 640 px: one block per site, no three-column table (TL C13, D3 `-390`). */}
            <div className="mt-3.5 sm:hidden" data-testid="company-explainer-blocks">
              <h3 className="border-b border-[var(--line)] pb-2 text-step-3 font-semibold">{t("bySite")}</h3>
              <ul className="divide-y divide-[var(--line)]">
                {ready.rows.map((row) => (
                  <li key={row.id} className="py-3" data-testid="company-explainer-block" data-site-id={row.id}>
                    <SiteName row={row} href={hrefOf(row)} onOpen={openOf(row)} close={close} className="text-step-3 font-semibold" />
                    <dl className="mt-1 text-step-3">
                      {[
                        { key: "budget", label: tSite("budget"), value: budgetCell(row) },
                        { key: "spent", label: tSite("spent"), value: money(row.spent) },
                        { key: "remaining", label: tSite("resultRemaining"), value: remainingCell(row) },
                      ].map((line) => (
                        <div key={line.key} className="flex items-baseline justify-between gap-4 py-0.5">
                          <dt className="text-[var(--muted)]">{line.label}</dt>
                          <dd className="num font-semibold whitespace-nowrap">{line.value}</dd>
                        </div>
                      ))}
                    </dl>
                  </li>
                ))}
              </ul>
            </div>

            {ready.personal ? (
              <p className="mt-2 text-step-2 text-[var(--muted)]" data-testid="company-explainer-personal">
                {t("personal", { amount: money(ready.personal.total), count: ready.personal.siteCount })}
              </p>
            ) : null}
            {ready.laborUnpaid !== null ? (
              <div
                className="mt-3 flex items-start gap-2.5 rounded-[12px] border border-dashed border-[var(--line-strong)] px-3 py-2.5 text-step-2"
                data-testid="company-explainer-wages"
              >
                <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                <p>
                  <b>{tSite("notDeducted")}:</b> {tSite("wages", { amount: money(ready.laborUnpaid) })}
                </p>
              </div>
            ) : null}
          </>
        );
      }}
    </Explainer>
  );
}
