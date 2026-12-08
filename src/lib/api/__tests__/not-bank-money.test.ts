/**
 * S3-WEB-16 (dev/bank-flag-contract.md §6): the one-tap toggle of the flag
 * "Không phải tiền NH" is today's update route with a body holding only the
 * flag, so the server writes no bell line for it. There is no route of its own.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/api/http", () => ({
  api: { put: vi.fn().mockResolvedValue({ id: "inv-1" }) },
  ApiError: class ApiError extends Error {},
  getCsrfHeader: () => ({}),
}));

import { api } from "@/lib/api/http";
import { setNotBankMoney } from "@/lib/api/invoice-api";

beforeEach(() => vi.mocked(api.put).mockClear());

describe("setNotBankMoney", () => {
  it("sets the flag with a PUT on the row whose body is only the flag", async () => {
    await setNotBankMoney("proj 1", "inv/9", true);
    expect(api.put).toHaveBeenCalledTimes(1);
    expect(api.put).toHaveBeenCalledWith("/projects/proj%201/invoices/inv%2F9", { not_bank_money: true });
  });

  it("clears it the same way", async () => {
    await setNotBankMoney("p1", "i1", false);
    expect(api.put).toHaveBeenCalledWith("/projects/p1/invoices/i1", { not_bank_money: false });
  });
});
