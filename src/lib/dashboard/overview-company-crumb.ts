/**
 * What the Topbar breadcrumb names on Tổng quan. The overview keeps its
 * "Dự án / Công ty" switch in its own state, so the shared Topbar used to name
 * the selected project even while the page added up a whole company
 * ("Nhà 5 – Vitry › Tổng quan" over company figures, D1-013).
 *
 * The dashboard page publishes the company's name while it shows the company
 * view and clears it when it shows a project or unmounts. null = no company
 * view; a string (possibly empty, name unknown) = the company view is shown.
 *
 * The company's personal-money list (/billing/personal-expenses, S5-WEB-2)
 * publishes its company the same way: a company page, never a site's.
 */

import { useSyncExternalStore } from "react";

let companyCrumb: string | null = null;
const listeners = new Set<() => void>();

export function setOverviewCompanyCrumb(name: string | null): void {
  if (name === companyCrumb) return;
  companyCrumb = name;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The company Tổng quan shows (null while it shows a project or is not open). */
export function useOverviewCompanyCrumb(): string | null {
  return useSyncExternalStore(
    subscribe,
    () => companyCrumb,
    () => null
  );
}
