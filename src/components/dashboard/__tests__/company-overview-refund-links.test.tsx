/**
 * PO W8-2 (1): the two rows of the tile "Chờ hoàn tiền" on the company page
 * open Hoàn tiền on the company shown on that page.
 */

import { describe, it, expect, vi } from "vitest";
import { render } from "@testing-library/react";

vi.mock("next-intl", () => ({
  useLocale: () => "vi",
  useTranslations: () => (key: string) => key,
}));
const seen = vi.hoisted(() => ({
  refundHref: null as null | ((channel: "company" | "bank") => string),
  personalHref: null as null | string,
}));
vi.mock("@/components/dashboard/company-overview-a", () => ({
  CompanyOverviewA: (props: { refundHref: (channel: "company" | "bank") => string; personalHref?: string }) => {
    seen.refundHref = props.refundHref;
    seen.personalHref = props.personalHref ?? null;
    return null;
  },
}));
vi.mock("@/components/dashboard/company-charts", () => ({ CompanyCharts: () => null }));
vi.mock("@/components/dashboard/company-wages-by-site", () => ({ CompanyWagesBySite: () => null }));
vi.mock("@/components/dashboard/overview-scope-toggle", () => ({ OverviewScopeToggle: () => null }));

import { CompanyOverview } from "@/components/dashboard/company-overview";

const page = (companyId: string) => (
  <CompanyOverview
    projects={[]}
    companies={[
      { id: "co-a", name: "Alpha" },
      { id: "co-b", name: "Beta" },
    ]}
    companyId={companyId}
    onCompanyChange={() => {}}
    onScopeChange={() => {}}
    onOpenProject={() => {}}
    canView
  />
);

describe("Company page, the \"Chờ hoàn tiền\" links (PO W8-2)", () => {
  it("carry the company shown, for both channels", () => {
    const { rerender } = render(page("co-b"));
    expect(seen.refundHref?.("company")).toBe("/vi/billing/refundable-invoices?channel=company&company=co-b");
    expect(seen.refundHref?.("bank")).toBe("/vi/billing/refundable-invoices?channel=bank&company=co-b");

    // Another company picked on the page: the links follow it.
    rerender(page("co-a"));
    expect(seen.refundHref?.("company")).toBe("/vi/billing/refundable-invoices?channel=company&company=co-a");
    expect(seen.refundHref?.("bank")).toBe("/vi/billing/refundable-invoices?channel=bank&company=co-a");
  });

  // S5-WEB-2: the tile "Chi bằng tiền cá nhân" opens the company's list, a
  // company page beside Hoàn tiền (never under one site's /dashboard).
  it("the personal-money tile opens the company's list on the company shown", () => {
    const { rerender } = render(page("co-b"));
    expect(seen.personalHref).toBe("/vi/billing/personal-expenses?company=co-b");
    rerender(page("co-a"));
    expect(seen.personalHref).toBe("/vi/billing/personal-expenses?company=co-a");
  });
});
