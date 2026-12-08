/**
 * D1 (owner card, 17:36Z): a worker gets only names and roles; the other
 * members' e-mail and phone come back as null. A teammate without a name then
 * reads by the word the members table uses for their role, in each language:
 * never an empty label, never an id. No new text: `members.roles.*`.
 */
import { describe, it, expect } from "vitest";
import viMessages from "@/messages/vi.json";
import en from "@/messages/en.json";
import fr from "@/messages/fr.json";
import { memberLabel, type MemberRole } from "../user-display";

const LOCALES = [
  ["vi", viMessages.members.roles],
  ["en", en.members.roles],
  ["fr", fr.members.roles],
] as const;

/** A worker's view of a teammate (D1): no name, no e-mail, no phone. */
const nameless = (id: string, role_name: MemberRole | null) => ({
  id,
  display_name: null,
  email: null,
  phone: null,
  role_name,
});

describe("memberLabel", () => {
  it.each(LOCALES)("reads a nameless teammate by the members table's role word (%s)", (_locale, roles) => {
    const roleWord = (role: MemberRole) => roles[role];
    expect(memberLabel(nameless("u-a", "admin"), roleWord)).toBe(roles.admin);
    expect(memberLabel(nameless("u-m", "manager"), roleWord)).toBe(roles.manager);
    expect(memberLabel(nameless("u-w", "member"), roleWord)).toBe(roles.member);
    // No longer in the company: still on the team, read as a member.
    expect(memberLabel(nameless("u-x", null), roleWord)).toBe(roles.member);
    expect(memberLabel({ ...nameless("u-y", "manager"), display_name: "   " }, roleWord)).toBe(roles.manager);
  });

  it("is never empty and never the id", () => {
    const roleWord = (role: MemberRole) => en.members.roles[role];
    for (const role of ["admin", "manager", "member", null] as const) {
      const label = memberLabel(nameless("3f2a9c1e-0000-4000-8000-000000000001", role), roleWord);
      expect(label.trim()).not.toBe("");
      expect(label).not.toContain("3f2a9c1e");
    }
  });

  it("keeps the name, then the contact, as before (admins and managers still get contacts)", () => {
    const roleWord = (role: MemberRole) => en.members.roles[role];
    expect(memberLabel({ display_name: "Dave Martin", email: null, role_name: "member" }, roleWord)).toBe("Dave Martin");
    expect(memberLabel({ display_name: null, email: "dave@example.com", role_name: "member" }, roleWord)).toBe(
      "dave@example.com"
    );
    // A phone-only account reads by its phone, never by its synthetic address.
    expect(
      memberLabel(
        { display_name: null, email: "phone-33600000097@no-email.folio.flowitup.com", role_name: "manager" },
        roleWord
      )
    ).toBe("+33 6 00 00 00 97");
  });
});
