/**
 * "Chi phí" (the project's expenses) is drawn with lucide's ReceiptEuro in the
 * desktop sidebar and in the phone bottom bar: the plain Receipt glyph prints a
 * dollar sign in a euro-only app (D3-024).
 */

import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { Sidebar } from "../Sidebar";
import { MobileBottomNav } from "../mobile-bottom-nav";

vi.mock("next-intl", () => ({
  useLocale: () => "vi",
  useTranslations: (ns?: string) => (key: string) => (ns ? `${ns}.${key}` : key),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/vi/projects/p-1/invoices",
}));

vi.mock("@/i18n/navigation", () => ({
  Link: ({ children, ...rest }: { children: React.ReactNode }) => <a {...rest}>{children}</a>,
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock("@/components/folio-logo", () => ({
  FolioLogo: () => <div data-testid="folio-logo" />,
}));

vi.mock("@/components/layout/sidebar-billing-group", () => ({
  SidebarBillingGroup: () => <div data-testid="billing-group" />,
}));

vi.mock("@/components/layout/mobile-more-sheet", () => ({
  MobileMoreSheet: () => null,
}));

vi.mock("@/context/ProjectContext", () => {
  const project = { id: "p-1", name: "Site A", my_permissions: ["project:read"] };
  return {
    useProject: () => ({
      projects: [project],
      selectedProjectId: "p-1",
      selectedProject: project,
      selectProject: vi.fn(),
    }),
  };
});

vi.mock("@/context/AuthContext", () => ({
  useAuth: () => ({ user: { permissions: ["project:read"], companies: [] } }),
}));

function iconOf(label: string) {
  const link = screen.getByText(label).closest("a")!;
  return link.querySelector("svg")!;
}

describe("Chi phí navigation icon", () => {
  it("uses the euro receipt in the desktop sidebar", () => {
    render(<Sidebar />);
    const icon = iconOf("navigation.invoices");
    expect(icon).toHaveClass("lucide-receipt-euro");
    expect(icon).not.toHaveClass("lucide-receipt");
  });

  it("is the only sidebar entry with that glyph: Báo giá & hóa đơn takes file-text (L0-23 note)", () => {
    render(<Sidebar canViewBilling />);
    const quotes = iconOf("navigation.quotesInvoices");
    expect(quotes).toHaveClass("lucide-file-text");
    expect(quotes).not.toHaveClass("lucide-receipt-euro");
    expect(document.querySelectorAll("aside nav svg.lucide-receipt-euro")).toHaveLength(1);
  });

  it("uses the euro receipt in the phone bottom bar", () => {
    render(<MobileBottomNav />);
    const icon = iconOf("navigation.invoices");
    expect(icon).toHaveClass("lucide-receipt-euro");
    expect(icon).not.toHaveClass("lucide-receipt");
  });
});
