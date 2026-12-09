/**
 * Tests for AdjustRateDialog component
 *
 * Covers: renders current base rate; lists fetched rate changes; submit calls
 * createWorkerRateChange with ISO date + numeric rate; delete calls
 * deleteWorkerRateChange; client-side rejection of amount <= 0.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { AdjustRateDialog } from "../adjust-rate-dialog";
import type { Worker, WorkerRateChange } from "@/types/labor";

// ── Mocks ─────────────────────────────────────────────────────────────────────

vi.mock("next-intl", () => ({
  useLocale: () => "en",
  useTranslations: () => (key: string, params?: Record<string, unknown>) => {
    if (params) {
      return Object.entries(params).reduce(
        (acc, [k, v]) => acc.replace(`{${k}}`, String(v)),
        key,
      );
    }
    return key;
  },
}));

vi.mock("@/lib/api/labor", () => ({
  fetchWorkerRateChanges: vi.fn(),
  createWorkerRateChange: vi.fn(),
  deleteWorkerRateChange: vi.fn(),
  formatEUR: (amount: number) => `€${amount.toFixed(2)}`,
}));

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

// Import mocked modules after vi.mock declarations
import {
  fetchWorkerRateChanges,
  createWorkerRateChange,
  deleteWorkerRateChange,
} from "@/lib/api/labor";
import { toast } from "sonner";
import { ApiError } from "@/lib/api/http";

// Cast through `unknown` to access mocked toast without TS type errors.
// The runtime object is a vi.fn() stub; the narrow shape used in assertions
// is all the tests call.
const mockToast = toast as unknown as {
  success: ReturnType<typeof vi.fn>;
  error: ReturnType<typeof vi.fn>;
};

// ── Fixtures ──────────────────────────────────────────────────────────────────

const WORKER: Worker = {
  id: "worker-uuid-1",
  project_id: "proj-uuid-1",
  name: "Alice Dupont",
  phone: "+33612345678",
  daily_rate: 120,
  current_daily_rate: 150,
  is_active: true,
  created_at: "2026-01-01T00:00:00Z",
};

const RATE_CHANGE_1: WorkerRateChange = {
  id: "rc-uuid-1",
  worker_id: "worker-uuid-1",
  effective_date: "2026-07-01",
  daily_rate: 150,
  created_at: "2026-06-15T10:00:00Z",
};

const RATE_CHANGE_2: WorkerRateChange = {
  id: "rc-uuid-2",
  worker_id: "worker-uuid-1",
  effective_date: "2026-08-01",
  daily_rate: 180,
  created_at: "2026-06-15T10:05:00Z",
};

interface DialogProps {
  projectId: string;
  worker: Worker | null;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onChanged?: () => void;
}

const DEFAULT_PROPS: DialogProps = {
  projectId: "proj-uuid-1",
  worker: WORKER,
  open: true,
  onOpenChange: vi.fn(),
};

/** Deleting a rate change asks first: confirm in the alert dialog. */
async function confirmDelete() {
  const confirm = await screen.findByRole("button", { name: "delete" });
  fireEvent.click(confirm);
}

