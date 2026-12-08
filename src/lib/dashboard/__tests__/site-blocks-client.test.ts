import { describe, expect, it } from "vitest";
import {
  buildClientBlock,
  notInvoicedHolds,
  numberToCents,
  type SiteBillingDocument,
  type SiteBillingResponse,
} from "../site-blocks-client";

type Ready = Extract<ReturnType<typeof buildClientBlock>, { kind: "ready" }>;

// Nhà 5 – Vitry as :5100 serves it on 08/12/2026 (back end d60a990 + e8e46ed).
function doc(p: Partial<SiteBillingDocument> & Pick<SiteBillingDocument, "id" | "document_number">): SiteBillingDocument {
  return {
    kind: "facture",
    status: "paid",
    issue_date: "2026-08-28",
    recipient_name: "M. et Mme Garnier",
    total_ht: 0,
    total_ttc: 0,
    payment_due_date: null,
    overdue_days: null,
    ...p,
  };
}

function vitry(): SiteBillingResponse {
  return {
    billing_documents: [
      doc({ id: "f16", document_number: "XDMA-FAC-2026-016", status: "draft", issue_date: "2026-12-07", total_ttc: 27802.27, payment_due_date: "2027-01-06" }),
      doc({ id: "f14", document_number: "XDMA-FAC-2026-014", status: "sent", issue_date: "2026-12-02", total_ttc: 37069.69, payment_due_date: "2027-01-01" }),
      doc({ id: "f09", document_number: "XDMA-FAC-2026-009", status: "paid", issue_date: "2026-10-30", total_ttc: 46337.13, payment_due_date: "2026-11-29" }),
      doc({ id: "d12", document_number: "XDMA-DEV-2026-012", kind: "devis", status: "accepted", issue_date: "2026-10-12", total_ttc: 29600 }),
      doc({ id: "f02", document_number: "XDMA-FAC-2026-002", status: "paid", issue_date: "2026-08-28", total_ttc: 46724.55, payment_due_date: "2026-09-27" }),
      doc({ id: "d05", document_number: "XDMA-DEV-2026-005", kind: "devis", status: "accepted", issue_date: "2026-08-20", total_ttc: 155400 }),
    ],
    summary: {
      accepted_quotes: { count: 2, total: 185000 },
      cancelled: { count: 0, total: 0 },
      draft: { count: 1, total: 27802.27 },
      overdue: { count: 0, total: 0 },
      paid: { count: 2, total: 93061.68 },
      sent_not_due: { count: 1, total: 37069.69 },
    },
    not_yet_invoiced: { accepted_total: 185000, amount: 27066.36, invoiced_total: 157933.64 },
  };
}

describe("numberToCents", () => {
  it("rounds the server's float to whole cents", () => {
    expect(numberToCents(27066.36)).toBe(2706636);
    expect(numberToCents(0.1 + 0.2)).toBe(30);
    expect(numberToCents(185000)).toBe(18500000);
  });
  it("is NaN for anything that is not a finite number", () => {
    expect(numberToCents("12.00")).toBeNaN();
    expect(numberToCents(Number.NaN)).toBeNaN();
    expect(numberToCents(null)).toBeNaN();
  });
});

describe("buildClientBlock — Vitry", () => {
  const view = buildClientBlock(vitry());

  it("is ready, with the rows in the PO's order and the server's numbers", () => {
    expect(view.kind).toBe("ready");
    if (view.kind !== "ready") return;
    expect(view.rows.map((r) => r.key)).toEqual(["paid", "sent", "draft", "notInvoiced", "overdue"]);
    expect(view.rows.map((r) => r.total)).toEqual([93061.68, 37069.69, 27802.27, 27066.36, 0]);
    expect(view.rows.map((r) => r.count)).toEqual([2, 1, 1, null, 0]);
  });

  it("gives the sent row the due date of its invoice", () => {
    if (view.kind !== "ready") throw new Error("not ready");
    expect(view.rows.find((r) => r.key === "sent")?.dueDate).toBe("2027-01-01");
  });

  it("names the two accepted quotes oldest first, and the client", () => {
    if (view.kind !== "ready") throw new Error("not ready");
    expect(view.accepted).toEqual({
      count: 2,
      total: 185000,
      quotes: [
        { number: "XDMA-DEV-2026-005", total: 155400 },
        { number: "XDMA-DEV-2026-012", total: 29600 },
      ],
    });
    expect(view.clientName).toBe("M. et Mme Garnier");
    expect(view.notInvoiced).toEqual({ accepted_total: 185000, amount: 27066.36, invoiced_total: 157933.64 });
  });

  it("lists the four invoices, newest first, and no quote", () => {
    if (view.kind !== "ready") throw new Error("not ready");
    expect(view.documents.map((d) => d.number)).toEqual([
      "XDMA-FAC-2026-016",
      "XDMA-FAC-2026-014",
      "XDMA-FAC-2026-009",
      "XDMA-FAC-2026-002",
    ]);
    expect(view.documents[1]).toMatchObject({ status: "sent", dueDate: "2027-01-01", total: 37069.69 });
    expect(view.overdue).toBe(false);
  });
});

