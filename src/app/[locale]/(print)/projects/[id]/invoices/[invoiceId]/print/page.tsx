"use client";

import { useState, useEffect } from "react";
import { useParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { fetchInvoice } from "@/lib/api/invoice-api";
import { formatDate, formatEUR, formatMonthYear, formatUnitPriceEUR } from "@/lib/utils/formatters";
import { formatQuantity, formatVatRate, invoiceTotals } from "@/lib/invoices/invoice-totals";
import { invoiceItemLabel } from "@/lib/invoices/invoice-item-label";
import type { Invoice } from "@/types/invoice";
import { ledgerTypeOf } from "@/lib/invoices/group-invoices-by-month";
import { fetchProjectById } from "@/lib/api/projects";
import { projectDisplayName, projectSecondaryLabel } from "@/lib/projects/project-display-name";
import { localizeMethodLabel } from "@/lib/payment-methods/localize-method-label";
import { refundStatusI18nKey } from "@/lib/invoices/refundable-status-display";

export default function InvoicePrintPage() {
  const params = useParams();
  const projectId = params.id as string;
  const invoiceId = params.invoiceId as string;
  const t = useTranslations("invoices");
  const tBuiltins = useTranslations("paymentMethods.builtins");
  const locale = useLocale();
  const [projectLabel, setProjectLabel] = useState<string | null>(null);

  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetchInvoice(projectId, invoiceId)
      .then((data) => { if (!cancelled) setInvoice(data); })
      .catch(() => { if (!cancelled) setError(true); });
    // The project is printed too; a failure only leaves its row out.
    fetchProjectById(projectId)
      // Name first, as everywhere in the app; the printout adds the site address.
      .then((project) => {
        if (cancelled) return;
        const address = projectSecondaryLabel(project);
        setProjectLabel(address ? `${projectDisplayName(project)} · ${address}` : projectDisplayName(project));
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [projectId, invoiceId]);

  // "Save as PDF" proposes the tab title as the file name: one per expense
  // ("FAC-2026-014 – Point P") instead of the app title for every one.
  useEffect(() => {
    if (!invoice) return;
    const previous = document.title;
    document.title = [invoice.invoice_number, invoice.recipient_name].filter(Boolean).join(" – ");
    return () => { document.title = previous; };
  }, [invoice]);

  if (error) {
    // Not a dead end: say what happened and lead back to the list.
    return (
      <div style={{ padding: "2rem" }} data-testid="print-load-error">
        <p style={{ color: "var(--negative, #b42318)" }}>{t("print.loadError")}</p>
        <a href={`/${locale}/projects/${projectId}/invoices`} style={{ display: "inline-block", marginTop: "1rem", textDecoration: "underline" }}>
          {t("print.back")}
        </a>
      </div>
    );
  }

  if (!invoice) {
    return (
      <div style={{ padding: "2rem", color: "#666" }}>{t("print.loading")}</div>
    );
  }

  return (
    <>
      <style>{`
        * { box-sizing: border-box; margin: 0; padding: 0; }
        body { font-family: 'Inter', sans-serif; font-size: 12pt; color: #111; background: #fff; }
        .page { max-width: 800px; margin: 0 auto; padding: 2rem; }
        .header { border-bottom: 2px solid #111; padding-bottom: 1rem; margin-bottom: 1.5rem; }
        .company-name { font-size: 20pt; font-weight: 700; letter-spacing: -0.5px; }
        .invoice-title { font-size: 16pt; font-weight: 600; margin: 0.5rem 0 0; }
        .meta-table { width: 100%; border-collapse: collapse; margin-bottom: 1.5rem; }
        .meta-table td { padding: 4px 8px 4px 0; font-size: 10pt; vertical-align: top; }
        .meta-table td:first-child { font-weight: 600; color: #555; width: 140px; }
        .items-table { width: 100%; border-collapse: collapse; margin-bottom: 1rem; }
        .items-table th { background: #f5f5f5; border: 1px solid #ddd; padding: 6px 10px; font-size: 10pt; text-align: left; }
        .items-table th.right, .items-table td.right { text-align: right; }
        .items-table td { border: 1px solid #ddd; padding: 6px 10px; font-size: 10pt; }
        .items-table tr:nth-child(even) td { background: #fafafa; }
        .total-row td { background: #f0f0f0 !important; font-weight: 700; border-top: 2px solid #999; }
        .notes-section { margin-top: 1.5rem; border-top: 1px solid #ddd; padding-top: 1rem; }
        .notes-label { font-size: 9pt; font-weight: 600; color: #555; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 4px; }
        .notes-text { font-size: 10pt; white-space: pre-line; }
        .print-btn { display: inline-flex; align-items: center; gap: 6px; margin-bottom: 1.5rem; padding: 8px 16px; background: #111; color: #fff; border: none; border-radius: 6px; font-size: 12px; font-weight: 500; cursor: pointer; }
        .print-btn:hover { background: #333; }
        .items-scroll { overflow-x: auto; margin-bottom: 1rem; }
        .items-scroll .items-table { margin-bottom: 0; }
        /* Phone screens: tighter page and cells, no fixed column hints, so the
           table fits 375px; anything still wider scrolls inside .items-scroll
           instead of panning the whole page. */
        @media screen and (max-width: 640px) {
          .page { padding: 1rem; }
          .meta-table td:first-child { width: 110px; }
          .items-table th, .items-table td { padding: 4px 6px; font-size: 9pt; }
          .items-table th { width: auto !important; }
        }
        @media print {
          @page { margin: 15mm; size: A4; }
          body { font-size: 11pt; }
          .no-print { display: none !important; }
          .items-scroll { overflow: visible; }
        }
      `}</style>

      <div className="page">
        {/* Print button — hidden when printing */}
        <div className="no-print">
          <button className="print-btn" onClick={() => window.print()}>
            {t("printPdf")}
          </button>
        </div>

        {/* Header */}
        <div className="header">
          <div className="company-name">Folio</div>
          <h1 className="invoice-title">{t("print.heading")}</h1>
        </div>

        {/* Invoice meta */}
        <table className="meta-table">
          <tbody>
            <tr>
              <td>{t("invoiceNumber")}</td>
              <td>{invoice.invoice_number}</td>
            </tr>
            {projectLabel && (
              <tr>
                <td>{t("print.project")}</td>
                <td>{projectLabel}</td>
              </tr>
            )}
            <tr>
              <td>{t("type")}</td>
              {/* Same label as the xlsx/pdf export: a cash advance is listed under
                  Others and flagged so it is not read as an expense. */}
              <td>
                {t(`types.${ledgerTypeOf(invoice)}`)}
                {invoice.is_cash_advance ? ` (${t("cashAdvance.badge")})` : ""}
              </td>
            </tr>
            <tr>
              <td>{t("issueDate")}</td>
              <td>{formatDate(invoice.issue_date)}</td>
            </tr>
            {invoice.service_month && (
              <tr>
                <td>{t("serviceMonth")}</td>
                <td>{formatMonthYear(invoice.service_month, locale)}</td>
              </tr>
            )}
            <tr>
              <td>{t("recipient")}</td>
              <td>{invoice.recipient_name}</td>
            </tr>
            {invoice.recipient_address && (
              <tr>
                <td>{t("recipientAddress")}</td>
                <td style={{ whiteSpace: "pre-line" }}>{invoice.recipient_address}</td>
              </tr>
            )}
            <tr>
              <td>{t("paymentMethod.label")}</td>
              <td>
                {invoice.payment_method_label
                  ? localizeMethodLabel(invoice.payment_method_label, tBuiltins)
                  : t("paymentMethod.none")}
              </td>
            </tr>
            {invoice.refundable_status != null && (
              <tr>
                <td>{t("print.refund")}</td>
                <td>{t(refundStatusI18nKey(invoice) ?? "refund.status.refundable")}</td>
              </tr>
            )}
            {invoice.type === "return" && invoice.settled_via && (
              <tr>
                <td>{t("settledVia.label")}</td>
                <td>
                  {t(`settledVia.${invoice.settled_via}`)}
                  {invoice.settled_via === "avoir" && !invoice.applied_to_invoice_id
                    ? ` (${t("settledVia.outstanding")})`
                    : ""}
                </td>
              </tr>
            )}
            {invoice.type === "return" && invoice.applied_to_invoice_number && (
              <tr>
                <td>{t("appliedToInvoiceLabel")}</td>
                <td>{invoice.applied_to_invoice_number}</td>
              </tr>
            )}
          </tbody>
        </table>

        {/* Line items */}
        {(() => {
          // Show VAT column only when at least one item carries a non-zero rate.
          const hasVat = invoice.items.some((it) => (it.vat_rate ?? 0) > 0);
          // Exact HT (half-up to the cent) and VAT = TTC − HT, as the API rounds.
          const { totalHt, totalVat } = invoiceTotals(invoice.items, invoice.total_amount);
          const colCount = hasVat ? 5 : 4;

          return (
            <div className="items-scroll">
              <table className="items-table">
                <thead>
                  <tr>
                    <th>{t("description")}</th>
                    <th className="right" style={{ width: "80px" }}>{t("quantity")}</th>
                    {/* "before / incl. VAT" only beside a VAT column; without VAT the
                        columns keep their plain words. */}
                    <th className="right" style={{ width: "110px" }}>{hasVat ? t("unitPriceExclVat") : t("unitPrice")}</th>
                    {hasVat && <th className="right" style={{ width: "70px" }}>{t("colTva")} %</th>}
                    <th className="right" style={{ width: "110px" }}>{hasVat ? t("totalInclVat") : t("total")}</th>
                  </tr>
                </thead>
                <tbody>
                  {invoice.items.map((item, i) => (
                    <tr key={i}>
                      <td>{invoiceItemLabel(invoice, item.description, (number) => t("bankRefundLine", { number }))}</td>
                      <td className="right">{formatQuantity(item.quantity, locale)}</td>
                      <td className="right">{formatUnitPriceEUR(item.unit_price)}</td>
                      {hasVat && (
                        <td className="right">
                          {(item.vat_rate ?? 0) > 0 ? formatVatRate(item.vat_rate ?? 0, locale) : "—"}
                        </td>
                      )}
                      <td className="right">{formatEUR(item.total)}</td>
                    </tr>
                  ))}
                  {hasVat ? (
                    <>
                      <tr>
                        <td colSpan={colCount - 1} className="right" style={{ fontWeight: "normal", color: "#555" }}>
                          {t("totalHt")}
                        </td>
                        <td className="right">{formatEUR(totalHt)}</td>
                      </tr>
                      <tr>
                        <td colSpan={colCount - 1} className="right" style={{ fontWeight: "normal", color: "#555" }}>
                          {t("totalTva")}
                        </td>
                        <td className="right">{formatEUR(totalVat)}</td>
                      </tr>
                      <tr className="total-row">
                        <td colSpan={colCount - 1} className="right">{t("totalTtc")}</td>
                        <td className="right">{formatEUR(invoice.total_amount)}</td>
                      </tr>
                    </>
                  ) : (
                    <tr className="total-row">
                      <td colSpan={colCount - 1} className="right">{t("total")}</td>
                      <td className="right">{formatEUR(invoice.total_amount)}</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          );
        })()}

        {/* Notes */}
        {invoice.notes && (
          <div className="notes-section">
            <div className="notes-label">{t("notes")}</div>
            <div className="notes-text">{invoice.notes}</div>
          </div>
        )}
      </div>
    </>
  );
}
