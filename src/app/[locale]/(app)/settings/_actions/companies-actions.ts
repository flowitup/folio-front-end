"use server";

/**
 * Companies server actions.
 *
 * Each action wraps a server-only API client call and returns a discriminated
 * union: { ok: true, data } | { ok: false, error: { code, message } }.
 *
 * Special-case error codes surfaced to callers:
 * - 'company_already_attached'    — user already belongs to this company (409)
 * - 'last_admin'                  — leave/demote/remove would leave no admin (409)
 * - 'forbidden_admin_required'    — admin-only endpoint called by non-admin (403)
 */

import { getLocale, getTranslations } from "next-intl/server";
import {
  fetchMyCompanies,
  fetchAllCompanies,
  fetchCompany,
  createCompany,
  updateCompany,
  deleteCompany,
  setPrimaryCompany,
  detachCompany,
} from "@/lib/api/companies/companies";
import {
  fetchAttachedUsers,
  bootAttachedUser,
  setMemberRole,
} from "@/lib/api/companies/attached-users";
import {
  setJoinCode,
  revokeJoinCode,
  joinCompanyByCode,
} from "@/lib/api/companies/join-code";
import { normalizeJoinCode } from "@/lib/companies/join-code";
import { getSession } from "@/lib/auth/session";
import type { Company, MyCompany, AttachedUser, CompanyRole } from "@/types/companies";
import type { CreateCompanyPayload, UpdateCompanyPayload } from "@/lib/api/companies/companies";

// ---------------------------------------------------------------------------
// Shared result type (re-exported so callers can type-narrow)
// ---------------------------------------------------------------------------

// `error.fields`: on a validation error, the request fields the API rejected.
export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: string; message: string; fields?: string[] } };

// Defense-in-depth: every action checks for a session locally before
// touching the BE. Keeps the action endpoint inert when no cookie is
// present, independent of any BE auth regression.
async function requireSession(): Promise<
  { ok: true } | { ok: false; error: { code: string; message: string } }
