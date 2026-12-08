"use client";

import { useLocale, useTranslations } from "next-intl";
import { Globe, ChevronDown } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useRouter, usePathname } from "@/i18n/navigation";
import { locales, localeNames, type Locale } from "@/i18n/config";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

/**
 * Top-right language control: a quiet Globe + locale-code button that opens a
 * dropdown of supported locales. next-intl's locale-aware router.replace swaps
 * the locale prefix; its usePathname() has no query string, so the query (an
 * open expense, filters, a view) and the hash are passed along explicitly.
 * `tone="ink"` is the light-on-dark variant for the sign-in board.
 */
export function LanguageSwitcher({ tone = "paper" }: { tone?: "paper" | "ink" } = {}) {
  const locale = useLocale() as Locale;
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const tCommon = useTranslations("common");
  const onInk = tone === "ink";

  const handleChange = (next: Locale) => {
    if (next === locale) return;
    // On the sign-in page, the page to return to keeps the language just
    // chosen: "/vi/projects" becomes "/fr/projects".
    const params = new URLSearchParams(searchParams.toString());
    const callbackUrl = params.get("callbackUrl");
    if (callbackUrl && new RegExp(`^/${locale}(?=[/?#]|$)`).test(callbackUrl)) {
      params.set("callbackUrl", `/${next}${callbackUrl.slice(locale.length + 1)}`);
    }
    const query = params.toString();
    const hash = typeof window !== "undefined" ? window.location.hash : "";
    router.replace(`${pathname}${query ? `?${query}` : ""}${hash}`, { locale: next });
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className={`btn btn-quiet gap-1.5${onInk ? " hover:bg-white/10" : ""}`}
          style={onInk ? { color: "#f1ece3" } : undefined}
          // The name holds the code the button shows ("Ngôn ngữ: VI"), so
          // speech input can say what is on screen (L0-14 f).
          aria-label={`${tCommon("language")}: ${locale.toUpperCase()}`}
        >
          <Globe size={16} />
          <span className="text-[13px] font-medium">{locale.toUpperCase()}</span>
          <ChevronDown size={12} style={{ color: onInk ? "#9c948a" : "var(--muted)" }} />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        {locales.map((loc) => (
          <DropdownMenuItem
            key={loc}
            onClick={() => handleChange(loc)}
            className="flex items-center gap-2"
          >
            <span className="font-medium">{loc.toUpperCase()}</span>
            <span className="text-[11px]" style={{ color: "var(--muted)" }}>
              {localeNames[loc]}
            </span>
            {locale === loc && (
              <span
                className="ml-auto text-[11px]"
                style={{ color: "var(--accent-ink)" }}
              >
                ✓
              </span>
            )}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
