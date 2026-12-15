/**
 * Regression tests for EditProjectDialog.
 *
 * Guards against "edit project buttons do nothing" bug — proves the
 * dialog opens with pre-filled fields, submits to the API, surfaces errors,
 * and notifies the parent on success. Also tests the no-op optimization
 * when no changes are made.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { EditProjectDialog } from "../edit-project-dialog";
import type { Project } from "@/types/project";

vi.mock("@/lib/api/projects", () => ({
  updateProject: vi.fn(),
}));

vi.mock("@/context/AuthContext", () => ({
  // The caller holds project:view_budget — these specs are not about the
  // financing gate, so they render the full money surface.
  useAuth: () => ({ user: { permissions: ["project:view_budget"] } }),
}));

vi.mock("next-intl", () => ({
  useLocale: () => "fr",
  useTranslations: () => (key: string) => {
    const t: Record<string, string> = {
      editProjectTitle: "Edit project",
      projectNameOptional: "Project name (optional)",
      projectNamePlaceholder: "Defaults to the address",
      projectAddress: "Address",
      projectAddressPlaceholder: "e.g. 12 Rue des Martyrs, Paris",
      budgetLabel: "Budget (€)",
      budgetSourceLabelOptional: "Funding source (optional)",
      budgetSourcePlaceholder: "e.g. Bank loan BNP",
      budgetInvalid: "Budget must be a positive number",
      cancel: "Cancel",
      save: "Save",
      saving: "Saving...",
      editProjectError: "Failed to update project. Please try again.",
      editProjectAddressRequired: "Address is required",
    };
    return t[key] ?? key;
  },
}));

const { updateProject } = await import("@/lib/api/projects");
const mockUpdateProject = vi.mocked(updateProject);

const FAKE_PROJECT = {
  id: "p-1",
  name: "Acme",
  address: "12 rue X",
  owner_id: "u-1",
  user_count: 3,
  created_at: "2026-05-03T00:00:00Z",
};

const FAKE_PROJECT_WITH_BUDGET: typeof FAKE_PROJECT & {
  budget: number;
  budget_source: string;
  spent: number;
} = {
  ...FAKE_PROJECT,
  budget: 50000,
  budget_source: "Bank loan BNP",
  spent: 12000,
};

describe("EditProjectDialog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders with pre-filled name and address", () => {
    render(
      <EditProjectDialog project={FAKE_PROJECT} open={true} onOpenChange={vi.fn()} />
    );

    const nameInput = screen.getByLabelText("Project name (optional)") as HTMLInputElement;
    const addressInput = screen.getByLabelText("Address") as HTMLInputElement;

    expect(nameInput.value).toBe("Acme");
    expect(addressInput.value).toBe("12 rue X");
  });

  it("shows title when open", () => {
    render(
      <EditProjectDialog project={FAKE_PROJECT} open={true} onOpenChange={vi.fn()} />
    );

    expect(screen.getByText("Edit project")).toBeInTheDocument();
  });

  it("happy path: edit name and save", async () => {
    mockUpdateProject.mockResolvedValueOnce({
      ...FAKE_PROJECT,
      name: "New Name",
    });

    const user = userEvent.setup();
    const onUpdated = vi.fn();
    const onOpenChange = vi.fn();

    render(
      <EditProjectDialog
        project={FAKE_PROJECT}
        open={true}
        onOpenChange={onOpenChange}
        onUpdated={onUpdated}
      />
    );

    const nameInput = screen.getByLabelText("Project name (optional)");
    await user.clear(nameInput);
    await user.type(nameInput, "New Name");

    await user.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => {
      expect(mockUpdateProject).toHaveBeenCalledWith("p-1", {
        name: "New Name",
        address: "12 rue X",
        budget: null,
        budget_source: null,
      });
    });

    expect(onUpdated).toHaveBeenCalledWith(
      expect.objectContaining({
        id: "p-1",
        name: "New Name",
      })
    );
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("no-op when nothing changed: closes without API call", async () => {
    const user = userEvent.setup();
    const onUpdated = vi.fn();
    const onOpenChange = vi.fn();

    render(
      <EditProjectDialog
        project={FAKE_PROJECT}
        open={true}
        onOpenChange={onOpenChange}
        onUpdated={onUpdated}
      />
    );

    // Click Save without editing anything
    await user.click(screen.getByRole("button", { name: "Save" }));

    // Should NOT call updateProject
    expect(mockUpdateProject).not.toHaveBeenCalled();
    // But should close the dialog
    expect(onOpenChange).toHaveBeenCalledWith(false);
    // And should NOT call onUpdated
    expect(onUpdated).not.toHaveBeenCalled();
  });

  it("blank name is saved as an empty label so the backend relabels by address", async () => {
    mockUpdateProject.mockResolvedValueOnce({ ...FAKE_PROJECT, name: "12 rue X" });
    const user = userEvent.setup();
    const onOpenChange = vi.fn();

    render(
      <EditProjectDialog
        project={FAKE_PROJECT}
        open={true}
        onOpenChange={onOpenChange}
      />
    );

    await user.clear(screen.getByLabelText("Project name (optional)"));

    const saveButton = screen.getByRole("button", { name: "Save" });
    expect(saveButton).toBeEnabled();
    await user.click(saveButton);

    await waitFor(() => {
      expect(mockUpdateProject).toHaveBeenCalledWith("p-1", {
        name: "",
        address: "12 rue X",
        budget: null,
        budget_source: null,
      });
    });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("an address-labelled project opens with an empty name field and saving it unchanged is a no-op", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();

    render(
      <EditProjectDialog
        project={{ ...FAKE_PROJECT, name: "12 rue X" }}
        open={true}
        onOpenChange={onOpenChange}
      />
    );

    const nameInput = screen.getByLabelText("Project name (optional)") as HTMLInputElement;
    expect(nameInput.value).toBe("");
    expect((screen.getByLabelText("Address") as HTMLInputElement).value).toBe("12 rue X");

    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(mockUpdateProject).not.toHaveBeenCalled();
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("empty address keeps Save enabled, shows an inline error and does not call API", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();

    render(
      <EditProjectDialog
        project={FAKE_PROJECT}
        open={true}
        onOpenChange={onOpenChange}
      />
    );

    const addressInput = screen.getByLabelText("Address");
    await user.clear(addressInput);

    const saveButton = screen.getByRole("button", { name: "Save" });
    expect(saveButton).toBeEnabled();
    await user.click(saveButton);
    expect(screen.getByRole("alert")).toHaveTextContent("Address is required");
    expect(addressInput).toHaveAttribute("aria-invalid", "true");
    expect(mockUpdateProject).not.toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });

  it("cancel button closes without API call", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();

    render(
      <EditProjectDialog
        project={FAKE_PROJECT}
        open={true}
        onOpenChange={onOpenChange}
      />
    );

    await user.click(screen.getByRole("button", { name: "Cancel" }));

    expect(mockUpdateProject).not.toHaveBeenCalled();
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("API error shows error message and keeps dialog open", async () => {
    mockUpdateProject.mockRejectedValueOnce(new Error("boom"));

    const user = userEvent.setup();
    const onOpenChange = vi.fn();

    render(
      <EditProjectDialog
        project={FAKE_PROJECT}
        open={true}
        onOpenChange={onOpenChange}
      />
    );

    const nameInput = screen.getByLabelText("Project name (optional)");
    await user.clear(nameInput);
    await user.type(nameInput, "Error Test");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(
      await screen.findByText("Failed to update project. Please try again.")
    ).toBeInTheDocument();

    // Dialog should stay open (onOpenChange should not be called with false)
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });

  it("edit address only", async () => {
    mockUpdateProject.mockResolvedValueOnce({
      ...FAKE_PROJECT,
      address: "New Address",
    });

    const user = userEvent.setup();
    const onUpdated = vi.fn();
    const onOpenChange = vi.fn();

    render(
      <EditProjectDialog
        project={FAKE_PROJECT}
        open={true}
        onOpenChange={onOpenChange}
        onUpdated={onUpdated}
      />
    );

    const addressInput = screen.getByLabelText("Address");
    await user.clear(addressInput);
    await user.type(addressInput, "New Address");

    await user.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => {
      expect(mockUpdateProject).toHaveBeenCalledWith("p-1", {
        name: "Acme",
        address: "New Address",
        budget: null,
        budget_source: null,
      });
    });

    expect(onUpdated).toHaveBeenCalled();
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("renders budget and funding source inputs", () => {
    render(
      <EditProjectDialog project={FAKE_PROJECT} open={true} onOpenChange={vi.fn()} />
    );
    expect(screen.getByLabelText("Budget (€)")).toBeInTheDocument();
    expect(screen.getByLabelText("Funding source (optional)")).toBeInTheDocument();
  });

  it("prefills budget and budget_source from project", () => {
    render(
      <EditProjectDialog project={FAKE_PROJECT_WITH_BUDGET} open={true} onOpenChange={vi.fn()} />
    );
    const budgetInput = screen.getByLabelText("Budget (€)") as HTMLInputElement;
    const sourceInput = screen.getByLabelText("Funding source (optional)") as HTMLInputElement;
    expect(budgetInput.value).toBe("50000");
    expect(sourceInput.value).toBe("Bank loan BNP");
  });

  it("includes budget and budget_source in update payload", async () => {
    mockUpdateProject.mockResolvedValueOnce({
      ...FAKE_PROJECT_WITH_BUDGET,
      budget: 75000,
    });
    const user = userEvent.setup();
    const onOpenChange = vi.fn();

    render(
      <EditProjectDialog
        project={FAKE_PROJECT_WITH_BUDGET}
        open={true}
        onOpenChange={onOpenChange}
      />
    );

    const budgetInput = screen.getByLabelText("Budget (€)");
    await user.clear(budgetInput);
    await user.type(budgetInput, "75000");

    await user.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => {
      expect(mockUpdateProject).toHaveBeenCalledWith("p-1", {
        name: "Acme",
        address: "12 rue X",
        budget: 75000,
        budget_source: "Bank loan BNP",
      });
    });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("reads a French-formatted budget exactly instead of truncating it", async () => {
    mockUpdateProject.mockResolvedValueOnce({
      ...FAKE_PROJECT_WITH_BUDGET,
      budget: 12500.75,
    });
    const user = userEvent.setup();

    render(
      <EditProjectDialog
        project={FAKE_PROJECT_WITH_BUDGET}
        open={true}
        onOpenChange={vi.fn()}
      />
    );

    const budgetInput = screen.getByLabelText("Budget (€)");
    await user.clear(budgetInput);
    await user.type(budgetInput, "12\u202f500,75");
    await user.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => {
      expect(mockUpdateProject).toHaveBeenCalledWith("p-1", {
        name: "Acme",
        address: "12 rue X",
        budget: 12500.75,
        budget_source: "Bank loan BNP",
      });
    });
  });

  it("sends budget: null and budget_source: null when both are cleared", async () => {
    mockUpdateProject.mockResolvedValueOnce({
      ...FAKE_PROJECT_WITH_BUDGET,
      budget: null,
      budget_source: null,
    });
    const user = userEvent.setup();
    const onOpenChange = vi.fn();

    render(
      <EditProjectDialog
        project={FAKE_PROJECT_WITH_BUDGET}
        open={true}
        onOpenChange={onOpenChange}
      />
    );

    await user.clear(screen.getByLabelText("Budget (€)"));
    await user.clear(screen.getByLabelText("Funding source (optional)"));
    await user.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => {
      expect(mockUpdateProject).toHaveBeenCalledWith("p-1", {
        name: "Acme",
        address: "12 rue X",
        budget: null,
        budget_source: null,
      });
    });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("shows error when budget is negative", async () => {
    const user = userEvent.setup();

    render(
      <EditProjectDialog project={FAKE_PROJECT} open={true} onOpenChange={vi.fn()} />
    );

    await user.type(screen.getByLabelText("Budget (€)"), "-100");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(
      await screen.findByText("Budget must be a positive number")
    ).toBeInTheDocument();
    expect(mockUpdateProject).not.toHaveBeenCalled();
  });

  it("disables inputs and button while submitting", async () => {
    const resolver: { resolve?: (value: Project) => void } = {};
    const updatePromise = new Promise<Project>((resolve) => {
      resolver.resolve = resolve;
    });

    mockUpdateProject.mockReturnValueOnce(updatePromise);

    const user = userEvent.setup();

    render(
      <EditProjectDialog project={FAKE_PROJECT} open={true} onOpenChange={vi.fn()} />
    );

    const nameInput = screen.getByLabelText("Project name (optional)") as HTMLInputElement;
    const saveButton = screen.getByRole("button", { name: /Save|Saving/ });

    await user.clear(nameInput);
    await user.type(nameInput, "New");
    await user.click(saveButton);

    // After clicking, button should show "Saving..." state
    await waitFor(() => {
      expect(screen.getByText("Saving...")).toBeInTheDocument();
    });

    // Inputs should be disabled
    expect(nameInput).toBeDisabled();

    // Resolve the promise
    resolver.resolve?.({ ...FAKE_PROJECT, name: "New" });
  });

  it("prefills a budget with cents in French notation", () => {
    render(
      <EditProjectDialog
        project={{ ...FAKE_PROJECT_WITH_BUDGET, budget: 12500.5 }}
        open={true}
        onOpenChange={vi.fn()}
      />
    );
    expect((screen.getByLabelText("Budget (€)") as HTMLInputElement).value).toBe("12500,50");
  });

  it("refuses a budget above the API maximum before sending it", async () => {
    render(
      <EditProjectDialog project={FAKE_PROJECT_WITH_BUDGET} open={true} onOpenChange={vi.fn()} />
    );
    fireEvent.change(screen.getByLabelText("Budget (€)"), { target: { value: "12000000000" } });
    fireEvent.submit(screen.getByLabelText("Budget (€)").closest("form")!);
    expect(await screen.findByText("budgetTooLarge")).toBeInTheDocument();
    expect(mockUpdateProject).not.toHaveBeenCalled();
  });
});
