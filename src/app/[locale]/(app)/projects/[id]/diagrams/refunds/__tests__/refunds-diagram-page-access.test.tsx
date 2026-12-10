/**
 * S3-WEB-19 part 1, refunds diagram page: guarded on the server (po.md §17.2
 * rule 7). Administrators of the site's company see it; a site manager, a
 * worker and anyone who cannot read the site are sent to the projects list.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const REDIRECT = new Error("NEXT_REDIRECT");
vi.mock("next/navigation", () => ({
  redirect: vi.fn(() => {
    throw REDIRECT;
  }),
}));
vi.mock("next-intl/server", () => ({ getLocale: vi.fn().mockResolvedValue("vi") }));
vi.mock("@/lib/auth/session", () => ({ getSession: vi.fn() }));
vi.mock("@/lib/api/project-load", () => ({ loadProjectForPage: vi.fn() }));
vi.mock("@/lib/i18n/page-title", () => ({ pageTitle: () => () => ({}) }));
vi.mock("@/components/diagrams/refunds-diagram", () => ({ RefundsDiagram: () => null }));
vi.mock("@/components/diagrams/diagram-shell", () => ({
  DiagramShell: ({ children }: { children: unknown }) => children,
}));
vi.mock("@/components/projects/project-load-error", () => ({ ProjectLoadError: () => null }));

import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth/session";
import { loadProjectForPage } from "@/lib/api/project-load";
import SiteRefundsDiagramPage from "../page";

const PID = "11111111-1111-4111-8111-111111111111";
const COMPANY = "c-1";
const params = Promise.resolve({ id: PID });

function sessionWithRole(role: "admin" | "manager" | "member", company = COMPANY) {
  return {
    user: {
      id: "u1",
      permissions: ["project:read"],
      companies: [{ id: company, legal_name: "Folio Demo SARL", role, is_primary: true }],
    },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(loadProjectForPage).mockResolvedValue({
    kind: "ok",
    project: { id: PID, company_id: COMPANY, name: "Nhà 5 – Vitry" },
  } as never);
});

describe("SiteRefundsDiagramPage access", () => {
  it("shows the diagram to an administrator of the site's company", async () => {
    vi.mocked(getSession).mockResolvedValue(sessionWithRole("admin") as never);
    const page = await SiteRefundsDiagramPage({ params });
    expect(redirect).not.toHaveBeenCalled();
    expect(page).toBeTruthy();
  });

  it.each(["manager", "member"] as const)("sends a company %s to the projects list", async (role) => {
    vi.mocked(getSession).mockResolvedValue(sessionWithRole(role) as never);
    await expect(SiteRefundsDiagramPage({ params })).rejects.toBe(REDIRECT);
    expect(redirect).toHaveBeenCalledWith("/vi/projects");
  });

  it("sends an administrator of another company to the projects list", async () => {
    vi.mocked(getSession).mockResolvedValue(sessionWithRole("admin", "other-company") as never);
    await expect(SiteRefundsDiagramPage({ params })).rejects.toBe(REDIRECT);
    expect(redirect).toHaveBeenCalledWith("/vi/projects");
  });

  it("sends a caller who cannot read the site to the projects list", async () => {
    vi.mocked(getSession).mockResolvedValue(sessionWithRole("admin") as never);
    vi.mocked(loadProjectForPage).mockResolvedValue({ kind: "notFound" } as never);
    await expect(SiteRefundsDiagramPage({ params })).rejects.toBe(REDIRECT);
    expect(redirect).toHaveBeenCalledWith("/vi/projects");
  });

  it("sends a signed-out caller to the login page", async () => {
    vi.mocked(getSession).mockResolvedValue(null as never);
    await expect(SiteRefundsDiagramPage({ params })).rejects.toBe(REDIRECT);
    expect(redirect).toHaveBeenCalledWith("/vi/login");
  });
});
