/**
 * Below lg the floating chat button sits above the mobile bottom nav
 * (bottom 72px + safe area, 52px tall). The end spacer under every page must
 * clear it with 8px of air, or the button covers the last row, its delete
 * button or the pager (J1-009, J2-020, J3-005, D3-018). main's bottom padding
 * matches the spacer so an h-full page still fits without a stray scroll.
 */
import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { render, screen } from "@testing-library/react";

let mockPath = "/vi/projects/p1/invoices";
vi.mock("next/navigation", () => ({ redirect: vi.fn(), usePathname: () => mockPath }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next-intl/server", () => ({
  getLocale: async () => "vi",
  getTranslations: async () => (key: string) => key,
}));
vi.mock("@/lib/auth/session", () => ({ getSession: async () => ({ user: { id: "u1" } }) }));
vi.mock("@/lib/auth/billing-access", () => ({ hasBillingAccess: async () => false }));
vi.mock("@/components/layout/Sidebar", () => ({ Sidebar: () => <nav /> }));
vi.mock("@/components/layout/Topbar", () => ({ Topbar: () => <header /> }));
vi.mock("@/components/layout/mobile-bottom-nav", () => ({ MobileBottomNav: () => <div /> }));
vi.mock("@/components/layout/session-freshness", () => ({ SessionFreshness: () => null }));
vi.mock("@/context/ProjectContext", () => ({
  ProjectProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("@/context/ChatContext", () => ({
  ChatProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("@/components/chat/chat-fab", () => ({ ChatFab: () => null }));
vi.mock("@/components/chat/chat-drawer", () => ({ ChatDrawer: () => null }));
vi.mock("@/components/layout/offline-navigation-guard", () => ({ OfflineNavigationGuard: () => null }));

import AppLayout from "../layout";

/** The FAB's narrow-width offset and size, read from its class list. */
function fabGeometry() {
  const src = readFileSync(path.resolve(__dirname, "../../../../components/chat/chat-fab.tsx"), "utf8");
  const bottom = Number(/ bottom-\[calc\((\d+)px\+env\(safe-area-inset-bottom/.exec(src)?.[1]);
  const height = Number(/ h-\[(\d+)px\]/.exec(src)?.[1]);
  return { bottom, height };
}

describe("app layout end spacer below lg", () => {
  it("clears the floating chat button: its offset + its height + 8px, plus the safe area", async () => {
    render(await AppLayout({ children: <p>page</p> }));
    const { bottom, height } = fabGeometry();
    expect(bottom).toBe(72);
    expect(height).toBe(52);
    const clear = `${bottom + height + 8}px`;

    const spacer = screen.getByTestId("mobile-end-spacer");
    expect(spacer).toHaveClass(`h-[calc(${clear}+env(safe-area-inset-bottom,0px))]`, "lg:hidden");
    expect(spacer).toHaveAttribute("aria-hidden");
  });

  it("pads main by the same amount below lg so an h-full page still fits, and not on desktop", async () => {
    render(await AppLayout({ children: <p>page</p> }));
    const main = document.getElementById("main-content");
    expect(main).toHaveClass("pb-[calc(132px+env(safe-area-inset-bottom,0px))]", "lg:pb-0");
    expect(main?.className).not.toMatch(/(^|\s)pb-16(\s|$)/);
  });
});

/** The FAB's desktop offset (`lg:bottom-N`, a 4px Tailwind step) and size. */
function fabDesktopGeometry() {
  const src = readFileSync(path.resolve(__dirname, "../../../../components/chat/chat-fab.tsx"), "utf8");
  const bottom = Number(/ lg:bottom-(\d+)(\s|")/.exec(src)?.[1]) * 4;
  const height = Number(/ h-\[(\d+)px\]/.exec(src)?.[1]);
  return { bottom, height };
}

describe("app layout end spacer on desktop (L0-01 a)", () => {
  it("sits inside the zoom box after the page, so it follows a long page's end", async () => {
    render(await AppLayout({ children: <p data-testid="page">page</p> }));
    const zoom = document.querySelector("#main-content > .app-zoom");
    const spacer = screen.getByTestId("desktop-end-spacer");
    expect(zoom).not.toBeNull();
    expect(spacer.parentElement).toBe(zoom);
    expect(zoom?.lastElementChild).toBe(spacer);
    // The page comes first: nothing of it is drawn after the spacer.
    expect(screen.getByTestId("page").compareDocumentPosition(spacer)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    // No spacer outside the zoom box: one there sits under the first screen
    // only, whatever the page's length.
    expect(Array.from(document.getElementById("main-content")?.children ?? [])).toEqual([zoom]);
  });

  it("clears the chat button and 16px around it, in screen pixels through the zoom, from lg only", async () => {
    render(await AppLayout({ children: <p>page</p> }));
    const { bottom, height } = fabDesktopGeometry();
    expect(bottom).toBe(24);
    expect(height).toBe(52);
    const clear = `${bottom + height + 16}px`;

    const spacer = screen.getByTestId("desktop-end-spacer");
    expect(spacer).toHaveClass(`h-[calc(${clear}/var(--app-zoom))]`, "hidden", "lg:block");
    expect(spacer).toHaveAttribute("aria-hidden");
  });
});

describe("right lane for the chat button from 1360 px (J1-009, J3-005)", () => {
  const css = readFileSync(path.resolve(__dirname, "../../../globals.css"), "utf8");

  it("is 96 px on screen, divided by the zoom, from 1360 px only", () => {
    expect(css).toMatch(
      /@media \(min-width: 1360px\) \{\s*\.app-zoom\[data-right-lane="on"\] \{ padding-right: calc\(96px \/ var\(--app-zoom\)\); \}/
    );
  });

  it("is on for the pages and off on the frozen Dự toán page", async () => {
    mockPath = "/vi/projects/p1/invoices";
    const { unmount } = render(await AppLayout({ children: <p>page</p> }));
    expect(document.querySelector("#main-content > .app-zoom")).toHaveAttribute("data-right-lane", "on");
    unmount();

    mockPath = "/fr/projects/p1/chiffrage";
    render(await AppLayout({ children: <p>page</p> }));
    expect(document.querySelector("#main-content > .app-zoom")).toHaveAttribute("data-right-lane", "off");
    mockPath = "/vi/projects/p1/invoices";
  });
});
