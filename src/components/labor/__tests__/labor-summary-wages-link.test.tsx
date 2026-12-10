/**
 * S3-WEB-19, PO W8-4 (3): Nhân công › Tổng hợp links to the site's wages
 * diagram, "Xem sơ đồ lương", for whoever may open it, and for no one else.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { LaborSummary } from "../labor-summary";

vi.mock("next-intl", () => ({
  useTranslations: (ns?: string) => (key: string) => (ns ? `${ns}.${key}` : key),
  useLocale: () => "vi",
}));

vi.mock("@/lib/api/labor", () => ({
  formatEUR: (value: number) => `€${value.toFixed(2)}`,
  fetchLaborPaymentNotes: vi.fn().mockResolvedValue([]),
}));

vi.mock("../labor-export-dialog", () => ({
  LaborExportDialog: () => null,
}));

const props = {
  projectId: "proj-test-1",
  isLoading: false,
  month: "",
  summary: null,
  monthlySummary: { rows: [] },
  onMonthChange: vi.fn(),
};

describe("LaborSummary — the link to the wages diagram", () => {
  it("is given to whoever may open the page, with its word and the site's address", () => {
    render(<LaborSummary {...props} canOpenWagesDiagram />);
    const link = screen.getByTestId("labor-wages-diagram-link");
    expect(link).toHaveTextContent("diagrams.wages.link");
    expect(link).toHaveAttribute("href", "/vi/projects/proj-test-1/diagrams/wages");
  });

  it("is absent otherwise", () => {
    render(<LaborSummary {...props} />);
    expect(screen.queryByTestId("labor-wages-diagram-link")).toBeNull();
  });
});
