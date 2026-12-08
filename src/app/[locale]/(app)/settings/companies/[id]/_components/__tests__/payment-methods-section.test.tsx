/**
 * Tests for PaymentMethodsSection component.
 *
 * Covers:
 * - Initial render: method list, builtin badge, usage_count badge
 * - Inline add: typing label + submitting → list refreshes
 * - Delete non-builtin: opens confirm dialog → confirming removes row
 * - Delete builtin: button disabled
 * - Inline edit (builtin): rename works via PATCH
 * - Duplicate label error → toast.error
 * - usageCount > 0 → usage badge rendered
 * - "Mặc định khi trả lương": one switch per active row, on for the server's
 *   default only; on sends the id, off sends null; a refusal changes nothing
 *
 * Interaction strategy: fireEvent.change for inputs (no userEvent + fake timers),
 * fireEvent.click for buttons. Heavy async tests use { timeout: 15000 }.
 *
 * Sonner mock uses the `as unknown as` cast pattern from bulk-add-form.test.tsx.
 * next-intl resolves real en.json keys via the join-company-dialog pattern.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent, act } from "@testing-library/react";
import { PaymentMethodsSection } from "../payment-methods-section";

// ---- Mocks ----

vi.mock("next-intl", () => {
  // Simple flat-key mock — avoids ICU plural parsing issues in jsdom.
  // Keys are mapped to predictable English strings that tests can assert against.
  const translations: Record<string, Record<string, string>> = {
    paymentMethods: {
      title: "Payment methods",
      description: "Manage payment methods.",
      addPlaceholder: "e.g. Wise, Stripe, …",
      addButton: "Add",
      purseLabel: "Purse",
      purseCompany: "Company purse",
      pursePersonal: "Personal purse",
      purseNone: "No purse",
      builtin: "Built-in",
      paidByCompany: "Paid by the company",
      personalPayment: "Personal payment",
      noMethods: "No payment methods yet.",
      // usedInInvoices: rendered as "{count} invoices" by the mock (bypasses ICU)
      usedInInvoices: "{count} invoices",
      deleteConfirmTitle: "Remove this payment method?",
      deleteConfirmBody: "Existing invoices keep their snapshot label.",
      deleteConfirmCta: "Remove",
      cancel: "Cancel",
      cancelEditAria: "Cancel edit",
        saveEditAria: "Save changes",
      editLabelAria: 'Edit "{name}"',
      deleteLabelAria: 'Delete "{name}"',
      "errors.duplicate_label": "A payment method with this name already exists.",
      "errors.builtin_protected": "Built-in methods cannot be removed.",
      "errors.not_found": "Payment method not found.",
      "errors.permission_denied": "You don't have permission.",
      "errors.label_required": "Name is required.",
      "toasts.created": "Payment method added",
      "toasts.renamed": "Payment method renamed",
      "toasts.deleted": "Payment method removed",
      "toasts.updated": "Payment method updated",
      "wageDefault.label": "Default for wages",
    },
    "paymentMethods.builtins": {
      cash: "Cash",
    },
    "settings.paymentMethodForm": {
      nameLabel: "Payment method name",
      namePlaceholder: "e.g. BNP company card, Cash, Bank transfer",
      pursePlaceholder: "Choose a purse…",
      purseRequired: "Choose “Company purse” or “Personal purse” before adding.",
    },
  };

  const makeT = (ns: string) => (key: string, params?: Record<string, unknown>) => {
    const nsMap = translations[ns] ?? {};
    const raw = nsMap[key] ?? `${ns}.${key}`;
    if (!params) return raw;
    return Object.entries(params).reduce<string>(
      (acc, [k, v]) => acc.replace(`{${k}}`, String(v)),
      raw
    );
  };
  return { useTranslations: (ns: string) => makeT(ns) };
});

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warning: vi.fn(),
  },
}));

vi.mock(
  "@/app/[locale]/(app)/settings/companies/[id]/_actions/payment-methods-actions",
  () => ({
    createPaymentMethodAction: vi.fn(),
    updatePaymentMethodAction: vi.fn(),
    deletePaymentMethodAction: vi.fn(),
    setWageDefaultMethodAction: vi.fn(),
  })
);

// ---- Imports after mocks ----

import { toast } from "sonner";
import {
  createPaymentMethodAction,
  updatePaymentMethodAction,
  deletePaymentMethodAction,
  setWageDefaultMethodAction,
} from "@/app/[locale]/(app)/settings/companies/[id]/_actions/payment-methods-actions";

const mockToast = toast as unknown as {
  success: ReturnType<typeof vi.fn>;
  error: ReturnType<typeof vi.fn>;
  info: ReturnType<typeof vi.fn>;
  warning: ReturnType<typeof vi.fn>;
};

const mockCreate = vi.mocked(createPaymentMethodAction);
const mockUpdate = vi.mocked(updatePaymentMethodAction);
const mockDelete = vi.mocked(deletePaymentMethodAction);
const mockSetWageDefault = vi.mocked(setWageDefaultMethodAction);

// ---- Fixtures ----

const COMPANY_ID = "co-test-1";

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

const CUSTOM_METHOD = {
  id: "pm-custom-1",
  companyId: COMPANY_ID,
  label: "Wise",
  isBuiltin: false,
  isActive: true,
  usageCount: 0,
  isCompanyPayment: false,
  isPersonalPayment: false,
};

const INITIAL_METHODS = [BUILTIN_METHOD, CUSTOM_METHOD];

function renderSection(initial = INITIAL_METHODS, companyId = COMPANY_ID) {
  return render(
    <PaymentMethodsSection initial={initial} companyId={companyId} />
  );
}

// ---- Tests ----

describe("PaymentMethodsSection — initial render", () => {
  beforeEach(() => vi.clearAllMocks());

  it("renders all initial methods by label", () => {
    renderSection();
    expect(screen.getByText("Cash")).toBeDefined();
    expect(screen.getByText("Wise")).toBeDefined();
  });

  it("renders 'Built-in' badge for builtin methods", () => {
    renderSection();
    // The badge text comes from paymentMethods.builtin = "Built-in"
    const badges = screen.getAllByText("Built-in");
    expect(badges.length).toBeGreaterThanOrEqual(1);
  });

  it("does NOT render built-in badge for custom methods", () => {
    renderSection([CUSTOM_METHOD]);
    expect(screen.queryByText("Built-in")).toBeNull();
  });

  it("renders usage count text for methods with usageCount > 0", () => {
    renderSection();
    // usedInInvoices mock renders "{count} invoices" → "3 invoices"
    expect(screen.getByText("3 invoices")).toBeDefined();
  });

  it("does NOT render usage count badge for methods with usageCount=0", () => {
    renderSection([CUSTOM_METHOD]);
    // The usage span should not appear at all for a method with usageCount=0.
    // We check for the specific pattern our mock produces: "<n> invoices".
    expect(screen.queryByText(/\d+ invoices/)).toBeNull();
  });

  it("renders delete button disabled for builtin methods", () => {
    renderSection();
    const deleteBtn = screen.getByRole("button", { name: /Delete "Cash"/i });
    expect(deleteBtn).toBeDisabled();
  });

  it("renders delete button enabled for non-builtin methods", () => {
    renderSection();
    const deleteBtn = screen.getByRole("button", { name: /Delete "Wise"/i });
    expect(deleteBtn).not.toBeDisabled();
  });

  it("renders add form input and button", () => {
    renderSection();
    expect(screen.getByRole("textbox", { name: "Payment method name" })).toBeDefined();
    expect(screen.getByRole("button", { name: /Add/i })).toBeDefined();
  });
});

describe("PaymentMethodsSection — inline add", () => {
  beforeEach(() => vi.clearAllMocks());

  it(
    "typing a label and submitting calls createPaymentMethodAction and refreshes list",
    async () => {
      const newMethod = {
        id: "pm-new-1",
        companyId: COMPANY_ID,
        label: "Stripe",
        isBuiltin: false,
        isActive: true,
        usageCount: 0,
        isCompanyPayment: false,
        isPersonalPayment: false,
      };
      const refreshedList = [...INITIAL_METHODS, newMethod];
      mockCreate.mockResolvedValueOnce({ ok: true, data: refreshedList });

      renderSection();

      const input = screen.getByRole("textbox", { name: "Payment method name" });
      fireEvent.change(input, { target: { value: "Stripe" } });
      fireEvent.change(screen.getByRole("combobox", { name: "Purse" }), { target: { value: "personal" } });

      const addBtn = screen.getByRole("button", { name: /Add/i });
      await act(async () => {
        fireEvent.click(addBtn);
      });

      await waitFor(() => {
        expect(mockCreate).toHaveBeenCalledWith(COMPANY_ID, "Stripe", "personal");
        expect(mockToast.success).toHaveBeenCalled();
        expect(screen.getByText("Stripe")).toBeDefined();
      });
    },
    15000
  );

  it(
    "duplicate label error shows toast.error",
    async () => {
      mockCreate.mockResolvedValueOnce({
        ok: false,
        error: {
          code: "duplicate_label",
          message: "A payment method with this label already exists.",
        },
      });

      renderSection();

      const input = screen.getByRole("textbox", { name: "Payment method name" });
      fireEvent.change(input, { target: { value: "Cash" } });
      fireEvent.change(screen.getByRole("combobox", { name: "Purse" }), { target: { value: "company" } });

      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: /Add/i }));
      });

      await waitFor(() => {
        expect(mockToast.error).toHaveBeenCalledWith("A payment method with this label already exists.");
      });
      // The refused label stays in the input so it can be corrected.
      expect((input as HTMLInputElement).value).toBe("Cash");
    },
    15000
  );

  it("add input accepts labels up to the backend limit (120)", () => {
    renderSection();
    const input = screen.getByRole("textbox", { name: "Payment method name" });
    expect(input.getAttribute("maxlength")).toBe("120");
  });

  it("add button disabled when input is empty", () => {
    renderSection();
    const addBtn = screen.getByRole("button", { name: /Add/i });
    expect(addBtn).toBeDisabled();
  });

  it("chooses no purse for the user and adds nothing until one is picked", async () => {
    renderSection();
    const purse = screen.getByRole("combobox", { name: "Purse" }) as HTMLSelectElement;
    expect(purse.value).toBe("");
    // Only the two purses are offered.
    expect(Array.from(purse.options).filter((o) => !o.disabled).map((o) => o.text)).toEqual([
      "Company purse",
      "Personal purse",
    ]);
    expect(screen.getByRole("textbox", { name: "Payment method name" })).toHaveAttribute(
      "placeholder",
      "e.g. BNP company card, Cash, Bank transfer"
    );

    fireEvent.change(screen.getByRole("textbox", { name: "Payment method name" }), {
      target: { value: "Carte BNP" },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Add/i }));
    });
    expect(mockCreate).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("Choose “Company purse” or “Personal purse” before adding.");

    mockCreate.mockResolvedValueOnce({ ok: true, data: INITIAL_METHODS });
    fireEvent.change(purse, { target: { value: "company" } });
    expect(screen.queryByRole("alert")).toBeNull();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Add/i }));
    });
    await waitFor(() => expect(mockCreate).toHaveBeenCalledWith(COMPANY_ID, "Carte BNP", "company"));
  });
});

describe("PaymentMethodsSection — delete flow", () => {
  beforeEach(() => vi.clearAllMocks());

  it(
    "clicking delete on non-builtin opens confirm dialog",
    async () => {
      renderSection();
      const deleteBtn = screen.getByRole("button", { name: /Delete "Wise"/i });
      fireEvent.click(deleteBtn);

      await waitFor(() => {
        // Dialog title from paymentMethods.deleteConfirmTitle
        expect(screen.getByText(/Remove this payment method/i)).toBeDefined();
      });
    }
  );

  it(
    "confirming delete calls deletePaymentMethodAction and refreshes list",
    async () => {
      const listAfterDelete = [BUILTIN_METHOD];
      mockDelete.mockResolvedValueOnce({ ok: true, data: listAfterDelete });

      renderSection();

      // Open confirm dialog
      fireEvent.click(screen.getByRole("button", { name: /Delete "Wise"/i }));
      await waitFor(() => {
        expect(screen.getByText(/Remove this payment method/i)).toBeDefined();
      });

      // Click confirm button (deleteConfirmCta = "Remove")
      const confirmBtn = screen.getByRole("button", { name: /^Remove$/i });
      await act(async () => {
        fireEvent.click(confirmBtn);
      });

      await waitFor(() => {
        expect(mockDelete).toHaveBeenCalledWith(COMPANY_ID, CUSTOM_METHOD.id);
        expect(mockToast.success).toHaveBeenCalled();
        // Wise should be gone from the list
        expect(screen.queryByText("Wise")).toBeNull();
      });
    },
    15000
  );

  it(
    "delete action error shows toast.error",
    async () => {
      mockDelete.mockResolvedValueOnce({
        ok: false,
        error: { code: "not_found", message: "Payment method not found." },
      });

      renderSection();

      fireEvent.click(screen.getByRole("button", { name: /Delete "Wise"/i }));
      await waitFor(() => {
        expect(screen.getByText(/Remove this payment method/i)).toBeDefined();
      });

      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: /^Remove$/i }));
      });

      await waitFor(() => {
        expect(mockToast.error).toHaveBeenCalled();
      });
    },
    15000
  );
});

describe("PaymentMethodsSection — inline edit / rename", () => {
  beforeEach(() => vi.clearAllMocks());

  it(
    "clicking edit on any method (including builtin) opens inline input",
    async () => {
      renderSection();
      const editBtn = screen.getByRole("button", { name: /Edit "Cash"/i });
      fireEvent.click(editBtn);

      await waitFor(() => {
        // An input with the current label value should appear
        const input = screen.getByDisplayValue("Cash");
        expect(input).toBeDefined();
      });
    }
  );

  it(
    "saving a rename calls updatePaymentMethodAction with new label",
    async () => {
      const renamedMethod = { ...BUILTIN_METHOD, label: "Cash (renamed)" };
      mockUpdate.mockResolvedValueOnce({ ok: true, data: [renamedMethod, CUSTOM_METHOD] });

      renderSection();

      // Enter edit mode for the builtin
      fireEvent.click(screen.getByRole("button", { name: /Edit "Cash"/i }));

      await waitFor(() => {
        expect(screen.getByDisplayValue("Cash")).toBeDefined();
      });

      // Change the value
      const input = screen.getByDisplayValue("Cash");
      fireEvent.change(input, { target: { value: "Cash (renamed)" } });

      // Press Enter to save
      await act(async () => {
        fireEvent.keyDown(input, { key: "Enter", code: "Enter" });
      });

      await waitFor(() => {
        expect(mockUpdate).toHaveBeenCalledWith(
          COMPANY_ID,
          BUILTIN_METHOD.id,
          { label: "Cash (renamed)", isCompanyPayment: false, isPersonalPayment: false }
        );
      });
    },
    15000
  );

  it(
    "pressing Escape cancels the edit without calling updatePaymentMethodAction",
    async () => {
      renderSection();

      fireEvent.click(screen.getByRole("button", { name: /Edit "Cash"/i }));
      await waitFor(() => {
        expect(screen.getByDisplayValue("Cash")).toBeDefined();
      });

      const input = screen.getByDisplayValue("Cash");
      fireEvent.keyDown(input, { key: "Escape", code: "Escape" });

      await waitFor(() => {
        expect(mockUpdate).not.toHaveBeenCalled();
        // Label is back as text, not in an input
        expect(screen.getByText("Cash")).toBeDefined();
      });
    }
  );

  it(
    "duplicate label error on rename shows toast.error",
    async () => {
      mockUpdate.mockResolvedValueOnce({
        ok: false,
        error: {
          code: "duplicate_label",
          message: "A payment method with this label already exists.",
        },
      });

      renderSection();
      fireEvent.click(screen.getByRole("button", { name: /Edit "Wise"/i }));

      await waitFor(() => {
        expect(screen.getByDisplayValue("Wise")).toBeDefined();
      });

      const input = screen.getByDisplayValue("Wise");
      fireEvent.change(input, { target: { value: "Cash" } });

      await act(async () => {
        fireEvent.keyDown(input, { key: "Enter", code: "Enter" });
      });

      await waitFor(() => {
        expect(mockToast.error).toHaveBeenCalled();
      });
      // The editor stays open with the refused label, capped at the backend limit.
      const stillEditing = screen.getByDisplayValue("Cash");
      expect(stillEditing.getAttribute("maxlength")).toBe("120");
    },
    15000
  );
});

describe("PaymentMethodsSection — \"Mặc định khi trả lương\" (po.md §2.2)", () => {
  beforeEach(() => vi.clearAllMocks());

  const WITH_DEFAULT = [{ ...BUILTIN_METHOD, isDefault: true }, { ...CUSTOM_METHOD, isDefault: false }];
  const switchOf = (id: string) => screen.getByTestId(`wage-default-${id}`) as HTMLInputElement;

  it("each active row carries the switch, on for the server's default only, named with the method", () => {
    renderSection(WITH_DEFAULT);
    expect(switchOf(BUILTIN_METHOD.id)).toHaveAttribute("role", "switch");
    expect(switchOf(BUILTIN_METHOD.id).checked).toBe(true);
    expect(switchOf(BUILTIN_METHOD.id)).toHaveAttribute("aria-checked", "true");
    expect(switchOf(CUSTOM_METHOD.id).checked).toBe(false);
    expect(screen.getByRole("switch", { name: "Wise Default for wages" })).toBe(switchOf(CUSTOM_METHOD.id));
  });

  it("the switch's label is 12 px on screen and, under lg, a 44 px target (TL should-fix 16:37Z)", () => {
    renderSection(WITH_DEFAULT);
    const label = screen.getByTestId(`wage-default-label-${CUSTOM_METHOD.id}`);
    expect(label.tagName).toBe("LABEL");
    expect(label).toContainElement(switchOf(CUSTOM_METHOD.id));
    expect(label.className).toContain("text-step-1");
    expect(label.className).not.toContain("text-[12px]");
    expect(label.className).toContain("max-lg:min-h-[calc(44px/var(--zoom-here))]");
  });

  it("no default set: every switch is off", () => {
    renderSection();
    expect(switchOf(BUILTIN_METHOD.id).checked).toBe(false);
    expect(switchOf(CUSTOM_METHOD.id).checked).toBe(false);
  });

  it("turning it on for a method sends that id and shows the server's list (the default moves)", async () => {
    mockSetWageDefault.mockResolvedValueOnce({
      ok: true,
      data: [{ ...BUILTIN_METHOD, isDefault: false }, { ...CUSTOM_METHOD, isDefault: true }],
    });
    renderSection(WITH_DEFAULT);
    await act(async () => {
      fireEvent.click(switchOf(CUSTOM_METHOD.id));
    });
    expect(mockSetWageDefault).toHaveBeenCalledWith(COMPANY_ID, CUSTOM_METHOD.id);
    await waitFor(() => expect(switchOf(CUSTOM_METHOD.id).checked).toBe(true));
    expect(switchOf(BUILTIN_METHOD.id).checked).toBe(false);
    expect(mockToast.success).toHaveBeenCalledWith("Payment method updated");
  });

  it("turning the default off sends null", async () => {
    mockSetWageDefault.mockResolvedValueOnce({
      ok: true,
      data: [{ ...BUILTIN_METHOD, isDefault: false }, { ...CUSTOM_METHOD, isDefault: false }],
    });
    renderSection(WITH_DEFAULT);
    await act(async () => {
      fireEvent.click(switchOf(BUILTIN_METHOD.id));
    });
    expect(mockSetWageDefault).toHaveBeenCalledWith(COMPANY_ID, null);
    await waitFor(() => expect(switchOf(BUILTIN_METHOD.id).checked).toBe(false));
  });

  it("a refused save says why and leaves the switches as they were", async () => {
    mockSetWageDefault.mockResolvedValueOnce({
      ok: false,
      error: { code: "forbidden", message: "You don't have permission." },
    });
    renderSection(WITH_DEFAULT);
    await act(async () => {
      fireEvent.click(switchOf(CUSTOM_METHOD.id));
    });
    await waitFor(() => expect(mockToast.error).toHaveBeenCalledWith("You don't have permission."));
    expect(switchOf(BUILTIN_METHOD.id).checked).toBe(true);
    expect(switchOf(CUSTOM_METHOD.id).checked).toBe(false);
    expect(switchOf(CUSTOM_METHOD.id).disabled).toBe(false);
  });

  it("one save at a time: the switches are disabled while it runs, a second click sends nothing", async () => {
    let finish: (v: Awaited<ReturnType<typeof setWageDefaultMethodAction>>) => void = () => {};
    mockSetWageDefault.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    renderSection(WITH_DEFAULT);
    await act(async () => {
      fireEvent.click(switchOf(CUSTOM_METHOD.id));
    });
    expect(switchOf(CUSTOM_METHOD.id).disabled).toBe(true);
    expect(switchOf(BUILTIN_METHOD.id).disabled).toBe(true);
    fireEvent.click(switchOf(BUILTIN_METHOD.id));
    expect(mockSetWageDefault).toHaveBeenCalledTimes(1);
    await act(async () => {
      finish({ ok: true, data: [{ ...BUILTIN_METHOD, isDefault: false }, { ...CUSTOM_METHOD, isDefault: true }] });
    });
    await waitFor(() => expect(switchOf(CUSTOM_METHOD.id).disabled).toBe(false));
    expect(switchOf(CUSTOM_METHOD.id).checked).toBe(true);
  });
});
