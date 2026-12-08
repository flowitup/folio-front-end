/**
 * setDefaultPaymentMethod (S3-WEB-7, po.md §2.2): the wage default is set or
 * cleared by PUT /companies/<id> carrying `default_payment_method_id` ALONE, so
 * no other company field can be touched by the switch in Cài đặt.
 */
import { describe, it, expect, vi, afterEach } from "vitest";

vi.mock("@/lib/api/auth-header", () => ({
  sessionAuthHeader: vi.fn().mockResolvedValue({ Authorization: "Bearer t" }),
}));

import { setDefaultPaymentMethod } from "../payment-methods-api";
import { env } from "@/lib/config/env";

afterEach(() => vi.unstubAllGlobals());

function reply(status: number, body: unknown) {
  const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const COMPANY = "11111111-1111-1111-1111-111111111111";
const METHOD = "22222222-2222-2222-2222-222222222222";

describe("setDefaultPaymentMethod", () => {
  it("sets: PUT /companies/<id> with the method id and nothing else", async () => {
    const fetchMock = reply(200, { id: COMPANY, default_payment_method_id: METHOD });
    await setDefaultPaymentMethod(COMPANY, METHOD);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${env.apiBaseUrl}/companies/${COMPANY}`);
    expect(init.method).toBe("PUT");
    expect(JSON.parse(String(init.body))).toEqual({ default_payment_method_id: METHOD });
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer t");
  });

  it("clears: an explicit null", async () => {
    const fetchMock = reply(200, { id: COMPANY, default_payment_method_id: null });
    await setDefaultPaymentMethod(COMPANY, null);
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toEqual({ default_payment_method_id: null });
  });

  it("a refusal throws with the status and the body, for the action to classify", async () => {
    reply(400, { error: "ValidationError", message: "default_payment_method_id must be an active payment method of this company" });
    await expect(setDefaultPaymentMethod(COMPANY, METHOD)).rejects.toMatchObject({
      status: 400,
      body: { error: "ValidationError" },
    });
  });
});
