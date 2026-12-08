"use client";

import { useLocale, useTranslations } from "next-intl";
import { usePathname } from "next/navigation";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";
import { useAuth } from "@/context/AuthContext";
import { useProject } from "@/context/ProjectContext";
import { can } from "@/lib/auth/permissions";
import { hiddenProjectSections } from "@/lib/companies/hidden-sections";
import { mediaTabHref, visibleMediaTabs } from "@/lib/navigation/media-tabs";

/**
 * The tab row of "Ảnh & tài liệu" (L16) at the top of the Tài liệu, Ảnh and
 * Phân tích pages: links, one per page, in the owner's order (B14), the
 * current one marked. The tabs a caller may not open are not drawn, with the
 * same gates as the menu. One tab alone draws no row.
 */
export function MediaTabs({ projectId }: { projectId: string }) {
  const t = useTranslations("navigation");
  const tMedia = useTranslations("mediaTabs");
  const locale = useLocale();
  const pathname = usePathname();
  const { user } = useAuth();
  const { projects, selectedProject } = useProject();
  const project = projects.find((p) => p.id === projectId) ?? (selectedProject?.id === projectId ? selectedProject : null);
  const tabs = visibleMediaTabs({
    canUpdateProject: can("project:update", user?.permissions, project?.my_permissions),
    hidden: hiddenProjectSections(user?.companies, project?.company_id),
  });
  const path = pathname.replace(new RegExp(`^/${locale}`), "") || "/";
  if (tabs.length < 2) return null;
  return (
    <nav aria-label={tMedia("title")} className="mb-4 flex gap-1 border-b" style={{ borderColor: "var(--line)" }} data-testid="media-tabs">
      {tabs.map((tab) => {
        const href = mediaTabHref(projectId, tab);
        const active = path === href || path.startsWith(href + "/");
        return (
          <Link
            prefetch={false}
            key={tab}
            href={href}
            aria-current={active ? "page" : undefined}
            data-testid={`media-tab-${tab}`}
            className={cn(
              "-mb-px inline-flex min-h-11 items-center border-b-2 px-3 text-step-3 font-medium transition-colors",
              active
                ? "border-[var(--ink)] text-[var(--ink)]"
                : "border-transparent text-[var(--muted)] hover:text-[var(--ink)]",
            )}
          >
            {t(tab)}
          </Link>
        );
      })}
    </nav>
  );
}
