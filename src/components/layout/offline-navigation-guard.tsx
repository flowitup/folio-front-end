"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { LoaderCircle, WifiOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { requestLeave } from "@/hooks/use-unsaved-changes-guard";

/**
 * The page a click on an app link would open, or null when the click is not a
 * plain move to another page of the app (another site, a new tab, a download,
 * a modifier key, a link to the same page such as the skip link).
 */
export function internalTargetOf(event: MouseEvent, here: URL): string | null {
  if (event.defaultPrevented || event.button !== 0) return null;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return null;
  const anchor = event.target instanceof Element ? event.target.closest("a[href]") : null;
  if (!(anchor instanceof HTMLAnchorElement)) return null;
  if ((anchor.target && anchor.target !== "_self") || anchor.hasAttribute("download")) return null;
  let url: URL;
  try {
    url = new URL(anchor.href, here);
  } catch {
    return null;
  }
  if (url.origin !== here.origin) return null;
  if (url.pathname === here.pathname && url.search === here.search) return null;
  return `${url.pathname}${url.search}${url.hash}`;
}

/**
 * J1-019 (po.md §7.1): offline, a click on a link of the app opens a Folio page
 * "Mất mạng" with "Thử lại" instead of the browser's own error page. (Next.js
 * would fetch the next page, fail, then fall back to a full load, which the
 * browser answers with its error page.) Nothing is kept or queued (B16 = A):
 * "Thử lại" opens the link once the browser is online again, "Đóng" returns to
 * the page on screen, which stays as it was. Clicks are read before React's
 * own handlers (capture on window), only while `navigator.onLine` is false.
 * The click never reached the unsaved-input guard (B11, it listens on
 * document), so "Thử lại" goes through that guard's own door, `requestLeave`:
 * a form holding typed input asks "Rời trang này?" first, as the link would
 * have online; with none, the move happens at once.
 */
export function OfflineNavigationGuard() {
  const t = useTranslations("offlinePage");
  const tErrors = useTranslations("errors.boundary");
  const tCommon = useTranslations("common");
  const router = useRouter();
  const [target, setTarget] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    function onClick(event: MouseEvent) {
      if (typeof navigator === "undefined" || navigator.onLine !== false) return;
      const next = internalTargetOf(event, new URL(window.location.href));
      if (!next) return;
      event.preventDefault();
      event.stopPropagation();
      setTarget(next);
    }
    window.addEventListener("click", onClick, true);
    return () => window.removeEventListener("click", onClick, true);
  }, []);

  useEffect(() => {
    if (!checking) return;
    const timer = window.setTimeout(() => setChecking(false), 600);
    return () => window.clearTimeout(timer);
  }, [checking]);

  function retry() {
    if (!target || checking) return;
    if (navigator.onLine === false) {
      // Still offline: say the press was heard, stay on this page.
      setChecking(true);
      return;
    }
    const next = target;
    setTarget(null);
    requestLeave(() => router.push(next));
  }

  return (
    <DialogPrimitive.Root
      open={target !== null}
      onOpenChange={(open) => {
        if (!open) setTarget(null);
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Content
          data-testid="offline-page"
          className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto px-6 py-10 outline-none"
          style={{ background: "var(--paper)" }}
        >
          <div className="flex w-full max-w-md flex-col items-center text-center">
            <span
              aria-hidden="true"
              className="flex size-12 items-center justify-center rounded-2xl"
              style={{ background: "var(--warning-tint)", color: "var(--warning-ink)" }}
            >
              <WifiOff className="size-6" />
            </span>
            <DialogPrimitive.Title className="font-display mt-4 text-step-6 font-semibold" style={{ color: "var(--ink)" }}>
              {t("title")}
            </DialogPrimitive.Title>
            <DialogPrimitive.Description className="mt-2 text-step-3" style={{ color: "var(--muted)" }}>
              {t("body")}
            </DialogPrimitive.Description>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <Button type="button" onClick={retry} aria-busy={checking || undefined} data-testid="offline-page-retry">
                {checking ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : null}
                {tErrors("retry")}
              </Button>
              <DialogPrimitive.Close asChild>
                <Button type="button" variant="outline" data-testid="offline-page-close">
                  {tCommon("close")}
                </Button>
              </DialogPrimitive.Close>
            </div>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
