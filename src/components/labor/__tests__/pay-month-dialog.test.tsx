/**
 * S3-WEB-7 (C2, po.md §2.1 and §2.2, owner card 2 = A; contract
 * tl-be2-decision.md §4): "Trả cả tháng" on the web. One test per rule the
 * Tech Lead checks: the owed strings go out untouched, one key per opening and
 * the same key on a retry, `stale_preview` redraws, `nothing_to_pay` closes,
 * `idempotency_key_reused` reads again under a new key, 200 `replayed` gives
 * the toast once, nothing closes the dialog while the post runs, the wage
 * default opens selected, a close after a send without an answer reads the
 * month again, an amount the page cannot read shows the load error.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { toast } from "sonner";
import { ApiError } from "@/lib/api/http";
import { fetchOwedWorkersForMonth, payMonth } from "@/lib/api/labor";
import { listPaymentMethodsAction } from "@/app/[locale]/(app)/settings/companies/[id]/_actions/payment-methods-actions";
import { formatMoney, formatMonthYear } from "@/lib/utils/formatters";
import type { OwedWorker, OwedWorkersResponse, PayMonthPayload, PayMonthResponse } from "@/types/labor";
import { PayMonth } from "../pay-month-dialog";

vi.mock("next-intl", () => ({
  useTranslations: (namespace?: string) => (key: string, params?: Record<string, unknown>) => {
    const full = namespace ? `${namespace}.${key}` : key;
    return params ? `${full}(${JSON.stringify(params)})` : full;
  },
  useLocale: () => "vi",
}));

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

vi.mock("@/lib/api/labor", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/labor")>()),
  fetchOwedWorkersForMonth: vi.fn(),
  payMonth: vi.fn(),
}));

vi.mock("@/app/[locale]/(app)/settings/companies/[id]/_actions/payment-methods-actions", () => ({
  listPaymentMethodsAction: vi.fn(),
}));

const confirmWrite = vi.fn(async (_months: string[]) => true);
vi.mock("@/components/labor/month-closure-context", () => ({
  useLaborMonthClosures: () => ({ confirmWrite }),
}));

vi.mock("@/components/invoices/payment-method-select", () => ({
  PaymentMethodSelect: ({
    id,
    value,
    onChange,
    fallbackSelectedLabel,
  }: {
    id?: string;
    value: string | null;
    onChange: (id: string | null) => void;
    fallbackSelectedLabel?: string | null;
  }) => (
    <select
      id={id}
      data-testid="pay-month-method"
      data-label={fallbackSelectedLabel ?? ""}
      value={value ?? ""}
      onChange={(e) => onChange(e.target.value || null)}
    >
      <option value="">Không có</option>
      <option value="pm-transfer">Virement</option>
      <option value="pm-cash">Tiền mặt</option>
    </select>
  ),
}));

const owedMock = vi.mocked(fetchOwedWorkersForMonth);
const payMock = vi.mocked(payMonth);
const methodsMock = vi.mocked(listPaymentMethodsAction);

const worker = (worker_id: string, name: string, owed: string): OwedWorker => ({
  worker_id,
  name,
  is_active: true,
  owed,
  overpaid: "0.00",
  unassigned_paid: "0.00",
  months: [{ month: "2026-11", earned: owed, paid: "0.00", remaining: owed }],
});

const SON = worker("w-son", "Hoàng Văn Sơn", "1200.00");
const LAN = worker("w-lan", "Nguyễn Thị Lan", "517.5");
const owedList = (workers: OwedWorker[]): OwedWorkersResponse => ({
  as_of: "2026-12-08",
  workers,
  total_owed: "0.00",
});

const METHODS = [
  {
    id: "pm-transfer",
    companyId: "co-demo",
    label: "Virement",
    isBuiltin: false,
    isActive: true,
    usageCount: 3,
    isCompanyPayment: true,
    isPersonalPayment: false,
    isDefault: true,
  },
  {
    id: "pm-cash",
    companyId: "co-demo",
    label: "Tiền mặt",
    isBuiltin: false,
    isActive: true,
    usageCount: 1,
    isCompanyPayment: false,
    isPersonalPayment: false,
    isDefault: false,
  },
];

function todayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function answer(count: number, total: string, extra: Partial<PayMonthResponse> = {}): PayMonthResponse {
  return { batch_id: "batch-1", service_month: "2026-11-01", count, total, invoices: [], ...extra };
}

function conflict(error: string, workers: OwedWorker[] = []): ApiError {
  return new ApiError("HTTP 409: CONFLICT", 409, { error, message: error, workers, total_owed: "0.00" });
}

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const onPaid = vi.fn();
/** The single dialog's line text: "<Tên> — tháng 11 năm 2026". */
const line = (name: string) => `${name} — ${formatMonthYear("2026-11", "vi")}`;

