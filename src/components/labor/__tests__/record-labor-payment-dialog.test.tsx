/**
 * Tests for RecordLaborPaymentDialog — the slim create-invoice flow for a
 * single labor payment (type=labor fixed, single line item, amount-focused).
 *
 * Covers: worker-preselected (row trigger) vs worker-required (header
 * trigger) payload composition, amount validation, and the exact
 * createInvoice payload shape (service_month, worker_id, single item).
 *
 * Timer/interaction landmines from CLAUDE.md: fireEvent (not userEvent),
 * sonner mocked as a plain object (no `as unknown as {...}` cast needed
 * here since we only assert calls, not intercept dynamic ids).
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { RecordLaborPaymentDialog } from "../record-labor-payment-dialog";
import type { Worker } from "@/types/labor";

vi.mock("next-intl", () => ({
  useTranslations: (ns?: string) => (key: string, params?: Record<string, unknown>) => {
    const full = ns ? `${ns}.${key}` : key;
    if (!params) return full;
    return Object.entries(params).reduce((acc, [k, v]) => acc.replace(`{${k}}`, String(v)), full);
  },
  useLocale: () => "en",
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

vi.mock("@/lib/api/invoice-api", () => ({
  createInvoice: vi.fn(),
}));

vi.mock("@/app/[locale]/(app)/settings/companies/[id]/_actions/payment-methods-actions", () => ({
  listPaymentMethodsAction: vi.fn(),
}));

vi.mock("@/components/invoices/labor-worker-select", () => ({
  LaborWorkerSelect: ({
    id,
    value,
    onChange,
  }: {
    id?: string;
    value: string | null;
    onChange: (id: string | null, worker: Worker | null) => void;
  }) => (
    <select
      id={id}
      data-testid="labor-worker-select-mock"
      value={value ?? ""}
      onChange={(e) => {
        const id = e.target.value || null;
        onChange(id, id ? WORKER : null);
      }}
    >
      <option value="">Not linked</option>
      <option value="worker-9">Header Picked Worker</option>
    </select>
  ),
}));

vi.mock("@/components/invoices/payment-method-select", () => ({
  PaymentMethodSelect: ({
    id,
    companyId,
    value,
    onChange,
  }: {
    id?: string;
    companyId: string;
    value: string | null;
    onChange: (id: string | null) => void;
  }) => (
    <select
      id={id}
      data-testid="payment-method-select-mock"
      data-company-id={companyId}
      value={value ?? ""}
      onChange={(e) => onChange(e.target.value || null)}
    >
      <option value="">None</option>
      <option value="pm-1">Cash</option>
      <option value="pm-2">Bank transfer</option>
    </select>
  ),
}));

import { createInvoice } from "@/lib/api/invoice-api";
import { ApiError } from "@/lib/api/http";
import { toast } from "sonner";
import { listPaymentMethodsAction } from "@/app/[locale]/(app)/settings/companies/[id]/_actions/payment-methods-actions";
import type { PaymentMethod } from "@/lib/api/payment-methods-api";

const mockCreateInvoice = vi.mocked(createInvoice);
const mockListMethods = vi.mocked(listPaymentMethodsAction);

function method(id: string, label: string, extra: Partial<PaymentMethod> = {}): PaymentMethod {
  return {
    id,
    companyId: "co-1",
    label,
    isBuiltin: false,
    isActive: true,
    usageCount: 0,
    isCompanyPayment: false,
    isPersonalPayment: false,
    isDefault: false,
    ...extra,
  };
}

/** The company's methods with "pm-2" as its "Mặc định khi trả lương". */
const WITH_WAGE_DEFAULT = [method("pm-1", "Cash"), method("pm-2", "Bank transfer", { isDefault: true })];

// No method list unless a test says otherwise: the field then opens empty.
beforeEach(() => {
  mockListMethods.mockReset();
  mockListMethods.mockResolvedValue({ ok: true, data: [] });
});

/** Save is held while the wage default is read; wait until it is usable. */
async function saveWhenReady() {
  const save = screen.getByText("invoices.save").closest("button")!;
  await waitFor(() => expect(save).not.toBeDisabled());
  fireEvent.click(save);
}

const WORKER: Worker = {
  id: "worker-9",
  project_id: "proj-1",
  name: "Header Picked Worker",
  phone: null,
  daily_rate: 100,
  is_active: true,
  created_at: "2026-01-01T00:00:00Z",
};

