/**
 * D1 (owner card, 17:36Z): a worker gets only names and roles from
 * GET /projects/<id>/members; the other members' e-mail and phone are null.
 * On the task board a teammate without a name then reads by the role word the
 * members table uses, on the card and in the assignee picker (create dialog
 * and task drawer): never an empty option, never an id, and never "outside the
 * team" for someone who is on it.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import viMessages from "@/messages/vi.json";
import en from "@/messages/en.json";
import fr from "@/messages/fr.json";
import type { Task, TaskAssignee } from "@/types/task";
import type { ProjectUser } from "@/types/project";

const { pickers } = vi.hoisted(() => ({
  pickers: { create: null as TaskAssignee[] | null, drawer: null as TaskAssignee[] | null },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/vi/projects/p-1/planning",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/context/AuthContext", () => ({ useAuth: () => ({ user: { permissions: [] } }) }));
vi.mock("@/context/ProjectContext", () => ({ useProject: () => ({ selectedProject: null }) }));
vi.mock("@/lib/api/task-api", () => ({ fetchTasks: vi.fn(), moveTask: vi.fn() }));
vi.mock("@/lib/api/projects", () => ({ fetchProjectUsers: vi.fn() }));
// The picker lists: what the board hands the create dialog and the drawer.
vi.mock("@/components/planning/task-detail-drawer", () => ({
  TaskDetailDrawer: ({ assignees }: { assignees?: TaskAssignee[] }) => {
    pickers.drawer = assignees ?? null;
    return null;
  },
}));
vi.mock("@/components/planning/task-create-dialog", () => ({
  TaskCreateDialog: ({ assignees }: { assignees?: TaskAssignee[] }) => {
    pickers.create = assignees ?? null;
    return null;
  },
}));

import { fetchTasks } from "@/lib/api/task-api";
import { fetchProjectUsers } from "@/lib/api/projects";
import { KanbanBoard } from "../kanban-board";

const ID_ADMIN = "0a0a0a0a-1111-4111-8111-000000000001";
const ID_MANAGER = "0b0b0b0b-2222-4222-8222-000000000002";
const ID_MEMBER = "0c0c0c0c-3333-4333-8333-000000000003";
const ID_GONE = "0d0d0d0d-4444-4444-8444-000000000004";

/** What D1 answers a worker: his own row whole, the others by name and role only. */
const WORKER_VIEW: ProjectUser[] = [
  { id: "u-self", email: "long@example.com", display_name: "Phạm Đức Long", phone: null, role_name: "member" },
  { id: ID_ADMIN, email: null, display_name: null, phone: null, role_name: "admin" },
  { id: ID_MANAGER, email: null, display_name: null, phone: null, role_name: "manager" },
  { id: ID_MEMBER, email: null, display_name: null, phone: null, role_name: "member" },
  // No longer in the company, still on the team.
  { id: ID_GONE, email: null, display_name: null, phone: null, role_name: null },
  { id: "u-named", email: null, display_name: "Trần Văn Hùng", phone: null, role_name: "manager" },
];

function task(id: string, assignee_id: string): Task {
  return {
    id,
    project_id: "p-1",
    title: `Việc ${id}`,
    description: null,
    status: "todo",
    priority: "medium",
    assignee_id,
    due_date: null,
    position: 1000,
    labels: [],
    created_by: null,
    created_at: "2026-09-01T00:00:00Z",
    updated_at: "2026-09-01T00:00:00Z",
  };
}

const TASKS = [
  task("A", ID_ADMIN),
  task("M", ID_MANAGER),
  task("W", ID_MEMBER),
  task("G", ID_GONE),
  task("N", "u-named"),
];

const LOCALES = [
  ["vi", viMessages],
  ["en", en],
  ["fr", fr],
] as const;

async function cardFor(title: string) {
  const el = await screen.findByText(title);
  return el.closest('[aria-roledescription="sortable"]') as HTMLElement;
}

beforeEach(() => {
  vi.clearAllMocks();
  pickers.create = null;
  pickers.drawer = null;
  vi.mocked(fetchTasks).mockResolvedValue(TASKS);
  vi.mocked(fetchProjectUsers).mockResolvedValue({ users: WORKER_VIEW, total: WORKER_VIEW.length });
});

/**
 * What an admin (or a manager) still gets under D1: every row whole. A nameless
 * account reads by its contact, as before; the role word is only for a row with
 * neither name nor contact.
 */
