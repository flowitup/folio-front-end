/**
 * Tests for payment-methods-actions.ts server actions.
 *
 * Strategy: mock the payment-methods-api module; verify that each action
 * correctly forwards calls, maps happy-path results, and classifies BE errors.
 *
 * Error classification:
 *   409 + reason="duplicate"  → duplicate_label
 *   403                       → forbidden
 *   404                       → not_found
 *   409 + reason="delete"     → builtin_delete
 *   401                       → unauthorized
 *
 * Messages come from paymentMethods.errors in the caller's locale (fr here),
 * never from hard-coded English.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

// ---- Module mocks (must come before any imports of the module under test) ----

vi.mock("@/lib/api/payment-methods-api", () => ({
  fetchPaymentMethods: vi.fn(),
  createPaymentMethod: vi.fn(),
  updatePaymentMethod: vi.fn(),
  deletePaymentMethod: vi.fn(),
  setDefaultPaymentMethod: vi.fn(),
}));

// Server-action session guard is mocked as authenticated by default so
// existing tests focus on BE-error classification. A dedicated test
// below covers the unauthenticated branch.
vi.mock("@/lib/auth/session", () => ({
  getSession: vi.fn().mockResolvedValue({
    user: { id: "11111111-1111-1111-1111-111111111111" },
    accessToken: "test-token",
    expiresAt: Date.now() + 60_000,
  }),
}));

// Translations resolve against the real French catalogue.
vi.mock("next-intl/server", async () => {
  const fr = (await import("@/messages/fr.json")).default as unknown as Record<string, unknown>;
  return {
    getTranslations: async (ns: string) => (key: string) =>
      [...ns.split("."), key].reduce<unknown>((o, k) => (o as Record<string, unknown>)?.[k], fr),
  };
});

// ---- Imports after mocks ----

const {
  listPaymentMethodsAction,
  createPaymentMethodAction,
  updatePaymentMethodAction,
  deletePaymentMethodAction,
  setWageDefaultMethodAction,
} = await import("../payment-methods-actions");

const {
  fetchPaymentMethods,
  createPaymentMethod,
  updatePaymentMethod,
  deletePaymentMethod,
  setDefaultPaymentMethod,
} = await import("@/lib/api/payment-methods-api");

const mockFetch = vi.mocked(fetchPaymentMethods);
const mockCreate = vi.mocked(createPaymentMethod);
const mockUpdate = vi.mocked(updatePaymentMethod);
const mockDelete = vi.mocked(deletePaymentMethod);
const mockSetDefault = vi.mocked(setDefaultPaymentMethod);

// ---- Helpers ----

function httpError(
  status: number,
  body: Record<string, unknown> | null = null
): Error & { status: number; body: Record<string, unknown> | null } {
  const err = new Error(`HTTP ${status}`) as Error & {
    status: number;
    body: Record<string, unknown> | null;
  };
  err.status = status;
  err.body = body;
  return err;
}

// Valid UUIDs — actions reject non-UUID identifiers as defense-in-depth.
const COMPANY_ID = "11111111-1111-1111-1111-111111111111";
const PM_ID = "22222222-2222-2222-2222-222222222222";

const PAYMENT_METHOD = {
  id: PM_ID,
  companyId: COMPANY_ID,
  label: "Bank Transfer",
  isBuiltin: false,
  isActive: true,
  usageCount: 0,
  isCompanyPayment: false,
  isPersonalPayment: false,
};

const BUILTIN_METHOD = {
  id: "pm-builtin-1",
  companyId: COMPANY_ID,
  label: "Cash",
  isBuiltin: true,
  isActive: true,
  usageCount: 3,
  isCompanyPayment: false,
  isPersonalPayment: false,
};

const METHODS_LIST = [BUILTIN_METHOD, PAYMENT_METHOD];

// ---- Tests ----

describe("listPaymentMethodsAction", () => {
  beforeEach(() => vi.clearAllMocks());

  it("happy path — returns ok:true with data from fetchPaymentMethods", async () => {
    mockFetch.mockResolvedValueOnce(METHODS_LIST);
    const result = await listPaymentMethodsAction(COMPANY_ID);
    expect(result).toEqual({ ok: true, data: METHODS_LIST });
    expect(mockFetch).toHaveBeenCalledWith(COMPANY_ID, { includeInactive: false });
  });

  it("passes includeInactive=true when requested", async () => {
    mockFetch.mockResolvedValueOnce(METHODS_LIST);
    await listPaymentMethodsAction(COMPANY_ID, true);
    expect(mockFetch).toHaveBeenCalledWith(COMPANY_ID, { includeInactive: true });
  });

  it("403 → ok:false, error.code='forbidden'", async () => {
    mockFetch.mockRejectedValueOnce(httpError(403));
    const result = await listPaymentMethodsAction(COMPANY_ID);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("forbidden");
  });

  it("401 → ok:false, error.code='unauthorized'", async () => {
    mockFetch.mockRejectedValueOnce(httpError(401));
    const result = await listPaymentMethodsAction(COMPANY_ID);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("unauthorized");
  });

  it("network error → ok:false, error.code='generic'", async () => {
    mockFetch.mockRejectedValueOnce(new Error("Network error"));
    const result = await listPaymentMethodsAction(COMPANY_ID);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("generic");
  });
});

describe("createPaymentMethodAction", () => {
  beforeEach(() => vi.clearAllMocks());

  it("happy path — creates then fetches full list", async () => {
    mockCreate.mockResolvedValueOnce(PAYMENT_METHOD);
    mockFetch.mockResolvedValueOnce(METHODS_LIST);

    const result = await createPaymentMethodAction(COMPANY_ID, "Bank Transfer");

    expect(result).toEqual({ ok: true, data: METHODS_LIST });
    expect(mockCreate).toHaveBeenCalledWith(COMPANY_ID, "Bank Transfer", "none");
    // Should refetch the full list after creation
    expect(mockFetch).toHaveBeenCalledWith(COMPANY_ID);
  });

  it("409 + reason='duplicate' → ok:false, error.code='duplicate_label'", async () => {
    mockCreate.mockRejectedValueOnce(
      httpError(409, { reason: "duplicate", message: "Label already exists." })
    );
    const result = await createPaymentMethodAction(COMPANY_ID, "Cash");
    expect(result).toEqual({
      ok: false,
      error: { code: "duplicate_label", message: "Un moyen de paiement avec ce nom existe déjà." },
    });
  });

  it("403 → ok:false, error.code='forbidden'", async () => {
    mockCreate.mockRejectedValueOnce(httpError(403));
    const result = await createPaymentMethodAction(COMPANY_ID, "Wise");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("forbidden");
  });

  it("400 → ok:false, error.code='validation'", async () => {
    // The BE may reject a label that FE didn't catch (e.g. semantic
    // duplicate-after-trim). Send a label that passes FE validation so
    // the mocked BE 400 is what produces the error.
    mockCreate.mockRejectedValueOnce(httpError(400, { message: "Label not allowed." }));
    const result = await createPaymentMethodAction(COMPANY_ID, "Bank Wire");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("validation");
  });

  it("rejects labels exceeding max length before hitting BE", async () => {
    const result = await createPaymentMethodAction(COMPANY_ID, "x".repeat(121));
    expect(result).toEqual({
      ok: false,
      error: { code: "label_too_long", message: "Le nom est trop long (max 120 caractères)." },
    });
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("accepts labels up to the backend limit of 120 characters", async () => {
    mockCreate.mockResolvedValueOnce(PAYMENT_METHOD);
    mockFetch.mockResolvedValueOnce(METHODS_LIST);
    const result = await createPaymentMethodAction(COMPANY_ID, "x".repeat(120));
    expect(result.ok).toBe(true);
    expect(mockCreate).toHaveBeenCalledWith(COMPANY_ID, "x".repeat(120), "none");
  });

  it("passes the chosen purse and refuses an unknown one", async () => {
    mockCreate.mockResolvedValue({} as never);
    mockFetch.mockResolvedValue(METHODS_LIST);
    expect((await createPaymentMethodAction(COMPANY_ID, "Carte", "personal")).ok).toBe(true);
    expect(mockCreate).toHaveBeenCalledWith(COMPANY_ID, "Carte", "personal");
    const refused = await createPaymentMethodAction(COMPANY_ID, "Carte", "both" as never);
    expect(refused.ok).toBe(false);
  });

  it("rejects a blank label with label_required", async () => {
    const result = await createPaymentMethodAction(COMPANY_ID, "   ");
    expect(result).toEqual({ ok: false, error: { code: "label_required", message: "Le nom est requis." } });
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("a non-UUID company id gives a translated validation error", async () => {
    const result = await createPaymentMethodAction("not-a-uuid", "Wise");
    expect(result).toEqual({
      ok: false,
      error: { code: "validation", message: "Saisie invalide. Vérifiez votre saisie et réessayez." },
    });
  });

  it("an unexpected error never leaks the API client's English text", async () => {
    mockCreate.mockRejectedValueOnce(new Error("Failed to create payment method (HTTP 500)"));
    const result = await createPaymentMethodAction(COMPANY_ID, "Wise");
    expect(result).toEqual({
      ok: false,
      error: { code: "generic", message: "Une erreur est survenue. Veuillez réessayer." },
    });
  });

  it("429 → ok:false, error.code='rate_limited'", async () => {
    mockCreate.mockRejectedValueOnce(httpError(429));
    const result = await createPaymentMethodAction(COMPANY_ID, "Stripe");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("rate_limited");
  });
});

describe("updatePaymentMethodAction", () => {
  beforeEach(() => vi.clearAllMocks());

  it("happy path — patches then returns refreshed list", async () => {
    const renamed = { ...PAYMENT_METHOD, label: "Wire Transfer" };
    mockUpdate.mockResolvedValueOnce(renamed);
    mockFetch.mockResolvedValueOnce([BUILTIN_METHOD, renamed]);

    const result = await updatePaymentMethodAction(COMPANY_ID, PM_ID, {
      label: "Wire Transfer",
    });

    expect(result.ok).toBe(true);
    if (result.ok) expect(result.data[1].label).toBe("Wire Transfer");
    expect(mockUpdate).toHaveBeenCalledWith(COMPANY_ID, PM_ID, {
      label: "Wire Transfer",
    });
  });

  it("409 + reason='duplicate' → duplicate_label", async () => {
    mockUpdate.mockRejectedValueOnce(
      httpError(409, { reason: "duplicate" })
    );
    const result = await updatePaymentMethodAction(COMPANY_ID, PM_ID, {
      label: "Cash",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("duplicate_label");
  });

  it("409 refund_tracked_expenses and builtin company flag get their own codes", async () => {
    mockUpdate.mockRejectedValueOnce(httpError(409, { error: "refund_tracked_expenses", count: 2 }));
    const tracked = await updatePaymentMethodAction(COMPANY_ID, PM_ID, { isCompanyPayment: true });
    expect(tracked.ok === false && tracked.error.code).toBe("refund_tracked_expenses");

    mockUpdate.mockRejectedValueOnce(httpError(409, { error: "builtin_protected", reason: "company_flag" }));
    const builtin = await updatePaymentMethodAction(COMPANY_ID, PM_ID, { isCompanyPayment: false });
    expect(builtin.ok === false && builtin.error.code).toBe("builtin_company_flag");
  });

  it("404 → not_found", async () => {
    mockUpdate.mockRejectedValueOnce(httpError(404));
    const result = await updatePaymentMethodAction(COMPANY_ID, PM_ID, {
      label: "X",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("not_found");
  });

  it("a rename longer than 120 characters is refused as label_too_long", async () => {
    const result = await updatePaymentMethodAction(COMPANY_ID, PM_ID, { label: "y".repeat(121) });
    expect(result.ok === false && result.error.code).toBe("label_too_long");
    expect(mockUpdate).not.toHaveBeenCalled();
  });
});

describe("deletePaymentMethodAction", () => {
  beforeEach(() => vi.clearAllMocks());

  it("happy path — deletes then returns refreshed list", async () => {
    mockDelete.mockResolvedValueOnce(undefined);
    mockFetch.mockResolvedValueOnce([BUILTIN_METHOD]);

    const result = await deletePaymentMethodAction(COMPANY_ID, PM_ID);

    expect(result).toEqual({ ok: true, data: [BUILTIN_METHOD] });
    expect(mockDelete).toHaveBeenCalledWith(COMPANY_ID, PM_ID);
  });

  it("409 + reason='delete' → builtin_delete", async () => {
    mockDelete.mockRejectedValueOnce(
      httpError(409, { reason: "delete" })
    );
    const result = await deletePaymentMethodAction(COMPANY_ID, PM_ID);
    expect(result).toEqual({
      ok: false,
      error: { code: "builtin_delete", message: "Les moyens intégrés ne peuvent pas être supprimés." },
    });
  });

  it("403 → forbidden (permission_denied mapping)", async () => {
    mockDelete.mockRejectedValueOnce(httpError(403));
    const result = await deletePaymentMethodAction(COMPANY_ID, PM_ID);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("forbidden");
  });

  it("404 → not_found", async () => {
    mockDelete.mockRejectedValueOnce(httpError(404));
    const result = await deletePaymentMethodAction(COMPANY_ID, PM_ID);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("not_found");
  });

  it("401 → unauthorized", async () => {
    mockDelete.mockRejectedValueOnce(httpError(401));
    const result = await deletePaymentMethodAction(COMPANY_ID, PM_ID);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("unauthorized");
  });
});

describe("setWageDefaultMethodAction (\"Mặc định khi trả lương\")", () => {
  beforeEach(() => vi.clearAllMocks());

  it("sets the method, then returns the refreshed list", async () => {
    mockSetDefault.mockResolvedValueOnce(undefined);
    mockFetch.mockResolvedValueOnce([{ ...PAYMENT_METHOD, isDefault: true }]);
    const result = await setWageDefaultMethodAction(COMPANY_ID, PM_ID);
    expect(mockSetDefault).toHaveBeenCalledWith(COMPANY_ID, PM_ID);
    expect(result).toEqual({ ok: true, data: [{ ...PAYMENT_METHOD, isDefault: true }] });
  });

  it("null clears it", async () => {
    mockSetDefault.mockResolvedValueOnce(undefined);
    mockFetch.mockResolvedValueOnce(METHODS_LIST);
    const result = await setWageDefaultMethodAction(COMPANY_ID, null);
    expect(mockSetDefault).toHaveBeenCalledWith(COMPANY_ID, null);
    expect(result.ok).toBe(true);
  });

  it("400 (a method that is not active in this company) → validation, in the caller's words", async () => {
    mockSetDefault.mockRejectedValueOnce(httpError(400, { error: "ValidationError" }));
    const result = await setWageDefaultMethodAction(COMPANY_ID, PM_ID);
    expect(result).toEqual({
      ok: false,
      error: { code: "validation", message: "Saisie invalide. Vérifiez votre saisie et réessayez." },
    });
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("403 (a manager) → forbidden", async () => {
    mockSetDefault.mockRejectedValueOnce(httpError(403));
    const result = await setWageDefaultMethodAction(COMPANY_ID, PM_ID);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("forbidden");
  });

  it("a non-UUID method id is refused before any call", async () => {
    const result = await setWageDefaultMethodAction(COMPANY_ID, "not-a-uuid");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("validation");
    expect(mockSetDefault).not.toHaveBeenCalled();
  });
});
