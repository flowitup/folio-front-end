/**
 * Project quotes & invoices page access: only admins of the project's company
 * see the list. Anyone else is sent to the projects list, as on the other
 * project tabs — never to /projects/<id>, which has no page and showed
 * "page not found" (J1-004).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { ApiError } from "@/lib/api/http";

const REDIRECT = new Error("NEXT_REDIRECT");
vi.mock("next/navigation", () => ({
  redirect: vi.fn(() => {
    throw REDIRECT;
  }),
}));
vi.mock("next-intl/server", () => ({ getLocale: vi.fn().mockResolvedValue("vi") }));
vi.mock("@/lib/auth/session", () => ({ getSession: vi.fn() }));
vi.mock("@/lib/auth/billing-access", () => ({ hasBillingAccess: vi.fn() }));
vi.mock("@/lib/api/projects-server", () => ({ getProjectById: vi.fn() }));
vi.mock("@/lib/i18n/page-title", () => ({ pageTitle: () => () => ({}) }));
vi.mock("../project-billing-panel", () => ({ ProjectBillingPanel: () => null }));

import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth/session";
import { hasBillingAccess } from "@/lib/auth/billing-access";
import { getProjectById } from "@/lib/api/projects-server";
import ProjectBillingPage from "../page";
import { ProjectBillingPanel } from "../project-billing-panel";

const PID = "11111111-1111-4111-8111-111111111111";
const COMPANY = "c-1";
const params = Promise.resolve({ id: PID });

function sessionWithRole(role: "admin" | "manager" | "member") {
  return {
    user: {
      id: "u1",
      permissions: ["project:read"],
      companies: [{ id: COMPANY, legal_name: "Folio Demo SARL", role, is_primary: true }],
    },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getProjectById).mockResolvedValue({ id: PID, company_id: COMPANY } as never);
});

describe("ProjectBillingPage access", () => {
  it.each(["manager", "member"] as const)(
    "sends a company %s to the projects list, not to the page-less /projects/<id>",
    async (role) => {
      vi.mocked(getSession).mockResolvedValue(sessionWithRole(role) as never);
      await expect(ProjectBillingPage({ params })).rejects.toBe(REDIRECT);
      expect(redirect).toHaveBeenCalledWith("/vi/projects");
      expect(redirect).not.toHaveBeenCalledWith(`/vi/projects/${PID}`);
    }
  );

  it("sends a caller without billing access to the projects list when the project cannot be read", async () => {
    vi.mocked(getSession).mockResolvedValue(sessionWithRole("member") as never);
    vi.mocked(getProjectById).mockRejectedValue(new ApiError("HTTP 403", 403));
    vi.mocked(hasBillingAccess).mockResolvedValue(false);
    await expect(ProjectBillingPage({ params })).rejects.toBe(REDIRECT);
    expect(redirect).toHaveBeenCalledWith("/vi/projects");
  });

  it("shows the list to an admin of the project's company", async () => {
    vi.mocked(getSession).mockResolvedValue(sessionWithRole("admin") as never);
    const el = (await ProjectBillingPage({ params })) as { type: unknown; props: { projectId: string } };
    expect(redirect).not.toHaveBeenCalled();
    expect(el.type).toBe(ProjectBillingPanel);
    expect(el.props.projectId).toBe(PID);
  });

  it("sends a signed-out caller to the login page", async () => {
    vi.mocked(getSession).mockResolvedValue(null as never);
    await expect(ProjectBillingPage({ params })).rejects.toBe(REDIRECT);
    expect(redirect).toHaveBeenCalledWith("/vi/login");
  });
});