const ADMIN_VIEW: ProjectUser[] = [
  { id: "u-admin", email: "admin.d1@example.test", display_name: "Nguyễn Thị Lan", phone: null, role_name: "admin" },
  { id: ID_MANAGER, email: "quanly.d1@example.test", display_name: null, phone: null, role_name: "manager" },
  {
    id: ID_MEMBER,
    email: "phone-33600000097@no-email.folio.flowitup.com",
    display_name: null,
    phone: null,
    role_name: "member",
  },
  { id: "u-named", email: "hung.d1@example.test", display_name: "Trần Văn Hùng", phone: null, role_name: "manager" },
];

const ADMIN_TASKS = [task("M", ID_MANAGER), task("W", ID_MEMBER), task("N", "u-named")];

describe("KanbanBoard, a worker's view of the team (D1)", () => {
  it.each(LOCALES)("names a nameless assignee by the role word on the card (%s)", async (locale, messages) => {
    render(
      <NextIntlClientProvider locale={locale} messages={messages}>
        <KanbanBoard projectId="p-1" />
      </NextIntlClientProvider>
    );
    const roles = messages.members.roles;
    const assigned = (name: string) => messages.planning.assignedTo.replace("{name}", name);

    await waitFor(async () => expect(await cardFor("Việc A")).toHaveTextContent(assigned(roles.admin)));
    expect(await cardFor("Việc M")).toHaveTextContent(assigned(roles.manager));
    expect(await cardFor("Việc W")).toHaveTextContent(assigned(roles.member));
    expect(await cardFor("Việc G")).toHaveTextContent(assigned(roles.member));
    expect(await cardFor("Việc N")).toHaveTextContent(assigned("Trần Văn Hùng"));

    // A teammate is never "outside the team", and no card shows an id.
    for (const title of ["Việc A", "Việc M", "Việc W", "Việc G", "Việc N"]) {
      const card = await cardFor(title);
      expect(card).not.toHaveTextContent(messages.planning.assigneeOtherShort);
      expect(card.textContent).not.toMatch(/0[a-d]0[a-d]0[a-d]0[a-d]/);
    }
  });

  it.each(LOCALES)("labels every option of the assignee picker (%s)", async (locale, messages) => {
    render(
      <NextIntlClientProvider locale={locale} messages={messages}>
        <KanbanBoard projectId="p-1" />
      </NextIntlClientProvider>
    );
    const roles = messages.members.roles;
    const expected = [
      { id: "u-self", name: "Phạm Đức Long" },
      { id: ID_ADMIN, name: roles.admin },
      { id: ID_MANAGER, name: roles.manager },
      { id: ID_MEMBER, name: roles.member },
      { id: ID_GONE, name: roles.member },
      { id: "u-named", name: "Trần Văn Hùng" },
    ];
    await waitFor(() => expect(pickers.create).toEqual(expected));
    expect(pickers.drawer).toEqual(expected);
    for (const option of pickers.create!) {
      expect(typeof option.name).toBe("string");
      expect(option.name.trim()).not.toBe("");
      expect(option.name).not.toContain(option.id);
    }
  });
});

describe("KanbanBoard, an admin's view of the team (as before D1)", () => {
  beforeEach(() => {
    vi.mocked(fetchTasks).mockResolvedValue(ADMIN_TASKS);
    vi.mocked(fetchProjectUsers).mockResolvedValue({ users: ADMIN_VIEW, total: ADMIN_VIEW.length });
  });

  it.each(LOCALES)("keeps names, then contacts, on the cards and in the picker (%s)", async (locale, messages) => {
    render(
      <NextIntlClientProvider locale={locale} messages={messages}>
        <KanbanBoard projectId="p-1" />
      </NextIntlClientProvider>
    );
    const assigned = (name: string) => messages.planning.assignedTo.replace("{name}", name);

    await waitFor(async () => expect(await cardFor("Việc N")).toHaveTextContent(assigned("Trần Văn Hùng")));
    expect(await cardFor("Việc M")).toHaveTextContent(assigned("quanly.d1@example.test"));
    // A phone-only account reads by its phone, never by its synthetic address.
    expect(await cardFor("Việc W")).toHaveTextContent(assigned("+33 6 00 00 00 97"));

    const expected = [
      { id: "u-admin", name: "Nguyễn Thị Lan" },
      { id: ID_MANAGER, name: "quanly.d1@example.test" },
      { id: ID_MEMBER, name: "+33 6 00 00 00 97" },
      { id: "u-named", name: "Trần Văn Hùng" },
    ];
    await waitFor(() => expect(pickers.create).toEqual(expected));
    expect(pickers.drawer).toEqual(expected);
    // No role word stands in for anyone an admin can name or reach.
    const roles = Object.values(messages.members.roles);
    for (const option of pickers.create!) expect(roles).not.toContain(option.name);
  });
});
