/**
 * Web on a phone (L26, J2-026): the bottom bar holds the app's five tabs in
 * its order (Tổng quan, Chi phí, Nhân công, Kế hoạch, Menu); "Dự án" moved
 * into the Menu sheet, which lists the rest in the sidebar's groups and
 * order (L14, B14). No page reachable before is lost, no gate changes.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { MobileBottomNav } from "../mobile-bottom-nav";
import { MobileMoreSheet } from "../mobile-more-sheet";

let mockPathname = "/en/dashboard";
vi.mock("next-intl", () => ({
  useLocale: () => "en",
  useTranslations: (ns?: string) => (key: string) => (ns ? `${ns}.${key}` : key),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => mockPathname,
}));
vi.mock("@/i18n/navigation", () => ({
  Link: ({ children, prefetch: _prefetch, ...rest }: { children: React.ReactNode; prefetch?: boolean }) => (
    <a {...rest}>{children}</a>
  ),
}));

type Proj = { id: string; name: string; company_id: string; my_permissions: string[] };
let mockProject: { projects: Proj[]; selectedProjectId: string | null; selectedProject: Proj | null };
vi.mock("@/context/ProjectContext", () => ({
  useProject: () => ({ ...mockProject, selectProject: vi.fn() }),
}));
const mockUseAuth = vi.fn();
vi.mock("@/context/AuthContext", () => ({
  useAuth: () => mockUseAuth(),
}));

const SITE: Proj = { id: "p-1", name: "Site A", company_id: "c-1", my_permissions: [] };

function setup({
  role = "admin",
  permissions = ["project:read", "project:update"],
  withSite = true,
  companies,
}: {
  role?: string;
  permissions?: string[];
  withSite?: boolean;
  companies?: { id: string; role: string }[];
} = {}) {
  const site = { ...SITE, my_permissions: permissions };
  mockProject = withSite
    ? { projects: [site], selectedProjectId: site.id, selectedProject: site }
    : { projects: [site], selectedProjectId: null, selectedProject: null };
  mockUseAuth.mockReturnValue({
    user: { permissions, companies: companies ?? [{ id: "c-1", role }] },
  });
}

const barKeys = () =>
  Array.from(document.querySelectorAll("nav [data-testid^='mobile-nav-']")).map((el) =>
    el.getAttribute("data-testid")!.replace("mobile-nav-", ""),
  );
const sheetHrefs = (testId: string) =>
  Array.from(screen.getByTestId(testId).querySelectorAll("a")).map((a) => a.getAttribute("href"));

beforeEach(() => {
  vi.clearAllMocks();
  mockPathname = "/en/dashboard";
});

describe("MobileBottomNav (L26)", () => {
  it("holds the app's five tabs in its order, with no Dự án tab", () => {
    setup();
    render(<MobileBottomNav />);
    expect(barKeys()).toEqual(["dashboard", "invoices", "labor", "planning", "menu"]);
    expect(screen.getByTestId("mobile-nav-labor")).toHaveAttribute("href", "/projects/p-1/labor");
    expect(screen.getByTestId("mobile-nav-menu")).toHaveTextContent("mobileNav.menu");
    expect(screen.queryByText("navigation.projects")).toBeNull();
  });

  it("keeps Tổng quan and Menu when no site is selected", () => {
    setup({ withSite: false });
    render(<MobileBottomNav />);
    expect(barKeys()).toEqual(["dashboard", "menu"]);
  });

  it("marks the page's tab, and lights Menu for the pages the sheet opens", () => {
    setup();
    mockPathname = "/en/projects/p-1/labor";
    const { unmount } = render(<MobileBottomNav />);
    expect(screen.getByTestId("mobile-nav-labor")).toHaveAttribute("aria-current", "page");
    expect(screen.getByTestId("mobile-nav-menu").className).not.toContain("accent-ink");
    unmount();
    for (const path of ["/en/projects", "/en/projects/p-1/notes", "/en/billing/factures", "/en/settings"]) {
      mockPathname = path;
      const r = render(<MobileBottomNav />);
      expect(screen.getByTestId("mobile-nav-menu").className).toContain("accent-ink");
      r.unmount();
    }
  });

  it("opens the Menu sheet, which holds Dự án", () => {
    setup();
    render(<MobileBottomNav />);
    fireEvent.click(screen.getByTestId("mobile-nav-menu"));
    const sheet = screen.getByTestId("mobile-menu-sheet");
    expect(within(sheet).getByText("navigation.projects").closest("a")).toHaveAttribute("href", "/projects");
  });
});

describe("MobileMoreSheet (L26, B14)", () => {
  it("lists the site tools in the owner's order, then the company pages, then Cài đặt", () => {
    setup({ role: "admin" });
    render(<MobileMoreSheet open onClose={vi.fn()} />);
    expect(sheetHrefs("mobile-menu-group-site")).toEqual([
      "/projects/p-1/billing",
      "/projects/p-1/chiffrage",
      "/bibliotheque",
      "/projects/p-1/notes",
      // Ảnh & tài liệu (L16): one entry, opening on Ảnh; Tài liệu and Phân tích are its tabs.
      "/projects/p-1/photos",
      "/inventory",
      "/projects/p-1/settings",
    ]);
    expect(sheetHrefs("mobile-menu-group-company")).toEqual([
      "/projects",
      "/billing/devis",
      "/billing/factures",
      "/billing/templates",
      "/billing/refundable-invoices",
    ]);
    const links = screen.getAllByRole("link");
    expect(links[links.length - 1]).toHaveAttribute("href", "/settings");
    // Nhân công is in the bar now.
    expect(screen.queryByText("navigation.labor")).toBeNull();
    expect(screen.getByText("sidebar.groups.site")).toBeInTheDocument();
    expect(screen.getByText("sidebar.groups.company")).toBeInTheDocument();
  });

  it("keeps the gates: a member gets no documents, settings or billing", () => {
    setup({ role: "member", permissions: ["project:read"] });
    render(<MobileMoreSheet open onClose={vi.fn()} />);
    expect(sheetHrefs("mobile-menu-group-site")).toEqual([
      "/projects/p-1/chiffrage",
      "/bibliotheque",
      "/projects/p-1/notes",
      "/projects/p-1/photos",
      "/inventory",
    ]);
    expect(sheetHrefs("mobile-menu-group-company")).toEqual(["/projects"]);
  });

  it("names the group 'Các công ty' for a user of two companies", () => {
    setup({ companies: [{ id: "c-1", role: "admin" }, { id: "c-2", role: "member" }] });
    render(<MobileMoreSheet open onClose={vi.fn()} />);
    expect(screen.getByText("sidebar.groups.companies")).toBeInTheDocument();
  });

  it("without a site: the company pages, and no 'this site' heading", () => {
    setup({ withSite: false });
    render(<MobileMoreSheet open onClose={vi.fn()} />);
    expect(sheetHrefs("mobile-menu-group-site")).toEqual(["/bibliotheque", "/inventory"]);
    expect(screen.queryByText("sidebar.groups.site")).toBeNull();
  });

  // Tài liệu and Phân tích are reached from the tab row of Ảnh & tài liệu (L16,
  // media-tabs tests); every other page of the old bar and sheet is one tap here.
  it("loses no page: bar plus sheet cover every entry of the old bar and sheet", () => {
    setup({ role: "admin" });
    render(<MobileBottomNav />);
    fireEvent.click(screen.getByTestId("mobile-nav-menu"));
    const all = new Set(Array.from(document.querySelectorAll("a")).map((a) => a.getAttribute("href")));
    const before = [
      "/dashboard", "/projects", "/projects/p-1/invoices", "/projects/p-1/planning",
      "/projects/p-1/labor", "/projects/p-1/billing", "/projects/p-1/chiffrage",
      "/projects/p-1/notes",
      "/projects/p-1/photos", "/projects/p-1/settings", "/bibliotheque", "/inventory",
      "/billing/devis", "/billing/factures", "/billing/templates",
      "/billing/refundable-invoices", "/settings",
    ];
    for (const href of before) expect(all.has(href), href).toBe(true);
  });

  it("draws the close button and the rows at least 44 px (J2-022 targets)", () => {
    setup();
    render(<MobileMoreSheet open onClose={vi.fn()} />);
    expect(screen.getByLabelText("navigation.close").className).toContain("h-11 w-11");
    for (const a of screen.getAllByRole("link")) expect(a.className).toContain("min-h-[48px]");
  });
});
