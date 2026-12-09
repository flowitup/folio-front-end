"use client";

/**
 * "Chi bằng tiền cá nhân" of one company (S5-WEB-2): the list behind the tile
 * of the company page. The total on top is the tile's figure, in the ink band
 * of the company overview; below, one block per site with its subtotal and its
 * expenses, newest first. Read only: every figure comes from
 * `GET /companies/<id>/personal-expenses`, nothing is computed here but the
 * display.
 *
 * The title, its context line and the breadcrumb back to the company overview
 * are the top bar's, as on the other pages (Topbar, `companyPersonalExpenses`).
 * The breadcrumb shows from 1024 px; under it the way back is the link here.
 */

import Link from "next/link";
import { useTranslations } from "next-intl";
import { Wallet } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDate, formatEUR, splitMoney } from "@/lib/utils/formatters";
import type { CompanyPersonalExpensesResponse } from "@/lib/api/company-personal-expenses-api";

const EXPENSE_TYPES = ["labor", "materials_services", "others", "return", "released_funds"] as const;
type ExpenseType = (typeof EXPENSE_TYPES)[number];

export interface CompanyPersonalExpensesProps {
  /** null while loading. */
  answer: CompanyPersonalExpensesResponse | null;
  /** "forbidden": the reader is not an administrator of the company. */
  error?: "forbidden" | "failed" | null;
  onRetry?: () => void;
  /** The company page, for the way back under 1024 px (above, the top bar's breadcrumb). */
  backHref: string;
  /** A site's Chi phí page. */
  siteHref: (siteId: string) => string;
  /** One expense's page. */
  expenseHref: (siteId: string, expenseId: string) => string;
}

export function CompanyPersonalExpenses({ answer, error, onRetry, backHref, siteHref, expenseHref }: CompanyPersonalExpensesProps) {
  const t = useTranslations("companyPersonalExpenses");
  const tTypes = useTranslations("invoices.types");
  // The hero's own split: the cents are drawn smaller, the amount is formatMoney's.
  const total = splitMoney(answer?.total ?? null);
  const typeLabel = (type: string) => ((EXPENSE_TYPES as readonly string[]).includes(type) ? tTypes(type as ExpenseType) : type);

  return (
    <div className="space-y-6" data-testid="company-personal-expenses">
      <Link
        href={backHref}
        className="inline-flex min-h-11 items-center text-sm text-muted-foreground underline-offset-4 hover:underline lg:hidden"
        data-testid="company-personal-back"
      >
        ‹ {t("back")}
      </Link>

      {error ? (
        <Alert variant="destructive" data-testid="company-personal-error">
          <AlertDescription className="flex flex-wrap items-center gap-3">
            <span>{error === "forbidden" ? t("forbidden") : t("loadError")}</span>
            {error === "failed" && onRetry && (
              <Button variant="outline" size="sm" onClick={onRetry}>
                {t("retry")}
              </Button>
            )}
          </AlertDescription>
        </Alert>
      ) : !answer ? (
        <div className="space-y-3" data-testid="company-personal-loading">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      ) : answer.sites.length === 0 ? (
        <EmptyState icon={Wallet} title={t("empty")} description={t("emptySub")} data-testid="company-personal-empty" />
      ) : (
        <>
          {/* The company total: the page's one large figure, drawn as the
              company overview draws "Còn lại để chi" (ink band, cents smaller). */}
          <section
            className="rounded-2xl px-6 py-5"
            style={{ background: "var(--hero)", color: "var(--hero-ink)" }}
            aria-labelledby="company-personal-total-label"
            data-testid="company-personal-total"
          >
            <h2 id="company-personal-total-label" className="text-[13px] font-normal" style={{ color: "var(--hero-muted)" }}>
              {t("total", { count: answer.count, sites: answer.sites.length })}
            </h2>
            <p
              className="mt-1 whitespace-nowrap text-[40px] font-semibold leading-[1.1] tracking-tight tabular-nums"
              data-testid="company-personal-total-figure"
            >
              {total.main}
              <span className="text-[0.6em]">{total.rest}</span>
            </p>
            <p className="mt-3 max-w-[72ch] text-[13px]" style={{ color: "var(--hero-muted)" }}>
              {t("rule")}
            </p>
          </section>

          {answer.sites.map((site) => (
            <section key={site.id} className="rounded-xl border bg-card" data-testid="company-personal-site">
              <header className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b px-5 py-3">
                <h2 className="min-w-0 text-base font-semibold">
                  <Link href={siteHref(site.id)} className="underline-offset-4 hover:underline" data-testid="company-personal-site-link">
                    {site.name}
                  </Link>
                  <span className="ml-2 text-sm font-normal text-muted-foreground">{t("siteCount", { count: site.count })}</span>
                </h2>
                <p className="text-base font-semibold tabular-nums whitespace-nowrap" data-testid="company-personal-site-total">
                  {formatEUR(site.total)}
                </p>
              </header>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] table-fixed text-sm">
                  <colgroup>
                    <col className="w-[13%]" />
                    <col className="w-[15%]" />
                    <col className="w-[15%]" />
                    <col className="w-[18%]" />
                    <col />
                    <col className="w-[13%]" />
                  </colgroup>
                  <thead>
                    <tr className="text-left text-muted-foreground">
                      <th className="px-5 py-2 font-medium">{t("columns.date")}</th>
                      <th className="py-2 pr-3 font-medium">{t("columns.number")}</th>
                      <th className="py-2 pr-3 font-medium">{t("columns.type")}</th>
                      <th className="py-2 pr-3 font-medium">{t("columns.recipient")}</th>
                      <th className="py-2 pr-3 font-medium">{t("columns.paidWith")}</th>
                      <th className="px-5 py-2 text-right font-medium">{t("columns.amount")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {site.expenses.map((e) => (
                      <tr key={e.id} className="border-t" data-testid="company-personal-row">
                        <td className="px-5 py-2.5 whitespace-nowrap tabular-nums">{e.issue_date ? formatDate(e.issue_date) : "—"}</td>
                        <td className="py-2.5 pr-3 whitespace-nowrap">
                          <Link href={expenseHref(site.id, e.id)} className="underline underline-offset-4">
                            {e.invoice_number || "—"}
                          </Link>
                        </td>
                        <td className="py-2.5 pr-3">{typeLabel(e.type)}</td>
                        <td className="py-2.5 pr-3">{e.recipient_name || "—"}</td>
                        <td className="py-2.5 pr-3">
                          {e.payment_method_label || "—"}
                          {e.refundable_status && e.refundable_status !== "refunded" && (
                            <span className="ml-2 text-muted-foreground" data-testid="company-personal-row-waiting">
                              · {t("waitingRefund")}
                            </span>
                          )}
                        </td>
                        <td className="px-5 py-2.5 text-right tabular-nums whitespace-nowrap">{formatEUR(e.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ))}
        </>
      )}
    </div>
  );
}
