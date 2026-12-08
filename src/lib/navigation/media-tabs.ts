/**
 * "Ảnh & tài liệu" (L16): Tài liệu, Ảnh and Phân tích are one menu entry whose
 * page shows the three as tabs, in the owner's order (B14). Each tab keeps its
 * own route, rights and "hide section" key, so every old link still opens its
 * page. Same rules as the app's menu sheet (L31, `menu-order.ts` on mobile).
 */
export const MEDIA_TABS = ["documents", "photos", "analyses"] as const;

export type MediaTab = (typeof MEDIA_TABS)[number];

/** The entry opens on "Ảnh" when that tab is there, as on the phone. */
export const MEDIA_ENTRY_TAB: MediaTab = "photos";

export function isMediaTab(section: string): section is MediaTab {
  return (MEDIA_TABS as readonly string[]).includes(section);
}

/**
 * The tabs this caller sees: Tài liệu only with `project:update` (the gate of
 * the documents routes), and no tab the company hides. No tab, no entry.
 */
export function visibleMediaTabs({
  canUpdateProject,
  hidden,
}: {
  canUpdateProject: boolean;
  hidden: ReadonlySet<string>;
}): MediaTab[] {
  return MEDIA_TABS.filter((tab) => (tab !== "documents" || canUpdateProject) && !hidden.has(tab));
}

/** Where the entry opens: "Ảnh" when visible, else the first visible tab; null without one. */
export function mediaEntryTab(tabs: readonly MediaTab[]): MediaTab | null {
  if (tabs.includes(MEDIA_ENTRY_TAB)) return MEDIA_ENTRY_TAB;
  return tabs[0] ?? null;
}

/** The page of a tab. */
export function mediaTabHref(projectId: string, tab: MediaTab): string {
  return `/projects/${projectId}/${tab}`;
}

/** True on any page of the three tabs (an analysis's own page included). */
export function isMediaPath(pathWithoutLocale: string, projectId: string): boolean {
  return MEDIA_TABS.some((tab) => {
    const href = mediaTabHref(projectId, tab);
    return pathWithoutLocale === href || pathWithoutLocale.startsWith(href + "/");
  });
}
