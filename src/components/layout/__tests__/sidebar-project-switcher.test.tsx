/**
 * Tests for the Sidebar active-project switcher pill.
 *
 * Folio projects are shown by their name first (a project created without a
 * name is named after its address, e.g. "14 Rue Florentin, 75008 Paris"). The
 * collapsed switcher used to hard-truncate the name to a single line.
 * The pill now shows the whole name (a long address-like one street first,
 * the rest on a lighter line under it) and exposes the full value via a
 * title tooltip — these tests pin that behavior.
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

// Sidebar reads the caller's permissions/companies to gate "New project" —
// give it a platform-ops user so the pill tests below aren't affected by
// that gate being off.
vi.mock("@/context/AuthContext", () => ({
  useAuth: () => ({ user: { permissions: ["*:*"], companies: [] } }),
}));

const LONG_NAME = "14 Rue Florentin, 75008 Paris, France — Rénovation complète";

function setupWithName(name: string) {
  mockUseProject.mockReturnValue({
    projects: [{ id: "p-1", name }],
    selectedProjectId: "p-1",
    selectedProject: { id: "p-1", name },
    selectProject: vi.fn(),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("Sidebar project switcher — name first, address second", () => {
  it("shows the name, not the address, as the project label", () => {
    mockUseProject.mockReturnValue({
      projects: [{ id: "p-1", name: "Villa Ngoc", address: "8 rue des Lilas, Arcueil" }],
      selectedProjectId: "p-1",
      selectedProject: { id: "p-1", name: "Villa Ngoc", address: "8 rue des Lilas, Arcueil" },
      selectProject: vi.fn(),
    });
    render(<Sidebar />);
    expect(screen.getByTitle("Villa Ngoc")).toBeInTheDocument();
    expect(screen.queryByTitle("8 rue des Lilas, Arcueil")).not.toBeInTheDocument();
  });
});

describe("Sidebar project switcher — full name visibility", () => {
  it("exposes the complete project name via the title tooltip", () => {
    setupWithName(LONG_NAME);
    render(<Sidebar />);
    expect(screen.getByTitle(LONG_NAME)).toBeInTheDocument();
  });

  it("shows the whole name, wrapping onto as many lines as needed", () => {
    setupWithName(LONG_NAME);
    render(<Sidebar />);
    const cls = screen.getByTitle(LONG_NAME).className;
    expect(cls).not.toContain("line-clamp");
    expect(cls).not.toContain("truncate");
    expect(cls).toContain("break-words");
  });

  it("draws a long address-like name on two levels without dropping a character", () => {
    setupWithName(LONG_NAME);
    render(<Sidebar />);
    const name = screen.getByTitle(LONG_NAME);
    expect(name.textContent).toBe(LONG_NAME);
    expect(Array.from(name.children).map((el) => el.textContent)).toEqual([
      "14 Rue Florentin,",
      "75008 Paris, France — Rénovation complète",
    ]);
    for (const line of Array.from(name.children)) {
      expect(line.className).not.toContain("line-clamp");
      expect(line.className).not.toContain("truncate");
    }
  });

  it("keeps a short name in one piece", () => {
    setupWithName("Riverside Apartments");
    render(<Sidebar />);
    const name = screen.getByTitle("Riverside Apartments");
    expect(name.textContent).toBe("Riverside Apartments");
    expect(name.children).toHaveLength(0);
  });
});

describe("Sidebar project switcher — name holds the visible text (L0-14 f)", () => {
  function switcher() {
    return screen.getByRole("button", { name: /projects\.selectProject$/ });
  }

  it("names the switcher with the project it shows, then the action", () => {
    setupWithName("Villa Ngoc");
    render(<Sidebar />);
    expect(switcher().getAttribute("aria-label")).toBe("Villa Ngoc, projects.selectProject");
  });

  it("adds the phase line it shows, and keeps the name and the phase two words in its text", () => {
    mockUseProject.mockReturnValue({
      projects: [{ id: "p-1", name: "Villa Ngoc" }],
      selectedProjectId: "p-1",
      selectedProject: { id: "p-1", name: "Villa Ngoc", phase: "Gros œuvre", progress: 0.45 },
      selectProject: vi.fn(),
    });
    render(<Sidebar />);
    const button = switcher();
    const label = button.getAttribute("aria-label") ?? "";
    const phaseLine = screen.getByText(/^Gros œuvre · /).textContent ?? "";
    expect(phaseLine).toMatch(/^Gros œuvre · 45/);
    expect(label).toBe(`Villa Ngoc, ${phaseLine}, projects.selectProject`);
    // Read without layout (as axe and some speech tools do), the text has a
    // space between the name and the phase line, not "NgocGros".
    expect(button.textContent).toContain(`Villa Ngoc ${phaseLine}`);
  });

  it("keeps the plain action name when no project is selected", () => {
    mockUseProject.mockReturnValue({
      projects: [{ id: "p-1", name: "Villa Ngoc" }],
      selectedProjectId: null,
      selectedProject: undefined,
      selectProject: vi.fn(),
    });
    render(<Sidebar />);
    expect(switcher().getAttribute("aria-label")).toBe("projects.selectProject");
    expect(switcher().textContent).toContain("projects.selectProject");
  });
});
