"use client";

/**
 * "Chi bằng tiền cá nhân" of one company (S5-WEB-2): the list behind the tile
 * of the company page. The total on top is the tile's figure; below, one block
 * per site with its subtotal and its expenses, newest first. Read only: every
 * figure comes from `GET /companies/<id>/personal-expenses`, nothing is
 * computed here but the display.
 */

import Link from "next/link";
import { useTranslations } from "next-intl";
import { Wallet } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDate, formatEUR } from "@/lib/utils/formatters";
import type { CompanyPersonalExpensesResponse } from "@/lib/api/company-personal-expenses-api";

const EXPENSE_TYPES = ["labor", "materials_services", "others", "return", "released_funds"] as const;
type ExpenseType = (typeof EXPENSE_TYPES)[number];

export interface CompanyPersonalExpensesProps {
  /** null while loading. */
  answer: CompanyPersonalExpensesResponse | null;
  /** "forbidden": the reader is not an administrator of the company. */
  error?: "forbidden" | "failed" | null;
  onRetry?: () => void;
  companyName: string;
  /** The company page, for the way back. */
  backHref: string;
  /** A site's Chi phí page. */
  siteHref: (siteId: string) => string;
  /** One expense's page. */
  expenseHref: (siteId: string, expenseId: string) => string;
}

export function CompanyPersonalExpenses({ answer, error, onRetry, companyName, backHref, siteHref, expenseHref }: CompanyPersonalExpensesProps) {
  const t = useTranslations("companyPersonalExpenses");
  const tTypes = useTranslations("invoices.types");
  const typeLabel = (type: string) => ((EXPENSE_TYPES as readonly string[]).includes(type) ? tTypes(type as ExpenseType) : type);

  return (
    <div className="space-y-6" data-testid="company-personal-expenses">
      <div className="space-y-1">
        <Link href={backHref} className="text-sm text-muted-foreground underline-offset-4 hover:underline" data-testid="company-personal-back">
          ‹ {t("back")}
        </Link>
        <h1 className="text-xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{companyName ? t("subCompany", { company: companyName }) : t("sub")}</p>
      </div>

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
          <div className="rounded-xl border bg-card p-5" data-testid="company-personal-total">
            <p className="text-sm text-muted-foreground">{t("total", { count: answer.count, sites: answer.sites.length })}</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums whitespace-nowrap">{formatEUR(answer.total)}</p>
            <p className="mt-2 text-sm text-muted-foreground">{t("rule")}</p>
          </div>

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
