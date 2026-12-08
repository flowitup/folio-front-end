/**
 * Tests for the top-right LanguageSwitcher control.
 *
 * Pins: the trigger shows the current locale code + an accessible label, the
 * menu lists all locales, and selecting one swaps the locale via the
 * locale-aware router.replace (pathname preserved). Selecting the current
 * locale is a no-op.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { LanguageSwitcher } from "../language-switcher";

const mockReplace = vi.fn();

vi.mock("next-intl", () => ({
  useLocale: () => "en",
  useTranslations: (ns?: string) => (key: string) => (ns ? `${ns}.${key}` : key),
}));

let mockSearch = "";
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(mockSearch),
}));

vi.mock("@/i18n/navigation", () => ({
  useRouter: () => ({ replace: mockReplace }),
  usePathname: () => "/projects",
}));

vi.mock("@/i18n/config", () => ({
  locales: ["en", "fr", "vi"],
  localeNames: { en: "English", fr: "Français", vi: "Tiếng Việt" },
}));

beforeEach(() => {
  vi.clearAllMocks();
  mockSearch = "";
});

describe("LanguageSwitcher", () => {
  it("renders the current locale code with an accessible label", () => {
    render(<LanguageSwitcher />);
    const trigger = screen.getByRole("button", { name: "common.language: EN" });
    expect(trigger).toBeTruthy();
    expect(trigger.textContent).toContain("EN");
  });

  it("names the trigger with the code it shows, so speech input can say it (L0-14 f)", () => {
    render(<LanguageSwitcher />);
    const trigger = screen.getByRole("button", { name: "common.language: EN" });
    const shown = trigger.textContent?.trim() ?? "";
    expect(shown).toBe("EN");
    expect(trigger.getAttribute("aria-label")).toContain(shown);
  });

  it("switches locale via the locale-aware router.replace, preserving pathname", async () => {
    const user = userEvent.setup();
    render(<LanguageSwitcher />);
    await user.click(screen.getByRole("button", { name: "common.language: EN" }));
    await user.click(screen.getByRole("menuitem", { name: /Français/ }));
    expect(mockReplace).toHaveBeenCalledWith("/projects", { locale: "fr" });
  });

  it("keeps the query (open expense, filters) when switching", async () => {
    mockSearch = "invoice=inv-1&tab=labor";
    const user = userEvent.setup();
    render(<LanguageSwitcher />);
    await user.click(screen.getByRole("button", { name: "common.language: EN" }));
    await user.click(screen.getByRole("menuitem", { name: /Tiếng Việt/ }));
    expect(mockReplace).toHaveBeenCalledWith("/projects?invoice=inv-1&tab=labor", { locale: "vi" });
  });

  it("moves a sign-in callbackUrl to the chosen language", async () => {
    mockSearch = "callbackUrl=%2Fen%2Fprojects%3Ftab%3Dlabor";
    const user = userEvent.setup();
    render(<LanguageSwitcher />);
    await user.click(screen.getByRole("button", { name: "common.language: EN" }));
    await user.click(screen.getByRole("menuitem", { name: /Français/ }));
    expect(mockReplace).toHaveBeenCalledWith("/projects?callbackUrl=%2Ffr%2Fprojects%3Ftab%3Dlabor", {
      locale: "fr",
    });
  });

  it("leaves a callbackUrl in another language prefix alone", async () => {
    mockSearch = "callbackUrl=%2Fenglish-page";
    const user = userEvent.setup();
    render(<LanguageSwitcher />);
    await user.click(screen.getByRole("button", { name: "common.language: EN" }));
    await user.click(screen.getByRole("menuitem", { name: /Français/ }));
    expect(mockReplace).toHaveBeenCalledWith("/projects?callbackUrl=%2Fenglish-page", { locale: "fr" });
  });

  it("uses light text on the dark sign-in board (tone=ink)", () => {
    render(<LanguageSwitcher tone="ink" />);
    const trigger = screen.getByRole("button", { name: "common.language: EN" });
    expect(trigger.getAttribute("style")).toContain("color");
    expect(trigger.className).toContain("hover:bg-white/10");
  });

  it("does nothing when selecting the already-active locale", async () => {
    const user = userEvent.setup();
    render(<LanguageSwitcher />);
    await user.click(screen.getByRole("button", { name: "common.language: EN" }));
    await user.click(screen.getByRole("menuitem", { name: /English/ }));
    expect(mockReplace).not.toHaveBeenCalled();
  });
});
