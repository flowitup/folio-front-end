"use client";
/**
 * S3-WEB-18, "Bảng số liệu của công trình" on the site page (sprint-3/po.md
 * §17.6; drawing sprint-4/design/site-blocks/). Block 1 "Lương theo tháng"
 * is built; blocks 2 ("Khách hàng & hóa đơn") and 3 ("Tiền của công trình đi
 * đâu") wait for their back-end fields and come in their own commits.
 *
 * Roles (drawing, "Roles"): block 1 for whoever sees "Lương chưa trả" on the
 * site page today (`canViewLabor`); blocks 2 and 3 for a company
 * administrator only. The heading shows only when at least one block is
 * there: a member or a worker sees nothing, and a block the server refuses
 * (403) takes the heading with it when it was the only one.
 */
import * as React from "react";
import { useTranslations } from "next-intl";
import { WagesByMonthBlock } from "./wages-by-month-block";

export interface SiteBlocksProps {
  projectId: string;
  /** Sees the budget figures of the site (blocks 2 and 3, company administrator). */
  canViewBudget: boolean;
  /** Sees "Lương chưa trả" on the site page today (block 1). */
  canViewLabor: boolean;
  /** Sees the client's invoices of the site (block 2). */
  canViewClientInvoices: boolean;
}

export function SiteBlocks({ projectId, canViewLabor }: SiteBlocksProps) {
  const t = useTranslations("siteBlocks");
  const headingId = React.useId();
  const [wagesAbsent, setWagesAbsent] = React.useState(false);
  const onWagesAbsent = React.useCallback(() => setWagesAbsent(true), []);

  React.useEffect(() => {
    setWagesAbsent(false);
  }, [projectId]);

  const showWages = canViewLabor && !wagesAbsent;
  if (!showWages) return null;
  return (
    <section aria-labelledby={headingId} data-testid="site-blocks" className="@container flex flex-col gap-[calc(12px/var(--zoom-here))]">
      <h2 id={headingId} className="text-step-5 font-semibold text-[var(--ink)]">
        {t("heading")}
      </h2>
      <div className="grid grid-cols-1 items-start gap-[calc(16px/var(--zoom-here))] @min-[60em]:grid-cols-2">
        <WagesByMonthBlock key={projectId} projectId={projectId} onAbsent={onWagesAbsent} />
      </div>
    </section>
  );
}
