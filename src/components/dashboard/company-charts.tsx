"use client";

/**
 * "Chi tiêu hàng tháng theo loại" on the company view of the Overview: spend
 * by type over the last six months across every site of the company (the site
 * view's small multiples, added up). Kept on "Tổng quan công ty" (S3-WEB-17,
 * sprint-3 po.md §17.5 item 5); the charts "Công & lương 6 tháng" and "Chi
 * theo công trình" left the page with it (§17.5, "Leaves the page").
 */

import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import type { Project } from "@/types/project";
import type { Invoice } from "@/types/invoice";
import { fetchInvoicesWithMeta } from "@/lib/api/invoice-api";
import { buildTypeMonthlyBuckets, EXPENSE_TYPES, type TypeMonthlyBucket } from "@/lib/dashboard/overview-metrics";
import { OverviewTypeMinis } from "@/components/dashboard/overview-type-minis";
import { ErrorState } from "@/components/ui/error-state";
import { parisDayKey } from "@/lib/utils/paris-day";

const MONTHS = 6;
/** Projects loaded at a time, like the labor roll-up. */
const BATCH = 4;

const EMPTY_BUCKETS: TypeMonthlyBucket[] = EXPENSE_TYPES.map((type) => ({ type, monthly: [], total: 0, count: 0, deltaPct: null }));

async function loadInvoices(projects: readonly Project[]): Promise<{ invoices: Invoice[]; failed: number }> {
  const invoices: Invoice[] = [];
  let failed = 0;
  for (let i = 0; i < projects.length; i += BATCH) {
    const settled = await Promise.allSettled(projects.slice(i, i + BATCH).map((p) => fetchInvoicesWithMeta(p.id)));
    for (const s of settled) {
      if (s.status === "fulfilled") invoices.push(...s.value.invoices);
      else failed += 1;
    }
  }
  return { invoices, failed };
}

interface Props {
  projects: readonly Project[];
}

export function CompanyCharts({ projects }: Props) {
  const t = useTranslations("dashboard.company");
  const tInvoices = useTranslations("invoices");
  const tErrors = useTranslations("errors");
  const [spend, setSpend] = useState<{ invoices: Invoice[]; failed: number } | null>(null);
  // Bumped by "Thử lại" when no project's expenses could be loaded.
  const [reloadKey, setReloadKey] = useState(0);
  const ids = projects.map((p) => p.id).join(",");
  const thisMonth = parisDayKey().slice(0, 7);

  useEffect(() => {
    let cancelled = false;
    setSpend(null);
    void loadInvoices(projects).then((d) => {
      if (!cancelled) setSpend(d);
    });
    return () => {
      cancelled = true;
    };
    // Keyed on the project ids: the list object changes on every silent refetch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids, reloadKey]);
  // J1-003: every project's expenses failed, so there is no figure to draw.
  // The chart shows "—" and an error with "Thử lại", never 0 €.
  const allFailed = spend !== null && projects.length > 0 && spend.failed >= projects.length;

  const buckets = useMemo(() => {
    if (!spend) return EMPTY_BUCKETS;
    const [y, m] = thisMonth.split("-").map(Number);
    return buildTypeMonthlyBuckets(spend.invoices, MONTHS, new Date(y, m - 1, Number(parisDayKey().slice(8, 10))));
  }, [spend, thisMonth]);

  return (
    <section className="flex flex-col gap-5" data-testid="company-charts">
      <div>
        <OverviewTypeMinis buckets={buckets} viewExpenseHref={null} unavailable={!spend || allFailed} />
        {allFailed ? (
          <ErrorState
            className="mt-3"
            title={tInvoices("loadListFailed")}
            retryLabel={tErrors("unavailable.retry")}
            onRetry={() => setReloadKey((k) => k + 1)}
            data-testid="company-spend-error"
          />
        ) : spend && spend.failed > 0 && (
          <p className="mt-2 text-[13px]" style={{ color: "var(--muted)" }}>
            {t("spendPartial", { count: spend.failed })}
          </p>
        )}
      </div>
    </section>
  );
}
