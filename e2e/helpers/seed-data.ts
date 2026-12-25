import type { Persona } from "./stack";

/**
 * What the back end's seed scripts create (`scripts/seed.py --all` and `seed_users.py --with-ops`),
 * in one place so that a change to the seed is fixed once.
 */

/** Sign-in numbers. Sign-in is phone + SMS code only. */
export const PHONES: Record<Persona, string> = {
  /** Admin of the demo company, on every seeded project. */
  admin: "+33612345678",
  /** Folio's support team: the only persona that sees every company and "Users & Roles". */
  ops: "+33600000001",
  /** A plain member of the demo company. */
  eve: "+33600000007",
};

/** The API accepts this code instead of a real SMS, and only outside production. */
export const OTP_TEST_CODE = "424242";

export const SEED_USERS = {
  managerAlice: "manager.alice@example.com",
  userDave: "user.dave@example.com",
} as const;

export const SEED_PROJECTS = {
  downtown: "Downtown Office Tower",
  riverside: "Riverside Apartments",
  mall: "Shopping Mall Renovation",
} as const;

/** Expense numbers look like INV-2026-0001. */
export const INVOICE_NUMBER_RE = /INV-\d{4}-\d{4}/;
