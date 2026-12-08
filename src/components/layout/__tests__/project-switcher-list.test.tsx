/**
 * The site switcher's rows (L25, J3-007): grouped by company with a search box
 * when the sites span two companies; names wrap instead of being cut.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ProjectSwitcherList } from "../project-switcher-list";

vi.mock("next-intl", () => ({
  useTranslations: (ns?: string) => (key: string) => (ns ? `${ns}.${key}` : key),
}));

const COMPANIES = [
  { id: "c-ma", legal_name: "Xây Dựng Minh An", is_primary: true },
  { id: "c-demo", legal_name: "Folio Demo SARL", is_primary: false },
];
const SITES = [
  { id: "s1", name: "Shopping Mall Renovation", address: null, company_id: "c-demo" },
  { id: "s2", name: "Nhà 5 – Vitry", address: "4 allée des Tilleuls, 94120 Fontenay-sous-Bois", company_id: "c-ma" },
  { id: "s3", name: "Villa Boulogne", address: null, company_id: "c-ma" },
];

function renderList(projects = SITES, onSelect = vi.fn()) {
  render(
    <DropdownMenu open>
      <DropdownMenuTrigger>open</DropdownMenuTrigger>
      <DropdownMenuContent>
        <ProjectSwitcherList
          projects={projects}
          companies={COMPANIES}
          selectedProjectId="s2"
          onSelect={onSelect}
          renderLeading={() => <span data-testid="tile" />}
        />
      </DropdownMenuContent>
    </DropdownMenu>,
  );
  return onSelect;
}

describe("ProjectSwitcherList", () => {
  it("groups by company, each named once, the primary first", () => {
    renderList();
    const groups = screen.getAllByTestId("project-switcher-group");
    expect(groups.map((g) => g.getAttribute("aria-label"))).toEqual(["Xây Dựng Minh An", "Folio Demo SARL"]);
    expect(screen.getAllByText("Xây Dựng Minh An")).toHaveLength(1);
    expect(within(groups[0]).getAllByTestId("project-switcher-item")).toHaveLength(2);
  });

  it("filters as you type, without accents, and says when nothing matches", () => {
    renderList();
    const box = screen.getByTestId("project-switcher-search");
    fireEvent.change(box, { target: { value: "nha 5" } });
    expect(screen.getAllByTestId("project-switcher-item").map((el) => el.textContent)).toEqual([
      expect.stringContaining("Nhà 5 – Vitry"),
    ]);
    expect(screen.getAllByTestId("project-switcher-group")).toHaveLength(1);
    fireEvent.change(box, { target: { value: "lyon" } });
    expect(screen.queryAllByTestId("project-switcher-item")).toHaveLength(0);
    expect(screen.getByRole("status")).toHaveTextContent("projectSwitcher.noMatch");
  });

  it("keeps letters in the box (no type-to-jump) and selects a site", () => {
    const onSelect = renderList();
    const box = screen.getByTestId("project-switcher-search");
    box.focus();
    fireEvent.keyDown(box, { key: "v" });
    expect(document.activeElement).toBe(box);
    fireEvent.click(screen.getByText("Villa Boulogne"));
    expect(onSelect).toHaveBeenCalledWith("s3");
  });

  it("wraps long names and addresses to two lines instead of cutting them", () => {
    renderList();
    const address = screen.getByText("4 allée des Tilleuls, 94120 Fontenay-sous-Bois");
    expect(address.className).toContain("line-clamp-2");
    expect(address.className).not.toContain("truncate");
  });

  it("one company: no heading and no search", () => {
    renderList(SITES.filter((s) => s.company_id === "c-ma"));
    expect(screen.queryByTestId("project-switcher-search")).toBeNull();
    expect(screen.queryByText("Xây Dựng Minh An")).toBeNull();
    expect(screen.getAllByTestId("project-switcher-item")).toHaveLength(2);
  });
});
