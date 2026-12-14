/**
 * S3-WEB-3: the sidebar in two groups (L14), the site tools in the owner's
 * order (B14), Hoàn tiền as its own item of the company group (L18), and the
 * active item kept in view (J3-034). Per role, no entry appears or goes
 * against today's rights.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { Sidebar } from "../Sidebar";

let mockPathname = "/en/projects/p-1/planning";

vi.mock("next-intl", () => ({
  useLocale: () => "en",
  useTranslations: (ns?: string) => (key: string) => (ns ? `${ns}.${key}` : key),
}));
vi.mock("next/navigation", () => ({ usePathname: () => mockPathname }));
vi.mock("@/i18n/navigation", () => ({
  Link: ({ children, prefetch: _prefetch, ...rest }: { children: React.ReactNode; prefetch?: boolean }) => (
    <a {...rest}>{children}</a>
  ),
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("@/components/folio-logo", () => ({ FolioLogo: () => <div data-testid="folio-logo" /> }));

const mockUseProject = vi.fn();
vi.mock("@/context/ProjectContext", () => ({ useProject: () => mockUseProject() }));
const mockUseAuth = vi.fn();
vi.mock("@/context/AuthContext", () => ({ useAuth: () => mockUseAuth() }));

const COMPANY = { id: "c-1", legal_name: "Folio Demo SARL", role: "admin", is_primary: true };
const COMPANY_2 = { id: "c-2", legal_name: "Xây Dựng Minh An", role: "admin", is_primary: false };

function setup({
  projectPerms = ["project:read", "project:update"],
  companies = [COMPANY],
  selected = true,
}: { projectPerms?: string[]; companies?: object[]; selected?: boolean } = {}) {
  const project = { id: "p-1", name: "Site A", company_id: "c-1", my_permissions: projectPerms };
  mockUseProject.mockReturnValue({
    projects: [project],
    selectedProjectId: selected ? "p-1" : null,
    selectedProject: selected ? project : null,
    selectProject: vi.fn(),
    isLoading: false,
  });
  mockUseAuth.mockReturnValue({ user: { permissions: ["project:read"], companies } });
}

/** The labels of a group, in order (headings and the billing group's header excluded). */
function linkLabels(groupTestId: string): string[] {
  return within(screen.getByTestId(groupTestId))
    .getAllByRole("link")
    .map((a) => a.textContent ?? "")
    // The icon-only project-settings button sits on the heading; it has no text.
    .filter(Boolean);
}

const scrollSpy = vi.fn();
beforeEach(() => {
  vi.clearAllMocks();
  mockPathname = "/en/projects/p-1/planning";
  localStorage.clear();
  Element.prototype.scrollIntoView = scrollSpy;
});
afterEach(() => {
  // jsdom has no scrollIntoView of its own.
  delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
});