describe("buildClientBlock — the Q3 row", () => {
  it("drops the row and the rule line when the site has no accepted quote", () => {
    const r = vitry();
    r.billing_documents = r.billing_documents.filter((d) => d.kind === "facture");
    r.summary!.accepted_quotes = { count: 0, total: 0 };
    r.not_yet_invoiced = null;
    const view = buildClientBlock(r);
    if (view.kind !== "ready") throw new Error("not ready");
    expect(view.accepted).toBeNull();
    expect(view.notInvoiced).toBeNull();
    expect(view.rows.map((row) => row.key)).toEqual(["paid", "sent", "draft", "overdue"]);
  });

  it("shows 0,00 € when more is invoiced than accepted (never below zero)", () => {
    const r = vitry();
    r.summary!.accepted_quotes = { count: 1, total: 150000 };
    r.not_yet_invoiced = { accepted_total: 150000, amount: 0, invoiced_total: 157933.64 };
    const view = buildClientBlock(r);
    if (view.kind !== "ready") throw new Error("not ready");
    expect(view.rows.find((row) => row.key === "notInvoiced")?.total).toBe(0);
  });

  it("shows the error state, not a figure of its own, when the server's amount does not hold", () => {
    const r = vitry();
    r.not_yet_invoiced = { accepted_total: 185000, amount: 27066.35, invoiced_total: 157933.64 };
    expect(buildClientBlock(r)).toEqual({ kind: "error" });
  });

  it("shows the error state when the invoiced total is not drafts + sent + overdue + paid", () => {
    const r = vitry();
    r.summary!.cancelled = { count: 1, total: 1000 };
    r.not_yet_invoiced = { accepted_total: 185000, amount: 26066.36, invoiced_total: 158933.64 };
    expect(notInvoicedHolds(r.summary!, r.not_yet_invoiced)).toBe(false);
    expect(buildClientBlock(r)).toEqual({ kind: "error" });
  });

  it("shows the error state when the accepted total is not the accepted quotes'", () => {
    const r = vitry();
    r.summary!.accepted_quotes = { count: 2, total: 184000 };
    expect(buildClientBlock(r)).toEqual({ kind: "error" });
  });

  it("shows the error state when accepted quotes exist and not_yet_invoiced is missing", () => {
    const r = vitry();
    delete r.not_yet_invoiced;
    expect(buildClientBlock(r)).toEqual({ kind: "error" });
  });
});

describe("buildClientBlock — other cases", () => {
  it("shows the error state without a summary", () => {
    const r = vitry();
    delete r.summary;
    expect(buildClientBlock(r)).toEqual({ kind: "error" });
  });

  it("marks an overdue invoice, and the sent row's date skips it", () => {
    const r = vitry();
    r.billing_documents.unshift(
      doc({ id: "f18", document_number: "XDMA-FAC-2026-018", status: "sent", issue_date: "2026-10-01", total_ttc: 500, payment_due_date: "2026-10-31", overdue_days: 38 })
    );
    r.summary!.overdue = { count: 1, total: 500 };
    r.not_yet_invoiced = { accepted_total: 185000, amount: 26566.36, invoiced_total: 158433.64 };
    const view = buildClientBlock(r);
    if (view.kind !== "ready") throw new Error("not ready");
    expect(view.overdue).toBe(true);
    expect(view.rows.find((row) => row.key === "overdue")).toMatchObject({ count: 1, total: 500 });
    expect(view.rows.find((row) => row.key === "sent")?.dueDate).toBe("2027-01-01");
    expect(view.documents[0]).toMatchObject({ number: "XDMA-FAC-2026-018", overdueDays: 38 });
  });

  it("names no client when the documents name two", () => {
    const r = vitry();
    r.billing_documents[0] = { ...r.billing_documents[0], recipient_name: "SCI Les Tilleuls" };
    const view = buildClientBlock(r);
    if (view.kind !== "ready") throw new Error("not ready");
    expect(view.clientName).toBeNull();
  });
});

describe("buildClientBlock — wave 4: the server's day and the stacked bar", () => {
  it("passes the server's business day through, and only a YYYY-MM-DD one", () => {
    const r = vitry();
    expect((buildClientBlock(r) as Ready).asOf).toBeNull();
    r.summary!.as_of = "2026-12-09";
    expect((buildClientBlock(r) as Ready).asOf).toBe("2026-12-09");
    r.summary!.as_of = "09/12/2026";
    expect((buildClientBlock(r) as Ready).asOf).toBeNull();
  });

  it("gives the bar the server's buckets in cents, in the drawing's order, without parts at 0,00 €", () => {
    expect((buildClientBlock(vitry()) as Ready).bar).toEqual([
      { key: "paid", cents: 9306168 },
      { key: "sent", cents: 3706969 },
      { key: "draft", cents: 2780227 },
      { key: "notInvoiced", cents: 2706636 },
    ]);
  });

  it("puts an overdue part between sent and draft, and has no bar without an accepted quote", () => {
    const r = vitry();
    r.summary!.overdue = { count: 1, total: 100 };
    r.summary!.sent_not_due = { count: 1, total: 36969.69 };
    expect((buildClientBlock(r) as Ready).bar.map((p) => p.key)).toEqual(["paid", "sent", "overdue", "draft", "notInvoiced"]);
    const none = vitry();
    none.summary!.accepted_quotes = { count: 0, total: 0 };
    none.not_yet_invoiced = null;
    expect((buildClientBlock(none) as Ready).bar).toEqual([]);
  });
});
