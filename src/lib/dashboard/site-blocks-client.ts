/**
 * S3-WEB-18 block 2, "Khách hàng & hóa đơn", with the Q3 row "Chưa lập hóa
 * đơn" (sprint-3/po.md §17.6, PO ruling on Q3; drawing
 * sprint-4/design/site-blocks/, corrected 23:18Z).
 *
 * Reads `GET /projects/<id>/billing-documents`: the per-site `summary`
 * (back end d60a990) and `not_yet_invoiced` (e8e46ed), company administrators
 * only. Every amount shown is one of the server's numbers: no figure is made
 * by adding or subtracting others (§17.2 rule 3). The rule line of the row
 * ("= báo giá đã chấp nhận − hóa đơn đã lập (nháp, đã gửi, đã trả; không tính
 * hóa đơn đã hủy), never below 0,00 €") is checked in cents against the
 * server's own buckets; when it does not hold, the block shows its error
 * state, never a figure of its own.
 */
import { api } from "@/lib/api/http";
import type { BillingDocumentStatus, ProjectBillingDocumentSummary } from "@/types/billing";

/** One row of the answer, with the two fields block 2 reads besides the totals. */
export interface SiteBillingDocument extends ProjectBillingDocumentSummary {
  /** "YYYY-MM-DD"; null on a quote. */
  payment_due_date?: string | null;
  /** Days past the due date of a sent invoice; null when not overdue. */
  overdue_days?: number | null;
}

export interface SiteBillingBucket {
  count: number;
  total: number;
}

export interface SiteBillingSummary {
  accepted_quotes: SiteBillingBucket;
  draft: SiteBillingBucket;
  sent_not_due: SiteBillingBucket;
  overdue: SiteBillingBucket;
  paid: SiteBillingBucket;
  cancelled: SiteBillingBucket;
  /** The business day (Europe/Paris) the server used for "overdue"; "YYYY-MM-DD" (asked of BE, wave 4). */
  as_of?: string | null;
}

export interface NotYetInvoiced {
  accepted_total: number;
  invoiced_total: number;
  amount: number;
}

export interface SiteBillingResponse {
  billing_documents: SiteBillingDocument[];
  summary?: SiteBillingSummary | null;
  not_yet_invoiced?: NotYetInvoiced | null;
}

export async function fetchSiteBilling(
  projectId: string,
  signal?: AbortSignal
): Promise<SiteBillingResponse> {
  return api.get<SiteBillingResponse>(
    `/projects/${encodeURIComponent(projectId)}/billing-documents`,
    { signal }
  );
}

/** 185000 → 18500000. Anything that is not a finite number is NaN. */
export function numberToCents(n: unknown): number {
  return typeof n === "number" && Number.isFinite(n) ? Math.round(n * 100) : Number.NaN;
}

/** The rows of the block, in the PO's order. */
export type ClientRowKey = "paid" | "sent" | "draft" | "notInvoiced" | "overdue";

export interface ClientRowView {
  key: ClientRowKey;
  /** Number of invoices; null on "Chưa lập hóa đơn" (no count, no link, no (i)). */
  count: number | null;
  /** The server's number, printed as it comes. */
  total: number;
  /** "Đã gửi, chờ trả": the nearest due date of those invoices ("YYYY-MM-DD"). */
  dueDate?: string | null;
}

export interface ClientDocumentView {
  id: string;
  number: string;
  issueDate: string;
  total: number;
  status: BillingDocumentStatus;
  dueDate: string | null;
  overdueDays: number | null;
}

/** One part of the stacked bar, in the drawing's order; widths come from these cents only. */
export interface ClientBarSegment {
  key: "paid" | "sent" | "overdue" | "draft" | "notInvoiced";
  /** The server's bucket in cents (never a figure made on screen; never printed). */
  cents: number;
}

export interface AcceptedQuoteView {
  number: string;
  total: number;
}

export type ClientBlockView =
  | { kind: "error" }
  | {
      kind: "ready";
      /** The client, when every document of the site names the same one. */
      clientName: string | null;
      /** null when the site has no accepted quote ("Báo giá đã chấp nhận: chưa có"). */
      accepted: { count: number; total: number; quotes: AcceptedQuoteView[] } | null;
      rows: ClientRowView[];
      /** The figures of the rule line; null when there is no accepted quote. */
      notInvoiced: NotYetInvoiced | null;
      /** Invoices, newest first as the server orders them. */
      documents: ClientDocumentView[];
      /** At least one invoice is past its due date. */
      overdue: boolean;
      /** The server's business day ("YYYY-MM-DD"), when the answer carries one. */
      asOf: string | null;
      /**
       * The stacked bar under the accepted total: paid, sent, overdue, draft,
       * not yet invoiced; parts at 0,00 € left out. Empty without an accepted quote.
       */
      bar: ClientBarSegment[];
    };