const PRESELECTED_WORKER: Worker = {
  id: "worker-1",
  project_id: "proj-1",
  name: "Jean Dupont",
  person_name: "Jean Dupont",
  phone: null,
  daily_rate: 150,
  is_active: true,
  created_at: "2026-01-01T00:00:00Z",
};

const BASE_PROPS = {
  projectId: "proj-1",
  open: true,
  onOpenChange: vi.fn(),
  month: "2026-07",
  onSaved: vi.fn(),
};

describe("RecordLaborPaymentDialog — worker preselected (row trigger)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("shows the worker's name in the title and hides the worker picker", () => {
    render(<RecordLaborPaymentDialog {...BASE_PROPS} worker={PRESELECTED_WORKER} />);
    expect(screen.getByText("labor.payments.recordPaymentFor")).toBeInTheDocument();
    expect(screen.queryByTestId("labor-worker-select-mock")).not.toBeInTheDocument();
  });

  it("posts the correct createInvoice payload on save", async () => {
    mockCreateInvoice.mockResolvedValue({ id: "inv-1" } as never);
    const onSaved = vi.fn();
    render(<RecordLaborPaymentDialog {...BASE_PROPS} worker={PRESELECTED_WORKER} onSaved={onSaved} />);

    fireEvent.change(screen.getByTestId("record-payment-amount"), { target: { value: "1200" } });
    fireEvent.click(screen.getByText("invoices.save"));

    await waitFor(() => expect(mockCreateInvoice).toHaveBeenCalledTimes(1));
    const [projectId, payload] = mockCreateInvoice.mock.calls[0];
    expect(projectId).toBe("proj-1");
    expect(payload).toMatchObject({
      type: "labor",
      recipient_name: "Jean Dupont",
      worker_id: "worker-1",
      service_month: "2026-07-01",
      payment_method_id: null,
    });
    expect(payload.items).toEqual([
      { description: expect.stringContaining("Jean Dupont"), quantity: 1, unit_price: 1200, vat_rate: 0 },
    ]);
    expect(onSaved).toHaveBeenCalled();
    expect(toast.success).toHaveBeenCalledWith("labor.payments.recordedToast");
  });

  it("reads a decimal comma: 1000,50 is paid as 1000.50, never 100050", async () => {
    render(<RecordLaborPaymentDialog {...BASE_PROPS} worker={PRESELECTED_WORKER} />);
    fireEvent.change(screen.getByTestId("record-payment-amount"), { target: { value: "1 000,50" } });
    fireEvent.click(screen.getByText("invoices.save"));

    await waitFor(() => expect(mockCreateInvoice).toHaveBeenCalledTimes(1));
    expect(mockCreateInvoice.mock.calls[0][1].items[0].unit_price).toBe(1000.5);
  });

  it("S3-WEB-23: a date text that is not a day cannot be saved; the day it reads is sent", async () => {
    mockCreateInvoice.mockResolvedValue({ id: "inv-1" } as never);
    render(<RecordLaborPaymentDialog {...BASE_PROPS} worker={PRESELECTED_WORKER} />);
    fireEvent.change(screen.getByTestId("record-payment-amount"), { target: { value: "1200" } });
    const date = screen.getByLabelText("labor.date");
    const save = screen.getByText("invoices.save").closest("button")!;

    fireEvent.change(date, { target: { value: "31/11/2026" } });
    fireEvent.blur(date);
    expect(date).toHaveValue("31/11/2026");
    expect(date).toHaveAttribute("aria-invalid", "true");
    await waitFor(() => expect(save).toBeDisabled());
    fireEvent.click(save);
    expect(mockCreateInvoice).not.toHaveBeenCalled();

    fireEvent.change(date, { target: { value: "30/11/2026" } });
    await waitFor(() => expect(save).not.toBeDisabled());
    fireEvent.click(save);
    await waitFor(() => expect(mockCreateInvoice).toHaveBeenCalledTimes(1));
    expect(mockCreateInvoice.mock.calls[0][1].issue_date).toBe("2026-11-30");
  });

  it("S3-WEB-23: an emptied date box cannot be saved (TL should-fix of 23:12Z)", async () => {
    render(<RecordLaborPaymentDialog {...BASE_PROPS} worker={PRESELECTED_WORKER} />);
    fireEvent.change(screen.getByTestId("record-payment-amount"), { target: { value: "1200" } });
    const date = screen.getByLabelText("labor.date");
    const save = screen.getByText("invoices.save").closest("button")!;
    await waitFor(() => expect(save).not.toBeDisabled());

    fireEvent.change(date, { target: { value: "" } });
    await waitFor(() => expect(save).toBeDisabled());
    fireEvent.click(save);
    expect(mockCreateInvoice).not.toHaveBeenCalled();
  });

  it("rejects a non-positive amount without calling createInvoice", async () => {
    render(<RecordLaborPaymentDialog {...BASE_PROPS} worker={PRESELECTED_WORKER} />);
    fireEvent.change(screen.getByTestId("record-payment-amount"), { target: { value: "0" } });
    fireEvent.click(screen.getByText("invoices.save"));

    await waitFor(() => expect(screen.getByText("labor.payments.errorAmountPositive")).toBeInTheDocument());
    expect(mockCreateInvoice).not.toHaveBeenCalled();
  });
});