describe("Sidebar — two groups and the owner's order", () => {
  it("lists the daily items, then the site tools in the B14 order, for an admin", () => {
    setup();
    render(<Sidebar canViewBilling />);
    const site = screen.getByTestId("sidebar-group-site");
    expect(within(site).getByRole("heading", { name: "sidebar.groups.site" })).toBeInTheDocument();
    expect(site).toHaveAttribute("role", "group");
    expect(site).toHaveAccessibleName("sidebar.groups.site");
    expect(linkLabels("sidebar-group-site")).toEqual([
      "navigation.dashboard",
      "navigation.labor",
      "navigation.invoices",
      "navigation.quotesInvoices",
      // B14: Dự toán, Thư viện sản phẩm, Kế hoạch, Ghi chú, Ảnh & tài liệu (L16), Kho thiết bị.
      "navigation.chiffrage",
      "navigation.bibliotheque",
      "navigation.planning",
      "navigation.notes",
      "mediaTabs.title",
      "navigation.inventory",
    ]);
  });

  // S5-WEB-2: the company's personal-money list is a company page; on it no
  // item of "Công trình này" is the current page (under /dashboard the selected
  // site's "Tổng quan" was).
  it("marks no item of the site group on the company's personal-money list", () => {
    mockPathname = "/en/billing/personal-expenses";
    setup();
    render(<Sidebar canViewBilling />);
    const site = screen.getByTestId("sidebar-group-site");
    expect(within(site).queryAllByRole("link", { current: "page" })).toHaveLength(0);
    expect(within(site).getByText("navigation.dashboard").closest("a")).not.toHaveClass("active");
  });

  it("puts the company pages in their own group, Hoàn tiền as its own item (L18)", () => {
    setup();
    render(<Sidebar canViewBilling />);
    const company = screen.getByTestId("sidebar-group-company");
    // One company: "Công ty".
    expect(within(company).getByRole("heading", { name: "sidebar.groups.company" })).toBeInTheDocument();
    expect(company).toHaveAccessibleName("sidebar.groups.company");
    const labels = linkLabels("sidebar-group-company");
    expect(labels[0]).toBe("navigation.projects");
    expect(labels[labels.length - 1]).toBe("sidebar.billing.refundableInvoices");
    expect(within(company).getByText("sidebar.billing.refundableInvoices").closest("a")).toHaveAttribute(
      "href",
      "/billing/refundable-invoices"
    );
    // The billing group keeps the three documents and no longer holds Hoàn tiền.
    expect(within(company).getByRole("button", { name: /sidebar\.billing\.title/ })).toBeInTheDocument();
    expect(within(company).getAllByText("sidebar.billing.refundableInvoices")).toHaveLength(1);
  });

  it("names the group in the plural with two companies", () => {
    setup({ companies: [COMPANY, COMPANY_2] });
    render(<Sidebar canViewBilling />);
    expect(screen.getByRole("heading", { name: "sidebar.groups.companies" })).toBeInTheDocument();
  });

  it("gives a member exactly today's entries: no documents, no billing, no Hoàn tiền", () => {
    setup({ projectPerms: ["project:read"], companies: [{ ...COMPANY, role: "member" }] });
    render(<Sidebar canViewBilling={false} />);
    expect(linkLabels("sidebar-group-site")).toEqual([
      "navigation.dashboard",
      "navigation.labor",
      "navigation.invoices",
      "navigation.chiffrage",
      "navigation.bibliotheque",
      "navigation.planning",
      "navigation.notes",
      "mediaTabs.title",
      "navigation.inventory",
    ]);
    expect(linkLabels("sidebar-group-company")).toEqual(["navigation.projects"]);
    expect(screen.queryByText("sidebar.billing.refundableInvoices")).toBeNull();
    expect(screen.queryByTestId("sidebar-project-settings")).toBeNull();
  });

  it("keeps the company-wide entries without a selected site, and no 'this site' heading", () => {
    setup({ selected: false });
    mockPathname = "/en/dashboard";
    render(<Sidebar canViewBilling />);
    expect(screen.queryByRole("heading", { name: "sidebar.groups.site" })).toBeNull();
    expect(linkLabels("sidebar-group-site")).toEqual([
      "navigation.dashboard",
      "navigation.bibliotheque",
      "navigation.inventory",
    ]);
    expect(linkLabels("sidebar-group-company")[0]).toBe("navigation.projects");
  });

  it("keeps Cài đặt pinned last, outside the two groups", () => {
    setup();
    render(<Sidebar canViewBilling />);
    const pinned = screen.getByTestId("sidebar-settings-pinned");
    expect(within(pinned).getByText("navigation.settings").closest("a")).toHaveAttribute("href", "/settings");
    expect(screen.getByTestId("sidebar-group-company").compareDocumentPosition(pinned) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe("Sidebar — the active item stays in view (J3-034)", () => {
  it("scrolls the active link into view on load", () => {
    setup();
    mockPathname = "/en/projects/p-1/analyses";
    render(<Sidebar canViewBilling />);
    // An analysis tab marks "Ảnh & tài liệu", the one entry of the three pages (L16).
    const active = screen.getByText("mediaTabs.title").closest("a")!;
    expect(active).toHaveClass("active");
    expect(active).toHaveAttribute("aria-current", "page");
    expect(scrollSpy).toHaveBeenCalledWith({ block: "nearest" });
    expect(scrollSpy.mock.contexts.at(-1)).toBe(active);
  });

  it("marks Ảnh & tài liệu active on an analysis's own page (L16)", () => {
    setup();
    mockPathname = "/en/projects/p-1/analyses/a-9";
    render(<Sidebar canViewBilling />);
    expect(screen.getByText("mediaTabs.title").closest("a")).toHaveAttribute("aria-current", "page");
  });

  it("marks Hoàn tiền active on its page, not the billing group", () => {
    setup();
    mockPathname = "/en/billing/refundable-invoices";
    render(<Sidebar canViewBilling />);
    expect(screen.getByText("sidebar.billing.refundableInvoices").closest("a")).toHaveClass("active");
    expect(screen.getByRole("button", { name: /sidebar\.billing\.title/ })).toHaveAttribute("aria-expanded", "false");
  });

  it("marks the settings button beside the switcher on the project's settings page", () => {
    setup();
    mockPathname = "/en/projects/p-1/settings";
    render(<Sidebar canViewBilling />);
    expect(screen.getByTestId("sidebar-project-settings")).toHaveAttribute("aria-current", "page");
  });
});