function bucketOk(b: SiteBillingBucket | undefined): b is SiteBillingBucket {
  return (
    !!b &&
    Number.isInteger(b.count) &&
    b.count >= 0 &&
    Number.isFinite(numberToCents(b.total))
  );
}

/**
 * True when the server's not-yet-invoiced figures say what the rule line
 * says: accepted = the accepted quotes, invoiced = drafts + sent + overdue +
 * paid (cancelled left out), amount = max(0, accepted − invoiced).
 */
export function notInvoicedHolds(summary: SiteBillingSummary, n: NotYetInvoiced): boolean {
  const accepted = numberToCents(n.accepted_total);
  const invoiced = numberToCents(n.invoiced_total);
  const amount = numberToCents(n.amount);
  if (![accepted, invoiced, amount].every(Number.isFinite)) return false;
  if (accepted !== numberToCents(summary.accepted_quotes.total)) return false;
  const buckets =
    numberToCents(summary.draft.total) +
    numberToCents(summary.sent_not_due.total) +
    numberToCents(summary.overdue.total) +
    numberToCents(summary.paid.total);
  if (invoiced !== buckets) return false;
  return amount === Math.max(0, accepted - invoiced);
}

export function buildClientBlock(resp: SiteBillingResponse): ClientBlockView {
  const summary = resp.summary;
  const keys = ["accepted_quotes", "draft", "sent_not_due", "overdue", "paid", "cancelled"] as const;
  if (!summary || !keys.every((k) => bucketOk(summary[k]))) return { kind: "error" };

  const docs = Array.isArray(resp.billing_documents) ? resp.billing_documents : [];
  const hasAccepted = summary.accepted_quotes.count > 0;
  const n = resp.not_yet_invoiced ?? null;
  if (hasAccepted && (!n || !notInvoicedHolds(summary, n))) return { kind: "error" };

  const invoices = docs.filter((d) => d.kind === "facture");
  const quotes = docs
    .filter((d) => d.kind === "devis" && d.status === "accepted")
    .slice()
    .sort((a, b) => (a.issue_date < b.issue_date ? -1 : a.issue_date > b.issue_date ? 1 : 0));

  const sentDue = invoices
    .filter((d) => d.status === "sent" && !d.overdue_days && d.payment_due_date)
    .map((d) => d.payment_due_date as string)
    .sort();

  const rows: ClientRowView[] = [
    { key: "paid", count: summary.paid.count, total: summary.paid.total },
    {
      key: "sent",
      count: summary.sent_not_due.count,
      total: summary.sent_not_due.total,
      dueDate: sentDue[0] ?? null,
    },
    { key: "draft", count: summary.draft.count, total: summary.draft.total },
  ];
  if (hasAccepted && n) rows.push({ key: "notInvoiced", count: null, total: n.amount });
  rows.push({ key: "overdue", count: summary.overdue.count, total: summary.overdue.total });

  const names = new Set(docs.map((d) => (d.recipient_name ?? "").trim()).filter(Boolean));

  const parts: ClientBarSegment[] =
    hasAccepted && n
      ? [
          { key: "paid", cents: numberToCents(summary.paid.total) },
          { key: "sent", cents: numberToCents(summary.sent_not_due.total) },
          { key: "overdue", cents: numberToCents(summary.overdue.total) },
          { key: "draft", cents: numberToCents(summary.draft.total) },
          { key: "notInvoiced", cents: numberToCents(n.amount) },
        ]
      : [];
  const bar = parts.filter((seg) => seg.cents > 0);
  const asOf = typeof summary.as_of === "string" && /^\d{4}-\d{2}-\d{2}$/.test(summary.as_of) ? summary.as_of : null;

  return {
    kind: "ready",
    clientName: names.size === 1 ? [...names][0] : null,
    accepted: hasAccepted
      ? {
          count: summary.accepted_quotes.count,
          total: summary.accepted_quotes.total,
          quotes: quotes.map((q) => ({ number: q.document_number, total: q.total_ttc })),
        }
      : null,
    rows,
    notInvoiced: hasAccepted ? n : null,
    documents: invoices.map((d) => ({
      id: d.id,
      number: d.document_number,
      issueDate: d.issue_date,
      total: d.total_ttc,
      status: d.status,
      dueDate: d.payment_due_date ?? null,
      overdueDays: d.overdue_days ?? null,
    })),
    overdue: summary.overdue.count > 0,
    asOf,
    bar,
  };
}
