/**
 * "Trả cả tháng" API client (S3-BE-2, tl-be2-decision.md §4): the preview
 * for one month, the bulk post, and the 409 bodies the confirmation handles.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/api/http", () => {
  class ApiError extends Error {
    constructor(message: string, public status: number, public data?: unknown) {
      super(message);
    }
  }
  return {
    api: { get: vi.fn().mockResolvedValue({ workers: [] }), post: vi.fn().mockResolvedValue({ count: 0 }) },
    ApiError,
  };
});

import { api, ApiError } from "@/lib/api/http";
import { fetchOwedWorkersForMonth, payMonth, payMonthConflictOf } from "@/lib/api/labor";

beforeEach(() => {
  vi.mocked(api.get).mockClear();
  vi.mocked(api.post).mockClear();
});

describe("pay-month API client", () => {
  it("asks for one month's owed lines", async () => {
    await fetchOwedWorkersForMonth("proj 1", "2026-11");
    expect(api.get).toHaveBeenCalledWith("/projects/proj%201/labor-owed-workers?month=2026-11");
  });

  it("posts the body as given to the bulk route", async () => {
    const body = {
      service_month: "2026-11-01",
      issue_date: "2026-12-08",
      payment_method_id: null,
      idempotency_key: "k-1",
      expected: [{ worker_id: "w1", amount: "1200.00", description: "Sơn — tháng 11 2026" }],
    };
    await payMonth("p1", body);
    expect(api.post).toHaveBeenCalledWith("/projects/p1/labor-payments/bulk", body);
  });

  it("reads the three 409 bodies and nothing else", () => {
    const Err = ApiError as unknown as new (m: string, s: number, d?: unknown) => Error;
    const stale = new Err("conflict", 409, { error: "stale_preview", workers: [{ worker_id: "w1" }], total_owed: "10.00" });
    expect(payMonthConflictOf(stale)).toMatchObject({ error: "stale_preview", total_owed: "10.00" });
    expect(payMonthConflictOf(new Err("c", 409, { error: "nothing_to_pay", workers: [] }))?.error).toBe("nothing_to_pay");
    expect(payMonthConflictOf(new Err("c", 409, { error: "idempotency_key_reused" }))?.error).toBe("idempotency_key_reused");
    // An inactive method is a 409 too, but not one of these: the generic error shows.
    expect(payMonthConflictOf(new Err("c", 409, { error: "Conflict" }))).toBeNull();
    expect(payMonthConflictOf(new Err("c", 500, { error: "stale_preview" }))).toBeNull();
    expect(payMonthConflictOf(new TypeError("Failed to fetch"))).toBeNull();
  });
});
