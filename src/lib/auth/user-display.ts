/**
 * How a user is labelled in the UI.
 *
 * Phone sign-ups have no real e-mail: the backend mints a synthetic
 * `phone-<number>@no-email.folio.flowitup.com` address (otp_login.py). That
 * address is an internal identifier and must never be shown as if it were
 * the person's e-mail, nor used for their initial (every such account would
 * read "P"). The name the user gave wins, then their phone, then a real e-mail.
 */

import { formatFrenchPhone } from "./phone-number";

const PLACEHOLDER_EMAIL = /@no-email\.folio\.flowitup\.com$/i;
/** The backend builds the address as `phone-<E.164 digits>@…`. */
const PLACEHOLDER_PHONE = /^phone-(\d{6,15})@/i;

type UserLike = {
  display_name?: string | null;
  email?: string | null;
  phone?: string | null;
};

/** True for the synthetic address the backend gives phone-only accounts. */
export function isPlaceholderEmail(email: string | null | undefined): boolean {
  return !!email && PLACEHOLDER_EMAIL.test(email.trim());
}

function phoneFromPlaceholder(email: string | null | undefined): string {
  if (!isPlaceholderEmail(email)) return "";
  const match = PLACEHOLDER_PHONE.exec(email!.trim());
  return match ? `+${match[1]}` : "";
}

/** The user's real e-mail, or "" for a phone-only account. */
export function realEmail(user: UserLike | null | undefined): string {
  const email = user?.email?.trim() ?? "";
  return isPlaceholderEmail(email) ? "" : email;
}

/** How to reach the user: a real e-mail, else their phone, else "". */
export function userContact(user: UserLike | null | undefined): string {
  const email = realEmail(user);
  if (email) return email;
  // Payloads that carry no phone (project members) still hold it in the
  // synthetic address.
  const phone = user?.phone?.trim() || phoneFromPlaceholder(user?.email);
  return phone ? formatFrenchPhone(phone) : "";
}

/** Display label: the user's name, else their contact, else "". */
export function userDisplayName(user: UserLike | null | undefined): string {
  return user?.display_name?.trim() || userContact(user);
}

/** A person's company role, as GET /projects/<id>/members gives it. */
export type MemberRole = "admin" | "manager" | "member";

/**
 * Label for a person on a project team: their name, else their contact, else
 * the word for their company role, the one the members table shows ("Quản trị
 * viên", "Quản lý", "Thành viên"; `members.roles.*`). A worker gets the other
 * members' e-mail and phone as null (D1), so an account without a name has
 * nothing else to read by: never an id, never an empty label. A row without a
 * role (no longer in the company) reads as a member.
 */
export function memberLabel(
  user: (UserLike & { role_name?: MemberRole | null }) | null | undefined,
  roleWord: (role: MemberRole) => string
): string {
  return userDisplayName(user) || roleWord(user?.role_name ?? "member");
}

/** One-letter avatar initial, "·" when there is nothing to show. */
export function userInitial(user: UserLike | null | undefined): string {
  const label = user?.display_name?.trim() || realEmail(user);
  return label ? label.charAt(0).toUpperCase() : "·";
}