> {
  const session = await getSession();
  if (!session?.accessToken) {
    const t = await getTranslations("companies.errors");
    return { ok: false, error: { code: "unauthorized", message: t("unauthorized") } };
  }
  return { ok: true };
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(value: string): boolean {
  return UUID_RE.test(value);
}

async function invalid(): Promise<{
  ok: false;
  error: { code: string; message: string };
}> {
  const t = await getTranslations("companies.errors");
  return { ok: false, error: { code: "validation", message: t("validation") } };
}

// ---------------------------------------------------------------------------
// Internal error classifier
// ---------------------------------------------------------------------------

/**
 * Classify a backend error into a stable code + a localized user-facing message.
 *
 * Messages resolve through `getTranslations("companies.errors")` so the toast
 * surfaced in the UI always matches the active locale. Backend `body.message`
 * is intentionally NOT surfaced — the BE is not localized today, so trusting it
 * would leak English into fr/vi views and defeat the i18n parity guarantee.
 */
async function classifyBackendError(
  err: unknown
): Promise<{ code: string; message: string }> {
  const e = err as {
    status?: number;
    body?: Record<string, unknown> | null;
    message?: string;
  };
  const status = e.status;
  const body = e.body ?? {};
  const reason = typeof body["reason"] === "string" ? body["reason"] : "";

  const t = await getTranslations("companies.errors");

  // 403 — admin-only endpoint
  if (status === 403) {
    return { code: "forbidden_admin_required", message: t("forbiddenAdminRequired") };
  }

  // 409 conflicts — discriminate by reason
  if (status === 409) {
    if (reason === "company_already_attached") {
      return { code: "company_already_attached", message: t("companyAlreadyAttached") };
    }
    // Leave, demote or remove would leave the company without an admin.
    if (reason === "last_admin") {
      return { code: "last_admin", message: t("lastAdmin") };
    }
    return { code: "conflict", message: t("conflict") };
  }

  if (status === 400 || status === 422) {
    return { code: "validation", message: t("validation") };
  }
  if (status === 401) {
    return { code: "unauthorized", message: t("unauthorized") };
  }
  if (status === 404) {
    return { code: "not_found", message: t("notFound") };
  }
  if (status === 429) {
    return { code: "rate_limited", message: t("rateLimited") };
  }

  return { code: "generic", message: t("generic") };
}

/** The top-level fields a 422 body names (`details[].loc[0]`), without duplicates. */
function rejectedFields(err: unknown): string[] {
  const details = (err as { body?: { details?: unknown } | null }).body?.details;
  if (!Array.isArray(details)) return [];
  const fields = details.map((d) => {
    const loc = (d as { loc?: unknown } | null)?.loc;
    return Array.isArray(loc) && typeof loc[0] === "string" ? loc[0] : null;
  });
  return [...new Set(fields.filter((f): f is string => f !== null))];
}

// ---------------------------------------------------------------------------
// Company CRUD actions
// ---------------------------------------------------------------------------

export async function fetchMyCompaniesAction(): Promise<ActionResult<MyCompany[]>> {
  const auth = await requireSession();
  if (!auth.ok) return auth;
  try {
    const data = await fetchMyCompanies();
    return { ok: true, data };
  } catch (err) {
    return { ok: false, error: await classifyBackendError(err) };
  }
}

/**
 * One company, as GET /companies/<id> sends it: with `legal_mentions_schema`, the
 * registry the legal-lines form (C3) is drawn from, which the list does not carry.
 */
export async function fetchCompanyAction(id: string): Promise<ActionResult<Company>> {
  const auth = await requireSession();
  if (!auth.ok) return auth;
  if (!isUuid(id)) return invalid();
  try {
    const data = await fetchCompany(id);
    return { ok: true, data };
  } catch (err) {
    return { ok: false, error: await classifyBackendError(err) };
  }
}

export async function fetchAllCompaniesAction(opts?: {
  limit?: number;
  offset?: number;
}): Promise<ActionResult<{ items: Company[]; total: number }>> {
  const auth = await requireSession();
  if (!auth.ok) return auth;
  try {
    const data = await fetchAllCompanies(opts);
    return { ok: true, data };
  } catch (err) {
    return { ok: false, error: await classifyBackendError(err) };
  }
}

export async function createCompanyAction(
  payload: CreateCompanyPayload
): Promise<ActionResult<Company>> {
  const auth = await requireSession();
  if (!auth.ok) return auth;
  try {
    // The UI language names the company's default labor roles.
    const locale = await getLocale().catch(() => undefined);
    const data = await createCompany(payload, locale);
    return { ok: true, data };
  } catch (err) {
    return { ok: false, error: await classifyBackendError(err) };
  }
}

export async function updateCompanyAction(
  id: string,
  payload: UpdateCompanyPayload
): Promise<ActionResult<Company>> {
  const auth = await requireSession();
  if (!auth.ok) return auth;
  if (!isUuid(id)) return invalid();
  try {
    const data = await updateCompany(id, payload);
    return { ok: true, data };
  } catch (err) {
    const error = await classifyBackendError(err);
    // Name the rejected fields so the form can mark them, not just toast.
    if (error.code === "validation") {
      const fields = rejectedFields(err);
      if (fields.length > 0) return { ok: false, error: { ...error, fields } };
    }
    return { ok: false, error };
  }
}

export async function deleteCompanyAction(id: string): Promise<ActionResult<void>> {
  const auth = await requireSession();
  if (!auth.ok) return auth;
  if (!isUuid(id)) return invalid();
  try {
    await deleteCompany(id);
    return { ok: true, data: undefined };
  } catch (err) {
    return { ok: false, error: await classifyBackendError(err) };
  }
}

export async function setPrimaryCompanyAction(id: string): Promise<ActionResult<void>> {
  const auth = await requireSession();
  if (!auth.ok) return auth;
  if (!isUuid(id)) return invalid();
  try {
    await setPrimaryCompany(id);
    return { ok: true, data: undefined };
  } catch (err) {
    return { ok: false, error: await classifyBackendError(err) };
  }
}

export async function detachCompanyAction(id: string): Promise<ActionResult<void>> {
  const auth = await requireSession();
  if (!auth.ok) return auth;
  if (!isUuid(id)) return invalid();
  try {
    await detachCompany(id);
    return { ok: true, data: undefined };
  } catch (err) {
    return { ok: false, error: await classifyBackendError(err) };
  }
}

// ---------------------------------------------------------------------------
// Join-code actions (reusable company code, superadmin-managed)
// ---------------------------------------------------------------------------

/** Create or renew the company's join code; returns the new plaintext code. */
export async function setJoinCodeAction(companyId: string): Promise<ActionResult<string>> {
  const auth = await requireSession();
  if (!auth.ok) return auth;
  if (!isUuid(companyId)) return invalid();
  try {
    const data = await setJoinCode(companyId);
    return { ok: true, data };
  } catch (err) {
    return { ok: false, error: await classifyBackendError(err) };
  }
}

export async function revokeJoinCodeAction(companyId: string): Promise<ActionResult<void>> {
  const auth = await requireSession();
  if (!auth.ok) return auth;
  if (!isUuid(companyId)) return invalid();
  try {
    await revokeJoinCode(companyId);
    return { ok: true, data: undefined };
  } catch (err) {
    return { ok: false, error: await classifyBackendError(err) };
  }
}

/** Join a company as member with its code (dashes/case tolerated). Unknown code → not_found. */
export async function joinCompanyByCodeAction(code: string): Promise<ActionResult<Company>> {
  const auth = await requireSession();
  if (!auth.ok) return auth;
  const normalized = typeof code === "string" ? normalizeJoinCode(code) : "";
  if (normalized.length > 0 && normalized.length < 8) {
    // Company codes are 8 characters: say so, not "validation error".
    const t = await getTranslations("companies.errors");
    return { ok: false, error: { code: "code_length", message: t("joinCodeLength") } };
  }
  if (normalized.length < 4 || normalized.length > 32) return invalid();
  try {
    const data = await joinCompanyByCode(normalized);
    return { ok: true, data };
  } catch (err) {
    const error = await classifyBackendError(err);
    // Here a 404 means the code matches no company — say that, not the
    // generic "requested resource was not found".
    if (error.code === "not_found") {
      const t = await getTranslations("companies.errors");
      return { ok: false, error: { code: "invalid_join_code", message: t("invalidJoinCode") } };
    }
    return { ok: false, error };
  }
}

// ---------------------------------------------------------------------------
// Attached-users actions
// ---------------------------------------------------------------------------

export async function fetchAttachedUsersAction(
  companyId: string
): Promise<ActionResult<AttachedUser[]>> {
  const auth = await requireSession();
  if (!auth.ok) return auth;
  if (!isUuid(companyId)) return invalid();
  try {
    const data = await fetchAttachedUsers(companyId);
    return { ok: true, data };
  } catch (err) {
    return { ok: false, error: await classifyBackendError(err) };
  }
}

export async function bootAttachedUserAction(
  companyId: string,
  userId: string
): Promise<ActionResult<void>> {
  const auth = await requireSession();
  if (!auth.ok) return auth;
  if (!isUuid(companyId) || !isUuid(userId)) return invalid();
  try {
    await bootAttachedUser(companyId, userId);
    return { ok: true, data: undefined };
  } catch (err) {
    return { ok: false, error: await classifyBackendError(err) };
  }
}

export async function setMemberRoleAction(
  companyId: string,
  userId: string,
  role: CompanyRole
): Promise<ActionResult<void>> {
  const auth = await requireSession();
  if (!auth.ok) return auth;
  if (!isUuid(companyId) || !isUuid(userId)) return invalid();
  if (role !== "admin" && role !== "manager" && role !== "member") return invalid();
  try {
    await setMemberRole(companyId, userId, role);
    return { ok: true, data: undefined };
  } catch (err) {
    return { ok: false, error: await classifyBackendError(err) };
  }
}
