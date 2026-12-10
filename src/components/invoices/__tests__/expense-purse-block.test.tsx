/**
 * The purse block at the top of the "Biểu đồ" tab (`variant="purses"`): each
 * purse as a small account, money in, spent, balance. Its figures are the ones
 * the existing two-purses card shows ("Chi tiết quỹ & loại"): same meta, same
 * sums. The cash handed to a person counts in the company purse's spent and is
 * named under it; it never touches the personal purse.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import vi_messages from "@/messages/vi.json";
import type { ComponentProps } from "react";
import { ExpensePursesSummary } from "../expense-purses-summary";
import { formatEURWhole } from "@/lib/utils/formatters";

type Props = ComponentProps<typeof ExpensePursesSummary>;

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

const plain = (el: Element | null) => (el?.textContent ?? "").replace(/\s/g, " ");
const money = (n: number) => formatEURWhole(n).replace(/\s/g, " ");

// Nhà 5 – Vitry on the test data, 09/12/2026.
const META = {
  fundsReleasedTotal: 94561.68,
  fundsReleasedCompanyTotal: 93061.68,
  fundsReleasedPersonalTotal: 1500,
  companySpentTotal: 87678.5,
  personalSpentTotal: 5184.6,
  companyCashAdvancedTotal: 900,
};

function summary(variant: Props["variant"], meta: Props["meta"] = META) {
  return render(
    <NextIntlClientProvider locale="vi" messages={vi_messages as unknown as Record<string, unknown>}>
      <ExpensePursesSummary
        variant={variant}
        invoices={[]}
        meta={meta}
        listHref="/vi/projects/p1/invoices?view=ledger"
        referenceDate={new Date("2026-12-09T10:00:00Z")}
      />
    </NextIntlClientProvider>
  );
}

describe("Biểu đồ, the purse block", () => {
  it("shows the company purse as money in, spent with the cash advanced, and the balance", () => {
    summary("purses");
    const company = screen.getByTestId("purse-block-company");
    expect(within(company).getByRole("heading", { name: "Quỹ công ty" })).toBeInTheDocument();
    expect(plain(screen.getByTestId("purse-block-company-released"))).toBe(money(93061.68));
    // 87 678,50 € of expenses + 900,00 € handed out in cash.
    expect(plain(screen.getByTestId("purse-block-company-spent"))).toBe(money(88578.5));
    expect(plain(screen.getByTestId("purse-block-company-cash-advance"))).toBe(
      `trong đó ${money(900)} tiền mặt ứng trước`
    );
    expect(plain(screen.getByTestId("purse-block-company-left"))).toBe(money(4483.18));
    expect(plain(company)).toContain("Tiền đã về quỹ");
    expect(plain(company)).toContain("Đã chi");
    expect(plain(company)).toContain("Số dư");
  });

  it("shows the personal purse apart, with no cash-advance line", () => {
    summary("purses");
    const personal = screen.getByTestId("purse-block-personal");
    expect(within(personal).getByRole("heading", { name: "Quỹ cá nhân" })).toBeInTheDocument();
    expect(plain(screen.getByTestId("purse-block-personal-released"))).toBe(money(1500));
    expect(plain(screen.getByTestId("purse-block-personal-spent"))).toBe(money(5184.6));
    expect(plain(screen.getByTestId("purse-block-personal-left"))).toBe(money(-3684.6));
    expect(screen.queryByTestId("purse-block-personal-cash-advance")).toBeNull();
  });

  it("shows the same values as the existing two-purses card", () => {
    const block = summary("purses");
    const values = {
      companyIn: plain(screen.getByTestId("purse-block-company-released")),
      companySpent: plain(screen.getByTestId("purse-block-company-spent")),
      companyCash: plain(screen.getByTestId("purse-block-company-cash-advance")),
      companyLeft: plain(screen.getByTestId("purse-block-company-left")),
      personalIn: plain(screen.getByTestId("purse-block-personal-released")),
      personalSpent: plain(screen.getByTestId("purse-block-personal-spent")),
      personalLeft: plain(screen.getByTestId("purse-block-personal-left")),
    };
    block.unmount();

    summary("full");
    const card = (key: string) => screen.getByTestId(`purse-dial-${key}`).closest(".folio-card");
    const company = plain(card("company"));
    expect(company).toContain(`Tiền đã về quỹ ${values.companyIn}`);
    expect(company).toContain(`Đã chi ${values.companySpent}`);
    expect(plain(screen.getByTestId("purse-cash-advance-company"))).toBe(values.companyCash);
    expect(plain(screen.getByTestId("purse-dial-company"))).toContain(values.companyLeft);
    const personal = plain(card("personal"));
    expect(personal).toContain(`Tiền đã về quỹ ${values.personalIn}`);
    expect(personal).toContain(`Đã chi ${values.personalSpent}`);
    expect(plain(screen.getByTestId("purse-dial-personal"))).toContain(values.personalLeft);
    expect(screen.queryByTestId("purse-cash-advance-personal")).toBeNull();
  });

  it("names each purse as a link to Sổ chi on that purse", () => {
    summary("purses");
    expect(screen.getByRole("link", { name: "Quỹ công ty" })).toHaveAttribute(
      "href",
      "/vi/projects/p1/invoices?view=ledger&purse=company"
    );
    expect(screen.getByRole("link", { name: "Quỹ cá nhân" })).toHaveAttribute(
      "href",
      "/vi/projects/p1/invoices?view=ledger&purse=personal"
    );
  });

  it("shows no balance for a purse that spent with nothing in, as the dial does", () => {
    summary("purses", { ...META, fundsReleasedPersonalTotal: 0 });
    expect(plain(screen.getByTestId("purse-block-personal-left"))).toContain("—");
    expect(plain(screen.getByTestId("purse-block-personal"))).toContain("chưa được cấp vốn");
    expect(plain(screen.getByTestId("purse-block-personal"))).not.toContain(money(-5184.6));
  });

  it("hides the cash-advance line when nothing was handed out (older API included)", () => {
    summary("purses", { ...META, companyCashAdvancedTotal: undefined });
    expect(screen.queryByTestId("purse-block-company-cash-advance")).toBeNull();
    expect(plain(screen.getByTestId("purse-block-company-spent"))).toBe(money(87678.5));
    expect(plain(screen.getByTestId("purse-block-company-left"))).toBe(money(5383.18));
  });
});
