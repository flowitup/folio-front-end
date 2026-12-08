/**
 * Documents nav entry is admin/manager-only.
 *
 * The backend requires effective `project:update` on every documents route —
 * listing and downloading included — so a company member must not even see the
 * sidebar link. Managers/admins (project:update in `my_permissions`) keep it.
 *
 * L16: Tài liệu, Ảnh and Phân tích are one entry, "Ảnh & tài liệu", opening on
 * Ảnh. The sidebar links Tài liệu only when Ảnh is hidden and the caller may
 * open it; the tab row on the three pages has the same gate (media-tabs test).
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { Sidebar } from "../Sidebar";

// ---- Mocks ----

vi.mock("next-intl", () => ({
  useLocale: () => "en",
  useTranslations: (ns?: string) => (key: string) => (ns ? `${ns}.${key}` : key),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/en/projects/p-1/planning",
}));

vi.mock("@/i18n/navigation", () => ({
  Link: ({ children, ...rest }: { children: React.ReactNode }) => <a {...rest}>{children}</a>,
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock("@/components/folio-logo", () => ({
  FolioLogo: () => <div data-testid="folio-logo" />,
}));

vi.mock("@/components/layout/sidebar-billing-group", () => ({
  SidebarBillingGroup: () => <div data-testid="billing-group" />,
}));

const mockUseProject = vi.fn();
vi.mock("@/context/ProjectContext", () => ({
  useProject: () => mockUseProject(),
}));

const mockUseAuth = vi.fn();
vi.mock("@/context/AuthContext", () => ({
  useAuth: () => mockUseAuth(),
}));

// ---- Helpers ----

function setup(projectPerms: string[], globalPerms: string[] = ["project:read"], hidden: string[] = []) {
  const project = { id: "p-1", name: "Site A", company_id: "c-1", my_permissions: projectPerms };
  mockUseProject.mockReturnValue({
    projects: [project],
    selectedProjectId: "p-1",
    selectedProject: project,
    selectProject: vi.fn(),
  });
  const companies = hidden.length ? [{ id: "c-1", legal_name: "Folio Demo SARL", role: "admin", hidden_sections: hidden }] : [];
  mockUseAuth.mockReturnValue({ user: { permissions: globalPerms, companies } });
}

const MEMBER_PERMS = ["project:read"];
const MANAGER_PERMS = ["project:read", "project:update"];

beforeEach(() => {
  vi.clearAllMocks();
});

// ---- Tests ----

describe("Sidebar — documents entry gating", () => {
  it("hides the documents link for a member (no project:update)", () => {
    setup(MEMBER_PERMS);
    const { container } = render(<Sidebar />);
    expect(screen.queryByText("navigation.documents")).toBeNull();
    expect(container.querySelector('a[href="/projects/p-1/documents"]')).toBeNull();
  });

  it("keeps the other project links visible for a member, Ảnh & tài liệu opening on Ảnh (L16)", () => {
    setup(MEMBER_PERMS);
    render(<Sidebar />);
    expect(screen.getByText("navigation.notes")).toBeInTheDocument();
    expect(screen.getByText("mediaTabs.title").closest("a")).toHaveAttribute("href", "/projects/p-1/photos");
  });

  it("links the documents page for a manager (project:update) when the company hides Ảnh", () => {
    setup(MANAGER_PERMS, ["project:read"], ["photos"]);
    render(<Sidebar />);
    expect(screen.getByText("mediaTabs.title").closest("a")).toHaveAttribute("href", "/projects/p-1/documents");
  });

  it("links the documents page for platform ops (wildcard permission) when the company hides Ảnh", () => {
    setup(MEMBER_PERMS, ["*:*"], ["photos"]);
    render(<Sidebar />);
    expect(screen.getByText("mediaTabs.title").closest("a")).toHaveAttribute("href", "/projects/p-1/documents");
  });

  it("skips the documents page for a member when the company hides Ảnh: the entry opens on Phân tích", () => {
    setup(MEMBER_PERMS, ["project:read"], ["photos"]);
    const { container } = render(<Sidebar />);
    expect(screen.getByText("mediaTabs.title").closest("a")).toHaveAttribute("href", "/projects/p-1/analyses");
    expect(container.querySelector('a[href="/projects/p-1/documents"]')).toBeNull();
  });

  it("shows no entry for a member when the company hides Ảnh and Phân tích", () => {
    setup(MEMBER_PERMS, ["project:read"], ["photos", "analyses"]);
    render(<Sidebar />);
    expect(screen.queryByText("mediaTabs.title")).toBeNull();
  });
});
