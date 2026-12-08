"use client";

import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { usePathname } from "next/navigation";
import {
  HardHat,
  StickyNote,
  Files,
  FileSearch,
  FileText,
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

interface MobileMoreSheetProps {
  open: boolean;
  onClose: () => void;
}

export function MobileMoreSheet({ open, onClose }: MobileMoreSheetProps) {
  const pathname = usePathname();
  const locale = useLocale();
  const t = useTranslations("navigation");
  const tBilling = useTranslations("sidebar.billing");
  const tTopbar = useTranslations("topbar");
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

  const allProjectItems: { key: string; href: string; icon: typeof HardHat; label?: string }[] = selectedProjectId
    ? [
        { key: "labor", href: `/projects/${selectedProjectId}/labor`, icon: HardHat },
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
        { key: "notes", href: `/projects/${selectedProjectId}/notes`, icon: StickyNote },
        ...(canSeeDocuments
          ? [{ key: "documents", href: `/projects/${selectedProjectId}/documents`, icon: Files }]
          : []),
        { key: "analyses", href: `/projects/${selectedProjectId}/analyses`, icon: FileSearch },
        { key: "photos", href: `/projects/${selectedProjectId}/photos`, icon: Images },
        // Same entry and gate as the desktop sidebar: those who may edit the project.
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
      ]
    : [];
  const projectItems = allProjectItems.filter((item) => !hiddenOnProject.has(item.key));

  // Company-wide pages, as in the desktop sidebar.
  // Library and inventory belong to a company: not offered before joining one.
  const companyItems = isWithoutWorkspace(user, projects.length) ? [] : [
    ...(hiddenAreas.has("library")
      ? []
      : [{ key: "bibliotheque", href: "/bibliotheque", icon: Library }]),
    ...(hiddenAreas.has("inventory")
      ? []
      : [{ key: "inventory", href: "/inventory", icon: Wrench }]),
  ];

  // Same entries and gate as the desktop sidebar's Billing group: company
  // admins only (anyone else is redirected away from /billing).
  const billingItems = canViewBilling && !hiddenAreas.has("billing")
    ? BILLING_NAV.map((item) => ({ ...item, label: tBilling(item.key) }))
    : [];

  const settingsItem = { key: "settings", href: "/settings", icon: Settings };

  const isActive = (href: string) =>
    pathWithoutLocale === href || pathWithoutLocale.startsWith(href + "/");

  if (!open) return null;

  return (
    <>
      <div
        className="fixed inset-0 z-[60] bg-black/40 lg:hidden"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        className="fixed inset-x-0 bottom-0 z-[70] rounded-t-2xl lg:hidden"
        style={{
          background: "var(--paper)",
          paddingBottom: "env(safe-area-inset-bottom, 0px)",
        }}
        role="dialog"
        aria-modal="true"
      >
        <div className="flex items-center justify-between px-5 pb-2 pt-4">
          <h2 className="text-[15px] font-semibold">{t("more")}</h2>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full"
            style={{ background: "var(--paper-2)" }}
            aria-label={t("close")}
          >
            <X size={16} />
          </button>
        </div>

        <nav className="px-3 pb-4">
          {projectItems.length > 0 && (
            <div className="mb-2">
              {projectItems.map((item) => {
                const Icon = item.icon;
                const active = isActive(item.href);
                return (
                  <Link prefetch={false}
                    key={item.key}
                    href={item.href}
                    onClick={onClose}
                    className={cn(
                      "flex items-center gap-3 rounded-xl px-4 py-3 text-[14px] font-medium transition-colors",
                      active
                        ? "bg-[var(--paper-2)] text-[var(--accent-ink)]"
                        : "text-[var(--ink)] active:bg-[var(--paper-2)]",
                    )}
                  >
                    <Icon size={18} strokeWidth={active ? 2.2 : 1.8} />
                    <span>{item.label ?? t(item.key)}</span>
                  </Link>
                );
              })}
            </div>
          )}

          {projectItems.length > 0 && (
            <div className="mx-4 my-1" style={{ borderTop: "1px solid var(--line)" }} />
          )}

          <div className="mb-2">
            {companyItems.map((item) => {
              const Icon = item.icon;
              const active = isActive(item.href);
              return (
                <Link prefetch={false}
                  key={item.key}
                  href={item.href}
                  onClick={onClose}
                  className={cn(
                    "flex items-center gap-3 rounded-xl px-4 py-3 text-[14px] font-medium transition-colors",
                    active
                      ? "bg-[var(--paper-2)] text-[var(--accent-ink)]"
                      : "text-[var(--ink)] active:bg-[var(--paper-2)]",
                  )}
                >
                  <Icon size={18} strokeWidth={active ? 2.2 : 1.8} />
                  <span>{t(item.key)}</span>
                </Link>
              );
            })}
          </div>

          {billingItems.length > 0 && (
          <div className="mb-2">
            <div className="mx-4 my-1" style={{ borderTop: "1px solid var(--line)" }} />
            <div
              className="px-4 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-wide"
              style={{ color: "var(--muted)" }}
            >
              {tBilling("title")}
            </div>
            {billingItems.map((item) => {
              const Icon = item.icon;
              const active = isActive(item.href);
              return (
                <Link prefetch={false}
                  key={item.key}
                  href={item.href}
                  onClick={onClose}
                  className={cn(
                    "flex items-center gap-3 rounded-xl px-4 py-3 text-[14px] font-medium transition-colors",
                    active
                      ? "bg-[var(--paper-2)] text-[var(--accent-ink)]"
                      : "text-[var(--ink)] active:bg-[var(--paper-2)]",
                  )}
                >
                  <Icon size={18} strokeWidth={active ? 2.2 : 1.8} />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </div>
          )}

          <div className="mx-4 my-1" style={{ borderTop: "1px solid var(--line)" }} />

          <Link prefetch={false}
            href={settingsItem.href}
            onClick={onClose}
            className={cn(
              "flex items-center gap-3 rounded-xl px-4 py-3 text-[14px] font-medium transition-colors",
              isActive(settingsItem.href)
                ? "bg-[var(--paper-2)] text-[var(--accent-ink)]"
                : "text-[var(--ink)] active:bg-[var(--paper-2)]",
            )}
          >
            <Settings size={18} strokeWidth={isActive(settingsItem.href) ? 2.2 : 1.8} />
            <span>{t("settings")}</span>
          </Link>
        </nav>
      </div>
    </>
  );
}