function renderPayMonth(props: Partial<React.ComponentProps<typeof PayMonth>> = {}) {
  return render(
    <PayMonth
      projectId="proj-demo"
      month="2026-11"
      siteName="Downtown Office Tower"
      companyId="co-demo"
      onPaid={onPaid}
      {...props}
    />,
  );
}

async function openDialog() {
  const button = await screen.findByTestId("pay-month-open");
  await waitFor(() => expect(button).not.toBeDisabled());
  fireEvent.click(button);
  const dialog = await screen.findByTestId("pay-month-dialog");
  await within(dialog).findByTestId("pay-month-list");
  await waitFor(() => expect(within(dialog).getByTestId("pay-month-submit")).not.toBeDisabled());
  return dialog;
}

function sent(call = 0): PayMonthPayload {
  return payMock.mock.calls[call][1];
}

/** The element's own text, with the C6 narrow spaces kept (toHaveTextContent folds them). */
const text = (el: HTMLElement) => el.textContent ?? "";

beforeEach(() => {
  // Reset, not clear: a once-value left by a failed test must not leak into the next one.
  vi.resetAllMocks();
  confirmWrite.mockImplementation(async () => true);
  owedMock.mockResolvedValue(owedList([SON, LAN]));
  methodsMock.mockResolvedValue({ ok: true, data: METHODS });
});

describe("PayMonth entry", () => {
  it("names the viewed month and opens with every owed worker ticked", async () => {
    renderPayMonth();
    expect(await screen.findByTestId("pay-month-open")).toHaveTextContent('labor.payMonth.button({"month":"11"');
    const dialog = await openDialog();
    expect(within(dialog).getByText(/labor\.payMonth\.title/)).toHaveTextContent('"site":"Downtown Office Tower"');
    const boxes = within(dialog).getAllByRole("checkbox");
    expect(boxes).toHaveLength(2);
    boxes.forEach((b) => expect(b).toBeChecked());
    // Read-only amounts: no amount field, the server's figures in the C6 format.
    // The only text box is the typed date (S3-WEB-23), never an amount.
    expect(within(dialog).queryAllByRole("textbox")).toEqual([within(dialog).getByTestId("pay-month-date")]);
    expect(text(within(dialog).getByTestId("pay-month-row-w-son"))).toContain(formatMoney("1200.00"));
    expect(text(within(dialog).getByTestId("pay-month-row-w-lan"))).toContain(formatMoney("517.5"));
    const total = formatMoney("1717.50");
    expect(text(within(dialog).getByTestId("pay-month-total"))).toContain(`"count":2,"amount":"${total}"`);
    expect(text(within(dialog).getByTestId("pay-month-submit"))).toContain(`"count":2,"amount":"${total}"`);
    // The entry read and a fresh read for the opening.
    expect(owedMock).toHaveBeenCalledTimes(2);
    expect(owedMock).toHaveBeenLastCalledWith("proj-demo", "2026-11");
  });

  it("an amount the page cannot read: the entry stays usable and the dialog shows the load error, never a shorter list", async () => {
    // TL wave 5, should-fix: such a line was dropped, so a month with only it said "đã trả đủ".
    owedMock.mockResolvedValue(owedList([SON, worker("w-odd", "Lê Văn Tư", "12.345")]));
    renderPayMonth();
    const button = await screen.findByTestId("pay-month-open");
    await waitFor(() => expect(button).not.toBeDisabled());
    expect(screen.queryByTestId("disabled-reason")).toBeNull();
    fireEvent.click(button);
    const dialog = await screen.findByTestId("pay-month-dialog");
    expect(await within(dialog).findByTestId("pay-month-load-failed")).toBeInTheDocument();
    expect(within(dialog).queryByTestId("pay-month-list")).toBeNull();
    expect(within(dialog).getByTestId("pay-month-submit")).toBeDisabled();
  });

  it("is disabled and says the month is paid when nobody is owed", async () => {
    owedMock.mockResolvedValue(owedList([]));
    renderPayMonth();
    const button = await screen.findByTestId("pay-month-open");
    await waitFor(() => expect(screen.getByTestId("disabled-reason")).toBeInTheDocument());
    expect(button).toBeDisabled();
    expect(screen.getByTestId("disabled-reason")).toHaveAttribute(
      "title",
      expect.stringContaining("labor.payMonth.nothingOwed"),
    );
  });
});

