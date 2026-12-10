/**
 * The (i) "Số này tính thế nào: Còn lại để chi" (S3-WEB-20 part 2, local),
 * rendered in Vietnamese with the real messages on the Vitry figures of
 * po.md §17.8: the equation, the result = the hero's figure string, the
 * purse lines, the cash-advance line, the wages line, the link, the error
 * state, and no (i) without a budget.
 */
import { describe, it, expect } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import viMessages from "@/messages/vi.json";
import { formatEURExact } from "@/lib/utils/formatters";
import type { SiteRemainingInput } from "@/lib/dashboard/site-remaining-explainer";
import { SiteRemainingExplainer } from "@/components/explainer/site-remaining-explainer";

const vitry: SiteRemainingInput = {
  budget: { usesBudget: true, denominator: 185000, spent: 94724.3, left: 90275.7 },
  purses: {
    company: { total: 87678.5, count: 83 },
    personal: { total: 5184.6, count: 4 },
    unassigned: { total: 1861.2, count: 6 },
  },
  cashAdvanced: 900,
  companyTileSpent: 88578.5,
  laborUnpaid: 13750,
};

function renderIt(input: SiteRemainingInput | null, figure = formatEURExact(90275.7)) {
  return render(
    <NextIntlClientProvider locale="vi" messages={viMessages}>
      <SiteRemainingExplainer input={input} figure={figure} siteName="Nhà 5 – Vitry" expensesHref="/vi/projects/p-1/invoices" />
    </NextIntlClientProvider>
  );
}

const norm = (s: string) => s.replace(/\s+/g, " ").trim();
const text = (id: string) => norm(screen.getByTestId(id).textContent ?? "");

describe("SiteRemainingExplainer (Còn lại để chi, Vitry)", () => {
  it("shows the equation, the purse lines, the cash advance, the wages and the link", async () => {
    renderIt(vitry);
    await userEvent.click(screen.getByRole("button", { name: "Số này tính thế nào: Còn lại để chi" }));
    const dialog = screen.getByRole("dialog", { name: "Số này tính thế nào: Còn lại để chi" });
    expect(within(dialog).getByRole("heading", { level: 2 }).textContent).toBe("Số này tính thế nào · Còn lại để chi");
    expect(screen.getByTestId("site-explainer-result-amount").textContent).toBe(formatEURExact(90275.7));
    expect(text("site-explainer-part-budget")).toContain(norm(formatEURExact(185000)));
    expect(text("site-explainer-part-spent")).toContain(norm(formatEURExact(94724.3)));
    expect(text("site-explainer-reading")).toBe(
      `Đọc là: ngân sách ${formatEURExact(185000)} trừ đã chi ${formatEURExact(94724.3)}, bằng ${formatEURExact(90275.7)}.`.replace(/\s+/g, " ")
    );
    const purses = text("site-explainer-purses");
    expect(purses).toContain("Quỹ công ty · 83 khoản");
    expect(purses).toContain("Quỹ cá nhân · 4 khoản");
    expect(purses).toContain("Không thuộc quỹ nào · 6 khoản");
    expect(text("site-explainer-cash-advance")).toContain(
      `Đã chi ${formatEURExact(88578.5)} vì có thêm ${formatEURExact(900)} tiền mặt ứng trước`.replace(/\s+/g, " ")
    );
    // The note box starts with the bold label "Không trừ:", as the bank dialog's (PO W5-1 R3, W3-3); the sentence keeps its words.
    expect(text("site-explainer-wages").startsWith("Không trừ:")).toBe(true);
    expect(norm(screen.getByTestId("site-explainer-wages").querySelector("b")?.textContent ?? "")).toBe("Không trừ:");
    expect(text("site-explainer-wages")).toBe(
      `Không trừ: Lương chỉ tính vào “Đã chi” khi đã trả. Lương chưa trả ${formatEURExact(13750)} chưa nằm trong số này.`.replace(/\s+/g, " ")
    );
    expect(screen.getByTestId("site-explainer-link-expenses").getAttribute("href")).toBe("/vi/projects/p-1/invoices");
  });

  it("“Lương chưa trả” not served (null): no note box, as before, and no label alone", async () => {
    renderIt({ ...vitry, laborUnpaid: null });
    await userEvent.click(screen.getByRole("button", { name: "Số này tính thế nào: Còn lại để chi" }));
    expect(screen.getByTestId("site-explainer-purses")).toBeTruthy();
    expect(screen.queryByTestId("site-explainer-wages")).toBeNull();
    expect(screen.getByRole("dialog").textContent).not.toContain("Không trừ");
  });

  it("a purse figure absent: the error state, no equation", async () => {
    renderIt({ ...vitry, purses: { ...vitry.purses, unassigned: null } });
    await userEvent.click(screen.getByRole("button", { name: "Số này tính thế nào: Còn lại để chi" }));
    expect(screen.getByTestId("site-explainer-error")).toBeTruthy();
    expect(screen.queryByTestId("site-explainer-equation")).toBeNull();
  });

  it("the (i) is 32 px, hit at 40 px, and at 44 px under 640 px (32 + 2 × 4, 32 + 2 × 6)", () => {
    renderIt(vitry);
    const cls = screen.getByRole("button", { name: "Số này tính thế nào: Còn lại để chi" }).className;
    expect(cls).toContain("size-[calc(32px/var(--zoom-here))]");
    expect(cls).toContain("before:-inset-[calc(4px/var(--zoom-here))]");
    expect(cls).toContain("max-sm:before:-inset-[calc(6px/var(--zoom-here))]");
  });

  it("no budget: no (i) at all (rule 8)", () => {
    renderIt({ ...vitry, budget: { ...vitry.budget, usesBudget: false } });
    expect(screen.queryByRole("button", { name: /Số này tính thế nào/ })).toBeNull();
  });
});
