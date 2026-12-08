/**
 * J1-035: the five site pages with a server guard (Nhân công, Dự toán vật tư,
 * Ghi chú, Tài liệu, Báo giá & hóa đơn) send a caller back to the site list
 * only when the API refuses the project (403 or 404). An expired session
 * (401) signs in again. Any other failure (an outage, a timeout, a network
 * error) keeps the URL and shows the retry state, never a silent redirect.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { ApiError } from "@/lib/api/http";

const REDIRECT = new Error("NEXT_REDIRECT");
vi.mock("next/navigation", () => ({
  redirect: vi.fn(() => {
    throw REDIRECT;
  }),
}));
vi.mock("next-intl/server", () => ({
  getLocale: vi.fn().mockResolvedValue("fr"),
  getTranslations: vi.fn().mockResolvedValue((key: string) => key),
}));
vi.mock("@/lib/i18n/page-title", () => ({ pageTitle: () => () => ({}) }));
vi.mock("@/lib/auth/session", () => ({ getSession: vi.fn() }));
vi.mock("@/lib/auth/billing-access", () => ({ hasBillingAccess: vi.fn() }));
vi.mock("@/lib/api/projects-server", () => ({ getProjectById: vi.fn() }));
vi.mock("@/lib/api/chiffrage", () => ({
  getChiffrage: vi.fn().mockResolvedValue({}),
  listUnits: vi.fn().mockResolvedValue([]),
}));
vi.mock("@/lib/api/notes", () => ({
  listProjectNotes: vi.fn().mockResolvedValue({ items: [], count: 0 }),
}));
vi.mock("@/lib/api/project-documents", () => ({
  listProjectDocuments: vi.fn().mockResolvedValue({ items: [], count: 0 }),
  listDocumentTags: vi.fn().mockResolvedValue([]),
  listDocumentUploaders: vi.fn().mockResolvedValue([]),
}));
vi.mock("@/lib/api/members", () => ({ listMembers: vi.fn().mockResolvedValue([]) }));
vi.mock("@/components/projects/project-load-error", () => ({
  ProjectLoadError: function ProjectLoadError() {
    return null;
  },
}));
vi.mock("@/components/layout/media-tabs", () => ({ MediaTabs: () => null }));
vi.mock("../labor/labor-page-client", () => ({ LaborPageClient: () => null }));
vi.mock("../chiffrage/chiffrage-page-client", () => ({ ChiffragePageClient: () => null }));
vi.mock("../notes/notes-view", () => ({ NotesView: () => null }));
vi.mock("../notes/notes-load-error", () => ({ NotesLoadError: () => null }));
vi.mock("../documents/documents-panel", () => ({ DocumentsPanel: () => null }));
vi.mock("../billing/project-billing-panel", () => ({ ProjectBillingPanel: () => null }));

import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth/session";
import { hasBillingAccess } from "@/lib/auth/billing-access";
import { getProjectById } from "@/lib/api/projects-server";
import { ProjectLoadError } from "@/components/projects/project-load-error";
import LaborPage from "../labor/page";
import ChiffragePage from "../chiffrage/page";
import NotesPage from "../notes/page";
import DocumentsPage from "../documents/page";
import ProjectBillingPage from "../billing/page";

const PID = "11111111-1111-4111-8111-111111111111";
const COMPANY = "c-1";
type Page = (props: { params: Promise<{ id: string }> }) => Promise<unknown>;
const PAGES: [string, Page][] = [
  ["Nhân công", LaborPage as Page],
  ["Dự toán vật tư", ChiffragePage as Page],
  ["Ghi chú", NotesPage as Page],
  ["Tài liệu", DocumentsPage as Page],
  ["Báo giá & hóa đơn", ProjectBillingPage as Page],
];
const open = (page: Page) => page({ params: Promise.resolve({ id: PID }) });

beforeEach(() => {
  vi.clearAllMocks();
  // A company admin: every page would render if the project loaded.
  vi.mocked(getSession).mockResolvedValue({
    user: {
      id: "u1",
      permissions: ["project:read", "project:update", "project:manage_labor", "project:manage_invoices"],
      companies: [{ id: COMPANY, legal_name: "Folio Demo SARL", role: "admin", is_primary: true }],
    },
  } as never);
  vi.mocked(hasBillingAccess).mockResolvedValue(true);
});

describe.each(PAGES)("%s: the server guard (J1-035)", (_name, page) => {
  it.each([
    ["a server error", new ApiError("HTTP 500", 500)],
    ["a gateway timeout", new ApiError("HTTP 504", 504)],
    ["a network error", new Error("Network error fetching project: ECONNREFUSED")],
  ])("keeps the URL and offers a retry on %s, no redirect", async (_label, err) => {
    vi.mocked(getProjectById).mockRejectedValue(err);
    const el = (await open(page)) as { type: unknown };
    expect(el.type).toBe(ProjectLoadError);
    expect(redirect).not.toHaveBeenCalled();
  });

  it("sends an expired session (401) to sign in, not to the site list", async () => {
    vi.mocked(getProjectById).mockRejectedValue(new ApiError("HTTP 401", 401));
    await expect(open(page)).rejects.toBe(REDIRECT);
    expect(redirect).toHaveBeenCalledWith("/fr/login");
  });

  it.each([403, 404])("still sends a caller the API refuses (%s) to the site list", async (status) => {
    // Billing falls back to the /billing gate when the project is refused: no billing access, no page.
    vi.mocked(hasBillingAccess).mockResolvedValue(false);
    vi.mocked(getProjectById).mockRejectedValue(new ApiError(`HTTP ${status}`, status));
    await expect(open(page)).rejects.toBe(REDIRECT);
    expect(redirect).toHaveBeenCalledWith("/fr/projects");
  });

  it("renders the page when the project loads", async () => {
    vi.mocked(getProjectById).mockResolvedValue({
      id: PID,
      company_id: COMPANY,
      my_permissions: ["project:read", "project:update"],
    } as never);
    const el = (await open(page)) as { type: unknown };
    expect(el).toBeTruthy();
    expect(el.type).not.toBe(ProjectLoadError);
    expect(redirect).not.toHaveBeenCalled();
  });
});
