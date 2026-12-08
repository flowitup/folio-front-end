/**
 * D1 (owner card, 17:36Z): a worker gets only names and roles; the other
 * members' e-mail and phone are null. A plain member may open this page
 * (read-only, no invitations). A teammate without a name then reads by the
 * role word the table already uses, never by an empty cell or an id; and the
 * identity editor never calls into a null e-mail.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import viMessages from "@/messages/vi.json";
import en from "@/messages/en.json";
import fr from "@/messages/fr.json";
import type { ProjectMember } from "@/lib/api/members";

vi.mock("@/i18n/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("../actions", () => ({
  revokeInviteAction: vi.fn(),
  removeMemberAction: vi.fn(),
  updateUserProfileAction: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));
vi.mock("../invite-member-dialog", () => ({ InviteMemberDialog: () => null }));
vi.mock("@/components/projects/assign-member-dialog", () => ({ AssignMemberDialog: () => null }));

import { MembersTable } from "../members-table";
import { EditMemberDialog } from "../edit-member-dialog";

const ID_ADMIN = "0a0a0a0a-1111-4111-8111-000000000001";
const ID_MANAGER = "0b0b0b0b-2222-4222-8222-000000000002";
const ID_MEMBER = "0c0c0c0c-3333-4333-8333-000000000003";

/** What D1 answers a worker: his own row whole, the others by name and role only. */
const WORKER_VIEW: ProjectMember[] = [
  { user_id: "me", email: "long@example.com", display_name: "Phạm Đức Long", phone: null, role_name: "member", joined_at: "2026-09-01T00:00:00Z" },
  { user_id: ID_ADMIN, email: null, display_name: null, phone: null, role_name: "admin", joined_at: "2026-09-01T00:00:00Z" },
  { user_id: ID_MANAGER, email: null, display_name: null, phone: null, role_name: "manager", joined_at: "2026-09-01T00:00:00Z" },
  { user_id: ID_MEMBER, email: null, display_name: null, phone: null, role_name: "member", joined_at: "2026-09-01T00:00:00Z" },
];

const LOCALES = [
  ["vi", viMessages],
  ["en", en],
  ["fr", fr],
] as const;

function renderAsWorker(locale: string, messages: typeof en) {
  return render(
    <NextIntlClientProvider locale={locale} messages={messages}>
      <MembersTable
        projectId="p1"
        companyId="c1"
        members={WORKER_VIEW}
        invites={[]}
        canInvite={false}
        canManageMembers={false}
        canAssignMembers={false}
        callerIsCompanyAdmin={false}
        canEditIdentity={false}
        currentUserId="me"
      />
    </NextIntlClientProvider>
  );
}

describe("MembersTable, a worker's view (D1)", () => {
  it.each(LOCALES)("names a teammate without a name by the role word, in the table and on the cards (%s)", (locale, messages) => {
    renderAsWorker(locale, messages as typeof en);
    const roles = messages.members.roles;
    const expectedNames = ["Phạm Đức Long", roles.admin, roles.manager, roles.member];

    // Desktop table: the Name column (second cell of each row).
    const rows = within(screen.getByTestId("members-desktop")).getAllByRole("row").slice(1);
    expect(rows.map((row) => within(row).getAllByRole("cell")[1].textContent)).toEqual(expectedNames);

    // Phone cards: the bold name line of each card.
    const cards = screen.getByTestId("members-mobile");
    const names = Array.from(cards.querySelectorAll(".font-medium")).map((el) => el.textContent);
    expect(names).toEqual(expectedNames);

    // No id anywhere, and the hidden contacts read "—", not an empty cell.
    expect(document.body.textContent).not.toMatch(/0[a-c]0[a-c]0[a-c]0[a-c]/);
    expect(rows.slice(1).map((row) => within(row).getAllByRole("cell")[2].textContent)).toEqual(["—", "—", "—"]);
  });
});

describe("EditMemberDialog with a null e-mail (D1)", () => {
  it("opens without calling into the e-mail", () => {
    const nameless: ProjectMember = {
      user_id: ID_MANAGER,
      email: null,
      display_name: null,
      phone: null,
      role_name: "manager",
      joined_at: "2026-09-01T00:00:00Z",
    };
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <EditMemberDialog open onOpenChange={vi.fn()} projectId="p1" member={nameless} canEditIdentity />
      </NextIntlClientProvider>
    );
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByLabelText(en.members.edit.nameLabel)).toHaveValue("");
    expect(screen.getByRole("button", { name: en.members.edit.submit })).toBeDisabled();
  });
});
