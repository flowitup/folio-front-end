import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import en from "@/messages/en.json";
import vi_ from "@/messages/vi.json";
import type { AttachedUser } from "@/types/companies";

const { mockList, mockSet } = vi.hoisted(() => ({ mockList: vi.fn(), mockSet: vi.fn() }));
vi.mock("@/app/[locale]/(app)/settings/_actions/company-settings-actions", () => ({
  listMemberGrantsAction: mockList,
  setMemberGrantAction: mockSet,
  removeMemberGrantAction: vi.fn(),
}));
vi.mock("@/context/ProjectContext", () => ({
  useProject: () => ({ projects: [{ id: "p-1", name: "Tower", company_id: "c-1" }], refetch: async () => {} }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { MemberGrantsEditor, ROLE_BASE_PERMISSIONS } from "../member-grants-editor";

function renderEditor() {
  return render(
    <NextIntlClientProvider locale="en" messages={en}>
      <MemberGrantsEditor
        open
        onOpenChange={vi.fn()}
        companyId="c-1"
        target={{ user_id: "u-1", display_name: "Bravo" } as AttachedUser}
      />
    </NextIntlClientProvider>
  );
}

describe("MemberGrantsEditor scope", () => {
  beforeEach(() => {
    mockList.mockReset();
    mockSet.mockReset();
    mockSet.mockResolvedValue({ ok: true, data: {} });
  });

  it("locks a company-wide-only permission (library) to the company-wide scope", async () => {
    mockList.mockResolvedValue({
      ok: true,
      data: {
        grants: [],
        customisable: ["bibliotheque:manage", "project:update"],
        company_wide_only: ["bibliotheque:manage", "inventory:manage"],
      },
    });
    renderEditor();
    await screen.findByText(en.companySettings.grants.empty);
    const [, , scope] = screen.getAllByRole("combobox");
    expect(scope).toBeDisabled();
    expect(scope).toHaveTextContent(en.companySettings.grants.scopeCompanyWide);

    fireEvent.click(screen.getByRole("button", { name: en.companySettings.grants.add }));
    await waitFor(() =>
      expect(mockSet).toHaveBeenCalledWith("c-1", "u-1", "bibliotheque:manage", "grant", null)
    );
  });

  it("gives the grant/deny select room for its longest label (Cấp quyền was cut at 7.5rem, J3-021)", async () => {
    mockList.mockResolvedValue({
      ok: true,
      data: { grants: [], customisable: ["project:update"], company_wide_only: [] },
    });
    renderEditor();
    await screen.findByText(en.companySettings.grants.empty);
    const [, effect] = screen.getAllByRole("combobox");
    expect(effect).toHaveTextContent(en.companySettings.grants.effectGrant);
    const row = effect.parentElement!;
    expect(row.className).toContain("sm:grid-cols-[8.5rem_minmax(0,1fr)_auto]");
  });

  it("keeps the project scope available for project permissions", async () => {
    mockList.mockResolvedValue({
      ok: true,
      data: { grants: [], customisable: ["project:update"], company_wide_only: ["bibliotheque:manage"] },
    });
    renderEditor();
    await screen.findByText(en.companySettings.grants.empty);
    const [, , scope] = screen.getAllByRole("combobox");
    expect(scope).not.toBeDisabled();
  });
});

// J3-021: the dialog shows what the role already allows, read only, next to the overrides.
function renderFor(role: AttachedUser["role"], messages: typeof en = en, locale = "en") {
  return render(
    <NextIntlClientProvider locale={locale} messages={messages}>
      <MemberGrantsEditor
        open
        onOpenChange={vi.fn()}
        companyId="c-1"
        target={{ user_id: "u-2", display_name: "Hùng", role } as AttachedUser}
      />
    </NextIntlClientProvider>
  );
}

const ALL = [
  "project:update",
  "project:invite",
  "project:manage_users",
  "project:manage_labor",
  "project:manage_invoices",
  "project:log_own_attendance",
  "bibliotheque:manage",
  "inventory:manage",
  "project:view_pay",
  "project:view_budget",
];

describe("MemberGrantsEditor: the role's own rights (J3-021)", () => {
  beforeEach(() => {
    mockList.mockReset();
    mockSet.mockReset();
    mockList.mockResolvedValue({ ok: true, data: { grants: [], customisable: ALL, company_wide_only: [] } });
  });

  it("mirrors the back end's matrix: a manager has every customisable right but the budget, a member only their own attendance", () => {
    expect([...ROLE_BASE_PERMISSIONS.manager].sort()).toEqual(ALL.filter((p) => p !== "project:view_budget").sort());
    expect([...ROLE_BASE_PERMISSIONS.member]).toEqual(["project:log_own_attendance"]);
  });

  it("lists a manager's rights with yes or no, under the role's name", async () => {
    renderFor("manager");
    const block = await screen.findByTestId("grants-role-base");
    expect(block).toHaveTextContent(en.grantsRoleBase.title.replace("{role}", en.companySettings.members.roleManager));
    for (const p of ALL) {
      const row = screen.getByTestId(`grants-role-base-${p}`);
      expect(row).toHaveAttribute("data-has", p === "project:view_budget" ? "false" : "true");
    }
    expect(screen.getByTestId("grants-role-base-project:view_budget")).toHaveTextContent(
      `${en.companySettings.grants.permission.project_view_budget}: ${en.grantsRoleBase.hasNot}`
    );
    expect(screen.getByTestId("grants-role-base-project:update")).toHaveTextContent(`: ${en.grantsRoleBase.has}`);
  });

  it("shows a member with only their own attendance, and the right's new name (W9) in Vietnamese", async () => {
    renderFor("member", vi_ as unknown as typeof en, "vi");
    const block = await screen.findByTestId("grants-role-base");
    expect(block).toHaveTextContent("Vai trò Thành viên đã có trên công trình được giao");
    expect(screen.getByTestId("grants-role-base-project:log_own_attendance")).toHaveAttribute("data-has", "true");
    expect(screen.getByTestId("grants-role-base-project:manage_invoices")).toHaveAttribute("data-has", "false");
    expect(screen.getByTestId("grants-role-base-project:manage_invoices")).toHaveTextContent("Quản lý chi phí & lương: Không");
    expect(block.querySelectorAll("button, input, [role='combobox']")).toHaveLength(0);
  });

  it("saves nothing by opening, and lists only the rights the server says the dialog may change", async () => {
    mockList.mockResolvedValue({ ok: true, data: { grants: [], customisable: ["project:update", "project:view_budget"], company_wide_only: [] } });
    renderFor("manager");
    await screen.findByTestId("grants-role-base");
    expect(screen.getAllByTestId(/^grants-role-base-/)).toHaveLength(2);
    expect(mockSet).not.toHaveBeenCalled();
  });

  it("draws no block for a role the dialog does not customise", async () => {
    renderFor("admin");
    await screen.findByText(en.companySettings.grants.empty);
    expect(screen.queryByTestId("grants-role-base")).toBeNull();
  });
});
