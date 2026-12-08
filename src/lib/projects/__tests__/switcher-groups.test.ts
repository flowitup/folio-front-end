import { describe, it, expect } from "vitest";
import { switcherGroups } from "../switcher-groups";

const MINH_AN = { id: "c-ma", legal_name: "Xây Dựng Minh An", is_primary: true };
const DEMO = { id: "c-demo", legal_name: "Folio Demo SARL", is_primary: false };
const site = (id: string, name: string, company_id: string | null, address: string | null = null) => ({
  id,
  name,
  address,
  company_id,
});
const SITES = [
  site("s1", "Shopping Mall Renovation", "c-demo"),
  site("s2", "Nhà 5 – Vitry", "c-ma", "5 Rue Đường Lê, 94400 Vitry"),
  site("s3", "Villa Boulogne", "c-ma"),
  site("s4", "Bureau Paris", "c-demo"),
];

describe("switcherGroups (L25, J3-007)", () => {
  it("one company: one group, no heading, no search", () => {
    const r = switcherGroups([SITES[1], SITES[2]], [MINH_AN], "zzz");
    expect(r.grouped).toBe(false);
    expect(r.groups).toHaveLength(1);
    // The search is not offered, so it filters nothing.
    expect(r.groups[0].projects.map((p) => p.id)).toEqual(["s2", "s3"]);
  });

  it("two companies: one group per company, the primary first, the API order inside", () => {
    const r = switcherGroups(SITES, [DEMO, MINH_AN], "");
    expect(r.grouped).toBe(true);
    expect(r.groups.map((g) => g.companyName)).toEqual(["Xây Dựng Minh An", "Folio Demo SARL"]);
    expect(r.groups.map((g) => g.projects.map((p) => p.id))).toEqual([["s2", "s3"], ["s1", "s4"]]);
  });

  it("each company is named once, and every site appears exactly once", () => {
    const r = switcherGroups(SITES, [DEMO, MINH_AN], "");
    const names = r.groups.map((g) => g.companyName);
    expect(new Set(names).size).toBe(names.length);
    expect(r.groups.flatMap((g) => g.projects).map((p) => p.id).sort()).toEqual(["s1", "s2", "s3", "s4"]);
  });

  it("search folds accents, đ and case, on the name or the address", () => {
    expect(switcherGroups(SITES, [DEMO, MINH_AN], "VITRY").groups.flatMap((g) => g.projects.map((p) => p.id))).toEqual(["s2"]);
    expect(switcherGroups(SITES, [DEMO, MINH_AN], "duong le").groups.flatMap((g) => g.projects.map((p) => p.id))).toEqual(["s2"]);
    expect(switcherGroups(SITES, [DEMO, MINH_AN], "nha 5").groups.flatMap((g) => g.projects.map((p) => p.id))).toEqual(["s2"]);
  });

  it("leaves out groups without a match, and returns none when nothing matches", () => {
    const r = switcherGroups(SITES, [DEMO, MINH_AN], "boulogne");
    expect(r.groups.map((g) => g.companyName)).toEqual(["Xây Dựng Minh An"]);
    expect(switcherGroups(SITES, [DEMO, MINH_AN], "lyon").groups).toEqual([]);
  });

  it("puts sites of a company the session does not know, or of none, in a last group without a name", () => {
    const r = switcherGroups([...SITES, site("s5", "Chantier partagé", "c-other"), site("s6", "Old", null)], [DEMO, MINH_AN], "");
    const last = r.groups[r.groups.length - 1];
    expect(last.companyId).toBeNull();
    expect(last.companyName).toBeNull();
    expect(last.projects.map((p) => p.id)).toEqual(["s5", "s6"]);
  });
});
