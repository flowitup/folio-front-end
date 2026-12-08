/**
 * Sidebar — the link list scrolls on its own and Settings is pinned under it,
 * inside the same navigation landmark. With the billing group open on a
 * 900 px tall screen the list used to push Settings past the bottom edge
 * (D1-030).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { Sidebar } from "../Sidebar";

vi.mock("next-intl", () => ({
  useLocale: () => "en",
  useTranslations: (ns?: string) => (key: string) => (ns ? `${ns}.${key}` : key),
}));
vi.mock("next/navigation", () => ({ usePathname: () => "/en/billing/devis" }));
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
const PROJECT = { id: "p-1", name: "Site A", company_id: "c-1", my_permissions: ["project:read", "project:update"] };

beforeEach(() => {
  vi.clearAllMocks();
  mockUseAuth.mockReturnValue({ user: { permissions: ["project:read", "project:update"], companies: [COMPANY] } });
  mockUseProject.mockReturnValue({
    projects: [PROJECT],
    selectedProjectId: "p-1",
    selectedProject: PROJECT,
    selectProject: vi.fn(),
    isLoading: false,
  });
});

describe("Sidebar — Settings pinned below the scrolling list", () => {
  it("scrolls the links and the billing group in a list that can shrink", () => {
    render(<Sidebar canViewBilling />);
    const nav = screen.getByRole("navigation");
    // A flex column that may shrink below its content (min-h-0), so the
    // list inside scrolls instead of overflowing the aside.
    expect(nav.className).toMatch(/(^|\s)flex(\s|$)/);
    expect(nav.className).toContain("flex-col");
    expect(nav.className).toContain("min-h-0");
    expect(nav.className).toContain("flex-1");

    const list = within(nav).getByTestId("sidebar-nav-list");
    expect(list.className).toContain("scroll-area");
    expect(list.className).toContain("min-h-0");
    expect(list.className).toContain("flex-1");
    expect(within(list).getByText("navigation.dashboard")).toBeInTheDocument();
    expect(within(list).getByText("navigation.invoices")).toBeInTheDocument();
    expect(within(list).getByTestId("billing-group")).toBeInTheDocument();
    expect(within(list).queryByText("navigation.settings")).toBeNull();
  });

  it("keeps Settings outside the list, last, in the same navigation landmark", () => {
    render(<Sidebar canViewBilling />);
    const nav = screen.getByRole("navigation");
    const pinned = within(nav).getByTestId("sidebar-settings-pinned");
    const settings = within(pinned).getByText("navigation.settings").closest("a")!;
    expect(settings).toHaveAttribute("href", "/settings");
    expect(pinned.className).not.toContain("scroll-area");
    // After the list in document (and Tab) order.
    const list = within(nav).getByTestId("sidebar-nav-list");
    expect(list.compareDocumentPosition(pinned) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(nav.lastElementChild).toBe(pinned);
  });

  it("still pins Settings when there is no project nav at all", () => {
    mockUseProject.mockReturnValue({
      projects: [],
      selectedProjectId: null,
      selectedProject: null,
      selectProject: vi.fn(),
      isLoading: false,
    });
    render(<Sidebar canViewBilling={false} />);
    const pinned = screen.getByTestId("sidebar-settings-pinned");
    expect(within(pinned).getByText("navigation.settings")).toBeInTheDocument();
  });
});