describe("PayMonth body", () => {
  it("sends the owed strings untouched, the single dialog's line text, today and the wage default", async () => {
    payMock.mockResolvedValue(answer(2, "1717.50"));
    renderPayMonth();
    const dialog = await openDialog();
    expect(within(dialog).getByTestId("pay-month-method")).toHaveValue("pm-transfer");
    expect(within(dialog).getByTestId("pay-month-wage-default")).toHaveTextContent("paymentMethods.wageDefault.hint");
    fireEvent.click(within(dialog).getByTestId("pay-month-submit"));
    await waitFor(() => expect(payMock).toHaveBeenCalledTimes(1));
    const body = sent();
    expect(payMock.mock.calls[0][0]).toBe("proj-demo");
    expect(body.service_month).toBe("2026-11-01");
    expect(body.issue_date).toBe(todayKey());
    expect(body.payment_method_id).toBe("pm-transfer");
    expect(body.idempotency_key).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(body.expected).toEqual([
      { worker_id: "w-son", amount: "1200.00", description: line("Hoàng Văn Sơn") },
      { worker_id: "w-lan", amount: "517.5", description: line("Nguyễn Thị Lan") },
    ]);
    expect(confirmWrite).toHaveBeenCalledWith(["2026-11"]);
    await waitFor(() => expect(screen.queryByTestId("pay-month-dialog")).toBeNull());
    expect(toast.success).toHaveBeenCalledTimes(1);
    expect(vi.mocked(toast.success).mock.calls[0][0]).toContain(`"count":2,"amount":"${formatMoney("1717.50")}"`);
    expect(onPaid).toHaveBeenCalledTimes(1);
  });

  it("an unticked worker is not paid; the line and the button follow; nobody ticked disables the button", async () => {
    payMock.mockResolvedValue(answer(1, "517.50"));
    renderPayMonth();
    const dialog = await openDialog();
    fireEvent.click(within(dialog).getAllByRole("checkbox")[0]);
    const rest = formatMoney("517.50");
    expect(text(within(dialog).getByTestId("pay-month-total"))).toContain(`"count":1,"amount":"${rest}"`);
    expect(text(within(dialog).getByTestId("pay-month-submit"))).toContain(`"count":1,"amount":"${rest}"`);
    fireEvent.click(within(dialog).getAllByRole("checkbox")[1]);
    expect(within(dialog).getByTestId("pay-month-submit")).toBeDisabled();
    fireEvent.click(within(dialog).getAllByRole("checkbox")[1]);
    fireEvent.click(within(dialog).getByTestId("pay-month-submit"));
    await waitFor(() => expect(payMock).toHaveBeenCalledTimes(1));
    expect(sent().expected.map((l) => l.worker_id)).toEqual(["w-lan"]);
  });

  it("S3-WEB-22: each row's box is the shared checkbox; the worker's name ticks it; it waits while the post runs", async () => {
    const post = deferred<PayMonthResponse>();
    payMock.mockReturnValue(post.promise);
    renderPayMonth();
    const dialog = await openDialog();
    const boxes = within(dialog).getAllByRole("checkbox");
    boxes.forEach((b) => {
      expect(b).toHaveAttribute("data-slot", "checkbox");
      expect(b.tagName).toBe("BUTTON");
    });
    // The row is its label: a click on the name unticks and ticks again, once each.
    fireEvent.click(within(within(dialog).getByTestId("pay-month-row-w-lan")).getByText(LAN.name));
    expect(boxes[1]).toHaveAttribute("aria-checked", "false");
    fireEvent.click(within(within(dialog).getByTestId("pay-month-row-w-lan")).getByText(LAN.name));
    expect(boxes[1]).toHaveAttribute("aria-checked", "true");
    fireEvent.click(within(dialog).getByTestId("pay-month-submit"));
    await waitFor(() => boxes.forEach((b) => expect(b).toBeDisabled()));
    post.resolve(answer(2, "1717.50"));
    await waitFor(() => expect(toast.success).toHaveBeenCalledTimes(1));
  });

  it("S3-WEB-23: a date text that is not a day cannot be paid; the day it reads is sent", async () => {
    payMock.mockResolvedValue(answer(2, "1717.50"));
    renderPayMonth();
    const dialog = await openDialog();
    const date = within(dialog).getByTestId("pay-month-date");
    expect(date).toHaveAttribute("type", "text");
    const submit = within(dialog).getByTestId("pay-month-submit");

    fireEvent.change(date, { target: { value: "29/02/2026" } });
    fireEvent.blur(date);
    expect(date).toHaveValue("29/02/2026");
    expect(date).toHaveAttribute("aria-invalid", "true");
    await waitFor(() => expect(submit).toBeDisabled());
    fireEvent.click(submit);
    expect(payMock).not.toHaveBeenCalled();

    fireEvent.change(date, { target: { value: "28/02/2026" } });
    await waitFor(() => expect(submit).not.toBeDisabled());
    fireEvent.click(submit);
    await waitFor(() => expect(payMock).toHaveBeenCalledTimes(1));
    expect(sent().issue_date).toBe("2026-02-28");
  });

  it("no default set, or the default archived: the method stays empty and null is sent", async () => {
    methodsMock.mockResolvedValue({
      ok: true,
      data: METHODS.map((m) => (m.isDefault ? { ...m, isActive: false } : m)),
    });
    payMock.mockResolvedValue(answer(2, "1717.50"));
    renderPayMonth();
    const dialog = await openDialog();
    expect(within(dialog).getByTestId("pay-month-method")).toHaveValue("");
    expect(within(dialog).queryByTestId("pay-month-wage-default")).toBeNull();
    fireEvent.click(within(dialog).getByTestId("pay-month-submit"));
    await waitFor(() => expect(payMock).toHaveBeenCalledTimes(1));
    expect(sent().payment_method_id).toBeNull();
  });

  it("the user may change or empty the preselected method", async () => {
    payMock.mockResolvedValue(answer(2, "1717.50"));
    renderPayMonth();
    const dialog = await openDialog();
    fireEvent.change(within(dialog).getByTestId("pay-month-method"), { target: { value: "" } });
    // The caption names the preselected default only; a user's choice drops it.
    expect(within(dialog).queryByTestId("pay-month-wage-default")).toBeNull();
    fireEvent.click(within(dialog).getByTestId("pay-month-submit"));
    await waitFor(() => expect(payMock).toHaveBeenCalledTimes(1));
    expect(sent().payment_method_id).toBeNull();
  });

  it("a closed month that the user does not confirm sends nothing", async () => {
    confirmWrite.mockImplementation(async () => false);
    renderPayMonth();
    const dialog = await openDialog();
    fireEvent.click(within(dialog).getByTestId("pay-month-submit"));
    await waitFor(() => expect(confirmWrite).toHaveBeenCalledWith(["2026-11"]));
    expect(payMock).not.toHaveBeenCalled();
    expect(screen.getByTestId("pay-month-dialog")).toBeInTheDocument();
  });
});