function renderDialog(props: Partial<DialogProps> = {}) {
  return render(<AdjustRateDialog {...DEFAULT_PROPS} {...props} />);
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("AdjustRateDialog — render", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(fetchWorkerRateChanges).mockResolvedValue([]);
  });

  it("renders dialog title", async () => {
    renderDialog();
    await waitFor(() => {
      expect(screen.getByText("rateChange.title")).toBeDefined();
    });
  });

  it("renders current_daily_rate when set (not base daily_rate)", async () => {
    renderDialog();
    await waitFor(() => {
      // WORKER has current_daily_rate=150, daily_rate=120; dialog must show €150.00
      expect(screen.getByText("€150.00")).toBeDefined();
    });
  });

  it("falls back to daily_rate when current_daily_rate is absent", async () => {
    const workerNoCurrentRate: Worker = { ...WORKER, current_daily_rate: undefined };
    renderDialog({ worker: workerNoCurrentRate });
    await waitFor(() => {
      expect(screen.getByText("€120.00")).toBeDefined();
    });
  });

  it("renders amount and date inputs", async () => {
    renderDialog();
    await waitFor(() => {
      expect(document.querySelector("[data-testid='adjust-rate-amount']")).toBeTruthy();
      expect(document.querySelector("[data-testid='adjust-rate-date']")).toBeTruthy();
    });
  });

  it("shows noChanges message when history is empty", async () => {
    // Initial render: rateChanges=[] and no loading spinner (initial load is
    // silent — no spinner). The noChanges text is immediately in the DOM.
    renderDialog();
    expect(screen.getByText("rateChange.noChanges")).toBeDefined();
    // Also verify the fetch was invoked (it resolves to [] in this describe block)
    await waitFor(() => {
      expect(fetchWorkerRateChanges).toHaveBeenCalledWith("proj-uuid-1", "worker-uuid-1");
    });
  });

  it("does not render when worker is null", () => {
    const { container } = renderDialog({ worker: null, open: false });
    // Dialog should not render content
    expect(container.querySelector("[data-testid='adjust-rate-form']")).toBeNull();
  });
});

describe("AdjustRateDialog — history list", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(fetchWorkerRateChanges).mockResolvedValue([RATE_CHANGE_2, RATE_CHANGE_1]);
  });

  it("lists fetched rate changes", async () => {
    renderDialog();
    await waitFor(() => {
      // €150.00 appears twice: once as the worker's current_daily_rate header,
      // once as RATE_CHANGE_1's daily_rate in the history list.
      expect(screen.getAllByText("€150.00").length).toBeGreaterThanOrEqual(1);
      // Date-dependent: once RATE_CHANGE_2's effective_date (2026-08-01) is in the
      // past, €180.00 also becomes the current-rate header — assert presence,
      // not uniqueness, so the test holds on both sides of that date.
      expect(screen.getAllByText("€180.00").length).toBeGreaterThanOrEqual(1);
    });
  });

  it("renders a delete button per rate change row", async () => {
    renderDialog();
    await waitFor(() => {
      const history = document.querySelector("[data-testid='adjust-rate-history']");
      expect(history).toBeTruthy();
      const deleteButtons = within(history as HTMLElement).getAllByRole("button");
      // Two rate changes → two delete buttons
      expect(deleteButtons.length).toBe(2);
    });
  });

  it("calls fetchWorkerRateChanges with correct projectId and workerId", async () => {
    renderDialog();
    await waitFor(() => {
      expect(fetchWorkerRateChanges).toHaveBeenCalledWith("proj-uuid-1", "worker-uuid-1");
    });
  });
});