describe("RecordLaborPaymentDialog — no worker preselected (header trigger)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("shows the worker picker and requires a selection before saving", async () => {
    render(<RecordLaborPaymentDialog {...BASE_PROPS} worker={null} />);
    expect(screen.getByTestId("labor-worker-select-mock")).toBeInTheDocument();

    fireEvent.change(screen.getByTestId("record-payment-amount"), { target: { value: "500" } });
    fireEvent.click(screen.getByText("invoices.save"));

    await waitFor(() => expect(screen.getByText("labor.payments.errorWorkerRequired")).toBeInTheDocument());
    expect(mockCreateInvoice).not.toHaveBeenCalled();
  });

  it("posts worker_id chosen from the picker once selected", async () => {
    mockCreateInvoice.mockResolvedValue({ id: "inv-2" } as never);
    render(<RecordLaborPaymentDialog {...BASE_PROPS} worker={null} />);

    fireEvent.change(screen.getByTestId("labor-worker-select-mock"), { target: { value: "worker-9" } });
    fireEvent.change(screen.getByTestId("record-payment-amount"), { target: { value: "750" } });
    fireEvent.click(screen.getByText("invoices.save"));

    await waitFor(() => expect(mockCreateInvoice).toHaveBeenCalledTimes(1));
    const [, payload] = mockCreateInvoice.mock.calls[0];
    expect(payload.worker_id).toBe("worker-9");
    expect(payload.recipient_name).toBe("Header Picked Worker");
  });
});

describe("RecordLaborPaymentDialog — optional payment method picker", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("hides the picker when the project has no company", () => {
    render(<RecordLaborPaymentDialog {...BASE_PROPS} worker={PRESELECTED_WORKER} />);
    expect(screen.queryByTestId("payment-method-select-mock")).not.toBeInTheDocument();
  });

  it("renders the picker scoped to the project's company", () => {
    render(<RecordLaborPaymentDialog {...BASE_PROPS} worker={PRESELECTED_WORKER} companyId="co-1" />);
    expect(screen.getByTestId("payment-method-select-mock")).toHaveAttribute("data-company-id", "co-1");
  });

  it("posts the chosen payment_method_id", async () => {
    mockCreateInvoice.mockResolvedValue({ id: "inv-1" } as never);
    render(<RecordLaborPaymentDialog {...BASE_PROPS} worker={PRESELECTED_WORKER} companyId="co-1" />);

    fireEvent.change(screen.getByTestId("payment-method-select-mock"), { target: { value: "pm-1" } });
    fireEvent.change(screen.getByTestId("record-payment-amount"), { target: { value: "500" } });
    await saveWhenReady();

    await waitFor(() => expect(mockCreateInvoice).toHaveBeenCalledTimes(1));
    expect(mockCreateInvoice.mock.calls[0][1]).toMatchObject({ payment_method_id: "pm-1" });
  });

  it("still posts null when the picker is left untouched and the company has no wage default", async () => {
    mockCreateInvoice.mockResolvedValue({ id: "inv-1" } as never);
    render(<RecordLaborPaymentDialog {...BASE_PROPS} worker={PRESELECTED_WORKER} companyId="co-1" />);

    fireEvent.change(screen.getByTestId("record-payment-amount"), { target: { value: "500" } });
    await saveWhenReady();

    await waitFor(() => expect(mockCreateInvoice).toHaveBeenCalledTimes(1));
    expect(mockCreateInvoice.mock.calls[0][1]).toMatchObject({ payment_method_id: null });
    expect(screen.queryByTestId("record-payment-wage-default")).not.toBeInTheDocument();
  });
});

