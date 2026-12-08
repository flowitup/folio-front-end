"use client";

import Link from "next/link";
import { useId } from "react";
import { useTranslations } from "next-intl";
import { Building2, ChevronRight, Landmark } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/utils/formatters";
import type { PendingRefunds } from "@/lib/dashboard/overview-metrics";

/**
 * "Cần xử lý" on a site's Tổng quan (L52, po.md §6, design-spec §2.7): one
 * card, one row per job. This first slice carries the two refund rows that
 * were the hero's pills: "Chờ công ty hoàn" and "Chờ ngân hàng hoàn", each
 * with its own amount, count and list. The two figures overlap by design
 * (B-126): nothing on this card adds them, and there is no line under them.
 *
 * - At zero a row is hidden, as the pill was; with no row the card is not drawn.
 * - Loading: one skeleton per row, never 0,00 €.
 * - Load failed: each row says "Không tải được" with "Thử lại".
 */
export interface OverviewNeedsActionProps {
  loading: boolean;
  failed: boolean;
  onRetry: () => void;
  companyRefunds: PendingRefunds;
  bankRefunds: PendingRefunds;
  /** Where each row opens (today's pill targets). */
  companyHref: string | null;
  bankHref: string | null;
}

interface RowSpec {
  key: "company" | "bank";
  icon: LucideIcon;
  title: string;
  refunds: PendingRefunds;
  href: string | null;
}

export function OverviewNeedsAction({
  loading,
  failed,
  onRetry,
  companyRefunds,
  bankRefunds,
  companyHref,
  bankHref,
}: OverviewNeedsActionProps) {
  const t = useTranslations("dashboard.needsAction");
  const tStrip = useTranslations("invoices.listFirst.strip");
  const tErrors = useTranslations("errors");
  const titleId = useId();

  const rows: RowSpec[] = [
    { key: "company", icon: Building2, title: tStrip("awaitingCompany"), refunds: companyRefunds, href: companyHref },
    { key: "bank", icon: Landmark, title: tStrip("awaitingBank"), refunds: bankRefunds, href: bankHref },
  ];
  // Loaded: only the rows with something waiting, as the pills were.
  const shown = loading || failed ? rows : rows.filter((r) => r.refunds.count > 0);
  if (shown.length === 0) return null;

  return (
    <section className="folio-card p-5" aria-labelledby={titleId} data-testid="overview-needs-action">
      <h2 id={titleId} className="font-display text-step-4 font-semibold tracking-tight">
        {t("title")}
      </h2>
      <ul className="mt-2">
        {shown.map((row, i) => (
          <li
            key={row.key}
            style={i === 0 ? undefined : { borderTop: "1px solid var(--line)" }}
            data-testid={`needs-action-${row.key}`}
          >
            {loading ? (
              <RowFrame icon={row.icon} title={row.title}>
                <span
                  className="block h-[14px] w-[96px] animate-pulse rounded-md motion-reduce:animate-none"
                  style={{ background: "var(--paper-2)" }}
                  aria-hidden="true"
                  data-testid={`needs-action-${row.key}-skeleton`}
                />
              </RowFrame>
            ) : failed ? (
              <RowFrame
                icon={row.icon}
                title={row.title}
                sub={t("loadFailed")}
                testId={`needs-action-${row.key}-failed`}
              >
                <Button type="button" variant="outline" size="sm" onClick={onRetry}>
                  {tErrors("unavailable.retry")}
                </Button>
              </RowFrame>
            ) : (
              <RowLink href={row.href} testId={`needs-action-${row.key}-link`}>
                <RowFrame icon={row.icon} title={row.title} sub={tStrip("items", { n: row.refunds.count })}>
                  <span className="num whitespace-nowrap text-step-3 font-semibold" data-testid={`needs-action-${row.key}-amount`}>
                    {formatMoney(row.refunds.total)}
                  </span>
                  {row.href && <ChevronRight size={16} aria-hidden="true" style={{ color: "var(--muted)" }} />}
                </RowFrame>
              </RowLink>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** One row: 32 px tile, title and sub-line, then the right side (§2.5). */
function RowFrame({
  icon: Icon,
  title,
  sub,
  testId,
  children,
}: {
  icon: LucideIcon;
  title: string;
  sub?: string;
  testId?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-[56px] items-center gap-3 py-2" data-testid={testId}>
      <span
        className="flex h-8 w-8 flex-none items-center justify-center rounded-md"
        style={{ background: "var(--paper-2)" }}
        aria-hidden="true"
      >
        <Icon size={16} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-step-3 font-medium">{title}</span>
        {sub && (
          <span className="block text-step-1" style={{ color: "var(--muted)" }}>
            {sub}
          </span>
        )}
      </span>
      <span className="flex flex-none items-center gap-2">{children}</span>
    </div>
  );
}

/** The whole row is the target when there is a list to open. */
function RowLink({ href, testId, children }: { href: string | null; testId: string; children: React.ReactNode }) {
  if (!href) return <>{children}</>;
  return (
    <Link href={href} className="block rounded-md hover:bg-[var(--paper)] focus-visible:outline-2" data-testid={testId}>
      {children}
    </Link>
  );
}
