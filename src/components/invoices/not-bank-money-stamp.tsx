"use client";

import { useTranslations } from "next-intl";
import type { Invoice } from "@/types/invoice";
import { isManualRelease, isNotBankMoney } from "@/lib/dashboard/bank-release-metrics";

/**
 * "Không phải tiền NH" (owner card A, S3-BE-10): a small stamp on a manual
 * release flagged as not bank money, on the Chi phí row and on its card. Ink
 * on a quiet tint, like the bank tick's stamp; an unflagged row has none.
 */
export function NotBankMoneyStamp({
  invoice,
  className,
  "data-testid": testId = "not-bank-money-stamp",
}: {
  invoice: Pick<
    Invoice,
    | "type"
    | "is_cash_advance"
    | "is_auto_generated"
    | "source_billing_document_id"
    | "refunds_invoice_id"
    | "bank_credit_kind"
    | "not_bank_money"
  >;
  className?: string;
  "data-testid"?: string;
}) {
  const t = useTranslations("invoices");
  if (!isManualRelease(invoice) || !isNotBankMoney(invoice)) return null;
  return (
    <span
      className={className ? `stamp ${className}` : "stamp"}
      style={{ background: "var(--paper-2)", color: "var(--ink)" }}
      data-testid={testId}
    >
      {t("notBankMoney.stamp")}
    </span>
  );
}
