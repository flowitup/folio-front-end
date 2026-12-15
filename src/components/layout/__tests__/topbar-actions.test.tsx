/**
 * Regression tests for Topbar action wiring.
 *
 * Guards against the "topbar buttons do nothing" bug. The action button
 * label is page-scoped; clicking it must hand off to the correct page via
 * the right query param so the page's existing dialog opens.
 *
 * Also pins:
 * - dashboard has NO topbar action button (overview is read-only)
 * - the dead Search button is gone
 * - the theme toggle is gone (Folio ships a single cream/ink theme)
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Topbar } from "../Topbar";

// ---- Mocks ----

const mockPush = vi.fn();
let mockPathname = "/en/projects";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush, replace: vi.fn() }),
  usePathname: () => mockPathname,
}));

vi.mock("next-intl", () => ({
  useLocale: () => "en",
  useTranslations: (ns?: string) => (key: string) => (ns ? `${ns}.${key}` : key),
}));

vi.mock("@/i18n/navigation", () => ({
  useRouter: () => ({ replace: vi.fn() }),
  usePathname: () => "/projects",
}));

vi.mock("@/i18n/config", () => ({
  locales: ["en", "fr", "vi"],
  localeNames: { en: "English", fr: "Français", vi: "Tiếng Việt" },
}));

vi.mock("@/components/notifications/notifications-bell", () => ({
  NotificationsBell: () => <div data-testid="bell" />,
}));

vi.mock("@/components/language-switcher", () => ({
  LanguageSwitcher: () => <div data-testid="language-switcher" />,
}));

const mockUseAuth = vi.fn();
vi.mock("@/context/AuthContext", () => ({
  useAuth: () => mockUseAuth(),
}));

const mockUseProject = vi.fn();
vi.mock("@/context/ProjectContext", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/context/ProjectContext")>()),
  useProject: () => mockUseProject(),
}));

// ---- Helpers ----

function setup(opts: {
  pathname: string;
  selectedProjectId?: string;
}) {
  mockPathname = opts.pathname;
  mockUseAuth.mockReturnValue({
    // project:manage_labor / project:manage_invoices / project:read so
    // those gated topbar actions ("Log day", "New invoice", "New task")
    // render, plus company-admin standing so canCreateProject ("New
    // project", M2: ignores the legacy project:create claim alone) also
    // renders — these tests cover navigation wiring, not the permission
    // gates themselves.
    user: {
      email: "user@test.com",
      permissions: ["project:manage_labor", "project:manage_invoices", "project:read"],
      companies: [{ id: "c1", legal_name: "Test Co", role: "admin", is_primary: true }],
    },
    logout: vi.fn(),
    isLoading: false,
  });
  mockUseProject.mockReturnValue({
    projects: opts.selectedProjectId
      ? [{ id: opts.selectedProjectId, name: "Test" }]
      : [],
    selectedProjectId: opts.selectedProjectId ?? null,
    selectedProject: opts.selectedProjectId
      ? { id: opts.selectedProjectId, name: "Test" }
      : null,
    selectProject: vi.fn(),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("Topbar action button wiring", () => {
  it("dashboard: action button is NOT rendered (overview is read-only)", () => {
    setup({ pathname: "/en/dashboard" });
    render(<Topbar />);
    // No action button should be visible — only help + bell + avatar.
    const actionLabel = screen.queryByText("topbar.newEntry");
    expect(actionLabel).toBeNull();
  });

  it("projects: clicking action navigates to /en/projects?new=1", async () => {
    setup({ pathname: "/en/projects" });
    const user = userEvent.setup();
    render(<Topbar />);
    await user.click(screen.getByRole("button", { name: /projects.newProject/ }));
    expect(mockPush).toHaveBeenCalledWith("/en/projects?new=1");
  });

  it("planning: clicking action navigates to /en/projects/:id/planning?new=1", async () => {
    setup({ pathname: "/en/projects/p-1/planning", selectedProjectId: "p-1" });
    const user = userEvent.setup();
    render(<Topbar />);
    await user.click(screen.getByRole("button", { name: /planning.newTask/ }));
    expect(mockPush).toHaveBeenCalledWith("/en/projects/p-1/planning?new=1");
  });

  it("labor: clicking action navigates to /en/projects/:id/labor?logDay=1", async () => {
    setup({ pathname: "/en/projects/p-1/labor", selectedProjectId: "p-1" });
    const user = userEvent.setup();
    render(<Topbar />);
    await user.click(screen.getByRole("button", { name: /labor.logDay/ }));
    expect(mockPush).toHaveBeenCalledWith("/en/projects/p-1/labor?logDay=1");
  });

  it("labor: action button is NOT rendered for a member without project:manage_labor (D3 roster persona)", () => {
    setup({ pathname: "/en/projects/p-1/labor", selectedProjectId: "p-1" });
    mockUseAuth.mockReturnValue({
      user: { email: "member@test.com", permissions: [] },
      logout: vi.fn(),
      isLoading: false,
    });
    render(<Topbar />);
    expect(screen.queryByRole("button", { name: /labor.logDay/ })).toBeNull();
  });

  it("invoices: clicking action navigates to /en/projects/:id/invoices/new", async () => {
    setup({ pathname: "/en/projects/p-1/invoices", selectedProjectId: "p-1" });
    const user = userEvent.setup();
    render(<Topbar />);
    await user.click(screen.getByRole("button", { name: /invoices.newInvoice/ }));
    expect(mockPush).toHaveBeenCalledWith("/en/projects/p-1/invoices/new");
  });

  it.each(["/en/projects/p-1/invoices/new", "/en/projects/p-1/invoices/inv-1"])(
    "invoices: no dead 'New expense' action or duplicate title on %s, which has its own header",
    (pathname) => {
      setup({ pathname, selectedProjectId: "p-1" });
      render(<Topbar />);
      expect(screen.queryByRole("button", { name: /invoices.newInvoice/ })).toBeNull();
      expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
    },
  );

  it("draws every control of the actions row at least 44 px on a phone (J2-022, T-39)", () => {
    setup({ pathname: "/en/projects/p-1/labor", selectedProjectId: "p-1" });
    render(<Topbar />);
    const row = screen.getByTestId("topbar-actions");
    // Applies below lg only; the desktop sizes do not change.
    expect(row.className).toContain("max-lg:[&_button]:min-h-11");
    expect(row.className).toContain("max-lg:[&_button]:min-w-11");
    expect(row.querySelectorAll("button").length).toBeGreaterThan(0);
  });

  it("keeps the page title on one line on phones instead of wrapping it", () => {
    setup({ pathname: "/en/projects/p-1/labor", selectedProjectId: "p-1" });
    render(<Topbar />);
    const h1 = screen.getByRole("heading", { level: 1 });
    expect(h1.className).toContain("truncate");
    expect(h1).toHaveAttribute("title", h1.textContent ?? "");
  });

  it.each([
    ["planning", /planning.newTask/],
    ["labor", /labor.logDay/],
    ["invoices", /invoices.newInvoice/],
  ])(
    "%s: no action while the URL project is not loaded (a project the caller cannot open never is)",
    (section, label) => {
      // Admin-wide claims, but the URL project is not among the caller's projects.
      setup({ pathname: `/en/projects/p-url/${section}` });
      render(<Topbar />);
      expect(screen.queryByRole("button", { name: label })).toBeNull();
    },
  );

  it.each([
    ["planning", /planning.newTask/, "/en/projects/p-url/planning?new=1"],
    ["labor", /labor.logDay/, "/en/projects/p-url/labor?logDay=1"],
    ["invoices", /invoices.newInvoice/, "/en/projects/p-url/invoices/new"],
  ])(
    "%s: action and breadcrumb follow the URL project, not a different stored one",
    async (section, label, target) => {
      setup({ pathname: `/en/projects/p-url/${section}`, selectedProjectId: "p-stored" });
      // The stored project's name must not be shown as the page's project,
      // and no action is offered until the URL project has loaded.
      const { unmount } = render(<Topbar />);
      expect(screen.queryByTitle("Test")).toBeNull();
      expect(screen.queryByRole("button", { name: label })).toBeNull();
      unmount();

      // Loaded: the context resolves the URL project, and the action targets it.
      setup({ pathname: `/en/projects/p-url/${section}`, selectedProjectId: "p-url" });
      const user = userEvent.setup();
      render(<Topbar />);
      await user.click(screen.getByRole("button", { name: label }));
      expect(mockPush).toHaveBeenCalledWith(target);
    },
  );

  it("invoices: action button is NOT rendered without project:manage_invoices (M9)", () => {
    setup({ pathname: "/en/projects/p-1/invoices", selectedProjectId: "p-1" });
    mockUseAuth.mockReturnValue({
      user: { email: "member@test.com", permissions: [] },
      logout: vi.fn(),
      isLoading: false,
    });
    render(<Topbar />);
    expect(screen.queryByRole("button", { name: /invoices.newInvoice/ })).toBeNull();
  });

  it("planning: action button is NOT rendered without project:read (M9)", () => {
    setup({ pathname: "/en/projects/p-1/planning", selectedProjectId: "p-1" });
    mockUseAuth.mockReturnValue({
      user: { email: "member@test.com", permissions: [] },
      logout: vi.fn(),
      isLoading: false,
    });
    render(<Topbar />);
    expect(screen.queryByRole("button", { name: /planning.newTask/ })).toBeNull();
  });

  it("planning: a member who may only read the project still gets New task, as the API lets them create tasks", () => {
    setup({ pathname: "/en/projects/p-1/planning", selectedProjectId: "p-1" });
    mockUseAuth.mockReturnValue({
      user: { email: "member@test.com", permissions: [] },
      logout: vi.fn(),
      isLoading: false,
    });
    mockUseProject.mockReturnValue({
      projects: [{ id: "p-1", name: "Test" }],
      selectedProjectId: "p-1",
      selectedProject: {
        id: "p-1",
        name: "Test",
        my_permissions: ["project:log_own_attendance", "project:read", "project:view_roster"],
      },
      selectProject: vi.fn(),
    });
    render(<Topbar />);
    expect(screen.getByRole("button", { name: /planning.newTask/ })).toBeInTheDocument();
  });
});

describe("Topbar dead-button removal", () => {
  it("Search button is removed entirely", () => {
    setup({ pathname: "/en/dashboard" });
    render(<Topbar />);
    expect(screen.queryByLabelText("topbar.search")).toBeNull();
  });

  it("theme toggle is removed entirely", () => {
    setup({ pathname: "/en/dashboard" });
    render(<Topbar />);
    expect(screen.queryByLabelText("topbar.theme")).toBeNull();
  });

  it("renders the dedicated top-right language switcher control", () => {
    setup({ pathname: "/en/dashboard" });
    render(<Topbar />);
    expect(screen.getByTestId("language-switcher")).toBeTruthy();
  });
});

describe("Topbar title suppression on self-headed routes", () => {
  it("dashboard renders the topbar title heading", () => {
    setup({ pathname: "/en/dashboard" });
    render(<Topbar />);
    expect(
      screen.getByRole("heading", { level: 1, name: "topbar.overviewTitle" }),
    ).toBeTruthy();
  });

  it("billing routes render NO topbar title heading (page owns its header)", () => {
    setup({ pathname: "/en/billing/factures" });
    render(<Topbar />);
    // No fallback "Overview" title should leak onto billing pages.
    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
    expect(screen.queryByText("topbar.overviewTitle")).toBeNull();
  });

  it("project quotes & invoices route renders its own title and no action button", () => {
    setup({ pathname: "/en/projects/p-1/billing", selectedProjectId: "p-1" });
    render(<Topbar />);
    expect(
      screen.getByRole("heading", { level: 1, name: "billing.project.title" }),
    ).toBeTruthy();
    expect(screen.getByText("billing.project.subtitle")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /invoices.newInvoice/ })).toBeNull();
  });

  it("unknown nested settings route does not fall back to the overview title", () => {
    setup({ pathname: "/en/settings/companies/abc" });
    render(<Topbar />);
    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
  });
});

describe("Topbar mobile project switcher — full name visibility", () => {
  const LONG_NAME = "14 Rue Florentin, 75008 Paris, France — Rénovation complète";

  function setupWithName(name: string) {
    mockPathname = "/en/projects/p-1/planning";
    mockUseAuth.mockReturnValue({
      user: { email: "user@test.com", permissions: [] },
      logout: vi.fn(),
      isLoading: false,
    });
    mockUseProject.mockReturnValue({
      projects: [{ id: "p-1", name }],
      selectedProjectId: "p-1",
      selectedProject: { id: "p-1", name },
      selectProject: vi.fn(),
    });
  }

  it("exposes the complete project name via the title tooltip (no truncation of the value)", () => {
    setupWithName(LONG_NAME);
    render(<Topbar />);
    // The collapsed trigger carries the full name in its title attribute so
    // the complete site address is reachable even when the pill clamps it.
    expect(screen.getByTitle(LONG_NAME)).toBeInTheDocument();
  });

  it("shows the whole name instead of clamping it", () => {
    setupWithName(LONG_NAME);
    render(<Topbar />);
    const cls = screen.getByTitle(LONG_NAME).className;
    expect(cls).not.toContain("line-clamp");
    expect(cls).toContain("break-words");
  });
});

describe("Topbar title", () => {
  it("truncates a long page title instead of letting it run under the icons", () => {
    setup({ pathname: "/en/projects/p-1/planning", selectedProjectId: "p-1" });
    render(<Topbar />);
    const heading = screen.getByRole("heading", { level: 1 });
    expect(heading.className).toContain("truncate");
    expect(heading).toHaveAttribute("title", heading.textContent);
  });
});
