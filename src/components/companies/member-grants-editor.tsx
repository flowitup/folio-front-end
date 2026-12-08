"use client";

/**
 * MemberGrantsEditor — D8 grant/deny editor for one manager/member.
 *
 * Lists existing rows as chips (permission + effect + scope), lets the admin
 * add a new grant/deny picked from the backend's whitelist (`customisable`,
 * scoped company-wide or to one of the caller's projects — reuses
 * `useProject()` since `GET /projects` is already company-scoped), and
 * removes rows. Resolution order (backend): company-wide grant → project
 * grant → company-wide deny → project deny (deny always wins).
 */

import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Check, Loader2, Minus, Plus, X } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useProject } from "@/context/ProjectContext";
import {
  listMemberGrantsAction,
  setMemberGrantAction,
  removeMemberGrantAction,
} from "@/app/[locale]/(app)/settings/_actions/company-settings-actions";
import type { GrantEffect, MemberGrantRow } from "@/lib/api/member-grants";
import { projectDisplayName } from "@/lib/projects/project-display-name";
import type { AttachedUser } from "@/types/companies";
import { userDisplayName } from "@/lib/auth/user-display";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  companyId: string;
  target: AttachedUser;
}

const COMPANY_WIDE = "__company_wide__";

// Mirrors app/domain/authz/matrix.py::CUSTOMISABLE_PERMISSIONS exactly — the
// backend is the authority on which permissions are D8-customisable; this
// list only decides whether a localized label exists for one. An unlisted
// permission (whitelist grew server-side before i18n caught up) falls back
// to the raw permission string rather than crashing on a missing message key.
const LABELED_PERMISSIONS = new Set([
  "project:update",
  "project:invite",
  "project:manage_users",
  "project:manage_labor",
  "project:manage_invoices",
  "project:log_own_attendance",
  "bibliotheque:manage",
  "inventory:manage",
  "project:view_pay",
  "project:view_budget",
]);

// What the role itself allows on a site the person is assigned to, among the
// permissions this dialog can change (J3-021: the dialog shows it, read only,
// so a grant or a deny is not guesswork). Mirrors app/domain/authz/matrix.py:
// MANAGER_PROJECT_PERMISSIONS and MEMBER_PROJECT_PERMISSIONS, each crossed with
// CUSTOMISABLE_PERMISSIONS. Admins are never customised, so they have no row.
export const ROLE_BASE_PERMISSIONS: Readonly<Record<"manager" | "member", ReadonlySet<string>>> = {
  manager: new Set([
    "project:update",
    "project:invite",
    "project:manage_users",
    "project:manage_labor",
    "project:manage_invoices",
    "project:log_own_attendance",
    "bibliotheque:manage",
    "inventory:manage",
    "project:view_pay",
  ]),
  member: new Set(["project:log_own_attendance"]),
};