describe("PayMonth key and answers", () => {
  it("each opening has its own key", async () => {
    payMock.mockResolvedValue(answer(2, "1717.50"));
    renderPayMonth();
    let dialog = await openDialog();
    fireEvent.click(within(dialog).getByTestId("pay-month-submit"));
    await waitFor(() => expect(screen.queryByTestId("pay-month-dialog")).toBeNull());
    dialog = await openDialog();
    fireEvent.click(within(dialog).getByTestId("pay-month-submit"));
    await waitFor(() => expect(payMock).toHaveBeenCalledTimes(2));
    expect(sent(1).idempotency_key).not.toBe(sent(0).idempotency_key);
  });

  it("no answer: says so, and 'Thử lại' sends the same body under the same key", async () => {
    payMock.mockRejectedValueOnce(new TypeError("Failed to fetch")).mockResolvedValueOnce(answer(2, "1717.50", { replayed: true }));
    renderPayMonth();
    const dialog = await openDialog();
    fireEvent.click(within(dialog).getByTestId("pay-month-submit"));
    expect(await within(dialog).findByTestId("pay-month-offline")).toHaveTextContent("labor.payMonth.offline");
    fireEvent.click(within(dialog).getByTestId("pay-month-offline-retry"));
    await waitFor(() => expect(payMock).toHaveBeenCalledTimes(2));
    expect(sent(1)).toEqual(sent(0));
    // 200 replayed: the same toast as 201, once.
    await waitFor(() => expect(toast.success).toHaveBeenCalledTimes(1));
    expect(onPaid).toHaveBeenCalledTimes(1);
  });

  it("closed with 'Hủy' after a send without an answer, the tab reads the month again, once", async () => {
    // TL wave 5, must-fix: the server may have written the set; the tab must not still show it owed.
    payMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    renderPayMonth();
    const dialog = await openDialog();
    fireEvent.click(within(dialog).getByTestId("pay-month-submit"));
    await within(dialog).findByTestId("pay-month-offline");
    expect(onPaid).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "labor.cancel" }));
    await waitFor(() => expect(screen.queryByTestId("pay-month-dialog")).toBeNull());
    expect(onPaid).toHaveBeenCalledTimes(1);
    expect(toast.success).not.toHaveBeenCalled();
    expect(payMock).toHaveBeenCalledTimes(1);
  });

  it("a send without an answer, then a changed tick answered by stale_preview, then 'Hủy': the tab still reads the month again", async () => {
    // The first set may have been written; the 409 for the second body must not hide that.
    const binh = worker("w-binh", "Trần Văn Bình", "300.00");
    payMock.mockRejectedValueOnce(new TypeError("Failed to fetch")).mockRejectedValueOnce(conflict("stale_preview", [binh]));
    renderPayMonth();
    const dialog = await openDialog();
    fireEvent.click(within(dialog).getByTestId("pay-month-submit"));
    await within(dialog).findByTestId("pay-month-offline");
    fireEvent.click(within(dialog).getAllByRole("checkbox")[1]);
    fireEvent.click(within(dialog).getByTestId("pay-month-submit"));
    expect(await within(dialog).findByTestId("pay-month-stale")).toBeInTheDocument();
    expect(sent(1).idempotency_key).not.toBe(sent(0).idempotency_key);
    expect(onPaid).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "labor.cancel" }));
    await waitFor(() => expect(screen.queryByTestId("pay-month-dialog")).toBeNull());
    expect(onPaid).toHaveBeenCalledTimes(1);
  });

  it("closed with 'Hủy' before any send, the tab is not read again", async () => {
    renderPayMonth();
    const dialog = await openDialog();
    fireEvent.click(within(dialog).getByRole("button", { name: "labor.cancel" }));
    await waitFor(() => expect(screen.queryByTestId("pay-month-dialog")).toBeNull());
    expect(onPaid).not.toHaveBeenCalled();
    expect(payMock).not.toHaveBeenCalled();
  });

  it("a failure keeps the dialog open with 'Thử lại'; a changed tick after it gets a new key", async () => {
    payMock
      .mockRejectedValueOnce(new ApiError("HTTP 500", 500, { error: "Internal" }))
      .mockResolvedValueOnce(answer(1, "517.50"));
    renderPayMonth();
    const dialog = await openDialog();
    fireEvent.click(within(dialog).getByTestId("pay-month-submit"));
    expect(await within(dialog).findByTestId("pay-month-failed")).toHaveTextContent("labor.payMonth.failed");
    expect(within(dialog).getByTestId("pay-month-failed-retry")).toBeInTheDocument();
    fireEvent.click(within(dialog).getAllByRole("checkbox")[0]);
    fireEvent.click(within(dialog).getByTestId("pay-month-submit"));
    await waitFor(() => expect(payMock).toHaveBeenCalledTimes(2));
    expect(sent(1).expected.map((l) => l.worker_id)).toEqual(["w-lan"]);
    expect(sent(1).idempotency_key).not.toBe(sent(0).idempotency_key);
  });

  it("a 504 shows 'Chưa trả được.' alone, and 'Thử lại' sends the same body under the same key", async () => {
    // PO Q10 / Tech Lead 15:45Z: a gateway status may come after the set was written.
    payMock
      .mockRejectedValueOnce(new ApiError("HTTP 504", 504, { error: "gateway_timeout" }))
      .mockResolvedValueOnce(answer(2, "1717.50", { replayed: true }));
    renderPayMonth();
    const dialog = await openDialog();
    fireEvent.click(within(dialog).getByTestId("pay-month-submit"));
    const alert = await within(dialog).findByTestId("pay-month-failed");
    expect(within(alert).getByTestId("pay-month-failed-text")).toHaveTextContent(/^labor\.payMonth\.failedUnsure$/);
    expect(within(dialog).queryByText("labor.payMonth.failed")).toBeNull();
    fireEvent.click(within(alert).getByTestId("pay-month-failed-retry"));
    await waitFor(() => expect(payMock).toHaveBeenCalledTimes(2));
    expect(sent(1)).toEqual(sent(0));
    await waitFor(() => expect(toast.success).toHaveBeenCalledTimes(1));
  });

  it.each([
    [500, { error: "internal_error", message: "Internal" }],
    [422, { error: "validation_error", message: "Bad request" }],
  ])("a %i with Folio's own error body keeps the full sentence", async (status, body) => {
    payMock.mockRejectedValueOnce(new ApiError(`HTTP ${status}`, status, body));
    renderPayMonth();
    const dialog = await openDialog();
    fireEvent.click(within(dialog).getByTestId("pay-month-submit"));
    const alert = await within(dialog).findByTestId("pay-month-failed");
    expect(within(alert).getByTestId("pay-month-failed-text")).toHaveTextContent(/^labor\.payMonth\.failed$/);
  });

  it("a 500 whose body is a gateway's HTML page, not Folio's, shows 'Chưa trả được.' alone", async () => {
    payMock.mockRejectedValueOnce(new ApiError("HTTP 500", 500, "<html><body>Internal Server Error</body></html>"));
    renderPayMonth();
    const dialog = await openDialog();
    fireEvent.click(within(dialog).getByTestId("pay-month-submit"));
    const alert = await within(dialog).findByTestId("pay-month-failed");
    expect(within(alert).getByTestId("pay-month-failed-text")).toHaveTextContent(/^labor\.payMonth\.failedUnsure$/);
  });

  it("the same content after a failure keeps the key", async () => {
    payMock
      .mockRejectedValueOnce(new ApiError("HTTP 500", 500, { error: "Internal" }))
      .mockResolvedValueOnce(answer(2, "1717.50"));
    renderPayMonth();
    const dialog = await openDialog();
    fireEvent.click(within(dialog).getByTestId("pay-month-submit"));
    await within(dialog).findByTestId("pay-month-failed");
    fireEvent.click(within(dialog).getByTestId("pay-month-submit"));
    await waitFor(() => expect(payMock).toHaveBeenCalledTimes(2));
    expect(sent(1)).toEqual(sent(0));
  });

  it("stale_preview redraws from the answer, keeps the unticks and the key, and says the figures changed", async () => {
    const sonNow = worker("w-son", "Hoàng Văn Sơn", "700.00");
    const newcomer = worker("w-binh", "Trần Văn Bình", "300.00");
    payMock.mockRejectedValueOnce(conflict("stale_preview", [sonNow, LAN, newcomer])).mockResolvedValueOnce(answer(2, "1000.00"));
    renderPayMonth();
    const dialog = await openDialog();
    // Untick Lan, then pay Sơn alone.
    fireEvent.click(within(dialog).getAllByRole("checkbox")[1]);
    fireEvent.click(within(dialog).getByTestId("pay-month-submit"));
    expect(await within(dialog).findByTestId("pay-month-stale")).toHaveTextContent("labor.payMonth.stale");
    expect(text(within(dialog).getByTestId("pay-month-row-w-son"))).toContain(formatMoney("700.00"));
    const boxes = within(dialog).getAllByRole("checkbox");
    expect(boxes.map((b) => b.getAttribute("aria-checked"))).toEqual(["true", "false", "true"]);
    fireEvent.click(within(dialog).getByTestId("pay-month-submit"));
    await waitFor(() => expect(payMock).toHaveBeenCalledTimes(2));
    expect(sent(1).idempotency_key).toBe(sent(0).idempotency_key);
    expect(sent(1).expected).toEqual([
      { worker_id: "w-son", amount: "700.00", description: line("Hoàng Văn Sơn") },
      { worker_id: "w-binh", amount: "300.00", description: line("Trần Văn Bình") },
    ]);
  });

  it("stale_preview carrying an amount the page cannot read shows the load error, not a shorter list", async () => {
    payMock.mockRejectedValueOnce(conflict("stale_preview", [SON, worker("w-odd", "Lê Văn Tư", "12.345")]));
    renderPayMonth();
    const dialog = await openDialog();
    fireEvent.click(within(dialog).getByTestId("pay-month-submit"));
    expect(await within(dialog).findByTestId("pay-month-load-failed")).toBeInTheDocument();
    expect(within(dialog).queryByTestId("pay-month-list")).toBeNull();
    expect(within(dialog).getByTestId("pay-month-submit")).toBeDisabled();
    // A 409 wrote nothing: closing does not need a fresh read.
    fireEvent.click(within(dialog).getByRole("button", { name: "labor.cancel" }));
    await waitFor(() => expect(screen.queryByTestId("pay-month-dialog")).toBeNull());
    expect(onPaid).not.toHaveBeenCalled();
  });

  it("nothing_to_pay closes and says the month is paid", async () => {
    payMock.mockRejectedValueOnce(conflict("nothing_to_pay"));
    renderPayMonth();
    const dialog = await openDialog();
    fireEvent.click(within(dialog).getByTestId("pay-month-submit"));
    await waitFor(() => expect(screen.queryByTestId("pay-month-dialog")).toBeNull());
    expect(vi.mocked(toast.info).mock.calls[0][0]).toContain("labor.payMonth.nothingOwed");
    expect(toast.success).not.toHaveBeenCalled();
    expect(onPaid).toHaveBeenCalledTimes(1);
  });

  it("idempotency_key_reused reads the month again and the next send has a new key", async () => {
    payMock.mockRejectedValueOnce(conflict("idempotency_key_reused")).mockResolvedValueOnce(answer(1, "517.50"));
    renderPayMonth();
    const dialog = await openDialog();
    // Meanwhile Sơn was paid by the set the key already wrote: the re-read lists Lan alone.
    owedMock.mockResolvedValue(owedList([LAN]));
    fireEvent.click(within(dialog).getByTestId("pay-month-submit"));
    expect(await within(dialog).findByTestId("pay-month-stale")).toBeInTheDocument();
    await waitFor(() => expect(owedMock).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(within(dialog).getAllByRole("checkbox")).toHaveLength(1));
    await waitFor(() => expect(within(dialog).getByTestId("pay-month-submit")).not.toBeDisabled());
    fireEvent.click(within(dialog).getByTestId("pay-month-submit"));
    await waitFor(() => expect(payMock).toHaveBeenCalledTimes(2));
    expect(sent(1).expected.map((l) => l.worker_id)).toEqual(["w-lan"]);
    expect(sent(1).idempotency_key).not.toBe(sent(0).idempotency_key);
  });

  it("nothing closes the dialog and nothing sends twice while the post runs", async () => {
    const pending = deferred<PayMonthResponse>();
    payMock.mockReturnValueOnce(pending.promise);
    renderPayMonth();
    const dialog = await openDialog();
    const submit = within(dialog).getByTestId("pay-month-submit");
    fireEvent.click(submit);
    await waitFor(() => expect(submit).toBeDisabled());
    fireEvent.click(submit);
    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(screen.getByTestId("pay-month-dialog")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "labor.cancel" })).toBeDisabled();
    expect(payMock).toHaveBeenCalledTimes(1);
    pending.resolve(answer(2, "1717.50"));
    await waitFor(() => expect(screen.queryByTestId("pay-month-dialog")).toBeNull());
    expect(toast.success).toHaveBeenCalledTimes(1);
  });

  it("a list that fails to load shows the error with 'Thử lại', never a list of zeros", async () => {
    owedMock
      .mockResolvedValueOnce(owedList([SON, LAN]))
      .mockRejectedValueOnce(new ApiError("HTTP 500", 500))
      .mockResolvedValueOnce(owedList([SON, LAN]));
    renderPayMonth();
    const button = await screen.findByTestId("pay-month-open");
    await waitFor(() => expect(button).not.toBeDisabled());
    fireEvent.click(button);
    const dialog = await screen.findByTestId("pay-month-dialog");
    expect(await within(dialog).findByTestId("pay-month-load-failed")).toBeInTheDocument();
    expect(within(dialog).queryByTestId("pay-month-list")).toBeNull();
    expect(within(dialog).getByTestId("pay-month-submit")).toBeDisabled();
    fireEvent.click(within(dialog).getByTestId("pay-month-load-failed-retry"));
    expect(await within(dialog).findByTestId("pay-month-list")).toBeInTheDocument();
  });
});

describe("PayMonth — one today (TL should-fix of 23:25Z, PO W4-7)", () => {
  it("a UTC browser at 23:30Z: the first date, the grid's today and \"Hôm nay\" are the browser's day, not Paris'", async () => {
    const tz = process.env.TZ;
    process.env.TZ = "UTC";
    vi.useFakeTimers({ toFake: ["Date"] });
    // 23:30 on the 8th in the browser, already 00:30 on the 9th in Paris.
    vi.setSystemTime(new Date("2026-12-08T23:30:00Z"));
    try {
      renderPayMonth();
      const dialog = await openDialog();
      const date = within(dialog).getByTestId("pay-month-date") as HTMLInputElement;
      expect(date.value).toBe("08/12/2026");

      fireEvent.click(within(dialog).getByRole("button", { name: "dateField.openCalendar" }));
      expect(document.querySelector("[role=gridcell][data-today]")).toHaveAttribute("data-day", "2026-12-08");
      fireEvent.click(screen.getByRole("button", { name: "dateField.today" }));
      expect(date.value).toBe("08/12/2026");
    } finally {
      vi.useRealTimers();
      if (tz === undefined) delete process.env.TZ;
      else process.env.TZ = tz;
    }
  });
});