describe("AdjustRateDialog — submit form", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(fetchWorkerRateChanges).mockResolvedValue([]);
    vi.mocked(createWorkerRateChange).mockResolvedValue({
      ...RATE_CHANGE_1,
      effective_date: "2026-09-01",
      daily_rate: 160,
    });
  });

  it("calls createWorkerRateChange with ISO date and numeric rate", async () => {
    renderDialog();

    // Wait for form to be ready
    await waitFor(() => {
      expect(document.querySelector("[data-testid='adjust-rate-amount']")).toBeTruthy();
    });

    const amountInput = document.querySelector(
      "[data-testid='adjust-rate-amount']",
    ) as HTMLInputElement;
    const dateInput = document.querySelector(
      "[data-testid='adjust-rate-date']",
    ) as HTMLInputElement;

    fireEvent.change(amountInput, { target: { value: "160" } });
    fireEvent.change(dateInput, { target: { value: "2026-09-01" } });

    const form = document.querySelector("[data-testid='adjust-rate-form']") as HTMLFormElement;
    fireEvent.submit(form);

    await waitFor(() => {
      expect(createWorkerRateChange).toHaveBeenCalledWith(
        "proj-uuid-1",
        "worker-uuid-1",
        { effective_date: "2026-09-01", daily_rate: 160 },
      );
    });
  });

  it("shows success toast after creating a rate change", async () => {
    renderDialog();

    await waitFor(() => {
      expect(document.querySelector("[data-testid='adjust-rate-amount']")).toBeTruthy();
    });

    const amountInput = document.querySelector(
      "[data-testid='adjust-rate-amount']",
    ) as HTMLInputElement;
    fireEvent.change(amountInput, { target: { value: "155" } });

    const form = document.querySelector("[data-testid='adjust-rate-form']") as HTMLFormElement;
    fireEvent.submit(form);

    await waitFor(() => {
      expect(mockToast.success).toHaveBeenCalledWith("rateChange.addedToast");
    });
  });

  it("re-fetches list after creating", async () => {
    renderDialog();

    await waitFor(() => {
      expect(document.querySelector("[data-testid='adjust-rate-amount']")).toBeTruthy();
    });

    const amountInput = document.querySelector(
      "[data-testid='adjust-rate-amount']",
    ) as HTMLInputElement;
    fireEvent.change(amountInput, { target: { value: "155" } });

    const form = document.querySelector("[data-testid='adjust-rate-form']") as HTMLFormElement;
    fireEvent.submit(form);

    await waitFor(() => {
      // Initial load call + re-fetch after create = 2 calls
      expect(fetchWorkerRateChanges).toHaveBeenCalledTimes(2);
    });
  });

  it("calls onChanged after successful create", async () => {
    const onChanged = vi.fn();
    renderDialog({ onChanged });

    await waitFor(() => {
      expect(document.querySelector("[data-testid='adjust-rate-amount']")).toBeTruthy();
    });

    const amountInput = document.querySelector(
      "[data-testid='adjust-rate-amount']",
    ) as HTMLInputElement;
    fireEvent.change(amountInput, { target: { value: "165" } });

    const form = document.querySelector("[data-testid='adjust-rate-form']") as HTMLFormElement;
    fireEvent.submit(form);

    await waitFor(() => {
      expect(onChanged).toHaveBeenCalledTimes(1);
    });
  });
});

describe("AdjustRateDialog — validation (amount <= 0)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(fetchWorkerRateChanges).mockResolvedValue([]);
  });

  it("does not call createWorkerRateChange when amount is 0", async () => {
    renderDialog();

    await waitFor(() => {
      expect(document.querySelector("[data-testid='adjust-rate-amount']")).toBeTruthy();
    });

    const amountInput = document.querySelector(
      "[data-testid='adjust-rate-amount']",
    ) as HTMLInputElement;
    fireEvent.change(amountInput, { target: { value: "0" } });

    const form = document.querySelector("[data-testid='adjust-rate-form']") as HTMLFormElement;
    fireEvent.submit(form);

    await waitFor(() => {
      // Error shown, API not called
      expect(screen.getByRole("alert")).toBeDefined();
    });
    expect(createWorkerRateChange).not.toHaveBeenCalled();
  });

  it("does not call createWorkerRateChange when amount is negative", async () => {
    renderDialog();

    await waitFor(() => {
      expect(document.querySelector("[data-testid='adjust-rate-amount']")).toBeTruthy();
    });

    const amountInput = document.querySelector(
      "[data-testid='adjust-rate-amount']",
    ) as HTMLInputElement;
    fireEvent.change(amountInput, { target: { value: "-10" } });

    const form = document.querySelector("[data-testid='adjust-rate-form']") as HTMLFormElement;
    fireEvent.submit(form);

    expect(createWorkerRateChange).not.toHaveBeenCalled();
  });

  it("does not call createWorkerRateChange when amount field is empty", async () => {
    renderDialog();

    await waitFor(() => {
      expect(document.querySelector("[data-testid='adjust-rate-form']")).toBeTruthy();
    });

    // Submit without filling amount
    const form = document.querySelector("[data-testid='adjust-rate-form']") as HTMLFormElement;
    fireEvent.submit(form);

    expect(createWorkerRateChange).not.toHaveBeenCalled();
  });
});

