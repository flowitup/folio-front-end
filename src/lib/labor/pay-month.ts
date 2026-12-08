/**
 * "Trả cả tháng" (C2, po.md §2.1; contract tl-be2-decision.md §4): the pure
 * part of the confirmation, kept out of React so the money rules are tested
 * alone.
 *
 * - `expected` carries the server's `owed` string untouched: never parsed
 *   through a float and written again.
 * - The total on the button is added in integer cents.
 * - One idempotency key per opening of the confirmation; the same key on a
 *   retry, and after a `stale_preview` redraw.
 */
import type { OwedWorker, PayMonthLine, PayMonthPayload } from "@/types/labor";

/**
 * Integer cents of a server amount ("1200.00", "8717.5", "-3.40"), read as
 * text so no float rounding can creep in. Null for anything that is not a
 * plain decimal with at most 2 decimals.
 */
export function centsOf(amount: string): number | null {
  const m = /^(-)?(\d+)(?:\.(\d{1,2}))?$/.exec(amount.trim());
  if (!m) return null;
  const cents = Number(m[2]) * 100 + Number((m[3] ?? "").padEnd(2, "0") || "0");
  return m[1] ? -cents : cents;
}

/** The lines of the confirmation: every worker owed above 0 for that month. */
export function payableWorkers(workers: OwedWorker[]): OwedWorker[] {
  return workers.filter((w) => (centsOf(w.owed) ?? 0) > 0);
}

export interface PayMonthSelection {
  /** Ticked workers. */
  count: number;
  /** Their owed amounts added in integer cents. */
  totalCents: number;
}

/** What the total line and the button say: the ticked workers and their sum, in cents. */
export function selectionOf(workers: OwedWorker[], ticked: ReadonlySet<string>): PayMonthSelection {
  let count = 0;
  let totalCents = 0;
  for (const w of workers) {
    if (!ticked.has(w.worker_id)) continue;
    const cents = centsOf(w.owed);
    if (cents === null || cents <= 0) continue;
    count += 1;
    totalCents += cents;
  }
  return { count, totalCents };
}

/**
 * The body's `expected`: the ticked workers with the server's own `owed`
 * string, in the list's order, each with the single dialog's line text.
 */
export function expectedLines(
  workers: OwedWorker[],
  ticked: ReadonlySet<string>,
  describe: (worker: OwedWorker) => string
): PayMonthLine[] {
  return workers
    .filter((w) => ticked.has(w.worker_id) && (centsOf(w.owed) ?? 0) > 0)
    .map((w) => ({ worker_id: w.worker_id, amount: w.owed, description: describe(w) }));
}

/**
 * After a `stale_preview`, the fresh list replaces the old one. A worker the
 * user had unticked stays unticked; a worker who is new in the list comes in
 * ticked, as every worker does when the confirmation opens.
 */
export function tickedAfterRedraw(
  previous: OwedWorker[],
  ticked: ReadonlySet<string>,
  fresh: OwedWorker[]
): Set<string> {
  const before = new Set(previous.map((w) => w.worker_id));
  const next = new Set<string>();
  for (const w of payableWorkers(fresh)) {
    if (!before.has(w.worker_id) || ticked.has(w.worker_id)) next.add(w.worker_id);
  }
  return next;
}

/** A new idempotency key (uuid v4), made when the confirmation opens. */
export function newIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  // Fallback for old engines: RFC 4122 v4 from getRandomValues.
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** Integer cents written back as the API's decimal string: 871750 → "8717.50", 5 → "0.05". */
export function amountOfCents(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(Math.trunc(cents));
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

/** The part of a bulk body the idempotency key stands for: everything but the key. */
export type PayMonthContent = Omit<PayMonthPayload, "idempotency_key">;

/**
 * True when two bodies would write the same set (same month, date, method and
 * lines, in the same order). The confirmation keeps its key only for the same
 * content: after a failed send, a changed tick, date or method gets a new key,
 * because the server answers 409 `idempotency_key_reused` to the same key with
 * other content.
 */
export function samePayMonthContent(a: PayMonthContent, b: PayMonthContent): boolean {
  if (
    a.service_month !== b.service_month ||
    a.issue_date !== b.issue_date ||
    a.payment_method_id !== b.payment_method_id ||
    a.expected.length !== b.expected.length
  ) {
    return false;
  }
  return a.expected.every((line, i) => {
    const other = b.expected[i];
    return (
      line.worker_id === other.worker_id &&
      line.amount === other.amount &&
      (line.description ?? "") === (other.description ?? "")
    );
  });
}

/**
 * True when a line's `owed` is not a plain amount with at most 2 decimals.
 * The confirmation then shows its load error: dropping the line would show a
 * shorter list, or "Tháng 11 đã trả đủ." for a month that is not paid.
 */
export function hasUnreadableAmount(workers: readonly OwedWorker[]): boolean {
  return workers.some((w) => centsOf(w.owed) === null);
}
