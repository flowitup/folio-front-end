"use client";

import { useTranslations } from "next-intl";
import type { Invoice } from "@/types/invoice";
import { isClientPayment } from "@/lib/invoices/client-payment";
import { isBankRefundedClient } from "@/lib/dashboard/bank-release-metrics";

/**
 * "NH đã hoàn cho khách" (po.md §14.4): a small stamp on a client payment the
 * bank has refunded to the client, on the Chi phí row and on its card. Ink on
 * a quiet tint, never orange; an unticked row has no stamp.
 */
export function BankRefundedStamp({
  invoice,
  className,
  "data-testid": testId = "bank-refunded-stamp",
}: {
  invoice: Pick<
    Invoice,
    "type" | "source_billing_document_id" | "is_cash_advance" | "bank_refunded_client_at"
  >;
  className?: string;
  "data-testid"?: string;
}) {
  const t = useTranslations("invoices");
  if (!isClientPayment(invoice) || !isBankRefundedClient(invoice)) return null;
  return (
    <span
      className={className ? `stamp ${className}` : "stamp"}
      style={{ background: "var(--paper-2)", color: "var(--ink)" }}
      data-testid={testId}
    >
      {t("bankTick.stamp")}
    </span>
  );
}
