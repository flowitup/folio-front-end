/**
 * Text on the orange accent and on its tints must reach WCAG AA (4.5:1 for
 * text this small): ink on the accent fill, as .btn-accent already does
 * (white was 2.7:1, the accent-ink bell count 1.9:1), and a darker shade for
 * the accent / warning stamps on their tints (J1-014, D3-006).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { act, render, screen } from "@testing-library/react";
import { ChatUnreadBadge } from "@/components/chat/chat-unread-badge";
import { Topbar } from "../Topbar";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/en/dashboard",
}));
vi.mock("next-intl", () => ({
  useLocale: () => "en",
  useTranslations: (ns?: string) => (key: string) => (ns ? `${ns}.${key}` : key),
}));
vi.mock("@/i18n/navigation", () => ({
  useRouter: () => ({ replace: vi.fn() }),
  usePathname: () => "/dashboard",
}));
vi.mock("@/i18n/config", () => ({
  locales: ["en", "fr", "vi"],
  localeNames: { en: "English", fr: "Français", vi: "Tiếng Việt" },
}));
vi.mock("@/components/language-switcher", () => ({
  LanguageSwitcher: () => <div data-testid="language-switcher" />,
}));
vi.mock("@/context/AuthContext", () => ({
  useAuth: () => ({
    user: {
      email: "user@test.com",
      display_name: "Trần Minh Quân",
      permissions: ["project:read"],
      companies: [{ id: "c1", legal_name: "Test Co", role: "admin", is_primary: true }],
    },
    logout: vi.fn(),
    isLoading: false,
  }),
}));
vi.mock("@/context/ProjectContext", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/context/ProjectContext")>()),
  useProject: () => ({
    projects: [{ id: "p-1", name: "Villa" }],
    selectedProjectId: "p-1",
    selectedProject: { id: "p-1", name: "Villa" },
    selectProject: vi.fn(),
  }),
  useOptionalProject: () => undefined,
}));
vi.mock("@/components/notifications/actions", () => ({
  fetchNotificationsFeedAction: vi.fn().mockResolvedValue({
    items: Array.from({ length: 12 }, (_, i) => ({
      note: {
        id: `n${i}`,
        project_id: "p-1",
        created_by: "u",
        title: `Note ${i}`,
        description: null,
        category: "general",
        status: "open",
        created_at: "2026-01-01T00:00:00Z",
        updated_at: "2026-01-01T00:00:00Z",
      },
      dismissed: false,
    })),
    attendance: [],
  }),
  dismissNotificationAction: vi.fn(),
  markActivityReadAction: vi.fn(),
}));

// ---- WCAG contrast from the real stylesheet ----

const css = readFileSync(path.resolve(__dirname, "../../../app/globals.css"), "utf8");
const rootBlock = css.match(/:root\s*\{([\s\S]*?)\n\}/)![1];

function token(name: string): string {
  const m = rootBlock.match(new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})`));
  if (!m) throw new Error(`token ${name} not found`);
  return m[1];
}

/** Resolves "var(--x)" (or a hex) to a hex from :root. */
function resolve(value: string): string {
  const v = value.trim();
  if (v === "white") return "#ffffff";
  const m = v.match(/^var\((--[\w-]+)\)$/);
  return m ? token(m[1]) : v;
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(resolve(a)), luminance(resolve(b))].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

function ruleColor(selector: string): string {
  const escaped = selector.replace(/\./g, "\\.");
  const block = css.match(new RegExp(`${escaped} \\{([^}]*)\\}`))![1];
  return block.match(/(?:^|\n)\s*color:\s*([^;]+);/)![1];
}

describe("stamps on their tints", () => {
  it(".stamp.accent text reaches 4.5:1 on the accent tint", () => {
    expect(contrast(ruleColor(".stamp.accent"), "var(--accent-tint)")).toBeGreaterThanOrEqual(4.5);
  });

  it(".stamp.warning text reaches 4.5:1 on the warning tint", () => {
    expect(contrast(ruleColor(".stamp.warning"), "var(--warning-tint)")).toBeGreaterThanOrEqual(4.5);
  });
});

describe("text on the accent fill", () => {
  it("the chat unread count is ink on orange", () => {
    render(<ChatUnreadBadge count={5} />);
    const badge = screen.getByTestId("chat-unread-badge");
    expect(badge).not.toHaveClass("text-white");
    expect(badge.style.background).toBe("var(--accent)");
    expect(contrast(badge.style.color, badge.style.background)).toBeGreaterThanOrEqual(4.5);
  });

  describe("top bar", () => {
    beforeEach(() => {
      vi.useFakeTimers();
      Object.defineProperty(document, "hidden", { configurable: true, value: false });
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it("the account avatar and the bell count are ink on orange", async () => {
      render(<Topbar />);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(10);
      });

      const avatar = screen.getByTitle("Trần Minh Quân");
      expect(avatar.style.background).toBe("var(--accent)");
      expect(contrast(avatar.style.color, avatar.style.background)).toBeGreaterThanOrEqual(4.5);

      const count = screen.getByText("9+");
      expect(count.style.background).toBe("var(--accent)");
      expect(contrast(count.style.color, count.style.background)).toBeGreaterThanOrEqual(4.5);
    });
  });
});
