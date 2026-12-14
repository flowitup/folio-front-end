"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Check, Search } from "lucide-react";
import { DropdownMenuItem, DropdownMenuLabel } from "@/components/ui/dropdown-menu";
import {
  projectDisplayName,
  projectNameLines,
  projectSecondaryLabel,
} from "@/lib/projects/project-display-name";
import {
  switcherGroups,
  type SwitcherCompany,
  type SwitcherProject,
} from "@/lib/projects/switcher-groups";

interface ProjectSwitcherListProps<P extends SwitcherProject> {
  projects: readonly P[];
  companies: readonly SwitcherCompany[] | undefined;
  selectedProjectId: string | null | undefined;
  onSelect: (projectId: string) => void;
  /** The tile drawn before each site's name (cover or initial). */
  renderLeading: (project: P, isActive: boolean) => ReactNode;
  /**
   * Put the cursor in the search box when the list opens. Off on a phone,
   * where it would open the keyboard over the list.
   */
  autoFocusSearch?: boolean;
}

/**
 * The rows of the site switcher, inside a DropdownMenuContent (L25, J3-007):
 * grouped by company with the company named once per group, and a search box
 * that folds accents, when the user's sites belong to two companies or more.
 * Names wrap instead of being cut.
 */
export function ProjectSwitcherList<P extends SwitcherProject>({
  projects,
  companies,
  selectedProjectId,
  onSelect,
  renderLeading,
  autoFocusSearch = false,
}: ProjectSwitcherListProps<P>) {
  const t = useTranslations("projectSwitcher");
  const [search, setSearch] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const { grouped, groups } = useMemo(
    () => switcherGroups(projects, companies, search),
    [projects, companies, search],
  );

  // The menu focuses its own content when it opens; the search box takes the
  // focus right after, so typing filters at once.
  useEffect(() => {
    if (!grouped || !autoFocusSearch) return;
    const id = window.setTimeout(() => inputRef.current?.focus(), 0);
    return () => window.clearTimeout(id);
  }, [grouped, autoFocusSearch]);

  const shown = groups.reduce((n, g) => n + g.projects.length, 0);

  return (
    <>
      {grouped && (
        <div className="px-1 pb-1 pt-1">
          <label className="relative block">
            <span className="sr-only">{t("searchLabel")}</span>
            <Search
              size={16}
              aria-hidden="true"
              className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2"
              style={{ color: "var(--muted)" }}
            />
            <input
              ref={inputRef}
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              // Letters go to the box, not to the menu's type-to-jump; the down
              // arrow moves to the first site; Escape still closes the menu.
              onKeyDown={(e) => {
                if (e.key === "Escape") return;
                e.stopPropagation();
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  e.currentTarget
                    .closest<HTMLElement>("[role='menu']")
                    ?.querySelector<HTMLElement>("[role='menuitem']")
                    ?.focus();
                }
              }}
              placeholder={t("searchPlaceholder")}
              autoComplete="off"
              data-testid="project-switcher-search"
              className="h-10 w-full rounded-[calc(8px/var(--zoom-here))] border pl-8 pr-2 text-step-3"
              style={{ borderColor: "var(--line-strong)", background: "var(--card-paper)", color: "var(--ink)" }}
            />
          </label>
        </div>
      )}
      {groups.map((group) =>
        group.projects.length === 0 ? null : (
          <div
            key={group.companyId ?? "other"}
            role="group"
            aria-label={grouped ? group.companyName ?? t("otherSites") : undefined}
            data-testid="project-switcher-group"
          >
            {grouped && (
              <DropdownMenuLabel className="pb-1 pt-2 text-step-1 font-semibold text-[var(--muted)]">
                {group.companyName ?? t("otherSites")}
              </DropdownMenuLabel>
            )}
            {group.projects.map((p) => {
              const isActive = p.id === selectedProjectId;
              const secondary = projectSecondaryLabel(p as { name: string; address?: string | null });
              // As on the trigger: a long address-like name is drawn street
              // first, the rest lighter under it (a row holds about 30 letters).
              const nameLines = projectNameLines(projectDisplayName(p), 30);
              return (
                <DropdownMenuItem
                  key={p.id}
                  onSelect={() => onSelect(p.id)}
                  className="flex items-center gap-3"
                  data-testid="project-switcher-item"
                >
                  {renderLeading(p, isActive)}
                  <div className="min-w-0 flex-1">
                    <div className="break-words text-balance text-[13px] font-medium leading-snug">
                      {nameLines.tail ? (
                        <>
                          <span className="block">{nameLines.head}</span>{" "}
                          <span
                            className="block text-[12px] font-normal leading-snug"
                            style={{ color: "var(--ink-2)" }}
                          >
                            {nameLines.tail}
                          </span>
                        </>
                      ) : (
                        nameLines.head
                      )}
                    </div>
                    {secondary && (
                      <div className="line-clamp-2 text-[11px] leading-snug" style={{ color: "var(--muted)" }}>
                        {secondary}
                      </div>
                    )}
                  </div>
                  {isActive && (
                    <Check size={14} className="flex-shrink-0" style={{ color: "var(--accent)" }} />
                  )}
                </DropdownMenuItem>
              );
            })}
          </div>
        ),
      )}
      {grouped && shown === 0 && (
        <div role="status" className="px-2 py-2 text-step-2" style={{ color: "var(--muted)" }}>
          {t("noMatch")}
        </div>
      )}
    </>
  );
}
