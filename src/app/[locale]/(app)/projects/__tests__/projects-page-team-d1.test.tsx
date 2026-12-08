/**
 * Projects list team panel, a worker's view (D1, owner card 17:36Z): the
 * server gives a worker the other members' names and roles only (e-mail and
 * phone null). Anyone may open the panel ("Show team"). A teammate without a
 * name reads by the members table's role word on the name line, once (the
 * role line under it would say the same word again), never by an empty line.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import viMessages from "@/messages/vi.json";
import en from "@/messages/en.json";
import fr from "@/messages/fr.json";
import type { Project } from "@/types/project";
import { fetchProjectUsers } from "@/lib/api/projects";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/vi/projects",
}));

const PROJECT: Project = {
  id: "p-1",
  name: "Nhà 5",
  address: "5 rue UI, Vitry",
  owner_id: "u-1",
  user_count: 4,
  created_at: "2026-09-01T00:00:00Z",
  company_id: "co-1",
  my_permissions: [],
};

vi.mock("@/context/ProjectContext", () => ({
  useProject: () => ({
    projects: [PROJECT],
    isLoading: false,
    error: null,
    selectedProjectId: null,
    selectProject: vi.fn(),
    refetch: vi.fn(),
  }),
}));
vi.mock("@/context/AuthContext", () => ({
  useAuth: () => ({ user: { id: "u-self", permissions: ["project:read"], companies: [] } }),
}));
vi.mock("@/lib/api/projects", () => ({ fetchProjectUsers: vi.fn() }));
vi.mock("@/app/[locale]/(app)/projects/[id]/members/actions", () => ({ removeMemberAction: vi.fn() }));
vi.mock("@/components/project/project-cover-photos", () => ({ ProjectCoverPhotos: () => null }));
vi.mock("@/components/project/create-project-dialog", () => ({ CreateProjectDialog: () => null }));
vi.mock("@/components/project/edit-project-dialog", () => ({ EditProjectDialog: () => null }));
vi.mock("@/components/project/delete-project-dialog", () => ({ DeleteProjectDialog: () => null }));
vi.mock("@/components/ui/dropdown-menu", () => ({
  DropdownMenu: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DropdownMenuTrigger: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DropdownMenuContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DropdownMenuSeparator: () => null,
  DropdownMenuItem: ({ children, onSelect }: { children: React.ReactNode; onSelect?: () => void }) => (
    <button type="button" onClick={() => onSelect?.()}>
      {children}
    </button>
  ),
}));

import ProjectsPage from "../page";

const LOCALES = [
  ["vi", viMessages],
  ["en", en],
  ["fr", fr],
] as const;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(fetchProjectUsers).mockResolvedValue({
    users: [
      { id: "u-self", email: "long@example.com", display_name: "Phạm Đức Long", phone: null, role_name: "member" },
      { id: "0b0b0b0b-2222-4222-8222-000000000002", email: null, display_name: null, phone: null, role_name: "manager" },
      { id: "0d0d0d0d-4444-4444-8444-000000000004", email: null, display_name: null, phone: null, role_name: null },
    ],
    total: 3,
  });
});

describe("ProjectsPage team panel, a worker's view (D1)", () => {
  it.each(LOCALES)("names each teammate, by the role word when there is no name (%s)", async (locale, messages) => {
    render(
      <NextIntlClientProvider locale={locale} messages={messages}>
        <ProjectsPage />
      </NextIntlClientProvider>
    );
    fireEvent.click(screen.getByRole("button", { name: new RegExp(messages.projects.showTeam) }));
    const heading = await screen.findByText(messages.projects.teamMembers);
    const panel = heading.parentElement!.parentElement!;
    const roles = messages.members.roles;

    // The bold name line of each person: never empty, never an id.
    await waitFor(() =>
      expect(Array.from(panel.querySelectorAll(".font-medium")).map((el) => el.textContent)).toEqual([
        "Phạm Đức Long",
        roles.manager,
        roles.member,
      ])
    );
    expect(panel.textContent).not.toMatch(/0[bd]0[bd]0[bd]0[bd]/);
    // The manager's word once: the name line, no second role line repeating it.
    const lines = Array.from(panel.querySelectorAll("div")).filter((el) => el.children.length === 0);
    expect(lines.filter((el) => el.textContent === roles.manager)).toHaveLength(1);
  });
});
