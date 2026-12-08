"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { usePathname } from "next/navigation";
import {
  Home,
  HardHat,
  KanbanSquare,
  ReceiptEuro,
  Menu,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useProject } from "@/context/ProjectContext";
import { useAuth } from "@/context/AuthContext";
import { isOnboardingPath, isWithoutWorkspace } from "@/lib/auth/onboarding-gate";
import { MobileMoreSheet } from "@/components/layout/mobile-more-sheet";

export function MobileBottomNav() {
  const pathname = usePathname();
  const locale = useLocale();
  const t = useTranslations("navigation");
  const tBar = useTranslations("mobileNav");
  const { selectedProjectId, projects } = useProject();
  const { user } = useAuth();
  // No company yet (or removed from the only one): Overview would only bounce
  // back to /onboarding, so the bar keeps just "Menu".
  const withoutWorkspace = isWithoutWorkspace(user, projects.length);
  const pathWithoutLocale =
    pathname.replace(new RegExp(`^/${locale}`), "") || "/";
  const [moreOpen, setMoreOpen] = useState(false);

  // Web on a phone (L26): the app's five tabs, in its order: Tổng quan, Chi
  // phí, Nhân công, Kế hoạch, Menu. "Dự án" lives in the Menu sheet now.
  // The site tabs need a selected site, as before.
  const items = [
    ...(withoutWorkspace ? [] : [{ key: "dashboard", href: "/dashboard", icon: Home }]),
    ...(selectedProjectId
      ? [
          {
            key: "invoices",
            href: `/projects/${selectedProjectId}/invoices`,
            // Same glyph as the sidebar: lucide's plain Receipt draws a dollar sign.
            icon: ReceiptEuro,
          },
          { key: "labor", href: `/projects/${selectedProjectId}/labor`, icon: HardHat },
          {
            key: "planning",
            href: `/projects/${selectedProjectId}/planning`,
            icon: KanbanSquare,
          },
        ]
      : []),
  ];

  // Every page the sheet opens lights the Menu tab.
  const menuIsActive =
    pathWithoutLocale === "/projects" ||
    pathWithoutLocale.startsWith("/settings") ||
    pathWithoutLocale.startsWith("/billing") ||
    pathWithoutLocale.startsWith("/bibliotheque") ||
    pathWithoutLocale.startsWith("/inventory") ||
    (/^\/projects\/[^/]+(\/|$)/.test(pathWithoutLocale) &&
      !items.some(
        (item) =>
          pathWithoutLocale === item.href || pathWithoutLocale.startsWith(item.href + "/"),
      ));

  // Onboarding (no company yet): every destination would bounce straight back.
  if (isOnboardingPath(pathWithoutLocale)) return null;

  return (
    <>
      <nav
        className="fixed inset-x-0 bottom-0 z-50 border-t lg:hidden"
        style={{
          background: "var(--paper)",
          borderColor: "var(--line)",
          paddingBottom: "env(safe-area-inset-bottom, 0px)",
        }}
      >
        <div className="flex items-stretch justify-around gap-1 px-2 py-1">
          {items.map((item) => {
            const Icon = item.icon;
            const isActive =
              pathWithoutLocale === item.href ||
              pathWithoutLocale.startsWith(item.href + "/");

            return (
              <Link prefetch={false}
                key={item.key}
                href={item.href}
                data-testid={`mobile-nav-${item.key}`}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "flex min-h-[48px] min-w-[48px] flex-1 flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-1 text-step-1 font-medium transition-colors",
                  isActive
                    ? "text-[var(--accent-ink)]"
                    : "text-[var(--muted)] active:text-[var(--ink)]",
                )}
              >
                <Icon size={20} strokeWidth={isActive ? 2.2 : 1.8} />
                <span>{t(item.key)}</span>
              </Link>
            );
          })}

          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            aria-haspopup="dialog"
            aria-expanded={moreOpen}
            data-testid="mobile-nav-menu"
            className={cn(
              "flex min-h-[48px] min-w-[48px] flex-1 flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-1 text-step-1 font-medium transition-colors",
              menuIsActive
                ? "text-[var(--accent-ink)]"
                : "text-[var(--muted)] active:text-[var(--ink)]",
            )}
          >
            <Menu size={20} strokeWidth={menuIsActive ? 2.2 : 1.8} />
            <span>{tBar("menu")}</span>
          </button>
        </div>
      </nav>

      <MobileMoreSheet open={moreOpen} onClose={() => setMoreOpen(false)} />
    </>
  );
}