describe("RecordLaborPaymentDialog — the company's wage default (po.md §2.2)", () => {
  beforeEach(() => {
    mockCreateInvoice.mockReset();
    mockCreateInvoice.mockResolvedValue({ id: "inv-1" } as never);
  });

  it("opens on the default, says so, and sends it", async () => {
    mockListMethods.mockResolvedValue({ ok: true, data: WITH_WAGE_DEFAULT });
    render(<RecordLaborPaymentDialog {...BASE_PROPS} worker={PRESELECTED_WORKER} companyId="co-1" />);

    await waitFor(() => expect(screen.getByTestId("payment-method-select-mock")).toHaveValue("pm-2"));
    expect(mockListMethods).toHaveBeenCalledWith("co-1");
    expect(screen.getByTestId("record-payment-wage-default")).toHaveTextContent("paymentMethods.wageDefault.hint");
    fireEvent.change(screen.getByTestId("record-payment-amount"), { target: { value: "500" } });
    await saveWhenReady();

    await waitFor(() => expect(mockCreateInvoice).toHaveBeenCalledTimes(1));
    expect(mockCreateInvoice.mock.calls[0][1]).toMatchObject({ payment_method_id: "pm-2" });
  });

  it("the user may change it: the choice is sent and the caption goes", async () => {
    mockListMethods.mockResolvedValue({ ok: true, data: WITH_WAGE_DEFAULT });
    render(<RecordLaborPaymentDialog {...BASE_PROPS} worker={PRESELECTED_WORKER} companyId="co-1" />);
    await waitFor(() => expect(screen.getByTestId("payment-method-select-mock")).toHaveValue("pm-2"));

    fireEvent.change(screen.getByTestId("payment-method-select-mock"), { target: { value: "pm-1" } });
    expect(screen.queryByTestId("record-payment-wage-default")).not.toBeInTheDocument();
    fireEvent.change(screen.getByTestId("record-payment-amount"), { target: { value: "500" } });
    await saveWhenReady();

    await waitFor(() => expect(mockCreateInvoice).toHaveBeenCalledTimes(1));
    expect(mockCreateInvoice.mock.calls[0][1]).toMatchObject({ payment_method_id: "pm-1" });
  });

  it("the user may empty it: null is sent", async () => {
    mockListMethods.mockResolvedValue({ ok: true, data: WITH_WAGE_DEFAULT });
    render(<RecordLaborPaymentDialog {...BASE_PROPS} worker={PRESELECTED_WORKER} companyId="co-1" />);
    await waitFor(() => expect(screen.getByTestId("payment-method-select-mock")).toHaveValue("pm-2"));

    fireEvent.change(screen.getByTestId("payment-method-select-mock"), { target: { value: "" } });
    fireEvent.change(screen.getByTestId("record-payment-amount"), { target: { value: "500" } });
    await saveWhenReady();

    await waitFor(() => expect(mockCreateInvoice).toHaveBeenCalledTimes(1));
    expect(mockCreateInvoice.mock.calls[0][1]).toMatchObject({ payment_method_id: null });
  });

  it("an archived default is not preselected: the field stays empty", async () => {
    mockListMethods.mockResolvedValue({
      ok: true,
      data: [method("pm-1", "Cash"), method("pm-2", "Bank transfer", { isDefault: true, isActive: false })],
    });
    render(<RecordLaborPaymentDialog {...BASE_PROPS} worker={PRESELECTED_WORKER} companyId="co-1" />);
    fireEvent.change(screen.getByTestId("record-payment-amount"), { target: { value: "500" } });
    await saveWhenReady();

    await waitFor(() => expect(mockCreateInvoice).toHaveBeenCalledTimes(1));
    expect(mockCreateInvoice.mock.calls[0][1]).toMatchObject({ payment_method_id: null });
    expect(screen.getByTestId("payment-method-select-mock")).toHaveValue("");
  });

  it("Save waits for the read, so a quick click never sends without the default", async () => {
    let answer: (value: Awaited<ReturnType<typeof listPaymentMethodsAction>>) => void = () => {};
    mockListMethods.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    render(<RecordLaborPaymentDialog {...BASE_PROPS} worker={PRESELECTED_WORKER} companyId="co-1" />);
    fireEvent.change(screen.getByTestId("record-payment-amount"), { target: { value: "500" } });

    const save = screen.getByText("invoices.save").closest("button")!;
    expect(save).toBeDisabled();
    fireEvent.click(save);
    expect(mockCreateInvoice).not.toHaveBeenCalled();

    answer({ ok: true, data: WITH_WAGE_DEFAULT });
    await saveWhenReady();
    await waitFor(() => expect(mockCreateInvoice).toHaveBeenCalledTimes(1));
    expect(mockCreateInvoice.mock.calls[0][1]).toMatchObject({ payment_method_id: "pm-2" });
  });

  it("a failed read leaves the field empty and Save usable", async () => {
    mockListMethods.mockResolvedValue({ ok: false, error: { code: "generic", message: "x" } });
    render(<RecordLaborPaymentDialog {...BASE_PROPS} worker={PRESELECTED_WORKER} companyId="co-1" />);
    fireEvent.change(screen.getByTestId("record-payment-amount"), { target: { value: "500" } });
    await saveWhenReady();

    await waitFor(() => expect(mockCreateInvoice).toHaveBeenCalledTimes(1));
    expect(mockCreateInvoice.mock.calls[0][1]).toMatchObject({ payment_method_id: null });
  });

  it("each opening reads the default again and forgets the last opening's choice", async () => {
    mockListMethods.mockResolvedValue({ ok: true, data: WITH_WAGE_DEFAULT });
    const { rerender } = render(
      <RecordLaborPaymentDialog {...BASE_PROPS} worker={PRESELECTED_WORKER} companyId="co-1" />,
    );
    await waitFor(() => expect(screen.getByTestId("payment-method-select-mock")).toHaveValue("pm-2"));
    fireEvent.change(screen.getByTestId("payment-method-select-mock"), { target: { value: "pm-1" } });

    rerender(<RecordLaborPaymentDialog {...BASE_PROPS} open={false} worker={PRESELECTED_WORKER} companyId="co-1" />);
    rerender(<RecordLaborPaymentDialog {...BASE_PROPS} worker={PRESELECTED_WORKER} companyId="co-1" />);

    await waitFor(() => expect(mockListMethods).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByTestId("payment-method-select-mock")).toHaveValue("pm-2"));
  });

  it("no company: no read, no field", () => {
    render(<RecordLaborPaymentDialog {...BASE_PROPS} worker={PRESELECTED_WORKER} />);
    expect(mockListMethods).not.toHaveBeenCalled();
    expect(screen.getByText("invoices.save").closest("button")).not.toBeDisabled();
  });
});

