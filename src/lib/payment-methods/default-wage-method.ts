import type { PaymentMethod } from "@/lib/api/payment-methods-api";

/**
 * The company's "Mặc định khi trả lương" (po.md §2.2): the one method the
 * server marks `is_default` (S3-BE-2), if it is still active. The wage payment
 * dialogs open with it selected; the user can change or empty the field.
 * Null when none is set: the field then opens empty, as today.
 */
export function defaultWageMethod(methods: readonly PaymentMethod[] | null | undefined): PaymentMethod | null {
  return (methods ?? []).find((m) => m.isActive && m.isDefault === true) ?? null;
}
