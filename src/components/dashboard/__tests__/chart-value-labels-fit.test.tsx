/**
 * Tổng quan charts with close values (J3-019, D1-031, D3-015): a month value
 * prints only where it does not touch a neighbour, the current month and the
 * largest always print, and the red ▼ return marker has a legend entry.
 */

import { describe, it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import viMessages from "@/messages/vi.json";
import type { ProjectLaborInput } from "@/lib/projects/company-labor";
import type { TypeMonthlyBucket } from "@/lib/dashboard/overview-metrics";
import { labelBox, boxesOverlap } from "@/lib/dashboard/chart-labels";
import { OverviewTypeMinis } from "../overview-type-minis";
import { CompanyCharts } from "../company-charts";

vi.mock("@/lib/api/invoice-api", () => ({
  fetchInvoicesWithMeta: vi.fn().mockResolvedValue({ invoices: [] }),
}));
vi.mock("@/lib/utils/paris-day", () => ({ parisDayKey: () => "2026-12-08" }));

const KEYS = ["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"];
const point = (key: string, total: number, credited = 0, creditCount = 0) => ({ key, total, count: total ? 1 : 0, credited, creditCount });

/** The owner's company in Sept–Dec: labor Sep/Oct at almost the same height. */
function ownerBuckets(): TypeMonthlyBucket[] {
  const labor = [0, 0, 146000, 158400, 94900, 0];
  const materials = [0, 0, 55300, 66800, 55000, 31500];
  return [
    { type: "labor", monthly: KEYS.map((k, i) => point(k, labor[i])), total: 399300, count: 3, deltaPct: null },
    {
      type: "materials_services",
      monthly: KEYS.map((k, i) => (i === 3 ? point(k, materials[i], -900, 2) : point(k, materials[i]))),
      total: 208600,
      count: 4,
      deltaPct: null,
    },
    { type: "others", monthly: KEYS.map((k) => point(k, 0)), total: 0, count: 0, deltaPct: null },
  ];
}

function renderVi(children: React.ReactNode) {
  return render(
    <NextIntlClientProvider locale="vi" messages={viMessages}>
      {children}
    </NextIntlClientProvider>,
  );
}

/** Printed value labels of one svg, with their boxes. */
function printed(svg: Element, font: number) {
  return Array.from(svg.querySelectorAll("text[data-testid]")).map((el) => ({
    id: el.getAttribute("data-testid")!,
    box: labelBox(Number(el.getAttribute("x")), Number(el.getAttribute("y")), el.textContent ?? "", font),
  }));
}

function expectNoOverlap(labels: { box: ReturnType<typeof labelBox> }[]) {
  for (let a = 0; a < labels.length; a++)
    for (let b = a + 1; b < labels.length; b++) expect(boxesOverlap(labels[a].box, labels[b].box)).toBe(false);
}

describe("Chi tiêu hàng tháng theo loại — value labels", () => {
  it("drops the label that would touch the largest month, keeps the rest", () => {
    renderVi(<OverviewTypeMinis buckets={ownerBuckets()} viewExpenseHref={null} />);
    // Labor: Sep (146 N €) touched Oct (158,4 N €, the largest); Nov clears it.
    expect(screen.queryByTestId("overview-type-value-labor-2026-09")).toBeNull();
    expect(screen.getByTestId("overview-type-value-labor-2026-10")).toBeInTheDocument();
    expect(screen.getByTestId("overview-type-value-labor-2026-11")).toBeInTheDocument();
    // Materials: the current month and the largest always print.
    expect(screen.getByTestId("overview-type-value-materials_services-2026-12")).toBeInTheDocument();
    expect(screen.getByTestId("overview-type-value-materials_services-2026-10")).toBeInTheDocument();

    for (const svg of screen.getAllByRole("group")) expectNoOverlap(printed(svg, 8.5));
  });

  it("still lists every month for screen readers", () => {
    renderVi(<OverviewTypeMinis buckets={ownerBuckets()} viewExpenseHref={null} />);
    const table = screen.getAllByRole("table")[0];
    expect(within(table).getAllByRole("row")).toHaveLength(6);
  });

  it("names the ▼ marker in the legend, with the credits it marks", () => {
    renderVi(<OverviewTypeMinis buckets={ownerBuckets()} viewExpenseHref={null} />);
    expect(screen.getByTestId("return-marker-materials_services-2026-10")).toBeInTheDocument();
    const legend = screen.getByTestId("return-marker-legend");
    expect(legend).toHaveTextContent("Đã nhận trả hàng (2)");
    expect(legend.querySelector("path")?.getAttribute("fill")).toBe("var(--negative)");
  });

  it("has no marker legend when no marker is drawn", () => {
    const b = ownerBuckets();
    b[1].monthly[3] = point("2026-10", 66800);
    renderVi(<OverviewTypeMinis buckets={b} viewExpenseHref={null} />);
    expect(screen.queryByTestId("return-marker-legend")).toBeNull();
  });
});

describe("Công & lương 6 tháng — value labels", () => {
  function laborInput(months: { month: number; days: number; cost: number }[]): ProjectLaborInput {
    return {
      projectId: "p-1",
      projectName: "Nhà 5 – Vitry",
      monthly: {
        rows: months.map(({ month, days, cost }) => ({
          year: 2026,
          month,
          total_days: days,
          total_cost: cost,
          workers: [{ worker_id: "w", worker_name: "Thụ", days_worked: days, total_cost: cost }],
        })),
      },
      payments: { months: [] },
    } as unknown as ProjectLaborInput;
  }

  it("drops the days label that would touch the largest month, keeps the current month", () => {
    // The owner's Oct (1 039,5 công) and Nov (1 011,5 công) at almost the same height.
    renderVi(
      <CompanyCharts
        projects={[]}
        laborInputs={[
          laborInput([
            { month: 9, days: 969, cost: 146000 },
            { month: 10, days: 1039.5, cost: 158400 },
            { month: 11, days: 1011.5, cost: 155700 },
            { month: 12, days: 245.5, cost: 37400 },
          ]),
        ]}
        cards={[]}
      />,
    );
    const chart = screen.getByTestId("company-labor-chart");
    expect(within(chart).getByTestId("company-labor-days-2026-10")).toBeInTheDocument();
    expect(within(chart).getByTestId("company-labor-days-2026-12")).toBeInTheDocument();
    expect(within(chart).queryByTestId("company-labor-days-2026-11")).toBeNull();
    expect(within(chart).getByTestId("company-labor-days-2026-09")).toBeInTheDocument();
    // The wages under the axis are 60 units apart: all of them fit.
    for (const key of ["2026-09", "2026-10", "2026-11", "2026-12"])
      expect(within(chart).getByTestId(`company-labor-earned-${key}`)).toBeInTheDocument();

    const svg = chart.querySelector("svg")!;
    expectNoOverlap(printed(svg, 10).filter((l) => l.id.startsWith("company-labor-days")));
    // Nov's days are still in its tooltip.
    const nov = within(chart).getByTestId("company-labor-month-2026-11");
    expect(nov.querySelector("[data-tip]")!.getAttribute("data-tip")).toContain("1 011,5 công");
  });
});