describe("AdjustRateDialog — delete", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(fetchWorkerRateChanges).mockResolvedValue([RATE_CHANGE_1]);
    vi.mocked(deleteWorkerRateChange).mockResolvedValue(undefined);
  });

  it("asks before deleting and says which rate the days go back to", async () => {
    renderDialog();
    await waitFor(() => {
      expect(document.querySelector("[data-testid='delete-rate-change-rc-uuid-1']")).toBeTruthy();
    });
    fireEvent.click(document.querySelector("[data-testid='delete-rate-change-rc-uuid-1']") as HTMLButtonElement);

    expect(await screen.findByText("rateChange.confirmDeleteTitle")).toBeInTheDocument();
    expect(deleteWorkerRateChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "cancel" }));
    await waitFor(() => expect(screen.queryByText("rateChange.confirmDeleteTitle")).toBeNull());
    expect(deleteWorkerRateChange).not.toHaveBeenCalled();
  });

  it("calls deleteWorkerRateChange with correct ids", async () => {
    renderDialog();

    await waitFor(() => {
      expect(
        document.querySelector("[data-testid='delete-rate-change-rc-uuid-1']"),
      ).toBeTruthy();
    });

    const deleteBtn = document.querySelector(
      "[data-testid='delete-rate-change-rc-uuid-1']",
    ) as HTMLButtonElement;
    fireEvent.click(deleteBtn);
    await confirmDelete();

    await waitFor(() => {
      expect(deleteWorkerRateChange).toHaveBeenCalledWith(
        "proj-uuid-1",
        "worker-uuid-1",
        "rc-uuid-1",
      );
    });
  });

  it("shows success toast after deleting", async () => {
    renderDialog();

    await waitFor(() => {
      expect(
        document.querySelector("[data-testid='delete-rate-change-rc-uuid-1']"),
      ).toBeTruthy();
    });

    fireEvent.click(
      document.querySelector("[data-testid='delete-rate-change-rc-uuid-1']") as HTMLButtonElement,
    );
    await confirmDelete();

    await waitFor(() => {
      expect(mockToast.success).toHaveBeenCalledWith("rateChange.deletedToast");
    });
  });

  it("re-fetches list after deleting", async () => {
    renderDialog();

    await waitFor(() => {
      expect(
        document.querySelector("[data-testid='delete-rate-change-rc-uuid-1']"),
      ).toBeTruthy();
    });

    fireEvent.click(
      document.querySelector("[data-testid='delete-rate-change-rc-uuid-1']") as HTMLButtonElement,
    );
    await confirmDelete();

    await waitFor(() => {
      // Initial load + re-fetch after delete = 2 calls
      expect(fetchWorkerRateChanges).toHaveBeenCalledTimes(2);
    });
  });

  it("calls onChanged after successful delete", async () => {
    const onChanged = vi.fn();
    renderDialog({ onChanged });

    await waitFor(() => {
      expect(
        document.querySelector("[data-testid='delete-rate-change-rc-uuid-1']"),
      ).toBeTruthy();
    });

    fireEvent.click(
      document.querySelector("[data-testid='delete-rate-change-rc-uuid-1']") as HTMLButtonElement,
    );
    await confirmDelete();

    await waitFor(() => {
      expect(onChanged).toHaveBeenCalledTimes(1);
    });
  });
});