export function MemberGrantsEditor({ open, onOpenChange, companyId, target }: Props) {
  const t = useTranslations("companySettings.grants");
  const tBase = useTranslations("grantsRoleBase");
  const tMembers = useTranslations("companySettings.members");
  const { projects: allProjects, refetch: refetchProjects } = useProject();
  // Project-scoped grants must only offer projects belonging to THIS
  // company — useProject() returns every project visible to the caller
  // (all their companies). `company_id` on the list payload is optional
  // (parallel BE rollout, D2/D3 phase) — filter by it once it's present;
  // until then fall back to showing every visible project rather than an
  // empty picker (temporary, matches the pre-rollout behavior).
  const projectsHaveCompanyId = allProjects.some((p) => p.company_id !== undefined);
  const projects = projectsHaveCompanyId
    ? allProjects.filter((p) => p.company_id === companyId)
    : allProjects;

  const [grants, setGrants] = useState<MemberGrantRow[]>([]);
  const [customisable, setCustomisable] = useState<string[]>([]);
  // Library/inventory permissions are only checked company-wide by the backend,
  // which refuses a project scope for them.
  const [companyWideOnly, setCompanyWideOnly] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isMutating, setIsMutating] = useState(false);

  const [newPermission, setNewPermission] = useState("");
  const [newEffect, setNewEffect] = useState<GrantEffect>("grant");
  const [newScope, setNewScope] = useState<string>(COMPANY_WIDE);
  const scopeLocked = companyWideOnly.includes(newPermission);
  const effectiveScope = scopeLocked ? COMPANY_WIDE : newScope;

  const load = useCallback(async () => {
    setIsLoading(true);
    try {
      const result = await listMemberGrantsAction(companyId, target.user_id);
      if (result.ok) {
        setGrants(result.data.grants);
        setCustomisable(result.data.customisable);
        setCompanyWideOnly(result.data.company_wide_only ?? []);
        setNewPermission((prev) => prev || result.data.customisable[0] || "");
      } else {
        toast.error(result.error.message);
      }
    } finally {
      setIsLoading(false);
    }
  }, [companyId, target.user_id]);

  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  // The scope picker offers the shared project list: refresh it when the editor opens, so a
  // project created elsewhere since the page loaded can be picked.
  useEffect(() => {
    if (open) void refetchProjects({ silent: true });
  }, [open, refetchProjects]);

  function projectName(id: string | null): string {
    if (!id) return t("scopeCompanyWide");
    const project = projects.find((p) => p.id === id);
    return project ? projectDisplayName(project) : id;
  }

  function permissionLabel(permission: string): string {
    const key = permission.replace(":", "_");
    return LABELED_PERMISSIONS.has(permission) ? t(`permission.${key}`) : permission;
  }

  // The chip truncates, so the full text has to stay reachable on hover.
  function chipTitle(row: MemberGrantRow): string {
    const effect = row.effect === "deny" ? t("effectDeny") : t("effectGrant");
    return `${effect}: ${permissionLabel(row.permission)} · ${projectName(row.project_id)}`;
  }

  // The role's own rights, read only: only for a manager or a member, and only the
  // permissions the dialog knows a label for (an unknown one would read as "no").
  const roleBase = target.role === "manager" || target.role === "member" ? ROLE_BASE_PERMISSIONS[target.role] : null;
  const roleName = target.role === "manager" ? tMembers("roleManager") : tMembers("roleMember");
  const roleBaseRows = roleBase ? customisable.filter((p) => LABELED_PERMISSIONS.has(p)) : [];

  // A pay deny also takes labor management away (it shows every rate): say so.
  const showViewPayDenyHint =
    (newPermission === "project:view_pay" && newEffect === "deny") ||
    grants.some((row) => row.permission === "project:view_pay" && row.effect === "deny");

  async function handleAdd() {
    if (!newPermission || isMutating) return;
    setIsMutating(true);
    try {
      const projectId = effectiveScope === COMPANY_WIDE ? null : effectiveScope;
      const result = await setMemberGrantAction(companyId, target.user_id, newPermission, newEffect, projectId);
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      toast.success(t("savedToast"));
      await load();
    } finally {
      setIsMutating(false);
    }
  }

  async function handleRemove(row: MemberGrantRow) {
    setIsMutating(true);
    try {
      const result = await removeMemberGrantAction(companyId, target.user_id, row.permission, row.project_id);
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      await load();
    } finally {
      setIsMutating(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          {/* pr-6 keeps a long name off the dialog's absolutely-positioned
              close button, which the header reserves no room for. */}
          <DialogTitle className="pr-6">{t("dialogTitle", { name: userDisplayName(target) })}</DialogTitle>
          <DialogDescription>{t("dialogDescription")}</DialogDescription>
        </DialogHeader>

        {isLoading ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 size={18} className="animate-spin" style={{ color: "var(--muted)" }} />
          </div>
        ) : (
          <div className="min-w-0 space-y-4">
            {/* J3-021: what the role already allows, read only; nothing here saves. */}
            {roleBase && roleBaseRows.length > 0 && (
              <section
                aria-labelledby="grants-role-base-title"
                data-testid="grants-role-base"
                className="rounded-lg border p-3"
                style={{ borderColor: "var(--line)", background: "var(--paper-2)" }}
              >
                <h3 id="grants-role-base-title" className="text-step-2 font-semibold" style={{ color: "var(--ink)" }}>
                  {tBase("title", { role: roleName })}
                </h3>
                <ul className="mt-2 grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-2">
                  {roleBaseRows.map((p) => {
                    const has = roleBase.has(p);
                    return (
                      <li
                        key={p}
                        className="flex min-w-0 items-start gap-1.5 text-step-2"
                        style={{ color: has ? "var(--ink)" : "var(--muted)" }}
                        data-testid={`grants-role-base-${p}`}
                        data-has={has ? "true" : "false"}
                      >
                        {has ? (
                          <Check aria-hidden size={14} className="mt-[3px] shrink-0" style={{ color: "var(--positive-ink)" }} />
                        ) : (
                          <Minus aria-hidden size={14} className="mt-[3px] shrink-0" />
                        )}
                        <span className="min-w-0">
                          {permissionLabel(p)}
                          <span className="sr-only">: {has ? tBase("has") : tBase("hasNot")}</span>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}

            {/* Existing rows as removable chips */}
            <div className="flex flex-wrap gap-2">
              {grants.length === 0 && (
                <p className="text-[13px]" style={{ color: "var(--muted)" }}>
                  {t("empty")}
                </p>
              )}
              {grants.map((row) => (
                <span
                  key={`${row.permission}-${row.project_id ?? "company"}`}
                  className="inline-flex max-w-full items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12px]"
                  style={{
                    borderColor: row.effect === "deny" ? "var(--negative)" : "var(--line)",
                    color: row.effect === "deny" ? "var(--negative)" : "var(--ink)",
                  }}
                >
                  <span className="min-w-0 truncate" title={chipTitle(row)}>
                    {row.effect === "deny" ? t("effectDeny") : t("effectGrant")}: {permissionLabel(row.permission)}
                    <span style={{ color: "var(--muted)" }}> · {projectName(row.project_id)}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => handleRemove(row)}
                    disabled={isMutating}
                    aria-label={t("remove")}
                    className="ml-0.5 shrink-0"
                  >
                    <X size={12} />
                  </button>
                </span>
              ))}
            </div>

            {/* Add a new grant/deny. Two rows: three whitespace-nowrap
                selects plus the button do not fit across a max-w-lg dialog,
                and an overflowing child stretches the dialog's grid track so
                the header text spills outside the card too. Every trigger is
                w-full inside a minmax(0,…) track so long labels truncate
                instead of widening the row. */}
            <div className="space-y-2 rounded-lg border p-3" style={{ borderColor: "var(--line)" }}>
              <Select value={newPermission} onValueChange={setNewPermission} disabled={isMutating || customisable.length === 0}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder={t("permissionPlaceholder")} />
                </SelectTrigger>
                <SelectContent>
                  {customisable.map((p) => (
                    <SelectItem key={p} value={p}>
                      {permissionLabel(p)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {/* 8.5rem: at 7.5rem the trigger cut the last letter of "Cấp
                  quyền" (72 px of text in a 70 px box). */}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-[8.5rem_minmax(0,1fr)_auto]">
                <Select value={newEffect} onValueChange={(v) => setNewEffect(v as GrantEffect)} disabled={isMutating}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="grant">{t("effectGrant")}</SelectItem>
                    <SelectItem value="deny">{t("effectDeny")}</SelectItem>
                  </SelectContent>
                </Select>
                <Select value={effectiveScope} onValueChange={setNewScope} disabled={isMutating || scopeLocked}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={COMPANY_WIDE}>{t("scopeCompanyWide")}</SelectItem>
                    {projects.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {projectDisplayName(p)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button onClick={handleAdd} disabled={isMutating || !newPermission} className="w-full gap-1 sm:w-auto">
                  {isMutating ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />}
                  {t("add")}
                </Button>
              </div>
              {showViewPayDenyHint && (
                <p className="text-[12px]" style={{ color: "var(--muted)" }} role="note">
                  {t("viewPayDenyHint")}
                </p>
              )}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
