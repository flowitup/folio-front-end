/**
 * "Chi bằng tiền cá nhân" of a company (S5-WEB-2): total on top, one block per
 * site with its subtotal, the answer's strings only.
 */
import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import vi_messages from "@/messages/vi.json";
import fr_messages from "@/messages/fr.json";
import en_messages from "@/messages/en.json";
import type { CompanyPersonalExpensesResponse } from "@/lib/api/company-personal-expenses-api";
import { CompanyPersonalExpenses, type CompanyPersonalExpensesProps } from "../company-personal-expenses";

/** Text with every kind of space as " " (the € format uses no-break spaces). */
const plain = (el: Element | null) => (el?.textContent ?? "").replace(/\s/g, " ");

const answer: CompanyPersonalExpensesResponse = {
  company_id: "c1",
  total: "5446.96",
  count: 3,
  sites: [
    {
      id: "s1",
      name: "Appart Vincennes",
      total: "262.36",
      count: 1,
      expenses: [
        { id: "e1", invoice_number: "VIN-2026-0067", type: "materials_services", issue_date: "2026-11-25", recipient_name: "Leroy Merlin", payment_method_label: "Thẻ cá nhân", refundable_status: "refundable", refunded_by: null, amount: "262.36" },
      ],
    },
    {
      id: "s2",
      name: "Nhà 5 – Vitry",
      total: "5184.60",
      count: 2,
      expenses: [
        { id: "e2", invoice_number: "VIT-2026-0085", type: "materials_services", issue_date: "2026-11-30", recipient_name: "Cedeo", payment_method_label: "Thẻ cá nhân", refundable_status: null, refunded_by: null, amount: "1584.60" },
        { id: "e3", invoice_number: "VIT-2026-0012", type: "labor", issue_date: "2026-10-07", recipient_name: "Lê Văn Phúc", payment_method_label: "Thẻ cá nhân", refundable_status: null, refunded_by: null, amount: "3600.00" },
      ],
    },
  ],
};

function show(props: Partial<CompanyPersonalExpensesProps> = {}, locale = "vi", messages: unknown = vi_messages) {
  return render(
    <NextIntlClientProvider locale={locale} messages={messages as Record<string, unknown>}>
      <CompanyPersonalExpenses
        answer={answer}
        backHref="/vi/dashboard"
        siteHref={(id) => `/vi/projects/${id}/invoices`}
        expenseHref={(siteId, id) => `/vi/projects/${siteId}/invoices/${id}`}
        {...props}
      />
    </NextIntlClientProvider>
  );
}

describe("CompanyPersonalExpenses", () => {
  it("shows the company total on top, in the French money format with cents", () => {
    show();
    const total = screen.getByTestId("company-personal-total");
    expect(plain(total)).toContain("5 446,96 €");
    expect(plain(total)).toContain("3 khoản chi · 2 công trình");
  });

  it("draws the company total as the page's large figure, like the company overview's", () => {
    show();
    const figure = screen.getByTestId("company-personal-total-figure");
    expect(plain(figure)).toBe("5 446,96 €");
    // 40 px, the size of "Còn lại để chi" on the company overview; no subtotal is as large.
    expect(figure).toHaveClass("text-[40px]", "whitespace-nowrap");
    for (const sub of screen.getAllByTestId("company-personal-site-total")) expect(sub).not.toHaveClass("text-[40px]");
  });

  it("leaves the title to the top bar and keeps a way back under 1024 px", () => {
    show();
    // One h1 per page: the top bar's (display face, with the breadcrumb).
    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
    const back = screen.getByTestId("company-personal-back");
    expect(back).toHaveAttribute("href", "/vi/dashboard");
    expect(back).toHaveClass("lg:hidden");
  });

  it("groups by site with a subtotal and the site's expenses, dates as dd/mm/yyyy", () => {
    show();
    const sites = screen.getAllByTestId("company-personal-site");
    expect(sites).toHaveLength(2);
    expect(plain(within(sites[1]).getByTestId("company-personal-site-total"))).toBe("5 184,60 €");
    expect(within(sites[1]).getByTestId("company-personal-site-link")).toHaveAttribute("href", "/vi/projects/s2/invoices");
    const rows = within(sites[1]).getAllByTestId("company-personal-row");
    expect(rows).toHaveLength(2);
    expect(plain(rows[0])).toContain("30/11/2026");
    expect(plain(rows[0])).toContain("1 584,60 €");
    expect(plain(rows[1])).toContain("Nhân công");
    expect(within(rows[0]).getByRole("link", { name: "VIT-2026-0085" })).toHaveAttribute("href", "/vi/projects/s2/invoices/e2");
  });

  it("marks only the expenses still waiting for a refund", () => {
    show();
    expect(screen.getAllByTestId("company-personal-row-waiting")).toHaveLength(1);
  });

  it("has a loading, an empty and two error states", () => {
    const { unmount } = show({ answer: null });
    expect(screen.getByTestId("company-personal-loading")).toBeInTheDocument();
    unmount();

    const empty = show({ answer: { ...answer, total: "0.00", count: 0, sites: [] } });
    expect(screen.getByTestId("company-personal-empty")).toBeInTheDocument();
    expect(screen.queryByTestId("company-personal-total")).toBeNull();
    empty.unmount();

    const onRetry = vi.fn();
    const failed = show({ answer: null, error: "failed", onRetry });
    fireEvent.click(within(screen.getByTestId("company-personal-error")).getByRole("button"));
    expect(onRetry).toHaveBeenCalledTimes(1);
    failed.unmount();

    show({ answer: null, error: "forbidden", onRetry });
    expect(within(screen.getByTestId("company-personal-error")).queryByRole("button")).toBeNull();
  });

  it("reads in French and English too", () => {
    const fr = show({}, "fr", fr_messages);
    expect(plain(screen.getByTestId("company-personal-total"))).toContain("Total de l’entreprise");
    fr.unmount();
    show({}, "en", en_messages);
    expect(plain(screen.getByTestId("company-personal-total"))).toContain("Whole company");
  });
});
