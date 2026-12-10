"use client";

import { useId, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { setNotBankMoney } from "@/lib/api/invoice-api";
import { ApiError } from "@/lib/api/http";
import { isNotBankMoney } from "@/lib/dashboard/bank-release-metrics";
import { formatDate } from "@/lib/utils/formatters";
import type { Invoice } from "@/types/invoice";

interface NotBankMoneyFlagProps {
  /** A manual release (a "Giải ngân" typed by a user, not a cash advance). */
  invoice: Invoice;
  /**
   * May set the flag: whoever may edit the row today (`project:manage_invoices`;
   * the API shows released rows only to callers who see the budget, and checks
   * both again).
   */
  canFlag: boolean;
  /** The row as the API answered; the caller refetches the list meta. */
  onUpdated: (updated: Invoice) => void;
}

type Failure = "failed" | "offline" | null;

/**
 * The flag "Không phải tiền NH" (owner card A, 13:57Z; S3-BE-10): a manual
 * release that is not bank money is not deducted from "Chưa giải ngân".
 * Unset by default (bank money). One tap, reversible by the same tap, no
 * confirmation, no optimistic update: the box shows the server's state, so on
 * a failure it is simply still the old one. Built like the bank tick.
 */
export function NotBankMoneyFlag({ invoice, canFlag, onUpdated }: NotBankMoneyFlagProps) {
  const t = useTranslations("invoices.notBankMoney");
  const tErrors = useTranslations("errors.unavailable");
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<Failure>(null);
  const [lastWanted, setLastWanted] = useState<boolean | null>(null);

  const flagged = isNotBankMoney(invoice);
  // One id per rendered copy: the expenses page mounts the open row twice
  // (phone card and desktop table, one hidden), and a shared id tied the
  // label to the hidden copy, leaving the visible box unnamed [J1-042].
  const copyId = useId();
  const inputId = `not-bank-money-${invoice.id}-${copyId}`;
  const helpId = `${inputId}-help`;

  const save = async (notBank: boolean) => {
    // A second tap while saving does nothing.
    if (saving || !canFlag) return;
    setSaving(true);
    setFailure(null);
    setLastWanted(notBank);
    try {
      const updated = await setNotBankMoney(invoice.project_id, invoice.id, notBank);
      onUpdated(updated);
      toast.success(notBank ? t("flagged") : t("unflagged"));
    } catch (err) {
      const offline =
        !(err instanceof ApiError) &&
        (err instanceof TypeError || (typeof navigator !== "undefined" && navigator.onLine === false));
      setFailure(offline ? "offline" : "failed");
    } finally {
      setSaving(false);
    }
  };

  const caption = flagged
    ? invoice.not_bank_money_by_name
      ? t("caption", { name: invoice.not_bank_money_by_name, date: formatDate(invoice.not_bank_money_at) })
      : t("captionNoName", { date: formatDate(invoice.not_bank_money_at) })
    : null;

  return (
    <div className="rounded-md border px-4 py-3" style={{ borderColor: "var(--line)" }} data-testid="not-bank-money-flag">
      <div className="flex items-start gap-3">
        {/* The shared box (S3-WEB-22, ui/checkbox.tsx): same label, state, right and request. */}
        <Checkbox
          id={inputId}
          className="mt-0.5"
          checked={flagged}
          disabled={!canFlag || saving}
          aria-describedby={helpId}
          aria-busy={saving || undefined}
          onCheckedChange={(next) => void save(next === true)}
          data-testid="not-bank-money-checkbox"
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
            <p className="mt-1 text-step-1" style={{ color: "var(--ink-2)" }} data-testid="not-bank-money-caption">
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
          data-testid="not-bank-money-error"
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
