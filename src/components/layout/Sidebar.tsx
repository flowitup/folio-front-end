"use client";

import { useEffect, useRef } from "react";
import { useLocale, useTranslations } from "next-intl";
import { formatShare } from "@/lib/utils/format-percent";
import { Link, useRouter } from "@/i18n/navigation";
import { usePathname } from "next/navigation";
import {
  Home,
  FolderOpen,
  KanbanSquare,
  HardHat,
  Calculator,
  Settings,
  ChevronDown,
  Plus,
  StickyNote,
  Library,
  Wrench,
  FileText,
  ReceiptEuro,
  Images,
  SlidersHorizontal,
  BadgeEuro,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/context/AuthContext";
import { useProject } from "@/context/ProjectContext";
import { projectSwitchPath } from "@/lib/projects/project-switch-path";
import { projectDisplayName, projectNameLines } from "@/lib/projects/project-display-name";
import { can, canCreateProject, isCompanyAdmin } from "@/lib/auth/permissions";
import { isOnboardingPath, isWithoutWorkspace } from "@/lib/auth/onboarding-gate";
import { FolioLogo } from "@/components/folio-logo";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SidebarBillingGroup } from "@/components/layout/sidebar-billing-group";
import { ProjectSwitcherList } from "@/components/layout/project-switcher-list";
import { isMediaPath, mediaEntryTab, mediaTabHref, visibleMediaTabs } from "@/lib/navigation/media-tabs";
import { hiddenCompanyAreas, hiddenProjectSections } from "@/lib/companies/hidden-sections";
import { requestLeave } from "@/hooks/use-unsaved-changes-guard";

const COVER_GRADIENTS = [
  "linear-gradient(135deg, #d8b896 0%, #b8845f 60%, #8a5836 100%)",
  "linear-gradient(135deg, #e8d5b7 0%, #c9a878 60%, #8d6f4a 100%)",
  "linear-gradient(135deg, #cfd9c5 0%, #9aa988 60%, #5a6b4a 100%)",
  "linear-gradient(135deg, #e7d2c4 0%, #b89485 60%, #714c3e 100%)",
];

function coverFor(id: string): string {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return COVER_GRADIENTS[h % COVER_GRADIENTS.length];
}

