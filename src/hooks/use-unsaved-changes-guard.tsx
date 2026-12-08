"use client";

/**
 * B11 (po.md §12, line 11, part 2): leaving a web form that holds typed,
 * unsaved input asks first, with WA's ConfirmDialog:
 * "Rời trang này?" · "Bạn có thay đổi chưa lưu. Nếu rời đi, các thay đổi sẽ
 * mất." · "Ở lại" / "Rời đi". Focus starts on "Ở lại".
 *
 * - An in-app link (sidebar, crumbs, any <a>): the click is held and asked.
 * - Code that navigates by itself (a form's back arrow, the site switcher)
 *   calls `requestLeave(go)`, which asks when a guarded form is on screen.
 * - Closing or reloading the tab: the browser's own prompt (beforeunload).
 * - The browser's Back and Forward (and a jump from its history menu): the
 *   Navigation API's `navigate` event fires before the browser moves; a
 *   same-document traversal is cancelled there and asked, so Next's router
 *   never sees it. "Rời đi" traverses to the same entry. Only traversals are
 *   touched: a push or a replace (Next's own moves) is never cancelled.
 *   Limits: without `window.navigation` Back leaves as it did before; the
 *   browser lets a page cancel its Back button only once per user action on
 *   the page (its rule against trapping), so a second Back without answering
 *   may leave; a Back to another document (the form opened by a full page load)
 *   cannot be cancelled, and the browser's own prompt (beforeunload) asks.
 * No question when nothing changed, or right after a save (`markSaved`).
 *
 *   const dirty = useDirtySnapshot(JSON.stringify({ name, items }));
 *   const guard = useUnsavedChangesGuard(dirty.isDirty);
 *   <form {...dirty.trackProps}>…</form>{guard.dialog}
 */

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

type Ask = (go: () => void) => boolean;

// The part of the Navigation API used here (no type package for it).
interface NavigateEventLike extends Event {
  readonly navigationType: "push" | "replace" | "reload" | "traverse";
  readonly destination: { readonly key: string; readonly url: string };
}
interface NavigationLike extends EventTarget {
  traverseTo(key: string): { committed?: Promise<unknown>; finished?: Promise<unknown> } | undefined;
}

function browserNavigation(): NavigationLike | undefined {
  return (window as Window & { navigation?: NavigationLike }).navigation;
}

/** After "Rời đi", how long the move has to take the form off screen before the guard is back. */
export const LEAVE_RELEASE_MS = 1500;

// The guarded form on screen, if any (one form page at a time).
let activeGuard: Ask | null = null;

/** Runs `go` at once, or after "Rời đi" when a guarded form holds unsaved input. */
export function requestLeave(go: () => void): void {
  if (activeGuard?.(go)) return;
  go();
}

/**
 * Whether a form holds input the user changed. The baseline is the form's
 * snapshot at the user's first touch (focus, pointer or key) since it opened
 * or since its last save, so values the form fills in by itself when it opens
 * (defaults, a template, a copy) do not count, and changing a value back is
 * not a change.
 */
export function useDirtySnapshot(snapshot: string) {
  const [baseline, setBaseline] = useState<string | null>(null);
  const arm = () => setBaseline((b) => b ?? snapshot);
  const markSaved = useCallback(() => setBaseline(null), []);
  return {
    isDirty: baseline !== null && baseline !== snapshot,
    markSaved,
    /** Spread on the form's root element. */
    trackProps: { onFocusCapture: arm, onPointerDownCapture: arm, onKeyDownCapture: arm },
  };
}

export function useUnsavedChangesGuard(isDirty: boolean): {
  /** Runs `go` at once, or after "Rời đi" when there is unsaved input. */
  leave: (go: () => void) => void;
  dialog: ReactNode;
} {
  const t = useTranslations("common.unsavedChanges");
  const [pending, setPending] = useState<(() => void) | null>(null);
  const dirty = useRef(isDirty);
  // Set once the user chose "Rời đi": the navigation that follows is not asked
  // again. Released if the form is still on screen a moment later (the move
  // failed, or stayed on this route), so later input is guarded again.
  const leaving = useRef(false);
  const release = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (release.current) clearTimeout(release.current);
    },
    []
  );

  useEffect(() => {
    dirty.current = isDirty;
  }, [isDirty]);

  const ask = useCallback<Ask>((go) => {
    if (!dirty.current || leaving.current) return false;
    setPending(() => go);
    return true;
  }, []);

  const leave = useCallback((go: () => void) => {
    if (!ask(go)) go();
  }, [ask]);

  useEffect(() => {
    activeGuard = ask;
    return () => {
      if (activeGuard === ask) activeGuard = null;
    };
  }, [ask]);

  useEffect(() => {
    if (!isDirty) return;

    // Closing or reloading the tab, or a link to another site: the browser asks.
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (leaving.current) return;
      event.preventDefault();
      // Older browsers need returnValue set to show their prompt.
      event.returnValue = "";
    };

    // In-app links: held before Next's <Link> handler sees the click. "Rời đi"
    // clicks the same link again, so <Link> navigates as it always does.
    const onClick = (event: MouseEvent) => {
      if (leaving.current || event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = (event.target as Element | null)?.closest?.("a[href]");
      if (!(anchor instanceof HTMLAnchorElement)) return;
      if ((anchor.target && anchor.target !== "_self") || anchor.hasAttribute("download")) return;
      const url = new URL(anchor.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      if (url.pathname === window.location.pathname && url.search === window.location.search) return;
      event.preventDefault();
      event.stopPropagation();
      setPending(() => () => {
        if (anchor.isConnected) anchor.click();
        else window.location.assign(url.href);
      });
    };

    // Back / Forward / a jump from the browser's history menu: cancelled before
    // the browser moves (no popstate, the form stays), then asked. "Rời đi"
    // traverses to the entry the user chose. Pushes and replaces pass.
    const navigation = browserNavigation();
    const onNavigate = (event: Event) => {
      const nav = event as NavigateEventLike;
      if (leaving.current || nav.navigationType !== "traverse" || !nav.cancelable) return;
      const to = new URL(nav.destination.url, window.location.href);
      if (to.pathname === window.location.pathname && to.search === window.location.search) return;
      event.preventDefault();
      const key = nav.destination.key;
      setPending(() => () => {
        const result = navigation?.traverseTo(key);
        // A traversal that cannot finish (the entry is gone) rejects: the page stays.
        result?.committed?.catch(() => {});
        result?.finished?.catch(() => {});
      });
    };

    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("click", onClick, true);
    navigation?.addEventListener("navigate", onNavigate);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("click", onClick, true);
      navigation?.removeEventListener("navigate", onNavigate);
    };
  }, [isDirty]);

  const dialog = (
    <ConfirmDialog
      open={pending !== null}
      onOpenChange={(open) => {
        if (!open) setPending(null);
      }}
      title={t("title")}
      description={t("description")}
      cancelLabel={t("stay")}
      confirmLabel={t("leave")}
      tone="danger"
      onConfirm={() => {
        const go = pending;
        leaving.current = true;
        setPending(null);
        go?.();
        if (release.current) clearTimeout(release.current);
        release.current = setTimeout(() => {
          leaving.current = false;
        }, LEAVE_RELEASE_MS);
      }}
      data-testid="unsaved-changes-dialog"
    />
  );

  return { leave, dialog };
}
