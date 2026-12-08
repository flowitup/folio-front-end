import { projectMatchesSearch } from "@/lib/projects/project-display-name";

/** A site as the switcher needs it. */
export interface SwitcherProject {
  id: string;
  name: string;
  address?: string | null;
  company_id?: string | null;
}

/** A company as the user's session knows it. */
export interface SwitcherCompany {
  id: string;
  legal_name: string;
  is_primary?: boolean;
}

export interface SwitcherGroup<P extends SwitcherProject> {
  /** The company's id; null for sites without a company. */
  companyId: string | null;
  /**
   * The company's name, or null when the session does not know it (no
   * company, or a site shared with the user by a company they are not in).
   */
  companyName: string | null;
  projects: P[];
}

/**
 * The site switcher's list (L25, J3-007). When the user's sites belong to two
 * companies or more, they are grouped by company, the company named once at the
 * head of its group, and the list gets a search box; otherwise one group, no
 * heading, no search (`grouped` false). The search folds case and accents
 * ("vitry" finds "Vitry", "duong" finds "Đường") and matches the site's name
 * or address. Groups: the primary company first, then by name, the sites whose
 * company is unknown last; sites keep the API's order inside a group. Groups
 * with no match are left out.
 */
export function switcherGroups<P extends SwitcherProject>(
  projects: readonly P[],
  companies: readonly SwitcherCompany[] | undefined,
  search: string,
): { grouped: boolean; groups: SwitcherGroup<P>[] } {
  const keyOf = (p: P) => p.company_id ?? null;
  const companyIds = new Set(projects.map(keyOf));
  const grouped = companyIds.size >= 2;
  const matches = grouped ? projects.filter((p) => projectMatchesSearch(p, search)) : [...projects];
  if (!grouped) {
    return { grouped, groups: [{ companyId: null, companyName: null, projects: matches }] };
  }
  const byId = new Map((companies ?? []).map((c) => [c.id, c]));
  const groups = new Map<string | null, SwitcherGroup<P>>();
  for (const p of matches) {
    const id = keyOf(p);
    // A company the session does not know joins the "other sites" group.
    const known = id !== null && byId.has(id) ? id : null;
    let g = groups.get(known);
    if (!g) {
      g = { companyId: known, companyName: known ? byId.get(known)!.legal_name : null, projects: [] };
      groups.set(known, g);
    }
    g.projects.push(p);
  }
  const rank = (g: SwitcherGroup<P>) =>
    g.companyId === null ? 2 : byId.get(g.companyId)?.is_primary ? 0 : 1;
  const ordered = [...groups.values()].sort(
    (a, b) =>
      rank(a) - rank(b) ||
      (a.companyName ?? "").localeCompare(b.companyName ?? "", undefined, { sensitivity: "base" }),
  );
  return { grouped, groups: ordered };
}
