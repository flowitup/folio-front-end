/**
 * Mobile parity for the documents nav gate: the "More" sheet is the phone
 * counterpart of the desktop sidebar, so it must hide the documents entry for
 * the same callers (no effective `project:update`).
 *
 * L16: Tài liệu, Ảnh and Phân tích are one entry, "Ảnh & tài liệu", opening on
 * Ảnh; it links Tài liệu only when Ảnh is hidden and the caller may open it.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { MobileMoreSheet } from "../mobile-more-sheet";

// ---- Mocks ----

vi.mock("next-intl", () => ({
  useLocale: () => "en",
  useTranslations: (ns?: string) => (key: string) => (ns ? `${ns}.${key}` : key),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/en/projects/p-1/notes",
}));

vi.mock("@/i18n/navigation", () => ({
  Link: ({ children, ...rest }: { children: React.ReactNode }) => <a {...rest}>{children}</a>,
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
  const companies = hidden.length ? [{ id: "c-1", role: "admin", hidden_sections: hidden }] : [];
  mockUseAuth.mockReturnValue({ user: { permissions: globalPerms, companies } });
}

beforeEach(() => {
  vi.clearAllMocks();
});

// ---- Tests ----

describe("MobileMoreSheet — documents entry gating", () => {
  it("hides the documents entry for a member (no project:update)", () => {
    setup(["project:read"]);
    const { container } = render(<MobileMoreSheet open onClose={vi.fn()} />);
    expect(screen.queryByText("navigation.documents")).toBeNull();
    expect(container.querySelector('a[href="/projects/p-1/documents"]')).toBeNull();
    expect(screen.getByText("navigation.notes")).toBeInTheDocument();
    expect(screen.getByText("mediaTabs.title").closest("a")).toHaveAttribute("href", "/projects/p-1/photos");
  });

  it("links the documents page for a manager (project:update) when the company hides Ảnh", () => {
    setup(["project:read", "project:update"], ["project:read"], ["photos"]);
    render(<MobileMoreSheet open onClose={vi.fn()} />);
    expect(screen.getByText("mediaTabs.title").closest("a")).toHaveAttribute("href", "/projects/p-1/documents");
  });

  it("skips the documents page for a member when the company hides Ảnh: the entry opens on Phân tích", () => {
    setup(["project:read"], ["project:read"], ["photos"]);
    render(<MobileMoreSheet open onClose={vi.fn()} />);
    expect(screen.getByText("mediaTabs.title").closest("a")).toHaveAttribute("href", "/projects/p-1/analyses");
  });
});
