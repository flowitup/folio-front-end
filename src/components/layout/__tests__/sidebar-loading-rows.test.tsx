/**
 * Sidebar — while the project list loads and no project is known yet, the
 * project sections are reserved with placeholder rows (as many as the same
 * gates give), in place, so the menu does not jump when the project arrives
 * (D3-028). Since S3-WEB-3 the site tools follow the owner's order (B14), so
 * the project rows sit in two runs around "Thư viện sản phẩm", and project
 * settings left the list for a button beside the switcher (L19).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { Sidebar } from "../Sidebar";

vi.mock("next-intl", () => ({
  useLocale: () => "en",
  useTranslations: (ns?: string) => (key: string) => (ns ? `${ns}.${key}` : key),
}));
vi.mock("next/navigation", () => ({ usePathname: () => "/en/dashboard" }));
vi.mock("@/i18n/navigation", () => ({
  Link: ({ children, ...rest }: { children: React.ReactNode }) => <a {...rest}>{children}</a>,
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("@/components/folio-logo", () => ({ FolioLogo: () => <div data-testid="folio-logo" /> }));
vi.mock("@/components/layout/sidebar-billing-group", () => ({
  SidebarBillingGroup: () => <div data-testid="billing-group" />,
}));
const mockUseProject = vi.fn();
vi.mock("@/context/ProjectContext", () => ({ useProject: () => mockUseProject() }));
const mockUseAuth = vi.fn();
vi.mock("@/context/AuthContext", () => ({ useAuth: () => mockUseAuth() }));

const COMPANY = { id: "c-1", legal_name: "Folio Demo SARL", role: "admin", is_primary: true };
// The project sections an admin who may edit projects gets (billing visible);
// Tài liệu, Ảnh and Phân tích are one entry, "Ảnh & tài liệu" (L16).
const ADMIN_PROJECT_LABELS = [
  "navigation.planning",
  "navigation.labor",
  "navigation.invoices",
  "navigation.quotesInvoices",
  "navigation.chiffrage",
  "navigation.notes",
  "mediaTabs.title",
];

function placeholderRows() {
  return screen.queryAllByTestId("sidebar-project-nav-loading").flatMap((group) => Array.from(group.children));
}

beforeEach(() => {
  vi.clearAllMocks();
  mockUseAuth.mockReturnValue({ user: { permissions: ["project:read", "project:update"], companies: [COMPANY] } });
});

describe("Sidebar — project sections while the project list loads", () => {
  it("reserves the project group with as many placeholder rows as it will have", () => {
    mockUseProject.mockReturnValue({
      projects: [],
      selectedProjectId: null,
      selectedProject: null,
      selectProject: vi.fn(),
      isLoading: true,
    });
    render(<Sidebar canViewBilling />);

    // 7 sections; project settings is a button beside the switcher now (L19).
    expect(placeholderRows()).toHaveLength(ADMIN_PROJECT_LABELS.length);
    const groups = screen.getAllByTestId("sidebar-project-nav-loading");
    // Two runs, in place: the daily items and Dự toán, then Kế hoạch to Ảnh & tài liệu.
    expect(groups).toHaveLength(2);
    for (const group of groups) expect(group).toHaveAttribute("aria-busy", "true");
    // Placeholders are not links and are hidden from assistive tech.
    for (const row of placeholderRows()) {
      expect(row.tagName).not.toBe("A");
      expect(row).toHaveAttribute("aria-hidden", "true");
    }
    // The company-wide entries are already there, the project ones not yet.
    expect(screen.getByText("navigation.dashboard")).toBeInTheDocument();
    expect(screen.queryByText("navigation.planning")).toBeNull();
    // Settings stays last, after the placeholders.
    const settings = screen.getByText("navigation.settings").closest("a")!;
    expect(
      groups[groups.length - 1].compareDocumentPosition(settings) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });

  it("follows the same gates: no billing entry, no documents or project settings for a member", () => {
    mockUseAuth.mockReturnValue({
      user: { permissions: ["project:read"], companies: [{ ...COMPANY, role: "member" }] },
    });
    mockUseProject.mockReturnValue({
      projects: [],
      selectedProjectId: null,
      selectedProject: null,
      selectProject: vi.fn(),
      isLoading: true,
    });
    render(<Sidebar canViewBilling={false} />);
    // planning, labor, invoices, chiffrage, notes, Ảnh & tài liệu (Ảnh and Phân tích)
    expect(placeholderRows()).toHaveLength(6);
  });

  it("shows the real links, without placeholders, as soon as the project is known", () => {
    const project = { id: "p-1", name: "Site A", company_id: "c-1", my_permissions: ["project:read", "project:update"] };
    mockUseProject.mockReturnValue({
      projects: [project],
      selectedProjectId: "p-1",
      selectedProject: project,
      selectProject: vi.fn(),
      isLoading: false,
    });
    render(<Sidebar canViewBilling />);
    expect(screen.queryByTestId("sidebar-project-nav-loading")).toBeNull();
    for (const label of ADMIN_PROJECT_LABELS) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
  });

  it("shows no project group and no placeholders once loaded without any project", () => {
    mockUseProject.mockReturnValue({
      projects: [],
      selectedProjectId: null,
      selectedProject: null,
      selectProject: vi.fn(),
      isLoading: false,
    });
    render(<Sidebar canViewBilling />);
    expect(screen.queryByTestId("sidebar-project-nav-loading")).toBeNull();
    expect(screen.queryByText("navigation.planning")).toBeNull();
  });
});

describe("Sidebar — project switcher while the project list loads", () => {
  it("keeps the switcher's place with a placeholder until the list arrives", () => {
    mockUseProject.mockReturnValue({
      projects: [],
      selectedProjectId: "p-1", // remembered from the last visit
      selectedProject: null,
      selectProject: vi.fn(),
      isLoading: true,
    });
    render(<Sidebar canViewBilling />);
    expect(screen.getByTestId("sidebar-project-switcher-loading")).toHaveAttribute("aria-hidden", "true");
    // The remembered project's sections are real links already: no placeholder rows.
    expect(screen.queryByTestId("sidebar-project-nav-loading")).toBeNull();
    expect(screen.getByText("navigation.planning").closest("a")).toHaveAttribute("href", "/projects/p-1/planning");
  });

  it("drops the placeholder once loaded", () => {
    mockUseProject.mockReturnValue({
      projects: [],
      selectedProjectId: null,
      selectedProject: null,
      selectProject: vi.fn(),
      isLoading: false,
    });
    render(<Sidebar canViewBilling />);
    expect(screen.queryByTestId("sidebar-project-switcher-loading")).toBeNull();
  });
});
