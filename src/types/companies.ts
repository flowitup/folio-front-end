/**
 * Company domain types — multi-company profiles feature.
 * Sensitive fields (siret, tva_number, iban, bic) are returned either in full
 * or masked (e.g. "····5678") depending on the caller's role; the type always
 * accepts both forms as a plain string (or null when unset).
 */

/** C3 (S3-BE-3): where a legal line prints. */
export type LegalMentionPrintsOn = "devis" | "facture" | "both";

/** C3: one of the company's free lines ("Autres mentions", at most five). */
export interface LegalMentionExtraLine {
  text: string;
  prints_on: LegalMentionPrintsOn;
}

/**
 * C3: a company's legal lines as the API stores them: registry keys with a filled
 * value, plus `extra_lines` when one is filled. PUT replaces every line; `{}` clears.
 */
export interface LegalMentions {
  [key: string]: string | LegalMentionExtraLine[] | undefined;
  extra_lines?: LegalMentionExtraLine[];
}

/** C3: one known legal line of the back-end registry (`app/domain/billing/legal_mentions.py`). */
export interface LegalMentionsSchemaField {
  key: string;
  /** The French legal term, shown in brackets after the field's label. */
  name: string;
  /** The French label printed before the value ("" = the value prints alone). */
  label: string;
  prints_on: LegalMentionPrintsOn;
  max_length: number;
  order: number;
}

export interface LegalMentionsSchema {
  fields: LegalMentionsSchemaField[];
  extra_lines: {
    key: string;
    max_lines: number;
    max_length: number;
    prints_on: LegalMentionPrintsOn[];
  };
}

export interface Company {
  id: string;
  legal_name: string;
  address: string;
  /** Full value for admins/owners; masked for other attached users. Null when unset. */
  siret: string | null;
  tva_number: string | null;
  iban: string | null;
  bic: string | null;
  /** Never sensitive — always the full URL or null. */
  logo_url: string | null;
  default_payment_terms: string | null;
  prefix_override: string | null;
  /**
   * Reusable 8-character code members type on the mobile app to join the company.
   * Present only for superadmins (stripped for everyone else); null when none is active.
   */
  join_code?: string | null;
  /** Sections the company hides from every member's navigation (see lib/companies/hidden-sections). */
  hidden_sections?: string[];
  /**
   * C3 (S3-BE-3): the legal lines the company prints on its NEW quotes and invoices,
   * stored form (only the filled keys, then `extra_lines`). Sent by GET /companies and
   * GET /companies/<id>; absent from an API older than S3-BE-3.
   */
  legal_mentions?: LegalMentions;
  /** C3: the registry the form is drawn from. Sent by GET /companies/<id> only. */
  legal_mentions_schema?: LegalMentionsSchema;
  created_by: string;
  created_at: string;
  updated_at: string;
}

/**
 * Per-company role (roles-permissions-redesign: company is the tenant).
 * admin governs billing + member management + implicit rights on every
 * company project; manager/member are per-project assigned (see
 * `src/lib/auth/permissions.ts`).
 */
export type CompanyRole = "admin" | "manager" | "member";

/** Company as seen from the current user's attachment (includes relationship fields). */
export interface MyCompany extends Company {
  is_primary: boolean;
  attached_at: string;
  /** Caller's role in this company. Only "admin" may see/manage its billing. */
  role: CompanyRole;
  /**
   * What the caller may do in THIS company (role + grants), from GET /companies.
   * Gate company-scoped actions (library, inventory) on it, not on the session's
   * global `permissions`, which describe the primary company only (or the union of
   * every company when there is none).
   */
  permissions?: string[];
}

/** User attached to a company (returned by GET /companies/<id>/attached-users). */
export interface AttachedUser {
  user_id: string;
  email: string;
  display_name: string | null;
  /** Phone-only sign-in rollout: null until the user sets one. */
  phone: string | null;
  is_primary: boolean;
  attached_at: string;
  /** Per-company role; only "admin" can see/manage the company's billing. */
  role: CompanyRole;
  /**
   * Companies this user is attached to, scoped to the ones the CALLER
   * administers (never a cross-tenant leak of a company the caller cannot
   * see). Optional — callers of the platform-ops attached-users list that
   * predate this field never set it; treat a missing value as `[]`.
   */
  companies?: { id: string; legal_name: string }[];
  /**
   * This company's projects the user is assigned to. Authoritative for every
   * attached account: the directory only carries assignments for people who
   * also hold a `company_persons` profile, which pre-directory accounts do
   * not. Optional — treat a missing value as `[]`.
   */
  assigned_project_ids?: string[];
}