describe("RecordLaborPaymentDialog — labels and errors", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("names every field through its label", () => {
    render(<RecordLaborPaymentDialog {...BASE_PROPS} worker={null} companyId="co-1" />);
    expect(screen.getByLabelText("invoices.workerPicker")).toBe(screen.getByTestId("labor-worker-select-mock"));
    // Folio's typed date field (S3-WEB-23), never the browser's date input.
    expect(screen.getByLabelText("labor.date")).toHaveAttribute("type", "text");
    expect(screen.getByLabelText("labor.date")).toHaveAttribute("inputmode", "numeric");
    expect(screen.getByLabelText("invoices.description")).toHaveAttribute("type", "text");
    expect(screen.getByLabelText("invoices.totalAmount")).toBe(screen.getByTestId("record-payment-amount"));
    expect(screen.getByLabelText("invoices.paymentMethod.label")).toBe(
      screen.getByTestId("payment-method-select-mock"),
    );
  });

  it("caps the description at the API's 500 characters", () => {
    render(<RecordLaborPaymentDialog {...BASE_PROPS} worker={PRESELECTED_WORKER} />);
    expect(screen.getByLabelText("invoices.description")).toHaveAttribute("maxLength", "500");
  });

  it("explains a refused description instead of showing 'HTTP 400: BAD REQUEST'", async () => {
    mockCreateInvoice.mockRejectedValue(
      new ApiError("HTTP 400: BAD REQUEST", 400, { error: "ValidationError", message: "Invalid input: description" }),
    );
    render(<RecordLaborPaymentDialog {...BASE_PROPS} worker={PRESELECTED_WORKER} />);
    fireEvent.change(screen.getByTestId("record-payment-amount"), { target: { value: "1" } });
    fireEvent.click(screen.getByText("invoices.save"));

    expect(await screen.findByText("labor.payments.descriptionTooLong")).toBeInTheDocument();
    expect(screen.queryByText(/HTTP 400/)).toBeNull();
  });

  it("falls back to the translated generic message for any other failure", async () => {
    mockCreateInvoice.mockRejectedValue(new ApiError("HTTP 500: INTERNAL SERVER ERROR", 500, {}));
    render(<RecordLaborPaymentDialog {...BASE_PROPS} worker={PRESELECTED_WORKER} />);
    fireEvent.change(screen.getByTestId("record-payment-amount"), { target: { value: "1" } });
    fireEvent.click(screen.getByText("invoices.save"));

    expect(await screen.findByText("labor.payments.recordFailed")).toBeInTheDocument();
    expect(screen.queryByText(/HTTP 500/)).toBeNull();
  });
});

