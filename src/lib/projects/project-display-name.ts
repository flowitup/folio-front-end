import { foldForSearch } from "@/lib/utils/fold-for-search";

/**
 * How a project is named everywhere in the UI (cards, switchers, dialogs,
 * pickers, the bell, chat and documents): its NAME first, its site address
 * second. A project created without a name is named after its address by the
 * API, so the name is never blank in practice; the address is only the fallback
 * for a blank name, so nothing ever renders empty.
 */
export function projectDisplayName(project: {
  name: string;
  address?: string | null;
}): string {
  const name = project.name?.trim();
  if (name) return name;
  return project.address?.trim() ?? "";
}

/**
 * The second line under a project's name: its site address, or null when the
 * address is missing or already is the name (a project created without a name).
 */
export function projectSecondaryLabel(project: {
  name: string;
  address?: string | null;
}): string | null {
  const address = project.address?.trim();
  if (!address) return null;
  return address === projectDisplayName(project) ? null : address;
}

/**
 * How a switcher draws a long name that reads as an address ("14 Rue
 * Florentin, 94110 Arcueil, Val-de-Marne"): the part up to the first comma on
 * the first line, the rest on a lighter line under it, instead of one block
 * wrapped wherever the width runs out. Presentation only, and no character is
 * dropped: `head + " " + tail` is the name. A name shorter than `minLength`
 * (it fits one line) or without a comma is not split (`tail` is null).
 */
export function projectNameLines(
  name: string,
  minLength = 24,
): { head: string; tail: string | null } {
  if (name.length < minLength) return { head: name, tail: null };
  const comma = /,\s+/.exec(name);
  if (!comma) return { head: name, tail: null };
  const head = name.slice(0, comma.index + 1);
  const tail = name.slice(comma.index + comma[0].length);
  return tail ? { head, tail } : { head: name, tail: null };
}

/** Accent- and case-insensitive match of a search string against the name OR the address. */
export function projectMatchesSearch(
  project: { name: string; address?: string | null },
  search: string,
): boolean {
  const needle = foldForSearch(search.trim());
  if (!needle) return true;
  return (
    foldForSearch(project.name ?? "").includes(needle) ||
    foldForSearch(project.address ?? "").includes(needle)
  );
}
