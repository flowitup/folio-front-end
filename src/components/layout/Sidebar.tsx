"use client";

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
  Check,
  Plus,
  StickyNote,
  Files,
  Library,
  Wrench,
  FileSearch,
  FileText,
  ReceiptEuro,
  Images,
  SlidersHorizontal,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/context/AuthContext";
import { useProject } from "@/context/ProjectContext";
import { projectSwitchPath } from "@/lib/projects/project-switch-path";
import { projectDisplayName, projectSecondaryLabel } from "@/lib/projects/project-display-name";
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
import { hiddenCompanyAreas, hiddenProjectSections } from "@/lib/companies/hidden-sections";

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
  const projectSections = (projectId: string): NavItem[] => [
    { key: "planning", href: `/projects/${projectId}/planning`, icon: KanbanSquare },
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
    { key: "notes", href: `/projects/${projectId}/notes`, icon: StickyNote },
    ...(canSeeDocuments
      ? [{ key: "documents", href: `/projects/${projectId}/documents`, icon: Files }]
      : []),
    { key: "analyses", href: `/projects/${projectId}/analyses`, icon: FileSearch },
    { key: "photos", href: `/projects/${projectId}/photos`, icon: Images },
    // Credit, invoice prefix, members…: one click from anywhere for
    // those who may edit the project (the settings page's own gate).
    ...(canSeeDocuments
      ? [
          {
            key: "projectSettings",
            href: `/projects/${projectId}/settings`,
            icon: SlidersHorizontal,
            label: tTopbar("projectSettingsTitle"),
          },
        ]
      : []),
  ];
  const allProjectNav: NavItem[] = [
    { key: "dashboard", href: "/dashboard", icon: Home },
    { key: "projects", href: "/projects", icon: FolderOpen },
    { key: "bibliotheque", href: "/bibliotheque", icon: Library },
    { key: "inventory", href: "/inventory", icon: Wrench },
    ...(selectedProjectId ? projectSections(selectedProjectId) : []),
  ];

  const NAV_SECTION: Record<string, string> = {
    bibliotheque: "library",
    inventory: "inventory",
  };
  const projectNav = allProjectNav.filter((item) => {
    const area = NAV_SECTION[item.key];
    if (area) return !hiddenAreas.has(area);
    return !hiddenOnProject.has(item.key);
  });
  // While the project list loads and no project is known yet, the project
  // sections are reserved with placeholder rows so the menu does not jump from
  // 6 to 16 items when the project arrives. The count is a best guess: with no
  // project, documents and project settings follow the account-wide
  // permissions, quotes & invoices skips the check on the project's company
  // admin, and hidden sections are known only for a user with a single company.
  // Once the project arrives, those rows can still appear or go.
  const pendingProjectRows =
    projectsLoading && !selectedProjectId
      ? projectSections("").filter((item) => !hiddenOnProject.has(item.key)).length
      : 0;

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
    selectProject(projectId);
    const switchPath = projectSwitchPath(pathWithoutLocale, projectId);
    if (switchPath) {
      router.push(switchPath);
    }
  };

  // Removed from their only company (or not in one yet): every section below
  // would bounce back to /onboarding, so none is offered until they join one.
  const navItems = isWithoutWorkspace(user, projects.length) ? [] : projectNav;

  // Onboarding (no company yet): every link would bounce straight back; sign-out and
  // language stay in the top bar.
  if (isOnboardingPath(pathWithoutLocale)) return null;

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
      {projectsLoading && projects.length === 0 && navItems.length > 0 && (
        <div className="mb-3 px-4" aria-hidden="true" data-testid="sidebar-project-switcher-loading">
          <div className="card-paper-surface flex w-full items-center gap-3 px-3 py-2.5" style={{ borderRadius: 12 }}>
            <div className="h-8 w-8 flex-shrink-0 rounded-md" style={{ background: "var(--paper-2)" }} />
            <div className="h-[12px] flex-1 animate-pulse rounded" style={{ background: "var(--paper-2)" }} />
          </div>
        </div>
      )}
      {projects.length > 0 && (
        <div className="mb-3 px-4">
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
                className="card-paper-surface flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors hover:border-[#c9bfa9] focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)]"
                style={{ borderRadius: 12, cursor: "pointer" }}
              >
                <div
                  className="h-8 w-8 flex-shrink-0 rounded-md"
                  style={{ background: selectedCover }}
                />
                <div className="min-w-0 flex-1">
                  <div
                    className="line-clamp-2 text-[13px] font-medium leading-snug"
                    title={selectedProject ? selectedName : undefined}
                  >
                    {selectedProject ? selectedName : tProjects("selectProject")}
                  </div>
                  {/* The space keeps the name and the phase line two words for
                      tools that read the text without layout; between blocks it
                      draws nothing. */}
                  {selectedPhaseLine && (
                    <>
                      {" "}
                      <div className="num text-[11px]" style={{ color: "var(--muted)" }}>
                        {selectedPhaseLine}
                      </div>
                    </>
                  )}
                </div>
                <ChevronDown size={14} className="flex-shrink-0" style={{ color: "var(--muted)" }} />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-[260px]">
              <div className="label-cap px-2 pb-1 pt-2">{tProjects("title")}</div>
              {projects.map((p) => {
                const isActive = p.id === selectedProjectId;
                const cover = (p as { cover?: string }).cover ?? coverFor(p.id);
                return (
                  <DropdownMenuItem
                    key={p.id}
                    onSelect={() => handleSwitchProject(p.id)}
                    className="flex items-center gap-3"
                  >
                    <div
                      className="h-7 w-7 flex-shrink-0 rounded-md"
                      style={{ background: cover }}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13px] font-medium">{projectDisplayName(p)}</div>
                      {projectSecondaryLabel(p) && (
                        <div className="truncate text-[11px]" style={{ color: "var(--muted)" }}>
                          {projectSecondaryLabel(p)}
                        </div>
                      )}
                    </div>
                    {isActive && (
                      <Check
                        size={14}
                        className="flex-shrink-0"
                        style={{ color: "var(--accent)" }}
                      />
                    )}
                  </DropdownMenuItem>
                );
              })}
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => router.push("/projects")}>
                <FolderOpen size={14} />
                {tProjects("title")}
              </DropdownMenuItem>
              {canShowNewProject && (
                <DropdownMenuItem onSelect={() => router.push("/projects?new=1")}>
                  <Plus size={14} />
                  {tProjects("newProject")}
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      )}

      {/* Navigation: the links scroll inside the list; Settings is pinned
          under it, so a long list (billing group open, 900 px screen) no
          longer pushes it past the bottom edge (D1-030). min-h-0 lets the
          flex children shrink below their content and scroll. */}
      <nav className="flex min-h-0 flex-1 flex-col">
        <div className="min-h-0 flex-1 space-y-0.5 px-3 scroll-area" data-testid="sidebar-nav-list">
          {navItems.map((item) => {
            const isActive =
              item.key === "projects"
                ? pathWithoutLocale === item.href ||
                  /^\/projects\/[^/]+$/.test(pathWithoutLocale)
                : pathWithoutLocale === item.href ||
                  pathWithoutLocale.startsWith(item.href + "/");
            const Icon = item.icon;
            return (
              <Link prefetch={false}
                key={item.key}
                href={item.href}
                className={cn("nav-link", isActive && "active")}
              >
                <span className="nav-icon flex w-5 items-center justify-center">
                  <Icon size={16} />
                </span>
                <span className="font-medium">{item.label ?? t(item.key)}</span>
              </Link>
            );
          })}

          {navItems.length > 0 && pendingProjectRows > 0 && (
            <div aria-busy="true" data-testid="sidebar-project-nav-loading">
              {Array.from({ length: pendingProjectRows }, (_, i) => (
                <div key={i} className="nav-link" aria-hidden="true" style={{ cursor: "default" }}>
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
          )}

          {/* Billing group — after project-scoped nav, before Settings.
              Only rendered for users who can access billing (company admins / superadmin). */}
          {canViewBilling && !hiddenAreas.has("billing") && <SidebarBillingGroup pathWithoutLocale={pathWithoutLocale} />}
        </div>

        {/* Settings — always last, pinned below the scrolling list */}
        <div className="px-3 pb-3 pt-0.5" data-testid="sidebar-settings-pinned">
          {(() => {
            const item = settingsItem;
            const isActive =
              pathWithoutLocale === item.href ||
              pathWithoutLocale.startsWith(item.href + "/");
            const Icon = item.icon;
            return (
              <Link prefetch={false}
                key={item.key}
                href={item.href}
                className={cn("nav-link", isActive && "active")}
              >
                <span className="nav-icon flex w-5 items-center justify-center">
                  <Icon size={16} />
                </span>
                <span className="font-medium">{t(item.key)}</span>
              </Link>
            );
          })()}
        </div>
      </nav>
    </aside>
  );
}