export function Sidebar({ canViewBilling = false }: { canViewBilling?: boolean }) {
  const pathname = usePathname();
  const locale = useLocale();
  const router = useRouter();
  const t = useTranslations("navigation");
  const tProjects = useTranslations("projects");
  const tTopbar = useTranslations("topbar");
  const tGroups = useTranslations("sidebar.groups");
  const tBilling = useTranslations("sidebar.billing");
  const tMedia = useTranslations("mediaTabs");
  const {
    projects,
    selectedProjectId,
    selectedProject,
    selectProject,
    isLoading: projectsLoading,
    refetch: refetchProjects,
  } = useProject();
  const { user } = useAuth();
  const canShowNewProject = canCreateProject(user?.permissions, user?.companies);
  // Documents are admin/manager-only: the backend requires effective
  // project:update on every documents route, reads included, so a company
  // member must not even see the entry point.
  const canSeeDocuments = can(
    "project:update",
    user?.permissions,
    selectedProject?.my_permissions
  );
  const pathWithoutLocale = pathname.replace(new RegExp(`^/${locale}`), "") || "/";
  // Sections a company turned off (Settings › Company): project sections follow
  // the selected project's company, company-wide areas every company of the user.
  const hiddenAreas = hiddenCompanyAreas(user?.companies);
  const hiddenOnProject = hiddenProjectSections(user?.companies, selectedProject?.company_id);
  const projectBillingVisible =
    canViewBilling &&
    !hiddenOnProject.has("billing") &&
    // The project's quotes & invoices are its company's: admins of that company only.
    (!selectedProject?.company_id ||
      isCompanyAdmin(user?.companies, selectedProject.company_id, user?.permissions));

  type NavItem = { key: string; href: string; icon: typeof Home; label?: string };
  // A row of the site group: a link, or a placeholder while the project list
  // loads and no project is known yet.
  type NavEntry = NavItem & { pending?: boolean };

  // "Công trình này" (L14): the daily items keep their place (Tổng quan, Nhân
  // công, Chi phí, Báo giá & hóa đơn), then the site tools in the owner's
  // order (B14): Dự toán, Thư viện sản phẩm, Kế hoạch, Ghi chú, Tài liệu, Ảnh,
  // Phân tích, Kho thiết bị last. The library and the equipment store are
  // company-wide pages, so they show with or without a selected project.
  const dailySections = (projectId: string): NavItem[] => [
    { key: "labor", href: `/projects/${projectId}/labor`, icon: HardHat },
    // ReceiptEuro: lucide's plain Receipt draws a dollar sign (D3-024).
    { key: "invoices", href: `/projects/${projectId}/invoices`, icon: ReceiptEuro },
    // The project's quotes & invoices link into /billing, so the entry
    // follows the same company-admin gate as the Billing group below.
    // FileText, so it no longer shares Chi phí's glyph (l0-final L0-23 note).
    ...(projectBillingVisible
      ? [
          {
            key: "quotesInvoices",
            href: `/projects/${projectId}/billing`,
            icon: FileText,
          },
        ]
      : []),
    { key: "chiffrage", href: `/projects/${projectId}/chiffrage`, icon: Calculator },
  ];
  // "Ảnh & tài liệu" (L16): Tài liệu, Ảnh and Phân tích are one entry, at
  // the Tài liệu place; its page shows the three as tabs. It opens on Ảnh when
  // the caller may see it, and is gone when no tab is left.
  const mediaEntry = mediaEntryTab(
    visibleMediaTabs({ canUpdateProject: canSeeDocuments, hidden: hiddenOnProject }),
  );
  const toolSections = (projectId: string): NavItem[] => [
    { key: "planning", href: `/projects/${projectId}/planning`, icon: KanbanSquare },
    { key: "notes", href: `/projects/${projectId}/notes`, icon: StickyNote },
    ...(mediaEntry
      ? [{ key: "media", href: mediaTabHref(projectId, mediaEntry), icon: Images, label: tMedia("title") }]
      : []),
  ];

  const NAV_SECTION: Record<string, string> = {
    bibliotheque: "library",
    inventory: "inventory",
  };
  const visible = (item: NavItem) => {
    const area = NAV_SECTION[item.key];
    if (area) return !hiddenAreas.has(area);
    return !hiddenOnProject.has(item.key);
  };
  // While the project list loads and no project is known yet, the project
  // sections are reserved in place with placeholder rows, so the menu does not
  // jump when the project arrives. The count is a best guess: with no project,
  // documents follow the account-wide permissions, quotes & invoices skips the
  // check on the project's company admin, and hidden sections are known only
  // for a user with a single company. Once the project arrives, those rows can
  // still appear or go.
  const projectRowsPending = projectsLoading && !selectedProjectId;
  const projectRows = (sections: (projectId: string) => NavItem[]): NavEntry[] =>
    selectedProjectId
      ? sections(selectedProjectId).filter(visible)
      : projectRowsPending
        ? sections("").filter(visible).map((item) => ({ ...item, pending: true }))
        : [];
  const siteNav: NavEntry[] = [
    ...[{ key: "dashboard", href: "/dashboard", icon: Home }].filter(visible),
    ...projectRows(dailySections),
    ...[{ key: "bibliotheque", href: "/bibliotheque", icon: Library }].filter(visible),
    ...projectRows(toolSections),
    ...[{ key: "inventory", href: "/inventory", icon: Wrench }].filter(visible),
  ];
  // "Các công ty" ("Công ty" with a single company): the company-wide pages.
  const billingVisible = canViewBilling && !hiddenAreas.has("billing");
  const companyCount = new Set((user?.companies ?? []).map((c) => c.id)).size;

  // Project settings (credit, invoice prefix, members…) leave the menu and sit
  // beside the site's name, still one click away (L19), for those who may
  // edit the project (the settings page's own gate).
  const projectSettingsHref =
    selectedProjectId && canSeeDocuments && !hiddenOnProject.has("projectSettings")
      ? `/projects/${selectedProjectId}/settings`
      : null;

  const settingsItem = { key: "settings", href: "/settings", icon: Settings };

  const selectedCover =
    (selectedProject as { cover?: string })?.cover ??
    (selectedProject ? coverFor(selectedProject.id) : COVER_GRADIENTS[0]);
  const selectedPhase = (selectedProject as { phase?: string })?.phase ?? "";
  const selectedProgress =
    typeof (selectedProject as { progress?: number })?.progress === "number"
      ? (selectedProject as { progress?: number }).progress!
      : 0;
  const selectedName = selectedProject ? projectDisplayName(selectedProject) : "";
  // A long address-like name is drawn street first, the rest lighter under it.
  const selectedNameLines = projectNameLines(selectedName);
  const selectedPhaseLine =
    selectedProject && (selectedPhase || selectedProgress > 0)
      ? `${selectedPhase || "—"}${selectedProgress > 0 ? ` · ${formatShare(locale, selectedProgress * 100)}` : ""}`
      : "";
  // The switcher's name holds the text it shows (the project, then its phase
  // line) before the action, so speech input can say what is on screen (L0-14 f).
  const switcherLabel = selectedProject
    ? [selectedName, selectedPhaseLine, tProjects("selectProject")].filter(Boolean).join(", ")
    : tProjects("selectProject");

  // Switching the active project. If we're currently on a project-scoped
  // route (planning/labor/invoices), keep the same section but swap the id
  // (an analysis or expense page goes to that list) — otherwise just update
  // context and stay where we are.
  const handleSwitchProject = (projectId: string) => {
    const switchPath = projectSwitchPath(pathWithoutLocale, projectId);
    if (!switchPath) {
      selectProject(projectId);
      return;
    }
    // B11: a form with unsaved input on screen asks first (S3-WEB-13).
    requestLeave(() => {
      selectProject(projectId);
      router.push(switchPath);
    });
  };

  // Removed from their only company (or not in one yet): every section below
  // would bounce back to /onboarding, so none is offered until they join one.
  const withoutWorkspace = isWithoutWorkspace(user, projects.length);
  const siteItems: NavEntry[] = withoutWorkspace ? [] : siteNav;
  const companyItems: NavItem[] = withoutWorkspace
    ? []
    : [{ key: "projects", href: "/projects", icon: FolderOpen }].filter(visible);
  // Hoàn tiền is its own item of the company group (L18), under the billing
  // group's gate; the group keeps the three documents.
  const showBilling = !withoutWorkspace && billingVisible;
  const refundableItem: NavItem = {
    key: "refundableInvoices",
    href: "/billing/refundable-invoices",
    icon: BadgeEuro,
    label: tBilling("refundableInvoices"),
  };
  const hasNav = siteItems.length > 0 || companyItems.length > 0 || showBilling;

  // Consecutive placeholder rows share one busy wrapper.
  const siteSegments: (NavEntry | NavEntry[])[] = [];
  for (const entry of siteItems) {
    const last = siteSegments[siteSegments.length - 1];
    if (entry.pending && Array.isArray(last)) last.push(entry);
    else siteSegments.push(entry.pending ? [entry] : entry);
  }

  const isActiveItem = (item: NavItem) =>
    item.key === "projects"
      ? pathWithoutLocale === item.href || /^\/projects\/[^/]+$/.test(pathWithoutLocale)
      : item.key === "media" && selectedProjectId
        ? isMediaPath(pathWithoutLocale, selectedProjectId)
        : pathWithoutLocale === item.href || pathWithoutLocale.startsWith(item.href + "/");

  // The active item is always in view (J3-034): on load and after each page
  // change the list scrolls it clear of the edge and of the pinned Cài đặt.
  const listRef = useRef<HTMLDivElement>(null);
  const siteRowCount = siteItems.length;
  useEffect(() => {
    const active = listRef.current?.querySelector<HTMLElement>(".nav-link.active");
    active?.scrollIntoView?.({ block: "nearest" });
  }, [pathWithoutLocale, siteRowCount]);

  // Onboarding (no company yet): every link would bounce straight back; sign-out and
  // language stay in the top bar.
  if (isOnboardingPath(pathWithoutLocale)) return null;

  const renderLink = (item: NavItem) => {
    const isActive = isActiveItem(item);
    const Icon = item.icon;
    return (
      <Link prefetch={false}
        key={item.key}
        href={item.href}
        aria-current={isActive ? "page" : undefined}
        className={cn("nav-link", isActive && "active")}
      >
        <span className="nav-icon flex w-5 items-center justify-center">
          <Icon size={16} />
        </span>
        <span className="font-medium">{item.label ?? t(item.key)}</span>
      </Link>
    );
  };
  const settingsActive = projectSettingsHref !== null && isActiveItem({ key: "projectSettings", href: projectSettingsHref, icon: SlidersHorizontal });
  const groupHeading = "px-3 pb-1 pt-3 text-step-1 font-semibold text-[var(--muted)]";

  return (
    <aside
      className="hidden w-[248px] border-r lg:flex lg:flex-col"
      style={{ background: "var(--paper)", borderColor: "var(--line)" }}
    >
      {/* Brand — links back to the dashboard (home) */}
      {/* Nav links opt out of speculative prefetch: every page view would
          otherwise fire ~14 concurrent RSC renders of authenticated routes,
          which the edge rejects (503 on Sec-Purpose: prefetch bursts). */}
      <Link prefetch={false}
        href="/dashboard"
        aria-label={t("homeLink")}
        className="flex items-center gap-3 px-5 py-5"
      >
        <FolioLogo />
        <div className="leading-tight">
          <div className="font-display text-[18px] font-semibold tracking-tight">Folio</div>
        </div>
      </Link>

      <div className="px-3">
        <div className="ink-divider mb-3" />
      </div>

      {/* Project switcher pill (a placeholder of the same size while the list loads) */}
      {projectsLoading && projects.length === 0 && hasNav && (
        <div className="mb-3 px-3" aria-hidden="true" data-testid="sidebar-project-switcher-loading">
          <div className="card-paper-surface flex w-full items-center gap-2 py-3 pl-2.5 pr-2" style={{ borderRadius: 12 }}>
            <div className="h-5 w-5 flex-shrink-0 rounded-[6px]" style={{ background: "var(--paper-2)" }} />
            <div className="h-[12px] flex-1 animate-pulse rounded" style={{ background: "var(--paper-2)" }} />
          </div>
        </div>
      )}
      {projects.length > 0 && (
        // The row lines up with the nav rows under it (px-3), and the name gets
        // every pixel the tile, the chevron and the settings button can spare:
        // at 248 px a site named after its address used to wrap into six
        // three-letter lines.
        <div className="mb-3 flex items-stretch px-3">
          {/* Opening the switcher re-reads the list: a project assigned or created elsewhere
              since the page loaded is offered (unchanged lists cost no re-render). */}
          <DropdownMenu
            onOpenChange={(open) => {
              if (open) void refetchProjects?.({ silent: true });
            }}
          >
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label={switcherLabel}
                className="card-paper-surface flex w-full min-w-0 flex-1 items-start gap-2 py-3 pl-2.5 pr-2 text-left transition-colors hover:border-[var(--line-2)] focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)]"
                style={{ borderRadius: 12, cursor: "pointer" }}
              >
                {/* The tile and the chevron are as tall as the name's first line
                    and sit on it, so a name of one line or of five reads the
                    same way: tile, name, chevron, the rest hanging under the name. */}
                <div
                  className="h-5 w-5 flex-shrink-0 rounded-[6px]"
                  style={{ background: selectedCover }}
                />
                <div className="min-w-0 flex-1">
                  <div
                    className="break-words text-balance text-[13px] font-medium leading-5"
                    title={selectedProject ? selectedName : undefined}
                  >
                    {!selectedProject ? (
                      tProjects("selectProject")
                    ) : selectedNameLines.tail ? (
                      <>
                        <span className="block">{selectedNameLines.head}</span>{" "}
                        <span
                          className="mt-px block text-[12px] font-normal leading-[17px]"
                          style={{ color: "var(--ink-2)" }}
                        >
                          {selectedNameLines.tail}
                        </span>
                      </>
                    ) : (
                      selectedName
                    )}
                  </div>
                  {/* The space keeps the name and the phase line two words for
                      tools that read the text without layout; between blocks it
                      draws nothing. */}
                  {selectedPhaseLine && (
                    <>
                      {" "}
                      <div className="num mt-0.5 text-[11px] leading-4" style={{ color: "var(--muted)" }}>
                        {selectedPhaseLine}
                      </div>
                    </>
                  )}
                </div>
                <span className="flex h-5 flex-shrink-0 items-center" style={{ color: "var(--muted)" }}>
                  <ChevronDown size={14} aria-hidden="true" />
                </span>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-[300px]">
              <div className="label-cap px-2 pb-1 pt-2">{tProjects("title")}</div>
              {/* Grouped by company with a search box when the sites span two
                  companies or more (L25, J3-007); names wrap, never cut. */}
              <ProjectSwitcherList
                projects={projects}
                companies={user?.companies}
                selectedProjectId={selectedProjectId}
                onSelect={handleSwitchProject}
                autoFocusSearch
                renderLeading={(p) => (
                  <div
                    className="h-7 w-7 flex-shrink-0 rounded-md"
                    style={{ background: (p as { cover?: string }).cover ?? coverFor(p.id) }}
                  />
                )}
              />
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => requestLeave(() => router.push("/projects"))}>
                <FolderOpen size={14} />
                {tProjects("title")}
              </DropdownMenuItem>
              {canShowNewProject && (
                <DropdownMenuItem onSelect={() => requestLeave(() => router.push("/projects?new=1"))}>
                  <Plus size={14} />
                  {tProjects("newProject")}
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      )}

      {/* Navigation: two groups, "Công trình này" and "Các công ty" (L14).
          The links scroll inside the list; Settings is pinned under it, so a
          long list (billing group open, 900 px screen) no longer pushes it
          past the bottom edge (D1-030). min-h-0 lets the flex children shrink
          below their content and scroll. */}
      <nav className="flex min-h-0 flex-1 flex-col">
        <div ref={listRef} className="min-h-0 flex-1 space-y-0.5 px-3 scroll-area" data-testid="sidebar-nav-list">
          {siteItems.length > 0 && (
            <div
              role="group"
              aria-labelledby={selectedProjectId || projectRowsPending ? "sidebar-group-site" : undefined}
              data-testid="sidebar-group-site"
              className="space-y-0.5"
            >
              {/* Without a site there is no "this site" to name. */}
              {(selectedProjectId || projectRowsPending) && (
                <div className="relative">
                  <h2 id="sidebar-group-site" className={groupHeading}>
                    {tGroups("site")}
                  </h2>
                  {/* Project settings, one click (L19): on the "this site" heading, so the
                      switcher card above keeps the full width of the sidebar for the name. */}
                  {projectSettingsHref && (
                    <Link prefetch={false}
                      href={projectSettingsHref}
                      aria-label={tTopbar("projectSettingsTitle")}
                      title={tTopbar("projectSettingsTitle")}
                      aria-current={settingsActive ? "page" : undefined}
                      data-testid="sidebar-project-settings"
                      className="absolute right-1 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md transition-colors hover:bg-[var(--paper-2)] focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)]"
                      style={settingsActive ? { background: "var(--ink)", color: "var(--accent)" } : { color: "var(--ink-2)" }}
                    >
                      <SlidersHorizontal size={15} aria-hidden="true" />
                    </Link>
                  )}
                </div>
              )}
              {siteSegments.map((segment, i) =>
                Array.isArray(segment) ? (
                  <div key={`pending-${i}`} aria-busy="true" data-testid="sidebar-project-nav-loading">
                    {segment.map((entry) => (
                      <div key={entry.key} className="nav-link" aria-hidden="true" style={{ cursor: "default" }}>
                        <span className="nav-icon flex w-5 items-center justify-center">
                          <span className="h-4 w-4 rounded" style={{ background: "var(--paper-2)" }} />
                        </span>
                        <span
                          className="h-[12px] flex-1 animate-pulse rounded"
                          style={{ background: "var(--paper-2)", maxWidth: 120 }}
                        />
                      </div>
                    ))}
                  </div>
                ) : (
                  renderLink(segment)
                )
              )}
            </div>
          )}

          {(companyItems.length > 0 || showBilling) && (
            <div
              role="group"
              aria-labelledby="sidebar-group-company"
              data-testid="sidebar-group-company"
              className="space-y-0.5"
            >
              <h2 id="sidebar-group-company" className={groupHeading}>
                {companyCount > 1 ? tGroups("companies") : tGroups("company")}
              </h2>
              {companyItems.map(renderLink)}
              {/* Billing group: quotes, invoices, templates. Only for users who
                  can access billing (company admins / superadmin). */}
              {showBilling && <SidebarBillingGroup pathWithoutLocale={pathWithoutLocale} />}
              {showBilling && renderLink(refundableItem)}
            </div>
          )}
        </div>

        {/* Settings — always last, pinned below the scrolling list */}
        <div className="px-3 pb-3 pt-0.5" data-testid="sidebar-settings-pinned">
          {renderLink(settingsItem)}
        </div>
      </nav>
    </aside>
  );
}
