"use client";

import { useId, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { setBankRefundedClient } from "@/lib/api/invoice-api";
import { ApiError } from "@/lib/api/http";
import { isBankRefundedClient } from "@/lib/dashboard/bank-release-metrics";
import { formatDate } from "@/lib/utils/formatters";
import type { Invoice } from "@/types/invoice";

interface BankRefundedClientTickProps {
  /** A client payment (the automatic "Giải ngân" row of a paid facture). */
  invoice: Invoice;
  /**
   * May tick: `project:manage_invoices` on the project. The API shows
   * released rows only to callers who see the budget, so whoever sees this
   * row already holds `project:view_budget`; the API checks both again.
   */
  canTick: boolean;
  /** The row as the API answered the tick; the caller refetches the list meta. */
  onUpdated: (updated: Invoice) => void;
}

type Failure = "failed" | "offline" | null;

/**
 * The tick "Ngân hàng đã hoàn cho khách" (bank rule A, po.md §14.4): when
 * ticked, the client payment counts against the bank credit and "Chưa giải
 * ngân" drops by its amount. One tap, reversible by the same tap, no
 * confirmation. No optimistic update: the box shows the server's state, so
 * on a failure it is simply still the old one.
 */
export function BankRefundedClientTick({ invoice, canTick, onUpdated }: BankRefundedClientTickProps) {
  const t = useTranslations("invoices.bankTick");
  const tErrors = useTranslations("errors.unavailable");
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<Failure>(null);
  const [lastWanted, setLastWanted] = useState<boolean | null>(null);

  const ticked = isBankRefundedClient(invoice);
  // One id per rendered copy: the expenses page mounts the open row twice
  // (phone card and desktop table, one hidden), and a shared id tied the
  // label to the hidden copy, leaving the visible box unnamed [J1-042].
  const copyId = useId();
  const inputId = `bank-refunded-client-${invoice.id}-${copyId}`;
  const helpId = `${inputId}-help`;

  const save = async (refunded: boolean) => {
    // A second tap while saving does nothing.
    if (saving || !canTick) return;
    setSaving(true);
    setFailure(null);
    setLastWanted(refunded);
    try {
      const updated = await setBankRefundedClient(invoice.project_id, invoice.id, refunded);
      onUpdated(updated);
      toast.success(refunded ? t("ticked") : t("unticked"));
    } catch (err) {
      const offline =
        !(err instanceof ApiError) &&
        (err instanceof TypeError || (typeof navigator !== "undefined" && navigator.onLine === false));
      setFailure(offline ? "offline" : "failed");
    } finally {
      setSaving(false);
    }
  };

  const caption = ticked
    ? invoice.bank_refunded_client_by_name
      ? t("caption", { name: invoice.bank_refunded_client_by_name, date: formatDate(invoice.bank_refunded_client_at) })
      : t("captionNoName", { date: formatDate(invoice.bank_refunded_client_at) })
    : null;

  return (
    <div
      className="rounded-md border px-4 py-3"
      style={{ borderColor: "var(--line)" }}
      data-testid="bank-refunded-client-tick"
    >
      <div className="flex items-start gap-3">
        {/* The shared box (S3-WEB-22, ui/checkbox.tsx): same label, state, right and request. */}
        <Checkbox
          id={inputId}
          className="mt-0.5"
          checked={ticked}
          disabled={!canTick || saving}
          aria-describedby={helpId}
          aria-busy={saving || undefined}
          onCheckedChange={(next) => void save(next === true)}
          data-testid="bank-refunded-client-checkbox"
        />
        <div className="min-w-0 flex-1">
          <label htmlFor={inputId} className="flex items-center gap-2 text-step-3 font-medium">
            {t("label")}
            {saving ? (
              <Loader2 size={14} className="animate-spin" style={{ color: "var(--muted)" }} aria-hidden />
            ) : null}
          </label>
          <p id={helpId} className="mt-0.5 text-step-1" style={{ color: "var(--muted)" }}>
            {t("help")}
          </p>
          {caption ? (
            <p className="mt-1 text-step-1" style={{ color: "var(--ink-2)" }} data-testid="bank-refunded-client-caption">
              {caption}
            </p>
          ) : null}
        </div>
      </div>
      {failure ? (
        <div
          role="alert"
          className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-md px-3 py-2"
          style={{ background: "var(--paper-2)" }}
          data-testid="bank-refunded-client-error"
        >
          <span className="text-step-2 font-medium">{failure === "offline" ? t("offline") : t("saveFailed")}</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={saving}
            onClick={() => lastWanted !== null && void save(lastWanted)}
          >
            {tErrors("retry")}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
