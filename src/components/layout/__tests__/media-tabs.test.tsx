/**
 * L16: the tab row of "Ảnh & tài liệu" on the Tài liệu, Ảnh and Phân tích
 * pages. Same gates as the menu entry: Tài liệu only with `project:update`,
 * no tab the company hides, no row for a single tab.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { MediaTabs } from "../media-tabs";

let mockPathname = "/en/projects/p-1/photos";

vi.mock("next-intl", () => ({
  useLocale: () => "en",
  useTranslations: (ns?: string) => (key: string) => (ns ? `${ns}.${key}` : key),
}));
vi.mock("next/navigation", () => ({ usePathname: () => mockPathname }));
vi.mock("@/i18n/navigation", () => ({
  Link: ({ children, prefetch: _prefetch, ...rest }: { children: React.ReactNode; prefetch?: boolean }) => (
    <a {...rest}>{children}</a>
  ),
}));

const mockUseProject = vi.fn();
vi.mock("@/context/ProjectContext", () => ({ useProject: () => mockUseProject() }));
const mockUseAuth = vi.fn();
vi.mock("@/context/AuthContext", () => ({ useAuth: () => mockUseAuth() }));

function setup({
  projectPerms = ["project:read", "project:update"],
  globalPerms = ["project:read"],
  hidden = [] as string[],
} = {}) {
  const project = { id: "p-1", name: "Site A", company_id: "c-1", my_permissions: projectPerms };
  mockUseProject.mockReturnValue({ projects: [project], selectedProjectId: "p-1", selectedProject: project });
  mockUseAuth.mockReturnValue({
    user: { permissions: globalPerms, companies: [{ id: "c-1", role: "admin", hidden_sections: hidden }] },
  });
}

function tabHrefs(): (string | null)[] {
  return screen.getAllByRole("link").map((a) => a.getAttribute("href"));
}

beforeEach(() => {
  vi.clearAllMocks();
  mockPathname = "/en/projects/p-1/photos";
});

describe("MediaTabs (L16)", () => {
  it("draws the three tabs in the owner's order for a manager, the page's tab marked", () => {
    setup();
    render(<MediaTabs projectId="p-1" />);
    expect(screen.getByRole("navigation", { name: "mediaTabs.title" })).toBeInTheDocument();
    expect(tabHrefs()).toEqual(["/projects/p-1/documents", "/projects/p-1/photos", "/projects/p-1/analyses"]);
    expect(screen.getByTestId("media-tab-photos")).toHaveAttribute("aria-current", "page");
    expect(screen.getByTestId("media-tab-documents")).not.toHaveAttribute("aria-current");
  });

  it("gives a member no Tài liệu tab (no project:update)", () => {
    setup({ projectPerms: ["project:read"] });
    render(<MediaTabs projectId="p-1" />);
    expect(tabHrefs()).toEqual(["/projects/p-1/photos", "/projects/p-1/analyses"]);
    expect(screen.queryByTestId("media-tab-documents")).toBeNull();
  });

  it("gives platform ops the Tài liệu tab (wildcard permission)", () => {
    setup({ projectPerms: ["project:read"], globalPerms: ["*:*"] });
    render(<MediaTabs projectId="p-1" />);
    expect(screen.getByTestId("media-tab-documents")).toBeInTheDocument();
  });

  it("leaves out a tab the company hides", () => {
    setup({ hidden: ["analyses"] });
    render(<MediaTabs projectId="p-1" />);
    expect(tabHrefs()).toEqual(["/projects/p-1/documents", "/projects/p-1/photos"]);
  });

  it("draws no row when one tab is left", () => {
    setup({ projectPerms: ["project:read"], hidden: ["analyses"] });
    const { container } = render(<MediaTabs projectId="p-1" />);
    expect(container).toBeEmptyDOMElement();
  });

  it("marks Phân tích on an analysis's own page", () => {
    setup();
    mockPathname = "/en/projects/p-1/analyses/a-9";
    render(<MediaTabs projectId="p-1" />);
    expect(screen.getByTestId("media-tab-analyses")).toHaveAttribute("aria-current", "page");
  });
});
