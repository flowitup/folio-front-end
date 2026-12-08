/**
 * On Tổng quan's company view the desktop breadcrumb names the company the page
 * adds up, not the selected project ("Nhà 5 – Vitry › Tổng quan" over company
 * figures, D1-013). On a project view, and on other pages, it names the project.
 */

import { describe, it, expect, vi, afterEach } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { setOverviewCompanyCrumb } from "@/lib/dashboard/overview-company-crumb";
import { Topbar } from "../Topbar";

const PROJECT = "Nhà 5 – Vitry";
const COMPANY = "Xây Dựng Minh An";
let mockPath = "/vi/dashboard";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => mockPath,
}));

vi.mock("next-intl", () => ({
  useLocale: () => "vi",
  useTranslations: (ns?: string) => (key: string) => (ns ? `${ns}.${key}` : key),
}));

vi.mock("@/i18n/navigation", () => ({
  useRouter: () => ({ replace: vi.fn() }),
  usePathname: () => mockPath.replace(/^\/vi/, ""),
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

vi.mock("@/context/AuthContext", () => ({
  useAuth: () => ({
    user: { email: "user@test.com", permissions: ["project:read"] },
    logout: vi.fn(),
    isLoading: false,
  }),
}));

vi.mock("@/context/ProjectContext", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/context/ProjectContext")>()),
  useProject: () => ({
    projects: [{ id: "p-1", name: PROJECT }],
    selectedProjectId: "p-1",
    selectedProject: { id: "p-1", name: PROJECT },
    selectProject: vi.fn(),
  }),
}));

/** The desktop breadcrumb row ("<scope> › <page>"). */
function crumbRow() {
  const title = screen.getAllByText("topbar.overviewTitle").find((el) => el.tagName === "SPAN")!;
  return title.parentElement as HTMLElement;
}

afterEach(() => {
  act(() => setOverviewCompanyCrumb(null));
  mockPath = "/vi/dashboard";
});

describe("Topbar breadcrumb on Tổng quan", () => {
  it("names the selected project on the project view", () => {
    render(<Topbar />);
    expect(crumbRow()).toHaveTextContent(`${PROJECT}›topbar.overviewTitle`);
  });

  it("names the company on the company view, and the project again after switching back", () => {
    render(<Topbar />);
    act(() => setOverviewCompanyCrumb(COMPANY));
    expect(crumbRow()).toHaveTextContent(`${COMPANY}›topbar.overviewTitle`);
    expect(crumbRow()).not.toHaveTextContent(PROJECT);
    // The switcher still shows the selected project.
    expect(screen.getByRole("button", { name: new RegExp(PROJECT) })).toBeInTheDocument();

    act(() => setOverviewCompanyCrumb(null));
    expect(crumbRow()).toHaveTextContent(`${PROJECT}›topbar.overviewTitle`);
  });

  it("never names a project on the company view, even when the company name is unknown", () => {
    render(<Topbar />);
    act(() => setOverviewCompanyCrumb(""));
    expect(crumbRow()).toHaveTextContent(/^topbar\.overviewTitle$/);
  });

  it("ignores the overview's company on other pages", () => {
    mockPath = "/vi/projects/p-1/labor";
    render(<Topbar />);
    act(() => setOverviewCompanyCrumb(COMPANY));
    const title = screen.getAllByText("topbar.laborTitle").find((el) => el.tagName === "SPAN")!;
    expect(title.parentElement).toHaveTextContent(`${PROJECT}›topbar.laborTitle`);
  });
});
