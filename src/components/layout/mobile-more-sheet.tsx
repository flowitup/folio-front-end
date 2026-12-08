"use client";

import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { usePathname } from "next/navigation";
import {
  StickyNote,
  FileText,
  FolderOpen,
  Calculator,
  Images,
  Library,
  Wrench,
  Settings,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useProject } from "@/context/ProjectContext";
import { useAuth } from "@/context/AuthContext";
import { isWithoutWorkspace } from "@/lib/auth/onboarding-gate";
import { can, isCompanyAdmin } from "@/lib/auth/permissions";
import { BILLING_NAV } from "@/components/layout/sidebar-billing-group";
import { hiddenCompanyAreas, hiddenProjectSections } from "@/lib/companies/hidden-sections";
import { isMediaPath, mediaEntryTab, mediaTabHref, visibleMediaTabs } from "@/lib/navigation/media-tabs";

interface MobileMoreSheetProps {
  open: boolean;
  onClose: () => void;
}

type SheetItem = { key: string; href: string; icon: typeof Images; label?: string };

// The Menu sheet of the web on a phone (L26): what the bottom bar does not
// hold, in the sidebar's groups and order (L14, B14). The bar holds Tổng quan,
// Chi phí, Nhân công and Kế hoạch; "Dự án" moved in here.
export function MobileMoreSheet({ open, onClose }: MobileMoreSheetProps) {
  const pathname = usePathname();
  const locale = useLocale();
  const t = useTranslations("navigation");
  const tBar = useTranslations("mobileNav");
  const tGroups = useTranslations("sidebar.groups");
  const tBilling = useTranslations("sidebar.billing");
  const tTopbar = useTranslations("topbar");
  const tMedia = useTranslations("mediaTabs");
  const { selectedProjectId, selectedProject, projects } = useProject();
  const { user } = useAuth();
  // Mirror of the desktop sidebar gate: documents need effective
  // project:update, so members never get the entry point.
  const canSeeDocuments = can(
    "project:update",
    user?.permissions,
    selectedProject?.my_permissions
  );
  // Client-side twin of hasBillingAccess() (the desktop sidebar's gate): the
  // project's quotes & invoices open /billing pages, which are company-admin only.
  const canViewBilling = isCompanyAdmin(user?.companies, null, user?.permissions);
  const pathWithoutLocale =
    pathname.replace(new RegExp(`^/${locale}`), "") || "/";
  // Sections a company turned off, as in the desktop sidebar.
  const hiddenAreas = hiddenCompanyAreas(user?.companies);
  const hiddenOnProject = hiddenProjectSections(user?.companies, selectedProject?.company_id);
  const projectBillingVisible =
    canViewBilling &&
    !hiddenOnProject.has("billing") &&
    (!selectedProject?.company_id ||
      isCompanyAdmin(user?.companies, selectedProject.company_id, user?.permissions));
  // Library and inventory belong to a company: not offered before joining one.
  const withoutWorkspace = isWithoutWorkspace(user, projects.length);
  const mediaEntry = mediaEntryTab(
    visibleMediaTabs({ canUpdateProject: canSeeDocuments, hidden: hiddenOnProject }),
  );
  const libraryItems: SheetItem[] =
    withoutWorkspace || hiddenAreas.has("library")
      ? []
      : [{ key: "bibliotheque", href: "/bibliotheque", icon: Library }];
  const inventoryItems: SheetItem[] =
    withoutWorkspace || hiddenAreas.has("inventory")
      ? []
      : [{ key: "inventory", href: "/inventory", icon: Wrench }];

  // "Công trình này": the site tools in the owner's order (B14), as in the
  // sidebar, without the four the bar holds. The library and the equipment
  // store are company-wide pages, so they show with or without a site.
  const siteItems: SheetItem[] = selectedProjectId
    ? [
        ...(projectBillingVisible
          ? [
              {
                key: "quotesInvoices",
                href: `/projects/${selectedProjectId}/billing`,
                // As in the desktop sidebar: not Chi phí's euro receipt.
                icon: FileText,
              },
            ]
          : []),
        { key: "chiffrage", href: `/projects/${selectedProjectId}/chiffrage`, icon: Calculator },
        ...libraryItems,
        { key: "notes", href: `/projects/${selectedProjectId}/notes`, icon: StickyNote },
        // "Ảnh & tài liệu" (L16), as in the sidebar: one row, opens on Ảnh.
        ...(mediaEntry
          ? [
              {
                key: "media",
                href: mediaTabHref(selectedProjectId, mediaEntry),
                icon: Images,
                label: tMedia("title"),
              },
            ]
          : []),
        ...inventoryItems,
        // Same entry and gate as the desktop sidebar's settings button: those
        // who may edit the project.
        ...(canSeeDocuments
          ? [
              {
                key: "projectSettings",
                href: `/projects/${selectedProjectId}/settings`,
                icon: SlidersHorizontal,
                label: tTopbar("projectSettingsTitle"),
              },
            ]
          : []),
      ].filter((item) => !hiddenOnProject.has(item.key))
    : [...libraryItems, ...inventoryItems];

  // "Công ty" / "Các công ty": the site list, then the billing pages (company
  // admins only, as in the sidebar; anyone else is redirected from /billing).
  const companyItems: SheetItem[] = withoutWorkspace
    ? []
    : [{ key: "projects", href: "/projects", icon: FolderOpen }];
  // The three documents under their heading, then Hoàn tiền as its own row
  // (L18), as in the sidebar.
  const billingItems: SheetItem[] =
    canViewBilling && !hiddenAreas.has("billing")
      ? BILLING_NAV.map((item) => ({ ...item, label: tBilling(item.key) }))
      : [];
  const billingDocs = billingItems.filter((item) => item.key !== "refundableInvoices");
  const refundableItems = billingItems.filter((item) => item.key === "refundableInvoices");
  const companyCount = new Set((user?.companies ?? []).map((c) => c.id)).size;

  const isActive = (href: string, key?: string) =>
    href === "/projects"
      ? pathWithoutLocale === href
      : key === "media" && selectedProjectId
        ? isMediaPath(pathWithoutLocale, selectedProjectId)
        : pathWithoutLocale === href || pathWithoutLocale.startsWith(href + "/");

  if (!open) return null;

  const heading = "px-4 pb-1 pt-3 text-step-1 font-semibold text-[var(--muted)]";
  const divider = <div className="mx-4 my-1" style={{ borderTop: "1px solid var(--line)" }} />;
  const renderItem = (item: SheetItem) => {
    const Icon = item.icon;
    const active = isActive(item.href, item.key);
    return (
      <Link prefetch={false}
        key={item.key}
        href={item.href}
        onClick={onClose}
        aria-current={active ? "page" : undefined}
        className={cn(
          "flex min-h-[48px] items-center gap-3 rounded-xl px-4 py-3 text-step-3 font-medium transition-colors",
          active
            ? "bg-[var(--paper-2)] text-[var(--accent-ink)]"
            : "text-[var(--ink)] active:bg-[var(--paper-2)]",
        )}
      >
        <Icon size={18} strokeWidth={active ? 2.2 : 1.8} />
        <span>{item.label ?? t(item.key)}</span>
      </Link>
    );
  };

  return (
    <>
      <div
        className="fixed inset-0 z-[60] bg-black/40 lg:hidden"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        className="fixed inset-x-0 bottom-0 z-[70] flex max-h-[85dvh] flex-col rounded-t-2xl lg:hidden"
        style={{
          background: "var(--paper)",
          paddingBottom: "env(safe-area-inset-bottom, 0px)",
        }}
        role="dialog"
        aria-modal="true"
        aria-labelledby="mobile-menu-sheet-title"
        data-testid="mobile-menu-sheet"
      >
        <div className="flex items-center justify-between px-5 pb-1 pt-3">
          <h2 id="mobile-menu-sheet-title" className="text-step-4 font-semibold">
            {tBar("menu")}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="flex h-11 w-11 items-center justify-center rounded-full"
            style={{ background: "var(--paper-2)" }}
            aria-label={t("close")}
          >
            <X size={18} />
          </button>
        </div>

        <nav className="min-h-0 overflow-y-auto px-3 pb-4">
          {siteItems.length > 0 && (
            <div role="group" aria-labelledby={selectedProjectId ? "mobile-menu-group-site" : undefined} data-testid="mobile-menu-group-site">
              {/* Without a site there is no "this site" to name (as the sidebar). */}
              {selectedProjectId && (
                <h3 id="mobile-menu-group-site" className={heading}>
                  {tGroups("site")}
                </h3>
              )}
              {siteItems.map(renderItem)}
            </div>
          )}

          {(companyItems.length > 0 || billingItems.length > 0) && (
            <>
              {siteItems.length > 0 && divider}
              <div role="group" aria-labelledby="mobile-menu-group-company" data-testid="mobile-menu-group-company">
                <h3 id="mobile-menu-group-company" className={heading}>
                  {companyCount > 1 ? tGroups("companies") : tGroups("company")}
                </h3>
                {companyItems.map(renderItem)}
                {billingDocs.length > 0 && (
                  <>
                    <div className={cn(heading, "pt-2")}>{tBilling("title")}</div>
                    {billingDocs.map(renderItem)}
                  </>
                )}
                {refundableItems.map(renderItem)}
              </div>
            </>
          )}

          {divider}

          {renderItem({ key: "settings", href: "/settings", icon: Settings })}
        </nav>
      </div>
    </>
  );
}