describe("AdjustRateDialog — effective date and API errors", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(fetchWorkerRateChanges).mockResolvedValue([]);
  });

  it("asks for an effective date instead of sending an empty one", async () => {
    renderDialog();
    await waitFor(() => {
      expect(document.querySelector("[data-testid='adjust-rate-form']")).toBeTruthy();
    });

    fireEvent.change(document.querySelector("[data-testid='adjust-rate-amount']") as HTMLInputElement, {
      target: { value: "200" },
    });
    const dateInput = document.querySelector("[data-testid='adjust-rate-date']") as HTMLInputElement;
    expect(dateInput.required).toBe(true);
    fireEvent.change(dateInput, { target: { value: "" } });
    fireEvent.submit(document.querySelector("[data-testid='adjust-rate-form']") as HTMLFormElement);

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toBe("rateChange.errorDateRequired");
    });
    expect(createWorkerRateChange).not.toHaveBeenCalled();
  });

  it("S3-WEB-23: a date text that is not a day blocks the form, even a forced submit", async () => {
    renderDialog();
    await waitFor(() => {
      expect(document.querySelector("[data-testid='adjust-rate-form']")).toBeTruthy();
    });
    fireEvent.change(document.querySelector("[data-testid='adjust-rate-amount']") as HTMLInputElement, {
      target: { value: "200" },
    });
    const dateInput = document.querySelector("[data-testid='adjust-rate-date']") as HTMLInputElement;
    expect(dateInput.type).toBe("text");
    fireEvent.change(dateInput, { target: { value: "07/13/2026" } });
    fireEvent.blur(dateInput);

    expect(dateInput.value).toBe("07/13/2026");
    // The browser refuses a native submit (custom validity) and the button waits.
    expect(dateInput.validity.valid).toBe(false);
    const add = screen.getByText("rateChange.add").closest("button")!;
    await waitFor(() => expect(add).toBeDisabled());
    fireEvent.submit(document.querySelector("[data-testid='adjust-rate-form']") as HTMLFormElement);
    expect(createWorkerRateChange).not.toHaveBeenCalled();
  });

  it("shows the translated message, never the raw 'HTTP 400: BAD REQUEST'", async () => {
    vi.mocked(createWorkerRateChange).mockRejectedValue(
      new ApiError("HTTP 400: BAD REQUEST", 400, { error: "ValidationError", message: "..." }),
    );
    renderDialog();
    await waitFor(() => {
      expect(document.querySelector("[data-testid='adjust-rate-form']")).toBeTruthy();
    });

    fireEvent.change(document.querySelector("[data-testid='adjust-rate-amount']") as HTMLInputElement, {
      target: { value: "200" },
    });
    fireEvent.submit(document.querySelector("[data-testid='adjust-rate-form']") as HTMLFormElement);

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toBe("rateChange.errorGeneric");
    });
  });

  it("shows the translated message when the history fails to load", async () => {
    vi.mocked(fetchWorkerRateChanges).mockRejectedValue(new ApiError("HTTP 500: INTERNAL SERVER ERROR", 500, {}));
    renderDialog();

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toBe("rateChange.errorGeneric");
    });
  });

  it("shows the translated message when a delete fails", async () => {
    vi.mocked(fetchWorkerRateChanges).mockResolvedValue([RATE_CHANGE_1]);
    vi.mocked(deleteWorkerRateChange).mockRejectedValue(new ApiError("HTTP 404: NOT FOUND", 404, {}));
    renderDialog();
    await waitFor(() => {
      expect(document.querySelector("[data-testid='delete-rate-change-rc-uuid-1']")).toBeTruthy();
    });

    fireEvent.click(document.querySelector("[data-testid='delete-rate-change-rc-uuid-1']") as HTMLButtonElement);
    await confirmDelete();

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toBe("rateChange.errorGeneric");
    });
  });
});

describe("AdjustRateDialog — one today (TL should-fix of 23:25Z, PO W4-7)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(fetchWorkerRateChanges).mockResolvedValue([]);
  });

  it("a UTC browser at 23:30Z: the first date, the grid's today and \"Hôm nay\" are the browser's day, not Paris'", async () => {
    const tz = process.env.TZ;
    process.env.TZ = "UTC";
    vi.useFakeTimers({ toFake: ["Date"] });
    // 23:30 on the 8th in the browser, already 00:30 on the 9th in Paris.
    vi.setSystemTime(new Date("2026-12-08T23:30:00Z"));
    try {
      renderDialog();
      await waitFor(() => {
        expect(document.querySelector("[data-testid='adjust-rate-form']")).toBeTruthy();
      });
      const date = document.querySelector("[data-testid='adjust-rate-date']") as HTMLInputElement;
      expect(date.value).toBe("08/12/2026");

      fireEvent.click(screen.getByRole("button", { name: "openCalendar" }));
      expect(document.querySelector("[role=gridcell][data-today]")).toHaveAttribute("data-day", "2026-12-08");
      fireEvent.click(screen.getByRole("button", { name: "today" }));
      expect(date.value).toBe("08/12/2026");
    } finally {
      vi.useRealTimers();
      if (tz === undefined) delete process.env.TZ;
      else process.env.TZ = tz;
    }
  });
});