describe("RecordLaborPaymentDialog — prefilled with what is still owed", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const balances: Record<string, number> = { "worker-1": 1425, "worker-9": 300 };
  const balanceFor = (id: string) => balances[id];

  it("fills the amount with the month's balance, selected so typing replaces it", async () => {
    render(<RecordLaborPaymentDialog {...BASE_PROPS} worker={PRESELECTED_WORKER} balanceFor={balanceFor} />);
    const input = screen.getByTestId("record-payment-amount") as HTMLInputElement;
    expect(input.value).toBe("1,425.00");
    expect(screen.getByTestId("record-payment-owed")).toHaveTextContent("labor.payments.owedForMonth");
    await waitFor(() => {
      expect(document.activeElement).toBe(input);
      expect(input.selectionStart).toBe(0);
      expect(input.selectionEnd).toBe(input.value.length);
    });
  });

  it("saves the prefilled balance without any typing", async () => {
    mockCreateInvoice.mockResolvedValue({ id: "inv-3" } as never);
    render(<RecordLaborPaymentDialog {...BASE_PROPS} worker={PRESELECTED_WORKER} balanceFor={balanceFor} />);
    fireEvent.click(screen.getByText("invoices.save"));
    await waitFor(() => expect(mockCreateInvoice).toHaveBeenCalledTimes(1));
    expect(mockCreateInvoice.mock.calls[0][1].items[0].unit_price).toBe(1425);
  });

  it("leaves the field empty and says the month is paid when nothing is owed", () => {
    render(
      <RecordLaborPaymentDialog {...BASE_PROPS} worker={PRESELECTED_WORKER} balanceFor={() => -50} />,
    );
    expect((screen.getByTestId("record-payment-amount") as HTMLInputElement).value).toBe("");
    expect(screen.getByTestId("record-payment-owed")).toHaveTextContent("labor.payments.monthSettled");
  });

  it("shows no owed line for a worker without a row that month", () => {
    render(<RecordLaborPaymentDialog {...BASE_PROPS} worker={PRESELECTED_WORKER} balanceFor={() => undefined} />);
    expect((screen.getByTestId("record-payment-amount") as HTMLInputElement).value).toBe("");
    expect(screen.queryByTestId("record-payment-owed")).toBeNull();
  });

  it("refills when the worker is picked, unless the amount was typed", () => {
    const { unmount } = render(<RecordLaborPaymentDialog {...BASE_PROPS} worker={null} balanceFor={balanceFor} />);
    const input = () => screen.getByTestId("record-payment-amount") as HTMLInputElement;
    expect(input().value).toBe("");
    fireEvent.change(screen.getByTestId("labor-worker-select-mock"), { target: { value: "worker-9" } });
    expect(input().value).toBe("300.00");
    unmount();

    render(<RecordLaborPaymentDialog {...BASE_PROPS} worker={null} balanceFor={balanceFor} />);
    fireEvent.change(input(), { target: { value: "120" } });
    fireEvent.change(screen.getByTestId("labor-worker-select-mock"), { target: { value: "worker-9" } });
    expect(input().value).toBe("120");
  });
});

describe("RecordLaborPaymentDialog — one today (TL should-fix of 23:25Z, PO W4-7)", () => {
  it("a UTC browser at 23:30Z: the first date, the grid's today and \"Hôm nay\" are the browser's day, not Paris'", () => {
    const tz = process.env.TZ;
    process.env.TZ = "UTC";
    vi.useFakeTimers({ toFake: ["Date"] });
    // 23:30 on the 8th in the browser, already 00:30 on the 9th in Paris.
    vi.setSystemTime(new Date("2026-12-08T23:30:00Z"));
    try {
      render(<RecordLaborPaymentDialog {...BASE_PROPS} worker={PRESELECTED_WORKER} />);
      const date = screen.getByLabelText("labor.date") as HTMLInputElement;
      expect(date.value).toBe("08/12/2026");

      fireEvent.click(screen.getByRole("button", { name: "dateField.openCalendar" }));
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
