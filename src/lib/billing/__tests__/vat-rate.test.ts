import { describe, it, expect } from "vitest";
import { formatBillingVatRate } from "@/lib/billing/vat-rate";

describe("formatBillingVatRate", () => {
  it("writes the C6 form in every language: comma, no-break space before %", () => {
    expect(formatBillingVatRate("5.5", "fr")).toBe("5,5\u00a0%");
    expect(formatBillingVatRate("5.5", "en")).toBe("5,5\u00a0%");
    expect(formatBillingVatRate("5.5", "vi")).toBe("5,5\u00a0%");
  });

  it("drops the API's trailing zeros", () => {
    expect(formatBillingVatRate("10.00", "fr")).toBe("10\u00a0%");
    expect(formatBillingVatRate("5.50", "en")).toBe("5,5\u00a0%");
    expect(formatBillingVatRate("8.25", "vi")).toBe("8,25\u00a0%");
  });

  it("shows text that is not a number as typed", () => {
    expect(formatBillingVatRate("", "fr")).toBe("");
    expect(formatBillingVatRate("abc", "en")).toBe("abc");
  });
});
